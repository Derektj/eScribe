// SPACE — the line between the game and its HUD.
// -----------------------------------------------------------------
// The game (space-canvas) keeps all of its logic. It publishes a few
// readouts here (mission line, countdown, altitude, O2, whether Earth
// can be locked) a few times a second, and listens for the one action
// only the HUD can trigger (Lock Earth). The HUD reads the readouts
// with `useSpaceTelemetry()`.

import { useSyncExternalStore } from "react";

export type SpaceTelemetry = {
  /** Short mission line, e.g. "Dodge the satellites". */
  line: string;
  /** Seconds left on the current objective, or null for none. */
  secs: number | null;
  /** True when the countdown is urgent (amber). */
  urgent: boolean;
  /** Altitude in km. */
  alt: number;
  /** Oxygen 0..1. */
  o2: number;
  /** Lock Earth is available right now. */
  lockOpen: boolean;
  /** 0..1 progress through the current level. */
  progress: number;
};

const EMPTY: SpaceTelemetry = {
  line: "",
  secs: null,
  urgent: false,
  alt: 400,
  o2: 1,
  lockOpen: false,
  progress: 0,
};

let current: SpaceTelemetry = EMPTY;
const listeners = new Set<() => void>();

/** Called by the game. Only notifies when something visible changed. */
export function publishTelemetry(next: Partial<SpaceTelemetry>) {
  const merged = { ...current, ...next };
  const changed = (Object.keys(merged) as (keyof SpaceTelemetry)[]).some(
    (k) => merged[k] !== current[k],
  );
  if (!changed) return;
  current = merged;
  listeners.forEach((l) => l());
}

export function resetTelemetry() {
  current = EMPTY;
  listeners.forEach((l) => l());
}

export function useSpaceTelemetry(): SpaceTelemetry {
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

// ---- HUD -> game actions
type Action = "lockEarth";
const actionListeners = new Set<(a: Action) => void>();
export function sendAction(a: Action) {
  actionListeners.forEach((l) => l(a));
}
export function onAction(l: (a: Action) => void): () => void {
  actionListeners.add(l);
  return () => {
    actionListeners.delete(l);
  };
}

// ---------------------------------------------------------------- stick
// Pitch and bank change up to 60 times a second. They go straight to
// the game loop through this shared object, so steering never makes
// React re-render the screen (that is what made the rocket stutter).
const stick = { pitch: 0, bank: 0 };

/** Called by the HUD (pad or tilt). Values are -1..1. */
export function setStick(pitch: number, bank: number) {
  stick.pitch = pitch;
  stick.bank = bank;
}

/** Read by the game loop every frame. */
export function readStick(): { pitch: number; bank: number } {
  return stick;
}
