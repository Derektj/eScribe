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
// every other colour (surfaces, status, borders) stays put. Screens with
// module-level styles read the live `mee` tokens through `tierStyles`.
// See TIER_ACCENTS below (17 Dec: tier colours are back, client asked).

import {
  createContext,
  createElement,
  useContext,
  useMemo,
  type ReactNode,
} from "react";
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

  // Other names some screens use for the colours above.
  background: "#FDFCF8",
  surfaceAlt: "#F5F4EE",
  textPrimary: "#1C1C1A",
  textMuted: "#6E6A62",
  onMuted: "#FFFFFF",
  danger: "#963B34",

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

// ── Version accents ────────────────────────────────────────────────────
// derek (17 Dec, asked by the client): each version wears its own colour
// again. Everything that used to be "MEE orange" now takes the active
// version's accent. The token names keep their historic `orange*` names so
// existing screens didn't need renaming: read `orange` as "accent".
//   • orange       main accent (fills with white text, icons, rings)
//   • orangeLight  lighter step, gradient start
//   • orangeSoft   soft mid tone (decor, progress tracks)
//   • orangeDeep   darker step, gradient end / pressed
//   • orangeInk    text on tint and paper (AA ≥ 7:1 on paper)
//   • orangeTint   pale fill for chips / selected rows
//   • orangeWash   faint background wash
//   • orangeLine   hairline border on tint
//   • orangeGlow   accent that reads on the dark dock / ink surfaces
//   • rgb          "r, g, b" of `orange`, for rgba() shadows and tracks
// Lagoon teal is the steady third colour on every version.
export type AccentTokens = {
  orange: string;
  orangeLight: string;
  orangeSoft: string;
  orangeDeep: string;
  orangeInk: string;
  orangeTint: string;
  orangeWash: string;
  orangeLine: string;
  orangeGlow: string;
  rgb: string;
  name: string;
};

export const TIER_ACCENTS: Record<Tier | "extant", AccentTokens> = {
  // Blueprint (v1) — softened MEE terracotta orange.
  blueprint: {
    name: "Terracotta",
    orange: "#D2642D",
    orangeLight: "#E07A45",
    orangeSoft: "#EC9A6E",
    orangeDeep: "#B0501F",
    orangeInk: "#8A3C17",
    orangeTint: "#FBE6D8",
    orangeWash: "#FDF4ED",
    orangeLine: "#F2CBB2",
    orangeGlow: "#F5B489",
    rgb: "210, 100, 45",
  },
  // Author (v2) — chocolate brown.
  author: {
    name: "Chocolate",
    orange: "#7A4E2A",
    orangeLight: "#946540",
    orangeSoft: "#BF9A78",
    orangeDeep: "#5E3B1E",
    orangeInk: "#4A2E17",
    orangeTint: "#EFE4D9",
    orangeWash: "#F9F4EF",
    orangeLine: "#DFCDBC",
    orangeGlow: "#E3C2A2",
    rgb: "122, 78, 42",
  },
  // Studio (v3) — deep navy.
  studio: {
    name: "Navy",
    orange: "#24446E",
    orangeLight: "#3A5B88",
    orangeSoft: "#8299BA",
    orangeDeep: "#182F4E",
    orangeInk: "#14273F",
    orangeTint: "#DFE6F0",
    orangeWash: "#F3F6FA",
    orangeLine: "#C6D2E3",
    orangeGlow: "#A9C3EA",
    rgb: "36, 68, 110",
  },
  // Carpet (v4) — wine / burgundy.
  carpet: {
    name: "Wine",
    orange: "#7A1F2E",
    orangeLight: "#983547",
    orangeSoft: "#C47783",
    orangeDeep: "#5E1622",
    orangeInk: "#5A1520",
    orangeTint: "#F3DFE2",
    orangeWash: "#FBF3F4",
    orangeLine: "#E6C5CB",
    orangeGlow: "#F2AAB6",
    rgb: "122, 31, 46",
  },
  // Extant (v5, reserved) — near-black.
  extant: {
    name: "Ink",
    orange: "#262626",
    orangeLight: "#404040",
    orangeSoft: "#8C8C8C",
    orangeDeep: "#111111",
    orangeInk: "#111111",
    orangeTint: "#E8E8E8",
    orangeWash: "#F6F6F6",
    orangeLine: "#D4D4D4",
    orangeGlow: "#D9D9D9",
    rgb: "38, 38, 38",
  },
};

