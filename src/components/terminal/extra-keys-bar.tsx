import { Pressable, ScrollView, Text, View } from "react-native";

export type ExtraKeyItem = {
  id: string;
  label: string;
  kind: "char" | "ctrl" | "ctrl_combo" | "nav" | "action";
  value: string;
};

const EXTRA_KEYS: readonly ExtraKeyItem[] = [
  { id: "esc", label: "ESC", kind: "char", value: "\u001b" },
  { id: "tab", label: "TAB", kind: "char", value: "\t" },
  { id: "ctrl", label: "CTRL", kind: "ctrl", value: "ctrl" },
  { id: "ctrl_c", label: "^C", kind: "ctrl_combo", value: "\u0003" },
  { id: "ctrl_l", label: "CLR", kind: "action", value: "clear" },
  { id: "slash", label: "/", kind: "char", value: "/" },
  { id: "dash", label: "-", kind: "char", value: "-" },
  { id: "pipe", label: "|", kind: "char", value: "|" },
  { id: "tilde", label: "~", kind: "char", value: "~" },
  { id: "up", label: "↑", kind: "nav", value: "up" },
  { id: "down", label: "↓", kind: "nav", value: "down" },
  { id: "paste", label: "PASTE", kind: "action", value: "paste" },
];

export function ExtraKeysBar({
  ctrlArmed,
  onPressKey,
}: {
  ctrlArmed: boolean;
  onPressKey: (item: ExtraKeyItem) => void;
}) {
  return (
    <View className="border-t border-border bg-card/90 py-1.5 dark:border-border-dark dark:bg-card-dark/90">
      <ScrollView
        horizontal
        keyboardShouldPersistTaps="always"
        showsHorizontalScrollIndicator={false}
        contentContainerClassName="gap-1.5 px-2"
      >
        {EXTRA_KEYS.map((item) => {
          const active = item.kind === "ctrl" && ctrlArmed;
          return (
            <Pressable
              key={item.id}
              className={
                active
                  ? "min-w-10 items-center justify-center rounded-lg border border-primary bg-primary px-2.5 py-1.5"
                  : "min-w-10 items-center justify-center rounded-lg border border-border bg-background px-2.5 py-1.5 dark:border-border-dark dark:bg-background-dark"
              }
              onPress={() => onPressKey(item)}
            >
              <Text
                className={
                  active
                    ? "font-mono text-xs font-semibold text-primary-foreground"
                    : "font-mono text-xs font-medium text-foreground dark:text-foreground-dark"
                }
              >
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}
