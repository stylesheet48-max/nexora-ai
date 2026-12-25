import { tool } from "ai";
import { z } from "zod";

import {
  getNexoraBrainController,
  type BrainScreenTarget,
} from "@/modules/brain/brain-controller";
import {
  captureWorkspaceCheckpoint,
  diffWorkspaceAgainstCheckpoint,
  listCheckpoints,
  restoreWorkspaceCheckpoint,
} from "@/modules/checkpoints/checkpoint-store";
import {
  buildSyncedHarnessContext,
  readGlobalContext,
  writeGlobalContext,
} from "@/modules/memory/global-context-sync";
import {
  buildTeamOrchestrationPrompt,
  createTeam,
  listTeams,
  postTeamMessage,
} from "@/modules/teams/team-store";
import { createRecord, summarizeValue } from "@/modules/tools/built-in/shared";
import type { ToolExecutionRecord } from "@/core/types/app-state";

type OnRecord = (record: ToolExecutionRecord) => void;

async function runBrainTool<T>(
  toolName: string,
  input: unknown,
  onRecord: OnRecord | undefined,
  fn: () => Promise<T> | T,
): Promise<T> {
  const inputSummary = summarizeValue(input);
  try {
    const output = await fn();
    onRecord?.(
      createRecord({
        toolName,
        status: "completed",
        inputSummary,
        outputSummary: summarizeValue(output),
        outputData: output,
      }),
    );
    return output;
  } catch (error) {
    onRecord?.(
      createRecord({
        toolName,
        status: "failed",
        inputSummary,
        error: error instanceof Error ? error.message : String(error),
      }),
    );
    throw error;
  }
}

function requireController() {
  const controller = getNexoraBrainController();
  if (!controller) {
    throw new Error(
      "NEXORA Brain UI controller is not active yet. Open the main chat screen first.",
    );
  }
  return controller;
}

/**
 * Internal app-control, checkpoint, team, and global-context MCP tools
 * modeled on AntiGem's `jarvis_mcp`, `checkpoint`, and `teams`.
 */
