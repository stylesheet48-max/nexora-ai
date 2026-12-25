# 17 — Dedicated Interactive Multi-Session Terminal & Extra Keys Screen

- **Status:** Completed (2026-12-25)
- **Target Version:** `3.4.0`
- **Priority:** P0 (Core Feature)

## Problem Diagnosis (Verified in Codebase)

- `src/app/(root)/terminal.tsx` is currently only a read-only output viewer for `termux-stream` MCP tasks (`No command selected.` when opened manually).
- Users cannot open a dedicated interactive shell screen, manage multiple terminal tabs/sessions, navigate inside a chosen project folder, or send quick keys (`Ctrl+C`, `Tab`, `Esc`, arrow history).

## Implementation Plan

1. **Interactive PTY / Streaming Session Native Support (`modules/local-linux-runtime/`):**
   - Add persistent interactive shell session APIs to `LocalLinuxRuntimeModule.kt` & `modules/local-linux-runtime/index.ts`:
     - `startInteractiveSession(sessionId, distroId, cwd, command?)` — spawns a persistent `/bin/bash -il` (or `/bin/sh -l`) inside PRoot with `cd <cwd>`, keeping both `OutputStream` (`stdin`) and streaming `stdout/stderr` events (`onTerminalData`).
     - `writeTerminalInput(sessionId, data)` — writes commands, newlines, or control bytes (`\u0003` for `Ctrl+C`, `\u0004` for `Ctrl+D`, `\t` for `Tab`, ANSI arrows) to the live process `stdin`.
     - `closeTerminalSession(sessionId)` and `listTerminalSessions()`.
2. **Terminal Session Store (`src/modules/terminal/terminal-sessions.ts`):**
   - Manage multiple named terminal tabs (`Session 1`, `Build`, `OpenCode`, etc.), per-session `cwd` (bound to workspace or selected project folder), runtime mode (`ubuntu-arm64` / `arch-arm64` / `termux`), scrollback buffer, and command history (`↑/↓`).
3. **Full AntiGem-Style Terminal Screen (`src/app/(root)/terminal.tsx` + `src/components/terminal/`):**
   - **Header & Session Switcher Drawer:** Switch/add/rename/kill terminal sessions, badge showing active runtime & current project folder, 1-tap Folder Picker (`cd` into selected project), and quick launch presets (`bash`, `opencode`, `codex`, `claude`, `dsh`, `git status`).
   - **Terminal Display & Quick Input:** Crisp monospace scrollback output (clean ANSI color/strip rendering), instant command input bar + direct key injection.
   - **Extra Keys Bar (`ExtraKeysBar`):** Sticky `CTRL`, `ALT`, `ESC`, `TAB`, `/`, `-`, `|`, `~`, `↑`, `↓`, `CTRL+C`, `Clear`, `Paste` right above the keyboard (inspired by AntiGem `LocalTerminalDialog.kt` & `ExtraKeysEditor.kt`).
4. **Navigation Access:**
   - Wire `Terminal` shortcut prominently in `src/components/ui/app-sidebar.tsx` and "Open in Terminal" button inside Mobile IDE (`src/app/(root)/ide.tsx`).
