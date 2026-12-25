# 09 — Browser Engine v2: AntiGem `page-agent.js`, Eruda DevTools & WebView CDP

- **Status:** Completed (2026-12-25)
- **Priority:** P1
- **AntiGem Reference Sources:**
  - `antigem/app/src/main/assets/browser-mcp/page-agent.js` (`window.__antigemAgent` v11)
  - `antigem/app/src/main/assets/eruda/eruda.js` + `ui/browser/ErudaHelper.kt`
  - `antigem/app/src/main/java/ai/antigem/ui/browser/mcp/WebViewCdp.kt` & `CdpBrowserMux.kt`
  - `antigem/app/src/main/assets/browser-runtime/` (`browser-api.mjs`, `chrome-api.mjs`, `extension-host.mjs`)

## Missing Capabilities in NEXORA AI

1. Current `BRIDGE_SCRIPT` in `src/components/ui/browser-host.tsx` handles basic refs, text extraction, and clicks, but lacks AntiGem `page-agent.js` v11's self-healing `ref_N` metadata matching across SPA re-renders, `visualViewport` coordinate mapping, React/Vue synthetic input dispatch, and sensitive `autocomplete` (password/OTP/card) redaction.
2. Users have no in-app **F12 DevTools (Eruda)** button in `src/app/(root)/browser.tsx` to inspect DOM, console, or network requests on their phone.
3. External harnesses (`opencode`, `codex`, `claude`, `agy`) cannot attach Playwright or Puppeteer over **Chrome DevTools Protocol (CDP)** directly to live Android WebView tabs.
4. No Chrome-style WebView extension runtime (`chrome.*` / `browser-runtime` polyfills) for user/agent browser plugins.

## Target Files in NEXORA AI

- `assets/browser/page-agent.js` (adapted from `antigem/.../page-agent.js`)
- `assets/browser/eruda.js` (adapted from `antigem/.../eruda.js`)
- `src/components/ui/browser-host.tsx` (integrate `page-agent.js` v11 + Eruda injection toggle)
- `src/app/(root)/browser.tsx` (add DevTools toggle, shortcuts grid, resource blocker / network error drawer)
- `modules/browser-cdp/` (new Expo Kotlin module wrapping `WebViewCdp` + `CdpBrowserMux` localhost WebSocket muxer)
- `src/modules/preview/browser-session.ts` & `src/modules/tools/built-in/browser-mcp-tools.ts`

## Implementation Plan

1. **Import & Wire `page-agent.js` v11 Engine:**
   - Adapt `antigem/app/src/main/assets/browser-mcp/page-agent.js` into `browser-host.tsx` (`__nexoraAgent` alias + `BRIDGE_SCRIPT` bridge) with self-healing refs, landmark tree output, and sensitive field masking.
2. **In-App Eruda DevTools:**
   - Bundle `eruda.js` and add a **DevTools** button inside `browser.tsx` menu that injects/toggles Eruda cleanly on the active tab.
3. **WebView CDP Expo Module (`modules/browser-cdp`):**
   - Port `WebViewCdp.kt` + `CdpBrowserMux.kt` so `chromium.connectOverCDP("http://127.0.0.1:<port>")` in Playwright/Puppeteer discovers and drives NEXORA's active tabs.
4. **Browser Extensions & Resource Blocker:**
   - Expose extension injection hooks modeled on `browser-api.mjs` / `chrome-api.mjs` for custom user/agent browser scripts.

## Verification

- Verify all 13 `browser_*` MCP tools pass unit tests and work end-to-end on React SPAs with self-healing refs.
- Verify Eruda console opens on mobile & desktop WebView modes without blocking touch lock.
- Verify Playwright `connectOverCDP` attaches to a running tab on Android.
