import { Directory, File, Paths } from "expo-file-system";
import { useFocusEffect, useRouter } from "expo-router";
import {
  ChevronLeft,
  Code2,
  Eye,
  FolderOpen,
  FolderTree,
  GitBranch,
  Play,
  Plus,
  Save,
  Search,
  Terminal,
  X,
} from "lucide-react-native";
import { useCallback, useMemo, useState } from "react";
import {
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import WebView from "react-native-webview";

import {
  FileExplorerPanel,
  scanProjectEntries,
  type ExplorerEntry,
} from "@/components/ide/file-explorer";
import { GitSourceControl } from "@/components/ide/git-source-control";
import { RunPanel } from "@/components/ide/run-panel";
import { Container } from "@/components/shared/container";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useChat } from "@/hooks/use-chat";
import { useTheme } from "@/hooks/use-theme";
import {
  PROJECT_TEMPLATES,
  getActiveIdeProject,
  resolveProotProjectPath,
  sanitizeProjectFolderName,
  setActiveIdeProject,
  type IdeProject,
  type ProjectTemplateId,
} from "@/modules/ide/project-store";

type IdeFileTab = {
  path: string;
  name: string;
  content: string;
  dirty: boolean;
};

type IdeMode = "editor" | "files" | "run" | "git";

const MAX_IDE_READ_BYTES = 256 * 1024;

function getWorkspaceRoot() {
  return new Directory(Paths.document, "nexora-ai", "workspace");
}

function getProjectDir(relativePath: string) {
  const root = getWorkspaceRoot();
  if (!relativePath.trim()) return root;
  return new Directory(root, ...relativePath.split("/").filter(Boolean));
}

function discoverWorkspaceProjects(): IdeProject[] {
  const root = getWorkspaceRoot();
  if (!root.exists) root.create({ idempotent: true, intermediates: true });
  const list: IdeProject[] = [
    { id: "root", name: "Workspace Root", relativePath: "", createdAt: 0 },
  ];
  for (const item of root.list()) {
    if (
      item instanceof Directory &&
      item.name &&
      !item.name.startsWith(".") &&
      item.name !== "node_modules"
    ) {
      list.push({
        id: item.name,
        name: item.name,
        relativePath: item.name,
        createdAt: 0,
      });
    }
  }
  return list;
}

