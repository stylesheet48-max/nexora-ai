# 13 — Mobile IDE, Visual Git Source Control, GitHub Flow & Network Inspector

- **Status:** Completed (2026-12-25)
- **Priority:** P2
- **AntiGem Reference Sources:**
  - `antigem/app/src/main/java/ai/antigem/ui/ide/` (`IdeScreen.kt`, `CodeEditorView.kt`, `GitSourceControlView.kt`, `UnifiedDiffViewer.kt`, `IdeExecutionRunner.kt`)
  - `antigem/app/src/main/java/ai/antigem/ui/settings/GitHubScreen.kt`
  - `antigem/app/src/main/java/ai/antigem/ui/components/NetworkInspectorDialog.kt` & `netcap/`

## Missing Capabilities in NEXORA AI

1. NEXORA has `code-preview-dialog.tsx`, but lacks a full multi-tab **Mobile IDE Workspace** with file tree sidebar, syntax-highlighted editing, undo/redo, and 1-tap Run output drawer.
2. No **Visual Git Source Control** panel (view changed files, inline `+/-` Unified Diff viewer, stage/unstage, branch selector, stash, commit, pull, and push) or one-tap **GitHub Repo Browser & Clone**.
3. No structured **Network Request Inspector** in the browser/workspace to replay or inspect HTTP requests & headers (beyond simple failed URL strings).

## Target Files in NEXORA AI

- `src/app/(root)/ide.tsx` (multi-tab code editor, file tree drawer, quick run terminal sheet)
- `src/components/ide/git-source-control.tsx` & `src/components/ide/unified-diff-viewer.tsx`
- `src/modules/git/workspace-git-service.ts` (isomorphic-git / local PRoot git + GitHub REST/OAuth repo search & clone)
- `src/app/(root)/settings/github.tsx` (GitHub sign-in via PAT / device OAuth, git author config, repository list & 1-tap clone)
- `src/components/ui/network-inspector-modal.tsx` (inspect/copy cURL/replay captured WebView fetch/XHR requests)

## Implementation Plan

1. **IDE Tab Screen (`src/app/(root)/ide.tsx`):**
   - Multi-tab editor supporting workspace & PRoot files, search/replace, line numbers, syntax highlighting, and integrated "Ask Agent about selection" action.
2. **Visual Git & Unified Diff:**
   - Parse `git status --porcelain` and `git diff` cleanly into collapsible unified hunks with Stage/Unstage, Commit, Branch switch, Pull, and Push buttons.
3. **GitHub Settings & Quick Clone:**
   - Securely store GitHub credentials in `secureSecretStore`, list user repos, and clone directly into `workspace/` with `.git/info/exclude` protections.
4. **WebView Network Inspector:**
   - Capture full request/response metadata (`method`, `url`, `status`, `durationMs`, redacted headers, preview body) in `browser-host.tsx` for interactive inspection and cURL export.

## Verification

- Unit tests for unified diff parser and `git status --porcelain` parsing.
- Manual test: edit a file in IDE, view colored diff, stage, commit, and inspect WebView network capture.
