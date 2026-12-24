export type LinuxDistroId = "arch-arm64" | "ubuntu-arm64";

export type LinuxDistroDefinition = {
  id: LinuxDistroId;
  label: string;
  description: string;
  url: string;
  bootstrapCommand: string;
};

export type LocalCliToolId = "opencode" | "codex" | "antigravity" | "claude";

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
    description: "Arch Linux ARM rootfs with pacman, Node.js, git, and curl.",
    url: "http://os.archlinuxarm.org/os/ArchLinuxARM-aarch64-latest.tar.gz",
    bootstrapCommand: [
      "pacman-key --init",
      "pacman-key --populate archlinuxarm",
      "pacman -Syu --noconfirm nodejs npm git curl ca-certificates",
      "npm install -g pnpm",
    ].join(" && "),
  },
  {
    id: "ubuntu-arm64",
    label: "Ubuntu 24.04 ARM64",
    description: "Lightweight Ubuntu Base rootfs with apt, Node.js, git, and curl.",
    url: "https://cdimage.ubuntu.com/ubuntu-base/releases/24.04/release/ubuntu-base-24.04.2-base-arm64.tar.gz",
    bootstrapCommand: [
      "export DEBIAN_FRONTEND=noninteractive",
      "apt-get update",
      "apt-get install -y curl git ca-certificates nodejs npm",
      "npm install -g pnpm",
    ].join(" && "),
  },
] as const;

export const LOCAL_CLI_TOOLS: readonly LocalCliToolDefinition[] = [
  {
    id: "opencode",
    label: "OpenCode",
    description: "OpenCode coding agent + local server on port 4096.",
    packageName: "opencode-ai",
    installCommand: "npm install -g opencode-ai && opencode --version",
    termuxInstallCommand:
      "pkg update -y && pkg install -y nodejs-lts git && npm install -g opencode-ai",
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
    installCommand: "npm install -g @openai/codex && codex --version",
    termuxInstallCommand:
      "pkg update -y && pkg install -y nodejs-lts git && npm install -g @openai/codex",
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
      "curl -fsSL https://raw.githubusercontent.com/stylesheet48-max/nexora-ai/main/tools/install.sh | sh",
    termuxInstallCommand:
      "pkg update -y && pkg install -y nodejs-lts git curl && curl -fsSL https://raw.githubusercontent.com/stylesheet48-max/nexora-ai/main/tools/install.sh | sh",
    launchCommand: "mabridge --no-pair",
    port: 7801,
    harnessId: "antigravity",
    localUrl: "http://127.0.0.1:7801",
  },
  {
    id: "claude",
    label: "Claude Code",
    description: "Anthropic Claude Code CLI + local ACP bridge on port 7802.",
    packageName: "@anthropic-ai/claude-code",
    installCommand:
      "npm install -g @anthropic-ai/claude-code && claude --version",
    termuxInstallCommand:
      "pkg update -y && pkg install -y nodejs-lts git && npm install -g @anthropic-ai/claude-code",
    launchCommand: "mabridge --no-pair",
    port: 7802,
    harnessId: "claude",
    localUrl: "http://127.0.0.1:7802",
  },
] as const;

export function getLinuxDistroDefinition(id: LinuxDistroId) {
  return (
    LOCAL_LINUX_DISTROS.find((distro) => distro.id === id) ??
    LOCAL_LINUX_DISTROS[0]
  );
}

export function getLocalCliToolDefinition(id: LocalCliToolId) {
  return (
    LOCAL_CLI_TOOLS.find((tool) => tool.id === id) ?? LOCAL_CLI_TOOLS[0]
  );
}

export function buildTermuxAllInOneCommand(options?: {
  includeArchProot?: boolean;
}) {
  const base =
    "pkg update -y && pkg install -y proot proot-distro nodejs-lts git curl && npm install -g opencode-ai @openai/codex @anthropic-ai/claude-code";
  if (options?.includeArchProot) {
    return `${base} && proot-distro install archlinux`;
  }
  return base;
}
