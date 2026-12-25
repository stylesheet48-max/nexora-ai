import { useRouter } from "expo-router";
import { getLocalLinuxRuntimeModule, type LinuxDistroId } from "local-linux-runtime";
import { ChevronLeft, Download, Monitor, Play, Square } from "lucide-react-native";
import { useState } from "react";
import { Alert, Platform, Text, View } from "react-native";
import WebView from "react-native-webview";

import { Container } from "@/components/shared/container";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useTheme } from "@/hooks/use-theme";
import {
  buildX11DesktopInstallCommand,
  buildX11DesktopLaunchCommand,
} from "@/modules/runtime/adb-service";

const VNC_VIEWER_URL =
  "http://127.0.0.1:6080/vnc.html?autoconnect=1&resize=scale";

export default function LinuxDesktopScreen() {
  const router = useRouter();
  const theme = useTheme();
  const runtime = getLocalLinuxRuntimeModule();
  const [distroId, setDistroId] = useState<LinuxDistroId>("ubuntu-arm64");
  const [running, setRunning] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [statusNote, setStatusNote] = useState("Ready to install or launch X11 noVNC.");

  const installDesktop = async () => {
    if (!runtime) {
      Alert.alert("Android APK Required", "X11 desktop runs inside PRoot on Android.");
      return;
    }
    setInstalling(true);
    setStatusNote("Installing Fluxbox, TigerVNC & noVNC inside PRoot...");
    try {
      const res = await runtime.execCommand(
        distroId,
        buildX11DesktopInstallCommand(distroId),
      );
      setStatusNote(
        res.exitCode === 0
          ? "X11 & noVNC installed cleanly. Tap Launch Desktop."
          : `Install exited (${res.exitCode}). Check Local Linux DNS/logs.`,
      );
    } finally {
      setInstalling(false);
    }
  };

  const toggleDesktop = async () => {
    if (!runtime) return;
    if (running) {
      await runtime.stopBackgroundProcess("x11-desktop");
      setRunning(false);
      setStatusNote("X11 desktop stopped.");
      return;
    }
    setStatusNote("Starting VNC (:1) & noVNC bridge on port 6080...");
    await runtime.startBackgroundProcess(
      distroId,
      "x11-desktop",
      buildX11DesktopLaunchCommand(6080),
    );
    setRunning(true);
    setStatusNote("X11 noVNC live at 127.0.0.1:6080");
  };

  return (
    <Container
      contentClassName="flex-1 gap-2 !px-3 py-2"
      includeBottomTabInset={false}
    >
      <View className="flex-row items-center justify-between gap-2">
        <View className="flex-row items-center gap-1.5">
          <Button
            leftIcon={<ChevronLeft color={theme.text} size={17} />}
            onPress={() => router.back()}
            size="icon-xs"
            variant="ghost"
          />
          <Monitor color={theme.accent} size={18} />
          <Text className="font-sans text-lg font-semibold text-foreground dark:text-foreground-dark">
            Linux X11 Desktop
          </Text>
        </View>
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

      <Card className="flex-row items-center justify-between gap-2 p-2.5">
        <View className="min-w-0 flex-1">
          <Text className="font-sans text-xs font-semibold text-foreground dark:text-foreground-dark">
            Virtual Screen (noVNC :6080)
          </Text>
          <Text
            className="font-mono text-[10px] text-muted-foreground dark:text-muted-foreground-dark"
            numberOfLines={1}
          >
            {statusNote}
          </Text>
        </View>
        <Button
          disabled={installing}
          leftIcon={<Download color={theme.text} size={13} />}
          loading={installing}
          onPress={() => void installDesktop()}
          size="sm"
          variant="outline"
        >
          Setup
        </Button>
        <Button
          leftIcon={
            running ? (
              <Square color={theme.destructive} size={13} />
            ) : (
              <Play color={theme.background} size={13} />
            )
          }
          onPress={() => void toggleDesktop()}
          size="sm"
        >
          {running ? "Stop" : "Launch"}
        </Button>
      </Card>

      <View className="flex-1 overflow-hidden rounded-2xl border border-border bg-[#0B101B] dark:border-border-dark">
        {running && Platform.OS !== "web" ? (
          <WebView
            javaScriptEnabled={true}
            originWhitelist={["*"]}
            source={{ uri: VNC_VIEWER_URL }}
            style={{ flex: 1 }}
          />
        ) : (
          <View className="flex-1 items-center justify-center p-6">
            <Text className="text-center font-sans text-sm text-muted-foreground dark:text-muted-foreground-dark">
              Tap Setup once to install Fluxbox + noVNC inside {distroId}, then tap Launch to stream your Linux GUI desktop right here.
            </Text>
          </View>
        )}
      </View>
    </Container>
  );
}
