import * as Crypto from "expo-crypto";
import { Directory, File, Paths } from "expo-file-system";

export type TeamMemberRole = "Architect" | "Coder" | "Reviewer" | "Researcher" | string;

export type TeamMember = {
  id: string;
  name: string;
  role: TeamMemberRole;
  instructions: string;
  modelId?: string | null;
};

export type TeamMessage = {
  id: string;
  fromMember: string;
  toMember: string;
  content: string;
  timestamp: string;
  status: "pending" | "dispatched" | "done";
};

export type AgentTeam = {
  id: string;
  name: string;
  description: string;
  members: TeamMember[];
  messages: TeamMessage[];
  createdAt: string;
  updatedAt: string;
};

type TeamsListener = (teams: AgentTeam[]) => void;

const listeners = new Set<TeamsListener>();
let memoryTeamsCache: AgentTeam[] | null = null;

function getTeamsFile() {
  return new File(new Directory(Paths.document, "nexora-ai"), "teams.json");
}

function ensureAppDir() {
  const dir = new Directory(Paths.document, "nexora-ai");
  if (!dir.exists) {
    dir.create({ idempotent: true, intermediates: true });
  }
}

function notify(teams: AgentTeam[]) {
  const cloned = teams.map((t) => ({
    ...t,
    members: [...t.members],
    messages: [...t.messages],
  }));
  for (const listener of [...listeners]) {
    listener(cloned);
  }
}

export function subscribeTeams(listener: TeamsListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function createPresetEngineeringMembers(): TeamMember[] {
  return [
    {
      id: "architect",
      name: "System Architect",
      role: "Architect",
      instructions:
        "Break down requirements cleanly, map impacted files, and verify constraints before edits.",
    },
    {
      id: "coder",
      name: "Lead Builder",
      role: "Coder",
      instructions:
        "Implement clean, modular TypeScript/Kotlin changes reusing existing repository helpers.",
    },
    {
      id: "reviewer",
      name: "QA Reviewer",
      role: "Reviewer",
      instructions:
        "Audit edge cases, security boundaries, and tests before reporting completion.",
    },
  ];
}

export async function listTeams(): Promise<AgentTeam[]> {
  if (memoryTeamsCache) return memoryTeamsCache;
  try {
    const file = getTeamsFile();
    if (!file.exists) {
      memoryTeamsCache = [];
      return [];
    }
    const parsed = JSON.parse(await file.text()) as AgentTeam[];
    memoryTeamsCache = Array.isArray(parsed) ? parsed : [];
    return memoryTeamsCache;
  } catch {
    memoryTeamsCache = [];
    return [];
  }
}

async function persistTeams(teams: AgentTeam[]) {
  memoryTeamsCache = teams;
  try {
    ensureAppDir();
    const file = getTeamsFile();
    if (!file.exists) {
      file.create({ idempotent: true, intermediates: true });
    }
    file.write(JSON.stringify(teams, null, 2));
  } catch {
    // Allow pure Node unit tests without Expo FileSystem paths.
  }
  notify(teams);
}

export async function createTeam(input: {
  name: string;
  description?: string;
  members?: TeamMember[];
}): Promise<AgentTeam> {
  const teams = await listTeams();
  const now = new Date().toISOString();
  const team: AgentTeam = {
    id: `team-${Crypto.randomUUID().slice(0, 8)}`,
    name: input.name.trim() || "Engineering Team",
    description:
      input.description?.trim() ||
      "Multi-role AI coding and review team.",
    members:
      input.members && input.members.length > 0
        ? input.members
        : createPresetEngineeringMembers(),
    messages: [],
    createdAt: now,
    updatedAt: now,
  };
  await persistTeams([team, ...teams]);
  return team;
}

export async function deleteTeam(teamId: string): Promise<boolean> {
  const teams = await listTeams();
  const next = teams.filter((team) => team.id !== teamId);
  if (next.length === teams.length) return false;
  await persistTeams(next);
  return true;
}

export async function postTeamMessage(input: {
  teamId: string;
  fromMember: string;
  toMember: string;
  content: string;
  status?: TeamMessage["status"];
}): Promise<TeamMessage> {
  const teams = await listTeams();
  const target = teams.find((team) => team.id === input.teamId);
  if (!target) {
    throw new Error(`Team "${input.teamId}" not found.`);
  }
  const msg: TeamMessage = {
    id: `tmsg-${Crypto.randomUUID().slice(0, 8)}`,
    fromMember: input.fromMember.trim() || "User",
    toMember: input.toMember.trim() || "All",
    content: input.content.trim(),
    timestamp: new Date().toISOString(),
    status: input.status ?? "pending",
  };
  const next = teams.map((team) =>
    team.id === target.id
      ? {
          ...team,
          messages: [...team.messages.slice(-49), msg],
          updatedAt: msg.timestamp,
        }
      : team,
  );
  await persistTeams(next);
  return msg;
}

export function buildTeamOrchestrationPrompt(
  team: AgentTeam,
  goal: string,
): string {
  const roster = team.members
    .map(
      (member) =>
        `- **${member.name} (${member.role})**: ${member.instructions}`,
    )
    .join("\n");
  const recentContext = team.messages
    .slice(-5)
    .map((m) => `- [${m.fromMember} -> ${m.toMember}]: ${m.content}`)
    .join("\n");

  return [
    `# Team Collaboration Brief: ${team.name}`,
    team.description,
    "",
    "## Roles",
    roster,
    ...(recentContext ? ["", "## Recent Team Messages", recentContext] : []),
    "",
    "## Goal",
    goal.trim(),
    "",
    "Coordinate across these roles sequentially (design -> implement -> review/verify) using subagents or step-by-step verification, and summarize findings concisely.",
  ].join("\n");
}

export function resetTeamsCacheForTests() {
  memoryTeamsCache = [];
}
