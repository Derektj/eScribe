// HIGH SEAS — the line between the race scene, the console and the sound.
// -----------------------------------------------------------------
// Same idea as Innards' bus: the scene (a WebView running
// ./scene.html) posts readouts and moments; the console turns them
// into HUD text, sound and haptics. Helm input is a plain shared
// object the sound mixer can read every tick without React.

import { useSyncExternalStore } from "react";

export type SeasPhase = "rules" | "count" | "race" | "done";

/** One sonar blip: x, y in -1..1 (boat at the centre, ahead is up) and
 *  the gate's result (0 pending, 1 passed, 2 missed). */
export type Blip = [number, number, number];

export type SeasTelemetry = {
  phase: SeasPhase;
  knots: number;
  lapTime: number;
  /** Mark (0..3) of the next gate, -1 when none. */
  cur: number;
  blips: Blip[];
  /** 0..1 full-throttle push. */
  boost: number;
  /** Race level 1..3 (time of day): the sound adds rain on 3. */
  level: number;
};

const EMPTY: SeasTelemetry = { phase: "rules", knots: 0, lapTime: 0, cur: 0, blips: [], boost: 0, level: 1 };

let current: SeasTelemetry = EMPTY;
const listeners = new Set<() => void>();

export function publishSeas(next: Partial<SeasTelemetry>) {
  let changed = false;
  for (const k of Object.keys(next) as (keyof SeasTelemetry)[]) {
    if (next[k] !== current[k]) {
      changed = true;
      break;
    }
  }
  if (!changed) return;
  current = { ...current, ...next };
  listeners.forEach((l) => l());
}

export function resetSeas() {
  current = EMPTY;
  listeners.forEach((l) => l());
}

export function readSeas(): SeasTelemetry {
  return current;
}

export function useSeasTelemetry(): SeasTelemetry {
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
/** steer -1..1 (wheel ±100°), thr 0..1. */
export type SeasInput = { steer: number; thr: number; rev: boolean };
const input: SeasInput = { steer: 0, thr: 0, rev: false };
export function readSeasInput(): SeasInput {
  return input;
}
export function writeSeasInput(p: Partial<SeasInput>) {
  Object.assign(input, p);
}
export function resetSeasInput() {
  input.steer = 0;
  input.thr = 0;
  input.rev = false;
}

// ---------------------------------------------------------------- events
// Moments the console turns into sound and haptics.
export type SeasEvent = "light" | "go" | "gate" | "miss" | "lap" | "finish" | "splash" | "thunder" | "rev";
const eventListeners = new Set<(e: SeasEvent, v?: number) => void>();
export function seasEvent(e: SeasEvent, v?: number) {
  eventListeners.forEach((l) => l(e, v));
}
export function onSeasEvent(l: (e: SeasEvent, v?: number) => void): () => void {
  eventListeners.add(l);
  return () => {
    eventListeners.delete(l);
  };
}
