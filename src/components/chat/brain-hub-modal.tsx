import * as Clipboard from "expo-clipboard";
import {
  Camera,
  Copy,
  GitCompare,
  History,
  Play,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Users,
} from "lucide-react-native";
import { useCallback, useEffect, useState } from "react";
import { Alert, Modal, ScrollView, Text, View } from "react-native";

import { Container } from "@/components/shared/container";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useTheme } from "@/hooks/use-theme";
import {
  captureWorkspaceCheckpoint,
  diffWorkspaceAgainstCheckpoint,
  listCheckpoints,
  restoreWorkspaceCheckpoint,
  type CheckpointFileChange,
  type CheckpointSummary,
} from "@/modules/checkpoints/checkpoint-store";
import {
  buildSyncedHarnessContext,
  readGlobalContext,
  writeGlobalContext,
} from "@/modules/memory/global-context-sync";
import {
  buildTeamOrchestrationPrompt,
  createTeam,
  deleteTeam,
  listTeams,
  postTeamMessage,
  subscribeTeams,
  type AgentTeam,
} from "@/modules/teams/team-store";

type BrainHubModalProps = {
  visible: boolean;
  conversationId: string | null;
  memoryMarkdown: string | null;
  onClose: () => void;
  onDispatchPrompt: (prompt: string) => Promise<void>;
  onRefreshWorkspace?: () => Promise<void>;
};

