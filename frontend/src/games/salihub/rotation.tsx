// A soft veil that hides the re-layout while the phone turns.
// -----------------------------------------------------------------
// When the phone rotates, iOS animates the window while React Native
// lays the page out again (sometimes twice, as the size settles), so
// cards visibly jump and resize. The veil covers the page in its own
// ground colour the moment the orientation flips, waits for the size
// to stop changing, then fades away. The turn reads as one calm
// dissolve instead of a shake.

import { useEffect, useState } from "react";
import { Animated, Dimensions, type ScaledSize, StyleSheet } from "react-native";

const SETTLE_MS = 220;
const FADE_MS = 320;

export function RotationVeil({ color }: { color: string }) {
  const [o] = useState(() => new Animated.Value(0));
  useEffect(() => {
    let land = (() => {
      const d = Dimensions.get("window");
      return d.width > d.height;
    })();
    let timer: ReturnType<typeof setTimeout> | null = null;
    let busy = false;
    const sub = Dimensions.addEventListener("change", ({ window }: { window: ScaledSize }) => {
      const now = window.width > window.height;
      if (now === land && !busy) return;
      land = now;
      busy = true;
      o.stopAnimation();
      o.setValue(1);
      if (timer) clearTimeout(timer);
      // Restart the wait on every size event until they stop.
      timer = setTimeout(() => {
        Animated.timing(o, {
          toValue: 0,
          duration: FADE_MS,
          useNativeDriver: true,
        }).start(() => {
          busy = false;
        });
      }, SETTLE_MS);
    });
    return () => {
      sub.remove();
      if (timer) clearTimeout(timer);
    };
  }, [o]);
  return (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { backgroundColor: color, opacity: o, zIndex: 50 }]}
    />
  );
}
