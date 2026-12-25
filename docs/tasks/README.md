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

### Pending
_(All planned tasks are complete!)_
