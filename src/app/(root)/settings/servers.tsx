import * as Clipboard from "expo-clipboard";
import { useRouter } from "expo-router";
import { ChevronLeft, Copy, Plus, Server, Trash2 } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Text, View } from "react-native";

import { Container } from "@/components/shared/container";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useTheme } from "@/hooks/use-theme";
import {
  buildSshTunnelCommand,
  deleteServerProfile,
  listServerProfiles,
  saveServerProfile,
  type ServerConnectionMode,
  type ServerProfile,
} from "@/modules/runtime/server-profiles";

export default function ServersSettingsScreen() {
  const router = useRouter();
  const theme = useTheme();
  const [profiles, setProfiles] = useState<ServerProfile[]>([]);
  const [name, setName] = useState("");
  const [mode, setMode] = useState<ServerConnectionMode>("remote");
  const [host, setHost] = useState("");
  const [port, setPort] = useState("4096");
  const [sshUser, setSshUser] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    void listServerProfiles().then(setProfiles);
  }, []);

  const handleSave = async () => {
    if (!name.trim() || !host.trim()) return;
    await saveServerProfile({
      name,
      mode,
      host,
      port: Number(port) || 4096,
      sshUser,
    });
    setName("");
    setHost("");
    setProfiles(await listServerProfiles());
  };

  return (
    <Container
      scroll
      contentClassName="gap-sp-4 py-sp-4"
      includeBottomTabInset={false}
    >
      <View className="flex-row items-center gap-2">
        <Button
          leftIcon={<ChevronLeft color={theme.text} size={16} />}
          onPress={() => router.back()}
          size="icon-xs"
          variant="ghost"
        />
        <Server color={theme.accent} size={18} />
        <Text className="font-sans text-xl font-semibold text-foreground dark:text-foreground-dark">
          Remote Servers &amp; PC Bridge
        </Text>
      </View>

      <Card className="gap-sp-2 p-sp-3">
        <Text className="font-sans text-sm font-semibold text-foreground dark:text-foreground-dark">
          Add Server / SSH Tunnel Profile
        </Text>
        <View className="flex-row gap-2">
          {(["local", "remote", "ssh-tunnel"] as const).map((m) => (
            <Button
              key={m}
              onPress={() => setMode(m)}
              size="sm"
              variant={mode === m ? "default" : "outline"}
            >
              {m}
            </Button>
          ))}
        </View>
        <Input onChangeText={setName} placeholder="Profile name (e.g. Home PC)" value={name} />
        <View className="flex-row gap-2">
          <Input
            autoCapitalize="none"
            className="flex-1"
            onChangeText={setHost}
            placeholder="Host / IP"
            value={host}
          />
          <Input
            className="w-24"
            keyboardType="number-pad"
            onChangeText={setPort}
            placeholder="Port"
            value={port}
          />
        </View>
        {mode === "ssh-tunnel" ? (
          <Input
            autoCapitalize="none"
            onChangeText={setSshUser}
            placeholder="SSH username"
            value={sshUser}
          />
        ) : null}
        <Button
          leftIcon={<Plus color={theme.background} size={14} />}
          onPress={() => void handleSave()}
          size="sm"
        >
          Save Profile
        </Button>
      </Card>

      {profiles.map((p) => (
        <Card key={p.id} className="gap-1.5 p-sp-3">
          <View className="flex-row items-center justify-between">
            <Text className="font-sans text-sm font-semibold text-foreground dark:text-foreground-dark">
              {p.name} ({p.mode.toUpperCase()})
            </Text>
            {p.id !== "srv-local" ? (
              <Button
                leftIcon={<Trash2 color={theme.destructive} size={14} />}
                onPress={() =>
                  void deleteServerProfile(p.id).then(() =>
                    listServerProfiles().then(setProfiles),
                  )
                }
                size="icon-xs"
                variant="ghost"
              />
            ) : null}
          </View>
          <Text className="font-mono text-xs text-muted-foreground dark:text-muted-foreground-dark">
            http://{p.host}:{p.port}
          </Text>
          {p.mode === "ssh-tunnel" ? (
            <View className="flex-row items-center gap-2 pt-1">
              <Button
                leftIcon={<Copy color={theme.text} size={12} />}
                onPress={() => {
                  void Clipboard.setStringAsync(buildSshTunnelCommand(p));
                  setCopiedId(p.id);
                }}
                size="sm"
                variant="outline"
              >
                {copiedId === p.id ? "Copied SSH Tunnel" : "Copy SSH Command"}
              </Button>
            </View>
          ) : null}
        </Card>
      ))}
    </Container>
  );
}
