import { Directory, File } from "expo-file-system";
import {
  ClipboardPaste,
  Copy,
  FilePlus,
  Folder,
  FolderPlus,
  HardDrive,
  Pencil,
  Scissors,
  Search,
  Trash2,
} from "lucide-react-native";
import { useMemo, useState } from "react";
import { Alert, Pressable, ScrollView, Text, View } from "react-native";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useTheme } from "@/hooks/use-theme";
import {
  clearExplorerClipboard,
  formatBytes,
  getExplorerClipboard,
  setExplorerClipboard,
} from "@/modules/ide/project-store";

export type ExplorerEntry = {
  path: string;
  name: string;
  kind: "file" | "dir";
  size: number;
};

export function scanProjectEntries(
  rootDir: Directory,
  prefix = "",
  out: ExplorerEntry[] = [],
): ExplorerEntry[] {
  if (!rootDir.exists) return out;
  for (const item of rootDir.list()) {
    const name = item.name;
    if (!name || name === ".git" || name === "node_modules" || name === ".expo") {
      continue;
    }
    const rel = prefix ? `${prefix}/${name}` : name;
    if (item instanceof Directory) {
      out.push({ path: rel, name, kind: "dir", size: 0 });
      scanProjectEntries(item, rel, out);
    } else if (item instanceof File) {
      out.push({ path: rel, name, kind: "file", size: item.size ?? 0 });
    }
  }
  return out.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === "dir" ? -1 : 1;
    return a.path.localeCompare(b.path);
  });
}

