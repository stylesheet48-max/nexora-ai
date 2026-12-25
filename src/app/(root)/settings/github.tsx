import { useRouter } from "expo-router";
import * as SecureStore from "expo-secure-store";
import { ChevronLeft, FolderGit2, RefreshCw, Save, Trash2 } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Alert, ScrollView, Text, View } from "react-native";
import { getLocalLinuxRuntimeModule } from "local-linux-runtime";

import { Container } from "@/components/shared/container";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useTheme } from "@/hooks/use-theme";
import {
  buildGitShellCommand,
  fetchGitHubRepositories,
  type GitHubRepoSummary,
} from "@/modules/git/workspace-git-service";

const GITHUB_PAT_KEY = "nexora_github_pat_v1";

export default function GitHubSettingsScreen() {
  const router = useRouter();
  const theme = useTheme();
  const [token, setToken] = useState("");
  const [hasSavedToken, setHasSavedToken] = useState(false);
  const [repos, setRepos] = useState<GitHubRepoSummary[]>([]);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void SecureStore.getItemAsync(GITHUB_PAT_KEY).then((val) => {
      if (val) {
        setHasSavedToken(true);
        setToken(val);
      }
    });
  }, []);

  const handleSaveAndLoad = async () => {
    const clean = token.trim();
    if (!clean) return;
    setBusy(true);
    try {
      await SecureStore.setItemAsync(GITHUB_PAT_KEY, clean);
      setHasSavedToken(true);
      const list = await fetchGitHubRepositories(clean);
      setRepos(list);
    } catch (error) {
      Alert.alert(
        "GitHub Connection",
        error instanceof Error ? error.message : String(error),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleClearToken = async () => {
    await SecureStore.deleteItemAsync(GITHUB_PAT_KEY);
    setToken("");
    setHasSavedToken(false);
    setRepos([]);
  };

  const handleCloneRepo = async (repo: GitHubRepoSummary) => {
    const runtime = getLocalLinuxRuntimeModule();
    if (!runtime) {
      Alert.alert("Android PRoot Required", "Git clone inside workspace requires Android build.");
      return;
    }
    setBusy(true);
    try {
      const folder = repo.fullName.split("/").pop() ?? "repo";
      const res = await runtime.execCommand(
        "arch-arm64",
        buildGitShellCommand({ kind: "clone", url: repo.cloneUrl, folder }),
      );
      Alert.alert("Clone Finished", res.output || `Cloned to /workspace/${folder}`);
    } catch (error) {
      Alert.alert("Clone failed", error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  const filtered = repos.filter((r) =>
    r.fullName.toLowerCase().includes(search.trim().toLowerCase()),
  );

  return (
    <Container
      scroll
      contentClassName="gap-sp-4 py-sp-4"
      includeBottomTabInset={false}
    >
      <View className="flex-row items-center gap-sp-2">
        <Button
          leftIcon={<ChevronLeft color={theme.text} size={16} />}
          onPress={() => router.back()}
          size="icon-xs"
          variant="ghost"
        />
        <Text className="font-sans text-xl font-semibold text-foreground dark:text-foreground-dark">
          GitHub Integration
        </Text>
      </View>

      <Card className="gap-sp-3 p-sp-4">
        <Text className="font-sans text-sm text-muted-foreground dark:text-muted-foreground-dark">
          Personal Access Token (stored encrypted in Android Keystore via SecureStore).
        </Text>
        <Input
          autoCapitalize="none"
          autoCorrect={false}
          onChangeText={setToken}
          placeholder="github_pat_..."
          secureTextEntry
          value={token}
        />
        <View className="flex-row gap-sp-2">
          <Button
            disabled={busy || !token.trim()}
            leftIcon={
              hasSavedToken ? (
                <RefreshCw color={theme.background} size={14} />
              ) : (
                <Save color={theme.background} size={14} />
              )
            }
            onPress={() => void handleSaveAndLoad()}
            size="sm"
          >
            {hasSavedToken ? "Refresh Repos" : "Connect GitHub"}
          </Button>
          {hasSavedToken ? (
            <Button
              leftIcon={<Trash2 color={theme.destructive} size={14} />}
              onPress={() => void handleClearToken()}
              size="sm"
              variant="outline"
            >
              Sign out
            </Button>
          ) : null}
        </View>
      </Card>

      {repos.length > 0 ? (
        <View className="gap-sp-2">
          <Input
            onChangeText={setSearch}
            placeholder="Filter repositories..."
            value={search}
          />
          <ScrollView className="gap-sp-2">
            {filtered.map((repo) => (
              <View
                key={repo.id}
                className="mb-2 flex-row items-center justify-between rounded-xl border border-border bg-card p-3 dark:border-border-dark dark:bg-card-dark"
              >
                <View className="min-w-0 flex-1 pr-2">
                  <Text className="font-mono text-xs font-semibold text-foreground dark:text-foreground-dark">
                    {repo.fullName}
                  </Text>
                  {repo.description ? (
                    <Text
                      className="font-sans text-xs text-muted-foreground dark:text-muted-foreground-dark"
                      numberOfLines={1}
                    >
                      {repo.description}
                    </Text>
                  ) : null}
                </View>
                <Button
                  disabled={busy}
                  leftIcon={<FolderGit2 color={theme.background} size={13} />}
                  onPress={() => void handleCloneRepo(repo)}
                  size="sm"
                >
                  Clone
                </Button>
              </View>
            ))}
          </ScrollView>
        </View>
      ) : null}
    </Container>
  );
}
