import { useMemo, useSyncExternalStore } from 'react';

import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import {
  getAppearanceState,
  subscribeAppearanceState,
} from '@/modules/theme/appearance-prefs';
import {
  getSelectedAccentPreset,
  subscribeAccentPreset,
} from '@/modules/theme/theme-presets';

export function useAppearancePrefs() {
  return useSyncExternalStore(
    subscribeAppearanceState,
    getAppearanceState,
    getAppearanceState,
  );
}

export function useTheme() {
  const scheme = useColorScheme();
  const accent = useSyncExternalStore(
    subscribeAccentPreset,
    getSelectedAccentPreset,
    getSelectedAccentPreset,
  );
  const appearance = useAppearancePrefs();

  return useMemo(() => {
    const base = Colors[scheme];
    return {
      ...base,
      accent: accent.id === 'default' ? base.accent : accent.hex,
      glassmorphism: appearance.glassmorphism,
    };
  }, [accent.hex, accent.id, appearance.glassmorphism, scheme]);
}
