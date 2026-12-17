// MEE — light-only editorial theme, tier-aware.
//
// The base surfaces, borders, and status colours are fixed. The
// **brand accent** (every "orange" thing today) shifts per tier so
// each version of the app has its own personality:
//   • Blueprint (v1) — Terracotta orange   (default)
//   • Author    (v2) — Chocolate brown
//   • Studio    (v3) — Deep navy blue
//   • Carpet    (v4) — Bold burgundy
//   • Extant    (v5) — Near-black          (reserved; palette ready)
//
// Any screen using `useTheme()` or `makeStyles()` picks up the tint
// automatically — the `brand*` / `onBrand*` keys are overridden while
// every other colour (surfaces, status, borders) stays put. Pre-
// purchase screens that import the static `colors` constant (Start,
// About, Versions, EULA) stay orange, which is deliberate: those are
// the unified brand moment before the writer commits to a tier.

import { useMemo } from "react";
import { Appearance, StyleSheet, useColorScheme } from "react-native";

import { useEntitlements } from "@/src/lib/entitlements";
import type { Tier } from "@/src/lib/iap";

export type ColorScheme = "light" | "dark";

const light = {
  // Surfaces
  surface: "#FDFCF8",
  onSurface: "#1C1C1A",
  surfaceSecondary: "#F5F4EE",
  onSurfaceSecondary: "#3A3935",
  surfaceTertiary: "#EBE9E2",
  onSurfaceTertiary: "#4D4B46",
  surfaceInverse: "#1C1C1A",
  onSurfaceInverse: "#FDFCF8",
  muted: "#6E6A62",

  // Brand — default (Blueprint / orange). Overridden per tier at
  // runtime in `useTheme()` — see TIER_PALETTES below.
  brand: "#A44D33",
  onBrand: "#FFFFFF",
  brandPrimary: "#A44D33",
  onBrandPrimary: "#FFFFFF",
  brandSecondary: "#C26347",
  onBrandSecondary: "#FFFFFF",
  brandTertiary: "#EFE0D9",
  onBrandTertiary: "#863C26",

  // Status
  success: "#3E6649",
  onSuccess: "#FFFFFF",
  warning: "#B8823A",
  onWarning: "#FFFFFF",
  error: "#963B34",
  onError: "#FFFFFF",
  info: "#466073",
  onInfo: "#FFFFFF",

  // Lines
  border: "#E5E3DB",
  borderStrong: "#C9C7BE",
  divider: "#E5E3DB",
};

export type ThemeColors = typeof light;

// Only the brand-family keys shift per tier. The `on*` variants are
// tuned for AA-legibility on their paired backgrounds.
type BrandPalette = Pick<
  ThemeColors,
  | "brand"
  | "onBrand"
  | "brandPrimary"
  | "onBrandPrimary"
  | "brandSecondary"
  | "onBrandSecondary"
  | "brandTertiary"
  | "onBrandTertiary"
>;

