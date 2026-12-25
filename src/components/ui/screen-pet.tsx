import { StyleSheet, Pressable, Text, View } from "react-native";
import { useState } from "react";
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from "react-native-svg";

import { useAppearancePrefs } from "@/hooks/use-theme";
import { WALLPAPER_PRESETS } from "@/modules/theme/appearance-prefs";

export function ChatWallpaperBackdrop() {
  const prefs = useAppearancePrefs();
  if (prefs.wallpaperId === "none") return null;
  const preset =
    WALLPAPER_PRESETS.find((w) => w.id === prefs.wallpaperId) ??
    WALLPAPER_PRESETS[0];

  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFillObject, { opacity: prefs.wallpaperOpacity }]}
    >
      <Svg
        height="100%"
        preserveAspectRatio="none"
        viewBox="0 0 100 100"
        width="100%"
      >
        <Defs>
          <LinearGradient id="wp-grad" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0%" stopColor={preset.colors[0]} stopOpacity="0.45" />
            <Stop offset="100%" stopColor={preset.colors[1]} stopOpacity="0.15" />
          </LinearGradient>
          <RadialGradient id="wp-orb" cx="75%" cy="18%" rx="55%" ry="42%">
            <Stop offset="0%" stopColor={preset.colors[0]} stopOpacity="0.55" />
            <Stop offset="100%" stopColor={preset.colors[0]} stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="100" height="100" fill="url(#wp-grad)" />
        <Rect x="0" y="0" width="100" height="100" fill="url(#wp-orb)" />
      </Svg>
    </View>
  );
}

export function ScreenPetBadge() {
  const prefs = useAppearancePrefs();
  const [mood, setMood] = useState<"idle" | "happy">("idle");
  if (!prefs.petEnabled) return null;

  return (
    <Pressable
      accessibilityLabel="Screen pet companion"
      className="flex-row items-center gap-1.5 rounded-full border border-white/25 bg-card/85 px-2.5 py-1 dark:border-white/15 dark:bg-card-dark/80"
      onPress={() => setMood((m) => (m === "idle" ? "happy" : "idle"))}
    >
      <Svg height={16} viewBox="0 0 24 24" width={16}>
        {prefs.petKind === "orb" ? (
          <Circle cx="12" cy="12" fill="#3B82F6" r="8" />
        ) : prefs.petKind === "spark" ? (
          <Path
            d="M12 2L14.5 9.5L22 12L14.5 14.5L12 22L9.5 14.5L2 12L9.5 9.5Z"
            fill="#F59E0B"
          />
        ) : (
          <>
            <Rect fill="#8B5CF6" height="14" rx="4" width="16" x="4" y="5" />
            <Circle cx="9" cy="11" fill="#FFFFFF" r="1.5" />
            <Circle cx="15" cy="11" fill="#FFFFFF" r="1.5" />
          </>
        )}
      </Svg>
      <Text className="font-mono text-[10px] font-semibold text-foreground dark:text-foreground-dark">
        {mood === "happy" ? "Ready!" : prefs.petKind.toUpperCase()}
      </Text>
    </Pressable>
  );
}
