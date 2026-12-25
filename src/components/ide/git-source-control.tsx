import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Check,
  GitBranch,
  Minus,
  Plus,
  RefreshCw,
} from "lucide-react-native";
import { useCallback, useState } from "react";
import { Alert, ScrollView, Text, View } from "react-native";
import { getLocalLinuxRuntimeModule } from "local-linux-runtime";

import { UnifiedDiffViewer } from "@/components/ide/unified-diff-viewer";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useTheme } from "@/hooks/use-theme";
import {
  buildGitShellCommand,
  parseGitStatusPorcelain,
  type GitStatusEntry,
} from "@/modules/git/workspace-git-service";

export function GitSourceControl({
  distroId = "arch-arm64",
  cwd,
}: {
  distroId?: string;
  cwd?: string;
}) {
  const theme = useTheme();
  const runtime = getLocalLinuxRuntimeModule();
  const [branch, setBranch] = useState("main");
  const [entries, setEntries] = useState<GitStatusEntry[]>([]);
  const [diffText, setDiffText] = useState("");
  const [commitMessage, setCommitMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const execGit = useCallback(
    async (command: string) => {
      if (!runtime) {
        throw new Error("Git execution inside IDE requires Android native PRoot runtime.");
      }
      return runtime.execCommand(distroId, command);
    },
    [distroId, runtime],
  );

  const refreshStatus = useCallback(async () => {
    setBusy(true);
    try {
      const res = await execGit(buildGitShellCommand({ kind: "status", cwd }));
      const lines = res.output.trim().split(/\r?\n/);
      const possibleBranch = lines.at(-1)?.trim();
      setEntries(parseGitStatusPorcelain(res.output));
      if (possibleBranch && !possibleBranch.includes(" ")) {
        setBranch(possibleBranch);
      }
    } catch (error) {
      Alert.alert(
        "Git Status",
        error instanceof Error ? error.message : String(error),
      );
    } finally {
      setBusy(false);
    }
  }, [cwd, execGit]);

  const handleViewDiff = async (path?: string, staged?: boolean) => {
    setBusy(true);
    try {
      const res = await execGit(
        buildGitShellCommand({ kind: "diff", path, staged, cwd }),
      );
      setDiffText(res.output);
    } finally {
      setBusy(false);
    }
  };

  const handleToggleStage = async (entry: GitStatusEntry) => {
    setBusy(true);
    try {
      await execGit(
        buildGitShellCommand({
          kind: entry.staged ? "unstage" : "stage",
          path: entry.path,
          cwd,
        }),
      );
      await refreshStatus();
    } finally {
      setBusy(false);
    }
  };

  const handleCommit = async () => {
    const clean = commitMessage.trim();
    if (!clean) return;
    setBusy(true);
    try {
      await execGit(
        buildGitShellCommand({ kind: "commit", message: clean, cwd }),
      );
      setCommitMessage("");
      await refreshStatus();
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView contentContainerClassName="gap-sp-3 pb-sp-6">
      <Card className="gap-sp-2 p-sp-3">
        <View className="flex-row items-center justify-between">
          <View className="flex-row items-center gap-2">
            <GitBranch color={theme.accent} size={15} />
            <Text className="font-mono text-sm font-semibold text-foreground dark:text-foreground-dark">
              {branch}
            </Text>
          </View>
          <View className="flex-row gap-1.5">
            <Button
              disabled={busy}
              leftIcon={<RefreshCw color={theme.text} size={13} />}
              onPress={() => void refreshStatus()}
              size="sm"
              variant="outline"
            >
              Refresh
            </Button>
            <Button
              disabled={busy}
              leftIcon={<ArrowDownToLine color={theme.text} size={13} />}
              onPress={() => void execGit(buildGitShellCommand({ kind: "pull", cwd })).then(refreshStatus)}
              size="sm"
              variant="outline"
            >
              Pull
            </Button>
            <Button
              disabled={busy}
              leftIcon={<ArrowUpFromLine color={theme.text} size={13} />}
              onPress={() => void execGit(buildGitShellCommand({ kind: "push", cwd }))}
              size="sm"
              variant="outline"
            >
              Push
            </Button>
          </View>
        </View>

        <View className="flex-row items-center gap-sp-2">
          <Input
            className="h-10 flex-1"
            onChangeText={setCommitMessage}
            placeholder="Commit message..."
            value={commitMessage}
          />
          <Button
            disabled={busy || !commitMessage.trim()}
            leftIcon={<Check color={theme.background} size={14} />}
            onPress={() => void handleCommit()}
            size="sm"
          >
            Commit
          </Button>
        </View>
      </Card>

      {entries.map((entry) => (
        <View
          key={entry.path}
          className="flex-row items-center justify-between rounded-xl border border-border bg-card px-3 py-2 dark:border-border-dark dark:bg-card-dark"
        >
          <Text
            className="min-w-0 flex-1 font-mono text-xs text-foreground dark:text-foreground-dark"
            numberOfLines={1}
          >
            [{entry.indexStatus}
            {entry.worktreeStatus}] {entry.path}
          </Text>
          <View className="flex-row gap-1.5">
            <Button
              disabled={busy}
              onPress={() => void handleViewDiff(entry.path, entry.staged)}
              size="sm"
              variant="outline"
            >
              Diff
            </Button>
            <Button
              disabled={busy}
              leftIcon={
                entry.staged ? (
                  <Minus color={theme.text} size={13} />
                ) : (
                  <Plus color={theme.text} size={13} />
                )
              }
              onPress={() => void handleToggleStage(entry)}
              size="sm"
              variant="outline"
            >
              {entry.staged ? "Unstage" : "Stage"}
            </Button>
          </View>
        </View>
      ))}

      {diffText ? <UnifiedDiffViewer diffText={diffText} /> : null}
    </ScrollView>
  );
}
