import { useMemo } from "react";
import { ScrollView, Text, View } from "react-native";

import { parseUnifiedDiff } from "@/modules/git/workspace-git-service";

export function UnifiedDiffViewer({ diffText }: { diffText: string }) {
  const hunks = useMemo(() => parseUnifiedDiff(diffText), [diffText]);

  if (!diffText.trim()) {
    return (
      <Text className="font-sans text-xs text-muted-foreground dark:text-muted-foreground-dark">
        No diff changes to display.
      </Text>
    );
  }

  return (
    <ScrollView
      className="max-h-72 rounded-xl border border-border bg-background p-2 dark:border-border-dark dark:bg-background-dark"
      horizontal
    >
      <View className="gap-1">
        {hunks.length === 0 ? (
          <Text className="font-mono text-xs text-foreground dark:text-foreground-dark">
            {diffText}
          </Text>
        ) : (
          hunks.map((hunk, i) => (
            <View key={`${hunk.header}-${i}`} className="gap-0.5">
              <Text className="font-mono text-[11px] font-semibold text-primary dark:text-primary-dark">
                {hunk.header}
              </Text>
              {hunk.lines.map((line, j) => (
                <Text
                  key={`${i}-${j}`}
                  className={
                    line.kind === "add"
                      ? "bg-emerald-500/15 font-mono text-xs text-emerald-700 dark:text-emerald-300"
                      : line.kind === "del"
                        ? "bg-rose-500/15 font-mono text-xs text-rose-700 dark:text-rose-300"
                        : "font-mono text-xs text-foreground dark:text-foreground-dark"
                  }
                >
                  {line.text}
                </Text>
              ))}
            </View>
          ))
        )}
      </View>
    </ScrollView>
  );
}
