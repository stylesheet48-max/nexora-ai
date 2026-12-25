# 21 — Lightweight On-Device Backend Daemon (`nexora-daemon` / AntiGem `agy_ide_bridge` Architecture)

- **Status:** Completed (2026-12-25)
- **Target Version:** `3.4.0`
- **Priority:** P1 (Architecture & APK Size Optimization)

## Why Have a Separate Backend Daemon (Like AntiGem)?

1. Keeps the Android APK UI thin and responsive so heavy IDE search, file watching, git diffs, interactive PTY terminals, CDP/network capture, and local AI harness bridging run out-of-process without blocking the JavaScript UI thread or bloating the React Native bundle.
2. Persists background servers/sessions reliably across screen navigation and shares a clean HTTP/WebSocket API between the mobile app, local CLIs (`opencode`, `codex`, `claude`, `dsh`), and optional PC LAN pairing.

## Plan

1. **Extract Heavy Runtime & IDE Workloads into `tools/nexora-daemon/` (Node 22+ / Go single binary downloaded into `$HOME/.nexora-ai/daemon` at bootstrap, NOT bundled inside the Android APK):**
   - Local HTTP + SSE/WebSocket server on `127.0.0.1:7810` (with bearer token from `~/.config/nexora-ai/bridge-token`).
   - Endpoints: `/fs/*` (tree, search, read/write, archive), `/git/*` (status, diff, commit, push, clone), `/pty/*` (multi-session WebSocket terminals), `/harnesses/*` (auto-start/health/proxy for OpenCode, Claude, Antigravity, dsh), `/checkpoints/*`.
2. **Pre-Built On-Demand Download & PRoot Auto-Start (`LocalLinuxRuntimeModule.kt`):**
   - Download daemon binary/script on demand during Linux bootstrap (keeping APK small!) and manage lifecycle via `startBackgroundProcess`.
3. **Thin Client Adapter in UI (`src/modules/daemon/daemon-client.ts`):**
   - Prefer fast localhost daemon calls when running, with seamless on-device `expo-file-system` / PRoot fallback when daemon is stopped.
