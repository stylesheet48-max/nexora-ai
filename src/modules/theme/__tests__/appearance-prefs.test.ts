import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  getAppearanceState,
  getGlassAlpha,
  resetAppearanceStateForTests,
  subscribeAppearanceState,
  updateAppearanceState,
} from "../appearance-prefs";
import {
  THEME_ACCENT_PRESETS,
  getSelectedAccentPreset,
  setSelectedAccentPreset,
} from "../theme-presets";

describe("appearance-prefs & theme-presets", () => {
  beforeEach(() => {
    resetAppearanceStateForTests();
    setSelectedAccentPreset("default");
  });

  it("defaults to glassmorphism enabled with clamped scales and reactive notifications", () => {
    const spy = vi.fn();
    const unsub = subscribeAppearanceState(spy);
    expect(getAppearanceState().glassmorphism).toBe(true);

    updateAppearanceState({
      glassIntensity: "crystal",
      textScale: 2.0,
      wallpaperId: "emerald",
      petEnabled: true,
    });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(getAppearanceState().textScale).toBe(1.25);
    expect(getGlassAlpha("crystal", true)).toBe(0.62);
    unsub();
  });

  it("switches accent presets including Warm Terracotta", () => {
    expect(THEME_ACCENT_PRESETS.some((p) => p.id === "terracotta")).toBe(true);
    setSelectedAccentPreset("terracotta");
    expect(getSelectedAccentPreset().hex).toBe("#D97757");
  });
});
