# 19 — AntiGem Visual Design, Theme Gallery, Glassmorphism, Fonts, Wallpapers & Pets

- **Status:** Completed (2026-12-25)
- **Target Version:** `3.4.0`
- **Priority:** P1 (UI / Design System)

## Goal

Bring AntiGem's polished visual customization and modern UI craft (`ui/settings/appearance/` and `theme/`) to NEXORA AI.

## Implementation Plan

1. **Compact 2-Line Slim Sidebar & App-Wide Glassmorphism (`src/components/ui/app-sidebar.tsx`, `src/components/ui/sidebar.tsx`, `src/modules/theme/appearance-prefs.ts`):**
   - Reduce sidebar drawer width significantly (slim compact width instead of oversized wide panel) and redesign every sidebar row, conversation item, project card, and settings box into a **clean, compact 2-line layout** with crisp typography, custom SVG icons/badges, and translucent glass cards.
   - Apply **Glassmorphism** design system across the entire app (translucent frosted panels, subtle 1px hairline borders, floating header pills, layered shadows, multi-asset SVGs/CSS/HTML-rendered accents where helpful, matching AntiGem `ModernUi` / `GlassMotionPage`).
2. **Theme Gallery (`src/app/(root)/settings/appearance.tsx`, `src/modules/theme/theme-presets.ts`):**
   - Expand preset gallery with rich preview swatches (Light/Dark + Accent combinations: Ocean Blue, Emerald Matrix, Sunset Coral, Violet Nebula, OLED Midnight, Warm Terracotta).
   - Apply selected accent & surface colors dynamically across chat bubbles, sidebar highlights, header pills, and buttons.
2. **Glassmorphism & Motion Settings (`src/modules/theme/appearance-prefs.ts`):**
   - Toggleable **Modern Glass UI** mode (translucent cards, floating header pills, subtle borders/shadows) and Motion speed (`Standard`, `Snappy`, `Reduced Motion`).
3. **Typography & Text Scale:**
   - Live UI/Chat/Code **Font Size** slider (Compact -> Large) and font style selector (`Geist`, `Space Mono`, `System`).
4. **Chat & Terminal Wallpapers:**
   - Gradient presets, subtle dot/grid patterns, or custom image picker (`expo-image-picker`) with dim/opacity slider rendered cleanly behind Chat and Terminal screens.
5. **Screen Pet / Companion (`src/components/ui/screen-pet.tsx`):**
   - Optional animated floating AI companion badge/pet with idle/thinking/happy states (inspired by `PetStoreScreen.kt`).
