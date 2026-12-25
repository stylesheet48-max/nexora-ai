export type CustomSlashCommand = {
  id: string;
  trigger: string;
  description: string;
  template: string;
  createdAt: number;
};

let commandsState: CustomSlashCommand[] = [
  {
    id: "cmd-review",
    trigger: "/review",
    description: "Review active workspace changes for bugs & security",
    template: "Review project {{project}} carefully and list concrete fixes for: {{input}}",
    createdAt: 1,
  },
  {
    id: "cmd-explain",
    trigger: "/explain",
    description: "Explain complex code or terminal error clearly",
    template: "Explain step by step inside {{project}}: {{input}}",
    createdAt: 2,
  },
];

const listeners = new Set<() => void>();

function notify() {
  for (const l of [...listeners]) l();
}

export function normalizeSlashTrigger(raw: string): string {
  const clean = raw
    .trim()
    .toLowerCase()
    .replace(/^\/+/, "")
    .replace(/[^a-z0-9_-]/g, "");
  return clean ? `/${clean}` : "";
}

export function getCustomSlashCommands(): CustomSlashCommand[] {
  return commandsState.map((c) => ({ ...c }));
}

export function saveCustomSlashCommand(input: {
  trigger: string;
  description: string;
  template: string;
}): CustomSlashCommand {
  const trigger = normalizeSlashTrigger(input.trigger);
  if (!trigger) throw new Error("Slash command trigger is required.");
  const template = input.template.trim();
  if (!template) throw new Error("Prompt template is required.");

  const existing = commandsState.find((c) => c.trigger === trigger);
  const next: CustomSlashCommand = {
    id: existing?.id ?? `cmd-${Date.now()}`,
    trigger,
    description: input.description.trim() || "Custom prompt macro",
    template,
    createdAt: existing?.createdAt ?? Date.now(),
  };

  commandsState = [
    next,
    ...commandsState.filter((c) => c.trigger !== trigger),
  ];
  notify();
  return next;
}

export function deleteCustomSlashCommand(id: string) {
  commandsState = commandsState.filter((c) => c.id !== id);
  notify();
}

export function expandSlashCommand(
  command: CustomSlashCommand,
  vars: { input?: string; project?: string },
): string {
  return command.template
    .replace(/\{\{input\}\}/g, vars.input?.trim() || "")
    .replace(/\{\{project\}\}/g, vars.project?.trim() || "workspace")
    .trim();
}

export function subscribeCustomSlashCommands(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function resetCustomSlashCommandsForTests() {
  commandsState = [
    {
      id: "cmd-review",
      trigger: "/review",
      description: "Review active workspace changes for bugs & security",
      template: "Review project {{project}} carefully and list concrete fixes for: {{input}}",
      createdAt: 1,
    },
  ];
  notify();
}
