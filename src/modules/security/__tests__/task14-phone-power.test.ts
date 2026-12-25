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
  },
  File: class {
    exists = false;
    constructor() {}
    create() {}
    write() {}
    text() {
      return Promise.resolve("[]");
    }
  },
}));

const { generateTotpCode } = await import(
  "@/modules/security/private-space-vault"
);
const {
  createNote,
  listNotes,
  resetNotesCacheForTests,
  toggleNoteTodoItem,
} = await import("@/modules/notes/notes-store");
const { createNotesMcpTools } = await import(
  "@/modules/tools/built-in/notes-mcp-tools"
);
const { buildSshTunnelCommand } = await import(
  "@/modules/runtime/server-profiles"
);
const { translateString } = await import("@/modules/i18n/language-pack");
const { setSelectedAccentPreset } = await import(
  "@/modules/theme/theme-presets"
);

describe("task 14 phone power suite", () => {
  beforeEach(() => {
    resetNotesCacheForTests();
  });

  it("generates deterministic RFC 6238 6-digit TOTP codes", () => {
    // Standard RFC 6238 test secret ("12345678901234567890" -> GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ) at t=59s -> 287082
    const res = generateTotpCode("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", 59_000, 30);
    expect(res.code).toBe("287082");
    expect(res.remainingSeconds).toBe(1);
  });

  it("manages notes, checklists, and notes MCP tools", async () => {
    const note = await createNote({
      title: "Release Tasks",
      todos: ["Test APK"],
    });
    const updated = await toggleNoteTodoItem(note.id, note.todos[0].id, true);
    expect(updated.todos[0].done).toBe(true);
    expect((await listNotes()).length).toBe(1);

    const tools = createNotesMcpTools();
    const out = (await (
      tools.notes_list as { execute: (input: object, ctx: object) => Promise<any> }
    ).execute({}, {})) as { notes: unknown[] };
    expect(out.notes).toHaveLength(1);
  });

  it("builds SSH tunnel commands, Kannada strings, and theme presets", () => {
    const ssh = buildSshTunnelCommand({
      id: "s1",
      name: "PC",
      mode: "ssh-tunnel",
      host: "10.0.0.5",
      port: 4096,
      sshUser: "dev",
      sshPort: 2222,
      updatedAt: "",
    });
    expect(ssh).toBe("ssh -N -p 2222 -L 4096:127.0.0.1:4096 dev@10.0.0.5");
    expect(translateString("privateSpace", "kn")).toContain("ಪ್ರೈವೇಟ್ ಸ್ಪೇಸ್");
    expect(setSelectedAccentPreset("emerald").hex).toBe("#10B981");
  });
});
