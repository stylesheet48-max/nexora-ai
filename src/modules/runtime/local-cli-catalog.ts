export type LinuxDistroId = "arch-arm64" | "ubuntu-arm64";

export type LinuxDistroDefinition = {
  id: LinuxDistroId;
  label: string;
  description: string;
  url: string;
  fallbackUrls?: readonly string[];
  sha256SumsUrl?: string;
  bootstrapCommand: string;
};

export type LocalCliToolId =
  | "opencode"
  | "codex"
  | "antigravity"
  | "claude"
  | "dsh"
  | "nexora-daemon";

export type LocalCliToolDefinition = {
  id: LocalCliToolId;
  label: string;
  description: string;
  packageName: string;
  installCommand: string;
  termuxInstallCommand: string;
  launchCommand: string;
  port: number | null;
  harnessId: "opencode" | "antigravity" | "claude" | null;
  localUrl: string | null;
};

export const LOCAL_LINUX_DISTROS: readonly LinuxDistroDefinition[] = [
  {
    id: "arch-arm64",
    label: "Arch Linux ARM64",
    description:
      "Arch Linux ARM rootfs (fast HTTPS CDN mirror) with ParallelDownloads, pacman, Node.js, git, and curl.",
    url: "https://fl.us.mirror.archlinuxarm.org/os/ArchLinuxARM-aarch64-latest.tar.gz",
    fallbackUrls: [
      "https://de3.mirror.archlinuxarm.org/os/ArchLinuxARM-aarch64-latest.tar.gz",
      "http://os.archlinuxarm.org/os/ArchLinuxARM-aarch64-latest.tar.gz",
    ],
    bootstrapCommand: [
      "sed -i 's/^#\\?ParallelDownloads.*/ParallelDownloads = 10/' /etc/pacman.conf",
      "pacman-key --init",
      "pacman-key --populate archlinuxarm",
      "pacman -Syu --noconfirm nodejs npm git curl ca-certificates",
      "npm install -g --no-audit --no-fund pnpm",
    ].join(" && "),
  },
  {
    id: "ubuntu-arm64",
    label: "Ubuntu 24.04 ARM64",
    description: "Lightweight Ubuntu Base rootfs with apt, Node.js, git, and curl.",
    url: "https://cdimage.ubuntu.com/ubuntu-base/releases/24.04/release/ubuntu-base-24.04.5-base-arm64.tar.gz",
    fallbackUrls: [
      "https://cdimage.ubuntu.com/ubuntu-base/releases/24.04/release/ubuntu-base-24.04.4-base-arm64.tar.gz",
      "https://cdimage.ubuntu.com/ubuntu-base/releases/24.04/release/ubuntu-base-24.04.3-base-arm64.tar.gz",
    ],
    sha256SumsUrl:
      "https://cdimage.ubuntu.com/ubuntu-base/releases/24.04/release/SHA256SUMS",
    bootstrapCommand: [
      "export DEBIAN_FRONTEND=noninteractive",
      "mkdir -p /etc/apt/apt.conf.d /root/.local/bin",
      "printf 'APT::Sandbox::User \"root\";\\nAcquire::Retries \"3\";\\n' > /etc/apt/apt.conf.d/01-nexora-proot",
      "apt-get update -o Acquire::Retries=3",
      "apt-get install -y --no-install-recommends curl git ca-certificates xz-utils",
      "(if [ \"$(node -p 'parseInt(process.versions.node,10)' 2>/dev/null || echo 0)\" -lt 22 ]; then DIST=https://nodejs.org/dist/latest-v22.x; FILE=$(curl -fsSL \"$DIST/SHASUMS256.txt\" | awk '/linux-arm64\\.tar\\.xz$/ {print $2; exit}'); { [ -n \"$FILE\" ] && curl -fSL --retry 3 \"$DIST/$FILE\" -o /tmp/node22.tar.xz && tar -xJf /tmp/node22.tar.xz -C /usr/local --strip-components=1 && rm -f /tmp/node22.tar.xz; } || apt-get install -y --no-install-recommends nodejs npm; fi)",
      "npm install -g --no-audit --no-fund pnpm",
      "node -v && npm -v && pnpm -v",
    ].join(" && "),
  },
] as const;

