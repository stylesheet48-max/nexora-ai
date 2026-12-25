import * as Clipboard from "expo-clipboard";
import { useFocusEffect, useRouter } from "expo-router";
import {
  CheckCircle2,
  ChevronLeft,
  Copy,
  Download,
  Link2,
  Play,
  RefreshCw,
  Square,
  Terminal,
  Trash2,
  Wrench,
} from "lucide-react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, ScrollView, Text, View } from "react-native";
import {
  getLocalLinuxRuntimeModule,
  type LocalLinuxEnvironmentInfo,
} from "local-linux-runtime";

import { Container } from "@/components/shared/container";
import { StatusRow } from "@/components/settings/provider-detail-rows";
import { DiagnosticsHudCard } from "@/components/ui/diagnostics-hud";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { useTheme } from "@/hooks/use-theme";
import {
  LOCAL_CLI_TOOLS,
  LOCAL_LINUX_DISTROS,
  buildCliMcpSyncCommand,
  buildTermuxAllInOneCommand,
  getLinuxDistroDefinition,
  resolveDistroDownloadUrls,
  type LinuxDistroId,
  type LocalCliToolDefinition,
} from "@/modules/runtime/local-cli-catalog";
import { usePhoneBridge } from "@/providers/phone-bridge-state";

export default function LocalRuntimeSettingsScreen() {
  const router = useRouter();
  const theme = useTheme();
  const runtime = getLocalLinuxRuntimeModule();
  const bridge = usePhoneBridge();

  const [env, setEnv] = useState<LocalLinuxEnvironmentInfo | null>(null);
  const [selectedDistro, setSelectedDistro] =
    useState<LinuxDistroId>("arch-arm64");
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [progressLabel, setProgressLabel] = useState<string | null>(null);
  const [portStatus, setPortStatus] = useState<Record<number, boolean>>({});
  const [customCommand, setCustomCommand] = useState("uname -a && node -v");
  const [logs, setLogs] = useState<string[]>([]);
  const logScrollRef = useRef<ScrollView>(null);

  const appendLog = useCallback((line: string) => {
    setLogs((current) => [...current.slice(-199), line]);
  }, []);

  const refreshState = useCallback(async () => {
    if (!runtime) return;
    const info = await runtime.getEnvironmentInfo();
    setEnv(info);

    const ports = [
      ...LOCAL_CLI_TOOLS.map((tool) => tool.port).filter(
        (port): port is number => port !== null,
      ),
      9222,
    ];
    const checks = await Promise.all(
      ports.map(async (port) => ({
        port,
        open: await runtime.checkPort("127.0.0.1", port),
      })),
    );
    setPortStatus(
      Object.fromEntries(checks.map((entry) => [entry.port, entry.open])),
    );
  }, [runtime]);

  useFocusEffect(
    useCallback(() => {
      refreshState().catch((error: unknown) => {
        appendLog(
          `[error] ${error instanceof Error ? error.message : String(error)}`,
        );
      });
    }, [appendLog, refreshState]),
  );

  useEffect(() => {
    if (!runtime?.addListener) return;
    const outputSub = runtime.addListener("onRuntimeOutput", (event) => {
      if (typeof event.line === "string") {
        appendLog(event.line);
      }
    });
    const progressSub = runtime.addListener("onRuntimeProgress", (event) => {
      if (typeof event.progress === "number") {
        setProgress(event.progress);
      }
      if (typeof event.message === "string") {
        setProgressLabel(event.message);
      }
    });
    return () => {
      outputSub.remove();
      progressSub.remove();
    };
  }, [appendLog, runtime]);

  useEffect(() => {
    if (logs.length > 0) {
      requestAnimationFrame(() => {
        logScrollRef.current?.scrollToEnd({ animated: false });
      });
    }
  }, [logs]);

  const distro = getLinuxDistroDefinition(selectedDistro);
  const distroInstalled =
    env?.installedDistros.includes(selectedDistro) ?? false;

  const handleDownloadDistro = async () => {
    if (!runtime) return;
    setBusyKey(`download:${selectedDistro}`);
    setProgress(0);
    setProgressLabel(`Preparing ${distro.label}...`);
    try {
      const candidateUrls = await resolveDistroDownloadUrls(distro);
      let extractedDir: string | null = null;
      let lastError: unknown = null;

      for (const candidateUrl of candidateUrls) {
        appendLog(`$ downloading ${candidateUrl}`);
        try {
          extractedDir = await runtime.downloadAndExtractRootfs(
            selectedDistro,
            candidateUrl,
          );
          break;
        } catch (err) {
          lastError = err;
          appendLog(
            `[warn] Mirror failed (${err instanceof Error ? err.message : String(err)}), trying next...`,
          );
        }
      }

      if (!extractedDir) {
        throw lastError ?? new Error("All rootfs download mirrors failed.");
      }

      appendLog(`[ok] Extracted rootfs to ${extractedDir}`);
      if (env?.hasProotBinary) {
        appendLog(`$ ${distro.bootstrapCommand}`);
        const res = await runtime.execCommand(
          selectedDistro,
          distro.bootstrapCommand,
        );
        appendLog(`[exit ${res.exitCode}] Bootstrap finished.`);
        if (res.exitCode !== 0) {
          Alert.alert(
            "Bootstrap incomplete",
            `Distro extracted, but bootstrap exited with code ${res.exitCode}. Check network connectivity and tap "Repair & Bootstrap".`,
          );
        }
      } else {
        appendLog(
          "[info] Rootfs extracted. Bundled libproot.so is not present in this APK, so use Termux mode below to run packages immediately.",
        );
      }
      await refreshState();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      appendLog(`[error] ${message}`);
      Alert.alert("Rootfs setup failed", message);
    } finally {
      setBusyKey(null);
      setProgressLabel(null);
    }
  };

  const handleRepairAndBootstrap = async () => {
    if (!runtime || !distroInstalled) return;
    setBusyKey(`repair:${selectedDistro}`);
    try {
      appendLog(`$ refreshing DNS, APT sandbox & PRoot config for ${selectedDistro}...`);
      await runtime.repairRootfsConfig?.(selectedDistro);
      if (env?.hasProotBinary) {
        appendLog(`$ ${distro.bootstrapCommand}`);
        const res = await runtime.execCommand(
          selectedDistro,
          distro.bootstrapCommand,
        );
        appendLog(`[exit ${res.exitCode}] Repair & bootstrap finished.`);
        if (res.exitCode !== 0) {
          Alert.alert(
            "Bootstrap failed",
            `Command exited with code ${res.exitCode}. Review the logs below.`,
          );
        }
      } else {
        appendLog("[ok] Refreshed DNS & PRoot rootfs configuration.");
      }
      await refreshState();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      appendLog(`[error] ${message}`);
      Alert.alert("Repair failed", message);
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteDistro = async () => {
    if (!runtime) return;
    setBusyKey(`delete:${selectedDistro}`);
    try {
      await runtime.deleteRootfs(selectedDistro);
      appendLog(`[ok] Removed ${distro.label} rootfs.`);
      await refreshState();
    } catch (error) {
      Alert.alert(
        "Remove failed",
        error instanceof Error ? error.message : String(error),
      );
    } finally {
      setBusyKey(null);
    }
  };

  const runShellCommand = async (
    command: string,
    preferTermux = false,
  ) => {
    if (!runtime) return;
    setBusyKey(`cmd:${command.slice(0, 24)}`);
    appendLog(`$ ${command}`);
    try {
      if (!preferTermux && env?.hasProotBinary && distroInstalled) {
        const res = await runtime.execCommand(selectedDistro, command);
        appendLog(`[exit ${res.exitCode}]`);
      } else if (env?.hasTermuxApp) {
        await runtime.runInTermux(command, null, false);
        appendLog("[ok] Dispatched command to Termux.");
      } else {
        throw new Error(
          "Neither bundled PRoot (libproot.so) nor Termux is available. Copy the command and run it in Termux.",
        );
      }
      await refreshState();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      appendLog(`[error] ${message}`);
      Alert.alert("Execution failed", message);
    } finally {
      setBusyKey(null);
    }
  };

  const handleInstallTool = (tool: LocalCliToolDefinition) => {
    const useTermux = !(env?.hasProotBinary && distroInstalled);
    const cmd = useTermux ? tool.termuxInstallCommand : tool.installCommand;
    void runShellCommand(cmd, useTermux);
  };

  const handleLaunchTool = async (tool: LocalCliToolDefinition) => {
    if (!runtime) return;
    const canUseProot = Boolean(env?.hasProotBinary && distroInstalled);
    if (canUseProot && tool.port !== null) {
      setBusyKey(`svc:${tool.id}`);
      appendLog(`$ starting ${tool.label} (${tool.launchCommand})`);
      try {
        await runtime.startBackgroundProcess(
          selectedDistro,
          tool.id,
          tool.launchCommand,
        );
        await new Promise((r) => setTimeout(r, 800));
        await refreshState();
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        appendLog(`[error] ${message}`);
        Alert.alert("Start failed", message);
      } finally {
        setBusyKey(null);
      }
      return;
    }
    void runShellCommand(tool.launchCommand, !canUseProot);
  };

  const handleStopTool = async (tool: LocalCliToolDefinition) => {
    if (!runtime) return;
    setBusyKey(`stop:${tool.id}`);
    try {
      await runtime.stopBackgroundProcess(tool.id);
      appendLog(`[ok] Stopped ${tool.label}.`);
      await refreshState();
    } catch (error) {
      Alert.alert(
        "Stop failed",
        error instanceof Error ? error.message : String(error),
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleSyncMcp = () => {
    if (!bridge.sharing) {
      Alert.alert(
        "Start Device Sharing First",
        "Enable Device sharing (MCP) in Integrations with In-app browser (MCP) checked, then tap Sync Phone MCP.",
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Open MCP Bridge",
            onPress: () => router.push("/settings/integrations?phoneTools=1"),
          },
        ],
      );
      return;
    }
    const cmd = buildCliMcpSyncCommand({
      url: bridge.sharing.url,
      token: bridge.sharing.token,
    });
    const useTermux = !(env?.hasProotBinary && distroInstalled);
    void runShellCommand(cmd, useTermux);
  };

  return (
    <Container
      scroll
      contentClassName="gap-sp-4 py-sp-4"
      includeBottomTabInset={false}
    >
      <View className="flex-row items-center justify-between gap-sp-2">
        <View className="flex-row items-center gap-sp-2">
          <Button
            leftIcon={<ChevronLeft color={theme.text} size={16} />}
            onPress={() => router.back()}
            size="icon-xs"
            variant="ghost"
          />
          <Text className="font-sans text-xl font-semibold text-foreground dark:text-foreground-dark">
            Local Linux &amp; CLIs
          </Text>
        </View>
        <Button
          leftIcon={<RefreshCw color={theme.text} size={14} />}
          onPress={() => {
            void refreshState();
          }}
          size="sm"
          variant="outline"
        >
          Refresh
        </Button>
      </View>

      {!runtime ? (
        <Card className="p-sp-4">
          <Text className="font-sans text-sm text-muted-foreground dark:text-muted-foreground-dark">
            Local Linux Runtime is available on Android APK builds with the
            native `local-linux-runtime` module.
          </Text>
        </Card>
      ) : (
        <>
          <Card className="overflow-hidden">
            <StatusRow label="Device ABI" value={env?.abi ?? "…"} />
            <Separator />
            <StatusRow
              label="PRoot engine"
              value={env?.hasProotBinary ? "Bundled (ready)" : "Not bundled"}
            />
            <Separator />
            <StatusRow
              label="Termux app"
              value={env?.hasTermuxApp ? "Installed" : "Not detected"}
            />
            <Separator />
            <StatusRow
              label="Installed rootfs"
              value={
                env?.installedDistros.length
                  ? env.installedDistros.join(", ")
                  : "None"
              }
            />
          </Card>

          <View className="gap-sp-2">
            <Text className="font-sans text-sm font-medium text-foreground dark:text-foreground-dark">
              1. Linux Rootfs (PRoot Bootstrap)
            </Text>
            <Card className="gap-sp-3 p-sp-4">
              <View className="flex-row gap-sp-2">
                {LOCAL_LINUX_DISTROS.map((item) => (
                  <Button
                    key={item.id}
                    className="flex-1"
                    onPress={() => setSelectedDistro(item.id)}
                    size="sm"
                    variant={
                      selectedDistro === item.id ? "default" : "outline"
                    }
                  >
                    {item.id === "arch-arm64" ? "Arch Linux" : "Ubuntu 24.04"}
                  </Button>
                ))}
              </View>
              <Text className="font-sans text-xs text-muted-foreground dark:text-muted-foreground-dark">
                {distro.description}
              </Text>
              {progressLabel ? (
                <Text className="font-sans text-xs text-foreground dark:text-foreground-dark">
                  {progressLabel} ({Math.round(progress * 100)}%)
                </Text>
              ) : null}
              <View className="flex-row gap-sp-2">
                <Button
                  className="flex-1"
                  disabled={busyKey !== null}
                  leftIcon={<Download color={theme.background} size={15} />}
                  loading={busyKey === `download:${selectedDistro}`}
                  onPress={() => {
                    void handleDownloadDistro();
                  }}
                >
                  {distroInstalled ? "Reinstall Rootfs" : "Download & Setup"}
                </Button>
                {distroInstalled ? (
                  <Button
                    disabled={busyKey !== null}
                    leftIcon={<Wrench color={theme.text} size={15} />}
                    loading={busyKey === `repair:${selectedDistro}`}
                    onPress={() => {
                      void handleRepairAndBootstrap();
                    }}
                    variant="outline"
                  >
                    Repair &amp; Bootstrap
                  </Button>
                ) : null}
                {distroInstalled ? (
                  <Button
                    disabled={busyKey !== null}
                    leftIcon={<Trash2 color={theme.destructive} size={15} />}
                    onPress={() => {
                      void handleDeleteDistro();
                    }}
                    variant="outline"
                  >
                    Remove
                  </Button>
                ) : null}
              </View>
            </Card>
          </View>

          <View className="gap-sp-2">
            <Text className="font-sans text-sm font-medium text-foreground dark:text-foreground-dark">
              2. Install OpenCode, Codex, Antigravity &amp; Claude
            </Text>
            <Card className="overflow-hidden">
              {LOCAL_CLI_TOOLS.map((tool, index) => {
                const portOpen =
                  tool.port !== null ? Boolean(portStatus[tool.port]) : false;
                const processRunning =
                  env?.runningServices?.includes(tool.id) ?? false;
                const isLive = portOpen || processRunning;
                return (
                  <View key={tool.id}>
                    {index > 0 ? <Separator /> : null}
                    <View className="gap-sp-2 p-sp-4">
                      <View className="flex-row items-center justify-between gap-sp-2">
                        <View className="min-w-0 flex-1">
                          <Text className="font-sans text-base font-medium text-foreground dark:text-foreground-dark">
                            {tool.label}
                          </Text>
                          <Text className="font-sans text-xs text-muted-foreground dark:text-muted-foreground-dark">
                            {tool.description}
                          </Text>
                        </View>
                        {tool.port !== null ? (
                          <View className="flex-row items-center gap-1 rounded-full border border-border px-2.5 py-1 dark:border-border-dark">
                            {isLive ? (
                              <CheckCircle2 color={theme.accent} size={12} />
                            ) : null}
                            <Text className="font-mono text-xs text-muted-foreground dark:text-muted-foreground-dark">
                              {isLive
                                ? `:${tool.port} live`
                                : `:${tool.port}`}
                            </Text>
                          </View>
                        ) : null}
                      </View>
                      <View className="flex-row gap-sp-2">
                        <Button
                          className="flex-1"
                          disabled={busyKey !== null}
                          leftIcon={<Download color={theme.text} size={14} />}
                          onPress={() => handleInstallTool(tool)}
                          size="sm"
                          variant="outline"
                        >
                          Install
                        </Button>
                        {processRunning ? (
                          <Button
                            className="flex-1"
                            disabled={busyKey !== null}
                            leftIcon={<Square color={theme.destructive} size={14} />}
                            onPress={() => {
                              void handleStopTool(tool);
                            }}
                            size="sm"
                            variant="outline"
                          >
                            Stop
                          </Button>
                        ) : null}
                        <Button
                          className="flex-1"
                          disabled={busyKey !== null}
                          leftIcon={<Play color={theme.background} size={14} />}
                          onPress={() => {
                            void handleLaunchTool(tool);
                          }}
                          size="sm"
                        >
                          {processRunning ? "Restart" : "Run"}
                        </Button>
                      </View>
                    </View>
                  </View>
                );
              })}
            </Card>

            <Button
              leftIcon={<Link2 color={theme.background} size={14} />}
              onPress={handleSyncMcp}
            >
              Sync Phone MCP to Codex, OpenCode, Claude &amp; Antigravity
            </Button>

            <Button
              leftIcon={<Copy color={theme.text} size={14} />}
              onPress={() => {
                const script = buildTermuxAllInOneCommand({
                  includeArchProot: true,
                });
                void Clipboard.setStringAsync(script).then(() => {
                  Alert.alert(
                    "Copied Termux Setup Script",
                    "Paste into Termux to install PRoot, Arch Linux, OpenCode, Codex, and Claude Code.",
                  );
                });
              }}
              variant="outline"
            >
              Copy All-in-One Termux + Arch Setup Script
            </Button>
          </View>

          <View className="gap-sp-2">
            <DiagnosticsHudCard
              bridgeUrl={bridge.sharing?.url ?? null}
              env={env}
              onRefresh={() => {
                void refreshState();
              }}
              portStatus={portStatus}
            />
          </View>

          <View className="gap-sp-2">
            <Text className="font-sans text-sm font-medium text-foreground dark:text-foreground-dark">
              3. Local Shell &amp; Logs
            </Text>
            <Card className="gap-sp-3 p-sp-4">
              <View className="flex-row items-center gap-sp-2">
                <Input
                  className="flex-1"
                  onChangeText={setCustomCommand}
                  placeholder="Enter Linux/Termux command"
                  value={customCommand}
                />
                <Button
                  disabled={busyKey !== null || !customCommand.trim()}
                  leftIcon={<Terminal color={theme.background} size={14} />}
                  onPress={() => {
                    void runShellCommand(customCommand.trim());
                  }}
                  size="sm"
                >
                  Run
                </Button>
              </View>
              <ScrollView
                ref={logScrollRef}
                className="max-h-56 rounded-xl border border-border bg-background p-3 dark:border-border-dark dark:bg-background-dark"
              >
                <Text
                  selectable
                  className="font-mono text-xs text-foreground dark:text-foreground-dark"
                >
                  {logs.length > 0
                    ? logs.join("\n")
                    : "Logs will appear here when you download rootfs or run a CLI installer."}
                </Text>
              </ScrollView>
            </Card>
          </View>
        </>
      )}
    </Container>
  );
}
