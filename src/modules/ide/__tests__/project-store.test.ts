import { beforeEach, describe, expect, it } from "vitest";
import {
  PROJECT_TEMPLATES,
  clearExplorerClipboard,
  detectRunPresets,
  formatBytes,
  getActiveIdeProject,
  getExplorerClipboard,
  resolveProotProjectPath,
  sanitizeProjectFolderName,
  setActiveIdeProject,
  setExplorerClipboard,
} from "../project-store";

describe("ide project-store", () => {
  beforeEach(() => {
    clearExplorerClipboard();
    setActiveIdeProject({
      id: "root",
      name: "Workspace Root",
      relativePath: "",
      createdAt: 0,
    });
  });

  it("sanitizes project folder names and resolves PRoot /workspace paths", () => {
    expect(sanitizeProjectFolderName("My Cool App!")).toBe("my-cool-app");
    expect(resolveProotProjectPath("")).toBe("/workspace");
    expect(resolveProotProjectPath("my-app")).toBe("/workspace/my-app");
    expect(PROJECT_TEMPLATES.map((t) => t.id)).toContain("html-web");
  });

  it("manages active project selection and copy/cut clipboard", () => {
    setActiveIdeProject({
      id: "demo",
      name: "demo",
      relativePath: "demo",
      createdAt: 100,
    });
    expect(getActiveIdeProject().relativePath).toBe("demo");

    setExplorerClipboard("copy", ["src/index.ts"]);
    expect(getExplorerClipboard()).toEqual({
      mode: "copy",
      items: ["src/index.ts"],
    });
    clearExplorerClipboard();
    expect(getExplorerClipboard()).toBeNull();
  });

  it("detects package.json scripts and language run presets", () => {
    const presets = detectRunPresets({
      fileNames: ["package.json", "index.js"],
      activeRelPath: "script.py",
      packageJsonText: JSON.stringify({
        scripts: { dev: "vite", test: "vitest" },
      }),
    });
    expect(presets.map((p) => p.label)).toEqual([
      "npm run dev",
      "npm run test",
      "python3 script.py",
      "node index.js",
    ]);
    expect(formatBytes(1536)).toBe("1.5 KB");
  });
});
