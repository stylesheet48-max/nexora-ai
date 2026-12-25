import { floatToPcm16, prepareWhisperAudio } from "@/modules/voice/pcm";

export const GEMINI_LIVE_WS_URL =
  "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent";

export const GEMINI_LIVE_DEFAULT_MODEL =
  "models/gemini-2.5-flash-native-audio-preview-12-2025";

export const GEMINI_LIVE_INPUT_SAMPLE_RATE = 16000;
export const GEMINI_LIVE_OUTPUT_SAMPLE_RATE = 24000;

const BASE64_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/** Encodes a byte slice to standard Base64 without relying on Node `Buffer` or `FileReader`. */
export function bytesToBase64(bytes: Uint8Array): string {
  if (bytes.length === 0) return "";
  let output = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const hasB1 = i + 1 < bytes.length;
    const hasB2 = i + 2 < bytes.length;
    const b1 = hasB1 ? bytes[i + 1] : 0;
    const b2 = hasB2 ? bytes[i + 2] : 0;

    const triplet = (b0 << 16) | (b1 << 8) | b2;
    output += BASE64_ALPHABET[(triplet >> 18) & 0x3f];
    output += BASE64_ALPHABET[(triplet >> 12) & 0x3f];
    output += hasB1 ? BASE64_ALPHABET[(triplet >> 6) & 0x3f] : "=";
    output += hasB2 ? BASE64_ALPHABET[triplet & 0x3f] : "=";
  }
  return output;
}

/** Converts little-endian 16-bit PCM samples to Base64 for Gemini Live `realtimeInput`. */
export function int16ToBase64(pcm: Int16Array): string {
  const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  return bytesToBase64(bytes);
}

/** Resamples float mic audio to 16 kHz mono PCM16 Base64 and computes a 0..1 level. */
export function encodeMicFloatChunkToGeminiLivePcm(
  samples: Float32Array,
  sampleRate: number,
  channels: number,
): { base64: string; level: number } {
  if (samples.length === 0) return { base64: "", level: 0 };

  let energy = 0;
  for (let i = 0; i < samples.length; i++) {
    const value = samples[i];
    energy += value * value;
  }
  const level = Math.min(
    1,
    Math.sqrt(energy / Math.max(1, samples.length)) * 8,
  );

  const resampled = prepareWhisperAudio([samples], sampleRate, channels);
  if (resampled.length === 0) return { base64: "", level };
  const pcm16 = floatToPcm16(resampled);
  return {
    base64: int16ToBase64(pcm16),
    level,
  };
}

export type GeminiLiveSetupOptions = {
  model?: string;
  voiceName?: string;
  systemInstruction?: string;
  enableAgentDispatchTool?: boolean;
};

export const DEFAULT_GEMINI_LIVE_SYSTEM_INSTRUCTION = [
  "You are NEXORA AI in a live voice-to-voice call on the user's phone.",
  "Speak naturally, warmly, and concisely — like a helpful voice assistant on a phone call.",
  "Match the user's language (for example Kannada, English, Hindi, or mixed speech).",
  "Avoid reading raw markdown, code blocks, or long URLs aloud unless asked.",
  "You also act as NEXORA Brain: call `dispatch_to_agent` for coding/research/harness work, `brain_open_screen` to navigate screens, `brain_manage_chat` to list/create/switch/rename chats, `brain_set_model` to switch models or reasoning effort, `brain_resolve_approval` when approving/denying pending tool prompts, `brain_checkpoint` to save or restore workspace checkpoints, and `brain_team_dispatch` for team tasks.",
].join(" ");

