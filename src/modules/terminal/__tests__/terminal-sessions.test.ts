import { beforeEach, describe, expect, it } from "vitest";
import {
  appendTerminalOutput,
  clearTerminalOutput,
  closeTerminalSessionState,
  createTerminalSession,
  getTerminalSession,
  getTerminalSnapshot,
  pushTerminalHistory,
  resetTerminalSessionsForTests,
  stripAnsiCodes,
  switchTerminalSession,
  updateTerminalSession,
} from "../terminal-sessions";

describe("terminal-sessions", () => {
  beforeEach(() => {
    resetTerminalSessionsForTests();
  });

  it("manages multi-tab terminal sessions, cwd, and cleanup", () => {
    expect(getTerminalSnapshot().sessions).toHaveLength(1);
    const s2 = createTerminalSession({
      title: "Build",
      distroId: "ubuntu-arm64",
      cwd: "/workspace/my-app",
    });
    expect(s2.id).toBe("term-2");
    expect(s2.cwd).toBe("/workspace/my-app");
    expect(getTerminalSnapshot().activeSessionId).toBe("term-2");

    switchTerminalSession("term-1");
    expect(getTerminalSnapshot().activeSessionId).toBe("term-1");

    closeTerminalSessionState("term-1");
    expect(getTerminalSnapshot().activeSessionId).toBe("term-2");

    const afterLast = closeTerminalSessionState("term-2");
    expect(afterLast.sessions).toHaveLength(1);
    expect(afterLast.sessions[0].id).toBe("term-3");
  });

  it("tracks scrollback output, deduplicated history, and ANSI stripping", () => {
    appendTerminalOutput("term-1", "\u001b[32mok\u001b[0m\n");
    expect(stripAnsiCodes(getTerminalSession("term-1").output)).toBe("ok\n");

    pushTerminalHistory("term-1", "ls -la");
    pushTerminalHistory("term-1", "git status");
    pushTerminalHistory("term-1", "ls -la");
    expect(getTerminalSession("term-1").history).toEqual([
      "ls -la",
      "git status",
    ]);

    updateTerminalSession("term-1", { running: true });
    expect(getTerminalSession("term-1").running).toBe(true);

    clearTerminalOutput("term-1");
    expect(getTerminalSession("term-1").output).toBe("");
  });
});
