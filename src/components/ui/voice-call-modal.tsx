import {
  Headphones,
  Mic,
  MicOff,
  PhoneOff,
  RotateCcw,
  Settings,
  Volume2,
  VolumeX,
} from "lucide-react-native";
import { useEffect, useRef } from "react";
import {
  ActivityIndicator,
  Modal as ReactNativeModal,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "@/components/ui/button";
import { useTheme } from "@/hooks/use-theme";
import type {
  LiveCallStatus,
  LiveCallTranscriptEntry,
} from "@/hooks/use-gemini-live-call";

export type VoiceCallModalProps = {
  visible: boolean;
  status: LiveCallStatus;
  muted: boolean;
  speakerOn: boolean;
  level: number;
  elapsedSeconds: number;
  errorMessage: string | null;
  entries: LiveCallTranscriptEntry[];
  onToggleMute: () => void;
  onToggleSpeaker: () => void;
  onEndCall: () => void;
  onRetry: () => void;
  onOpenSettings?: () => void;
};

function formatElapsed(seconds: number) {
  const mins = Math.floor(seconds / 60)
    .toString()
    .padStart(2, "0");
  const secs = (seconds % 60).toString().padStart(2, "0");
  return `${mins}:${secs}`;
}

function getStatusLabel(status: LiveCallStatus, muted: boolean) {
  if (status === "connecting") return "Connecting to Gemini Live…";
  if (status === "speaking") return "Speaking";
  if (status === "listening") return muted ? "Muted" : "Listening";
  if (status === "error") return "Connection issue";
  return "Ready";
}

export function VoiceCallModal({
  visible,
  status,
  muted,
  speakerOn,
  level,
  elapsedSeconds,
  errorMessage,
  entries,
  onToggleMute,
  onToggleSpeaker,
  onEndCall,
  onRetry,
  onOpenSettings,
}: VoiceCallModalProps) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const scrollRef = useRef<ScrollView>(null);

  const pulse = useSharedValue(1);

  useEffect(() => {
    if (!visible || reduceMotion) {
      cancelAnimation(pulse);
      pulse.value = 1;
      return;
    }

    if (status === "speaking") {
      pulse.value = withRepeat(
        withTiming(1.16, { duration: 650, easing: Easing.inOut(Easing.quad) }),
        -1,
        true,
      );
      return;
    }

    if (status === "listening") {
      pulse.value = withTiming(1 + Math.min(0.24, level * 0.28), {
        duration: 110,
        easing: Easing.out(Easing.quad),
      });
      return;
    }

    cancelAnimation(pulse);
    pulse.value = 1;
  }, [level, pulse, reduceMotion, status, visible]);

  useEffect(() => {
    if (entries.length > 0) {
      requestAnimationFrame(() => {
        scrollRef.current?.scrollToEnd({ animated: true });
      });
    }
  }, [entries]);

  const ringStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulse.value }],
  }));

  const statusLabel = getStatusLabel(status, muted);

  return (
    <ReactNativeModal
      animationType="slide"
      onRequestClose={onEndCall}
      statusBarTranslucent
      transparent={false}
      visible={visible}
    >
      <View
        className="flex-1 bg-background dark:bg-background-dark"
        style={{
          paddingTop: insets.top + 16,
          paddingBottom: Math.max(insets.bottom, 20) + 12,
          paddingHorizontal: 20,
        }}
      >
        <View className="flex-row items-center justify-between">
          <View className="flex-row items-center gap-2">
            <View className="h-9 w-9 items-center justify-center rounded-full bg-secondary dark:bg-secondary-dark">
              <Headphones color={theme.text} size={18} />
            </View>
            <View>
              <Text className="font-sans text-base font-semibold text-foreground dark:text-foreground-dark">
                NEXORA Live
              </Text>
              <Text className="font-sans text-xs text-muted-foreground dark:text-muted-foreground-dark">
                {statusLabel}
              </Text>
            </View>
          </View>

          <View className="rounded-full border border-border bg-card px-3 py-1 dark:border-border-dark dark:bg-card-dark">
            <Text className="font-mono text-xs text-foreground dark:text-foreground-dark">
              {formatElapsed(elapsedSeconds)}
            </Text>
          </View>
        </View>

        <View className="flex-1 items-center justify-center py-6">
          <Animated.View
            style={[
              ringStyle,
              {
                width: 164,
                height: 164,
                borderRadius: 82,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor:
                  status === "error"
                    ? "rgba(239, 68, 68, 0.14)"
                    : status === "speaking"
                      ? "rgba(89, 150, 255, 0.22)"
                      : "rgba(89, 150, 255, 0.12)",
              },
            ]}
          >
            <View
              className="h-28 w-28 items-center justify-center rounded-full border border-border bg-card dark:border-border-dark dark:bg-card-dark"
            >
              {status === "connecting" ? (
                <ActivityIndicator color={theme.text} size="large" />
              ) : (
                <Headphones
                  color={status === "error" ? theme.destructive : theme.accent}
                  size={40}
                />
              )}
            </View>
          </Animated.View>

          {errorMessage ? (
            <View className="mt-6 w-full gap-3 rounded-2xl border border-border bg-card p-4 dark:border-border-dark dark:bg-card-dark">
              <Text className="font-sans text-sm text-destructive dark:text-destructive">
                {errorMessage}
              </Text>
              <View className="flex-row gap-2">
                <Button
                  className="flex-1"
                  leftIcon={<RotateCcw color={theme.text} size={15} />}
                  onPress={onRetry}
                  variant="outline"
                >
                  Retry
                </Button>
                {onOpenSettings ? (
                  <Button
                    className="flex-1"
                    leftIcon={<Settings color={theme.background} size={15} />}
                    onPress={() => {
                      onEndCall();
                      onOpenSettings();
                    }}
                  >
                    Settings
                  </Button>
                ) : null}
              </View>
            </View>
          ) : (
            <ScrollView
              ref={scrollRef}
              className="mt-6 w-full flex-1 rounded-2xl border border-border bg-card/60 px-4 py-3 dark:border-border-dark dark:bg-card-dark/60"
              contentContainerClassName="gap-2 pb-2"
              showsVerticalScrollIndicator={false}
            >
              {entries.length === 0 ? (
                <Text className="py-4 text-center font-sans text-sm text-muted-foreground dark:text-muted-foreground-dark">
                  {status === "connecting"
                    ? "Setting up live audio stream…"
                    : "Speak naturally in Kannada, English, or any language."}
                </Text>
              ) : (
                entries.map((entry) => (
                  <View
                    key={entry.id}
                    className={
                      entry.role === "user"
                        ? "self-end rounded-2xl bg-secondary px-3 py-2 dark:bg-secondary-dark"
                        : entry.role === "system"
                          ? "self-center rounded-xl border border-border px-3 py-1.5 dark:border-border-dark"
                          : "self-start rounded-2xl bg-background px-3 py-2 dark:bg-background-dark"
                    }
                  >
                    <Text className="font-sans text-sm text-foreground dark:text-foreground-dark">
                      {entry.text}
                    </Text>
                  </View>
                ))
              )}
            </ScrollView>
          )}
        </View>

        <View className="flex-row items-center justify-center gap-6 pt-2">
          <Pressable
            accessibilityLabel={muted ? "Unmute microphone" : "Mute microphone"}
            accessibilityRole="button"
            className="h-14 w-14 items-center justify-center rounded-full bg-secondary dark:bg-secondary-dark"
            onPress={onToggleMute}
            style={({ pressed }) => (pressed ? { opacity: 0.8 } : null)}
          >
            {muted ? (
              <MicOff color={theme.destructive} size={22} />
            ) : (
              <Mic color={theme.text} size={22} />
            )}
          </Pressable>

          <Pressable
            accessibilityLabel="End live voice call"
            accessibilityRole="button"
            className="h-16 w-16 items-center justify-center rounded-full"
            onPress={onEndCall}
            style={({ pressed }) => ({
              backgroundColor: theme.destructive,
              opacity: pressed ? 0.85 : 1,
            })}
          >
            <PhoneOff color="#FFFFFF" size={24} />
          </Pressable>

          <Pressable
            accessibilityLabel={
              speakerOn ? "Switch to earpiece" : "Turn on speaker"
            }
            accessibilityRole="button"
            className="h-14 w-14 items-center justify-center rounded-full bg-secondary dark:bg-secondary-dark"
            onPress={() => {
              void onToggleSpeaker();
            }}
            style={({ pressed }) => (pressed ? { opacity: 0.8 } : null)}
          >
            {speakerOn ? (
              <Volume2 color={theme.text} size={22} />
            ) : (
              <VolumeX color={theme.textSecondary} size={22} />
            )}
          </Pressable>
        </View>
      </View>
    </ReactNativeModal>
  );
}
