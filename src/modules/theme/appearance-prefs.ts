export type GlassIntensity = "subtle" | "frosted" | "crystal";
export type MotionMode = "standard" | "snappy" | "reduced";
export type AppFontFamily = "geist" | "mono" | "system";
export type WallpaperId = "none" | "aurora" | "grid" | "emerald" | "dusk";
export type PetKind = "orb" | "bot" | "spark" | "cat";

export type AppearanceState = {
  glassmorphism: boolean;
  glassIntensity: GlassIntensity;
  motionMode: MotionMode;
  fontFamily: AppFontFamily;
  textScale: number;
  wallpaperId: WallpaperId;
  wallpaperOpacity: number;
  petEnabled: boolean;
  petKind: PetKind;
};

export const WALLPAPER_PRESETS: readonly {
  id: WallpaperId;
  label: string;
  subtitle: string;
  colors: [string, string];
}[] = [
  { id: "aurora", label: "Ambient Aurora", subtitle: "Soft radial nebula", colors: ["#3B82F6", "#8B5CF6"] },
  { id: "grid", label: "Blueprint Grid", subtitle: "Subtle studio matrix", colors: ["#06B6D4", "#1E293B"] },
  { id: "emerald", label: "Emerald Glow", subtitle: "Matrix green aura", colors: ["#10B981", "#064E3B"] },
  { id: "dusk", label: "Warm Dusk", subtitle: "Terracotta sunset", colors: ["#D97757", "#7C2D12"] },
  { id: "none", label: "Clean Solid", subtitle: "Zero backdrop tint", colors: ["#64748B", "#334155"] },
];

export const PET_PRESETS: readonly {
  id: PetKind;
  label: string;
  subtitle: string;
}[] = [
  { id: "orb", label: "Pulse Orb", subtitle: "Minimal glowing core" },
  { id: "bot", label: "Pocket Bot", subtitle: "Pixel cyber assistant" },
  { id: "spark", label: "Nova Spark", subtitle: "Animated prism star" },
  { id: "cat", label: "Code Cat", subtitle: "Quiet desk companion" },
];

let state: AppearanceState = {
  glassmorphism: true,
  glassIntensity: "frosted",
  motionMode: "snappy",
  fontFamily: "geist",
  textScale: 1,
  wallpaperId: "aurora",
  wallpaperOpacity: 0.28,
  petEnabled: false,
  petKind: "orb",
};

const listeners = new Set<() => void>();

function notify() {
  for (const l of [...listeners]) l();
}

export function getAppearanceState(): AppearanceState {
  return state;
}

export function updateAppearanceState(patch: Partial<AppearanceState>): AppearanceState {
  state = {
    ...state,
    ...patch,
    textScale: Math.max(0.85, Math.min(1.25, patch.textScale ?? state.textScale)),
    wallpaperOpacity: Math.max(
      0.1,
      Math.min(0.65, patch.wallpaperOpacity ?? state.wallpaperOpacity),
    ),
  };
  notify();
  return state;
}

export function subscribeAppearanceState(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getGlassAlpha(intensity: GlassIntensity, dark: boolean): number {
  switch (intensity) {
    case "subtle":
      return dark ? 0.88 : 0.92;
    case "crystal":
      return dark ? 0.62 : 0.72;
    case "frosted":
    default:
      return dark ? 0.75 : 0.82;
  }
}

export function resetAppearanceStateForTests() {
  state = {
    glassmorphism: true,
    glassIntensity: "frosted",
    motionMode: "snappy",
    fontFamily: "geist",
    textScale: 1,
    wallpaperId: "aurora",
    wallpaperOpacity: 0.28,
    petEnabled: false,
    petKind: "orb",
  };
  notify();
}
