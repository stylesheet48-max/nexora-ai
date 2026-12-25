# 18 — Project Folder Workspace Selector, Full File Explorer & Coding IDE v2

- **Status:** Completed (2026-12-25)
- **Target Version:** `3.4.0`
- **Priority:** P0 (Core Feature)

## Problem Diagnosis (Verified in Codebase)

- `src/app/(root)/ide.tsx` only lists files inside a single fixed `nexora-ai/workspace` folder. There is no Project Picker to create/select separate project folders, no full File Explorer (Copy/Cut/Paste/Rename/Delete/Search), no HTML Live Preview, and no project-scoped Run Screen or integrated Terminal drawer.

## Implementation Plan

1. **Project & Folder Registry (`src/modules/ide/project-store.ts`):**
   - Multi-project selector (`ProjectPickerSheet`) tracking active project name, root folder path (`workspace/projects/<name>`, cloned repos, or custom folders), last opened tabs, and git branch.
   - **New Project Wizard (`NewProjectModal`):** Templates for Node/TypeScript, Python, Expo/React Native, HTML/CSS/JS Mini-App, or Blank Folder.
   - **Folder Browser (`FolderBrowserModal`):** Browse any subfolder under app workspace / PRoot `/workspace` (and import/export via Android document picker).
2. **Full File Explorer & Storage Analyzer (`src/components/ide/file-explorer.tsx`, `src/modules/ide/explorer-clipboard.ts`):**
   - Full file operations inside the selected project folder: Create File, Create Folder, Rename, Duplicate, **Copy / Cut / Paste (`ExplorerClipboard`)**, Delete, Filter/Sort, and **Project-Wide Search (`ProjectSearchPanel`)**.
   - **Storage Analyzer:** Shows folder & file sizes breakdown cleanly.
3. **Coding IDE v2 & Run Screen (`src/app/(root)/ide.tsx`, `src/components/ide/run-panel.tsx`):**
   - Project header bar with active Folder Switcher, **Terminal** button (opens `/terminal` inside active project folder), **Preview** button for HTML/Markdown files (`HtmlFilePreview`), **Git** tab (`GitSourceControl`), and **Run** tab/drawer (`RunPanel` auto-detecting `package.json` scripts, `python3`, `node`, or `sh` with live logs & Stop button).
   - Editor enhancements: line-number gutter, monospace font size toggle, dirty indicator, Undo/Redo stack, and Find in File.
4. **Sidebar Integration (`src/components/ui/app-sidebar.tsx`):**
   - Direct access to **Code IDE (Projects)**, **File Explorer**, and **Terminal**.
