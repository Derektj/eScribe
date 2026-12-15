// SALIHUB living heroes — phone tilt.
// -----------------------------------------------------------------
// Turns the phone's left/right tilt (roll) and forward/back tip
// (pitch) into smoothed -1..1 values the scenes react to. The first reading after the screen
// gains focus becomes "level", so it works however the phone is
// being held. Off when inactive, when Reduce Motion is on, or when
// the device has no motion sensor (e.g. most desktop browsers).

import { DeviceMotion } from "expo-sensors";
import { useEffect, useRef, useState } from "react";
import { Animated } from "react-native";

import { useReduceMotion } from "./motion";

// Radians of tilt that give a full reaction.
const FULL_ROLL = 0.55;
const FULL_PITCH = 0.45;
// Low-pass factor per reading; lower is smoother.
const SMOOTH = 0.16;

export type Tilt = {
  /** Left (-1) to right (+1). */
  roll: Animated.Value;
  /** Top edge tipped toward you (-1) to tipped away / down (+1). */
  pitch: Animated.Value;
};

// A deliberate tilt: the value passes TRIGGER, and must come back
// inside REARM before the same direction can fire again. MIN_GAP
// keeps a shaky hand from machine-gunning the cue.
const TRIGGER = 0.55;
const REARM = 0.22;
const MIN_GAP_MS = 450;

export type TiltCue = {
  axis: "roll" | "pitch";
  /** Only react to one direction (e.g. Space: tipping down only). */
  only?: -1 | 1;
  onTip: (dir: -1 | 1) => void;
};

export function useTilt(active: boolean, cue?: TiltCue): Tilt {
  const cueRef = useRef(cue);
  useEffect(() => {
    cueRef.current = cue;
  });
  const [roll] = useState(() => new Animated.Value(0));
  const [pitch] = useState(() => new Animated.Value(0));
  const reduce = useReduceMotion();
  const on = active && !reduce;
  useEffect(() => {
    if (!on) {
      roll.setValue(0);
      pitch.setValue(0);
      return undefined;
    }
    let sub: { remove: () => void } | null = null;
    let cancelled = false;
    let baseG: number | null = null;
    let baseB: number | null = null;
    let r = 0;
    let p = 0;
    let armed = true;
    let lastFire = 0;
    DeviceMotion.isAvailableAsync()
      .then((ok) => {
        if (!ok || cancelled) return;
        DeviceMotion.setUpdateInterval(33);
        sub = DeviceMotion.addListener((m) => {
          const g = m.rotation?.gamma;
          const b = m.rotation?.beta;
          if (typeof g !== "number" || typeof b !== "number") return;
          if (Number.isNaN(g) || Number.isNaN(b)) return;
          if (baseG === null) baseG = g;
          if (baseB === null) baseB = b;
          const tr = Math.max(-1, Math.min(1, (g - baseG) / FULL_ROLL));
          const tp = Math.max(-1, Math.min(1, (baseB - b) / FULL_PITCH));
          const nr = r + (tr - r) * SMOOTH;
          const np = p + (tp - p) * SMOOTH;
          // Skip imperceptible changes so the bridge stays quiet.
          if (Math.abs(nr - r) > 0.002) roll.setValue(nr);
          if (Math.abs(np - p) > 0.002) pitch.setValue(np);
          r = nr;
          p = np;
          const c = cueRef.current;
          if (c) {
            const v = c.axis === "roll" ? nr : np;
            const mag = Math.abs(v);
            if (!armed && mag < REARM) armed = true;
            const dir: -1 | 1 = v > 0 ? 1 : -1;
            const now = Date.now();
            if (
              armed &&
              mag > TRIGGER &&
              (!c.only || c.only === dir) &&
              now - lastFire > MIN_GAP_MS
            ) {
              armed = false;
              lastFire = now;
              try {
                c.onTip(dir);
              } catch {
                // never fatal
              }
            }
          }
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      sub?.remove();
    };
  }, [on, roll, pitch]);
  return { roll, pitch };
}
