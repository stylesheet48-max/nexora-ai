import { useRouter } from "expo-router";
import { ChevronLeft, Command, Plus, Trash2 } from "lucide-react-native";
import { useSyncExternalStore, useState } from "react";
import { Alert, ScrollView, Text, View } from "react-native";

import { Container } from "@/components/shared/container";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useTheme } from "@/hooks/use-theme";
import {
  deleteCustomSlashCommand,
  getCustomSlashCommands,
  saveCustomSlashCommand,
  subscribeCustomSlashCommands,
} from "@/modules/chat/custom-slash-commands";

export default function SlashCommandsScreen() {
  const router = useRouter();
  const theme = useTheme();
  const commands = useSyncExternalStore(
    subscribeCustomSlashCommands,
    getCustomSlashCommands,
    getCustomSlashCommands,
  );
  const [trigger, setTrigger] = useState("");
  const [description, setDescription] = useState("");
  const [template, setTemplate] = useState("");

  const handleSave = () => {
    try {
      saveCustomSlashCommand({ trigger, description, template });
      setTrigger("");
      setDescription("");
      setTemplate("");
    } catch (error) {
      Alert.alert(
        "Slash Command",
        error instanceof Error ? error.message : String(error),
      );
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
          leftIcon={<ChevronLeft color={theme.text} size={17} />}
          onPress={() => router.back()}
          size="icon-xs"
          variant="ghost"
        />
        <Command color={theme.accent} size={19} />
        <Text className="font-sans text-xl font-semibold text-foreground dark:text-foreground-dark">
          Custom Slash Commands
        </Text>
      </View>

      <Card className="gap-2.5 p-3.5">
        <Text className="font-sans text-sm font-semibold text-foreground dark:text-foreground-dark">
          New Prompt Macro (`{"{{project}}"}` &amp; `{"{{input}}"}`)
        </Text>
        <Input
          autoCapitalize="none"
          className="h-9 font-mono text-xs"
          onChangeText={setTrigger}
          placeholder="/fixtests"
          value={trigger}
        />
        <Input
          className="h-9 text-xs"
          onChangeText={setDescription}
          placeholder="Short description"
          value={description}
        />
        <Textarea
          className="min-h-20 font-mono text-xs"
          onChangeText={setTemplate}
          placeholder="Inspect {{project}} and fix: {{input}}"
          value={template}
        />
        <Button
          leftIcon={<Plus color={theme.background} size={14} />}
          onPress={handleSave}
          size="sm"
        >
          Save Command
        </Button>
      </Card>

      <ScrollView contentContainerClassName="gap-2 pb-6">
        {commands.map((cmd) => (
          <Card key={cmd.id} className="flex-row items-center gap-2 p-3">
            <View className="min-w-0 flex-1 gap-0.5">
              <Text className="font-mono text-sm font-semibold text-foreground dark:text-foreground-dark">
                {cmd.trigger}
              </Text>
              <Text
                className="font-sans text-xs text-muted-foreground dark:text-muted-foreground-dark"
                numberOfLines={1}
              >
                {cmd.description}
              </Text>
            </View>
            <Button
              leftIcon={<Trash2 color={theme.destructive} size={14} />}
              onPress={() => deleteCustomSlashCommand(cmd.id)}
              size="icon-xs"
              variant="ghost"
            />
          </Card>
        ))}
      </ScrollView>
    </Container>
  );
}
