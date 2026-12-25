import { Code2, Maximize2, Rocket } from "lucide-react-native";
import { useMemo, useState } from "react";
import { Alert, Modal, Text, View } from "react-native";
import WebView from "react-native-webview";

import { Container } from "@/components/shared/container";
import { Button } from "@/components/ui/button";
import { CodeBlock, CodeBlockContent } from "@/components/ui/code-block";
import { useColorScheme } from "@/hooks/use-color-scheme";
import { useTheme } from "@/hooks/use-theme";
import { createMiniApp } from "@/modules/miniapps/miniapp-store";
import {
  buildGenerativeUiHtml,
  type GenerativeUiLanguage,
} from "@/modules/miniapps/render-v1";

export function GenerativeUiBlock({
  code,
  language,
}: {
  code: string;
  language: GenerativeUiLanguage;
}) {
  const theme = useTheme();
  const colorScheme = useColorScheme();
  const dark = colorScheme === "dark";
  const [showSource, setShowSource] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [height, setHeight] = useState(language === "html_app" ? 300 : 230);

  const html = useMemo(
    () => buildGenerativeUiHtml({ language, content: code, dark }),
    [code, dark, language],
  );

  const handleSaveMiniApp = async () => {
    const app = await createMiniApp({
      name: `Widget (${language})`,
      description: "Saved from interactive chat canvas",
      html,
    });
    Alert.alert(
      "Saved to Mini Apps",
      `"${app.name}" is now available under Library → Mini Apps.`,
    );
  };

  return (
    <View className="my-2 overflow-hidden rounded-2xl border border-border bg-card dark:border-border-dark dark:bg-card-dark">
      <View className="flex-row items-center justify-between border-b border-border px-3 py-2 dark:border-border-dark">
        <Text className="font-mono text-xs font-semibold text-foreground dark:text-foreground-dark">
          {language.toUpperCase()}
        </Text>
        <View className="flex-row items-center gap-1.5">
          <Button
            leftIcon={<Code2 color={theme.text} size={13} />}
            onPress={() => setShowSource((v) => !v)}
            size="sm"
            variant="ghost"
          >
            {showSource ? "Preview" : "Code"}
          </Button>
          {language === "html_app" ? (
            <Button
              leftIcon={<Rocket color={theme.text} size={13} />}
              onPress={() => void handleSaveMiniApp()}
              size="sm"
              variant="ghost"
            >
              Save App
            </Button>
          ) : null}
          <Button
            leftIcon={<Maximize2 color={theme.text} size={13} />}
            onPress={() => setFullscreen(true)}
            size="icon-xs"
            variant="ghost"
          />
        </View>
      </View>

      {showSource ? (
        <CodeBlock>
          <CodeBlockContent code={code} language={language} />
        </CodeBlock>
      ) : (
        <View style={{ height }}>
          <WebView
            allowFileAccess={false}
            javaScriptEnabled
            onMessage={(ev) => {
              try {
                const msg = JSON.parse(ev.nativeEvent.data) as {
                  type?: string;
                  height?: number;
                };
                if (msg.type === "resize" && typeof msg.height === "number") {
                  setHeight(Math.max(140, Math.min(560, msg.height)));
                }
              } catch {
                // Ignore non-JSON messages.
              }
            }}
            originWhitelist={["about:*", "data:*"]}
            scrollEnabled
            source={{ html }}
            style={{ backgroundColor: "transparent", flex: 1 }}
          />
        </View>
      )}

      <Modal
        animationType="slide"
        onRequestClose={() => setFullscreen(false)}
        transparent={false}
        visible={fullscreen}
      >
        <Container
          contentClassName="flex-1 gap-sp-2 py-sp-3"
          includeBottomTabInset={false}
        >
          <View className="flex-row items-center justify-between">
            <Text className="font-mono text-base font-semibold text-foreground dark:text-foreground-dark">
              {language.toUpperCase()} Canvas
            </Text>
            <Button
              onPress={() => setFullscreen(false)}
              size="sm"
              variant="outline"
            >
              Close
            </Button>
          </View>
          <View className="flex-1 overflow-hidden rounded-2xl border border-border dark:border-border-dark">
            <WebView
              allowFileAccess={false}
              javaScriptEnabled
              originWhitelist={["about:*", "data:*"]}
              source={{ html }}
              style={{ flex: 1 }}
            />
          </View>
        </Container>
      </Modal>
    </View>
  );
}
