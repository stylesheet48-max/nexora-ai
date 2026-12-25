import { useCallback, useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import { getLiveAudioPlaybackModule } from "live-audio-playback";
import { secureSecretStore } from "@/core/services/secrets";
import {
  getNexoraBrainController,
  type BrainScreenTarget,
} from "@/modules/brain/brain-controller";
import {
  captureWorkspaceCheckpoint,
  listCheckpoints,
  restoreWorkspaceCheckpoint,
} from "@/modules/checkpoints/checkpoint-store";
import { setVoiceInputActive } from "@/modules/notifications/voice-input-state";
import {
  buildTeamOrchestrationPrompt,
  listTeams,
  postTeamMessage,
} from "@/modules/teams/team-store";
import {
  GEMINI_LIVE_OUTPUT_SAMPLE_RATE,
  GEMINI_LIVE_WS_URL,
  buildGeminiLiveAudioChunkMessage,
  buildGeminiLiveClientTextMessage,
  buildGeminiLiveSetupMessage,
  buildGeminiLiveToolResponseMessage,
  encodeMicFloatChunkToGeminiLivePcm,
  parseGeminiLiveServerMessage,
} from "@/modules/voice/gemini-live-protocol";

export type LiveCallStatus =
  | "idle"
  | "connecting"
  | "listening"
  | "speaking"
  | "error";

export type LiveCallTranscriptEntry = {
  id: string;
  role: "user" | "assistant" | "system";
  text: string;
};

type UseGeminiLiveCallOptions = {
  /** Dispatches a coding/agent task to the active chat or connected harness. */
  onDispatchTask?: (prompt: string) => Promise<void> | void;
  /** Optional model override (defaults to Gemini 2.5 Flash Native Audio). */
  model?: string;
};

/**
 * Manages a real-time bidirectional Gemini Live voice call:
 * streams 16 kHz mic PCM via `expo-audio` AudioStream over WebSocket,
 * plays 24 kHz model PCM via `LiveAudioPlayback` with instant barge-in flush,
 * and forwards agent tool requests into the active chat/harness.
 */
export function useGeminiLiveCall({
  onDispatchTask,
  model,
}: UseGeminiLiveCallOptions = {}) {
  const [visible, setVisible] = useState(false);
  const [status, setStatus] = useState<LiveCallStatus>("idle");
  const [muted, setMuted] = useState(false);
  const [speakerOn, setSpeakerOn] = useState(true);
  const [level, setLevel] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [entries, setEntries] = useState<LiveCallTranscriptEntry[]>([]);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const wsRef = useRef<WebSocket | null>(null);
  const streamRef = useRef<{
    start: () => Promise<void> | void;
    stop: () => void;
    release: () => void;
  } | null>(null);
  const subscriptionRef = useRef<{ remove: () => void } | null>(null);
  const mutedRef = useRef(false);
  const speakerRef = useRef(true);
  const activeSessionIdRef = useRef(0);
  const onDispatchTaskRef = useRef(onDispatchTask);

  useEffect(() => {
    onDispatchTaskRef.current = onDispatchTask;
  }, [onDispatchTask]);

  useEffect(() => {
    mutedRef.current = muted;
    if (muted) setLevel(0);
  }, [muted]);

  useEffect(() => {
    speakerRef.current = speakerOn;
  }, [speakerOn]);

  useEffect(() => {
    const active = status === "connecting" || status === "listening" || status === "speaking";
    setVoiceInputActive(active);
    return () => {
      setVoiceInputActive(false);
    };
  }, [status]);

  useEffect(() => {
    if (status !== "listening" && status !== "speaking") return;
    const timer = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [status]);

  const appendEntry = useCallback(
    (role: LiveCallTranscriptEntry["role"], delta: string) => {
      const text = delta;
      if (!text.trim() && role === "system") return;
      setEntries((current) => {
        const last = current.at(-1);
        if (last && last.role === role && role !== "system") {
          return [
            ...current.slice(0, -1),
            { ...last, text: `${last.text}${text}` },
          ];
        }
        return [
          ...current.slice(-19),
          {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            role,
            text: text.trimStart(),
          },
        ];
      });
    },
    [],
  );

  const teardownResources = useCallback(async () => {
    activeSessionIdRef.current += 1;

    try {
      subscriptionRef.current?.remove();
    } catch {
      // Ignore cleanup errors.
    }
    subscriptionRef.current = null;

    try {
      streamRef.current?.stop();
      streamRef.current?.release();
    } catch {
      // Ignore cleanup errors.
    }
    streamRef.current = null;

    const ws = wsRef.current;
    wsRef.current = null;
    if (ws) {
      try {
        ws.onopen = null;
        ws.onmessage = null;
        ws.onerror = null;
        ws.onclose = null;
        if (
          ws.readyState === WebSocket.OPEN ||
          ws.readyState === WebSocket.CONNECTING
        ) {
          ws.close();
        }
      } catch {
        // Ignore socket teardown errors.
      }
    }

    const playback = getLiveAudioPlaybackModule();
    if (playback) {
      await playback.stop().catch(() => {});
    }

    try {
      const { setAudioModeAsync } = await import("expo-audio");
      await setAudioModeAsync({ allowsRecording: false });
    } catch {
      // Ignore if audio module isn't loaded.
    }

    setLevel(0);
  }, []);

  const endCall = useCallback(async () => {
    await teardownResources();
    setVisible(false);
    setStatus("idle");
    setErrorMessage(null);
    setElapsedSeconds(0);
  }, [teardownResources]);

  const startCall = useCallback(async () => {
    await teardownResources();
    const sessionId = activeSessionIdRef.current;

    setVisible(true);
    setStatus("connecting");
    setErrorMessage(null);
    setEntries([]);
    setElapsedSeconds(0);
    setMuted(false);

    try {
      if (Platform.OS !== "android") {
        throw new Error("Live Voice Call is currently supported on Android.");
      }

      const apiKey = (
        await secureSecretStore.getProviderApiKey("google")
      )?.trim();
      if (!apiKey) {
        throw new Error(
          "Google Gemini API key not found. Add your Gemini API key in Settings → Providers first.",
        );
      }

      const playback = getLiveAudioPlaybackModule();
      if (!playback) {
        throw new Error(
          "Native live audio playback module is missing in this build. Install the latest NEXORA AI APK.",
        );
      }

      const {
        AudioModule,
        requestRecordingPermissionsAsync,
        setAudioModeAsync,
      } = await import("expo-audio");
      const permission = await requestRecordingPermissionsAsync();
      if (!permission.granted) {
        throw new Error(
          "Microphone permission is required for Live Voice Call.",
        );
      }
      if (sessionId !== activeSessionIdRef.current) return;

      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });
      await playback.start(
        GEMINI_LIVE_OUTPUT_SAMPLE_RATE,
        speakerRef.current,
      );
      if (sessionId !== activeSessionIdRef.current) {
        await teardownResources();
        return;
      }

      const wsUrl = `${GEMINI_LIVE_WS_URL}?key=${encodeURIComponent(apiKey)}`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      const startMicStream = async () => {
        if (sessionId !== activeSessionIdRef.current) return;
        const stream = new AudioModule.AudioStream({
          sampleRate: 16000,
          channels: 1,
          encoding: "float32",
        });
        streamRef.current = stream;

        let bufferedChunks: Float32Array[] = [];
        let bufferedSamples = 0;
        let activeSampleRate = 16000;
        let activeChannels = 1;

        subscriptionRef.current = stream.addListener(
          "audioStreamBuffer",
          (buffer) => {
            if (sessionId !== activeSessionIdRef.current) return;
            if (mutedRef.current) return;

            const socket = wsRef.current;
            if (!socket || socket.readyState !== WebSocket.OPEN) return;

            activeSampleRate = buffer.sampleRate;
            activeChannels = buffer.channels;
            const copy = new Float32Array(buffer.data.slice(0));
            bufferedChunks.push(copy);
            bufferedSamples += copy.length;

            // Batch ~80 ms of mic audio per WebSocket frame to keep JSON overhead low.
            const minSamples = Math.floor(
              (activeSampleRate * activeChannels) / 12,
            );
            if (bufferedSamples < minSamples) return;

            const merged = new Float32Array(bufferedSamples);
            let offset = 0;
            for (const chunk of bufferedChunks) {
              merged.set(chunk, offset);
              offset += chunk.length;
            }
            bufferedChunks = [];
            bufferedSamples = 0;

            const encoded = encodeMicFloatChunkToGeminiLivePcm(
              merged,
              activeSampleRate,
              activeChannels,
            );
            setLevel(encoded.level);
            if (encoded.base64) {
              socket.send(
                JSON.stringify(
                  buildGeminiLiveAudioChunkMessage(encoded.base64),
                ),
              );
            }
          },
        );

        await stream.start();
      };

      ws.onopen = () => {
        if (sessionId !== activeSessionIdRef.current) return;
        ws.send(JSON.stringify(buildGeminiLiveSetupMessage({ model })));
      };

      ws.onmessage = (event) => {
        if (sessionId !== activeSessionIdRef.current) return;
        const parsed = parseGeminiLiveServerMessage(event.data);

        if (parsed.errorMessage) {
          setErrorMessage(parsed.errorMessage);
          setStatus("error");
          void teardownResources();
          return;
        }

        if (parsed.setupComplete) {
          setStatus("listening");
          startMicStream().catch((err: unknown) => {
            if (sessionId !== activeSessionIdRef.current) return;
            setErrorMessage(err instanceof Error ? err.message : String(err));
            setStatus("error");
            void teardownResources();
          });
        }

        if (parsed.interrupted) {
          playback.flush();
          setStatus("listening");
        }

        if (parsed.audioChunks.length > 0) {
          setStatus("speaking");
          for (const audioBase64 of parsed.audioChunks) {
            playback.writeBase64(audioBase64);
          }
        }

        if (parsed.inputTranscript) {
          appendEntry("user", parsed.inputTranscript);
        }

        if (parsed.outputTranscript) {
          appendEntry("assistant", parsed.outputTranscript);
        }

        if (parsed.turnComplete) {
          setStatus((current) =>
            current === "speaking" ? "listening" : current,
          );
        }

        if (parsed.toolCalls.length > 0) {
          void (async () => {
            const functionResponses: {
              id: string;
              name: string;
              response: Record<string, unknown>;
            }[] = [];
            const brain = getNexoraBrainController();

            for (const call of parsed.toolCalls) {
              try {
                if (call.name === "dispatch_to_agent") {
                  const promptText =
                    typeof call.args.prompt === "string"
                      ? call.args.prompt.trim()
                      : "";
                  if (promptText && (onDispatchTaskRef.current || brain)) {
                    appendEntry("system", `Dispatched task: ${promptText}`);
                    const runner = onDispatchTaskRef.current
                      ? onDispatchTaskRef.current(promptText)
                      : brain!.dispatchPrompt(promptText);
                    Promise.resolve(runner).catch((err: unknown) => {
                      appendEntry(
                        "system",
                        `Task error: ${err instanceof Error ? err.message : String(err)}`,
                      );
                    });
                    functionResponses.push({
                      id: call.id,
                      name: call.name,
                      response: { ok: true, status: "dispatched" },
                    });
                  } else {
                    functionResponses.push({
                      id: call.id,
                      name: call.name,
                      response: {
                        ok: false,
                        error: "No active chat handler or empty prompt.",
                      },
                    });
                  }
                } else if (call.name === "brain_open_screen") {
                  const screen = String(call.args.screen ?? "chat") as BrainScreenTarget;
                  if (!brain) throw new Error("NEXORA Brain controller unavailable.");
                  const res = brain.openScreen(screen);
                  appendEntry("system", `Opened screen: ${res.screen}`);
                  functionResponses.push({
                    id: call.id,
                    name: call.name,
                    response: { ok: true, ...res },
                  });
                } else if (call.name === "brain_manage_chat") {
                  if (!brain) throw new Error("NEXORA Brain controller unavailable.");
                  const action = String(call.args.action ?? "list");
                  if (action === "list") {
                    functionResponses.push({
                      id: call.id,
                      name: call.name,
                      response: { ok: true, chats: brain.listChats().slice(0, 15) },
                    });
                  } else if (action === "create") {
                    const created = await brain.createChat({
                      title:
                        typeof call.args.title === "string"
                          ? call.args.title
                          : undefined,
                      prompt:
                        typeof call.args.prompt === "string"
                          ? call.args.prompt
                          : undefined,
                    });
                    appendEntry("system", `Created chat: ${created.title}`);
                    functionResponses.push({
                      id: call.id,
                      name: call.name,
                      response: { ok: true, ...created },
                    });
                  } else if (action === "switch") {
                    const switched = await brain.switchChat(
                      String(call.args.conversation_id ?? ""),
                    );
                    appendEntry("system", `Switched chat: ${switched.title}`);
                    functionResponses.push({
                      id: call.id,
                      name: call.name,
                      response: { ok: true, ...switched },
                    });
                  } else if (action === "rename") {
                    const renamed = await brain.renameChat(
                      String(call.args.title ?? "Untitled"),
                      typeof call.args.conversation_id === "string"
                        ? call.args.conversation_id
                        : undefined,
                    );
                    functionResponses.push({
                      id: call.id,
                      name: call.name,
                      response: { ok: true, ...renamed },
                    });
                  } else {
                    throw new Error(`Unknown chat action: ${action}`);
                  }
                } else if (call.name === "brain_set_model") {
                  if (!brain) throw new Error("NEXORA Brain controller unavailable.");
                  const modelQuery =
                    typeof call.args.model_query === "string"
                      ? call.args.model_query
                      : undefined;
                  const effort =
                    call.args.effort === "low" ||
                    call.args.effort === "medium" ||
                    call.args.effort === "high"
                      ? call.args.effort
                      : undefined;
                  if (!modelQuery && !effort) {
                    functionResponses.push({
                      id: call.id,
                      name: call.name,
                      response: { ok: true, ...brain.listModels() },
                    });
                  } else {
                    const updated = await brain.setModelOrEffort({
                      modelQuery,
                      effort,
                    });
                    appendEntry(
                      "system",
                      `Model: ${updated.modelLabel ?? "unchanged"} (${updated.effort})`,
                    );
                    functionResponses.push({
                      id: call.id,
                      name: call.name,
                      response: { ok: true, ...updated },
                    });
                  }
                } else if (call.name === "brain_resolve_approval") {
                  if (!brain) throw new Error("NEXORA Brain controller unavailable.");
                  const decision =
                    call.args.decision === "deny" ? "deny" : "approve";
                  const res = await brain.resolvePendingApproval(decision);
                  appendEntry(
                    "system",
                    `Approval ${decision}: ${res.resolved ? res.toolName ?? "done" : "none waiting"}`,
                  );
                  functionResponses.push({
                    id: call.id,
                    name: call.name,
                    response: { ok: true, ...res },
                  });
                } else if (call.name === "brain_checkpoint") {
                  const action = String(call.args.action ?? "list");
                  if (action === "list") {
                    functionResponses.push({
                      id: call.id,
                      name: call.name,
                      response: { ok: true, checkpoints: await listCheckpoints() },
                    });
                  } else if (action === "create") {
                    const cp = await captureWorkspaceCheckpoint({
                      label:
                        typeof call.args.label === "string"
                          ? call.args.label
                          : "Voice checkpoint",
                    });
                    appendEntry("system", `Saved checkpoint: ${cp.label}`);
                    functionResponses.push({
                      id: call.id,
                      name: call.name,
                      response: { ok: true, checkpoint: cp },
                    });
                  } else if (action === "restore") {
                    const all = await listCheckpoints();
                    const targetId =
                      typeof call.args.checkpoint_id === "string" &&
                      call.args.checkpoint_id.trim()
                        ? call.args.checkpoint_id.trim()
                        : all[0]?.id;
                    if (!targetId) throw new Error("No checkpoints available.");
                    const restored = await restoreWorkspaceCheckpoint(targetId);
                    appendEntry(
                      "system",
                      `Restored checkpoint ${targetId} (${restored.restoredFiles.length} restored, ${restored.removedFiles.length} removed)`,
                    );
                    functionResponses.push({
                      id: call.id,
                      name: call.name,
                      response: { ok: true, ...restored },
                    });
                  } else {
                    throw new Error(`Unknown checkpoint action: ${action}`);
                  }
                } else if (call.name === "brain_team_dispatch") {
                  const teams = await listTeams();
                  const goal =
                    typeof call.args.goal === "string"
                      ? call.args.goal.trim()
                      : "";
                  if (!goal) {
                    functionResponses.push({
                      id: call.id,
                      name: call.name,
                      response: { ok: true, teams },
                    });
                  } else {
                    if (!brain) throw new Error("NEXORA Brain controller unavailable.");
                    const requestedId =
                      typeof call.args.team_id === "string"
                        ? call.args.team_id.trim()
                        : "";
                    const team =
                      teams.find((t) => t.id === requestedId) ?? teams[0];
                    if (!team) throw new Error("No Agent Team configured yet.");
                    await postTeamMessage({
                      teamId: team.id,
                      fromMember: "Voice",
                      toMember: "All",
                      content: goal,
                      status: "dispatched",
                    });
                    const brief = buildTeamOrchestrationPrompt(team, goal);
                    appendEntry("system", `Dispatched team "${team.name}": ${goal}`);
                    void brain.dispatchPrompt(brief);
                    functionResponses.push({
                      id: call.id,
                      name: call.name,
                      response: { ok: true, teamId: team.id, teamName: team.name },
                    });
                  }
                }
              } catch (err) {
                functionResponses.push({
                  id: call.id,
                  name: call.name,
                  response: {
                    ok: false,
                    error: err instanceof Error ? err.message : String(err),
                  },
                });
              }
            }

            if (
              sessionId === activeSessionIdRef.current &&
              functionResponses.length > 0 &&
              ws.readyState === WebSocket.OPEN
            ) {
              ws.send(
                JSON.stringify(
                  buildGeminiLiveToolResponseMessage(functionResponses),
                ),
              );
            }
          })();
        }
      };

      ws.onerror = () => {
        if (sessionId !== activeSessionIdRef.current) return;
        setErrorMessage("Gemini Live WebSocket connection failed.");
        setStatus("error");
        void teardownResources();
      };

      ws.onclose = (event) => {
        if (sessionId !== activeSessionIdRef.current) return;
        setStatus((current) => {
          if (current === "error" || current === "idle") return current;
          if (event.code && event.code !== 1000) {
            setErrorMessage(
              event.reason || `Live call closed (code ${event.code}).`,
            );
            return "error";
          }
          return "idle";
        });
        void teardownResources();
      };
    } catch (error) {
      if (sessionId !== activeSessionIdRef.current) return;
      setErrorMessage(error instanceof Error ? error.message : String(error));
      setStatus("error");
      await teardownResources();
    }
  }, [appendEntry, model, teardownResources]);

  const sendContextNote = useCallback((text: string) => {
    const clean = text.trim();
    const ws = wsRef.current;
    if (!clean || !ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify(buildGeminiLiveClientTextMessage(clean)));
  }, []);

  const toggleMute = useCallback(() => {
    setMuted((prev) => !prev);
  }, []);

  const toggleSpeaker = useCallback(async () => {
    const next = !speakerRef.current;
    setSpeakerOn(next);
    const playback = getLiveAudioPlaybackModule();
    if (playback) {
      await playback.setSpeaker(next).catch(() => {});
    }
  }, []);

  useEffect(() => {
    return () => {
      void teardownResources();
    };
  }, [teardownResources]);

  return {
    visible,
    status,
    muted,
    speakerOn,
    level,
    errorMessage,
    entries,
    elapsedSeconds,
    startCall,
    endCall,
    toggleMute,
    toggleSpeaker,
    sendContextNote,
  };
}
