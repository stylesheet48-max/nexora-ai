import { tool } from "ai";
import { z } from "zod";

import {
  addNoteTodoItem,
  createNote,
  deleteNote,
  listNotes,
  toggleNoteTodoItem,
  updateNote,
} from "@/modules/notes/notes-store";
import { createRecord, summarizeValue } from "@/modules/tools/built-in/shared";
import type { ToolExecutionRecord } from "@/core/types/app-state";

export function createNotesMcpTools(options: {
  onRecord?: (record: ToolExecutionRecord) => void;
} = {}) {
  const { onRecord } = options;

  const wrap = async <T>(name: string, input: unknown, fn: () => Promise<T>) => {
    try {
      const out = await fn();
      onRecord?.(
        createRecord({
          toolName: name,
          status: "completed",
          inputSummary: summarizeValue(input),
          outputSummary: summarizeValue(out),
          outputData: out,
        }),
      );
      return out;
    } catch (error) {
      onRecord?.(
        createRecord({
          toolName: name,
          status: "failed",
          inputSummary: summarizeValue(input),
          error: error instanceof Error ? error.message : String(error),
        }),
      );
      throw error;
    }
  };

  const notes_list = tool({
    description: "List persistent user & agent notes and to-do checklists.",
    inputSchema: z.object({}),
    execute: async () => wrap("notes_list", {}, async () => ({ notes: await listNotes() })),
  });

  const notes_create = tool({
    description: "Create a persistent note with optional body text and checklist items.",
    inputSchema: z.object({
      title: z.string().min(1),
      body: z.string().optional(),
      todos: z.array(z.string()).optional(),
    }),
    execute: async (input: { title: string; body?: string; todos?: string[] }) =>
      wrap("notes_create", input, () => createNote(input)),
  });

  const notes_update = tool({
    description: "Update a note's title, body, or add a checklist item.",
    inputSchema: z.object({
      id: z.string().min(1),
      title: z.string().optional(),
      body: z.string().optional(),
      add_todo: z.string().optional(),
    }),
    execute: async (input: {
      id: string;
      title?: string;
      body?: string;
      add_todo?: string;
    }) =>
      wrap("notes_update", input, async () => {
        if (input.add_todo?.trim()) {
          await addNoteTodoItem(input.id, input.add_todo);
        }
        return updateNote(input.id, {
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.body !== undefined ? { body: input.body } : {}),
        });
      }),
  });

  const notes_todo_set_item = tool({
    description: "Mark a checklist item inside a note as done or not done.",
    inputSchema: z.object({
      note_id: z.string().min(1),
      todo_id: z.string().min(1),
      done: z.boolean(),
    }),
    execute: async (input: { note_id: string; todo_id: string; done: boolean }) =>
      wrap("notes_todo_set_item", input, () =>
        toggleNoteTodoItem(input.note_id, input.todo_id, input.done),
      ),
  });

  const notes_delete = tool({
    description: "Delete a note by id.",
    inputSchema: z.object({ id: z.string().min(1) }),
    execute: async (input: { id: string }) =>
      wrap("notes_delete", input, async () => ({
        id: input.id,
        deleted: await deleteNote(input.id),
      })),
  });

  return {
    notes_list,
    notes_create,
    notes_update,
    notes_todo_set_item,
    notes_delete,
  };
}