const FAST_NPM_FLAGS = "--no-audit --no-fund";
const NPM_BOOTSTRAP_GUARD =
  "(command -v npm >/dev/null 2>&1 || { echo 'Error: Node.js/npm missing. Tap Repair & Bootstrap first.'; exit 1; })";

export const LOCAL_CLI_TOOLS: readonly LocalCliToolDefinition[] = [
  {
    id: "opencode",
    label: "OpenCode",
    description: "OpenCode coding agent + local server on port 4096.",
    packageName: "opencode-ai",
    installCommand: `${NPM_BOOTSTRAP_GUARD} && npm install -g ${FAST_NPM_FLAGS} opencode-ai && opencode --version`,
    termuxInstallCommand: `pkg update -y && pkg install -y nodejs-lts git && npm install -g ${FAST_NPM_FLAGS} opencode-ai`,
    launchCommand: "opencode serve --hostname 127.0.0.1 --port 4096",
    port: 4096,
    harnessId: "opencode",
    localUrl: "http://127.0.0.1:4096",
  },
  {
    id: "codex",
    label: "Codex CLI",
    description: "OpenAI Codex CLI agent inside your local Linux / Termux shell.",
    packageName: "@openai/codex",
    installCommand: `${NPM_BOOTSTRAP_GUARD} && npm install -g ${FAST_NPM_FLAGS} @openai/codex && codex --version`,
    termuxInstallCommand: `pkg update -y && pkg install -y nodejs-lts git && npm install -g ${FAST_NPM_FLAGS} @openai/codex`,
    launchCommand: "codex",
    port: null,
    harnessId: null,
    localUrl: null,
  },
  {
    id: "antigravity",
    label: "Antigravity (agy)",
    description: "Google Antigravity ACP harness + local bridge on port 7801.",
    packageName: "mabridge",
    installCommand:
      "curl -fsSL https://raw.githubusercontent.com/stylesheet48-max/nexora-ai/main/tools/install.sh | MAB_SKIP_QR=1 sh && command -v mabridge",
    termuxInstallCommand:
      "pkg update -y && pkg install -y nodejs-lts git curl && curl -fsSL https://raw.githubusercontent.com/stylesheet48-max/nexora-ai/main/tools/install.sh | MAB_SKIP_QR=1 sh",
    launchCommand:
      "mabridge --harness antigravity --host 127.0.0.1 --port 7801 --no-pair",
    port: 7801,
    harnessId: "antigravity",
    localUrl: "http://127.0.0.1:7801",
  },
  {
    id: "claude",
    label: "Claude Code",
    description: "Anthropic Claude Code CLI + local ACP bridge on port 7802.",
    packageName: "@anthropic-ai/claude-code",
    installCommand: `${NPM_BOOTSTRAP_GUARD} && npm install -g ${FAST_NPM_FLAGS} @anthropic-ai/claude-code @agentclientprotocol/claude-agent-acp && (command -v mabridge >/dev/null 2>&1 || curl -fsSL https://raw.githubusercontent.com/stylesheet48-max/nexora-ai/main/tools/install.sh | MAB_SKIP_QR=1 sh) && claude --version`,
    termuxInstallCommand: `pkg update -y && pkg install -y nodejs-lts git curl && npm install -g ${FAST_NPM_FLAGS} @anthropic-ai/claude-code @agentclientprotocol/claude-agent-acp && (command -v mabridge >/dev/null 2>&1 || curl -fsSL https://raw.githubusercontent.com/stylesheet48-max/nexora-ai/main/tools/install.sh | MAB_SKIP_QR=1 sh)`,
    launchCommand:
      "mabridge --harness claude --host 127.0.0.1 --port 7802 --no-pair",
    port: 7802,
    harnessId: "claude",
    localUrl: "http://127.0.0.1:7802",
  },
  {
    id: "dsh",
    label: "DeepSeek Harness (dsh)",
    description:
      "Multi-provider CLI harness supporting DeepSeek, OpenAI, Anthropic, and Gemini endpoints on port 7803.",
    packageName: "dsh-ai",
    installCommand: `${NPM_BOOTSTRAP_GUARD} && npm install -g ${FAST_NPM_FLAGS} dsh-ai && dsh --version`,
    termuxInstallCommand: `pkg update -y && pkg install -y nodejs-lts git && npm install -g ${FAST_NPM_FLAGS} dsh-ai`,
    launchCommand: "dsh serve --port 7803",
    port: 7803,
    harnessId: null,
    localUrl: "http://127.0.0.1:7803",
  },
  {
    id: "nexora-daemon",
    label: "NEXORA Backend Daemon",
    description:
      "Lightweight local backend service (fs, git, search, ports) on port 7810.",
    packageName: "nexora-daemon",
    installCommand:
      "mkdir -p /root/.local/bin && curl -fsSL https://raw.githubusercontent.com/stylesheet48-max/nexora-ai/main/tools/nexora-daemon/daemon.mjs -o /root/.local/bin/nexora-daemon && chmod +x /root/.local/bin/nexora-daemon && node -c /root/.local/bin/nexora-daemon",
    termuxInstallCommand:
      "pkg install -y nodejs-lts curl && mkdir -p $HOME/.local/bin && curl -fsSL https://raw.githubusercontent.com/stylesheet48-max/nexora-ai/main/tools/nexora-daemon/daemon.mjs -o $HOME/.local/bin/nexora-daemon && chmod +x $HOME/.local/bin/nexora-daemon",
    launchCommand: "node /root/.local/bin/nexora-daemon",
    port: 7810,
    harnessId: null,
    localUrl: "http://127.0.0.1:7810",
  },
] as const;

