import { useRouter } from "expo-router";
import {
  ChevronLeft,
  ChevronRight,
  Globe,
  RefreshCw,
  Server,
} from "lucide-react-native";
import { useRef, useState } from "react";
import { Text, View } from "react-native";
import WebView from "react-native-webview";

import { Container } from "@/components/shared/container";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useTheme } from "@/hooks/use-theme";

const DEFAULT_BROWSER_URL = "https://github.com/stylesheet48-max/nexora-ai";

function normalizeBrowserInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return DEFAULT_BROWSER_URL;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.includes(".") && !trimmed.includes(" ")) {
    return `https://${trimmed}`;
  }
  return `https://duckduckgo.com/?q=${encodeURIComponent(trimmed)}`;
}

export default function InAppBrowserScreen() {
  const router = useRouter();
  const theme = useTheme();
  const webViewRef = useRef<WebView>(null);
  const [urlInput, setUrlInput] = useState(DEFAULT_BROWSER_URL);
  const [activeUrl, setActiveUrl] = useState(DEFAULT_BROWSER_URL);
  const [canGoBack, setCanGoBack] = useState(false);
  const [canGoForward, setCanGoForward] = useState(false);
  const [loading, setLoading] = useState(false);

  const navigate = () => {
    const nextUrl = normalizeBrowserInput(urlInput);
    setUrlInput(nextUrl);
    setActiveUrl(nextUrl);
  };

  return (
    <Container
      contentClassName="flex-1 gap-sp-2 !px-3 py-sp-2"
      includeBottomTabInset={false}
    >
      <View className="flex-row items-center gap-sp-2">
        <Button
          accessibilityLabel="Back to chat"
          leftIcon={<ChevronLeft color={theme.text} size={18} />}
          onPress={() => router.back()}
          size="icon-xs"
          variant="ghost"
        />
        <View className="min-w-0 flex-1 flex-row items-center gap-1.5">
          <Input
            autoCapitalize="none"
            autoCorrect={false}
            className="h-10 flex-1"
            keyboardType="url"
            onChangeText={setUrlInput}
            onSubmitEditing={navigate}
            placeholder="Enter URL or search…"
            returnKeyType="go"
            value={urlInput}
          />
          <Button
            accessibilityLabel="Open URL"
            leftIcon={<Globe color={theme.background} size={15} />}
            onPress={navigate}
            size="sm"
          >
            Go
          </Button>
        </View>
      </View>

      <View className="flex-row items-center justify-between gap-sp-2 px-1">
        <View className="flex-row items-center gap-sp-1">
          <Button
            accessibilityLabel="Browser back"
            disabled={!canGoBack}
            leftIcon={<ChevronLeft color={theme.text} size={16} />}
            onPress={() => webViewRef.current?.goBack()}
            size="icon-xs"
            variant="ghost"
          />
          <Button
            accessibilityLabel="Browser forward"
            disabled={!canGoForward}
            leftIcon={<ChevronRight color={theme.text} size={16} />}
            onPress={() => webViewRef.current?.goForward()}
            size="icon-xs"
            variant="ghost"
          />
          <Button
            accessibilityLabel="Reload page"
            leftIcon={<RefreshCw color={theme.text} size={15} />}
            onPress={() => webViewRef.current?.reload()}
            size="icon-xs"
            variant="ghost"
          />
          <Text className="ml-1 font-sans text-xs text-muted-foreground dark:text-muted-foreground-dark">
            {loading ? "Loading…" : "Ready"}
          </Text>
        </View>

        <Button
          leftIcon={<Server color={theme.text} size={14} />}
          onPress={() => router.push("/settings/integrations?phoneTools=1")}
          size="sm"
          variant="outline"
        >
          Browser MCP
        </Button>
      </View>

      <View className="flex-1 overflow-hidden rounded-2xl border border-border bg-white dark:border-border-dark">
        <WebView
          ref={webViewRef}
          onLoadEnd={() => setLoading(false)}
          onLoadStart={() => setLoading(true)}
          onNavigationStateChange={(navState) => {
            setCanGoBack(navState.canGoBack);
            setCanGoForward(navState.canGoForward);
            if (navState.url) {
              setUrlInput(navState.url);
            }
          }}
          source={{ uri: activeUrl }}
          style={{ flex: 1 }}
        />
      </View>
    </Container>
  );
}