function paletteFor(a: AccentTokens): BrandPalette {
  return {
    brand: a.orange,
    onBrand: "#FFFFFF",
    brandPrimary: a.orange,
    onBrandPrimary: "#FFFFFF",
    brandSecondary: a.orangeLight,
    onBrandSecondary: "#FFFFFF",
    brandTertiary: a.orangeTint,
    onBrandTertiary: a.orangeInk,
  };
}

export const TIER_PALETTES: Record<Tier | "extant", BrandPalette> = {
  blueprint: paletteFor(TIER_ACCENTS.blueprint),
  author: paletteFor(TIER_ACCENTS.author),
  studio: paletteFor(TIER_ACCENTS.studio),
  carpet: paletteFor(TIER_ACCENTS.carpet),
  extant: paletteFor(TIER_ACCENTS.extant),
};

// Kept for older imports: the Blueprint (orange) palette.
export const MEE_ORANGE_PALETTE: BrandPalette = TIER_PALETTES.blueprint;

// `mee` — the live design tokens. The accent keys always hold the ACTIVE
// version's colours (AccentProvider swaps them before the app re-renders),
// so `mee.orange` read during render is always right. Module-level
// StyleSheets that use them must be made with `tierStyles` so they rebuild.
export const mee = {
  ...TIER_ACCENTS.blueprint,
  tier: "blueprint" as Tier | "extant",
  lagoon: "#1F5E5B",
  lagoonTint: "#E0EFEC",
  lagoonInk: "#123B39",
  lagoonLight: "#3F8A84",
  paper: "#FBF8F4",
  ink: "#1F1B18",
  inkSoft: "#5B534C",
  line: "#ECE5DD",
};
export type MeeTokens = typeof mee;

// Bumped every time the accent changes; tierStyles caches against it.
let accentRev = 0;

function applyAccent(tier: Tier | "extant") {
  if (mee.tier === tier) return;
  Object.assign(mee, TIER_ACCENTS[tier] ?? TIER_ACCENTS.blueprint, { tier });
  accentRev += 1;
}

/** `rgba()` of the active accent. */
export function accentAlpha(alpha: number): string {
  return `rgba(${mee.rgb}, ${alpha})`;
}

/** `rgba()` of any #RRGGBB colour (e.g. `hexAlpha(mee.orangeSoft, 0.2)`). */
export function hexAlpha(hex: string, alpha: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

/**
 * StyleSheet.create for module-level styles that use `mee` accent tokens.
 * The sheet is rebuilt (lazily, on next read) whenever the version changes.
 */
type StyleInput = Parameters<typeof StyleSheet.create>[0];
export function tierStyles<S extends StyleInput>(factory: () => S & StyleInput): Readonly<S> {
  let rev = -1;
  let sheet = {} as Readonly<S>;
  const current = (): Readonly<S> => {
    if (rev !== accentRev) {
      sheet = StyleSheet.create(factory());
      rev = accentRev;
    }
    return sheet;
  };
  return new Proxy({} as object, {
    get: (_t, k) => (current() as any)[k],
    has: (_t, k) => k in (current() as object),
    ownKeys: () => Reflect.ownKeys(current() as object),
    getOwnPropertyDescriptor: (_t, k) => {
      const d = Object.getOwnPropertyDescriptor(current() as object, k);
      return d ? { ...d, configurable: true } : undefined;
    },
  }) as Readonly<S>;
}

type AccentState = { tier: Tier | "extant"; accent: AccentTokens; palette: BrandPalette };
const AccentContext = createContext<AccentState>({
  tier: "blueprint",
  accent: TIER_ACCENTS.blueprint,
  palette: TIER_PALETTES.blueprint,
});

/**
 * One place reads the active version (paid tier, trial, or the "preview as"
 * override) and paints the app with it. Mount once near the root.
 */
export function AccentProvider({ children }: { children: ReactNode }) {
  const { effectiveTier } = useEntitlements();
  const tier = (effectiveTier ?? "blueprint") as Tier;
  // Swap the live tokens before any child renders this pass.
  applyAccent(tier);
  const value = useMemo<AccentState>(
    () => ({ tier, accent: TIER_ACCENTS[tier], palette: TIER_PALETTES[tier] }),
    [tier],
  );
  return createElement(AccentContext.Provider, { value }, children);
}

/** The active version's accent tokens (re-renders when it changes). */
export function useAccent(): AccentTokens & { tier: Tier | "extant" } {
  const { accent, tier } = useContext(AccentContext);
  return useMemo(() => ({ ...accent, tier }), [accent, tier]);
}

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

  // The brand keys follow the active version (AccentProvider). Reading a
  // context here (instead of every component subscribing to entitlements
  // on its own) is also much cheaper.
  const { palette } = useContext(AccentContext);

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