export function getLinuxDistroDefinition(id: LinuxDistroId) {
  return (
    LOCAL_LINUX_DISTROS.find((distro) => distro.id === id) ??
    LOCAL_LINUX_DISTROS[0]
  );
}

/**
 * Parses Ubuntu's `SHA256SUMS` file and returns matching `arm64.tar.gz`
 * filenames sorted from newest point release to oldest.
 */
export function parseUbuntuArm64FilesFromSha256Sums(text: string): string[] {
  const matches = text.match(/ubuntu-base-24\.04(?:\.\d+)?-base-arm64\.tar\.gz/g) ?? [];
  const unique = [...new Set(matches)];
  const pointRelease = (filename: string) => {
    const match = filename.match(/24\.04\.(\d+)/);
    return match ? Number(match[1]) : 0;
  };
  return unique.sort((a, b) => pointRelease(b) - pointRelease(a));
}

/**
 * Resolves live download candidate URLs for a Linux distro. For Ubuntu Base,
 * queries `SHA256SUMS` so future point-release bumps (24.04.5 -> 24.04.6)
 * never trigger HTTP 404.
 */
export async function resolveDistroDownloadUrls(
  distro: LinuxDistroDefinition,
  fetchImpl: typeof fetch = fetch,
): Promise<string[]> {
  const candidates: string[] = [];

  if (distro.sha256SumsUrl) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const response = await fetchImpl(distro.sha256SumsUrl, {
        signal: controller.signal,
      });
      if (response.ok) {
        const body = await response.text();
        const base = distro.sha256SumsUrl.replace(/\/[^/]+$/, "/");
        for (const file of parseUbuntuArm64FilesFromSha256Sums(body)) {
          candidates.push(`${base}${file}`);
        }
      }
    } catch {
      // Fall back to static primary/fallback URLs below.
    } finally {
      clearTimeout(timer);
    }
  }

  for (const url of [distro.url, ...(distro.fallbackUrls ?? [])]) {
    if (!candidates.includes(url)) {
      candidates.push(url);
    }
  }
  return candidates;
}

