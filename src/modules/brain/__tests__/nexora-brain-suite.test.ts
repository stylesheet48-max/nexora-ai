import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("expo-crypto", () => ({
  randomUUID: () => "12345678-90ab-cdef-1234-567890abcdef",
}));

vi.mock("expo-file-system", () => ({
  Paths: { document: "/mock-doc" },
  Directory: class {
    exists = false;
    constructor() {}
    create() {}
    list() {
      return [];
    }
  },
  File: class {
    exists = false;
    size = 0;
    constructor() {}
    create() {}
    write() {}
    text() {
      return Promise.resolve("");
    }
  },
}));

const { diffCheckpointMaps } = await import(
  "@/modules/checkpoints/checkpoint-store"
);
const {
  buildTeamOrchestrationPrompt,
  createTeam,
  listTeams,
  postTeamMessage,
  resetTeamsCacheForTests,
} = await import("@/modules/teams/team-store");
const { buildSyncedHarnessContext } = await import(
  "@/modules/memory/global-context-sync"
);
const { registerNexoraBrainController } = await import(
  "@/modules/brain/brain-controller"
);
const { createNexoraBrainMcpTools } = await import(
  "@/modules/tools/built-in/nexora-brain-mcp"
);
const { buildGeminiLiveSetupMessage } = await import(
  "@/modules/voice/gemini-live-protocol"
);

describe("nexora-brain-suite", () => {
  beforeEach(() => {
    resetTeamsCacheForTests();
  });

  it("computes added, modified, and deleted file diffs between checkpoints", () => {
    const changes = diffCheckpointMaps(
      { "a.ts": "line1\nline2", "old.ts": "bye" },
      { "a.ts": "line1\nchanged\nline3", "new.ts": "hello\nworld" },
    );
    expect(changes).toEqual([
      { path: "a.ts", status: "modified", addedLines: 2, removedLines: 1 },
      { path: "new.ts", status: "added", addedLines: 2, removedLines: 0 },
      { path: "old.ts", status: "deleted", addedLines: 0, removedLines: 1 },
    ]);
  });

  it("creates preset teams, posts messages, and formats collaboration prompts", async () => {
    const team = await createTeam({ name: "Core Builders" });
    expect(team.members.map((m) => m.role)).toEqual([
      "Architect",
      "Coder",
      "Reviewer",
    ]);
    await postTeamMessage({
      teamId: team.id,
      fromMember: "Architect",
      toMember: "Coder",
      content: "Keep checkpoint diffs clean.",
    });
    const refreshed = (await listTeams())[0];
    const prompt = buildTeamOrchestrationPrompt(refreshed, "Ship v3.4.0");
    expect(prompt).toContain("Team Collaboration Brief: Core Builders");
    expect(prompt).toContain("Keep checkpoint diffs clean.");
    expect(prompt).toContain("Ship v3.4.0");
  });

  it("combines Global Context and Memory into unified harness instructions", () => {
    const synced = buildSyncedHarnessContext({
      globalContext: "# Rules\n- Always verify.",
      memoryMarkdown: "- Uses pnpm.",
      projectTitle: "NEXORA",
    });
    expect(synced).toContain("<!-- Synced by NEXORA Brain for NEXORA -->");
    expect(synced).toContain("# Rules");
    expect(synced).toContain("## Shared Memory");
    expect(synced).toContain("- Uses pnpm.");
  });

  it("registers brain controller, exposes brain MCP tools, and includes Gemini Live declarations", async () => {
    const openScreen = vi.fn((screen: any) => ({ screen }));
    const unregister = registerNexoraBrainController({
      listChats: () => [{ id: "c1", title: "Main", pinned: false, active: true, modelId: "m1" }],
      createChat: async () => ({ id: "c2", title: "New" }),
      switchChat: async (id) => ({ id, title: "Switched" }),
      renameChat: async (title, id) => ({ id: id ?? "c1", title }),
      listModels: () => ({ currentEffort: "medium", models: [] }),
      setModelOrEffort: async () => ({ modelLabel: "Gemini", effort: "high" }),
      openScreen,
      resolvePendingApproval: async () => ({ resolved: true, toolName: "write" }),
      dispatchPrompt: async () => {},
      getMemoryMarkdown: () => "# Mem",
    });

    const tools = createNexoraBrainMcpTools();
    const out = await (
      tools.brain_open_screen as { execute: (input: { screen: string }, ctx: object) => Promise<unknown> }
    ).execute({ screen: "browser" }, {});
    expect(out).toEqual({ screen: "browser" });
    expect(openScreen).toHaveBeenCalledWith("browser");

    const setup = buildGeminiLiveSetupMessage();
    const decls = (setup.setup.tools as any)[0].functionDeclarations.map(
      (d: { name: string }) => d.name,
    );
    expect(decls).toEqual(
      expect.arrayContaining([
        "dispatch_to_agent",
        "brain_open_screen",
        "brain_manage_chat",
        "brain_set_model",
        "brain_resolve_approval",
        "brain_checkpoint",
        "brain_team_dispatch",
      ]),
    );
    unregister();
  });
});
