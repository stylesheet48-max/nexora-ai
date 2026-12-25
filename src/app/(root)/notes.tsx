import { useRouter } from "expo-router";
import {
  CheckSquare,
  ChevronLeft,
  Plus,
  Square,
  StickyNote,
  Trash2,
} from "lucide-react-native";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";

import { Container } from "@/components/shared/container";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useTheme } from "@/hooks/use-theme";
import {
  addNoteTodoItem,
  createNote,
  deleteNote,
  listNotes,
  subscribeNotes,
  toggleNoteTodoItem,
  type NoteRecord,
} from "@/modules/notes/notes-store";

export default function NotesHubScreen() {
  const router = useRouter();
  const theme = useTheme();
  const [notes, setNotes] = useState<NoteRecord[]>([]);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [todoDrafts, setTodoDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    void listNotes().then(setNotes);
    return subscribeNotes(setNotes);
  }, []);

  const handleCreate = async () => {
    if (!title.trim() && !body.trim()) return;
    await createNote({
      title: title.trim() || "Quick Note",
      body: body.trim(),
    });
    setTitle("");
    setBody("");
  };

  return (
    <Container
      scroll
      contentClassName="gap-sp-3 py-sp-3"
      includeBottomTabInset={false}
    >
      <View className="flex-row items-center gap-2">
        <Button
          leftIcon={<ChevronLeft color={theme.text} size={17} />}
          onPress={() => router.back()}
          size="icon-xs"
          variant="ghost"
        />
        <StickyNote color={theme.accent} size={18} />
        <Text className="font-sans text-xl font-semibold text-foreground dark:text-foreground-dark">
          Notes &amp; To-Dos
        </Text>
      </View>

      <Card className="gap-sp-2 p-sp-3">
        <Input
          onChangeText={setTitle}
          placeholder="Note title..."
          value={title}
        />
        <Textarea
          className="min-h-20"
          onChangeText={setBody}
          placeholder="Write notes or checklist details..."
          value={body}
        />
        <Button
          leftIcon={<Plus color={theme.background} size={15} />}
          onPress={() => void handleCreate()}
          size="sm"
        >
          Add Note
        </Button>
      </Card>

      <ScrollView contentContainerClassName="gap-sp-3 pb-sp-6">
        {notes.map((note) => (
          <Card key={note.id} className="gap-sp-2 p-sp-3">
            <View className="flex-row items-center justify-between">
              <Text className="font-sans text-base font-semibold text-foreground dark:text-foreground-dark">
                {note.title}
              </Text>
              <Button
                leftIcon={<Trash2 color={theme.destructive} size={14} />}
                onPress={() => void deleteNote(note.id)}
                size="icon-xs"
                variant="ghost"
              />
            </View>
            {note.body ? (
              <Text className="font-sans text-sm text-muted-foreground dark:text-muted-foreground-dark">
                {note.body}
              </Text>
            ) : null}

            {note.todos.map((todo) => (
              <Pressable
                key={todo.id}
                className="flex-row items-center gap-2 py-1"
                onPress={() => void toggleNoteTodoItem(note.id, todo.id)}
              >
                {todo.done ? (
                  <CheckSquare color={theme.accent} size={16} />
                ) : (
                  <Square color={theme.textSecondary} size={16} />
                )}
                <Text
                  className={
                    todo.done
                      ? "font-sans text-sm text-muted-foreground line-through dark:text-muted-foreground-dark"
                      : "font-sans text-sm text-foreground dark:text-foreground-dark"
                  }
                >
                  {todo.text}
                </Text>
              </Pressable>
            ))}

            <View className="flex-row items-center gap-2 pt-1">
              <Input
                className="h-9 flex-1"
                onChangeText={(txt) =>
                  setTodoDrafts((prev) => ({ ...prev, [note.id]: txt }))
                }
                placeholder="Add checklist item..."
                value={todoDrafts[note.id] ?? ""}
              />
              <Button
                onPress={() => {
                  const text = (todoDrafts[note.id] ?? "").trim();
                  if (!text) return;
                  setTodoDrafts((prev) => ({ ...prev, [note.id]: "" }));
                  void addNoteTodoItem(note.id, text);
                }}
                size="sm"
                variant="outline"
              >
                Add
              </Button>
            </View>
          </Card>
        ))}
      </ScrollView>
    </Container>
  );
}
