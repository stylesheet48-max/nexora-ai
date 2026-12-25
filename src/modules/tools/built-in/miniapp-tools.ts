import { tool } from "ai";
import { z } from "zod";

import {
  createMiniApp,
  deleteMiniApp,
  listMiniApps,
} from "@/modules/miniapps/miniapp-store";
import { createRecord, summarizeValue } from "@/modules/tools/built-in/shared";
import type { ToolExecutionRecord } from "@/core/types/app-state";

export function createMiniAppTools(options: {
  onRecord?: (record: ToolExecutionRecord) => void;
} = {}) {
  const { onRecord } = options;

  const miniapp_list = tool({
    description: "List installed interactive HTML/JS Mini-Apps in NEXORA AI.",
    inputSchema: z.object({}),
    execute: async () => {
      const apps = await listMiniApps();
      const out = {
        apps: apps.map(({ id, name, description, updatedAt }) => ({
          id,
          name,
          description,
          updatedAt,
        })),
      };
      onRecord?.(
        createRecord({
          toolName: "miniapp_list",
          status: "completed",
          inputSummary: "{}",
          outputSummary: summarizeValue(out),
          outputData: out,
        }),
      );
      return out;
    },
  });

  const miniapp_create = tool({
    description: "Create and install a standalone HTML/CSS/JS Mini-App inside NEXORA Library.",
    inputSchema: z.object({
      name: z.string().min(1),
      description: z.string().optional(),
      html: z.string().min(1),
    }),
    execute: async (input: { name: string; description?: string; html: string }) => {
      const app = await createMiniApp(input);
      const out = { id: app.id, name: app.name, description: app.description };
      onRecord?.(
        createRecord({
          toolName: "miniapp_create",
          status: "completed",
          inputSummary: summarizeValue({ name: input.name }),
          outputSummary: summarizeValue(out),
          outputData: out,
        }),
      );
      return out;
    },
  });

  const miniapp_delete = tool({
    description: "Delete a Mini-App by id.",
    inputSchema: z.object({ id: z.string().min(1) }),
    execute: async (input: { id: string }) => {
      const deleted = await deleteMiniApp(input.id);
      const out = { id: input.id, deleted };
      onRecord?.(
        createRecord({
          toolName: "miniapp_delete",
          status: "completed",
          inputSummary: summarizeValue(input),
          outputSummary: summarizeValue(out),
          outputData: out,
        }),
      );
      return out;
    },
  });

  return { miniapp_list, miniapp_create, miniapp_delete };
}
