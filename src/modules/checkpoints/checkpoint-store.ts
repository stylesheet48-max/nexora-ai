import * as Crypto from "expo-crypto";
import { Directory, File, Paths } from "expo-file-system";

export type CheckpointFileChange = {
  path: string;
  status: "added" | "modified" | "deleted";
  addedLines: number;
  removedLines: number;
};

export type CheckpointRecord = {
  id: string;
  label: string;
  conversationId: string | null;
  createdAt: string;
  fileCount: number;
  files: Record<string, string>;
};

export type CheckpointSummary = Omit<CheckpointRecord, "files">;

const MAX_CHECKPOINTS = 15;
const MAX_SNAPSHOT_FILE_BYTES = 512 * 1024;
const IGNORED_DIRS = new Set([
  ".git",
  "node_modules",
  ".expo",
  "dist",
  "dist-eas",
  ".eas-local",
  "antigem",
]);

function countLineDelta(before: string, after: string) {
  const beforeLines = before ? before.split("\n") : [];
  const afterLines = after ? after.split("\n") : [];
  let common = 0;
  const maxPrefix = Math.min(beforeLines.length, afterLines.length);
  while (common < maxPrefix && beforeLines[common] === afterLines[common]) {
    common += 1;
  }
  return {
    addedLines: Math.max(0, afterLines.length - common),
    removedLines: Math.max(0, beforeLines.length - common),
  };
}

/**
 * Pure diff helper comparing a saved checkpoint map against current workspace contents.
 */
export function diffCheckpointMaps(
  beforeFiles: Record<string, string>,
  currentFiles: Record<string, string>,
): CheckpointFileChange[] {
  const paths = new Set([
    ...Object.keys(beforeFiles),
    ...Object.keys(currentFiles),
  ]);
  const changes: CheckpointFileChange[] = [];

  for (const path of [...paths].sort()) {
    const prev = beforeFiles[path];
    const next = currentFiles[path];
    if (prev === undefined && next !== undefined) {
      changes.push({
        path,
        status: "added",
        addedLines: next ? next.split("\n").length : 0,
        removedLines: 0,
      });
    } else if (prev !== undefined && next === undefined) {
      changes.push({
        path,
        status: "deleted",
        addedLines: 0,
        removedLines: prev ? prev.split("\n").length : 0,
      });
    } else if (prev !== undefined && next !== undefined && prev !== next) {
      const delta = countLineDelta(prev, next);
      changes.push({
        path,
        status: "modified",
        ...delta,
      });
    }
  }

  return changes;
}

function getAppStorageDir() {
  return new Directory(Paths.document, "nexora-ai");
}

function getWorkspaceDir() {
  return new Directory(getAppStorageDir(), "workspace");
}

function getCheckpointsFile() {
  return new File(getAppStorageDir(), "checkpoints.json");
}

function ensureDir(dir: Directory) {
  if (!dir.exists) {
    dir.create({ idempotent: true, intermediates: true });
  }
}

async function readAllCheckpoints(): Promise<CheckpointRecord[]> {
  const file = getCheckpointsFile();
  if (!file.exists) return [];
  try {
    const parsed = JSON.parse(await file.text()) as CheckpointRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeAllCheckpoints(records: CheckpointRecord[]) {
  ensureDir(getAppStorageDir());
  const file = getCheckpointsFile();
  if (!file.exists) {
    file.create({ idempotent: true, intermediates: true });
  }
  file.write(JSON.stringify(records.slice(0, MAX_CHECKPOINTS)));
}

async function walkWorkspaceFiles(
  dir: Directory,
  prefix = "",
  out: Record<string, string> = {},
): Promise<Record<string, string>> {
  if (!dir.exists) return out;
  for (const entry of dir.list()) {
    const name = entry.name;
    if (!name) continue;
    const rel = prefix ? `${prefix}/${name}` : name;
    if (entry instanceof Directory) {
      if (IGNORED_DIRS.has(name)) continue;
      await walkWorkspaceFiles(entry, rel, out);
    } else if (entry instanceof File) {
      if ((entry.size ?? 0) > MAX_SNAPSHOT_FILE_BYTES) continue;
      try {
        out[rel] = await entry.text();
      } catch {
        // Skip binary/unreadable files cleanly.
      }
    }
  }
  return out;
}

export async function listCheckpoints(): Promise<CheckpointSummary[]> {
  const records = await readAllCheckpoints();
  return records.map(({ files: _files, ...summary }) => summary);
}

export async function getCheckpointById(
  id: string,
): Promise<CheckpointRecord | null> {
  const records = await readAllCheckpoints();
  return records.find((item) => item.id === id) ?? null;
}

export async function captureWorkspaceCheckpoint(input: {
  label: string;
  conversationId?: string | null;
}): Promise<CheckpointSummary> {
  const workspaceDir = getWorkspaceDir();
  ensureDir(workspaceDir);
  const files = await walkWorkspaceFiles(workspaceDir);
  const record: CheckpointRecord = {
    id: Crypto.randomUUID().slice(0, 12),
    label: input.label.trim() || "Workspace snapshot",
    conversationId: input.conversationId ?? null,
    createdAt: new Date().toISOString(),
    fileCount: Object.keys(files).length,
    files,
  };
  const existing = await readAllCheckpoints();
  await writeAllCheckpoints([record, ...existing]);
  const { files: _files, ...summary } = record;
  return summary;
}

export async function diffWorkspaceAgainstCheckpoint(
  checkpointId: string,
): Promise<CheckpointFileChange[]> {
  const checkpoint = await getCheckpointById(checkpointId);
  if (!checkpoint) {
    throw new Error(`Checkpoint "${checkpointId}" not found.`);
  }
  const currentFiles = await walkWorkspaceFiles(getWorkspaceDir());
  return diffCheckpointMaps(checkpoint.files, currentFiles);
}

export async function restoreWorkspaceCheckpoint(checkpointId: string): Promise<{
  checkpointId: string;
  restoredFiles: string[];
  removedFiles: string[];
}> {
  const checkpoint = await getCheckpointById(checkpointId);
  if (!checkpoint) {
    throw new Error(`Checkpoint "${checkpointId}" not found.`);
  }
  const workspaceDir = getWorkspaceDir();
  ensureDir(workspaceDir);
  const currentFiles = await walkWorkspaceFiles(workspaceDir);

  const restoredFiles: string[] = [];
  const removedFiles: string[] = [];

  for (const currentPath of Object.keys(currentFiles)) {
    if (!(currentPath in checkpoint.files)) {
      const target = new File(workspaceDir, ...currentPath.split("/"));
      if (target.exists) {
        target.delete();
        removedFiles.push(currentPath);
      }
    }
  }

  for (const [relPath, content] of Object.entries(checkpoint.files)) {
    if (currentFiles[relPath] === content) continue;
    const segments = relPath.split("/").filter(Boolean);
    if (segments.length > 1) {
      let parent = workspaceDir;
      for (const seg of segments.slice(0, -1)) {
        parent = new Directory(parent, seg);
        ensureDir(parent);
      }
    }
    const target = new File(workspaceDir, ...segments);
    if (!target.exists) {
      target.create({ idempotent: true, intermediates: true });
    }
    target.write(content);
    restoredFiles.push(relPath);
  }

  return {
    checkpointId: checkpoint.id,
    restoredFiles,
    removedFiles,
  };
}
