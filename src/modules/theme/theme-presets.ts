export type AccentPreset = {
  id: string;
  label: string;
  subtitle: string;
  hex: string;
};

export const THEME_ACCENT_PRESETS: readonly AccentPreset[] = [
  { id: "default", label: "Ocean Blue", subtitle: "Crisp daylight & cobalt", hex: "#3B82F6" },
  { id: "emerald", label: "Emerald Matrix", subtitle: "Terminal phosphor green", hex: "#10B981" },
  { id: "terracotta", label: "Warm Terracotta", subtitle: "AntiGem warm studio", hex: "#D97757" },
  { id: "amber", label: "Amber Sunset", subtitle: "Warm golden contrast", hex: "#F59E0B" },
  { id: "violet", label: "Royal Violet", subtitle: "Deep nebula accent", hex: "#8B5CF6" },
  { id: "cyan", label: "Cyber Cyan", subtitle: "Ice frost neon glow", hex: "#06B6D4" },
  { id: "rose", label: "Crimson Rose", subtitle: "Vivid ruby highlight", hex: "#F43F5E" },
] as const;

let selectedPresetId = "default";
const listeners = new Set<() => void>();

export function getSelectedAccentPreset(): AccentPreset {
  return (
    THEME_ACCENT_PRESETS.find((p) => p.id === selectedPresetId) ??
    THEME_ACCENT_PRESETS[0]
  );
}

export function setSelectedAccentPreset(id: string): AccentPreset {
  const found =
    THEME_ACCENT_PRESETS.find((p) => p.id === id) ?? THEME_ACCENT_PRESETS[0];
  selectedPresetId = found.id;
  for (const l of [...listeners]) l();
  return found;
}

export function subscribeAccentPreset(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
