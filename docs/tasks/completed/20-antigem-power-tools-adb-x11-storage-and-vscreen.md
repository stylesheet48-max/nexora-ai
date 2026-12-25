# 20 — AntiGem Power Tools: Wireless ADB, X11 Linux GUI Desktop, Developer Logs & Slash Commands

- **Status:** Completed (2026-12-25)
- **Target Version:** `3.4.0`
- **Priority:** P2 (Advanced System & Developer Utilities)

## Goal

Complete feature parity with AntiGem's remaining device-engineering & Linux desktop screens.

## Implementation Plan

1. **Wireless ADB Connect (`src/app/(root)/settings/adb.tsx`, `src/modules/runtime/adb-service.ts`):**
   - UI for Wireless Debugging `ip:port` + 6-digit pairing code and `adb` commands via PRoot `android-tools` / Termux.
   - Quick actions: list connected devices, view `logcat`, inspect installed packages, open shell.
2. **Linux X11 / Virtual GUI Desktop (`src/app/(root)/desktop.tsx`):**
   - Guided setup script inside PRoot Ubuntu/Arch (`xfce4` / `fluxbox` + `tigervnc` + `novnc`) and embedded WebView noVNC canvas (`http://127.0.0.1:6080`) for running GUI apps on the phone.
3. **Developer Logs & Troubleshooting Center (`src/app/(root)/settings/developer-logs.tsx`):**
   - Unified filterable viewer for Bridge logs, Browser Console/Network errors, PRoot runtime logs, and 1-tap bug report export.
4. **Custom Slash Commands Manager (`src/app/(root)/settings/slash-commands.tsx`):**
   - Create/edit custom `/command` prompt macros with variables (`{{selection}}`, `{{project}}`) accessible directly from the Chat composer.
