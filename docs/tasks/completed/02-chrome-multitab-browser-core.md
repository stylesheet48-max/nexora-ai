# 02 — Chrome-Style Multi-Tab Browser Core

- **Status:** Completed (2026-12-25)
- **Priority:** P1

## Problem

Currently, `src/app/(root)/browser.tsx` is a single standalone WebView, while `src/components/ui/browser-host.tsx` runs in a separate hidden WebView. There are no browser tabs, no shared session between the user's visible browser and agent automation, no desktop/mobile view toggle, and no agent lock indicator.

## Target Files

- `src/modules/preview/browser-session.ts` (shared multi-tab store & command queue)
- `src/components/ui/browser-host.tsx` (tabbed WebView runtime, DOM ref indexer, console/network capture)
- `src/app/(root)/browser.tsx` (Chrome-like tab strip, tab switcher drawer/sheet, omnibox URL/search bar, desktop/mobile toggle, agent-lock banner + Unlock button)

## Implementation Plan

1. **Shared Multi-Tab Browser Store (`browser-session.ts`):**
   - Maintain `tabs: BrowserTab[]` (`id`, `url`, `title`, `viewMode: "mobile" | "desktop"`, `isLoading`, `canGoBack`, `canGoForward`, `lockedByAgent`, `consoleLogs`, `networkErrors`) and `activeTabId`.
   - Support actions: `openUrl` (active tab or `new_tab`), `listTabs`, `switchTab`, `closeTab`, `setViewMode`, `setLock`, `back`, `forward`, `reload`.
2. **Unified WebView Engine (`browser-host.tsx` + `browser.tsx`):**
   - Replace the hidden duplicate WebView approach so commands execute on the real active tab session (with an off-screen fallback host only when the Browser screen is closed, preserving cookies/history/tabs in one shared pool or mounted WebView stack).
   - Upgrade injected `BRIDGE_SCRIPT` to assign stable `ref_N` IDs to interactive/visible DOM elements (`readPage`), resolve `find` queries by role/label/text, fill `form_input` fields, execute `eval_js`, and capture `console.error` / failed fetch/XHR logs.
3. **Chrome-Style UI (`src/app/(root)/browser.tsx`):**
   - Top Chrome-style omnibox with SSL/loading indicator, tab count pill (`[N]`) opening a visual Tab Switcher (create `+ New Tab`, switch, close), Desktop/Mobile mode toggle, and a clear "Controlled by Agent — Unlock" pill when locked.

## Verification

- Unit tests for multi-tab state transitions, tab creation/closing, lock/unlock, and viewMode switching in `src/modules/preview/__tests__/browser-session.test.ts`.
- Manual verification on Android: open multiple tabs, switch tabs, toggle Desktop mode, and watch agent navigation update the visible tab.
