# 12 — Generative UI Render Bundle (`render-v1`) & Sandboxed Mini-Apps Runtime

- **Status:** Completed (2026-12-25)
- **Priority:** P1
- **AntiGem Reference Sources:**
  - `antigem/scripts/render_bundle/build_render_bundle.sh` & `app/src/main/assets/render/GUIDE.md`
  - `antigem/app/src/main/assets/mini-apps/` & `miniapp-sdk/`
  - `antigem/app/src/main/java/ai/antigem/data/miniapps/` & `ui/main/`

## Missing Capabilities in NEXORA AI

1. Chat markdown currently displays fenced blocks like `mermaid`, `html_app`, `functionplot`, `jsxgraph`, `matter`, `tikz`, and `smiles` mostly as static text/code blocks rather than live, touch-interactive widgets inside chat messages.
2. Users cannot package, install, or launch agent-built **Mini-Apps** (interactive calculators, trackers, tools, dashboards) with persistent key-value storage inside NEXORA AI.

## Target Files in NEXORA AI

- `assets/render-bundle/` (offline JS bundle or lightweight offline WebView renderer for Mermaid, FunctionPlot, JSXGraph, Matter.js, SmilesDrawer, TikZJax, and multi-file `html_app`)
- `src/components/ui/generative-ui-block.tsx` (Sandboxed auto-sizing `WebView` widget renderer for chat cards + full-screen expand button)
- `src/components/ui/markdown-view.tsx` & `src/components/ui/chat-message.tsx` (dispatch `html_app`, `mermaid`, `functionplot`, `jsxgraph`, `matter`, `smiles`, `tikz` blocks to `GenerativeUiBlock`)
- `src/modules/miniapps/miniapp-store.ts` & `src/modules/tools/built-in/miniapp-tools.ts` (tools for agents to create/update/launch mini-apps + per-app SQLite/AsyncStorage bridge)
- `src/app/(root)/library.tsx` (Mini-Apps launcher tab alongside Library)

## Implementation Plan

1. **Interactive Chat Canvas (`render-v1`):**
   - Render `html_app` (single or multi-block HTML/CSS/JS), `mermaid` diagrams, `functionplot`, `jsxgraph`, `matter` physics simulations, and `smiles` chemistry directly inside chat cards cleanly offline.
2. **Mini-Apps SDK & Developer Tools:**
   - Expose lightweight `miniapp_create`, `miniapp_write_files`, `miniapp_open`, and `miniapp_storage` tools so coding agents can generate standalone mini-apps on demand.
3. **Library Launcher UI:**
   - Add a **Mini Apps** section in `library.tsx` to pin, run full-screen, inspect console logs, and export `.nexapp` bundles.

## Verification

- Component tests verifying fenced block detection (`mermaid`, `html_app`, `functionplot`) and CSP/sandbox isolation (`allowFileAccess={false}` for untrusted origins, bridged message validation).
- Manual Android verification rendering an interactive `html_app` and `mermaid` flowchart in chat.