export const TIER_PALETTES: Record<Tier, BrandPalette> & {
  // v5 reservation — palette ready to activate the moment the Extant
  // tier flips on in `iap.ts` + `tier.ts`. Nothing references it at
  // runtime yet, but keeping the strong type here means the moment
  // "extant" joins the Tier union nothing else has to change.
  extant: BrandPalette;
} = {
  // Blueprint (v1) — Terracotta orange. The shipping default, also
  // used across the pre-purchase surfaces (Start / About / Versions
  // / EULA) so the unified brand moment stays consistent.
  blueprint: {
    brand: "#A44D33",
    onBrand: "#FFFFFF",
    brandPrimary: "#A44D33",
    onBrandPrimary: "#FFFFFF",
    brandSecondary: "#C26347",
    onBrandSecondary: "#FFFFFF",
    brandTertiary: "#EFE0D9",
    onBrandTertiary: "#863C26",
  },
  // Author (v2) — Chocolate brown. A grown-up shift up from orange:
  // warm, high-contrast on paper, still writerly.
  author: {
    brand: "#6B4423",
    onBrand: "#FFFFFF",
    brandPrimary: "#6B4423",
    onBrandPrimary: "#FFFFFF",
    brandSecondary: "#8A5D38",
    onBrandSecondary: "#FFFFFF",
    brandTertiary: "#E6D8CA",
    onBrandTertiary: "#4A2E17",
  },
  // Studio (v3) — Deep navy blue. Signals "long-session studio"
  // without going grey; pairs beautifully with the paper surface.
  studio: {
    brand: "#1F3A5F",
    onBrand: "#FFFFFF",
    brandPrimary: "#1F3A5F",
    onBrandPrimary: "#FFFFFF",
    brandSecondary: "#375580",
    onBrandSecondary: "#FFFFFF",
    brandTertiary: "#D6DDE7",
    onBrandTertiary: "#14273F",
  },
  // Carpet (v4) — Bold burgundy. Confident, expensive-feeling; a
  // clear step up from navy without becoming loud.
  carpet: {
    brand: "#7A1F2E",
    onBrand: "#FFFFFF",
    brandPrimary: "#7A1F2E",
    onBrandPrimary: "#FFFFFF",
    brandSecondary: "#983547",
    onBrandSecondary: "#FFFFFF",
    brandTertiary: "#EAD4D8",
    onBrandTertiary: "#5A1520",
  },
  // Extant (v5, reserved) — Near-black. Not pure `#000` so hover /
  // pressed states still visibly darken; the tertiary is a soft
  // charcoal wash for backgrounds.
  extant: {
    brand: "#1A1A1A",
    onBrand: "#FFFFFF",
    brandPrimary: "#1A1A1A",
    onBrandPrimary: "#FFFFFF",
    brandSecondary: "#333333",
    onBrandSecondary: "#FFFFFF",
    brandTertiary: "#DDDDDD",
    onBrandTertiary: "#0A0A0A",
  },
};

// The softened MEE orange (#D2642D) used across the app.
export const MEE_ORANGE_PALETTE: BrandPalette = {
  brand: "#D2642D",
  onBrand: "#FFFFFF",
  brandPrimary: "#D2642D",
  onBrandPrimary: "#FFFFFF",
  brandSecondary: "#E07A45",
  onBrandSecondary: "#FFFFFF",
  brandTertiary: "#FBE6D8",
  onBrandTertiary: "#8A3C17",
};

export const defaultScheme = "light" satisfies ColorScheme;

export const themes: { light: ThemeColors; dark?: ThemeColors } = { light };

export function setColorScheme(scheme: ColorScheme | null) {
  Appearance.setColorScheme?.(scheme ?? "unspecified");
}

setColorScheme?.(themes.dark ? null : defaultScheme);

// useTheme — every styled component in the tabs reads through this
// hook (via `makeStyles`), so overriding the brand keys here is all
// it takes to re-skin the entire app per tier.
export function useTheme(): { scheme: ColorScheme; colors: ThemeColors } {
  const system = useColorScheme();
  const scheme: ColorScheme = system && themes[system] ? system : defaultScheme;
  const base = themes[scheme] ?? themes.light;

  // Pull the current tier from entitlements. In pre-purchase screens
  // that never call `useTheme()` (Start, About, Versions, EULA — they
  // use the static `colors` export instead) the tint doesn't apply,
  // which is intentional: those pages stay MEE-orange as the unified
  // brand moment.
  // derek (15 Dec): the brand is MEE orange on every version, Carpet
  // included (no wine / navy / brown chrome). The tier palettes stay
  // defined for reference; the app always wears the softened orange.
  useEntitlements();
  const palette = MEE_ORANGE_PALETTE;

  const tinted = useMemo<ThemeColors>(
    () => ({ ...base, ...palette }),
    [base, palette],
  );
  return { scheme, colors: tinted };
}

export function makeStyles<T extends StyleSheet.NamedStyles<T> | StyleSheet.NamedStyles<any>>(
  factory: (colors: ThemeColors) => T & StyleSheet.NamedStyles<any>,
): () => T {
  return function useStyles(): T {
    const { colors } = useTheme();
    return useMemo(() => StyleSheet.create(factory(colors)), [colors]);
  };
}

// Static, non-hook accessor. Snapshots the Blueprint (orange) palette
// so pre-purchase screens have a stable brand at module-load time.
// Any component that needs per-tier tinting should call `useTheme()`
// instead of importing this constant.
export const colors = light;

// Design spacing scale (from design_guidelines.json).
export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
} as const;

export const radius = {
  sm: 0,
  md: 4,
  lg: 8,
  pill: 999,
} as const;
