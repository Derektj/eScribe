// LAND — the line between the race and its HUD.
// -----------------------------------------------------------------
// Same idea as Space's bus: the game (land-canvas) keeps all of its
// logic and publishes a few readouts here; the HUD reads them with
// `useLandTelemetry()`. Driver input (wheel, pedals, boost) goes the
// other way through a plain shared object that the game loop reads
// every frame, so steering never waits for React.

import { useSyncExternalStore } from "react";

export type LandTelemetry = {
  /** Objective line, e.g. "Reach the checkpoint". */
  line: string;
  /** Metres to the next checkpoint, or null when there is none. */
  dist: number | null;
  /** Seconds left (prep roll), or null. */
  secs: number | null;
  /** "LAP 4 / 21" style tag, or "" before the race. */
  lap: string;
  /** 0..1 progress through the current level. */
  progress: number;
  /** Speed shown to the driver (km/h, negative = reversing). */
  kmh: number;
  /** 0..1 race fuel (display: burns with race distance). */
  fuel: number;
  /** 1..8, 0 = neutral, -1 = reverse. */
  gear: number;
  /** True while the car rolls backwards. */
  reversing: boolean;
  /** True when Boost can do anything right now (not on the grid). */
  boostable: boolean;
  /** Camera: chase (car visible) or cockpit. */
  cockpit: boolean;
  /** Race position, e.g. "P4 / 12", or "" when there is none. */
  pos: string;
  /** 0..1 car damage. */
  damage: number;
  /** The race has ended (finish, wreck or Round clear): engine off. */
  over: boolean;
};

const EMPTY: LandTelemetry = {
  line: "",
  dist: null,
  secs: null,
  lap: "",
  progress: 0,
  kmh: 0,
  fuel: 1,
  gear: 0,
  reversing: false,
  boostable: false,
  cockpit: false,
  pos: "",
  damage: 0,
  over: false,
};

let current: LandTelemetry = EMPTY;
const listeners = new Set<() => void>();

/** Called by the game. Only notifies when something visible changed. */
export function publishLand(next: Partial<LandTelemetry>) {
  const merged = { ...current, ...next };
  const changed = (Object.keys(merged) as (keyof LandTelemetry)[]).some(
    (k) => merged[k] !== current[k],
  );
  if (!changed) return;
  current = merged;
  listeners.forEach((l) => l());
}

export function resetLand() {
  current = EMPTY;
  listeners.forEach((l) => l());
}

export function useLandTelemetry(): LandTelemetry {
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
// Written by the HUD (wheel, tilt, pedals), read by the game loop.
export type LandInput = {
  /** -1 full left … 1 full right. */
  steer: number;
  /** Gas pedal held. */
  gas: boolean;
  /** Brake pedal held. */
  brake: boolean;
  /** Boost burning right now. */
  boost: boolean;
};
const input: LandInput = { steer: 0, gas: false, brake: false, boost: false };

export function setSteer(v: number) {
  input.steer = Math.max(-1, Math.min(1, v));
}
export function setPedal(p: "gas" | "brake", down: boolean) {
  input[p] = down;
}
export function setBoost(on: boolean) {
  input.boost = on;
}
export function readLandInput(): LandInput {
  return input;
}
export function resetLandInput() {
  input.steer = 0;
  input.gas = false;
  input.brake = false;
  input.boost = false;
}

// Fast readout for the engine sound and shift lights: updated every
// frame by the game, polled by the HUD, never re-renders anything.
const live = { speed: 0, rpm: 0, gear: 0 };
export function setLive(speed: number, rpm: number, gear: number) {
  live.speed = speed;
  live.rpm = rpm;
  live.gear = gear;
}
export function readLive() {
  return live;
}

// ---------------------------------------------------------------- events
// Moments the HUD turns into sound and haptics.
export type LandEvent =
  | "upshift"
  | "downshift"
  | "lap"
  | "crash"
  | "bump"
  | "red"
  | "green"
  | "kerb"
  | "level";
const eventListeners = new Set<(e: LandEvent) => void>();
export function landEvent(e: LandEvent) {
  eventListeners.forEach((l) => l(e));
}
export function onLandEvent(l: (e: LandEvent) => void): () => void {
  eventListeners.add(l);
  return () => {
    eventListeners.delete(l);
  };
}

// HUD -> game actions.
type Action = "camera";
const actionListeners = new Set<(a: Action) => void>();
export function sendLandAction(a: Action) {
  actionListeners.forEach((l) => l(a));
}
export function onLandAction(l: (a: Action) => void): () => void {
  actionListeners.add(l);
  return () => {
    actionListeners.delete(l);
  };
}

// ---------------------------------------------------------------- gears
// Eight-speed box like a modern F1 car. Speed is the game's 0..1.25
// (1.25 with Boost). Lower gears are shorter.
const EDGES = [0, 0.08, 0.17, 0.28, 0.4, 0.53, 0.67, 0.82, 1.0];
export function gearFor(speed: number): { gear: number; rpm: number } {
  const s = Math.abs(speed);
  if (s < 0.01) return { gear: 0, rpm: 0.18 };
  if (speed < 0) return { gear: -1, rpm: 0.3 + Math.min(0.5, s * 3) };
  for (let g = 1; g <= 8; g++) {
    const lo = EDGES[g - 1];
    const hi = g === 8 ? 1.25 : EDGES[g];
    if (s < hi || g === 8) {
      const u = Math.max(0, Math.min(1, (s - lo) / (hi - lo)));
      return { gear: g, rpm: 0.42 + 0.58 * u };
    }
  }
  return { gear: 8, rpm: 1 };
}

/** Game speed (0..1.25) to km/h on the readout. */
export function kmhFor(speed: number) {
  return Math.round(speed * 330);
}
