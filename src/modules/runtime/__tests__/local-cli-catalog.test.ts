import { describe, expect, it } from "vitest";
import {
  LOCAL_CLI_TOOLS,
  LOCAL_LINUX_DISTROS,
  buildTermuxAllInOneCommand,
  getLinuxDistroDefinition,
  getLocalCliToolDefinition,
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

  it("includes OpenCode, Codex, Antigravity, and Claude CLI installers", () => {
    expect(LOCAL_CLI_TOOLS.map((t) => t.id)).toEqual([
      "opencode",
      "codex",
      "antigravity",
      "claude",
    ]);
    expect(getLocalCliToolDefinition("opencode").port).toBe(4096);
    expect(getLocalCliToolDefinition("antigravity").port).toBe(7801);
    expect(getLocalCliToolDefinition("claude").port).toBe(7802);
  });

  it("builds Termux setup script with optional Arch Linux PRoot install", () => {
    const basic = buildTermuxAllInOneCommand();
    expect(basic).toContain("opencode-ai");
    expect(basic).toContain("@openai/codex");
    expect(basic).not.toContain("proot-distro install archlinux");

    const withArch = buildTermuxAllInOneCommand({ includeArchProot: true });
    expect(withArch).toContain("proot-distro install archlinux");
  });
});
