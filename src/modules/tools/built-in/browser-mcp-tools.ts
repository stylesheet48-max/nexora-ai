import { tool } from "ai";
import { File } from "expo-file-system";
import { z } from "zod";

import {
  createWorkspaceFileService,
  resolveWorkspaceFile,
} from "@/core/services/workspace-file-service";
import {
  hasBrowserHost,
  requestBrowserCommand,
  type BrowserCommand,
  type BrowserCommandResult,
} from "@/modules/preview/browser-session";
import { checkUrl } from "@/modules/tools/built-in/fetch-page";
import { createRecord, summarizeValue } from "@/modules/tools/built-in/shared";
import type { WorkspaceToolFactoryParams } from "@/modules/tools/built-in/types";

function ensureAndroidBrowser() {
  if (!hasBrowserHost()) {
    throw new Error("The interactive browser is only available on Android builds.");
  }
}

async function runBrowserTool<T extends BrowserCommandResult>(
  toolName: string,
  command: BrowserCommand,
  onRecord: WorkspaceToolFactoryParams["onRecord"],
  abortSignal?: AbortSignal,
  formatOutput?: (result: T) => Promise<unknown> | unknown,
) {
  const inputSummary = summarizeValue(command);
  try {
    ensureAndroidBrowser();
    const raw = (await requestBrowserCommand({
      command,
      signal: abortSignal,
    })) as T;
    const output = formatOutput ? await formatOutput(raw) : raw;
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

/**
 * Dedicated AntiGem-style `browser_*` MCP tools backed by the shared multi-tab
 * Chrome-like BrowserHost so OpenCode, Antigravity, Claude, and Codex can
 * manage tabs, inspect DOM refs, read text/markdown/links, click/type, and
 * capture viewport screenshots cleanly.
 */
export function createBrowserMcpTools({
  onRecord,
  repository,
}: WorkspaceToolFactoryParams) {
  const workspaceService = createWorkspaceFileService(repository);

  const browser_open_url = tool({
    description:
      'Open a public http(s) URL in the active tab or a new tab, or pass "back", "forward", or "reload".',
    inputSchema: z.object({
      url: z.string().min(1),
      new_tab: z.boolean().optional(),
      tab_id: z.string().optional(),
      mode: z.enum(["mobile", "desktop"]).optional(),
    }),
    execute: async (
      input: {
        url: string;
        new_tab?: boolean;
        tab_id?: string;
        mode?: "mobile" | "desktop";
      },
      { abortSignal }: { abortSignal?: AbortSignal },
    ) => {
      const trimmed = input.url.trim();
      const lowered = trimmed.toLowerCase();
      if (lowered === "back" || lowered === "forward" || lowered === "reload") {
        return runBrowserTool(
          "browser_open_url",
          { kind: lowered, tabId: input.tab_id },
          onRecord,
          abortSignal,
        );
      }
      const checked = checkUrl(trimmed).toString();
      return runBrowserTool(
        "browser_open_url",
        {
          kind: "open_url",
          url: checked,
          newTab: input.new_tab,
          tabId: input.tab_id,
          mode: input.mode,
        },
        onRecord,
        abortSignal,
      );
    },
  });

  const browser_list_tabs = tool({
    description: "List all open browser tabs with id, URL, title, view mode, and lock state.",
    inputSchema: z.object({}),
    execute: async (_input: Record<string, never>, { abortSignal }: { abortSignal?: AbortSignal }) =>
      runBrowserTool("browser_list_tabs", { kind: "list_tabs" }, onRecord, abortSignal),
  });

  const browser_switch_tab = tool({
    description: "Switch the active browser tab by tab_id.",
    inputSchema: z.object({ tab_id: z.string().min(1) }),
    execute: async (input: { tab_id: string }, { abortSignal }: { abortSignal?: AbortSignal }) =>
      runBrowserTool(
        "browser_switch_tab",
        { kind: "switch_tab", tabId: input.tab_id },
        onRecord,
        abortSignal,
      ),
  });

  const browser_close_tab = tool({
    description: "Close a browser tab by tab_id (defaults to the active tab).",
    inputSchema: z.object({ tab_id: z.string().optional() }),
    execute: async (input: { tab_id?: string }, { abortSignal }: { abortSignal?: AbortSignal }) =>
      runBrowserTool(
        "browser_close_tab",
        { kind: "close_tab", tabId: input.tab_id },
        onRecord,
        abortSignal,
      ),
  });

  const browser_read_page = tool({
    description:
      "Read the page element tree with stable refs (ref_1, ref_2...) for interactive controls or all elements.",
    inputSchema: z.object({
      tab_id: z.string().optional(),
      filter: z.enum(["all", "interactive"]).optional(),
      ref_id: z.string().optional(),
      max_chars: z.number().int().positive().optional(),
    }),
    execute: async (
      input: {
        tab_id?: string;
        filter?: "all" | "interactive";
        ref_id?: string;
        max_chars?: number;
      },
      { abortSignal }: { abortSignal?: AbortSignal },
    ) =>
      runBrowserTool(
        "browser_read_page",
        {
          kind: "read_page",
          tabId: input.tab_id,
          filter: input.filter,
          refId: input.ref_id,
          maxChars: input.max_chars,
        },
        onRecord,
        abortSignal,
      ),
  });

  const browser_find = tool({
    description:
      "Find elements on the page by label, placeholder, or text and return matching ref IDs.",
    inputSchema: z.object({
      query: z.string().min(1),
      tab_id: z.string().optional(),
    }),
    execute: async (
      input: { query: string; tab_id?: string },
      { abortSignal }: { abortSignal?: AbortSignal },
    ) =>
      runBrowserTool(
        "browser_find",
        { kind: "find", query: input.query, tabId: input.tab_id },
        onRecord,
        abortSignal,
      ),
  });

  const browser_get_page_text = tool({
    description: "Extract the rendered page content as plain text, markdown, or links.",
    inputSchema: z.object({
      tab_id: z.string().optional(),
      format: z.enum(["text", "markdown", "links"]).optional(),
      max_chars: z.number().int().positive().optional(),
    }),
    execute: async (
      input: {
        tab_id?: string;
        format?: "text" | "markdown" | "links";
        max_chars?: number;
      },
      { abortSignal }: { abortSignal?: AbortSignal },
    ) =>
      runBrowserTool(
        "browser_get_page_text",
        {
          kind: "get_page_text",
          tabId: input.tab_id,
          format: input.format,
          maxChars: input.max_chars,
        },
        onRecord,
        abortSignal,
      ),
  });

  const browser_computer = tool({
    description:
      "Interact with the page via screenshot, left_click, double_click, type, key, scroll, scroll_to, or wait using ref IDs or coordinates.",
    inputSchema: z.object({
      action: z.enum([
        "screenshot",
        "left_click",
        "double_click",
        "type",
        "key",
        "scroll",
        "scroll_to",
        "wait",
      ]),
      tab_id: z.string().optional(),
      ref: z.string().optional(),
      coordinate: z.tuple([z.number(), z.number()]).optional(),
      text: z.string().optional(),
      scroll_direction: z.enum(["up", "down", "left", "right"]).optional(),
      scroll_amount: z.number().int().min(1).max(10).optional(),
      duration: z.number().min(0.1).max(10).optional(),
    }),
    execute: async (
      input: {
        action:
          | "screenshot"
          | "left_click"
          | "double_click"
          | "type"
          | "key"
          | "scroll"
          | "scroll_to"
          | "wait";
        tab_id?: string;
        ref?: string;
        coordinate?: [number, number];
        text?: string;
        scroll_direction?: "up" | "down" | "left" | "right";
        scroll_amount?: number;
        duration?: number;
      },
      { abortSignal }: { abortSignal?: AbortSignal },
    ) =>
      runBrowserTool(
        "browser_computer",
        {
          kind: "computer",
          tabId: input.tab_id,
          action: input.action,
          ref: input.ref,
          coordinate: input.coordinate,
          text: input.text,
          scrollDirection: input.scroll_direction,
          scrollAmount: input.scroll_amount,
          duration: input.duration,
        },
        onRecord,
        abortSignal,
        async (res) => {
          if (res.kind !== "computer" || !res.screenshot?.shots[0]) return res;
          const file = await workspaceService.createDocumentFileFromFile({
            source: new File(res.screenshot.shots[0].uri),
            mimeType: "image/png",
            name: `browser-shot-${Date.now()}.png`,
          });
          return {
            kind: res.kind,
            action: res.action,
            tabId: res.tabId,
            url: res.url,
            title: res.title,
            detail: res.detail,
            viewport: {
              fileId: file.id,
              displayName: file.displayName,
              link: `workspace://${file.id}`,
              uri: resolveWorkspaceFile(file.relativePath).uri,
              mimeType: "image/png",
              size: file.size ?? 0,
            },
          };
        },
      ),
  });

  const browser_form_input = tool({
    description: "Set the value of a form input, textarea, select, or checkbox by ref.",
    inputSchema: z.object({
      ref: z.string().min(1),
      value: z.union([z.string(), z.boolean()]),
      tab_id: z.string().optional(),
    }),
    execute: async (
      input: { ref: string; value: string | boolean; tab_id?: string },
      { abortSignal }: { abortSignal?: AbortSignal },
    ) =>
      runBrowserTool(
        "browser_form_input",
        {
          kind: "form_input",
          ref: input.ref,
          value: input.value,
          tabId: input.tab_id,
        },
        onRecord,
        abortSignal,
      ),
  });

  const browser_eval_js = tool({
    description: "Execute JavaScript inside the target browser tab and return the result.",
    inputSchema: z.object({
      code: z.string().min(1),
      tab_id: z.string().optional(),
    }),
    execute: async (
      input: { code: string; tab_id?: string },
      { abortSignal }: { abortSignal?: AbortSignal },
    ) =>
      runBrowserTool(
        "browser_eval_js",
        { kind: "eval_js", code: input.code, tabId: input.tab_id },
        onRecord,
        abortSignal,
      ),
  });

  const browser_get_console_logs = tool({
    description: "Read recent console logs and errors captured from the target browser tab.",
    inputSchema: z.object({
      tab_id: z.string().optional(),
      limit: z.number().int().min(1).max(120).optional(),
    }),
    execute: async (
      input: { tab_id?: string; limit?: number },
      { abortSignal }: { abortSignal?: AbortSignal },
    ) =>
      runBrowserTool(
        "browser_get_console_logs",
        { kind: "get_console_logs", tabId: input.tab_id, limit: input.limit },
        onRecord,
        abortSignal,
      ),
  });

  const browser_get_network_logs = tool({
    description: "Read recent fetch and XHR HTTP requests captured from the target browser tab.",
    inputSchema: z.object({
      tab_id: z.string().optional(),
      limit: z.number().int().min(1).max(120).optional(),
    }),
    execute: async (
      input: { tab_id?: string; limit?: number },
      { abortSignal }: { abortSignal?: AbortSignal },
    ) =>
      runBrowserTool(
        "browser_get_network_logs",
        { kind: "get_network_logs", tabId: input.tab_id, limit: input.limit },
        onRecord,
        abortSignal,
      ),
  });

  const browser_toggle_devtools = tool({
    description: "Show or hide the in-app Eruda DevTools inspector on the target browser tab.",
    inputSchema: z.object({
      tab_id: z.string().optional(),
      show: z.boolean().optional(),
    }),
    execute: async (
      input: { tab_id?: string; show?: boolean },
      { abortSignal }: { abortSignal?: AbortSignal },
    ) =>
      runBrowserTool(
        "browser_toggle_devtools",
        { kind: "toggle_devtools", tabId: input.tab_id, show: input.show },
        onRecord,
        abortSignal,
      ),
  });

  const browser_set_view_mode = tool({
    description: "Switch a browser tab between mobile and desktop view mode.",
    inputSchema: z.object({
      mode: z.enum(["mobile", "desktop"]),
      tab_id: z.string().optional(),
    }),
    execute: async (
      input: { mode: "mobile" | "desktop"; tab_id?: string },
      { abortSignal }: { abortSignal?: AbortSignal },
    ) =>
      runBrowserTool(
        "browser_set_view_mode",
        { kind: "set_view_mode", mode: input.mode, tabId: input.tab_id },
        onRecord,
        abortSignal,
      ),
  });

  const browser_lock = tool({
    description:
      "Lock or unlock user touch interaction on a browser tab (or all tabs when unlocking without tab_id).",
    inputSchema: z.object({
      locked: z.boolean().optional(),
      tab_id: z.string().optional(),
    }),
    execute: async (
      input: { locked?: boolean; tab_id?: string },
      { abortSignal }: { abortSignal?: AbortSignal },
    ) =>
      runBrowserTool(
        "browser_lock",
        { kind: "lock", locked: input.locked ?? true, tabId: input.tab_id },
        onRecord,
        abortSignal,
      ),
  });

  return {
    browser_open_url,
    browser_list_tabs,
    browser_switch_tab,
    browser_close_tab,
    browser_read_page,
    browser_find,
    browser_get_page_text,
    browser_computer,
    browser_form_input,
    browser_eval_js,
    browser_get_console_logs,
    browser_get_network_logs,
    browser_toggle_devtools,
    browser_set_view_mode,
    browser_lock,
  };
}
