import { Directory, File, Paths } from "expo-file-system";

const GLOBAL_CONTEXT_FILENAME = "GLOBAL_CONTEXT.md";

function getAppDir() {
  return new Directory(Paths.document, "nexora-ai");
}

function getGlobalContextFile() {
  return new File(getAppDir(), GLOBAL_CONTEXT_FILENAME);
}

export const DEFAULT_GLOBAL_CONTEXT = [
  "# NEXORA Global Context",
  "",
  "- Prefer safe, tested edits and explain changes clearly.",
  "- Keep API keys, tokens, and personal storage out of commits and outputs.",
  "- Verify modified code before reporting completion.",
].join("\n");

/**
 * Pure helper assembling unified `AGENTS.md` / `CLAUDE.md` harness instructions
 * from standing Global Context rules and active Memory markdown.
 */
export function buildSyncedHarnessContext(input: {
  globalContext: string;
  memoryMarkdown?: string | null;
  projectTitle?: string | null;
  extraRules?: string | null;
}): string {
  const sections: string[] = [];
  const project = input.projectTitle?.trim();
  if (project) {
    sections.push(`<!-- Synced by NEXORA Brain for ${project} -->`);
  }
  const globalClean = input.globalContext.trim();
  if (globalClean) {
    sections.push(globalClean);
  }
  const memClean = input.memoryMarkdown?.trim();
  if (memClean) {
    sections.push("## Shared Memory\n\n" + memClean);
  }
  const extraClean = input.extraRules?.trim();
  if (extraClean) {
    sections.push("## Project Notes\n\n" + extraClean);
  }
  return sections.join("\n\n").trim() + "\n";
}

export async function readGlobalContext(): Promise<string> {
  try {
    const file = getGlobalContextFile();
    if (!file.exists) return DEFAULT_GLOBAL_CONTEXT;
    const text = (await file.text()).trim();
    return text || DEFAULT_GLOBAL_CONTEXT;
  } catch {
    return DEFAULT_GLOBAL_CONTEXT;
  }
}

export async function writeGlobalContext(content: string): Promise<string> {
  const normalized = content.trim() ? `${content.trim()}\n` : `${DEFAULT_GLOBAL_CONTEXT}\n`;
  try {
    const dir = getAppDir();
    if (!dir.exists) {
      dir.create({ idempotent: true, intermediates: true });
    }
    const file = getGlobalContextFile();
    if (!file.exists) {
      file.create({ idempotent: true, intermediates: true });
    }
    file.write(normalized);
  } catch {
    // Allow graceful fallback in test environments without native Paths.
  }
  return normalized;
}
