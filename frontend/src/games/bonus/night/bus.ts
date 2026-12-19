// BABY BASHA GERM — the line between the night-house scene, the
// console and the sound.
// -----------------------------------------------------------------
// Same idea as Innards' and High Seas' bus: the scene (a WebView
// running ./scene.html) posts readouts and moments; the console turns
// them into HUD text, sound and haptics. Stick and wind-up input is a
// plain shared object the sound mixer can read every tick.

import { useSyncExternalStore } from "react";

export type BBGPhase = "intro" | "play" | "clear" | "ending";

/** One monitor blip: x, y in -1..1 (BB at the centre) and kind:
 *  0 germ, 1 star sticker, 2 boss, 3 germ out of range (on the rim). */
export type Blip = [number, number, number];

export type BBGBoss = { name: string; hp: number; max: number; shield: number };

export type BBGTelemetry = {
  phase: BBGPhase;
  /** 0..1 how clean the room is (boss: 1 - hp / max). */
  clean: number;
  /** Germs left to clear (0 on boss levels). */
  left: number;
  combo: number;
  /** Combo that starts a Naptime Rush (8, or 6 against Lord Influenza). */
  need: number;
  /** 0..1 time left on the combo window. */
  comboT: number;
  /** 0..100 the Shhh meter. */
  shhh: number;
  /** 0..1 how close sunrise is (Backyard). */
  dawn: number;
  outdoor: boolean;
  stars: number;
  starsTotal: number;
  /** Seconds left in a Naptime Rush. */
  rush: number;
  blips: Blip[];
  boss: BBGBoss | null;
  /** 0 none · 4 light coming on · 3..1 countdown · -1 caught · -2 safe. */
  freeze: number;
  /** Standing in a puddle. */
  wet: boolean;
  /** In a zone that hides noise (the fridge hum). */
  hidden: boolean;
  /** Top chip during intros, e.g. "NIGHT WATCH · 02:14". */
  chip: string | null;
  caption: string;
};

const EMPTY: BBGTelemetry = {
  phase: "intro",
  clean: 0,
  left: 0,
  combo: 0,
  need: 8,
  comboT: 0,
  shhh: 0,
  dawn: 0,
  outdoor: false,
  stars: 0,
  starsTotal: 12,
  rush: 0,
  blips: [],
  boss: null,
  freeze: 0,
  wet: false,
  hidden: false,
  chip: null,
  caption: "",
};

let current: BBGTelemetry = EMPTY;
const listeners = new Set<() => void>();

function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b))
    return JSON.stringify(a) === JSON.stringify(b);
  if (a && b && typeof a === "object" && typeof b === "object")
    return JSON.stringify(a) === JSON.stringify(b);
  return false;
}

export function publishBBG(next: Partial<BBGTelemetry>) {
  let changed = false;
  for (const k of Object.keys(next) as (keyof BBGTelemetry)[]) {
    if (!same(next[k], current[k])) {
      changed = true;
      break;
    }
  }
  if (!changed) return;
  current = { ...current, ...next };
  listeners.forEach((l) => l());
}

export function resetBBG() {
  current = EMPTY;
  listeners.forEach((l) => l());
}

export function readBBG(): BBGTelemetry {
  return current;
}

export function useBBGTelemetry(): BBGTelemetry {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => current,
    () => current,
  );
}

// ---------------------------------------------------------------- input
/** x, y -1..1 (the Toddle stick: up climbs or hops, down crawls),
 *  wind 0..1 (the Wind-up slider). */
export type BBGInput = { x: number; y: number; wind: number };
const input: BBGInput = { x: 0, y: 0, wind: 0 };
export function readBBGInput(): BBGInput {
  return input;
}
export function writeBBGInput(p: Partial<BBGInput>) {
  Object.assign(input, p);
}
export function resetBBGInput() {
  input.x = 0;
  input.y = 0;
  input.wind = 0;
}

// ---------------------------------------------------------------- events
// Moments the console turns into sound and haptics. The scene's names
// pass straight through (see scene.html, ev()).
export type BBGEvent = string;
const eventListeners = new Set<(e: BBGEvent, v?: number | string) => void>();
export function bbgEvent(e: BBGEvent, v?: number | string) {
  eventListeners.forEach((l) => l(e, v));
}
export function onBBGEvent(
  l: (e: BBGEvent, v?: number | string) => void,
): () => void {
  eventListeners.add(l);
  return () => {
    eventListeners.delete(l);
  };
}
