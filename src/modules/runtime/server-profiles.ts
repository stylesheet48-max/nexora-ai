import * as Crypto from "expo-crypto";
import { Directory, File, Paths } from "expo-file-system";

export type ServerConnectionMode = "local" | "remote" | "ssh-tunnel";

export type ServerProfile = {
  id: string;
  name: string;
  mode: ServerConnectionMode;
  host: string;
  port: number;
  sshUser?: string;
  sshPort?: number;
  updatedAt: string;
};

let cache: ServerProfile[] | null = null;

function getProfilesFile() {
  return new File(new Directory(Paths.document, "nexora-ai"), "server-profiles.json");
}

function defaultProfiles(): ServerProfile[] {
  return [
    {
      id: "srv-local",
      name: "This Phone (PRoot / Termux)",
      mode: "local",
      host: "127.0.0.1",
      port: 4096,
      updatedAt: new Date(0).toISOString(),
    },
  ];
}

export function buildSshTunnelCommand(profile: ServerProfile): string {
  const user = profile.sshUser?.trim() || "user";
  const sshPort = profile.sshPort || 22;
  const host = profile.host.trim() || "example.com";
  const port = profile.port || 4096;
  return `ssh -N -p ${sshPort} -L ${port}:127.0.0.1:${port} ${user}@${host}`;
}

export async function listServerProfiles(): Promise<ServerProfile[]> {
  if (cache) return cache;
  try {
    const file = getProfilesFile();
    if (!file.exists) {
      cache = defaultProfiles();
      return cache;
    }
    const parsed = JSON.parse(await file.text()) as ServerProfile[];
    cache = Array.isArray(parsed) && parsed.length > 0 ? parsed : defaultProfiles();
    return cache;
  } catch {
    cache = defaultProfiles();
    return cache;
  }
}

async function persist(profiles: ServerProfile[]) {
  cache = profiles;
  try {
    const dir = new Directory(Paths.document, "nexora-ai");
    if (!dir.exists) dir.create({ idempotent: true, intermediates: true });
    const file = getProfilesFile();
    if (!file.exists) file.create({ idempotent: true, intermediates: true });
    file.write(JSON.stringify(profiles, null, 2));
  } catch {
    // Allow graceful fallback in unit tests.
  }
}

export async function saveServerProfile(input: {
  name: string;
  mode: ServerConnectionMode;
  host: string;
  port: number;
  sshUser?: string;
  sshPort?: number;
}): Promise<ServerProfile> {
  const existing = await listServerProfiles();
  const profile: ServerProfile = {
    id: `srv-${Crypto.randomUUID().slice(0, 8)}`,
    name: input.name.trim() || "Remote Server",
    mode: input.mode,
    host: input.host.trim() || "127.0.0.1",
    port: input.port,
    sshUser: input.sshUser?.trim() || undefined,
    sshPort: input.sshPort,
    updatedAt: new Date().toISOString(),
  };
  await persist([profile, ...existing]);
  return profile;
}

export async function deleteServerProfile(id: string): Promise<boolean> {
  if (id === "srv-local") return false;
  const existing = await listServerProfiles();
  const next = existing.filter((p) => p.id !== id);
  if (next.length === existing.length) return false;
  await persist(next);
  return true;
}

export function resetServerProfilesCacheForTests() {
  cache = null;
}
