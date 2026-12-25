import { describe, expect, it } from "vitest";
import {
  LOCAL_CLI_TOOLS,
  LOCAL_LINUX_DISTROS,
  buildCliMcpSyncCommand,
  buildTermuxAllInOneCommand,
  getLinuxDistroDefinition,
  getLocalCliToolDefinition,
  parseUbuntuArm64FilesFromSha256Sums,
  resolveDistroDownloadUrls,
} from "../local-cli-catalog";

describe("local-cli-catalog", () => {
  it("provides Arch Linux ARM64 and Ubuntu ARM64 rootfs definitions", () => {
    expect(LOCAL_LINUX_DISTROS.map((d) => d.id)).toEqual([
      "arch-arm64",
      "ubuntu-arm64",
    ]);
    expect(getLinuxDistroDefinition("arch-arm64").url).toContain(
      "ArchLinuxARM-aarch64",
    );
  });

  it("includes OpenCode, Codex, Antigravity, Claude, DeepSeek Harness (dsh), and NEXORA Daemon installers", () => {
    expect(LOCAL_CLI_TOOLS.map((t) => t.id)).toEqual([
      "opencode",
      "codex",
      "antigravity",
      "claude",
      "dsh",
      "nexora-daemon",
    ]);
    expect(getLocalCliToolDefinition("opencode").port).toBe(4096);
    expect(getLocalCliToolDefinition("antigravity").port).toBe(7801);
    expect(getLocalCliToolDefinition("claude").port).toBe(7802);
    expect(getLocalCliToolDefinition("dsh").port).toBe(7803);
    expect(getLocalCliToolDefinition("nexora-daemon").port).toBe(7810);
    expect(getLinuxDistroDefinition("ubuntu-arm64").bootstrapCommand).toContain(
      'APT::Sandbox::User "root"',
    );
    expect(getLinuxDistroDefinition("ubuntu-arm64").bootstrapCommand).toContain(
      "latest-v22.x",
    );
  });

  it("builds Termux setup script with optional Arch Linux PRoot install", () => {
    const basic = buildTermuxAllInOneCommand();
    expect(basic).toContain("opencode-ai");
    expect(basic).toContain("@openai/codex");
    expect(basic).not.toContain("proot-distro install archlinux");

    const withArch = buildTermuxAllInOneCommand({ includeArchProot: true });
    expect(withArch).toContain("proot-distro install archlinux");
  });

  it("builds MCP sync command for Codex, OpenCode, Claude, and Antigravity", () => {
    const cmd = buildCliMcpSyncCommand({
      url: "http://127.0.0.1:41901/mcp",
      token: "secret-token-1234567890",
    });
    expect(cmd).toContain("NEXORA_MCP_URL=");
    expect(cmd).toContain("NEXORA_MCP_TOKEN=");
    expect(cmd).toContain("mcp_servers.nexora_phone");
    expect(cmd).toContain("opencode.json");
    expect(cmd).toContain(".claude.json");
  });

  it("parses Ubuntu SHA256SUMS and resolves newest point release first", async () => {
    const sample = [
      "7b2d *ubuntu-base-24.04.3-base-arm64.tar.gz",
      "0420 *ubuntu-base-24.04.4-base-arm64.tar.gz",
      "a91d *ubuntu-base-24.04.5-base-arm64.tar.gz",
      "ffff *ubuntu-base-24.04.6-base-amd64.tar.gz",
    ].join("\n");
    expect(parseUbuntuArm64FilesFromSha256Sums(sample)).toEqual([
      "ubuntu-base-24.04.5-base-arm64.tar.gz",
      "ubuntu-base-24.04.4-base-arm64.tar.gz",
      "ubuntu-base-24.04.3-base-arm64.tar.gz",
    ]);

    const ubuntu = getLinuxDistroDefinition("ubuntu-arm64");
    const urls = await resolveDistroDownloadUrls(
      ubuntu,
      async () =>
        new Response("dead *ubuntu-base-24.04.6-base-arm64.tar.gz\n", {
          status: 200,
        }),
    );
    expect(urls[0]).toBe(
      "https://cdimage.ubuntu.com/ubuntu-base/releases/24.04/release/ubuntu-base-24.04.6-base-arm64.tar.gz",
    );
  });
});
