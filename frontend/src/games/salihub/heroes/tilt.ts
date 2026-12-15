// SALIHUB living heroes — phone tilt.
// -----------------------------------------------------------------
// Turns the phone's left/right tilt into a smoothed -1..1 value the
// Air scene uses to bank the jet. The first reading after the screen
// gains focus becomes "level", so it works however the phone is
// being held. Off when inactive, when Reduce Motion is on, or when
// the device has no motion sensor (e.g. most desktop browsers).

import { DeviceMotion } from "expo-sensors";
import { useEffect, useState } from "react";
import { Animated } from "react-native";

import { useReduceMotion } from "./motion";

// Radians of tilt that give a full bank.
const FULL_TILT = 0.55;
// Low-pass factor per reading; lower is smoother.
const SMOOTH = 0.16;

export function useTilt(active: boolean): Animated.Value {
  const [v] = useState(() => new Animated.Value(0));
  const reduce = useReduceMotion();
  const on = active && !reduce;
  useEffect(() => {
    if (!on) {
      v.setValue(0);
      return undefined;
    }
    let sub: { remove: () => void } | null = null;
    let cancelled = false;
    let base: number | null = null;
    let smooth = 0;
    DeviceMotion.isAvailableAsync()
      .then((ok) => {
        if (!ok || cancelled) return;
        DeviceMotion.setUpdateInterval(33);
        sub = DeviceMotion.addListener((m) => {
          const g = m.rotation?.gamma;
          if (typeof g !== "number" || Number.isNaN(g)) return;
          if (base === null) base = g;
          const target = Math.max(-1, Math.min(1, (g - base) / FULL_TILT));
          smooth += (target - smooth) * SMOOTH;
          v.setValue(smooth);
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
      sub?.remove();
    };
  }, [on, v]);
  return v;
}