export function getLocalCliToolDefinition(id: LocalCliToolId) {
  return (
    LOCAL_CLI_TOOLS.find((tool) => tool.id === id) ?? LOCAL_CLI_TOOLS[0]
  );
}

export function buildTermuxAllInOneCommand(options?: {
  includeArchProot?: boolean;
}) {
  const base = `pkg update -y && pkg install -y proot proot-distro nodejs-lts git curl aria2 && npm install -g ${FAST_NPM_FLAGS} opencode-ai @openai/codex @anthropic-ai/claude-code`;
  if (options?.includeArchProot) {
    return `${base} && proot-distro install archlinux`;
  }
  return base;
}

export type PhoneBridgeMcpTarget = {
  url: string;
  token: string;
};

function shellSingleQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

/**
 * Generates a shell command that wires NEXORA's Phone Bridge MCP server
 * (including `browser_*` tools when shared) into Codex, OpenCode, Claude,
 * and Antigravity local configurations.
 */
export function buildCliMcpSyncCommand(bridge: PhoneBridgeMcpTarget): string {
  const url = bridge.url.trim();
  const token = bridge.token.trim();
  if (!url || !token) {
    throw new Error("Phone Bridge URL and token are required.");
  }

  const nodeScript = `
const fs = require("fs");
const path = require("path");
const os = require("os");
const home = os.homedir();
const url = process.env.NEXORA_MCP_URL;
const token = process.env.NEXORA_MCP_TOKEN;

// 1. Codex (~/.codex/config.toml)
const codexDir = path.join(home, ".codex");
fs.mkdirSync(codexDir, { recursive: true });
const codexFile = path.join(codexDir, "config.toml");
let toml = fs.existsSync(codexFile) ? fs.readFileSync(codexFile, "utf8") : "";
toml = toml.replace(/\\n?\\[mcp_servers\\.nexora_phone\\][\\s\\S]*?(?=\\n\\[|$)/g, "");
const block = [
  "",
  "[mcp_servers.nexora_phone]",
  "url = " + JSON.stringify(url),
  "http_headers = { Authorization = " + JSON.stringify("Bearer " + token) + " }",
  "",
].join("\\n");
fs.writeFileSync(codexFile, toml.trimEnd() + "\\n" + block);

// 2. OpenCode (~/.config/opencode/opencode.json)
const ocDir = path.join(home, ".config", "opencode");
fs.mkdirSync(ocDir, { recursive: true });
const ocFile = path.join(ocDir, "opencode.json");
const oc = fs.existsSync(ocFile) ? JSON.parse(fs.readFileSync(ocFile, "utf8")) : {};
oc.mcp = oc.mcp || {};
oc.mcp.nexora_phone = {
  type: "remote",
  url,
  headers: { Authorization: "Bearer " + token },
  enabled: true,
};
fs.writeFileSync(ocFile, JSON.stringify(oc, null, 2));

// 3. Claude Code (~/.claude.json), Antigravity (~/.gemini/antigravity/mcp_config.json) & DeepSeek Harness (~/.dsh/mcp_config.json)
for (const target of [
  path.join(home, ".claude.json"),
  path.join(home, ".gemini", "antigravity", "mcp_config.json"),
  path.join(home, ".dsh", "mcp_config.json"),
]) {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const json = fs.existsSync(target) ? JSON.parse(fs.readFileSync(target, "utf8")) : {};
  json.mcpServers = json.mcpServers || {};
  json.mcpServers.nexora_phone = {
    type: "http",
    url,
    headers: { Authorization: "Bearer " + token },
  };
  fs.writeFileSync(target, JSON.stringify(json, null, 2));
}
console.log("Synced NEXORA Phone MCP to Codex, OpenCode, Claude, and Antigravity.");
`.trim();

  return `NEXORA_MCP_URL=${shellSingleQuote(url)} NEXORA_MCP_TOKEN=${shellSingleQuote(token)} node -e ${shellSingleQuote(nodeScript)}`;
}
