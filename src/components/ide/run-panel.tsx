import { Play, Square, Trash2 } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Alert, ScrollView, Text, View } from "react-native";
import { getLocalLinuxRuntimeModule, type LinuxDistroId } from "local-linux-runtime";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useTheme } from "@/hooks/use-theme";
import { detectRunPresets, resolveProotProjectPath } from "@/modules/ide/project-store";

export function RunPanel({
  projectRelPath,
  fileNames,
  activeRelPath,
  packageJsonText,
}: {
  projectRelPath: string;
  fileNames: string[];
  activeRelPath: string | null;
  packageJsonText: string | null;
}) {
  const theme = useTheme();
  const runtime = getLocalLinuxRuntimeModule();
  const presets = detectRunPresets({ fileNames, activeRelPath, packageJsonText });
  const [distroId, setDistroId] = useState<LinuxDistroId>("ubuntu-arm64");
  const [command, setCommand] = useState(
    presets[0]?.command ?? "ls -la",
  );
  const [running, setRunning] = useState(false);
  const [logs, setLogs] = useState<string[]>([]);

  useEffect(() => {
    if (!runtime?.addListener) return;
    const sub = runtime.addListener("onRuntimeOutput", (ev) => {
      if (ev.serviceId === "ide-runner" && typeof ev.line === "string") {
        setLogs((prev) => [...prev.slice(-150), ev.line as string]);
        if ((ev.line as string).includes("exited (")) {
          setRunning(false);
        }
      }
    });
    return () => sub.remove();
  }, [runtime]);

  const prootCwd = resolveProotProjectPath(projectRelPath);

  const runCommand = async (rawCmd: string) => {
    const clean = rawCmd.trim();
    if (!clean) return;
    if (!runtime) {
      Alert.alert("Android APK Required", "Run panel executes inside PRoot on Android.");
      return;
    }
    const scoped = `cd ${JSON.stringify(prootCwd)} && ${clean}`;
    setLogs((prev) => [...prev, `$ (${prootCwd}) ${clean}`]);
    setRunning(true);
    try {
      await runtime.startBackgroundProcess(distroId, "ide-runner", scoped);
    } catch (error) {
      setRunning(false);
      setLogs((prev) => [
        ...prev,
        `[error] ${error instanceof Error ? error.message : String(error)}`,
      ]);
    }
  };

  const stopRunner = async () => {
    try {
      await runtime?.stopBackgroundProcess("ide-runner");
    } finally {
      setRunning(false);
      setLogs((prev) => [...prev, "[stopped]"]);
    }
  };

  return (
    <View className="flex-1 gap-2">
      <Card className="gap-2.5 p-3">
        <View className="flex-row items-center justify-between">
          <Text className="font-mono text-xs text-muted-foreground dark:text-muted-foreground-dark">
            cwd: {prootCwd}
          </Text>
          <View className="flex-row gap-1">
            {(["ubuntu-arm64", "arch-arm64"] as const).map((id) => (
              <Button
                key={id}
                onPress={() => setDistroId(id)}
                size="sm"
                variant={distroId === id ? "default" : "outline"}
              >
                {id === "ubuntu-arm64" ? "Ubuntu" : "Arch"}
              </Button>
            ))}
          </View>
        </View>

        {presets.length > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View className="flex-row gap-1.5">
              {presets.map((preset) => (
                <Button
                  key={preset.id}
                  onPress={() => {
                    setCommand(preset.command);
                    void runCommand(preset.command);
                  }}
                  size="sm"
                  variant="outline"
                >
                  {preset.label}
                </Button>
              ))}
            </View>
          </ScrollView>
        ) : null}

        <View className="flex-row items-center gap-1.5">
          <Input
            autoCapitalize="none"
            autoCorrect={false}
            className="h-9 flex-1 font-mono text-xs"
            onChangeText={setCommand}
            onSubmitEditing={() => void runCommand(command)}
            placeholder="Command to run in project…"
            value={command}
          />
          {running ? (
            <Button
              leftIcon={<Square color={theme.destructive} size={14} />}
              onPress={() => void stopRunner()}
              size="sm"
              variant="outline"
            >
              Stop
            </Button>
          ) : (
            <Button
              leftIcon={<Play color={theme.background} size={14} />}
              onPress={() => void runCommand(command)}
              size="sm"
            >
              Run
            </Button>
          )}
          <Button
            leftIcon={<Trash2 color={theme.text} size={14} />}
            onPress={() => setLogs([])}
            size="icon-xs"
            variant="ghost"
          />
        </View>
      </Card>

      <ScrollView className="flex-1 rounded-2xl border border-border bg-[#0B101B] p-3 dark:border-border-dark">
        <Text selectable className="font-mono text-xs leading-5 text-[#E2E8F0]">
          {logs.length > 0
            ? logs.join("\n")
            : "Pick a detected script or run any command inside the active project folder."}
        </Text>
      </ScrollView>
    </View>
  );
}
