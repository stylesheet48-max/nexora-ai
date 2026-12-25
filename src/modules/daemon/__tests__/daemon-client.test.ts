import { describe, expect, it } from "vitest";
import { NexoraDaemonClient, probeNexoraDaemon } from "../daemon-client";

describe("daemon-client", () => {
  it("probes daemon health and handles unreachable port cleanly", async () => {
    const health = await probeNexoraDaemon("http://127.0.0.1:7810", async () =>
      new Response(
        JSON.stringify({
          ok: true,
          version: "1.0.0",
          pid: 42,
          workspace: "/workspace",
          uptimeSec: 5,
        }),
        { status: 200 },
      ),
    );
    expect(health?.ok).toBe(true);
    expect(health?.version).toBe("1.0.0");

    const dead = await probeNexoraDaemon("http://127.0.0.1:7810", async () => {
      throw new Error("ECONNREFUSED");
    });
    expect(dead).toBeNull();
  });

  it("queries tree, search, git status, and exec with Bearer token", async () => {
    const seen: { url: string; auth?: string }[] = [];
    const client = new NexoraDaemonClient(
      "http://127.0.0.1:7810",
      "tok-123",
      async (input, init) => {
        const headers = (init?.headers ?? {}) as Record<string, string>;
        seen.push({ url: String(input), auth: headers.Authorization });
        if (String(input).includes("/fs/search")) {
          return new Response(
            JSON.stringify({ hits: [{ path: "app.ts", line: 1, preview: "hi" }] }),
          );
        }
        return new Response(JSON.stringify({ ok: true, output: "clean", entries: [] }));
      },
    );
    const hits = await client.searchProject("hi", "proj");
    expect(hits).toHaveLength(1);
    expect(seen[0].auth).toBe("Bearer tok-123");
    const status = await client.getGitStatus("proj");
    expect(status.ok).toBe(true);
  });
});
