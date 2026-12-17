// AIR — the line between the flight, the takeoff and the HUD.
// -----------------------------------------------------------------
// Same idea as Land's bus. The game (air-canvas) and the takeoff
// scene publish a few readouts here; the HUD reads them with
// `useAirTelemetry()`. Pilot input (stick, throttle) goes the other
// way through a plain shared object read every frame, so the jet
// answers the thumb without waiting for React.

import { useSyncExternalStore } from "react";

export type AirTelemetry = {
  /** Objective line, e.g. "Climb out · HDG 270°". */
  line: string;
  /** Second line under the objective (takeoff instructions). */
  hint: string;
  /** "TOWER" style speaker for the line, or "". */
  speaker: string;
  /** 0..1 progress through the current level. */
  progress: number;
  /** Indicated airspeed, knots. */
  kt: number;
  /** Altitude, feet. */
  ft: number;
  /** Heading, degrees. */
  hdg: number;
  /** Climbing (1), level (0) or descending (-1). */
  vs: number;
  /** Camera: chase (jet visible) or cockpit. */
  cockpit: boolean;
  /** Takeoff stage the HUD reacts to (prompts, glows). */
  cue: "" | "throttle" | "rotate";
};

const EMPTY: AirTelemetry = {
  line: "",
  hint: "",
  speaker: "",
  progress: 0,
  kt: 0,
  ft: 0,
  hdg: 270,
  vs: 0,
  cockpit: false,
  cue: "",
};

let current: AirTelemetry = EMPTY;
const listeners = new Set<() => void>();

/** Only notifies when something visible changed. */
export function publishAir(next: Partial<AirTelemetry>) {
  const merged = { ...current, ...next };
  const changed = (Object.keys(merged) as (keyof AirTelemetry)[]).some(
    (k) => merged[k] !== current[k],
  );
  if (!changed) return;
  current = merged;
  listeners.forEach((l) => l());
}

export function resetAir() {
  current = EMPTY;
  listeners.forEach((l) => l());
}

export function useAirTelemetry(): AirTelemetry {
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
// Written by the HUD (stick, throttle, tilt), read every frame.
export type AirInput = {
  /** −1 push (nose down) … +1 pull back (nose up). */
  pitch: number;
  /** −1 roll left … +1 roll right. */
  roll: number;
  /** 0..1 throttle lever. */
  throttle: number;
};
const input: AirInput = { pitch: 0, roll: 0, throttle: 0 };

const clamp = (v: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, v));

export function setStick(pitch: number, roll: number) {
  input.pitch = clamp(pitch, -1, 1);
  input.roll = clamp(roll, -1, 1);
}
/** Throttle changes notify the HUD lever (keyboard, takeoff hand-off). */
const throttleListeners = new Set<(v: number) => void>();
export function setThrottle(v: number, from: "hud" | "game" = "hud") {
  input.throttle = clamp(v, 0, 1);
  if (from === "game") throttleListeners.forEach((l) => l(input.throttle));
}
export function onThrottleSet(l: (v: number) => void): () => void {
  throttleListeners.add(l);
  return () => {
    throttleListeners.delete(l);
  };
}
export function readAirInput(): AirInput {
  return input;
}
export function resetAirInput() {
  input.pitch = 0;
  input.roll = 0;
  input.throttle = 0;
}

// Fast readout for the engine sound and the jet's own look: updated
// every frame by whichever scene is flying, never re-renders.
const live = { thrust: 0, speed: 0, ground: true, airport: 1 };
/** `airport` 1 on the apron .. 0 once the airport is far below. */
export function setAirLive(thrust: number, speed: number, ground: boolean, airport = 0) {
  live.thrust = thrust;
  live.speed = speed;
  live.ground = ground;
  live.airport = airport;
}
export function readAirLive() {
  return live;
}

// ---------------------------------------------------------------- phase
// "takeoff" while the airport scene flies, "flight" once the levels
// run. The game holds still until the hand-off.
export type AirPhase = "brief" | "takeoff" | "flight";
let phase: AirPhase = "brief";
const phaseListeners = new Set<() => void>();
export function setAirPhase(p: AirPhase) {
  if (phase === p) return;
  phase = p;
  phaseListeners.forEach((l) => l());
}
export function airPhase(): AirPhase {
  return phase;
}
export function useAirPhase(): AirPhase {
  return useSyncExternalStore(
    (l) => {
      phaseListeners.add(l);
      return () => {
        phaseListeners.delete(l);
      };
    },
    () => phase,
    () => phase,
  );
}

// ---------------------------------------------------------------- events
// Moments the HUD turns into sound and haptics (never continuous).
export type AirEvent =
  | "clearance"
  | "brakes"
  | "v1"
  | "rotate"
  | "liftoff"
  | "gear"
  | "clouds"
  | "handoff"
  | "hit"
  | "level"
  | "warn";
const eventListeners = new Set<(e: AirEvent) => void>();
export function airEvent(e: AirEvent) {
  eventListeners.forEach((l) => l(e));
}
export function onAirEvent(l: (e: AirEvent) => void): () => void {
  eventListeners.add(l);
  return () => {
    eventListeners.delete(l);
  };
}

// HUD -> game actions.
type Action = "camera" | "level" | "skip";
const actionListeners = new Set<(a: Action) => void>();
export function sendAirAction(a: Action) {
  actionListeners.forEach((l) => l(a));
}
export function onAirAction(l: (a: Action) => void): () => void {
  actionListeners.add(l);
  return () => {
    actionListeners.delete(l);
  };
}

/** How far the cloud deck has rolled toward the camera. The takeoff
 *  writes it every frame; the flight carries on from that value, so
 *  the deck never jumps during the hand-off. */
let skyTravel = 0;
export function setSkyTravel(v: number) {
  skyTravel = v;
}
export function readSkyTravel() {
  return skyTravel;
}

/** Same size for the jet in the takeoff and in flight, so the
 *  hand-off never jumps. Width in px for a landscape screen. */
export function jetWidth(w: number, h: number) {
  return Math.round(Math.max(150, Math.min(w * 0.27, h * 0.62, 300)));
}
