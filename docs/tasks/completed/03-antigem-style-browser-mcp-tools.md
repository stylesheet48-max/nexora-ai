# 03 — AntiGem-Style Browser MCP Tools for OpenCode, Antigravity, Claude & Codex

- **Status:** Completed (2026-12-25)
- **Priority:** P1 (Depends on Task 02)

## Problem

Currently only a single coarse `browser` tool is exposed over Phone Bridge MCP (`src/modules/bridge/capabilities.ts`). OpenCode, Antigravity, Claude Code, and Codex work much more reliably with dedicated AntiGem-style `browser_*` MCP tools (`browser_open_url`, `browser_list_tabs`, `browser_read_page`, `browser_computer`, etc.).

## Target Files

- `src/modules/tools/built-in/browser-mcp-tools.ts` (new dedicated tool factories)
- `src/modules/bridge/capabilities.ts` (expose `browser_*` tools when `grant.browser` is enabled)
- `src/modules/bridge/capabilities.test.ts` (unit tests for `browser_*` MCP exposure)
- `src/modules/harnesses/opencode-phone-tools.ts` & `src/modules/harnesses/acp-mcp.ts` (ensure `mobile_agent_phone` exposes browser tools cleanly within tool-name limits)
- `src/components/settings/phone-bridge-drawer.tsx` (Codex / OpenCode / Antigravity MCP config copy & status)

## Implementation Plan

1. **Dedicated Browser MCP Toolset:**
   - `browser_open_url` (`url`, `new_tab`, `tab_id`, `mode`)
   - `browser_list_tabs`
   - `browser_switch_tab` (`tab_id`)
   - `browser_close_tab` (`tab_id`)
   - `browser_read_page` (`tab_id`, `filter: "all" | "interactive"`, `ref_id`)
   - `browser_find` (`tab_id`, `query`)
   - `browser_get_page_text` (`tab_id`, `format: "text" | "markdown" | "links"`)
   - `browser_computer` (`action: "screenshot" | "left_click" | "type" | "key" | "scroll" | "wait"`, `ref`, `text`, `scroll_direction`, `tab_id`)
   - `browser_form_input` (`tab_id`, `ref`, `value`)
   - `browser_eval_js` (`tab_id`, `code`)
   - `browser_get_console_logs` (`tab_id`)
   - `browser_set_view_mode` (`tab_id`, `mode`)
   - `browser_lock` (`locked`, `tab_id`)
2. **Harness Compatibility (OpenCode, Antigravity, Claude, Codex):**
   - Keep tool names short and `[a-zA-Z0-9_-]` safe so `mcp_mobile_agent_phone_browser_*` stays well under ACP/OpenCode's 64-character limit.
   - Add a one-tap **Copy Codex MCP config (`~/.codex/config.toml`)** and **Auto-configure Local CLI MCP** helper in Phone Bridge / Local Runtime settings.

## Verification

- Vitest unit tests verifying all `browser_*` MCP tools register when `grant.browser === true` and stay hidden when `grant.browser` is false.
- End-to-end test via Phone Bridge MCP HTTP endpoint using `listTools` and `callTool` for tab open/read/click/screenshot.