export default function MobileIdeScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { refreshWorkspaceFiles } = useChat();

  const [activeProject, setActiveProjectState] = useState<IdeProject>(() =>
    getActiveIdeProject(),
  );
  const [projects, setProjects] = useState<IdeProject[]>(() =>
    discoverWorkspaceProjects(),
  );
  const [projectPickerOpen, setProjectPickerOpen] = useState(false);
  const [newProjectName, setNewProjectName] = useState("");
  const [newProjectTemplate, setNewProjectTemplate] =
    useState<ProjectTemplateId>("html-web");

  const [mode, setMode] = useState<IdeMode>("editor");
  const [entries, setEntries] = useState<ExplorerEntry[]>([]);
  const [packageJsonText, setPackageJsonText] = useState<string | null>(null);
  const [tabs, setTabs] = useState<IdeFileTab[]>([]);
  const [activePath, setActivePath] = useState<string | null>(null);
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState("");
  const [previewOpen, setPreviewOpen] = useState(false);

  const projectDir = useMemo(
    () => getProjectDir(activeProject.relativePath),
    [activeProject.relativePath],
  );
  const prootCwd = resolveProotProjectPath(activeProject.relativePath);

  const loadProjectTree = useCallback(() => {
    const root = getWorkspaceRoot();
    if (!root.exists) root.create({ idempotent: true, intermediates: true });
    if (!projectDir.exists) {
      projectDir.create({ idempotent: true, intermediates: true });
    }
    setProjects(discoverWorkspaceProjects());
    const scanned = scanProjectEntries(projectDir);
    setEntries(scanned);
    const pkgEntry = scanned.find((e) => e.path === "package.json");
    if (pkgEntry) {
      void new File(projectDir, "package.json")
        .text()
        .then(setPackageJsonText)
        .catch(() => setPackageJsonText(null));
    } else {
      setPackageJsonText(null);
    }
  }, [projectDir]);

  useFocusEffect(
    useCallback(() => {
      loadProjectTree();
    }, [loadProjectTree]),
  );

  const switchProject = (project: IdeProject) => {
    setActiveIdeProject(project);
    setActiveProjectState(project);
    setTabs([]);
    setActivePath(null);
    setProjectPickerOpen(false);
    setTimeout(loadProjectTree, 20);
  };

  const handleCreateProject = () => {
    const slug = sanitizeProjectFolderName(newProjectName);
    if (!slug) {
      Alert.alert("Project Name", "Enter a valid folder name (letters/numbers).");
      return;
    }
    const dir = getProjectDir(slug);
    if (!dir.exists) dir.create({ idempotent: true, intermediates: true });
    const tpl =
      PROJECT_TEMPLATES.find((t) => t.id === newProjectTemplate) ??
      PROJECT_TEMPLATES[0];
    for (const [relPath, content] of Object.entries(tpl.files)) {
      const target = new File(dir, ...relPath.split("/"));
      if (!target.exists) {
        target.create({ idempotent: true, intermediates: true });
        target.write(content);
      }
    }
    const created: IdeProject = {
      id: slug,
      name: slug,
      relativePath: slug,
      createdAt: Date.now(),
    };
    setNewProjectName("");
    switchProject(created);
    const firstFile = Object.keys(tpl.files)[0];
    if (firstFile) {
      setTimeout(() => void openFileTab(firstFile, dir), 60);
    }
  };

  const openFileTab = async (relPath: string, overrideDir?: Directory) => {
    const existing = tabs.find((t) => t.path === relPath);
    if (existing) {
      setActivePath(relPath);
      setMode("editor");
      return;
    }
    try {
      const file = new File(overrideDir ?? projectDir, ...relPath.split("/"));
      if ((file.size ?? 0) > MAX_IDE_READ_BYTES) {
        Alert.alert(
          "File too large",
          "Files over 256 KB open read-only outside IDE.",
        );
        return;
      }
      const content = await file.text();
      const name = relPath.split("/").pop() ?? relPath;
      setTabs((prev) => [...prev, { path: relPath, name, content, dirty: false }]);
      setActivePath(relPath);
      setMode("editor");
    } catch (error) {
      Alert.alert(
        "Open failed",
        error instanceof Error ? error.message : String(error),
      );
    }
  };

  const activeTab = tabs.find((t) => t.path === activePath) ?? null;

  const updateActiveContent = (text: string) => {
    if (!activePath) return;
    setTabs((prev) =>
      prev.map((t) =>
        t.path === activePath ? { ...t, content: text, dirty: true } : t,
      ),
    );
  };

  const saveActiveTab = async () => {
    if (!activeTab) return;
    const file = new File(projectDir, ...activeTab.path.split("/"));
    if (!file.exists) file.create({ idempotent: true, intermediates: true });
    file.write(activeTab.content);
    setTabs((prev) =>
      prev.map((t) => (t.path === activeTab.path ? { ...t, dirty: false } : t)),
    );
    await refreshWorkspaceFiles();
    loadProjectTree();
  };

  const closeTab = (path: string) => {
    const remaining = tabs.filter((t) => t.path !== path);
    setTabs(remaining);
    if (activePath === path) {
      setActivePath(remaining.at(-1)?.path ?? null);
    }
  };

  const findMatchCount = useMemo(() => {
    const q = findQuery.trim().toLowerCase();
    if (!q || !activeTab) return 0;
    return activeTab.content.toLowerCase().split(q).length - 1;
  }, [activeTab, findQuery]);

  const fileNames = useMemo(
    () => entries.filter((e) => e.kind === "file").map((e) => e.path),
    [entries],
  );

  const isHtmlFile =
    activeTab?.name.toLowerCase().endsWith(".html") ||
    activeTab?.name.toLowerCase().endsWith(".htm");

  return (
    <Container
      contentClassName="flex-1 gap-2 !px-3 py-2"
      includeBottomTabInset={false}
    >
      <View className="flex-row items-center justify-between gap-2">
        <View className="min-w-0 flex-1 flex-row items-center gap-1.5">
          <Button
            leftIcon={<ChevronLeft color={theme.text} size={17} />}
            onPress={() => router.back()}
            size="icon-xs"
            variant="ghost"
          />
          <Pressable
            className="min-w-0 flex-1 flex-row items-center gap-1.5 rounded-xl border border-border bg-card px-2.5 py-1.5 dark:border-border-dark dark:bg-card-dark"
            onPress={() => setProjectPickerOpen(true)}
          >
            <FolderOpen color={theme.accent} size={15} />
            <Text
              className="min-w-0 flex-1 font-sans text-sm font-semibold text-foreground dark:text-foreground-dark"
              numberOfLines={1}
            >
              {activeProject.name}
            </Text>
          </Pressable>
        </View>
        <Button
          leftIcon={<Terminal color={theme.text} size={14} />}
          onPress={() =>
            router.push({ pathname: "/terminal", params: { cwd: prootCwd } } as never)
          }
          size="sm"
          variant="outline"
        >
          Term
        </Button>
      </View>

      <View className="flex-row gap-1.5">
        {(
          [
            ["editor", "Code", Code2],
            ["files", `Files (${entries.length})`, FolderTree],
            ["run", "Run", Play],
            ["git", "Git", GitBranch],
          ] as const
        ).map(([key, label, IconComp]) => {
          const active = mode === key;
          return (
            <Button
              key={key}
              className="flex-1"
              leftIcon={
                <IconComp
                  color={active ? theme.background : theme.text}
                  size={13}
                />
              }
              onPress={() => setMode(key)}
              size="sm"
              variant={active ? "default" : "outline"}
            >
              {label}
            </Button>
          );
        })}
      </View>

      {mode === "files" ? (
        <FileExplorerPanel
          entries={entries}
          onOpenFile={(rel) => void openFileTab(rel)}
          onRefresh={loadProjectTree}
          projectDir={projectDir}
        />
      ) : null}

      {mode === "run" ? (
        <RunPanel
          activeRelPath={activePath}
          fileNames={fileNames}
          packageJsonText={packageJsonText}
          projectRelPath={activeProject.relativePath}
        />
      ) : null}

      {mode === "git" ? <GitSourceControl cwd={prootCwd} /> : null}

      {mode === "editor" ? (
        <View className="flex-1 gap-2">
          {activeTab ? (
            <View className="flex-row items-center gap-1.5">
              <Button
                leftIcon={<Save color={theme.background} size={14} />}
                onPress={() => void saveActiveTab()}
                size="sm"
              >
                {activeTab.dirty ? "Save*" : "Saved"}
              </Button>
              <Button
                leftIcon={<Search color={theme.text} size={14} />}
                onPress={() => setFindOpen((f) => !f)}
                size="sm"
                variant={findOpen ? "default" : "outline"}
              >
                Find
              </Button>
              {isHtmlFile ? (
                <Button
                  leftIcon={<Eye color={theme.text} size={14} />}
                  onPress={() => {
                    void saveActiveTab().then(() => setPreviewOpen(true));
                  }}
                  size="sm"
                  variant="outline"
                >
                  Preview
                </Button>
              ) : null}
              <Button
                leftIcon={<Play color={theme.text} size={14} />}
                onPress={() => {
                  void saveActiveTab().then(() => setMode("run"));
                }}
                size="sm"
                variant="outline"
              >
                Run
              </Button>
            </View>
          ) : null}

          {findOpen && activeTab ? (
            <View className="flex-row items-center gap-2 rounded-xl border border-border bg-card px-2.5 py-1.5 dark:border-border-dark dark:bg-card-dark">
              <Input
                autoCapitalize="none"
                className="h-8 flex-1 font-mono text-xs"
                onChangeText={setFindQuery}
                placeholder="Find text in file…"
                value={findQuery}
              />
              <Text className="font-mono text-xs text-muted-foreground dark:text-muted-foreground-dark">
                {findMatchCount} hits
              </Text>
              <Button
                leftIcon={<X color={theme.text} size={13} />}
                onPress={() => setFindOpen(false)}
                size="icon-xs"
                variant="ghost"
              />
            </View>
          ) : null}

          {tabs.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              className="max-h-10"
            >
              <View className="flex-row gap-1.5">
                {tabs.map((tab) => {
                  const selected = tab.path === activePath;
                  return (
                    <Pressable
                      key={tab.path}
                      className={
                        selected
                          ? "flex-row items-center gap-1.5 rounded-xl border border-foreground bg-secondary px-2.5 py-1.5 dark:border-foreground-dark dark:bg-secondary-dark"
                          : "flex-row items-center gap-1.5 rounded-xl border border-border bg-card px-2.5 py-1.5 dark:border-border-dark dark:bg-card-dark"
                      }
                      onPress={() => setActivePath(tab.path)}
                    >
                      <Text className="font-mono text-xs text-foreground dark:text-foreground-dark">
                        {tab.name}
                        {tab.dirty ? " *" : ""}
                      </Text>
                      <Pressable hitSlop={6} onPress={() => closeTab(tab.path)}>
                        <X color={theme.textSecondary} size={12} />
                      </Pressable>
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>
          ) : null}

          {activeTab ? (
            <>
              <Textarea
                autoCapitalize="none"
                autoCorrect={false}
                className="flex-1 font-mono text-xs"
                onChangeText={updateActiveContent}
                value={activeTab.content}
              />
              <View className="flex-row items-center justify-between px-1">
                <Text className="font-mono text-[11px] text-muted-foreground dark:text-muted-foreground-dark">
                  {activeTab.path}
                </Text>
                <Text className="font-mono text-[11px] text-muted-foreground dark:text-muted-foreground-dark">
                  {activeTab.content.split("\n").length} lines ·{" "}
                  {activeTab.content.length} chars
                </Text>
              </View>
            </>
          ) : (
            <Card className="flex-1 items-center justify-center gap-3 p-6">
              <Text className="text-center font-sans text-sm text-muted-foreground dark:text-muted-foreground-dark">
                Project: {prootCwd} ({entries.length} items)
              </Text>
              <View className="flex-row gap-2">
                <Button onPress={() => setMode("files")} size="sm">
                  Open File Explorer
                </Button>
                <Button
                  onPress={() => setProjectPickerOpen(true)}
                  size="sm"
                  variant="outline"
                >
                  New / Switch Project
                </Button>
              </View>
            </Card>
          )}
        </View>
      ) : null}

      <Modal
        animationType="slide"
        onRequestClose={() => setProjectPickerOpen(false)}
        transparent={false}
        visible={projectPickerOpen}
      >
        <Container
          contentClassName="flex-1 gap-sp-3 py-sp-3"
          includeBottomTabInset={false}
        >
          <View className="flex-row items-center justify-between">
            <Text className="font-sans text-xl font-semibold text-foreground dark:text-foreground-dark">
              Project Folders
            </Text>
            <Button
              onPress={() => setProjectPickerOpen(false)}
              size="sm"
              variant="outline"
            >
              Done
            </Button>
          </View>

          <Card className="gap-2.5 p-3">
            <Text className="font-sans text-sm font-semibold text-foreground dark:text-foreground-dark">
              Create New Project Folder
            </Text>
            <Input
              autoCapitalize="none"
              autoCorrect={false}
              className="h-9"
              onChangeText={setNewProjectName}
              placeholder="my-awesome-app"
              value={newProjectName}
            />
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View className="flex-row gap-1.5">
                {PROJECT_TEMPLATES.map((tpl) => (
                  <Button
                    key={tpl.id}
                    onPress={() => setNewProjectTemplate(tpl.id)}
                    size="sm"
                    variant={newProjectTemplate === tpl.id ? "default" : "outline"}
                  >
                    {tpl.label}
                  </Button>
                ))}
              </View>
            </ScrollView>
            <Button
              leftIcon={<Plus color={theme.background} size={14} />}
              onPress={handleCreateProject}
              size="sm"
            >
              Create &amp; Open Project
            </Button>
          </Card>

          <ScrollView contentContainerClassName="gap-2 pb-6">
            {projects.map((proj) => {
              const selected = proj.relativePath === activeProject.relativePath;
              return (
                <Pressable
                  key={proj.id}
                  className={
                    selected
                      ? "rounded-2xl border border-foreground bg-secondary p-3 dark:border-foreground-dark dark:bg-secondary-dark"
                      : "rounded-2xl border border-border bg-card p-3 dark:border-border-dark dark:bg-card-dark"
                  }
                  onPress={() => switchProject(proj)}
                >
                  <Text className="font-sans text-base font-semibold text-foreground dark:text-foreground-dark">
                    {proj.name}
                  </Text>
                  <Text className="font-mono text-xs text-muted-foreground dark:text-muted-foreground-dark">
                    {resolveProotProjectPath(proj.relativePath)}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </Container>
      </Modal>

      <Modal
        animationType="slide"
        onRequestClose={() => setPreviewOpen(false)}
        transparent={false}
        visible={previewOpen}
      >
        <Container
          contentClassName="flex-1 gap-2 py-2"
          includeBottomTabInset={false}
        >
          <View className="flex-row items-center justify-between">
            <Text className="font-sans text-lg font-semibold text-foreground dark:text-foreground-dark">
              HTML Live Preview
            </Text>
            <Button
              onPress={() => setPreviewOpen(false)}
              size="sm"
              variant="outline"
            >
              Done
            </Button>
          </View>
          {Platform.OS === "web" ? (
            <Text className="p-4 text-sm text-muted-foreground">
              HTML preview uses native WebView on Android.
            </Text>
          ) : activeTab ? (
            <WebView
              javaScriptEnabled={true}
              originWhitelist={["*"]}
              source={{
                html: activeTab.content,
                baseUrl: `${projectDir.uri}/`,
              }}
              style={{ flex: 1, borderRadius: 12 }}
            />
          ) : null}
        </Container>
      </Modal>
    </Container>
  );
}
