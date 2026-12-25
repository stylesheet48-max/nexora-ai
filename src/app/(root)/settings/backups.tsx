import * as DocumentPicker from "expo-document-picker";
import { useRouter } from "expo-router";
import * as Sharing from "expo-sharing";
import {
  ArchiveRestore,
  ChevronLeft,
  Download,
  ShieldCheck,
} from "lucide-react-native";
import { useState } from "react";
import { Alert, Platform, Text, View } from "react-native";
import { getLocalLinuxRuntimeModule } from "local-linux-runtime";

import { Container } from "@/components/shared/container";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useTheme } from "@/hooks/use-theme";
import { useChat } from "@/hooks/use-chat";

export default function BackupsSettingsScreen() {
  const router = useRouter();
  const theme = useTheme();
  const runtime = getLocalLinuxRuntimeModule();
  const { refreshWorkspaceFiles } = useChat();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  const handleExportWorkspace = async () => {
    if (Platform.OS !== "android" || !runtime) {
      Alert.alert(
        "Android Native Required",
        "Workspace `.zip` export runs in the Android APK build.",
      );
      return;
    }
    setBusy(true);
    setStatus(null);
    try {
      const archivePath = await runtime.exportWorkspaceBackup();
      const shareUri = archivePath.startsWith("file://")
        ? archivePath
        : `file://${archivePath}`;
      setStatus(`Exported archive: ${archivePath}`);
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(shareUri, {
          mimeType: "application/zip",
          dialogTitle: "Save NEXORA Workspace Backup",
        });
      }
    } catch (error) {
      Alert.alert(
        "Backup failed",
        error instanceof Error ? error.message : String(error),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleImportWorkspace = async () => {
    if (Platform.OS !== "android" || !runtime) {
      Alert.alert(
        "Android Native Required",
        "Workspace `.zip` restore runs in the Android APK build.",
      );
      return;
    }
    setBusy(true);
    setStatus(null);
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: ["application/zip", "application/x-zip-compressed", "*/*"],
        copyToCacheDirectory: true,
      });
      if (picked.canceled || !picked.assets[0]) return;
      const count = await runtime.importWorkspaceBackup(picked.assets[0].uri);
      await refreshWorkspaceFiles();
      setStatus(`Restored ${count} file(s) safely into workspace.`);
    } catch (error) {
      Alert.alert(
        "Restore failed",
        error instanceof Error ? error.message : String(error),
      );
    } finally {
      setBusy(false);
    }
  };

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
          Backups & Restore
        </Text>
      </View>

      <Card className="gap-sp-3 p-sp-4">
        <View className="flex-row items-center gap-2">
          <ShieldCheck color={theme.accent} size={18} />
          <Text className="font-sans text-base font-semibold text-foreground dark:text-foreground-dark">
            Safe Workspace Archive (.zip)
          </Text>
        </View>
        <Text className="font-sans text-sm text-muted-foreground dark:text-muted-foreground-dark">
          Exports workspace projects and generated files while automatically skipping API keys, `.env*` secrets, `.git`, `node_modules`, and reference folders.
        </Text>

        <View className="flex-row gap-sp-2">
          <Button
            disabled={busy}
            leftIcon={<Download color={theme.background} size={15} />}
            onPress={() => void handleExportWorkspace()}
            size="sm"
          >
            Export Backup
          </Button>
          <Button
            disabled={busy}
            leftIcon={<ArchiveRestore color={theme.text} size={15} />}
            onPress={() => void handleImportWorkspace()}
            size="sm"
            variant="outline"
          >
            Restore Backup
          </Button>
        </View>

        {status ? (
          <Text className="font-mono text-xs text-primary dark:text-primary-dark">
            {status}
          </Text>
        ) : null}
      </Card>
    </Container>
  );
}
