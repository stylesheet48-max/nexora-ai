import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("expo-crypto", () => ({
  randomUUID: () => "abcd1234-90ab-cdef-1234-567890abcdef",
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

const { isGenerativeUiLanguage, buildGenerativeUiHtml } = await import(
  "@/modules/miniapps/render-v1"
);
const { createMiniApp, deleteMiniApp, listMiniApps, resetMiniAppsCacheForTests } =
  await import("@/modules/miniapps/miniapp-store");
const { createMiniAppTools } = await import(
  "@/modules/tools/built-in/miniapp-tools"
);

describe("render-v1 and miniapps", () => {
  beforeEach(() => {
    resetMiniAppsCacheForTests();
  });

  it("recognizes render-v1 generative languages and builds interactive HTML", () => {
    expect(isGenerativeUiLanguage("html_app")).toBe(true);
    expect(isGenerativeUiLanguage("mermaid")).toBe(true);
    expect(isGenerativeUiLanguage("functionplot")).toBe(true);
    expect(isGenerativeUiLanguage("typescript")).toBe(false);

    const html = buildGenerativeUiHtml({
      language: "functionplot",
      content: JSON.stringify({ data: [{ fn: "x^2" }] }),
      dark: true,
    });
    expect(html).toContain("<canvas id=\"plot\"");
    expect(html).toContain("x^2");
  });

  it("creates, lists, and deletes mini-apps and exposes MCP tools", async () => {
    const initial = await listMiniApps();
    expect(initial.some((a) => a.id === "mini-pomodoro")).toBe(true);

    const created = await createMiniApp({
      name: "Unit Converter",
      html: "<h1>Converter</h1>",
    });
    expect((await listMiniApps()).some((a) => a.id === created.id)).toBe(true);

    const tools = createMiniAppTools();
    const res = (await (
      tools.miniapp_create as { execute: (input: object, ctx: object) => Promise<any> }
    ).execute({ name: "Calc", html: "<p>Calc</p>" }, {})) as { id: string };
    expect(res.id).toBeTruthy();

    expect(await deleteMiniApp(created.id)).toBe(true);
  });
});