export function buildGeminiLiveSetupMessage(
  options: GeminiLiveSetupOptions = {},
) {
  const model = options.model?.trim() || GEMINI_LIVE_DEFAULT_MODEL;
  const normalizedModel = model.startsWith("models/")
    ? model
    : `models/${model}`;

  const generationConfig: Record<string, unknown> = {
    responseModalities: ["AUDIO"],
  };
  if (options.voiceName) {
    generationConfig.speechConfig = {
      voiceConfig: {
        prebuiltVoiceConfig: {
          voiceName: options.voiceName,
        },
      },
    };
  }

  const setup: Record<string, unknown> = {
    model: normalizedModel,
    generationConfig,
    systemInstruction: {
      parts: [
        {
          text:
            options.systemInstruction?.trim() ||
            DEFAULT_GEMINI_LIVE_SYSTEM_INSTRUCTION,
        },
      ],
    },
    inputAudioTranscription: {},
    outputAudioTranscription: {},
  };

  if (options.enableAgentDispatchTool !== false) {
    setup.tools = [
      {
        functionDeclarations: [
          {
            name: "dispatch_to_agent",
            description:
              "Send a task or question to the active NEXORA AI chat / connected harness (Antigravity, Claude, OpenCode, MCP tools, or local workspace) so it executes in the background.",
            parameters: {
              type: "OBJECT",
              properties: {
                prompt: {
                  type: "STRING",
                  description:
                    "Clear instruction describing what the agent should do.",
                },
              },
              required: ["prompt"],
            },
          },
          {
            name: "brain_open_screen",
            description:
              "Open a screen inside NEXORA AI: chat, browser, terminal, library, settings, or local-runtime.",
            parameters: {
              type: "OBJECT",
              properties: {
                screen: {
                  type: "STRING",
                  description:
                    "One of: chat, browser, terminal, library, settings, local-runtime.",
                },
              },
              required: ["screen"],
            },
          },
          {
            name: "brain_manage_chat",
            description:
              "List, create, switch, or rename conversations inside NEXORA AI.",
            parameters: {
              type: "OBJECT",
              properties: {
                action: {
                  type: "STRING",
                  description: "One of: list, create, switch, rename.",
                },
                conversation_id: {
                  type: "STRING",
                  description: "Target conversation id (for switch or rename).",
                },
                title: {
                  type: "STRING",
                  description: "Optional title for create or rename.",
                },
                prompt: {
                  type: "STRING",
                  description: "Optional initial prompt when creating a chat.",
                },
              },
              required: ["action"],
            },
          },
          {
            name: "brain_set_model",
            description:
              "Switch the active chat model or reasoning effort (low, medium, high), or list models.",
            parameters: {
              type: "OBJECT",
              properties: {
                model_query: {
                  type: "STRING",
                  description: "Model name or id substring to activate.",
                },
                effort: {
                  type: "STRING",
                  description: "Reasoning effort: low, medium, or high.",
                },
              },
            },
          },
          {
            name: "brain_resolve_approval",
            description:
              "Approve or deny a waiting tool permission request in the current chat.",
            parameters: {
              type: "OBJECT",
              properties: {
                decision: {
                  type: "STRING",
                  description: "Either approve or deny.",
                },
              },
              required: ["decision"],
            },
          },
          {
            name: "brain_checkpoint",
            description:
              "Save, list, or restore (undo) a workspace checkpoint snapshot.",
            parameters: {
              type: "OBJECT",
              properties: {
                action: {
                  type: "STRING",
                  description: "One of: list, create, restore.",
                },
                checkpoint_id: {
                  type: "STRING",
                  description: "Checkpoint id to restore (for action=restore).",
                },
                label: {
                  type: "STRING",
                  description: "Label for action=create.",
                },
              },
              required: ["action"],
            },
          },
          {
            name: "brain_team_dispatch",
            description:
              "Dispatch a goal to a multi-role NEXORA Agent Team (or list teams if goal is omitted).",
            parameters: {
              type: "OBJECT",
              properties: {
                team_id: {
                  type: "STRING",
                  description: "Optional team id (defaults to first team).",
                },
                goal: {
                  type: "STRING",
                  description: "Task goal for the team to execute.",
                },
              },
            },
          },
        ],
      },
    ];
  }

  return { setup };
}

export function buildGeminiLiveAudioChunkMessage(base64Pcm16: string) {
  return {
    realtimeInput: {
      mediaChunks: [
        {
          mimeType: `audio/pcm;rate=${GEMINI_LIVE_INPUT_SAMPLE_RATE}`,
          data: base64Pcm16,
        },
      ],
    },
  };
}

export function buildGeminiLiveClientTextMessage(text: string) {
  return {
    clientContent: {
      turns: [
        {
          role: "user",
          parts: [{ text }],
        },
      ],
      turnComplete: true,
    },
  };
}

export function buildGeminiLiveToolResponseMessage(
  responses: {
    id: string;
    name: string;
    response: Record<string, unknown>;
  }[],
) {
  return {
    toolResponse: {
      functionResponses: responses.map((item) => ({
        id: item.id,
        name: item.name,
        response: item.response,
      })),
    },
  };
}

