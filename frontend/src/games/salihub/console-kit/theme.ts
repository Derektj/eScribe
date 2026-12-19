// SALIHUB CONSOLE KIT — one look for every game console.
// -----------------------------------------------------------------
// The approved Underwater console (frosted-glass pills, Inter, white
// ink, amber numbers, coral hearts) is the reference for all SaliHub
// games. Every console draws its HUD, controls, pause menu, launch
// overlays and prompts from ./kit with one of the themes below, so
// they share every size, radius, blur and spacing. Only the accent
// changes, to suit each game's world.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";

export type KitTheme = {
  /** Main accent: fills, sweeps, the active dot. */
  accent: string;
  /** Lighter accent: chips that are on, the top of fills. */
  accentHi: string;
  /** Text on accentHi / accent fills. */
  onAccent: string;
  /** Knob shading, light to deep. */
  knob: [string, string, string];
  /** Deep backdrop behind overlays (rotate, calibrate, pause scrim). */
  deep: string;
  /** Scrim tint over the blurred game in the pause menu. */
  scrim: string;
  /** Glass fill. Bright worlds (Land, Air) use a smoky fill so white
   *  text stays readable over sky and grass; dark worlds keep the
   *  approved rgba(255,255,255,.08). */
  glass: string;
};

/** Shared by every theme. */
export const K = {
  amber: "#ffc247",
  coral: "#ff6b6b",
  ink: "#f2fffd",
  mute: "rgba(225,238,245,0.66)",
  glass: "rgba(255,255,255,0.08)",
  edge: "rgba(255,255,255,0.18)",
  glassHi: "rgba(255,255,255,0.2)",
  onAmber: "#2a1d00",
};

export const THEMES = {
  underwater: {
    accent: "#1ec9b4",
    accentHi: "#8ff5e6",
    onAccent: "#02262a",
    knob: ["#ffffff", "#b9fbf2", "#1ec9b4"],
    deep: "#021a26",
    scrim: "rgba(4,20,31,0.62)",
    glass: "rgba(255,255,255,0.08)",
  },
  space: {
    accent: "#7b61ff",
    accentHi: "#c3b6ff",
    onAccent: "#140a3d",
    knob: ["#ffffff", "#d8cfff", "#7b61ff"],
    deep: "#070b24",
    scrim: "rgba(7,9,36,0.64)",
    glass: "rgba(255,255,255,0.08)",
  },
  land: {
    accent: "#ff5a3c",
    accentHi: "#ffb59f",
    onAccent: "#3a0d02",
    knob: ["#ffffff", "#ffd2c4", "#ff5a3c"],
    deep: "#10161d",
    scrim: "rgba(12,16,22,0.62)",
    glass: "rgba(16,22,30,0.34)",
  },
  air: {
    accent: "#2f9bff",
    accentHi: "#a8d8ff",
    onAccent: "#04213d",
    knob: ["#ffffff", "#cfe9ff", "#2f9bff"],
    deep: "#0a1a2c",
    scrim: "rgba(8,22,40,0.6)",
    glass: "rgba(12,30,52,0.3)",
  },
} satisfies Record<string, KitTheme>;

// ---------------------------------------------------------------- sound prefs
// Mute + 5-step volume, remembered per game, shown in every pause menu.
export type SoundPrefs = { muted: boolean; volume: number };
export type SoundStore = {
  get: () => SoundPrefs;
  set: (next: SoundPrefs) => void;
  use: () => SoundPrefs;
  /** 0 when muted, else the volume (0..1). */
  master: () => number;
  subscribe: (l: () => void) => () => void;
};

export function createSoundStore(key: string): SoundStore {
  let prefs: SoundPrefs = { muted: false, volume: 0.8 };
  const listeners = new Set<() => void>();
  let loaded = false;
  const subscribe = (l: () => void) => {
    listeners.add(l);
    load();
    return () => {
      listeners.delete(l);
    };
  };
  const apply = (next: SoundPrefs, save: boolean) => {
    prefs = { muted: !!next.muted, volume: Math.max(0, Math.min(1, next.volume)) };
    if (save) AsyncStorage.setItem(key, JSON.stringify(prefs)).catch(() => {});
    listeners.forEach((l) => l());
  };
  function load() {
    if (loaded) return;
    loaded = true;
    AsyncStorage.getItem(key)
      .then((v) => {
        if (v) apply({ ...prefs, ...(JSON.parse(v) as Partial<SoundPrefs>) }, false);
      })
      .catch(() => {});
  }
  return {
    get: () => {
      load();
      return prefs;
    },
    set: (next) => apply(next, true),
    use: () => useSyncExternalStore(subscribe, () => prefs, () => prefs),
    master: () => {
      load();
      return prefs.muted ? 0 : prefs.volume;
    },
    subscribe,
  };
}