export function FileExplorerPanel({
  projectDir,
  entries,
  onRefresh,
  onOpenFile,
}: {
  projectDir: Directory;
  entries: ExplorerEntry[];
  onRefresh: () => void;
  onOpenFile: (relPath: string) => void;
}) {
  const theme = useTheme();
  const [searchQuery, setSearchQuery] = useState("");
  const [showStorage, setShowStorage] = useState(false);
  const [newItemName, setNewItemName] = useState("");
  const [renameTarget, setRenameTarget] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [, setClipboardTick] = useState(0);

  const clipboard = getExplorerClipboard();
  const totalBytes = useMemo(
    () => entries.reduce((sum, item) => sum + item.size, 0),
    [entries],
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((e) => e.path.toLowerCase().includes(q));
  }, [entries, searchQuery]);

  const storageSorted = useMemo(
    () =>
      entries
        .filter((e) => e.kind === "file")
        .slice()
        .sort((a, b) => b.size - a.size)
        .slice(0, 12),
    [entries],
  );

  const createFile = () => {
    const clean = newItemName.trim().replace(/^\/+/, "");
    if (!clean) return;
    const f = new File(projectDir, ...clean.split("/"));
    f.create({ idempotent: true, intermediates: true });
    if ((f.size ?? 0) === 0) f.write("");
    setNewItemName("");
    onRefresh();
    onOpenFile(clean);
  };

  const createFolder = () => {
    const clean = newItemName.trim().replace(/^\/+/, "");
    if (!clean) return;
    const d = new Directory(projectDir, ...clean.split("/"));
    d.create({ idempotent: true, intermediates: true });
    setNewItemName("");
    onRefresh();
  };

  const deleteEntry = (entry: ExplorerEntry) => {
    Alert.alert("Delete item?", `Remove ${entry.path}?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          const parts = entry.path.split("/");
          if (entry.kind === "dir") {
            new Directory(projectDir, ...parts).delete();
          } else {
            new File(projectDir, ...parts).delete();
          }
          onRefresh();
        },
      },
    ]);
  };

  const commitRename = () => {
    const nextName = renameValue.trim().replace(/^\/+/, "");
    if (!renameTarget || !nextName || renameTarget === nextName) {
      setRenameTarget(null);
      return;
    }
    try {
      const oldParts = renameTarget.split("/");
      const newParts = nextName.split("/");
      const src = new File(projectDir, ...oldParts);
      if (src.exists) {
        const dst = new File(projectDir, ...newParts);
        dst.create({ idempotent: true, intermediates: true });
        src.text().then((content) => {
          dst.write(content);
          src.delete();
          onRefresh();
        });
      }
    } finally {
      setRenameTarget(null);
    }
  };

  const pasteClipboard = async () => {
    if (!clipboard) return;
    for (const rel of clipboard.items) {
      const parts = rel.split("/");
      const src = new File(projectDir, ...parts);
      if (!src.exists) continue;
      const base = parts.at(-1) ?? "copy";
      const copyName = `${base}.copy`;
      const targetRel =
        clipboard.mode === "copy"
          ? [...parts.slice(0, -1), copyName]
          : parts;
      const dst = new File(projectDir, ...targetRel);
      dst.create({ idempotent: true, intermediates: true });
      const content = await src.text();
      dst.write(content);
      if (clipboard.mode === "cut") {
        src.delete();
      }
    }
    clearExplorerClipboard();
    setClipboardTick((t) => t + 1);
    onRefresh();
  };

  return (
    <View className="flex-1 gap-2">
      <Card className="gap-2 p-3">
        <View className="flex-row items-center gap-1.5">
          <Input
            autoCapitalize="none"
            autoCorrect={false}
            className="h-9 flex-1 font-mono text-xs"
            onChangeText={setNewItemName}
            placeholder="path/file.ts or folder name…"
            value={newItemName}
          />
          <Button
            leftIcon={<FilePlus color={theme.background} size={14} />}
            onPress={createFile}
            size="sm"
          >
            File
          </Button>
          <Button
            leftIcon={<FolderPlus color={theme.text} size={14} />}
            onPress={createFolder}
            size="sm"
            variant="outline"
          >
            Dir
          </Button>
        </View>

        <View className="flex-row items-center gap-1.5">
          <Search color={theme.textSecondary} size={14} />
          <Input
            autoCapitalize="none"
            className="h-8 flex-1 text-xs"
            onChangeText={setSearchQuery}
            placeholder="Search project files…"
            value={searchQuery}
          />
          <Button
            leftIcon={<HardDrive color={theme.text} size={13} />}
            onPress={() => setShowStorage((s) => !s)}
            size="sm"
            variant={showStorage ? "default" : "outline"}
          >
            {formatBytes(totalBytes)}
          </Button>
          {clipboard ? (
            <Button
              leftIcon={<ClipboardPaste color={theme.background} size={13} />}
              onPress={() => void pasteClipboard()}
              size="sm"
            >
              Paste ({clipboard.items.length})
            </Button>
          ) : null}
        </View>
      </Card>

      {renameTarget ? (
        <Card className="flex-row items-center gap-1.5 p-2.5">
          <Input
            autoCapitalize="none"
            className="h-8 flex-1 font-mono text-xs"
            onChangeText={setRenameValue}
            value={renameValue}
          />
          <Button onPress={commitRename} size="sm">
            Rename
          </Button>
          <Button
            onPress={() => setRenameTarget(null)}
            size="sm"
            variant="outline"
          >
            Cancel
          </Button>
        </Card>
      ) : null}

      {showStorage ? (
        <Card className="gap-1.5 p-3">
          <Text className="font-sans text-xs font-semibold text-foreground dark:text-foreground-dark">
            Storage Breakdown ({entries.length} items · {formatBytes(totalBytes)})
          </Text>
          {storageSorted.map((item) => (
            <View key={item.path} className="flex-row items-center justify-between">
              <Text
                className="min-w-0 flex-1 font-mono text-[11px] text-muted-foreground dark:text-muted-foreground-dark"
                numberOfLines={1}
              >
                {item.path}
              </Text>
              <Text className="font-mono text-[11px] font-semibold text-foreground dark:text-foreground-dark">
                {formatBytes(item.size)}
              </Text>
            </View>
          ))}
        </Card>
      ) : null}

      <ScrollView contentContainerClassName="gap-1.5 pb-6">
        {filtered.length === 0 ? (
          <Card className="p-6">
            <Text className="text-center font-sans text-sm text-muted-foreground dark:text-muted-foreground-dark">
              Empty project folder. Create a file or pick a template above.
            </Text>
          </Card>
        ) : (
          filtered.map((entry) => (
            <View
              key={entry.path}
              className="flex-row items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 dark:border-border-dark dark:bg-card-dark"
            >
              <Pressable
                className="min-w-0 flex-1 flex-row items-center gap-2"
                onPress={() => {
                  if (entry.kind === "file") onOpenFile(entry.path);
                }}
              >
                {entry.kind === "dir" ? (
                  <Folder color={theme.accent} size={15} />
                ) : null}
                <View className="min-w-0 flex-1">
                  <Text
                    className="font-mono text-xs font-medium text-foreground dark:text-foreground-dark"
                    numberOfLines={1}
                  >
                    {entry.path}
                  </Text>
                  <Text className="font-mono text-[10px] text-muted-foreground dark:text-muted-foreground-dark">
                    {entry.kind === "dir" ? "Folder" : formatBytes(entry.size)}
                  </Text>
                </View>
              </Pressable>

              {entry.kind === "file" ? (
                <>
                  <Button
                    leftIcon={<Copy color={theme.text} size={12} />}
                    onPress={() => {
                      setExplorerClipboard("copy", [entry.path]);
                      setClipboardTick((t) => t + 1);
                    }}
                    size="icon-xs"
                    variant="ghost"
                  />
                  <Button
                    leftIcon={<Scissors color={theme.text} size={12} />}
                    onPress={() => {
                      setExplorerClipboard("cut", [entry.path]);
                      setClipboardTick((t) => t + 1);
                    }}
                    size="icon-xs"
                    variant="ghost"
                  />
                  <Button
                    leftIcon={<Pencil color={theme.text} size={12} />}
                    onPress={() => {
                      setRenameTarget(entry.path);
                      setRenameValue(entry.path);
                    }}
                    size="icon-xs"
                    variant="ghost"
                  />
                </>
              ) : null}
              <Button
                leftIcon={<Trash2 color={theme.destructive} size={12} />}
                onPress={() => deleteEntry(entry)}
                size="icon-xs"
                variant="ghost"
              />
            </View>
          ))
        )}
      </ScrollView>
    </View>
  );
}