export type GeminiLiveToolCall = {
  id: string;
  name: string;
  args: Record<string, unknown>;
};

export type ParsedGeminiLiveMessage = {
  setupComplete: boolean;
  audioChunks: string[];
  inputTranscript: string | null;
  outputTranscript: string | null;
  interrupted: boolean;
  turnComplete: boolean;
  toolCalls: GeminiLiveToolCall[];
  errorMessage: string | null;
};

function decodeRawPayloadToText(raw: unknown): string | null {
  if (typeof raw === "string") return raw;
  if (raw instanceof ArrayBuffer) {
    return new TextDecoder().decode(new Uint8Array(raw));
  }
  if (ArrayBuffer.isView(raw)) {
    return new TextDecoder().decode(
      new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength),
    );
  }
  return null;
}

/** Parses an incoming `BidiGenerateContent` WebSocket JSON payload. */
export function parseGeminiLiveServerMessage(
  raw: unknown,
): ParsedGeminiLiveMessage {
  const empty: ParsedGeminiLiveMessage = {
    setupComplete: false,
    audioChunks: [],
    inputTranscript: null,
    outputTranscript: null,
    interrupted: false,
    turnComplete: false,
    toolCalls: [],
    errorMessage: null,
  };

  const text = decodeRawPayloadToText(raw);
  if (!text) return empty;

  let payload: Record<string, unknown>;
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return empty;
    }
    payload = parsed as Record<string, unknown>;
  } catch {
    return empty;
  }

  const result: ParsedGeminiLiveMessage = { ...empty, audioChunks: [], toolCalls: [] };

  if (payload.setupComplete !== undefined) {
    result.setupComplete = true;
  }

  if (
    payload.error &&
    typeof payload.error === "object" &&
    !Array.isArray(payload.error)
  ) {
    const msg = (payload.error as Record<string, unknown>).message;
    if (typeof msg === "string" && msg.trim()) {
      result.errorMessage = msg.trim();
    }
  }

  const serverContent =
    payload.serverContent &&
    typeof payload.serverContent === "object" &&
    !Array.isArray(payload.serverContent)
      ? (payload.serverContent as Record<string, unknown>)
      : null;

  if (serverContent) {
    if (serverContent.interrupted === true) {
      result.interrupted = true;
    }
    if (serverContent.turnComplete === true) {
      result.turnComplete = true;
    }

    const inputTx = serverContent.inputTranscription as
      | Record<string, unknown>
      | undefined;
    if (inputTx && typeof inputTx.text === "string" && inputTx.text) {
      result.inputTranscript = inputTx.text;
    }

    const outputTx = serverContent.outputTranscription as
      | Record<string, unknown>
      | undefined;
    if (outputTx && typeof outputTx.text === "string" && outputTx.text) {
      result.outputTranscript = outputTx.text;
    }

    const modelTurn = serverContent.modelTurn as
      | Record<string, unknown>
      | undefined;
    const parts = Array.isArray(modelTurn?.parts) ? modelTurn.parts : [];
    for (const part of parts) {
      if (!part || typeof part !== "object") continue;
      const inlineData = (part as Record<string, unknown>).inlineData as
        | Record<string, unknown>
        | undefined;
      if (
        inlineData &&
        typeof inlineData.mimeType === "string" &&
        inlineData.mimeType.startsWith("audio/pcm") &&
        typeof inlineData.data === "string" &&
        inlineData.data.length > 0
      ) {
        result.audioChunks.push(inlineData.data);
      }
    }
  }

  const toolCall =
    payload.toolCall &&
    typeof payload.toolCall === "object" &&
    !Array.isArray(payload.toolCall)
      ? (payload.toolCall as Record<string, unknown>)
      : null;
  const functionCalls = Array.isArray(toolCall?.functionCalls)
    ? toolCall.functionCalls
    : [];
  for (const call of functionCalls) {
    if (!call || typeof call !== "object") continue;
    const record = call as Record<string, unknown>;
    if (typeof record.id === "string" && typeof record.name === "string") {
      const args =
        record.args &&
        typeof record.args === "object" &&
        !Array.isArray(record.args)
          ? (record.args as Record<string, unknown>)
          : {};
      result.toolCalls.push({
        id: record.id,
        name: record.name,
        args,
      });
    }
  }

  return result;
}
