import { useRouter } from "expo-router";
import { getLocalLinuxRuntimeModule, type LinuxDistroId } from "local-linux-runtime";
import { ChevronLeft, Link2, Play, Smartphone, Terminal } from "lucide-react-native";
import { useState } from "react";
import { Alert, ScrollView, Text, View } from "react-native";

import { Container } from "@/components/shared/container";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useTheme } from "@/hooks/use-theme";
import {
  buildAdbConnectCommand,
  buildAdbInstallCommand,
  buildAdbPairCommand,
} from "@/modules/runtime/adb-service";

export default function WirelessAdbScreen() {
  const router = useRouter();
  const theme = useTheme();
  const runtime = getLocalLinuxRuntimeModule();

  const [distroId, setDistroId] = useState<LinuxDistroId>("ubuntu-arm64");
  const [pairAddress, setPairAddress] = useState("127.0.0.1:");
  const [pairCode, setPairCode] = useState("");
  const [connectAddress, setConnectAddress] = useState("127.0.0.1:");
  const [customAdbCmd, setCustomAdbCmd] = useState("adb devices -l");
  const [logs, setLogs] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const runInRuntime = async (cmd: string) => {
    if (!runtime) {
      Alert.alert("Android APK Required", "ADB runner uses PRoot/Termux on Android.");
      return;
    }
    setBusy(true);
    setLogs((prev) => [...prev, `$ ${cmd}`]);
    try {
      const res = await runtime.execCommand(distroId, cmd);
      setLogs((prev) => [...prev, res.output.trim() || `(exit ${res.exitCode})`]);
    } catch (error) {
      setLogs((prev) => [
        ...prev,
        `[error] ${error instanceof Error ? error.message : String(error)}`,
      ]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Container
      scroll
      contentClassName="gap-sp-4 py-sp-4"
      includeBottomTabInset={false}
    >
      <View className="flex-row items-center gap-sp-2">
        <Button
          leftIcon={<ChevronLeft color={theme.text} size={17} />}
          onPress={() => router.back()}
          size="icon-xs"
          variant="ghost"
        />
        <Smartphone color={theme.accent} size={19} />
        <Text className="font-sans text-xl font-semibold text-foreground dark:text-foreground-dark">
          Wireless ADB Connect
        </Text>
      </View>

      <Card className="gap-2.5 p-3.5">
        <Text className="font-sans text-sm font-semibold text-foreground dark:text-foreground-dark">
          1. Runtime &amp; ADB Tools
        </Text>
        <View className="flex-row gap-2">
          {(["ubuntu-arm64", "arch-arm64"] as const).map((id) => (
            <Button
              key={id}
              className="flex-1"
              onPress={() => setDistroId(id)}
              size="sm"
              variant={distroId === id ? "default" : "outline"}
            >
              {id === "ubuntu-arm64" ? "Ubuntu" : "Arch"}
            </Button>
          ))}
        </View>
        <Button
          disabled={busy}
          onPress={() => void runInRuntime(buildAdbInstallCommand(distroId))}
          size="sm"
          variant="outline"
        >
          Install android-tools (adb)
        </Button>
      </Card>

      <Card className="gap-2.5 p-3.5">
        <Text className="font-sans text-sm font-semibold text-foreground dark:text-foreground-dark">
          2. Pair &amp; Connect (Android Developer Options → Wireless Debugging)
        </Text>
        <View className="flex-row gap-2">
          <Input
            autoCapitalize="none"
            className="h-9 flex-1 font-mono text-xs"
            onChangeText={setPairAddress}
            placeholder="IP:PairPort (127.0.0.1:37123)"
            value={pairAddress}
          />
          <Input
            className="h-9 w-28 font-mono text-xs"
            keyboardType="number-pad"
            onChangeText={setPairCode}
            placeholder="6-digit code"
            value={pairCode}
          />
        </View>
        <Button
          disabled={busy}
          leftIcon={<Link2 color={theme.text} size={14} />}
          onPress={() => {
            try {
              void runInRuntime(buildAdbPairCommand(pairAddress, pairCode));
            } catch (e) {
              Alert.alert("ADB Pair", e instanceof Error ? e.message : String(e));
            }
          }}
          size="sm"
          variant="outline"
        >
          Pair Device
        </Button>

        <View className="flex-row gap-2 pt-1">
          <Input
            autoCapitalize="none"
            className="h-9 flex-1 font-mono text-xs"
            onChangeText={setConnectAddress}
            placeholder="IP:ConnectPort (127.0.0.1:41235)"
            value={connectAddress}
          />
          <Button
            disabled={busy}
            leftIcon={<Play color={theme.background} size={14} />}
            onPress={() => {
              try {
                void runInRuntime(buildAdbConnectCommand(connectAddress));
              } catch (e) {
                Alert.alert("ADB Connect", e instanceof Error ? e.message : String(e));
              }
            }}
            size="sm"
          >
            Connect
          </Button>
        </View>
      </Card>

      <Card className="gap-2 p-3.5">
        <Text className="font-sans text-sm font-semibold text-foreground dark:text-foreground-dark">
          3. Quick ADB Diagnostics
        </Text>
        <View className="flex-row flex-wrap gap-1.5">
          {[
            ["Devices", "adb devices -l"],
            ["Logcat (50)", "adb logcat -d -t 50"],
            ["User Apps", "adb shell pm list packages -3"],
            ["Battery", "adb shell dumpsys battery"],
          ].map(([label, cmd]) => (
            <Button
              key={label}
              disabled={busy}
              onPress={() => void runInRuntime(cmd)}
              size="sm"
              variant="outline"
            >
              {label}
            </Button>
          ))}
        </View>
        <View className="flex-row gap-1.5">
          <Input
            autoCapitalize="none"
            className="h-9 flex-1 font-mono text-xs"
            onChangeText={setCustomAdbCmd}
            value={customAdbCmd}
          />
          <Button
            disabled={busy}
            leftIcon={<Terminal color={theme.background} size={14} />}
            onPress={() => void runInRuntime(customAdbCmd)}
            size="sm"
          >
            Run
          </Button>
        </View>
      </Card>

      <ScrollView className="max-h-56 rounded-2xl border border-border bg-[#0B101B] p-3 dark:border-border-dark">
        <Text selectable className="font-mono text-xs text-[#E2E8F0]">
          {logs.length > 0 ? logs.join("\n") : "ADB command output appears here."}
        </Text>
      </ScrollView>
    </Container>
  );
}
