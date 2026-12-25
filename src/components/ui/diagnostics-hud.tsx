import { Activity, RefreshCw } from "lucide-react-native";
import { Text, View } from "react-native";
import type { LocalLinuxEnvironmentInfo } from "local-linux-runtime";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useTheme } from "@/hooks/use-theme";
import { LOCAL_CLI_TOOLS } from "@/modules/runtime/local-cli-catalog";

type DiagnosticsHudCardProps = {
  env: LocalLinuxEnvironmentInfo | null;
  portStatus: Record<number, boolean>;
  bridgeUrl?: string | null;
  onRefresh: () => void;
};

export function DiagnosticsHudCard({
  env,
  portStatus,
  bridgeUrl,
  onRefresh,
}: DiagnosticsHudCardProps) {
  const theme = useTheme();
  const portItems = [
    ...LOCAL_CLI_TOOLS.filter((t) => t.port !== null).map((t) => ({
      label: t.label,
      port: t.port as number,
    })),
    { label: "WebView CDP", port: 9222 },
  ];

  return (
    <Card className="gap-sp-3 p-sp-3">
      <View className="flex-row items-center justify-between">
        <View className="flex-row items-center gap-2">
          <Activity color={theme.accent} size={16} />
          <Text className="font-sans text-base font-semibold text-foreground dark:text-foreground-dark">
            Live Runtime Diagnostics HUD
          </Text>
        </View>
        <Button
          leftIcon={<RefreshCw color={theme.text} size={13} />}
          onPress={onRefresh}
          size="sm"
          variant="outline"
        >
          Probe
        </Button>
      </View>

      <Text className="font-mono text-xs text-muted-foreground dark:text-muted-foreground-dark">
        ABI: {env?.abi ?? "unknown"} · PRoot: {env?.hasProotBinary ? "Ready" : "Missing"} · Running Daemons:{" "}
        {env?.runningServices?.length ?? 0}
      </Text>

      <Text className="font-mono text-xs text-muted-foreground dark:text-muted-foreground-dark">
        Phone Bridge MCP: {bridgeUrl ?? "Inactive"}
      </Text>

      <View className="flex-row flex-wrap gap-2">
        {portItems.map((item) => {
          const open = portStatus[item.port] === true;
          return (
            <View
              key={item.port}
              className="rounded-lg border border-border bg-background px-2.5 py-1 dark:border-border-dark dark:bg-background-dark"
            >
              <Text className="font-mono text-[11px] text-foreground dark:text-foreground-dark">
                {item.label} (:{item.port}) · {open ? "UP" : "DOWN"}
              </Text>
            </View>
          );
        })}
      </View>
    </Card>
  );
}
