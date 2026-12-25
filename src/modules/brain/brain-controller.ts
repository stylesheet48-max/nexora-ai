import type { ReasoningEffort } from "@/core/types/app-state";

export type BrainScreenTarget =
  | "chat"
  | "browser"
  | "terminal"
  | "library"
  | "settings"
  | "local-runtime";

export type BrainChatSummary = {
  id: string;
  title: string;
  pinned: boolean;
  active: boolean;
  modelId: string | null;
};

export type BrainModelSummary = {
  providerId: string;
  providerLabel: string;
  modelId: string;
  label: string;
  active: boolean;
};

export type NexoraBrainController = {
  listChats: () => BrainChatSummary[];
  createChat: (options?: { title?: string; prompt?: string }) => Promise<{ id: string; title: string }>;
  switchChat: (conversationId: string) => Promise<{ id: string; title: string }>;
  renameChat: (title: string, conversationId?: string) => Promise<{ id: string; title: string }>;
  listModels: () => { currentEffort: ReasoningEffort; models: BrainModelSummary[] };
  setModelOrEffort: (input: {
    modelQuery?: string;
    effort?: ReasoningEffort;
  }) => Promise<{ modelLabel: string | null; effort: ReasoningEffort }>;
  openScreen: (screen: BrainScreenTarget) => { screen: BrainScreenTarget };
  resolvePendingApproval: (
    decision: "approve" | "deny",
  ) => Promise<{ resolved: boolean; toolName?: string }>;
  dispatchPrompt: (prompt: string) => Promise<void>;
  getMemoryMarkdown: () => string | null;
};

let activeController: NexoraBrainController | null = null;

export function registerNexoraBrainController(
  controller: NexoraBrainController | null,
) {
  activeController = controller;
  return () => {
    if (activeController === controller) {
      activeController = null;
    }
  };
}

export function getNexoraBrainController(): NexoraBrainController | null {
  return activeController;
}
