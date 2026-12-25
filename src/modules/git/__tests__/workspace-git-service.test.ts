import { describe, expect, it } from "vitest";
import {
  buildGitShellCommand,
  fetchGitHubRepositories,
  parseGitStatusPorcelain,
  parseUnifiedDiff,
} from "../workspace-git-service";

describe("workspace-git-service", () => {
  it("parses git status porcelain entries accurately", () => {
    const entries = parseGitStatusPorcelain(
      "M  src/app.ts\n M README.md\n?? new.ts\n",
    );
    expect(entries).toEqual([
      {
        path: "src/app.ts",
        indexStatus: "M",
        worktreeStatus: " ",
        staged: true,
        unstaged: false,
        untracked: false,
      },
      {
        path: "README.md",
        indexStatus: " ",
        worktreeStatus: "M",
        staged: false,
        unstaged: true,
        untracked: false,
      },
      {
        path: "new.ts",
        indexStatus: "?",
        worktreeStatus: "?",
        staged: false,
        unstaged: false,
        untracked: true,
      },
    ]);
  });

  it("parses unified diff hunks into add, del, and context lines", () => {
    const diff = [
      "diff --git a/a.ts b/a.ts",
      "--- a/a.ts",
      "+++ b/a.ts",
      "@@ -1,2 +1,2 @@",
      " const x = 1;",
      "-const y = 2;",
      "+const y = 3;",
    ].join("\n");
    const hunks = parseUnifiedDiff(diff);
    expect(hunks).toHaveLength(1);
    expect(hunks[0].lines).toEqual([
      { kind: "context", text: " const x = 1;" },
      { kind: "del", text: "-const y = 2;" },
      { kind: "add", text: "+const y = 3;" },
    ]);
  });

  it("builds safe shell-quoted git commands and fetches GitHub repos", async () => {
    expect(buildGitShellCommand({ kind: "commit", message: "it's ok" })).toContain(
      "'it'\\''s ok'",
    );
    const repos = await fetchGitHubRepositories("ghp_test", async () =>
      new Response(
        JSON.stringify([
          {
            id: 1,
            full_name: "u/repo",
            clone_url: "https://github.com/u/repo.git",
            description: "Demo",
            private: false,
            updated_at: "2026-01-01T00:00:00Z",
          },
        ]),
        { status: 200 },
      ),
    );
    expect(repos[0].fullName).toBe("u/repo");
  });
});
