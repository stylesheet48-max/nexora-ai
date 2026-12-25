export type ProjectTemplateId = "blank" | "node-js" | "python" | "html-web";

export type ProjectTemplateDefinition = {
  id: ProjectTemplateId;
  label: string;
  description: string;
  files: Record<string, string>;
};

export type IdeProject = {
  id: string;
  name: string;
  /** Relative path under `nexora-ai/workspace` (`""` means workspace root). */
  relativePath: string;
  createdAt: number;
};

export type ExplorerClipboardMode = "copy" | "cut";

export type ExplorerClipboardState = {
  mode: ExplorerClipboardMode;
  items: string[];
};

export const PROJECT_TEMPLATES: readonly ProjectTemplateDefinition[] = [
  {
    id: "html-web",
    label: "HTML / CSS / JS App",
    description: "Responsive web starter with live in-app preview.",
    files: {
      "index.html": `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>NEXORA App</title>
  <link rel="stylesheet" href="style.css" />
</head>
<body>
  <main class="card">
    <h1>Hello NEXORA AI</h1>
    <p>Edit index.html, style.css, and app.js right on your phone.</p>
    <button id="btn">Tap Me</button>
  </main>
  <script src="app.js"></script>
</body>
</html>
`,
      "style.css": `body {
  font-family: system-ui, sans-serif;
  background: #0b101b;
  color: #e2e8f0;
  display: grid;
  place-items: center;
  min-height: 100vh;
  margin: 0;
}
.card {
  padding: 24px;
  border-radius: 16px;
  border: 1px solid rgba(255,255,255,0.14);
  background: rgba(255,255,255,0.06);
  max-width: 340px;
}
button {
  margin-top: 12px;
  padding: 10px 16px;
  border-radius: 10px;
  border: none;
  background: #5996ff;
  color: #fff;
  font-weight: 600;
}
`,
      "app.js": `document.getElementById("btn")?.addEventListener("click", () => {
  alert("Running inside NEXORA Mobile IDE!");
});
`,
    },
  },
  {
    id: "node-js",
    label: "Node.js Project",
    description: "JavaScript CLI / API starter with package.json.",
    files: {
      "package.json": JSON.stringify(
        {
          name: "nexora-node-app",
          version: "1.0.0",
          type: "module",
          scripts: {
            start: "node index.js",
          },
        },
        null,
        2,
      ) + "\n",
      "index.js": `console.log("Hello from NEXORA Node.js Workspace!");\n`,
    },
  },
  {
    id: "python",
    label: "Python Script",
    description: "Python 3 starter project.",
    files: {
      "main.py": `def main():\n    print("Hello from NEXORA Python Workspace!")\n\nif __name__ == "__main__":\n    main()\n`,
    },
  },
  {
    id: "blank",
    label: "Blank Folder",
    description: "Empty project folder with README.md.",
    files: {
      "README.md": `# New Project\n\nCreated in NEXORA Mobile IDE.\n`,
    },
  },
];

export function sanitizeProjectFolderName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

export function resolveProotProjectPath(relativePath: string): string {
  const clean = relativePath.trim().replace(/^\/+|\/+$/g, "");
  return clean ? `/workspace/${clean}` : "/workspace";
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export type RunPreset = {
  id: string;
  label: string;
  command: string;
};

export function detectRunPresets(options: {
  fileNames: string[];
  activeRelPath?: string | null;
  packageJsonText?: string | null;
}): RunPreset[] {
  const presets: RunPreset[] = [];
  if (options.packageJsonText) {
    try {
      const pkg = JSON.parse(options.packageJsonText) as {
        scripts?: Record<string, string>;
      };
      for (const name of Object.keys(pkg.scripts ?? {})) {
        presets.push({
          id: `npm-${name}`,
          label: `npm run ${name}`,
          command: `npm run ${name}`,
        });
      }
    } catch {
      // Ignore malformed package.json.
    }
  }

  const active = options.activeRelPath?.trim();
  if (active) {
    const ext = active.split(".").pop()?.toLowerCase();
    if (ext === "py") {
      presets.push({ id: "run-py", label: `python3 ${active}`, command: `python3 "${active}"` });
    } else if (ext === "js" || ext === "mjs") {
      presets.push({ id: "run-node", label: `node ${active}`, command: `node "${active}"` });
    } else if (ext === "sh") {
      presets.push({ id: "run-sh", label: `sh ${active}`, command: `sh "${active}"` });
    }
  }

  if (options.fileNames.includes("index.js") && !presets.some((p) => p.id === "run-node")) {
    presets.push({ id: "idx-js", label: "node index.js", command: "node index.js" });
  }
  if (options.fileNames.includes("main.py") && !presets.some((p) => p.id === "run-py")) {
    presets.push({ id: "main-py", label: "python3 main.py", command: "python3 main.py" });
  }
  return presets;
}

let clipboardState: ExplorerClipboardState | null = null;
let activeProjectState: IdeProject = {
  id: "root",
  name: "Workspace Root",
  relativePath: "",
  createdAt: 0,
};

export function getActiveIdeProject(): IdeProject {
  return { ...activeProjectState };
}

export function setActiveIdeProject(project: IdeProject) {
  activeProjectState = { ...project };
}

export function getExplorerClipboard(): ExplorerClipboardState | null {
  return clipboardState
    ? { mode: clipboardState.mode, items: [...clipboardState.items] }
    : null;
}

export function setExplorerClipboard(mode: ExplorerClipboardMode, items: string[]) {
  const clean = items.filter((p) => p.trim().length > 0);
  clipboardState = clean.length > 0 ? { mode, items: clean } : null;
}

export function clearExplorerClipboard() {
  clipboardState = null;
}