export function BrainHubModal({
  visible,
  conversationId,
  memoryMarkdown,
  onClose,
  onDispatchPrompt,
  onRefreshWorkspace,
}: BrainHubModalProps) {
  const theme = useTheme();
  const [tab, setTab] = useState<"checkpoints" | "teams" | "context">(
    "checkpoints",
  );
  const [checkpoints, setCheckpoints] = useState<CheckpointSummary[]>([]);
  const [diffResult, setDiffResult] = useState<{
    id: string;
    changes: CheckpointFileChange[];
  } | null>(null);
  const [teams, setTeams] = useState<AgentTeam[]>([]);
  const [newTeamName, setNewTeamName] = useState("");
  const [teamGoal, setTeamGoal] = useState("");
  const [globalContext, setGlobalContext] = useState("");
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    const [cpList, teamList, ctxText] = await Promise.all([
      listCheckpoints().catch(() => []),
      listTeams().catch(() => []),
      readGlobalContext(),
    ]);
    setCheckpoints(cpList);
    setTeams(teamList);
    setGlobalContext(ctxText);
  }, []);

  useEffect(() => {
    if (!visible) return;
    setStatusMessage(null);
    setDiffResult(null);
    void loadAll();
    return subscribeTeams(setTeams);
  }, [loadAll, visible]);

  const handleCaptureCheckpoint = async () => {
    setBusy(true);
    try {
      const created = await captureWorkspaceCheckpoint({
        label: "Manual snapshot",
        conversationId,
      });
      setCheckpoints(await listCheckpoints());
      setStatusMessage(
        `Saved checkpoint ${created.id} (${created.fileCount} files).`,
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDiff = async (checkpointId: string) => {
    setBusy(true);
    try {
      const changes = await diffWorkspaceAgainstCheckpoint(checkpointId);
      setDiffResult({ id: checkpointId, changes });
    } catch (error) {
      setStatusMessage(
        error instanceof Error ? error.message : "Could not diff checkpoint.",
      );
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = (checkpoint: CheckpointSummary) => {
    Alert.alert(
      "Restore checkpoint?",
      `Revert workspace files back to "${checkpoint.label}" (${checkpoint.id})?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Restore",
          style: "destructive",
          onPress: () => {
            void (async () => {
              setBusy(true);
              try {
                const res = await restoreWorkspaceCheckpoint(checkpoint.id);
                await onRefreshWorkspace?.();
                setStatusMessage(
                  `Restored ${res.restoredFiles.length} file(s), removed ${res.removedFiles.length} file(s).`,
                );
                setDiffResult(null);
              } finally {
                setBusy(false);
              }
            })();
          },
        },
      ],
    );
  };

  const handleCreateTeam = async (presetName?: string) => {
    const name = (presetName ?? newTeamName).trim() || "Engineering Team";
    setBusy(true);
    try {
      const created = await createTeam({ name });
      setNewTeamName("");
      setStatusMessage(`Created team "${created.name}".`);
    } finally {
      setBusy(false);
    }
  };

  const handleDispatchTeam = async (team: AgentTeam) => {
    const goal = teamGoal.trim();
    if (!goal) {
      setStatusMessage("Enter a team goal first.");
      return;
    }
    setBusy(true);
    try {
      await postTeamMessage({
        teamId: team.id,
        fromMember: "User",
        toMember: "All",
        content: goal,
        status: "dispatched",
      });
      const brief = buildTeamOrchestrationPrompt(team, goal);
      setTeamGoal("");
      onClose();
      await onDispatchPrompt(brief);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveGlobalContext = async () => {
    setBusy(true);
    try {
      const saved = await writeGlobalContext(globalContext);
      setGlobalContext(saved);
      setStatusMessage("Saved GLOBAL_CONTEXT.md.");
    } finally {
      setBusy(false);
    }
  };

  const handleCopySyncedHarnessContext = async () => {
    const bundled = buildSyncedHarnessContext({
      globalContext,
      memoryMarkdown,
      projectTitle: "NEXORA AI Workspace",
    });
    await Clipboard.setStringAsync(bundled);
    setStatusMessage("Copied synced AGENTS.md / CLAUDE.md instructions.");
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
          <Text className="font-sans text-xl font-semibold text-foreground dark:text-foreground-dark">
            NEXORA Brain
          </Text>
          <Button onPress={onClose} size="sm" variant="outline">
            Done
          </Button>
        </View>

        <View className="flex-row gap-sp-2">
          <Button
            leftIcon={
              <History
                color={tab === "checkpoints" ? theme.background : theme.text}
                size={14}
              />
            }
            onPress={() => setTab("checkpoints")}
            size="sm"
            variant={tab === "checkpoints" ? "default" : "outline"}
          >
            Checkpoints
          </Button>
          <Button
            leftIcon={
              <Users
                color={tab === "teams" ? theme.background : theme.text}
                size={14}
              />
            }
            onPress={() => setTab("teams")}
            size="sm"
            variant={tab === "teams" ? "default" : "outline"}
          >
            Teams ({teams.length})
          </Button>
          <Button
            onPress={() => setTab("context")}
            size="sm"
            variant={tab === "context" ? "default" : "outline"}
          >
            Global Context
          </Button>
        </View>

        {statusMessage ? (
          <Text className="font-sans text-xs font-medium text-primary dark:text-primary-dark">
            {statusMessage}
          </Text>
        ) : null}

        <ScrollView contentContainerClassName="gap-sp-3 pb-sp-6">
          {tab === "checkpoints" ? (
            <View className="gap-sp-3">
              <View className="flex-row items-center justify-between">
                <Text className="flex-1 font-sans text-xs text-muted-foreground dark:text-muted-foreground-dark">
                  Auto-captured before turns so you can undo workspace changes in one tap.
                </Text>
                <Button
                  disabled={busy}
                  leftIcon={<Camera color={theme.background} size={14} />}
                  onPress={() => void handleCaptureCheckpoint()}
                  size="sm"
                >
                  Snapshot
                </Button>
              </View>

              {diffResult ? (
                <View className="gap-1 rounded-2xl border border-border bg-card p-sp-3 dark:border-border-dark dark:bg-card-dark">
                  <Text className="font-sans text-xs font-semibold text-foreground dark:text-foreground-dark">
                    Diff vs {diffResult.id}
                  </Text>
                  {diffResult.changes.length === 0 ? (
                    <Text className="font-sans text-xs text-muted-foreground dark:text-muted-foreground-dark">
                      No workspace changes since this checkpoint.
                    </Text>
                  ) : (
                    diffResult.changes.map((c) => (
                      <Text
                        key={c.path}
                        className="font-mono text-xs text-foreground dark:text-foreground-dark"
                      >
                        [{c.status}] {c.path} (+{c.addedLines}/-{c.removedLines})
                      </Text>
                    ))
                  )}
                </View>
              ) : null}

              {checkpoints.length === 0 ? (
                <Text className="font-sans text-sm text-muted-foreground dark:text-muted-foreground-dark">
                  No checkpoints recorded yet. Tap Snapshot or send a prompt.
                </Text>
              ) : (
                checkpoints.map((cp) => (
                  <View
                    key={cp.id}
                    className="gap-sp-2 rounded-2xl border border-border bg-card p-sp-3 dark:border-border-dark dark:bg-card-dark"
                  >
                    <Text
                      className="font-sans text-sm font-semibold text-foreground dark:text-foreground-dark"
                      numberOfLines={1}
                    >
                      {cp.label}
                    </Text>
                    <Text className="font-mono text-[11px] text-muted-foreground dark:text-muted-foreground-dark">
                      {cp.id} · {cp.fileCount} files · {cp.createdAt}
                    </Text>
                    <View className="flex-row gap-sp-2">
                      <Button
                        disabled={busy}
                        leftIcon={<GitCompare color={theme.text} size={13} />}
                        onPress={() => void handleDiff(cp.id)}
                        size="sm"
                        variant="outline"
                      >
                        Diff
                      </Button>
                      <Button
                        disabled={busy}
                        leftIcon={<RotateCcw color={theme.text} size={13} />}
                        onPress={() => handleRestore(cp)}
                        size="sm"
                        variant="outline"
                      >
                        Undo to here
                      </Button>
                    </View>
                  </View>
                ))
              )}
            </View>
          ) : null}

          {tab === "teams" ? (
            <View className="gap-sp-3">
              <View className="gap-sp-2 rounded-2xl border border-border bg-card p-sp-3 dark:border-border-dark dark:bg-card-dark">
                <Text className="font-sans text-sm font-semibold text-foreground dark:text-foreground-dark">
                  Create Multi-Role Team
                </Text>
                <View className="flex-row items-center gap-sp-2">
                  <Input
                    className="h-10 flex-1"
                    onChangeText={setNewTeamName}
                    placeholder="Team name (e.g. App Builders)"
                    value={newTeamName}
                  />
                  <Button
                    disabled={busy}
                    leftIcon={<Plus color={theme.background} size={14} />}
                    onPress={() => void handleCreateTeam()}
                    size="sm"
                  >
                    Create
                  </Button>
                </View>
              </View>

              <Input
                className="h-10"
                onChangeText={setTeamGoal}
                placeholder="Goal to dispatch to a team..."
                value={teamGoal}
              />

              {teams.map((team) => (
                <View
                  key={team.id}
                  className="gap-sp-2 rounded-2xl border border-border bg-card p-sp-3 dark:border-border-dark dark:bg-card-dark"
                >
                  <View className="flex-row items-center justify-between">
                    <Text className="font-sans text-base font-semibold text-foreground dark:text-foreground-dark">
                      {team.name}
                    </Text>
                    <Button
                      leftIcon={<Trash2 color={theme.textSecondary} size={14} />}
                      onPress={() => void deleteTeam(team.id)}
                      size="icon-xs"
                      variant="ghost"
                    />
                  </View>
                  <Text className="font-sans text-xs text-muted-foreground dark:text-muted-foreground-dark">
                    Roles: {team.members.map((m) => m.role).join(" → ")}
                  </Text>
                  <Button
                    disabled={busy}
                    leftIcon={<Play color={theme.background} size={13} />}
                    onPress={() => void handleDispatchTeam(team)}
                    size="sm"
                  >
                    Dispatch Goal to Chat
                  </Button>
                </View>
              ))}
            </View>
          ) : null}

          {tab === "context" ? (
            <View className="gap-sp-3">
              <Text className="font-sans text-xs text-muted-foreground dark:text-muted-foreground-dark">
                Shared standing rules (`GLOBAL_CONTEXT.md`) synced cleanly alongside Memory for Codex, OpenCode, Claude, and Antigravity.
              </Text>
              <Textarea
                className="min-h-48 font-mono text-xs"
                onChangeText={setGlobalContext}
                value={globalContext}
              />
              <View className="flex-row gap-sp-2">
                <Button
                  disabled={busy}
                  leftIcon={<Save color={theme.background} size={14} />}
                  onPress={() => void handleSaveGlobalContext()}
                  size="sm"
                >
                  Save Context
                </Button>
                <Button
                  disabled={busy}
                  leftIcon={<Copy color={theme.text} size={14} />}
                  onPress={() => void handleCopySyncedHarnessContext()}
                  size="sm"
                  variant="outline"
                >
                  Copy AGENTS.md
                </Button>
              </View>
            </View>
          ) : null}
        </ScrollView>
      </Container>
    </Modal>
  );
}
