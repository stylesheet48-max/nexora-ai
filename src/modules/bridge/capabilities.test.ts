import { describe, expect, it, vi } from "vitest";

const factoryParams = vi.hoisted(() => ({
  workspace: null as { supportsImageInput?: boolean } | null,
  folder: null as { supportsImageInput?: boolean } | null,
  browser: null as { supportsImageInput?: boolean } | null,
}));

vi.mock("@/modules/tools/built-in/browser", async () => {
  const { tool } = await import("ai");
  const { z } = await import("zod");
  return {
    createBrowserTool: (params: { supportsImageInput?: boolean }) => {
      factoryParams.browser = params;
      return tool({
        description: "Test browser",
        inputSchema: z.object({}),
        execute: async () => ({ ok: true }),
      });
    },
  };
});

vi.mock("@/modules/tools/built-in/browser-mcp-tools", async () => {
  const { tool } = await import("ai");
  const { z } = await import("zod");
  const make = (name: string) =>
    tool({
      description: `Test ${name}`,
      inputSchema: z.object({}),
      execute: async () => ({ name }),
    });
  return {
    createBrowserMcpTools: () =>
      new Proxy({}, { get: (_target, key) => make(String(key)) }),
  };
});

vi.mock("@/modules/tools/built-in/nexora-brain-mcp", async () => {
  const { tool } = await import("ai");
  const { z } = await import("zod");
  const make = (name: string) =>
    tool({
      description: `Test ${name}`,
      inputSchema: z.object({}),
      execute: async () => ({ name }),
    });
  return {
    createNexoraBrainMcpTools: () =>
      new Proxy({}, { get: (_target, key) => make(String(key)) }),
  };
});

vi.mock("@/modules/tools/built-in/miniapp-tools", async () => {
  const { tool } = await import("ai");
  const { z } = await import("zod");
  const make = (name: string) =>
    tool({
      description: `Test ${name}`,
      inputSchema: z.object({}),
      execute: async () => ({ name }),
    });
  return {
    createMiniAppTools: () =>
      new Proxy({}, { get: (_target, key) => make(String(key)) }),
  };
});

vi.mock("@/modules/tools/built-in/notes-mcp-tools", async () => {
  const { tool } = await import("ai");
  const { z } = await import("zod");
  const make = (name: string) =>
    tool({
      description: `Test ${name}`,
      inputSchema: z.object({}),
      execute: async () => ({ name }),
    });
  return {
    createNotesMcpTools: () =>
      new Proxy({}, { get: (_target, key) => make(String(key)) }),
  };
});

vi.mock("@/modules/tools/workspace-tools", async () => {
  const { tool } = await import("ai");
  const { z } = await import("zod");
  const make = (name: string) =>
    tool({
      description: `Test ${name}`,
      inputSchema: z.object({}),
      execute: async () => ({ name }),
    });
  return {
    createWorkspaceTools: (params: { supportsImageInput?: boolean }) => {
      factoryParams.workspace = params;
      return {
        // The production allowlist decides which keys are exposed; this proxy
        // only supplies a valid AI SDK tool for whichever key it asks for.
        tools: new Proxy({}, { get: (_target, key) => make(String(key)) }),
      };
    },
  };
});

vi.mock("@/modules/tools/external-folder-tools", async () => {
  const { tool } = await import("ai");
  const { z } = await import("zod");
  const make = (name: string) =>
    tool({
      description: `Test ${name}`,
      inputSchema: z.object({}),
      execute: async () => ({ name }),
    });
  return {
    createExternalFolderTools: (params: { supportsImageInput?: boolean }) => {
      factoryParams.folder = params;
      return {
        tools: new Proxy({}, { get: (_target, key) => make(String(key)) }),
      };
    },
  };
});

const { createPhoneBridgeCapabilities } = await import("./capabilities");

describe("phone bridge workspace tools", () => {
  it("shares the local media tools the render contract tells the agent to use", async () => {
    const tools = await createPhoneBridgeCapabilities({
      grant: { folder: null, workspace: true, skills: false },
      repositories: {} as never,
      onRecord: () => {},
    });
    const names = tools.map((tool) => tool.name);

    expect(names).toEqual(
      expect.arrayContaining([
        "transcribeAudio",
        "analyzeAudio",
        "textToSpeech",
        "listVoices",
        "brain_list_chats",
        "brain_checkpoint_create",
        "brain_checkpoint_restore",
        "brain_team_dispatch",
        "miniapp_list",
        "miniapp_create",
        "notes_list",
        "notes_create",
        "notes_todo_set_item",
      ]),
    );
  });

  it("lets shared viewFile tools return images to the harness", async () => {
    await createPhoneBridgeCapabilities({
      grant: { folder: null, workspace: true, skills: false },
      repositories: {} as never,
      onRecord: () => {},
    });
    expect(factoryParams.workspace?.supportsImageInput).toBe(true);

    await createPhoneBridgeCapabilities({
      grant: {
        folder: {
          uri: "content://shared/folder",
          displayName: "Shared",
          platform: "android",
          sourceType: "external-folder",
          grantedAt: new Date(0).toISOString(),
        },
        workspace: false,
        skills: false,
      },
      repositories: {} as never,
      onRecord: () => {},
    });
    expect(factoryParams.folder?.supportsImageInput).toBe(true);
  });

  it("still keeps network-facing tools out of the bridge", async () => {
    const tools = await createPhoneBridgeCapabilities({
      grant: { folder: null, workspace: true, skills: false },
      repositories: {} as never,
      onRecord: () => {},
    });
    const names = tools.map((tool) => tool.name);

    expect(names).not.toContain("browser");
    expect(names).not.toContain("fetchPage");
  });

  it("exposes the built-in browser tool over MCP when explicitly granted", async () => {
    const tools = await createPhoneBridgeCapabilities({
      grant: { folder: null, workspace: false, skills: false, browser: true },
      repositories: {} as never,
      onRecord: () => {},
    });
    const names = tools.map((tool) => tool.name);

    expect(names).toContain("browser");
    expect(names).toEqual(
      expect.arrayContaining([
        "browser_open_url",
        "browser_list_tabs",
        "browser_switch_tab",
        "browser_close_tab",
        "browser_read_page",
        "browser_find",
        "browser_get_page_text",
        "browser_computer",
        "browser_form_input",
        "browser_eval_js",
        "browser_get_console_logs",
        "browser_get_network_logs",
        "browser_toggle_devtools",
        "browser_set_view_mode",
        "browser_lock",
      ]),
    );
    expect(factoryParams.browser?.supportsImageInput).toBe(true);
  });
});
