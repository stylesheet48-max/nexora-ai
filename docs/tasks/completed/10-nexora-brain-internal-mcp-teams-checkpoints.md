# 10 — NEXORA Brain: Internal App-Control MCP, Agent Teams, Checkpoints & Unified Memory

- **Status:** Completed (2026-12-25)
- **Priority:** P0 (Core Intelligence & Orchestration Upgrade)
- **AntiGem Reference Sources:**
  - `antigem/docs/jarvis.md`, `app/src/main/java/ai/antigem/data/jarvis/` & `ui/jarvis/`
  - `antigem/app/src/main/java/ai/antigem/data/teams/` & `docs/teams/`
  - `antigem/agy_ide_bridge/pkg/checkpoint/` & `app/src/main/java/ai/antigem/data/checkpoint/`
  - `antigem/agy_ide_bridge/pkg/memory/` & `app/src/main/java/ai/antigem/data/context/`

## Missing Capabilities in NEXORA AI

1. **Self-Control Brain (`nexora_brain_mcp` / Jarvis MCP equivalent):** Currently Gemini Live Call (`use-gemini-live-call.ts`) only has one tool (`dispatch_to_agent`), and agents cannot autonomously create/fork/switch chats, switch AI models or reasoning effort, navigate app screens, inspect task progress, or answer queued agent permission prompts cleanly.
2. **Project Checkpoints (Auto Pre-Turn Snapshots & 1-Tap Undo):** Agents editing files have no automatic before/after snapshot safety net to roll back broken edits in one tap.
3. **Agent Teams (`Teams`):** NEXORA has single subagent calls (`agent-tools.ts`), but no persistent multi-role **Agent Teams** (e.g., Architect, Coder, Reviewer) with team chat, shared inbox, and per-member harness selection.
4. **Wake-Word / Always-Ready Hands-Free Mode & Unified Global Context:** Voice calls require opening the modal manually, and `GLOBAL_CONTEXT.md` + `MEMORY.md` are not uniformly injected across all harnesses (`agy`, `opencode`, `codex`, `claude`).

## Target Files in NEXORA AI

- `src/modules/tools/built-in/nexora-brain-mcp.ts` (internal app-control tools: `chat_create`, `chat_list`, `chat_switch`, `chat_fork`, `chat_set_model`, `chat_set_effort`, `app_open_screen`, `permission_resolve`, `checkpoint_restore`)
- `src/hooks/use-gemini-live-call.ts` (bind `nexora_brain_mcp` tools into Gemini Live function calling alongside `dispatch_to_agent`)
- `src/modules/checkpoints/checkpoint-store.ts` (lightweight workspace file snapshot + diff + 1-tap restore before each agent turn)
- `src/modules/teams/team-store.ts` & `src/modules/teams/team-orchestrator.ts` (multi-member AI teams + message bus)
- `src/modules/memory/global-context-sync.ts` (sync standing rules & memory to OpenCode, Codex, Claude, and Antigravity)
- `src/app/(root)/index.tsx` & `src/components/ui/chat-message.tsx` (checkpoint revert chip + team status badges)

## Implementation Plan

1. **NEXORA Brain App-Control Toolset:**
   - Implement structured tools for managing conversations, models, permissions, navigation, and background runs, and expose them to both **Gemini Live Voice Call** and **Phone Bridge MCP** (`nexora_brain`).
2. **Automatic Checkpoints & 1-Tap Undo:**
   - Snapshot modified workspace files (excluding `.git`, `node_modules`, `dist`, `antigem`) prior to each agent turn using content-addressed copies in app storage, showing an "Undo turn" / "View diff" action on assistant turns.
3. **Agent Teams & Shared Memory:**
   - Add Team definitions (name, role prompt, model/harness binding, isolated workdir option) and an asynchronous team message queue with team UI in the sidebar.
4. **Unified Global Context Sync:**
   - Auto-write shared instructions and user memory into `.nexora/GLOBAL_CONTEXT.md` and harness instruction files (`AGENTS.md`, `CLAUDE.md`) on opt-in.

## Verification

- Unit tests for checkpoint snapshot/restore without touching `.git` or ignored storage, brain tool validation, and team message routing.
- Live voice test: tell Gemini Live to switch models, open browser, or revert the last checkpoint.
