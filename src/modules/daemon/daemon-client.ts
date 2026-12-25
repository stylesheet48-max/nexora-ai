export const NEXORA_DAEMON_DEFAULT_URL = "http://127.0.0.1:7810";

export type NexoraDaemonHealth = {
  ok: boolean;
  version: string;
  pid: number;
  workspace: string;
  uptimeSec: number;
};

export type NexoraDaemonTreeEntry = {
  path: string;
  type: "file" | "dir";
  size: number;
};

export type NexoraDaemonSearchHit = {
  path: string;
  line: number;
  preview: string;
};

export async function probeNexoraDaemon(
  baseUrl = NEXORA_DAEMON_DEFAULT_URL,
  fetchImpl: typeof fetch = fetch,
): Promise<NexoraDaemonHealth | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1200);
  try {
    const res = await fetchImpl(`${baseUrl.replace(/\/$/, "")}/health`, {
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as NexoraDaemonHealth;
    return data?.ok ? data : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export class NexoraDaemonClient {
  private readonly baseUrl: string;
  private readonly token: string;
  private readonly fetchImpl: typeof fetch;

  constructor(
    baseUrl = NEXORA_DAEMON_DEFAULT_URL,
    token = "",
    fetchImpl: typeof fetch = fetch,
  ) {
    this.baseUrl = baseUrl;
    this.token = token;
    this.fetchImpl = fetchImpl;
  }

  private headers(): Record<string, string> {
    return this.token
      ? {
          Authorization: `Bearer ${this.token}`,
          "Content-Type": "application/json",
        }
      : { "Content-Type": "application/json" };
  }

  async getTree(projectPath = ""): Promise<NexoraDaemonTreeEntry[]> {
    const q = encodeURIComponent(projectPath);
    const res = await this.fetchImpl(`${this.baseUrl}/fs/tree?path=${q}`, {
      headers: this.headers(),
    });
    if (!res.ok) throw new Error(`Daemon /fs/tree failed (${res.status})`);
    const body = (await res.json()) as { entries?: NexoraDaemonTreeEntry[] };
    return body.entries ?? [];
  }

  async searchProject(
    query: string,
    projectPath = "",
  ): Promise<NexoraDaemonSearchHit[]> {
    const params = new URLSearchParams({ q: query, path: projectPath });
    const res = await this.fetchImpl(`${this.baseUrl}/fs/search?${params}`, {
      headers: this.headers(),
    });
    if (!res.ok) throw new Error(`Daemon /fs/search failed (${res.status})`);
    const body = (await res.json()) as { hits?: NexoraDaemonSearchHit[] };
    return body.hits ?? [];
  }

  async getGitStatus(projectPath = "") {
    const q = encodeURIComponent(projectPath);
    const res = await this.fetchImpl(`${this.baseUrl}/git/status?path=${q}`, {
      headers: this.headers(),
    });
    if (!res.ok) throw new Error(`Daemon /git/status failed (${res.status})`);
    return (await res.json()) as { ok: boolean; output: string };
  }

  async execInProject(command: string, cwd = "") {
    const res = await this.fetchImpl(`${this.baseUrl}/exec`, {
      method: "POST",
      headers: this.headers(),
      body: JSON.stringify({ command, cwd }),
    });
    if (!res.ok) throw new Error(`Daemon /exec failed (${res.status})`);
    return (await res.json()) as { exitCode: number; output: string };
  }
}
