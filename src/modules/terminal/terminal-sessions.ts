import type { LinuxDistroId } from "@/modules/runtime/local-cli-catalog";

export type TerminalSession = {
  id: string;
  title: string;
  distroId: LinuxDistroId;
  cwd: string;
  running: boolean;
  exitCode: number | null;
  output: string;
  history: string[];
  createdAt: number;
};

export type TerminalSessionSnapshot = {
  sessions: TerminalSession[];
  activeSessionId: string;
};

type TerminalListener = (snapshot: TerminalSessionSnapshot) => void;

const MAX_SCROLLBACK_CHARS = 36_000;
const MAX_HISTORY_ITEMS = 60;

let sessionSeq = 1;

function makeSession(options?: {
  title?: string;
  distroId?: LinuxDistroId;
  cwd?: string;
}): TerminalSession {
  const num = sessionSeq++;
  return {
    id: `term-${num}`,
    title: options?.title?.trim() || `Shell ${num}`,
    distroId: options?.distroId ?? "ubuntu-arm64",
    cwd: options?.cwd?.trim() || "/workspace",
    running: false,
    exitCode: null,
    output: "",
    history: [],
    createdAt: Date.now(),
  };
}

let sessionsState: TerminalSession[] = [makeSession()];
let activeSessionIdState = sessionsState[0].id;
const listeners = new Set<TerminalListener>();

function notify() {
  const snap = getTerminalSnapshot();
  for (const listener of [...listeners]) {
    listener(snap);
  }
}

export function getTerminalSnapshot(): TerminalSessionSnapshot {
  return {
    sessions: sessionsState.map((s) => ({ ...s, history: [...s.history] })),
    activeSessionId: activeSessionIdState,
  };
}

export function getTerminalSession(sessionId?: string): TerminalSession {
  const target = sessionId?.trim() || activeSessionIdState;
  return (
    sessionsState.find((s) => s.id === target) ??
    sessionsState.find((s) => s.id === activeSessionIdState) ??
    sessionsState[0]
  );
}

export function subscribeTerminalSessions(listener: TerminalListener): () => void {
  listeners.add(listener);
  listener(getTerminalSnapshot());
  return () => {
    listeners.delete(listener);
  };
}

export function createTerminalSession(options?: {
  title?: string;
  distroId?: LinuxDistroId;
  cwd?: string;
  activate?: boolean;
}): TerminalSession {
  const next = makeSession(options);
  sessionsState = [...sessionsState, next];
  if (options?.activate !== false) {
    activeSessionIdState = next.id;
  }
  notify();
  return { ...next };
}

export function switchTerminalSession(sessionId: string): TerminalSession {
  const found = sessionsState.find((s) => s.id === sessionId);
  if (!found) {
    throw new Error(`Terminal session "${sessionId}" not found.`);
  }
  activeSessionIdState = found.id;
  notify();
  return { ...found };
}

export function closeTerminalSessionState(sessionId: string): TerminalSessionSnapshot {
  const remaining = sessionsState.filter((s) => s.id !== sessionId);
  if (remaining.length === 0) {
    const fresh = makeSession();
    sessionsState = [fresh];
    activeSessionIdState = fresh.id;
  } else {
    sessionsState = remaining;
    if (activeSessionIdState === sessionId) {
      activeSessionIdState = remaining[remaining.length - 1].id;
    }
  }
  notify();
  return getTerminalSnapshot();
}

export function updateTerminalSession(
  sessionId: string,
  patch: Partial<Omit<TerminalSession, "id" | "createdAt">>,
) {
  sessionsState = sessionsState.map((s) =>
    s.id === sessionId ? { ...s, ...patch } : s,
  );
  notify();
}

export function appendTerminalOutput(sessionId: string, chunk: string) {
  if (!chunk) return;
  sessionsState = sessionsState.map((s) => {
    if (s.id !== sessionId) return s;
    const merged = s.output + chunk;
    const trimmed =
      merged.length > MAX_SCROLLBACK_CHARS
        ? merged.slice(-MAX_SCROLLBACK_CHARS)
        : merged;
    return { ...s, output: trimmed };
  });
  notify();
}

export function clearTerminalOutput(sessionId: string) {
  updateTerminalSession(sessionId, { output: "" });
}

export function pushTerminalHistory(sessionId: string, command: string) {
  const clean = command.trim();
  if (!clean) return;
  sessionsState = sessionsState.map((s) => {
    if (s.id !== sessionId) return s;
    const filtered = s.history.filter((h) => h !== clean);
    return {
      ...s,
      history: [clean, ...filtered].slice(0, MAX_HISTORY_ITEMS),
    };
  });
  notify();
}

export function stripAnsiCodes(value: string): string {
  return value.replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, "");
}

export function resetTerminalSessionsForTests() {
  sessionSeq = 1;
  sessionsState = [makeSession()];
  activeSessionIdState = sessionsState[0].id;
  notify();
}
