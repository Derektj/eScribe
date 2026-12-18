// INNARDS — the line between the scene, the console and the sound.
// -----------------------------------------------------------------
// Same idea as Air's and Land's buses: the scene (a WebView running
// ./scene.html) posts readouts and moments; the console turns them
// into HUD text, sound and haptics. Pilot input is a plain shared
// object the sound mixer can read every tick without React.

import { useSyncExternalStore } from "react";

export type InnardsPhase = "intro" | "play";

export type InnardsTelemetry = {
  phase: InnardsPhase;
  /** cm to the next chamber. */
  dist: number;
  /** 0..1 through the current level. */
  progress: number;
  /** cm travelled in this level. */
  travel: number;
  /** 0..1 share of top speed. */
  speed: number;
  /** 0..1 how close the nearest pathogen is to the capsule. */
  near: number;
  /** Narration line above the stats. */
  caption: string;
  speaker: string;
};

const EMPTY: InnardsTelemetry = {
  phase: "intro",
  dist: 400,
  progress: 0,
  travel: 0,
  speed: 0,
  near: 0,
  caption: "",
  speaker: "",
};

let current: InnardsTelemetry = EMPTY;
const listeners = new Set<() => void>();

export function publishInnards(next: Partial<InnardsTelemetry>) {
  const merged = { ...current, ...next };
  const changed = (Object.keys(merged) as (keyof InnardsTelemetry)[]).some(
    (k) => merged[k] !== current[k],
  );
  if (!changed) return;
  current = merged;
  listeners.forEach((l) => l());
}

export function resetInnards() {
  current = EMPTY;
  listeners.forEach((l) => l());
}

export function readInnards(): InnardsTelemetry {
  return current;
}

export function useInnardsTelemetry(): InnardsTelemetry {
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
export type InnardsInput = { x: number; y: number; thr: number; rev: boolean };
const input: InnardsInput = { x: 0, y: 0, thr: 0.3, rev: false };
export function readInnardsInput(): InnardsInput {
  return input;
}
export function writeInnardsInput(p: Partial<InnardsInput>) {
  Object.assign(input, p);
}
export function resetInnardsInput() {
  input.x = 0;
  input.y = 0;
  input.thr = 0.3;
  input.rev = false;
}

// ---------------------------------------------------------------- events
// Moments the console turns into sound and haptics.
export type InnardsEvent =
  | "beep"
  | "open"
  | "place"
  | "gulp"
  | "collect"
  | "hit"
  | "chamber"
  | "rev";
const eventListeners = new Set<(e: InnardsEvent) => void>();
export function innardsEvent(e: InnardsEvent) {
  eventListeners.forEach((l) => l(e));
}
export function onInnardsEvent(l: (e: InnardsEvent) => void): () => void {
  eventListeners.add(l);
  return () => {
    eventListeners.delete(l);
  };
}
