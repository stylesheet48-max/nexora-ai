# 16 — Chrome Browser v3: Fix GitHub-Only Bug, Full Account Logins & AntiGem Browser Parity

- **Status:** Completed (2026-12-25)
- **Target Version:** `3.4.0`
- **Priority:** P0 (Critical Bug + Core UX)

## Problem Diagnosis (Verified in Codebase)

1. `src/modules/preview/browser-session.ts` hardcodes `DEFAULT_NEW_TAB_URL = "https://github.com/stylesheet48-max/nexora-ai"`, so initial startup and every `+ New Tab` open the GitHub repository instead of a real mobile browser home/search page.
2. `src/app/(root)/browser.tsx` routes user navigation (`Go`, `Back`, `Forward`, `Reload`) through `requestBrowserCommand(...)` -> `postCommand(...)` (`window.__nexoraAiBrowser.run(...)` inside `src/components/ui/browser-host.tsx`). On sites with strict CSP or while `BRIDGE_SCRIPT` hasn't booted, `postCommand` stalls until the 30-second timeout, keeping the previous GitHub page stuck on screen.
3. `<WebView>` in `browser-host.tsx` uses `androidLayerType="software"`, `setSupportMultipleWindows={false}`, default `; wv` Android WebView User-Agent (blocked by Google OAuth with `403 disallowed_useragent`), and omits `thirdPartyCookiesEnabled`, `sharedCookiesEnabled`, `domStorageEnabled`, and popup (`onOpenWindow`) handling required for real Android account logins.

## Implementation Plan

1. **Chrome Start Page & Bookmarks (`src/modules/preview/browser-session.ts`, `src/app/(root)/browser.tsx`):**
   - Change `DEFAULT_NEW_TAB_URL` to a Chrome-style Start Page / Google Search (`https://www.google.com` or rich quick-dial start page with Search bar, Quick Bookmarks, Recent History, and custom URL entry).
   - Add persistent Bookmarks, Browsing History, and Downloads list stored in SQLite/MMKV.
2. **Instant Native Navigation (`src/components/ui/browser-host.tsx`, `src/app/(root)/browser.tsx`):**
   - Add direct UI navigation helpers (`navigateTabDirect`, `goBackTabDirect`, `goForwardTabDirect`, `reloadTabDirect`, `stopTabDirect`) that update `WebView` `source` / native methods **immediately** without blocking on `postCommand`.
   - Keep `requestBrowserCommand` for MCP agents (`browser_mcp`) cleanly synchronized with live tab state.
3. **Full Account Login & Android Chrome WebView Parity (`src/components/ui/browser-host.tsx`):**
   - Use clean Chrome Android Mobile User-Agent (without `; wv`) in mobile mode and Chrome Desktop User-Agent in desktop mode so Google, GitHub, Microsoft, Anthropic, OpenAI, and Discord logins work seamlessly.
   - Enable `thirdPartyCookiesEnabled`, `sharedCookiesEnabled`, `domStorageEnabled`, `javaScriptEnabled`, `allowsFullscreenVideo`, `mixedContentMode="compatibility"`, `javaScriptCanOpenWindowsAutomatically`, and handle OAuth popups via `onOpenWindow` (opening popup flow cleanly in a linked tab).
   - Remove forced `androidLayerType="software"` for smooth hardware-accelerated rendering.
4. **AntiGem Browser UI Features (`src/app/(root)/browser.tsx`):**
   - Linear top progress bar during page load, Pull-to-Refresh / Stop button, Find-in-Page bar, Bookmarks/History drawer, Site Data & Cookies Clear option (Android `CookieManager`), Copy/Share URL, Open in External Browser, Desktop Mode toggle, and Eruda/CDP DevTools.
