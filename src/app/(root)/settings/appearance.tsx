import { useRouter } from "expo-router";
import { ChevronLeft, Palette, Sparkles, Type } from "lucide-react-native";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

import { Container } from "@/components/shared/container";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useAppearancePrefs, useTheme } from "@/hooks/use-theme";
import {
  PET_PRESETS,
  WALLPAPER_PRESETS,
  updateAppearanceState,
} from "@/modules/theme/appearance-prefs";
import {
  THEME_ACCENT_PRESETS,
  getSelectedAccentPreset,
  setSelectedAccentPreset,
} from "@/modules/theme/theme-presets";

export default function AppearanceStudioScreen() {
  const router = useRouter();
  const theme = useTheme();
  const prefs = useAppearancePrefs();
  const [accentId, setAccentId] = useState(getSelectedAccentPreset().id);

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
        <Palette color={theme.accent} size={19} />
        <Text className="font-sans text-xl font-semibold text-foreground dark:text-foreground-dark">
          Appearance &amp; Glass UI
        </Text>
      </View>

      <Card className="gap-2.5 p-3.5">
        <View className="flex-row items-center justify-between">
          <View>
            <Text className="font-sans text-sm font-semibold text-foreground dark:text-foreground-dark">
              Glassmorphism Studio
            </Text>
            <Text className="font-mono text-[11px] text-muted-foreground dark:text-muted-foreground-dark">
              Frosted translucent surfaces &amp; crisp 2-line panels
            </Text>
          </View>
          <Button
            onPress={() =>
              updateAppearanceState({ glassmorphism: !prefs.glassmorphism })
            }
            size="sm"
            variant={prefs.glassmorphism ? "default" : "outline"}
          >
            {prefs.glassmorphism ? "On" : "Off"}
          </Button>
        </View>

        <View className="flex-row gap-1.5">
          {(["subtle", "frosted", "crystal"] as const).map((level) => (
            <Button
              key={level}
              className="flex-1"
              onPress={() => updateAppearanceState({ glassIntensity: level })}
              size="sm"
              variant={prefs.glassIntensity === level ? "default" : "outline"}
            >
              {level}
            </Button>
          ))}
        </View>

        <View className="flex-row gap-1.5">
          {(["standard", "snappy", "reduced"] as const).map((m) => (
            <Button
              key={m}
              className="flex-1"
              onPress={() => updateAppearanceState({ motionMode: m })}
              size="sm"
              variant={prefs.motionMode === m ? "default" : "outline"}
            >
              Motion: {m}
            </Button>
          ))}
        </View>
      </Card>

      <View className="gap-2">
        <Text className="font-sans text-sm font-semibold text-foreground dark:text-foreground-dark">
          Theme Gallery
        </Text>
        <View className="flex-row flex-wrap gap-2">
          {THEME_ACCENT_PRESETS.map((preset) => {
            const active = accentId === preset.id;
            return (
              <Pressable
                key={preset.id}
                className={
                  active
                    ? "w-[48%] flex-row items-center gap-2 rounded-2xl border border-foreground bg-secondary p-2.5 dark:border-foreground-dark dark:bg-secondary-dark"
                    : "w-[48%] flex-row items-center gap-2 rounded-2xl border border-border/75 bg-card/80 p-2.5 dark:border-white/15 dark:bg-card-dark/75"
                }
                onPress={() => {
                  setSelectedAccentPreset(preset.id);
                  setAccentId(preset.id);
                }}
              >
                <View
                  style={{
                    width: 24,
                    height: 24,
                    borderRadius: 8,
                    backgroundColor: preset.hex,
                  }}
                />
                <View className="min-w-0 flex-1">
                  <Text
                    className="font-sans text-xs font-semibold text-foreground dark:text-foreground-dark"
                    numberOfLines={1}
                  >
                    {preset.label}
                  </Text>
                  <Text
                    className="font-mono text-[10px] text-muted-foreground dark:text-muted-foreground-dark"
                    numberOfLines={1}
                  >
                    {preset.subtitle}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>

      <Card className="gap-2.5 p-3.5">
        <View className="flex-row items-center gap-2">
          <Type color={theme.accent} size={16} />
          <View>
            <Text className="font-sans text-sm font-semibold text-foreground dark:text-foreground-dark">
              Typography &amp; Text Scale ({Math.round(prefs.textScale * 100)}%)
            </Text>
            <Text className="font-mono text-[10px] text-muted-foreground dark:text-muted-foreground-dark">
              Font preset &amp; readability scale
            </Text>
          </View>
        </View>
        <View className="flex-row gap-1.5">
          {(["geist", "mono", "system"] as const).map((font) => (
            <Button
              key={font}
              className="flex-1"
              onPress={() => updateAppearanceState({ fontFamily: font })}
              size="sm"
              variant={prefs.fontFamily === font ? "default" : "outline"}
            >
              {font}
            </Button>
          ))}
        </View>
        <View className="flex-row gap-1.5">
          {([0.9, 1.0, 1.1, 1.2] as const).map((scale) => (
            <Button
              key={scale}
              className="flex-1"
              onPress={() => updateAppearanceState({ textScale: scale })}
              size="sm"
              variant={
                Math.abs(prefs.textScale - scale) < 0.02 ? "default" : "outline"
              }
            >
              {Math.round(scale * 100)}%
            </Button>
          ))}
        </View>
      </Card>

      <View className="gap-2">
        <Text className="font-sans text-sm font-semibold text-foreground dark:text-foreground-dark">
          Chat &amp; Studio Wallpapers
        </Text>
        <View className="flex-row flex-wrap gap-2">
          {WALLPAPER_PRESETS.map((wp) => {
            const active = prefs.wallpaperId === wp.id;
            return (
              <Pressable
                key={wp.id}
                className={
                  active
                    ? "w-[48%] flex-row items-center gap-2 rounded-2xl border border-foreground bg-secondary p-2.5 dark:border-foreground-dark dark:bg-secondary-dark"
                    : "w-[48%] flex-row items-center gap-2 rounded-2xl border border-border/75 bg-card/80 p-2.5 dark:border-white/15 dark:bg-card-dark/75"
                }
                onPress={() => updateAppearanceState({ wallpaperId: wp.id })}
              >
                <Svg height={24} width={24}>
                  <Defs>
                    <LinearGradient id={`swatch-${wp.id}`} x1="0" y1="0" x2="1" y2="1">
                      <Stop offset="0%" stopColor={wp.colors[0]} />
                      <Stop offset="100%" stopColor={wp.colors[1]} />
                    </LinearGradient>
                  </Defs>
                  <Rect
                    fill={`url(#swatch-${wp.id})`}
                    height="24"
                    rx="7"
                    width="24"
                    x="0"
                    y="0"
                  />
                </Svg>
                <View className="min-w-0 flex-1">
                  <Text
                    className="font-sans text-xs font-semibold text-foreground dark:text-foreground-dark"
                    numberOfLines={1}
                  >
                    {wp.label}
                  </Text>
                  <Text
                    className="font-mono text-[10px] text-muted-foreground dark:text-muted-foreground-dark"
                    numberOfLines={1}
                  >
                    {wp.subtitle}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>

      <Card className="gap-2.5 p-3.5">
        <View className="flex-row items-center justify-between">
          <View className="flex-row items-center gap-2">
            <Sparkles color={theme.accent} size={16} />
            <View>
              <Text className="font-sans text-sm font-semibold text-foreground dark:text-foreground-dark">
                Screen Pet Companion
              </Text>
              <Text className="font-mono text-[10px] text-muted-foreground dark:text-muted-foreground-dark">
                Interactive SVG companion in chat header
              </Text>
            </View>
          </View>
          <Button
            onPress={() =>
              updateAppearanceState({ petEnabled: !prefs.petEnabled })
            }
            size="sm"
            variant={prefs.petEnabled ? "default" : "outline"}
          >
            {prefs.petEnabled ? "Enabled" : "Off"}
          </Button>
        </View>
        <View className="flex-row flex-wrap gap-1.5">
          {PET_PRESETS.map((pet) => (
            <Button
              key={pet.id}
              onPress={() =>
                updateAppearanceState({ petKind: pet.id, petEnabled: true })
              }
              size="sm"
              variant={prefs.petKind === pet.id ? "default" : "outline"}
            >
              {pet.label}
            </Button>
          ))}
        </View>
      </Card>
    </Container>
  );
}
