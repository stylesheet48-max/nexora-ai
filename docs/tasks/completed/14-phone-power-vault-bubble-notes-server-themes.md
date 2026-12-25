# 14 — Phone Power Suite: Encrypted Private Space, Notes & To-Do Hub, Floating Bubble, Server Mode & Themes/i18n

- **Status:** Completed (2026-12-25)
- **Priority:** P2
- **AntiGem Reference Sources:**
  - `antigem/app/src/main/java/ai/antigem/data/privatespace/` (Encrypted vault isolated from agents)
  - `antigem/app/src/main/java/ai/antigem/ui/notes/` & `data/notes/` (Persistent Notes & To-Dos)
  - `antigem/app/src/main/java/ai/antigem/ui/bubble/` (`FloatingBubbleView.kt`, `FloatingChatActivity.kt`)
  - `antigem/docs/remote-server.md`, `connect-to-pc-protocol.md`, `ui/settings/ServersSettingsScreen.kt`
  - `antigem/app/src/main/java/ai/antigem/theme/` & `i18n/`

## Missing Capabilities in NEXORA AI

1. **Private Space Vault:** NEXORA stores provider API keys in `secureSecretStore`, but has no user-facing encrypted **Private Space** for storing passwords, SSH keys, env secrets, and 2FA TOTP codes completely out of agent reach unless explicitly requested.
2. **Persistent Notes & To-Do Lists (`notes_mcp`):** While `todos.ts` exists per chat turn, there is no standalone **Notes & Checklists Hub** shared between the user and agents.
3. **Floating Chat Bubble / Overlay (`SYSTEM_ALERT_WINDOW`):** When an agent runs long builds in the background, users must switch back into NEXORA AI instead of using a floating mini bubble/overlay over other apps.
4. **Remote Server Mode & Connect-to-PC Profiles:** No saved Server/SSH-Tunnel profiles in Settings to drive an external VPS or PC harness cleanly when away from the LAN.
5. **Custom Themes, Wallpapers & Community Language Packs (`theme_mcp`, `language_mcp`):** Limited built-in theming; no Kannada/multi-language UI pack switcher or custom chat wallpaper engine.

## Target Files in NEXORA AI

- `src/app/(root)/settings/private-space.tsx` & `src/modules/security/private-space-vault.ts` (AES-GCM / `expo-secure-store` + `expo-local-authentication` biometric lock + TOTP generator)
- `src/app/(root)/notes.tsx`, `src/modules/notes/notes-store.ts`, & `src/modules/tools/built-in/notes-mcp-tools.ts`
- `modules/floating-bubble/` (optional Android `SYSTEM_ALERT_WINDOW` Expo Kotlin module showing active task count, quick chat/voice trigger)
- `src/app/(root)/settings/servers.tsx` (Local / Remote Server / SSH Tunnel profile switcher)
- `src/modules/theme/theme-store.ts`, `src/modules/i18n/` (UI string dictionary + Kannada `kn` + English `en` built-in packs + custom color/wallpaper themes)

## Implementation Plan

1. **Private Space & Biometric Lock:**
   - Dedicated locked vault screen for notes/passwords/2FA secrets with zero automatic exposure to agent prompts or backups.
2. **Notes & To-Do Hub + MCP Tools:**
   - Create markdown notes + checkable to-do lists accessible in app navigation and via `notes_list`, `notes_create`, `notes_todo_set_item`.
3. **Floating Overlay Bubble (`modules/floating-bubble`):**
   - Native Android foreground/overlay bubble displaying running task state (`idle`, `working`, `needs_approval`) with 1-tap return to active chat or voice call.
4. **Server Profiles & Kannada UI Localization:**
   - Multi-profile remote harness manager + clean Theme & Language switcher (including full Kannada UI translation!).

## Verification

- Unit tests for Private Space encryption/TOTP generation, Notes store CRUD, and Server profile validation.
- Manual Android test for biometric Private Space unlock, Kannada language switching, and floating overlay permission flow.
