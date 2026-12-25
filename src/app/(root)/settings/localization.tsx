import { useRouter } from "expo-router";
import { ChevronLeft, Globe, Layers, Palette } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Alert, Platform, Text, View } from "react-native";
import { getFloatingBubbleModule } from "floating-bubble";

import { Container } from "@/components/shared/container";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useTheme } from "@/hooks/use-theme";
import {
  APP_LANGUAGES,
  getActiveLanguage,
  setActiveLanguage,
  subscribeLanguage,
  type AppLanguageCode,
} from "@/modules/i18n/language-pack";
import {
  THEME_ACCENT_PRESETS,
  getSelectedAccentPreset,
  setSelectedAccentPreset,
} from "@/modules/theme/theme-presets";

export default function LocalizationAndPowerSettingsScreen() {
  const router = useRouter();
  const theme = useTheme();
  const bubble = getFloatingBubbleModule();
  const [lang, setLang] = useState<AppLanguageCode>(() => getActiveLanguage());
  const [accentId, setAccentId] = useState(() => getSelectedAccentPreset().id);
  const [bubbleShowing, setBubbleShowing] = useState(false);

  useEffect(() => subscribeLanguage(setLang), []);

  useEffect(() => {
    if (!bubble) return;
    void bubble.isShowing().then(setBubbleShowing).catch(() => {});
  }, [bubble]);

  const handleToggleBubble = async () => {
    if (Platform.OS !== "android" || !bubble) {
      Alert.alert("Android Required", "Floating bubble requires native Android APK.");
      return;
    }
    if (bubbleShowing) {
      await bubble.hideBubble();
      setBubbleShowing(false);
      return;
    }
    const granted = await bubble.hasOverlayPermission();
    if (!granted) {
      await bubble.requestOverlayPermission();
      return;
    }
    const shown = await bubble.showBubble("NEXORA AI · Ready");
    setBubbleShowing(shown);
  };

  return (
    <Container
      scroll
      contentClassName="gap-sp-4 py-sp-4"
      includeBottomTabInset={false}
    >
      <View className="flex-row items-center gap-2">
        <Button
          leftIcon={<ChevronLeft color={theme.text} size={16} />}
          onPress={() => router.back()}
          size="icon-xs"
          variant="ghost"
        />
        <Text className="font-sans text-xl font-semibold text-foreground dark:text-foreground-dark">
          Bubble, Themes &amp; Language
        </Text>
      </View>

      <Card className="gap-sp-3 p-sp-4">
        <View className="flex-row items-center gap-2">
          <Layers color={theme.accent} size={16} />
          <Text className="font-sans text-base font-semibold text-foreground dark:text-foreground-dark">
            Floating Chat Bubble (Android Overlay)
          </Text>
        </View>
        <Text className="font-sans text-xs text-muted-foreground dark:text-muted-foreground-dark">
          Shows a draggable pill over other apps to monitor NEXORA tasks and return with one tap.
        </Text>
        <Button onPress={() => void handleToggleBubble()} size="sm">
          {bubbleShowing ? "Hide Floating Bubble" : "Enable / Show Floating Bubble"}
        </Button>
      </Card>

      <Card className="gap-sp-3 p-sp-4">
        <View className="flex-row items-center gap-2">
          <Globe color={theme.accent} size={16} />
          <Text className="font-sans text-base font-semibold text-foreground dark:text-foreground-dark">
            Language Pack (English / ಕನ್ನಡ)
          </Text>
        </View>
        <View className="flex-row gap-2">
          {APP_LANGUAGES.map((item) => (
            <Button
              key={item.code}
              onPress={() => setActiveLanguage(item.code)}
              size="sm"
              variant={lang === item.code ? "default" : "outline"}
            >
              {item.nativeLabel}
            </Button>
          ))}
        </View>
      </Card>

      <Card className="gap-sp-3 p-sp-4">
        <View className="flex-row items-center gap-2">
          <Palette color={theme.accent} size={16} />
          <Text className="font-sans text-base font-semibold text-foreground dark:text-foreground-dark">
            Accent Theme Presets
          </Text>
        </View>
        <View className="flex-row flex-wrap gap-2">
          {THEME_ACCENT_PRESETS.map((preset) => (
            <Button
              key={preset.id}
              onPress={() => setAccentId(setSelectedAccentPreset(preset.id).id)}
              size="sm"
              variant={accentId === preset.id ? "default" : "outline"}
            >
              {preset.label}
            </Button>
          ))}
        </View>
      </Card>
    </Container>
  );
}
