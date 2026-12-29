// UNDERWATER — the line between the dive scene, the console and the sound.
// -----------------------------------------------------------------
// Same idea as High Seas' and Innards' buses: the scene (a WebView
// running ./scene.html) posts readouts and moments; the console turns
// them into HUD text, sound and haptics. Pilot input is a plain shared
// object the sound mixer can read every tick without React.

import { useSyncExternalStore } from "react";

export type DivePhase = "launch" | "dive" | "done";

/** One sonar blip: x, y in -1..1 (sub at the centre, ahead is up) and
 *  its kind (1 pearl, 2 hazard, 3 air, 4 goal). */
export type Blip = [number, number, number];

export type DiveTelemetry = {
  phase: DivePhase;
  /** metres below the surface */
  depth: number;
  o2: number;
  hull: number;
  /** metres to this level's goal */
  dist: number;
  /** 0..1 through the level */
  prog: number;
  /** metres a second */
  speed: number;
  blips: Blip[];
};

const EMPTY: DiveTelemetry = { phase: "launch", depth: 0, o2: 100, hull: 100, dist: 0, prog: 0, speed: 0, blips: [] };

let current: DiveTelemetry = EMPTY;
const listeners = new Set<() => void>();

export function publishDive(next: Partial<DiveTelemetry>) {
  let changed = false;
  for (const k of Object.keys(next) as (keyof DiveTelemetry)[]) {
    if (next[k] !== current[k]) {
      changed = true;
      break;
    }
  }
  if (!changed) return;
  current = { ...current, ...next };
  listeners.forEach((l) => l());
}

export function resetDive() {
  current = EMPTY;
  listeners.forEach((l) => l());
}

export function readDive(): DiveTelemetry {
  return current;
}

export function useDiveTelemetry(): DiveTelemetry {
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
/** x, y: stick -1..1 (y down is positive), thr 0..1. */
export type DiveInput = { x: number; y: number; thr: number; rev: boolean };
const input: DiveInput = { x: 0, y: 0, thr: 0.35, rev: false };
export function readDiveInput(): DiveInput {
  return input;
}
export function writeDiveInput(p: Partial<DiveInput>) {
  Object.assign(input, p);
}
export function resetDiveInput() {
  input.x = 0;
  input.y = 0;
  input.thr = 0.35;
  input.rev = false;
}

// ---------------------------------------------------------------- events
// Moments the console turns into sound and haptics.
export type DiveEvent =
  | "check"
  | "winch"
  | "splash"
  | "release"
  | "count"
  | "go"
  | "pearl"
  | "air"
  | "hit"
  | "breach"
  | "scrape"
  | "warn"
  | "goal"
  | "finish"
  | "rev"
  | "ping";
const eventListeners = new Set<(e: DiveEvent, v?: number) => void>();
export function diveEvent(e: DiveEvent, v?: number) {
  eventListeners.forEach((l) => l(e, v));
}
export function onDiveEvent(l: (e: DiveEvent, v?: number) => void): () => void {
  eventListeners.add(l);
  return () => {
    eventListeners.delete(l);
  };
}
