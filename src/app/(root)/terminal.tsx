import * as Clipboard from "expo-clipboard";
import { Directory, Paths } from "expo-file-system";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { getLocalLinuxRuntimeModule, type LinuxDistroId } from "local-linux-runtime";
import {
  ChevronLeft,
  FolderOpen,
  Layers,
  Play,
  Plus,
  RotateCcw,
  Send,
  Square,
  Terminal as TerminalIcon,
  Trash2,
} from "lucide-react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";

import { Container } from "@/components/shared/container";
import {
  ExtraKeysBar,
  type ExtraKeyItem,
} from "@/components/terminal/extra-keys-bar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useConfig } from "@/hooks/use-config";
import { useTermuxStream } from "@/hooks/use-termux-stream";
import { useTheme } from "@/hooks/use-theme";
import { subscribeLatestTermuxTask } from "@/modules/termux/latest-task";
import {
  appendTerminalOutput,
  clearTerminalOutput,
  closeTerminalSessionState,
  createTerminalSession,
  getTerminalSession,
  pushTerminalHistory,
  stripAnsiCodes,
  subscribeTerminalSessions,
  switchTerminalSession,
  updateTerminalSession,
  type TerminalSessionSnapshot,
} from "@/modules/terminal/terminal-sessions";
import type { TermuxStreamEvent } from "termux-stream";

const STREAM_SCROLL_RETENTION_PX = 96;

const QUICK_SESSION_PRESETS: readonly {
  title: string;
  command?: string;
}[] = [
  { title: "Bash Shell" },
  { title: "OpenCode", command: "opencode" },
  { title: "Codex CLI", command: "codex" },
  { title: "Claude Code", command: "claude" },
  { title: "DeepSeek (dsh)", command: "dsh" },
  { title: "NEXORA Daemon", command: "nexora-daemon" },
];

