export type GitStatusEntry = {
  path: string;
  indexStatus: string;
  worktreeStatus: string;
  staged: boolean;
  unstaged: boolean;
  untracked: boolean;
};

export type DiffLine = {
  kind: "add" | "del" | "context";
  text: string;
};

export type DiffHunk = {
  header: string;
  lines: DiffLine[];
};

export type GitHubRepoSummary = {
  id: number;
  fullName: string;
  cloneUrl: string;
  description: string | null;
  private: boolean;
  updatedAt: string;
};

function shellSingleQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

/** Parses `git status --porcelain=v1` lines cleanly into structured entries. */
export function parseGitStatusPorcelain(raw: string): GitStatusEntry[] {
  const entries: GitStatusEntry[] = [];
  for (const line of raw.split(/\r?\n/)) {
    if (!line || line.length < 4) continue;
    const x = line[0];
    const y = line[1];
    const path = line.slice(3).trim();
    if (!path) continue;
    const untracked = x === "?" && y === "?";
    const staged = !untracked && x !== " ";
    const unstaged = !untracked && y !== " ";
    entries.push({
      path,
      indexStatus: x,
      worktreeStatus: y,
      staged,
      unstaged,
      untracked,
    });
  }
  return entries;
}

/** Parses unified diff hunks (`@@ ... @@`, `+`, `-`, context lines). */
export function parseUnifiedDiff(diffText: string): DiffHunk[] {
  const hunks: DiffHunk[] = [];
  let current: DiffHunk | null = null;

  for (const line of diffText.split(/\r?\n/)) {
    if (line.startsWith("@@")) {
      current = { header: line, lines: [] };
      hunks.push(current);
      continue;
    }
    if (!current) continue;
    if (line.startsWith("+") && !line.startsWith("+++")) {
      current.lines.push({ kind: "add", text: line });
    } else if (line.startsWith("-") && !line.startsWith("---")) {
      current.lines.push({ kind: "del", text: line });
    } else if (!line.startsWith("\\ No newline")) {
      current.lines.push({ kind: "context", text: line });
    }
  }

  return hunks;
}

/**
 * Generates safe shell commands to run git inside `/workspace` (PRoot)
 * while respecting `.git/info/exclude` protections.
 */
export function buildGitShellCommand(
  action:
    | { kind: "status" }
    | { kind: "diff"; path?: string; staged?: boolean }
    | { kind: "stage"; path: string }
    | { kind: "unstage"; path: string }
    | { kind: "commit"; message: string }
    | { kind: "pull" }
    | { kind: "push" }
    | { kind: "clone"; url: string; folder?: string },
): string {
  const prefix = "cd /workspace && ";
  switch (action.kind) {
    case "status":
      return `${prefix}git status --porcelain=v1 && git branch --show-current`;
    case "diff": {
      const flag = action.staged ? "--cached " : "";
      const target = action.path ? `-- ${shellSingleQuote(action.path)}` : "";
      return `${prefix}git diff ${flag}${target}`.trim();
    }
    case "stage":
      return `${prefix}git add -- ${shellSingleQuote(action.path)}`;
    case "unstage":
      return `${prefix}git reset HEAD -- ${shellSingleQuote(action.path)}`;
    case "commit":
      return `${prefix}git commit -m ${shellSingleQuote(action.message)}`;
    case "pull":
      return `${prefix}git pull --ff-only`;
    case "push":
      return `${prefix}git push`;
    case "clone": {
      const target = action.folder?.trim()
        ? ` ${shellSingleQuote(action.folder.trim())}`
        : "";
      return `${prefix}git clone --depth 1 ${shellSingleQuote(action.url)}${target}`;
    }
  }
}

export async function fetchGitHubRepositories(
  token: string,
  fetchImpl: typeof fetch = fetch,
): Promise<GitHubRepoSummary[]> {
  const clean = token.trim();
  if (!clean) throw new Error("GitHub Personal Access Token is required.");
  const response = await fetchImpl(
    "https://api.github.com/user/repos?per_page=50&sort=updated",
    {
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${clean}`,
      },
    },
  );
  if (!response.ok) {
    throw new Error(`GitHub API error: HTTP ${response.status}`);
  }
  const rows = (await response.json()) as {
    id: number;
    full_name: string;
    clone_url: string;
    description: string | null;
    private: boolean;
    updated_at: string;
  }[];
  return rows.map((r) => ({
    id: r.id,
    fullName: r.full_name,
    cloneUrl: r.clone_url,
    description: r.description,
    private: r.private,
    updatedAt: r.updated_at,
  }));
}
