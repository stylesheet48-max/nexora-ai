import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  hasBrowserHost: vi.fn(),
  requestBrowserCommand: vi.fn(),
  createDocumentFileFromFile: vi.fn(),
  onRecord: vi.fn(),
}));

vi.mock("@/core/services/workspace-file-service", () => ({
  createWorkspaceFileService: () => ({
    createDocumentFileFromFile: mocks.createDocumentFileFromFile,
  }),
  resolveWorkspaceFile: (relativePath: string) => ({
    uri: `file:///workspace/${relativePath}`,
  }),
}));

vi.mock("@/modules/preview/browser-session", () => ({
  hasBrowserHost: mocks.hasBrowserHost,
  requestBrowserCommand: mocks.requestBrowserCommand,
}));

vi.mock("expo-file-system", () => ({
  File: class {
    uri: string;
    constructor(uri: string) {
      this.uri = uri;
    }
  },
}));

const { createBrowserMcpTools } = await import(
  "@/modules/tools/built-in/browser-mcp-tools"
);

async function exec(tool: unknown, input: object) {
  return (
    tool as { execute: (input: object, opts: object) => Promise<unknown> }
  ).execute(input, {});
}

describe("browser-mcp-tools", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.hasBrowserHost.mockReturnValue(true);
  });

  it("blocks private/local URLs in browser_open_url while allowing public URLs", async () => {
    const tools = createBrowserMcpTools({
      repository: {} as never,
      onRecord: mocks.onRecord,
    });

    await expect(
      exec(tools.browser_open_url, { url: "http://127.0.0.1:8080" }),
    ).rejects.toThrow(/Blocked host/);

    mocks.requestBrowserCommand.mockResolvedValue({
      kind: "open_url",
      url: "https://example.com/",
      title: "Example",
      tabId: "tab-2",
    });

    const out = await exec(tools.browser_open_url, {
      url: "https://example.com",
      new_tab: true,
      mode: "desktop",
    });
    expect(out).toMatchObject({ kind: "open_url", tabId: "tab-2" });
    expect(mocks.requestBrowserCommand).toHaveBeenCalledWith(
      expect.objectContaining({
        command: {
          kind: "open_url",
          url: "https://example.com/",
          newTab: true,
          tabId: undefined,
          mode: "desktop",
        },
      }),
    );
  });

  it("supports tab list/switch/close, read_page, find, form_input, eval_js, and lock", async () => {
    const tools = createBrowserMcpTools({
      repository: {} as never,
      onRecord: mocks.onRecord,
    });
    mocks.requestBrowserCommand.mockResolvedValue({ ok: true });

    await exec(tools.browser_list_tabs, {});
    await exec(tools.browser_switch_tab, { tab_id: "tab-2" });
    await exec(tools.browser_close_tab, { tab_id: "tab-2" });
    await exec(tools.browser_read_page, { filter: "interactive" });
    await exec(tools.browser_find, { query: "Sign in" });
    await exec(tools.browser_form_input, { ref: "ref_1", value: "hello" });
    await exec(tools.browser_eval_js, { code: "document.title" });
    await exec(tools.browser_get_network_logs, { limit: 20 });
    await exec(tools.browser_toggle_devtools, { show: true });
    await exec(tools.browser_lock, { locked: false });

    expect(mocks.requestBrowserCommand).toHaveBeenCalledTimes(10);
  });
});
