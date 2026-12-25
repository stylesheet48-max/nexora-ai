import * as Clipboard from "expo-clipboard";
import { useRouter } from "expo-router";
import { Bug, ChevronLeft, Copy, RefreshCw, Trash2 } from "lucide-react-native";
import { useState } from "react";
import { Alert, ScrollView, Text, View } from "react-native";

import { Container } from "@/components/shared/container";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useTheme } from "@/hooks/use-theme";
import {
  clearBrowserTabLogs,
  getBrowserConsoleLogs,
  getBrowserNetworkLogs,
  getBrowserTabSnapshot,
} from "@/modules/preview/browser-session";
import { getTerminalSnapshot } from "@/modules/terminal/terminal-sessions";

export default function DeveloperLogsScreen() {
  const router = useRouter();
  const theme = useTheme();
  const [filter, setFilter] = useState<"browser" | "network" | "terminal">("browser");
  const [, setTick] = useState(0);

  const tabSnap = getBrowserTabSnapshot();
  const activeTab =
    tabSnap.tabs.find((t) => t.id === tabSnap.activeTabId) ?? tabSnap.tabs[0];
  const consoleLogs = activeTab ? getBrowserConsoleLogs(activeTab.id, 100) : [];
  const networkLogs = activeTab ? getBrowserNetworkLogs(activeTab.id, 100) : [];
  const termSnap = getTerminalSnapshot();

  const copyAll = async () => {
    const payload =
      filter === "browser"
        ? JSON.stringify(consoleLogs, null, 2)
        : filter === "network"
          ? JSON.stringify(networkLogs, null, 2)
          : termSnap.sessions.map((s) => `# ${s.title}\n${s.output}`).join("\n");
    await Clipboard.setStringAsync(payload);
    Alert.alert("Copied", `Copied ${filter} logs to clipboard.`);
  };

  return (
    <Container
      contentClassName="flex-1 gap-sp-3 py-sp-3"
      includeBottomTabInset={false}
    >
      <View className="flex-row items-center justify-between">
        <View className="flex-row items-center gap-sp-2">
          <Button
            leftIcon={<ChevronLeft color={theme.text} size={17} />}
            onPress={() => router.back()}
            size="icon-xs"
            variant="ghost"
          />
          <Bug color={theme.accent} size={19} />
          <Text className="font-sans text-xl font-semibold text-foreground dark:text-foreground-dark">
            Developer Logs
          </Text>
        </View>
        <View className="flex-row gap-1.5">
          <Button
            leftIcon={<Copy color={theme.text} size={13} />}
            onPress={() => void copyAll()}
            size="sm"
            variant="outline"
          >
            Copy
          </Button>
          <Button
            leftIcon={<RefreshCw color={theme.text} size={13} />}
            onPress={() => setTick((t) => t + 1)}
            size="icon-xs"
            variant="outline"
          />
        </View>
      </View>

      <View className="flex-row gap-1.5">
        {(
          [
            ["browser", `Console (${consoleLogs.length})`],
            ["network", `Network (${networkLogs.length})`],
            ["terminal", `Terminal (${termSnap.sessions.length})`],
          ] as const
        ).map(([key, label]) => (
          <Button
            key={key}
            className="flex-1"
            onPress={() => setFilter(key)}
            size="sm"
            variant={filter === key ? "default" : "outline"}
          >
            {label}
          </Button>
        ))}
      </View>

      {filter !== "terminal" && activeTab ? (
        <Button
          leftIcon={<Trash2 color={theme.destructive} size={13} />}
          onPress={() => {
            clearBrowserTabLogs(activeTab.id);
            setTick((t) => t + 1);
          }}
          size="sm"
          variant="outline"
        >
          Clear Active Tab Browser Logs
        </Button>
      ) : null}

      <ScrollView contentContainerClassName="gap-2 pb-6">
        {filter === "browser" ? (
          consoleLogs.length === 0 ? (
            <Card className="p-4">
              <Text className="font-sans text-xs text-muted-foreground dark:text-muted-foreground-dark">
                No console entries recorded for active browser tab.
              </Text>
            </Card>
          ) : (
            consoleLogs
              .slice()
              .reverse()
              .map((item, i) => (
                <Card key={`${item.timestamp}-${i}`} className="gap-0.5 p-2.5">
                  <Text className="font-mono text-[10px] font-semibold text-muted-foreground dark:text-muted-foreground-dark">
                    [{item.level.toUpperCase()}]
                  </Text>
                  <Text className="font-mono text-xs text-foreground dark:text-foreground-dark">
                    {item.message}
                  </Text>
                </Card>
              ))
          )
        ) : filter === "network" ? (
          networkLogs.length === 0 ? (
            <Card className="p-4">
              <Text className="font-sans text-xs text-muted-foreground dark:text-muted-foreground-dark">
                No network requests recorded yet.
              </Text>
            </Card>
          ) : (
            networkLogs
              .slice()
              .reverse()
              .map((req, i) => (
                <Card key={`${req.timestamp}-${i}`} className="gap-0.5 p-2.5">
                  <Text className="font-mono text-xs font-semibold text-foreground dark:text-foreground-dark">
                    {req.method} · {req.status || "ERR"} · {req.durationMs}ms
                  </Text>
                  <Text
                    className="font-mono text-[11px] text-muted-foreground dark:text-muted-foreground-dark"
                    numberOfLines={2}
                  >
                    {req.url}
                  </Text>
                </Card>
              ))
          )
        ) : (
          termSnap.sessions.map((s) => (
            <Card key={s.id} className="gap-1 p-3">
              <Text className="font-sans text-xs font-semibold text-foreground dark:text-foreground-dark">
                {s.title} ({s.distroId} · {s.cwd})
              </Text>
              <Text
                className="font-mono text-[11px] text-muted-foreground dark:text-muted-foreground-dark"
                numberOfLines={8}
              >
                {s.output || "(empty scrollback)"}
              </Text>
            </Card>
          ))
        )}
      </ScrollView>
    </Container>
  );
}
