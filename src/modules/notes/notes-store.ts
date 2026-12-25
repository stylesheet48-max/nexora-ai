import * as Crypto from "expo-crypto";
import { Directory, File, Paths } from "expo-file-system";

export type NoteTodoItem = {
  id: string;
  text: string;
  done: boolean;
};

export type NoteRecord = {
  id: string;
  title: string;
  body: string;
  pinned: boolean;
  todos: NoteTodoItem[];
  updatedAt: string;
};

const listeners = new Set<(notes: NoteRecord[]) => void>();
let cache: NoteRecord[] | null = null;

function getNotesFile() {
  return new File(new Directory(Paths.document, "nexora-ai"), "notes.json");
}

function notify(notes: NoteRecord[]) {
  const copy = notes.map((n) => ({ ...n, todos: [...n.todos] }));
  for (const l of [...listeners]) l(copy);
}

export function subscribeNotes(listener: (notes: NoteRecord[]) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export async function listNotes(): Promise<NoteRecord[]> {
  if (cache) return cache;
  try {
    const file = getNotesFile();
    if (!file.exists) {
      cache = [];
      return [];
    }
    const parsed = JSON.parse(await file.text()) as NoteRecord[];
    cache = Array.isArray(parsed) ? parsed : [];
    return cache;
  } catch {
    cache = [];
    return [];
  }
}

async function persistNotes(notes: NoteRecord[]) {
  cache = notes;
  try {
    const dir = new Directory(Paths.document, "nexora-ai");
    if (!dir.exists) dir.create({ idempotent: true, intermediates: true });
    const file = getNotesFile();
    if (!file.exists) file.create({ idempotent: true, intermediates: true });
    file.write(JSON.stringify(notes, null, 2));
  } catch {
    // Allow unit tests without Expo native filesystem paths.
  }
  notify(notes);
}

export async function createNote(input: {
  title: string;
  body?: string;
  todos?: string[];
  pinned?: boolean;
}): Promise<NoteRecord> {
  const notes = await listNotes();
  const note: NoteRecord = {
    id: `note-${Crypto.randomUUID().slice(0, 8)}`,
    title: input.title.trim() || "Untitled Note",
    body: input.body ?? "",
    pinned: input.pinned === true,
    todos: (input.todos ?? [])
      .map((text) => text.trim())
      .filter(Boolean)
      .map((text) => ({
        id: `todo-${Crypto.randomUUID().slice(0, 6)}`,
        text,
        done: false,
      })),
    updatedAt: new Date().toISOString(),
  };
  await persistNotes([note, ...notes]);
  return note;
}

export async function updateNote(
  id: string,
  patch: Partial<Pick<NoteRecord, "title" | "body" | "pinned" | "todos">>,
): Promise<NoteRecord> {
  const notes = await listNotes();
  let updated: NoteRecord | null = null;
  const next = notes.map((note) => {
    if (note.id !== id) return note;
    updated = {
      ...note,
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    return updated;
  });
  if (!updated) throw new Error(`Note "${id}" not found.`);
  await persistNotes(next);
  return updated;
}

export async function toggleNoteTodoItem(
  noteId: string,
  todoId: string,
  done?: boolean,
): Promise<NoteRecord> {
  const notes = await listNotes();
  const target = notes.find((n) => n.id === noteId);
  if (!target) throw new Error(`Note "${noteId}" not found.`);
  const nextTodos = target.todos.map((item) =>
    item.id === todoId ? { ...item, done: done ?? !item.done } : item,
  );
  return updateNote(noteId, { todos: nextTodos });
}

export async function addNoteTodoItem(
  noteId: string,
  text: string,
): Promise<NoteRecord> {
  const notes = await listNotes();
  const target = notes.find((n) => n.id === noteId);
  if (!target) throw new Error(`Note "${noteId}" not found.`);
  const clean = text.trim();
  if (!clean) return target;
  return updateNote(noteId, {
    todos: [
      ...target.todos,
      { id: `todo-${Crypto.randomUUID().slice(0, 6)}`, text: clean, done: false },
    ],
  });
}

export async function deleteNote(id: string): Promise<boolean> {
  const notes = await listNotes();
  const next = notes.filter((n) => n.id !== id);
  if (next.length === notes.length) return false;
  await persistNotes(next);
  return true;
}

export function resetNotesCacheForTests() {
  cache = null;
}
