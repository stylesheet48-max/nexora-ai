# NEXORA AI — Task Tracking Workflow

This directory tracks all planned, active, and completed work in Markdown files.

## Folder Structure

- `docs/tasks/pending/` — Planned work items (`.md` files) with scope, target files, implementation steps, and verification criteria.
- `docs/tasks/completed/` — Completed task `.md` files moved here after implementation and verification finish.

## Workflow Rules

1. Plan every feature or bug fix in a numbered `.md` file inside `docs/tasks/pending/`.
2. Implement strictly following the active `.md` file's checklist and file list.
3. Verify tests, types, and runtime checks before marking a task complete.
4. Once finished, update the task's completion notes and move its `.md` file from `docs/tasks/pending/` to `docs/tasks/completed/`.

## Current Index

### Completed
- [00-v3.2.1-baseline-features.md](./completed/00-v3.2.1-baseline-features.md) — Baseline `v3.2.1` (Gemini Live voice call, Local Linux & CLI installer, initial Browser & MCP toggle, docs site).
- [01-fix-ci-bridge-browser-test.md](./completed/01-fix-ci-bridge-browser-test.md) — Fix Vitest CI failure in `src/modules/bridge/capabilities.test.ts`.
- [02-chrome-multitab-browser-core.md](./completed/02-chrome-multitab-browser-core.md) — Chrome-style multi-tab browser unifying user UI (`browser.tsx`) and agent host (`browser-host.tsx`).
- [03-antigem-style-browser-mcp-tools.md](./completed/03-antigem-style-browser-mcp-tools.md) — Full AntiGem-style `browser_mcp` toolset for OpenCode, Antigravity, Claude, and Codex.
- [04-ondevice-proot-and-cli-enhancements.md](./completed/04-ondevice-proot-and-cli-enhancements.md) — Bundled ARM64 PRoot binaries (`jniLibs`), `extractNativeLibs` plugin, background process lifecycle controls, and one-tap MCP sync for Codex, OpenCode, Claude & Antigravity.
- [05-optimize-download-speeds.md](./completed/05-optimize-download-speeds.md) — Optimize model, Linux rootfs, and CLI download speeds (256 KB buffers, 4-connection range downloads, fast CDN mirror, `ParallelDownloads = 10`, `--no-audit --no-fund`).
- [06-fix-ubuntu-rootfs-404.md](./completed/06-fix-ubuntu-rootfs-404.md) — Fix Ubuntu 24.04 rootfs HTTP 404 with live `SHA256SUMS` resolution and mirror fallbacks.
- [07-fix-model-download-parallel-retry.md](./completed/07-fix-model-download-parallel-retry.md) — Isolate parallel range staging files in `ModelDownloadWorker.kt` & `LocalLinuxRuntimeModule.kt` and clean up stale `v3.2.1` strings.
- [09-browser-engine-v2-page-agent-eruda-cdp.md](./completed/09-browser-engine-v2-page-agent-eruda-cdp.md) — AntiGem `page-agent.js` v11 DOM engine, in-app `eruda.js` DevTools, native WebView CDP server (`Playwright`/`Puppeteer`), and extension userscript runner.
- [10-nexora-brain-internal-mcp-teams-checkpoints.md](./completed/10-nexora-brain-internal-mcp-teams-checkpoints.md) — **NEXORA Brain**: internal app-control MCP (`brain_*`), Agent Teams, auto Project Checkpoints (1-tap Undo), and Global Context sync.
- [11-cli-runtime-proot-sigsys-dsh-backups.md](./completed/11-cli-runtime-proot-sigsys-dsh-backups.md) — PRoot DNS/CA/TLS hardening, DeepSeek Harness (`dsh`), Backup & Restore, and live Diagnostics HUD.
- [12-generative-ui-render-bundle-and-mini-apps.md](./completed/12-generative-ui-render-bundle-and-mini-apps.md) — In-chat `render-v1` interactive widgets (`html_app`, `mermaid`, `functionplot`, `jsxgraph`, `matter`, `smiles`, `tikz`) and sandboxed Mini-Apps runtime + MCP tools.
- [13-mobile-ide-git-diff-and-network-inspector.md](./completed/13-mobile-ide-git-diff-and-network-inspector.md) — Multi-tab Mobile IDE, Visual Git Source Control + Unified Diffs, GitHub PAT & Clone, and Network Inspector.
- [14-phone-power-vault-bubble-notes-server-themes.md](./completed/14-phone-power-vault-bubble-notes-server-themes.md) — Encrypted Private Space Vault, Notes & To-Do Hub (`notes_*`), Floating Chat Bubble, Remote Server Profiles, Themes & Kannada/English Language Packs.
- [15-fix-proot-ubuntu-dns-and-cli-bootstrap.md](./completed/15-fix-proot-ubuntu-dns-and-cli-bootstrap.md) — Fix PRoot Ubuntu DNS resolution, `APT::Sandbox::User "root"`, TAR hardlinks/long-links, `/root/.local/bin` PATH, Node 22 bootstrap, and **Repair & Bootstrap** UI.
- [16-chrome-browser-v3-fix-and-account-logins.md](./completed/16-chrome-browser-v3-fix-and-account-logins.md) — Fix GitHub-only browser bug, instant direct WebView navigation, Chrome Start Page, Chrome Mobile/Desktop UA, 3rd-party cookies + OAuth popups (`onOpenWindow`), Bookmarks, History, Find in Page, and `clearSiteData`.
- [17-dedicated-terminal-sessions-and-extra-keys.md](./completed/17-dedicated-terminal-sessions-and-extra-keys.md) — Dedicated interactive Multi-Session Terminal (`/terminal`), PRoot PTY `stdin` & chunk streaming, workspace `cwd` selector, Extra Keys bar, and Sidebar shortcut.
- [18-project-folder-workspace-file-explorer-and-ide.md](./completed/18-project-folder-workspace-file-explorer-and-ide.md) — Project Folder Picker & New Project Wizard (`PROJECT_TEMPLATES`), Full File Explorer (`Copy/Cut/Paste`, Rename, Search, Storage Breakdown), Run Panel (`package.json` & language auto-detection), HTML Live Preview & scoped Git.
- [19-antigem-design-themes-glassmorphism-wallpapers-and-pets.md](./completed/19-antigem-design-themes-glassmorphism-wallpapers-and-pets.md) — Compact `256px` 2-line Slim Sidebar with SVG brand mark, App-Wide Glassmorphism (`Card`, `Sidebar`, `useTheme`), Theme Gallery (`7` accents), Fonts & Text Scale, SVG Chat Wallpapers (`ChatWallpaperBackdrop`), and Screen Pet (`ScreenPetBadge`).
- [20-antigem-power-tools-adb-x11-storage-and-vscreen.md](./completed/20-antigem-power-tools-adb-x11-storage-and-vscreen.md) — Wireless ADB Connect (`/settings/adb`), Linux X11/noVNC GUI Desktop (`/desktop`), Custom Slash Commands (`/settings/slash-commands`), and Developer Logs Center (`/settings/developer-logs`).
- [21-lightweight-backend-daemon-bridge.md](./completed/21-lightweight-backend-daemon-bridge.md) — Zero-dependency `nexora-daemon` backend (`tools/nexora-daemon/daemon.mjs` on port `7810`) + `NexoraDaemonClient` adapter + `local-cli-catalog` entry.

### Pending
- None (`v3.4.0` feature roadmap & checklist complete).

- [08-v3.4.0-feature-roadmap.md](./completed/08-v3.4.0-feature-roadmap.md) — `v3.4.0` master roadmap & pre-release checklist (Completed).