export default function TerminalScreen() {
  const theme = useTheme();
  const router = useRouter();
  const runtime = getLocalLinuxRuntimeModule();
  const { mcpServers } = useConfig();
  const { command, cwd, output, pending, taskId } = useLocalSearchParams<{
    command?: string;
    cwd?: string;
    output?: string;
    pending?: string;
    taskId?: string;
  }>();

  // Remote Termux-MCP stream mode when navigated from a tool card.
  const isMcpStreamMode = Boolean(taskId || pending === "true");
  const termux = useTermuxStream();
  const onTermuxEvent = termux.onEvent;
  const [connecting, setConnecting] = useState(false);
  const commandText = typeof command === "string" ? command : "";
  const [mcpTranscript, setMcpTranscript] = useState(() =>
    typeof output === "string" ? output : "",
  );
  const [resolvedTaskId, setResolvedTaskId] = useState<string | null>(null);
  const [fallbackCommand, setFallbackCommand] = useState<string>("");

  // Interactive Multi-Session PRoot Terminal mode.
  const [snapshot, setSnapshot] = useState<TerminalSessionSnapshot>(() => ({
    sessions: [getTerminalSession()],
    activeSessionId: getTerminalSession().id,
  }));
  const activeSession =
    snapshot.sessions.find((s) => s.id === snapshot.activeSessionId) ??
    snapshot.sessions[0];

  const [installedDistros, setInstalledDistros] = useState<string[]>([]);
  const [hasProot, setHasProot] = useState(false);
  const [inputLine, setInputLine] = useState("");
  const [ctrlArmed, setCtrlArmed] = useState(false);
  const [historyCursor, setHistoryCursor] = useState(-1);
  const [sessionsModalOpen, setSessionsModalOpen] = useState(false);
  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [folders, setFolders] = useState<string[]>(["/workspace"]);
  const [newFolderName, setNewFolderName] = useState("");

  const scrollRef = useRef<ScrollView>(null);
  const nearBottomRef = useRef(true);

  useEffect(() => {
    return subscribeTerminalSessions(setSnapshot);
  }, []);

  // Apply explicit `cwd` route param (e.g., "Open in Terminal" from IDE).
  useEffect(() => {
    if (typeof cwd === "string" && cwd.startsWith("/") && activeSession) {
      if (activeSession.cwd !== cwd) {
        updateTerminalSession(activeSession.id, { cwd });
      }
    }
    // Only apply once per `cwd` param change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cwd]);

  const refreshEnv = useCallback(async () => {
    if (!runtime) return;
    try {
      const info = await runtime.getEnvironmentInfo();
      setInstalledDistros(info.installedDistros);
      setHasProot(info.hasProotBinary);
      if (
        info.installedDistros.length > 0 &&
        activeSession &&
        !info.installedDistros.includes(activeSession.distroId)
      ) {
        updateTerminalSession(activeSession.id, {
          distroId: info.installedDistros[0] as LinuxDistroId,
        });
      }
      const list = await runtime.listWorkspaceFolders?.();
      if (Array.isArray(list) && list.length > 0) {
        setFolders(list);
      }
    } catch {
      // Ignore outside native Android.
    }
  }, [activeSession?.id, activeSession?.distroId, runtime]);

  useFocusEffect(
    useCallback(() => {
      void refreshEnv();
    }, [refreshEnv]),
  );

  // Listen to native PRoot interactive terminal output stream.
  useEffect(() => {
    if (!runtime?.addListener) return;
    const sub = runtime.addListener("onTerminalData", (event) => {
      const sid = typeof event.sessionId === "string" ? event.sessionId : null;
      const data = typeof event.data === "string" ? event.data : "";
      if (!sid) return;
      if (data) appendTerminalOutput(sid, data);
      if (event.exited === true) {
        updateTerminalSession(sid, {
          running: false,
          exitCode: typeof event.exitCode === "number" ? event.exitCode : 0,
        });
      }
    });
    return () => sub.remove();
  }, [runtime]);

  useEffect(() => {
    if (!isMcpStreamMode || taskId || resolvedTaskId) return;
    return subscribeLatestTermuxTask((latest) => {
      setResolvedTaskId(latest.id);
      setFallbackCommand(latest.command);
    });
  }, [isMcpStreamMode, resolvedTaskId, taskId]);

  const activeTaskId = taskId ?? resolvedTaskId;

  useEffect(() => {
    if (!isMcpStreamMode || !activeTaskId) return;
    let cancelled = false;
    setConnecting(true);
    termux
      .connect(mcpServers)
      .then((ok) => {
        if (cancelled || !ok) return;
        return termux.start(activeTaskId);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setConnecting(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTaskId, commandText, isMcpStreamMode, mcpServers]);

  useEffect(() => {
    if (!isMcpStreamMode || taskId || typeof output !== "string") return;
    setMcpTranscript(output);
  }, [isMcpStreamMode, output, taskId]);

  useEffect(() => {
    if (!isMcpStreamMode) return;
    return onTermuxEvent((event: TermuxStreamEvent) => {
      if (event.type === "output") {
        setMcpTranscript((current) => current + event.data);
        if (nearBottomRef.current) {
          requestAnimationFrame(() => {
            scrollRef.current?.scrollToEnd({ animated: false });
          });
        }
      }
    });
  }, [isMcpStreamMode, onTermuxEvent]);

  useEffect(() => {
    if (!isMcpStreamMode) return;
    return () => {
      termux.stop().catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMcpStreamMode]);

  useEffect(() => {
    if (nearBottomRef.current) {
      requestAnimationFrame(() => {
        scrollRef.current?.scrollToEnd({ animated: false });
      });
    }
  }, [activeSession?.output]);

  const startSessionShell = async (
    sessionId: string,
    distroId: LinuxDistroId,
    targetCwd: string,
    initialCmd?: string,
  ) => {
    if (!runtime?.startTerminalSession) {
      Alert.alert(
        "Android APK Required",
        "Interactive PRoot terminal runs on Android APK builds.",
      );
      return;
    }
    if (!hasProot) {
      Alert.alert(
        "PRoot Engine Missing",
        "Install Linux Rootfs inside Settings → Local Linux & CLIs first.",
      );
      return;
    }
    updateTerminalSession(sessionId, {
      running: true,
      exitCode: null,
      distroId,
      cwd: targetCwd,
    });
    appendTerminalOutput(
      sessionId,
      `\n[starting ${distroId} @ ${targetCwd}${initialCmd ? ` · ${initialCmd}` : ""}]\n`,
    );
    try {
      await runtime.startTerminalSession(
        sessionId,
        distroId,
        targetCwd,
        initialCmd ?? null,
      );
    } catch (error) {
      updateTerminalSession(sessionId, { running: false });
      appendTerminalOutput(
        sessionId,
        `[error] ${error instanceof Error ? error.message : String(error)}\n`,
      );
    }
  };

  const stopSessionShell = async (sessionId: string) => {
    try {
      await runtime?.closeTerminalSession?.(sessionId);
    } finally {
      updateTerminalSession(sessionId, { running: false });
      appendTerminalOutput(sessionId, "\n[session stopped]\n");
    }
  };

  const sendLine = async () => {
    if (!activeSession) return;
    const cmd = inputLine;
    setInputLine("");
    setHistoryCursor(-1);

    if (ctrlArmed && cmd.length === 1) {
      const code = cmd.toUpperCase().charCodeAt(0) - 64;
      setCtrlArmed(false);
      if (code >= 1 && code <= 26) {
        await runtime?.writeTerminalInput?.(
          activeSession.id,
          String.fromCharCode(code),
        );
        return;
      }
    }

    if (cmd.trim()) {
      pushTerminalHistory(activeSession.id, cmd.trim());
    }

    if (!activeSession.running) {
      await startSessionShell(
        activeSession.id,
        activeSession.distroId,
        activeSession.cwd,
        cmd.trim() || undefined,
      );
      return;
    }

    appendTerminalOutput(activeSession.id, `$ ${cmd}\n`);
    try {
      await runtime?.writeTerminalInput?.(activeSession.id, `${cmd}\n`);
    } catch (error) {
      appendTerminalOutput(
        activeSession.id,
        `[write error] ${error instanceof Error ? error.message : String(error)}\n`,
      );
      updateTerminalSession(activeSession.id, { running: false });
    }
  };

  const handleExtraKey = async (item: ExtraKeyItem) => {
    if (!activeSession) return;
    if (item.kind === "ctrl") {
      setCtrlArmed((prev) => !prev);
      return;
    }
    if (item.kind === "action") {
      if (item.value === "clear") {
        clearTerminalOutput(activeSession.id);
      } else if (item.value === "paste") {
        const text = await Clipboard.getStringAsync();
        if (text) setInputLine((prev) => prev + text);
      }
      return;
    }
    if (item.kind === "nav") {
      const hist = activeSession.history;
      if (hist.length === 0) return;
      const nextIdx =
        item.value === "up"
          ? Math.min(historyCursor + 1, hist.length - 1)
          : Math.max(historyCursor - 1, -1);
      setHistoryCursor(nextIdx);
      setInputLine(nextIdx >= 0 ? hist[nextIdx] : "");
      return;
    }
    if (item.kind === "ctrl_combo") {
      setCtrlArmed(false);
      if (activeSession.running) {
        await runtime?.writeTerminalInput?.(activeSession.id, item.value);
      }
      return;
    }
    if (item.kind === "char") {
      if (
        (item.id === "esc" || item.id === "tab") &&
        activeSession.running
      ) {
        await runtime?.writeTerminalInput?.(activeSession.id, item.value);
      } else {
        setInputLine((prev) => prev + item.value);
      }
    }
  };

  const createFolderAndSwitch = () => {
    const clean = newFolderName
      .trim()
      .replace(/[^a-zA-Z0-9._-]/g, "-")
      .replace(/^-+|-+$/g, "");
    if (!clean || !activeSession) return;
    try {
      const root = new Directory(Paths.document, "nexora-ai", "workspace");
      if (!root.exists) root.create({ idempotent: true, intermediates: true });
      const dir = new Directory(root, clean);
      dir.create({ idempotent: true, intermediates: true });
      const nextCwd = `/workspace/${clean}`;
      updateTerminalSession(activeSession.id, { cwd: nextCwd });
      if (activeSession.running) {
        void runtime?.writeTerminalInput?.(
          activeSession.id,
          `cd "${nextCwd}"\n`,
        );
      }
      setFolders((prev) => (prev.includes(nextCwd) ? prev : [...prev, nextCwd]));
      setNewFolderName("");
      setFolderModalOpen(false);
    } catch (error) {
      Alert.alert(
        "Create folder failed",
        error instanceof Error ? error.message : String(error),
      );
    }
  };

  const handleClose = useCallback(async () => {
    if (isMcpStreamMode) {
      await termux.disconnect();
    }
    router.back();
  }, [isMcpStreamMode, router, termux]);

  if (isMcpStreamMode) {
    return (
      <Container
        className="bg-background dark:bg-background-dark"
        contentClassName="gap-sp-4 py-sp-4"
        contentStyle={{ paddingBottom: 0 }}
        includeBottomTabInset={false}
        safeArea
        edges={["top", "right", "bottom", "left"]}
      >
        <View className="flex-row items-center gap-sp-2">
          <Button
            leftIcon={<ChevronLeft color={theme.text} size={16} />}
            onPress={handleClose}
            size="icon-xs"
            variant="ghost"
          />
          <Text className="font-sans text-xl font-semibold text-foreground dark:text-foreground-dark">
            Terminal Output
          </Text>
        </View>
        <ScrollView
          ref={scrollRef}
          className="flex-1"
          contentContainerClassName="gap-sp-1 pb-sp-4"
        >
          <View className="flex-row items-start gap-sp-2">
            <Text className="font-mono text-base text-muted-foreground dark:text-muted-foreground-dark">
              $
            </Text>
            <Text className="min-w-0 flex-1 font-mono text-base text-foreground dark:text-foreground-dark">
              {commandText || fallbackCommand || "(command)"}
            </Text>
          </View>
          {mcpTranscript ? (
            <Text
              selectable
              className="font-mono text-sm leading-6 text-foreground dark:text-foreground-dark"
            >
              {stripAnsiCodes(mcpTranscript)}
            </Text>
          ) : null}
          {!mcpTranscript && connecting ? (
            <ActivityIndicator
              className="self-start"
              color={theme.textSecondary}
              size="small"
            />
          ) : null}
        </ScrollView>
      </Container>
    );
  }

  return (
    <Container
      className="bg-background dark:bg-background-dark"
      contentClassName="flex-1 gap-2 !px-3 py-2"
      contentStyle={{ paddingBottom: 0 }}
      includeBottomTabInset={false}
      safeArea
      edges={["top", "right", "bottom", "left"]}
    >
      <View className="flex-row items-center justify-between gap-2">
        <View className="flex-row items-center gap-1.5">
          <Button
            leftIcon={<ChevronLeft color={theme.text} size={18} />}
            onPress={handleClose}
            size="icon-xs"
            variant="ghost"
          />
          <TerminalIcon color={theme.accent} size={18} />
          <Text className="font-sans text-lg font-semibold text-foreground dark:text-foreground-dark">
            Terminal
          </Text>
        </View>

        <View className="flex-row items-center gap-1.5">
          <Button
            leftIcon={<Layers color={theme.text} size={14} />}
            onPress={() => setSessionsModalOpen(true)}
            size="sm"
            variant="outline"
          >
            {activeSession?.title ?? "Shell"} ({snapshot.sessions.length})
          </Button>
          <Button
            leftIcon={<Plus color={theme.background} size={14} />}
            onPress={() => {
              createTerminalSession({
                distroId: activeSession?.distroId ?? "ubuntu-arm64",
                cwd: activeSession?.cwd ?? "/workspace",
              });
            }}
            size="icon-xs"
          />
        </View>
      </View>

      <View className="flex-row items-center justify-between gap-2">
        <Pressable
          className="min-w-0 flex-1 flex-row items-center gap-1.5 rounded-xl border border-border bg-card px-2.5 py-1.5 dark:border-border-dark dark:bg-card-dark"
          onPress={() => {
            void refreshEnv();
            setFolderModalOpen(true);
          }}
        >
          <FolderOpen color={theme.accent} size={14} />
          <Text
            className="min-w-0 flex-1 font-mono text-xs text-foreground dark:text-foreground-dark"
            numberOfLines={1}
          >
            {activeSession?.cwd ?? "/workspace"}
          </Text>
        </Pressable>

        <View className="flex-row items-center gap-1">
          {(["ubuntu-arm64", "arch-arm64"] as const).map((distroId) => {
            const active = activeSession?.distroId === distroId;
            return (
              <Button
                key={distroId}
                onPress={() => {
                  if (activeSession) {
                    updateTerminalSession(activeSession.id, { distroId });
                  }
                }}
                size="sm"
                variant={active ? "default" : "outline"}
              >
                {distroId === "ubuntu-arm64" ? "Ubuntu" : "Arch"}
              </Button>
            );
          })}
          {activeSession?.running ? (
            <Button
              leftIcon={<Square color={theme.destructive} size={13} />}
              onPress={() => void stopSessionShell(activeSession.id)}
              size="icon-xs"
              variant="outline"
            />
          ) : (
            <Button
              leftIcon={<Play color={theme.accent} size={13} />}
              onPress={() => {
                if (activeSession) {
                  void startSessionShell(
                    activeSession.id,
                    activeSession.distroId,
                    activeSession.cwd,
                  );
                }
              }}
              size="icon-xs"
              variant="outline"
            />
          )}
          <Button
            leftIcon={<Trash2 color={theme.text} size={13} />}
            onPress={() => {
              if (activeSession) clearTerminalOutput(activeSession.id);
            }}
            size="icon-xs"
            variant="ghost"
          />
        </View>
      </View>

      <ScrollView
        ref={scrollRef}
        className="flex-1 rounded-2xl border border-border bg-[#0B101B] p-3 dark:border-border-dark"
        contentContainerClassName="pb-4"
        onScroll={(e) => {
          const { contentSize, contentOffset, layoutMeasurement } = e.nativeEvent;
          const dist =
            contentSize.height - (contentOffset.y + layoutMeasurement.height);
          nearBottomRef.current = dist <= STREAM_SCROLL_RETENTION_PX;
        }}
        scrollEventThrottle={64}
      >
        <Text selectable className="font-mono text-xs leading-5 text-[#E2E8F0]">
          {activeSession?.output
            ? stripAnsiCodes(activeSession.output)
            : `NEXORA PRoot Shell (${activeSession?.distroId ?? "ubuntu-arm64"})\nWorking dir: ${activeSession?.cwd ?? "/workspace"}\nInstalled distros: ${installedDistros.length > 0 ? installedDistros.join(", ") : "None (setup in Local Linux)"}\nType a command or tap Start (▶) to open an interactive bash session.\n`}
        </Text>
      </ScrollView>

      <View className="flex-row items-center gap-1.5">
        <Text className="font-mono text-sm font-bold text-primary dark:text-primary-dark">
          $
        </Text>
        <Input
          autoCapitalize="none"
          autoCorrect={false}
          className="h-10 flex-1 font-mono text-xs"
          onChangeText={setInputLine}
          onSubmitEditing={() => void sendLine()}
          placeholder={
            activeSession?.running
              ? "Type command or interactive input…"
              : "Enter command (auto-starts shell)…"
          }
          returnKeyType="send"
          value={inputLine}
        />
        <Button
          leftIcon={<Send color={theme.background} size={14} />}
          onPress={() => void sendLine()}
          size="sm"
        >
          Run
        </Button>
      </View>

      <ExtraKeysBar
        ctrlArmed={ctrlArmed}
        onPressKey={(item) => void handleExtraKey(item)}
      />

      <Modal
        animationType="slide"
        onRequestClose={() => setSessionsModalOpen(false)}
        transparent={false}
        visible={sessionsModalOpen}
      >
        <Container
          contentClassName="flex-1 gap-sp-3 py-sp-3"
          includeBottomTabInset={false}
        >
          <View className="flex-row items-center justify-between">
            <Text className="font-sans text-xl font-semibold text-foreground dark:text-foreground-dark">
              Terminal Sessions ({snapshot.sessions.length})
            </Text>
            <Button
              onPress={() => setSessionsModalOpen(false)}
              size="sm"
              variant="outline"
            >
              Done
            </Button>
          </View>

          <View className="gap-2">
            <Text className="font-sans text-xs font-semibold uppercase tracking-wider text-muted-foreground dark:text-muted-foreground-dark">
              New Preset Session
            </Text>
            <View className="flex-row flex-wrap gap-2">
              {QUICK_SESSION_PRESETS.map((preset) => (
                <Button
                  key={preset.title}
                  onPress={() => {
                    const created = createTerminalSession({
                      title: preset.title,
                      distroId: activeSession?.distroId ?? "ubuntu-arm64",
                      cwd: activeSession?.cwd ?? "/workspace",
                    });
                    setSessionsModalOpen(false);
                    void startSessionShell(
                      created.id,
                      created.distroId,
                      created.cwd,
                      preset.command,
                    );
                  }}
                  size="sm"
                  variant="outline"
                >
                  + {preset.title}
                </Button>
              ))}
            </View>
          </View>

          <ScrollView contentContainerClassName="gap-2 pb-6">
            {snapshot.sessions.map((session) => {
              const selected = session.id === snapshot.activeSessionId;
              return (
                <View
                  key={session.id}
                  className={
                    selected
                      ? "flex-row items-center gap-2 rounded-2xl border border-foreground bg-secondary p-3 dark:border-foreground-dark dark:bg-secondary-dark"
                      : "flex-row items-center gap-2 rounded-2xl border border-border bg-card p-3 dark:border-border-dark dark:bg-card-dark"
                  }
                >
                  <Pressable
                    className="min-w-0 flex-1 gap-0.5"
                    onPress={() => {
                      switchTerminalSession(session.id);
                      setSessionsModalOpen(false);
                    }}
                  >
                    <Text className="font-sans text-sm font-semibold text-foreground dark:text-foreground-dark">
                      {session.title} · {session.running ? "Live" : "Idle"}
                    </Text>
                    <Text
                      className="font-mono text-xs text-muted-foreground dark:text-muted-foreground-dark"
                      numberOfLines={1}
                    >
                      {session.distroId} · {session.cwd}
                    </Text>
                  </Pressable>
                  <Button
                    leftIcon={<RotateCcw color={theme.text} size={13} />}
                    onPress={() => {
                      setSessionsModalOpen(false);
                      void startSessionShell(
                        session.id,
                        session.distroId,
                        session.cwd,
                      );
                    }}
                    size="icon-xs"
                    variant="ghost"
                  />
                  <Button
                    leftIcon={<Trash2 color={theme.destructive} size={14} />}
                    onPress={() => {
                      if (session.running) void stopSessionShell(session.id);
                      closeTerminalSessionState(session.id);
                    }}
                    size="icon-xs"
                    variant="ghost"
                  />
                </View>
              );
            })}
          </ScrollView>
        </Container>
      </Modal>

      <Modal
        animationType="slide"
        onRequestClose={() => setFolderModalOpen(false)}
        transparent={false}
        visible={folderModalOpen}
      >
        <Container
          contentClassName="flex-1 gap-sp-3 py-sp-3"
          includeBottomTabInset={false}
        >
          <View className="flex-row items-center justify-between">
            <Text className="font-sans text-xl font-semibold text-foreground dark:text-foreground-dark">
              Select Project Folder (cwd)
            </Text>
            <Button
              onPress={() => setFolderModalOpen(false)}
              size="sm"
              variant="outline"
            >
              Done
            </Button>
          </View>

          <View className="flex-row items-center gap-2">
            <Input
              autoCapitalize="none"
              autoCorrect={false}
              className="h-10 flex-1"
              onChangeText={setNewFolderName}
              placeholder="New project folder name…"
              value={newFolderName}
            />
            <Button onPress={createFolderAndSwitch} size="sm">
              Create &amp; cd
            </Button>
          </View>

          <ScrollView contentContainerClassName="gap-2 pb-6">
            {folders.map((folder) => {
              const isSelected = activeSession?.cwd === folder;
              return (
                <Pressable
                  key={folder}
                  className={
                    isSelected
                      ? "rounded-xl border border-foreground bg-secondary px-3 py-2.5 dark:border-foreground-dark dark:bg-secondary-dark"
                      : "rounded-xl border border-border bg-card px-3 py-2.5 dark:border-border-dark dark:bg-card-dark"
                  }
                  onPress={() => {
                    if (activeSession) {
                      updateTerminalSession(activeSession.id, { cwd: folder });
                      if (activeSession.running) {
                        void runtime?.writeTerminalInput?.(
                          activeSession.id,
                          `cd "${folder}"\n`,
                        );
                      }
                    }
                    setFolderModalOpen(false);
                  }}
                >
                  <Text className="font-mono text-sm text-foreground dark:text-foreground-dark">
                    {folder}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </Container>
      </Modal>
    </Container>
  );
}
