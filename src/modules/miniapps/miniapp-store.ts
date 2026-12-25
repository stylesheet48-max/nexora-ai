import * as Crypto from "expo-crypto";
import { Directory, File, Paths } from "expo-file-system";

export type MiniAppRecord = {
  id: string;
  name: string;
  description: string;
  html: string;
  storage: Record<string, string>;
  createdAt: string;
  updatedAt: string;
};

const listeners = new Set<(apps: MiniAppRecord[]) => void>();
let cache: MiniAppRecord[] | null = null;

function getMiniAppsFile() {
  return new File(new Directory(Paths.document, "nexora-ai"), "miniapps.json");
}

function defaultMiniApps(): MiniAppRecord[] {
  const now = new Date().toISOString();
  return [
    {
      id: "mini-pomodoro",
      name: "Focus Timer",
      description: "25/5 Pomodoro timer running locally inside NEXORA",
      html: `<!DOCTYPE html><html><body style="font-family:system-ui;padding:24px;text-align:center;background:#111827;color:#f9fafb">
        <h2>Focus Timer</h2>
        <div id="clock" style="font-size:48px;font-weight:700;margin:20px 0">25:00</div>
        <button onclick="toggle()" style="padding:10px 20px;border-radius:10px;border:0;background:#3b82f6;color:#fff;font-size:16px">Start / Pause</button>
        <button onclick="reset()" style="padding:10px 20px;border-radius:10px;border:1px solid #374151;background:transparent;color:#fff;font-size:16px;margin-left:8px">Reset</button>
        <script>let s=1500,t=null;function render(){let m=String(Math.floor(s/60)).padStart(2,'0'),sec=String(s%60).padStart(2,'0');document.getElementById('clock').textContent=m+':'+sec}function toggle(){if(t){clearInterval(t);t=null;return}t=setInterval(()=>{if(s>0){s--;render()}else{clearInterval(t);t=null}},1000)}function reset(){clearInterval(t);t=null;s=1500;render()}</script>
      </body></html>`,
      storage: {},
      createdAt: now,
      updatedAt: now,
    },
  ];
}

function notify(apps: MiniAppRecord[]) {
  const copy = apps.map((a) => ({ ...a, storage: { ...a.storage } }));
  for (const l of [...listeners]) l(copy);
}

export function subscribeMiniApps(listener: (apps: MiniAppRecord[]) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export async function listMiniApps(): Promise<MiniAppRecord[]> {
  if (cache) return cache;
  try {
    const file = getMiniAppsFile();
    if (!file.exists) {
      cache = defaultMiniApps();
      return cache;
    }
    const parsed = JSON.parse(await file.text()) as MiniAppRecord[];
    cache = Array.isArray(parsed) && parsed.length > 0 ? parsed : defaultMiniApps();
    return cache;
  } catch {
    cache = defaultMiniApps();
    return cache;
  }
}

async function persistMiniApps(apps: MiniAppRecord[]) {
  cache = apps;
  try {
    const dir = new Directory(Paths.document, "nexora-ai");
    if (!dir.exists) dir.create({ idempotent: true, intermediates: true });
    const file = getMiniAppsFile();
    if (!file.exists) file.create({ idempotent: true, intermediates: true });
    file.write(JSON.stringify(apps, null, 2));
  } catch {
    // Allow unit tests without native Expo document directories.
  }
  notify(apps);
}

export async function createMiniApp(input: {
  name: string;
  description?: string;
  html: string;
}): Promise<MiniAppRecord> {
  const apps = await listMiniApps();
  const now = new Date().toISOString();
  const record: MiniAppRecord = {
    id: `mini-${Crypto.randomUUID().slice(0, 8)}`,
    name: input.name.trim() || "Custom Mini App",
    description: input.description?.trim() || "Interactive NEXORA Mini App",
    html: input.html,
    storage: {},
    createdAt: now,
    updatedAt: now,
  };
  await persistMiniApps([record, ...apps]);
  return record;
}

export async function deleteMiniApp(id: string): Promise<boolean> {
  const apps = await listMiniApps();
  const next = apps.filter((a) => a.id !== id);
  if (next.length === apps.length) return false;
  await persistMiniApps(next);
  return true;
}

export async function setMiniAppStorageKey(
  id: string,
  key: string,
  value: string,
) {
  const apps = await listMiniApps();
  const next = apps.map((a) =>
    a.id === id
      ? {
          ...a,
          storage: { ...a.storage, [key]: value },
          updatedAt: new Date().toISOString(),
        }
      : a,
  );
  await persistMiniApps(next);
}

export function resetMiniAppsCacheForTests() {
  cache = null;
}