export function createNexoraBrainMcpTools(options: { onRecord?: OnRecord } = {}) {
  const { onRecord } = options;

  const brain_list_chats = tool({
    description: "List active NEXORA AI chats with id, title, pinned state, and model.",
    inputSchema: z.object({}),
    execute: async () =>
      runBrainTool("brain_list_chats", {}, onRecord, () => ({
        chats: requireController().listChats(),
      })),
  });

  const brain_create_chat = tool({
    description: "Create a new NEXORA AI chat and optionally dispatch an initial prompt.",
    inputSchema: z.object({
      title: z.string().optional(),
      prompt: z.string().optional(),
    }),
    execute: async (input: { title?: string; prompt?: string }) =>
      runBrainTool("brain_create_chat", input, onRecord, () =>
        requireController().createChat(input),
      ),
  });

  const brain_switch_chat = tool({
    description: "Switch the active conversation in NEXORA AI by conversation_id.",
    inputSchema: z.object({ conversation_id: z.string().min(1) }),
    execute: async (input: { conversation_id: string }) =>
      runBrainTool("brain_switch_chat", input, onRecord, () =>
        requireController().switchChat(input.conversation_id),
      ),
  });

  const brain_rename_chat = tool({
    description: "Rename the active or target NEXORA AI conversation.",
    inputSchema: z.object({
      title: z.string().min(1),
      conversation_id: z.string().optional(),
    }),
    execute: async (input: { title: string; conversation_id?: string }) =>
      runBrainTool("brain_rename_chat", input, onRecord, () =>
        requireController().renameChat(input.title, input.conversation_id),
      ),
  });

  const brain_set_model = tool({
    description: "List models or switch the active model and/or reasoning effort (low, medium, high).",
    inputSchema: z.object({
      model_query: z.string().optional(),
      effort: z.enum(["low", "medium", "high"]).optional(),
    }),
    execute: async (input: {
      model_query?: string;
      effort?: "low" | "medium" | "high";
    }) =>
      runBrainTool("brain_set_model", input, onRecord, async () => {
        const ctrl = requireController();
        if (!input.model_query && !input.effort) {
          return ctrl.listModels();
        }
        return ctrl.setModelOrEffort({
          modelQuery: input.model_query,
          effort: input.effort,
        });
      }),
  });

  const brain_open_screen = tool({
    description: "Open a NEXORA AI screen: chat, browser, terminal, library, settings, or local-runtime.",
    inputSchema: z.object({
      screen: z.enum([
        "chat",
        "browser",
        "terminal",
        "library",
        "settings",
        "local-runtime",
      ]),
    }),
    execute: async (input: { screen: BrainScreenTarget }) =>
      runBrainTool("brain_open_screen", input, onRecord, () =>
        requireController().openScreen(input.screen),
      ),
  });

  const brain_resolve_approval = tool({
    description: "Approve or deny the currently waiting tool permission prompt in chat.",
    inputSchema: z.object({
      decision: z.enum(["approve", "deny"]),
    }),
    execute: async (input: { decision: "approve" | "deny" }) =>
      runBrainTool("brain_resolve_approval", input, onRecord, () =>
        requireController().resolvePendingApproval(input.decision),
      ),
  });

  const brain_checkpoint_create = tool({
    description: "Create a named workspace checkpoint snapshot before making edits.",
    inputSchema: z.object({
      label: z.string().optional(),
    }),
    execute: async (input: { label?: string }) =>
      runBrainTool("brain_checkpoint_create", input, onRecord, () =>
        captureWorkspaceCheckpoint({
          label: input.label ?? "Manual checkpoint",
        }),
      ),
  });

  const brain_checkpoint_list = tool({
    description: "List saved workspace checkpoints (and optionally diff one against current files).",
    inputSchema: z.object({
      diff_checkpoint_id: z.string().optional(),
    }),
    execute: async (input: { diff_checkpoint_id?: string }) =>
      runBrainTool("brain_checkpoint_list", input, onRecord, async () => {
        const checkpoints = await listCheckpoints();
        const diff = input.diff_checkpoint_id
          ? await diffWorkspaceAgainstCheckpoint(input.diff_checkpoint_id)
          : undefined;
        return { checkpoints, diff };
      }),
  });

  const brain_checkpoint_restore = tool({
    description: "Undo workspace changes back to a saved checkpoint_id.",
    inputSchema: z.object({
      checkpoint_id: z.string().min(1),
    }),
    execute: async (input: { checkpoint_id: string }) =>
      runBrainTool("brain_checkpoint_restore", input, onRecord, () =>
        restoreWorkspaceCheckpoint(input.checkpoint_id),
      ),
  });

  const brain_team_list = tool({
    description: "List configured multi-role Agent Teams or create a new engineering team.",
    inputSchema: z.object({
      create_name: z.string().optional(),
      create_description: z.string().optional(),
    }),
    execute: async (input: {
      create_name?: string;
      create_description?: string;
    }) =>
      runBrainTool("brain_team_list", input, onRecord, async () => {
        if (input.create_name?.trim()) {
          const created = await createTeam({
            name: input.create_name,
            description: input.create_description,
          });
          return { created, teams: await listTeams() };
        }
        return { teams: await listTeams() };
      }),
  });

  const brain_team_dispatch = tool({
    description: "Post a task goal to an Agent Team and dispatch its structured collaboration brief to the active chat.",
    inputSchema: z.object({
      team_id: z.string().min(1),
      goal: z.string().min(1),
    }),
    execute: async (input: { team_id: string; goal: string }) =>
      runBrainTool("brain_team_dispatch", input, onRecord, async () => {
        const teams = await listTeams();
        const team = teams.find((t) => t.id === input.team_id);
        if (!team) {
          throw new Error(`Team "${input.team_id}" not found.`);
        }
        await postTeamMessage({
          teamId: team.id,
          fromMember: "Brain",
          toMember: "All",
          content: input.goal,
          status: "dispatched",
        });
        const prompt = buildTeamOrchestrationPrompt(team, input.goal);
        await requireController().dispatchPrompt(prompt);
        return { ok: true, teamId: team.id, teamName: team.name };
      }),
  });

  const brain_global_context = tool({
    description: "Read or update NEXORA GLOBAL_CONTEXT.md rules and preview synced AGENTS.md/CLAUDE.md instructions.",
    inputSchema: z.object({
      content: z.string().optional(),
      project_title: z.string().optional(),
    }),
    execute: async (input: { content?: string; project_title?: string }) =>
      runBrainTool("brain_global_context", input, onRecord, async () => {
        const globalContext =
          input.content !== undefined
            ? await writeGlobalContext(input.content)
            : await readGlobalContext();
        const mem = getNexoraBrainController()?.getMemoryMarkdown() ?? null;
        return {
          globalContext,
          syncedHarnessContext: buildSyncedHarnessContext({
            globalContext,
            memoryMarkdown: mem,
            projectTitle: input.project_title,
          }),
        };
      }),
  });

  return {
    brain_list_chats,
    brain_create_chat,
    brain_switch_chat,
    brain_rename_chat,
    brain_set_model,
    brain_open_screen,
    brain_resolve_approval,
    brain_checkpoint_create,
    brain_checkpoint_list,
    brain_checkpoint_restore,
    brain_team_list,
    brain_team_dispatch,
    brain_global_context,
  };
}
