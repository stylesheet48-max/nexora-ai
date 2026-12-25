import { tool } from "ai";
import { z } from "zod";
import type { Repositories } from "@/core/db/database";
import type {
  ExternalFolderSession,
  ToolExecutionRecord,
} from "@/core/types/app-state";
import { adaptAiBridgeTool } from "./ai-tool-adapter";
import type { BridgeTool } from "./types";

export type PhoneBridgeGrant = {
  folder: ExternalFolderSession | null;
  workspace: boolean;
  skills: boolean;
  browser?: boolean;
  brain?: boolean;
};

/** Explicit allowlist. Never export every app tool or accept capabilities from a client. */
export async function createPhoneBridgeCapabilities(input: {
  grant: PhoneBridgeGrant;
  repositories: Repositories;
  onRecord: (record: ToolExecutionRecord) => void;
  onWorkspaceChanged?: () => Promise<void>;
}) {
  const { grant, repositories, onRecord } = input;
  const tools: BridgeTool[] = [];
  if (grant.folder) {
    // SAF document trees cannot contain host filesystem symlinks. Other platforms
    // need a symlink-aware resolver before folders can be shared safely.
    if (
      grant.folder.platform !== "android" ||
      !grant.folder.uri.startsWith("content://")
    )
      throw new Error(
        "Bridge folder access currently requires an Android document-tree grant.",
      );
    const { createExternalFolderTools } =
      await import("@/modules/tools/external-folder-tools");
    const folder = createExternalFolderTools({
      session: grant.folder,
      onRecord,
      // The bridge now forwards image bytes as MCP image content. The harness
      // decides whether its selected model can consume them.
      supportsImageInput: true,
    }).tools;
    // The folder grant is already the user's consent to read and edit this
    // tree. Expose the same file operations the direct agent has instead of a
    // read-only subset that forces the harness to fall back to host paths.
    const folderTools: [keyof typeof folder, string, boolean][] = [
      ["listDirectory", "phoneFolderList", true],
      ["read", "phoneFolderRead", true],
      ["glob", "phoneFolderGlob", true],
      ["grep", "phoneFolderGrep", true],
      ["viewFile", "phoneFolderViewFile", true],
      ["write", "phoneFolderWrite", false],
      ["edit", "phoneFolderEdit", false],
      ["createFile", "phoneFolderCreateFile", false],
      ["createDirectory", "phoneFolderCreateDirectory", false],
      ["deleteEntry", "phoneFolderDelete", false],
      ["moveEntry", "phoneFolderMove", false],
      ["renameEntry", "phoneFolderRename", false],
    ];
    for (const [key, name, readOnly] of folderTools)
      tools.push(adaptAiBridgeTool(name, folder[key], readOnly));
  }
  if (grant.workspace) {
    const { createWorkspaceTools } =
      await import("@/modules/tools/workspace-tools");
    const workspace = createWorkspaceTools({
      repository: repositories.workspaceRepository,
      onRecord,
      // viewFile/getVideoFrame/previewScene use this to return bytes instead of
      // telling the harness model it cannot see images. adaptAiBridgeTool then
      // converts those bytes into real MCP image content blocks.
      supportsImageInput: true,
    }).tools;
    // Keep the network-facing tools out of the bridge. The workspace grant is
    // about files and media the user already has on the phone.
    const workspaceTools: [keyof typeof workspace, boolean][] = [
      ["createFile", false],
      ["read", true],
      ["write", false],
      ["edit", false],
      ["listFiles", true],
      ["glob", true],
      ["grep", true],
      ["viewFile", true],
      ["downloadFile", false],
      ["updateDocument", false],
      ["mergeDocuments", false],
      ["splitDocument", false],
      ["mergePdfs", false],
      ["splitPdf", false],
      ["ocr", false],
      ["getVideoFrame", false],
      ["renderVideo", false],
      ["previewScene", false],
      ["previewMix", false],
      // Local media tools are safe to share and are referenced by the
      // renderVideo contract and html-video skill. Omitting them made the
      // harness announce a tool call the bridge never exposed, which ended the
      // turn without a response.
      ["analyzeAudio", false],
      ["transcribeAudio", false],
      ["textToSpeech", false],
      ["listVoices", true],
    ];
    for (const [name, readOnly] of workspaceTools)
      tools.push(adaptAiBridgeTool(name, workspace[name], readOnly));
  }
  if (grant.skills) {
    const { createSkillTools } =
      await import("@/modules/tools/built-in/skill-tools");
    const repository = {
      ...repositories.skillRepository,
      list: async () =>
        (await repositories.skillRepository.list()).filter(
          (skill) => skill.enabled,
        ),
    };
    const skills = createSkillTools({ repository, onRecord }).tools;
    const enabledSkills = await repository.list();
    const skillSummary = enabledSkills
      .slice(0, 40)
      .map((skill) => skill.title)
      .join(", ");
    tools.push(
      adaptAiBridgeTool(
        "listSkills",
        tool({
          description:
            "List the enabled NEXORA AI phone skills, separate from host-native skills. Load a matching skill with this server's skill tool before generating documents or videos." +
            (skillSummary
              ? ` Available at connection time: ${skillSummary}.`
              : ""),
          inputSchema: z.object({}),
          execute: async () =>
            (await repository.list()).map((skill) => ({
              name: skill.title,
              description: skill.description,
            })),
        }),
        true,
      ),
      adaptAiBridgeTool("skill", skills.skill, true),
      adaptAiBridgeTool("skillReadFile", skills.skillReadFile, true),
    );
  }
  if (grant.browser) {
    const [{ createBrowserTool }, { createBrowserMcpTools }] = await Promise.all([
      import("@/modules/tools/built-in/browser"),
      import("@/modules/tools/built-in/browser-mcp-tools"),
    ]);
    const browserParams = {
      repository: repositories.workspaceRepository,
      onRecord,
      supportsImageInput: true,
    };
    const browserTool = createBrowserTool(browserParams);
    const mcpBrowserTools = createBrowserMcpTools(browserParams);
    const browserEntries: [string, (typeof mcpBrowserTools)[keyof typeof mcpBrowserTools], boolean][] = [
      ["browser_open_url", mcpBrowserTools.browser_open_url, false],
      ["browser_list_tabs", mcpBrowserTools.browser_list_tabs, true],
      ["browser_switch_tab", mcpBrowserTools.browser_switch_tab, false],
      ["browser_close_tab", mcpBrowserTools.browser_close_tab, false],
      ["browser_read_page", mcpBrowserTools.browser_read_page, true],
      ["browser_find", mcpBrowserTools.browser_find, true],
      ["browser_get_page_text", mcpBrowserTools.browser_get_page_text, true],
      ["browser_computer", mcpBrowserTools.browser_computer, false],
      ["browser_form_input", mcpBrowserTools.browser_form_input, false],
      ["browser_eval_js", mcpBrowserTools.browser_eval_js, false],
      ["browser_get_console_logs", mcpBrowserTools.browser_get_console_logs, true],
      ["browser_get_network_logs", mcpBrowserTools.browser_get_network_logs, true],
      ["browser_toggle_devtools", mcpBrowserTools.browser_toggle_devtools, false],
      ["browser_set_view_mode", mcpBrowserTools.browser_set_view_mode, false],
      ["browser_lock", mcpBrowserTools.browser_lock, false],
    ];
    tools.push(adaptAiBridgeTool("browser", browserTool, false));
    for (const [name, browserMcpTool, readOnly] of browserEntries) {
      tools.push(adaptAiBridgeTool(name, browserMcpTool, readOnly));
    }
  }
  if (grant.brain ?? grant.workspace) {
    const [
      { createNexoraBrainMcpTools },
      { createMiniAppTools },
      { createNotesMcpTools },
    ] = await Promise.all([
      import("@/modules/tools/built-in/nexora-brain-mcp"),
      import("@/modules/tools/built-in/miniapp-tools"),
      import("@/modules/tools/built-in/notes-mcp-tools"),
    ]);
    const brainTools = createNexoraBrainMcpTools({ onRecord });
    const miniAppTools = createMiniAppTools({ onRecord });
    const notesTools = createNotesMcpTools({ onRecord });
    const brainEntries: [
      string,
      | (typeof brainTools)[keyof typeof brainTools]
      | (typeof miniAppTools)[keyof typeof miniAppTools]
      | (typeof notesTools)[keyof typeof notesTools],
      boolean,
    ][] = [
      ["brain_list_chats", brainTools.brain_list_chats, true],
      ["brain_create_chat", brainTools.brain_create_chat, false],
      ["brain_switch_chat", brainTools.brain_switch_chat, false],
      ["brain_rename_chat", brainTools.brain_rename_chat, false],
      ["brain_set_model", brainTools.brain_set_model, false],
      ["brain_open_screen", brainTools.brain_open_screen, false],
      ["brain_resolve_approval", brainTools.brain_resolve_approval, false],
      ["brain_checkpoint_create", brainTools.brain_checkpoint_create, false],
      ["brain_checkpoint_list", brainTools.brain_checkpoint_list, true],
      ["brain_checkpoint_restore", brainTools.brain_checkpoint_restore, false],
      ["brain_team_list", brainTools.brain_team_list, true],
      ["brain_team_dispatch", brainTools.brain_team_dispatch, false],
      ["brain_global_context", brainTools.brain_global_context, false],
      ["miniapp_list", miniAppTools.miniapp_list, true],
      ["miniapp_create", miniAppTools.miniapp_create, false],
      ["miniapp_delete", miniAppTools.miniapp_delete, false],
      ["notes_list", notesTools.notes_list, true],
      ["notes_create", notesTools.notes_create, false],
      ["notes_update", notesTools.notes_update, false],
      ["notes_todo_set_item", notesTools.notes_todo_set_item, false],
      ["notes_delete", notesTools.notes_delete, false],
    ];
    for (const [name, brainTool, readOnly] of brainEntries) {
      tools.push(adaptAiBridgeTool(name, brainTool, readOnly));
    }
  }
  // Publish committed phone files before the harness receives their workspace
  // links. A fire-and-forget record callback could leave the first embed
  // unresolved, and tools without records never refreshed the Library at all.
  for (const shared of tools) {
    if (shared.readOnly || !input.onWorkspaceChanged) continue;
    const execute = shared.execute;
    shared.execute = async (args, signal) => {
      try {
        return await execute(args, signal);
      } finally {
        // Refresh failures must not turn a successful write into a failed tool
        // result and encourage the harness to repeat the side effect.
        await input.onWorkspaceChanged?.().catch(() => {});
      }
    };
  }
  return tools;
}
