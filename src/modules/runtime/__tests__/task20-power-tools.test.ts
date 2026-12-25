import { beforeEach, describe, expect, it } from "vitest";
import {
  buildAdbConnectCommand,
  buildAdbInstallCommand,
  buildAdbPairCommand,
  buildX11DesktopInstallCommand,
  buildX11DesktopLaunchCommand,
} from "@/modules/runtime/adb-service";
import {
  deleteCustomSlashCommand,
  expandSlashCommand,
  getCustomSlashCommands,
  normalizeSlashTrigger,
  resetCustomSlashCommandsForTests,
  saveCustomSlashCommand,
} from "@/modules/chat/custom-slash-commands";

describe("task20 power tools", () => {
  beforeEach(() => {
    resetCustomSlashCommandsForTests();
  });

  it("builds validated ADB pair/connect and X11 noVNC commands", () => {
    expect(buildAdbInstallCommand("ubuntu-arm64")).toContain("android-tools-adb");
    expect(buildAdbPairCommand("127.0.0.1:37123", "123456")).toContain("adb pair");
    expect(() => buildAdbPairCommand("bad", "123456")).toThrow();
    expect(buildAdbConnectCommand("127.0.0.1:41235")).toContain("adb connect");
    expect(buildX11DesktopInstallCommand("ubuntu-arm64")).toContain("novnc");
    expect(buildX11DesktopLaunchCommand(6080)).toContain("websockify");
  });

  it("creates, expands, and deletes custom slash commands", () => {
    expect(normalizeSlashTrigger("Fix Tests!")).toBe("/fixtests");
    const saved = saveCustomSlashCommand({
      trigger: "audit",
      description: "Security audit",
      template: "Audit {{project}} focusing on {{input}}",
    });
    expect(saved.trigger).toBe("/audit");
    expect(
      expandSlashCommand(saved, { project: "nexora-ai", input: "auth" }),
    ).toBe("Audit nexora-ai focusing on auth");

    deleteCustomSlashCommand(saved.id);
    expect(getCustomSlashCommands().some((c) => c.id === saved.id)).toBe(false);
  });
});
