import * as Clipboard from "expo-clipboard";
import { Copy, Globe, Trash2 } from "lucide-react-native";
import { useState } from "react";
import { Modal, ScrollView, Text, View } from "react-native";

import { Container } from "@/components/shared/container";
import { Button } from "@/components/ui/button";
import { useTheme } from "@/hooks/use-theme";
import type { BrowserNetworkEntry } from "@/modules/preview/browser-session";

export function NetworkInspectorModal({
  visible,
  requests,
  onClear,
  onClose,
}: {
  visible: boolean;
  requests: BrowserNetworkEntry[];
  onClear: () => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const [errorsOnly, setErrorsOnly] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);

  const visibleRequests = requests
    .filter((r) => !errorsOnly || r.error || r.status >= 400 || r.status === 0)
    .slice()
    .reverse();

  const copyCurl = async (entry: BrowserNetworkEntry) => {
    const cmd = `curl -X ${entry.method} '${entry.url.replace(/'/g, `'\\''`)}'`;
    await Clipboard.setStringAsync(cmd);
    setCopiedUrl(entry.url);
    setTimeout(() => setCopiedUrl(null), 1600);
  };

  return (
    <Modal
      animationType="slide"
      onRequestClose={onClose}
      transparent={false}
      visible={visible}
    >
      <Container
        contentClassName="flex-1 gap-sp-3 py-sp-3"
        includeBottomTabInset={false}
      >
        <View className="flex-row items-center justify-between">
          <View className="flex-row items-center gap-2">
            <Globe color={theme.accent} size={18} />
            <Text className="font-sans text-lg font-semibold text-foreground dark:text-foreground-dark">
              Network Inspector ({visibleRequests.length})
            </Text>
          </View>
          <Button onPress={onClose} size="sm" variant="outline">
            Done
          </Button>
        </View>

        <View className="flex-row items-center justify-between">
          <View className="flex-row gap-2">
            <Button
              onPress={() => setErrorsOnly(false)}
              size="sm"
              variant={!errorsOnly ? "default" : "outline"}
            >
              All
            </Button>
            <Button
              onPress={() => setErrorsOnly(true)}
              size="sm"
              variant={errorsOnly ? "default" : "outline"}
            >
              Errors Only
            </Button>
          </View>
          <Button
            leftIcon={<Trash2 color={theme.text} size={13} />}
            onPress={onClear}
            size="sm"
            variant="outline"
          >
            Clear
          </Button>
        </View>

        {copiedUrl ? (
          <Text className="font-sans text-xs text-primary dark:text-primary-dark">
            Copied cURL command.
          </Text>
        ) : null}

        <ScrollView contentContainerClassName="gap-sp-2 pb-sp-6">
          {visibleRequests.map((req, idx) => (
            <View
              key={`${req.timestamp}-${idx}`}
              className="gap-1 rounded-xl border border-border bg-card p-sp-2 dark:border-border-dark dark:bg-card-dark"
            >
              <View className="flex-row items-center justify-between">
                <Text className="font-mono text-xs font-semibold text-foreground dark:text-foreground-dark">
                  {req.method} · {req.status || "ERR"} · {req.durationMs}ms
                </Text>
                <Button
                  leftIcon={<Copy color={theme.text} size={12} />}
                  onPress={() => void copyCurl(req)}
                  size="sm"
                  variant="ghost"
                >
                  cURL
                </Button>
              </View>
              <Text
                className="font-mono text-[11px] text-muted-foreground dark:text-muted-foreground-dark"
                numberOfLines={2}
              >
                {req.url}
              </Text>
              {req.error ? (
                <Text className="font-mono text-[11px] text-destructive dark:text-destructive-dark">
                  {req.error}
                </Text>
              ) : null}
            </View>
          ))}
        </ScrollView>
      </Container>
    </Modal>
  );
}
