// A soft veil that hides the re-layout while the phone turns.
// -----------------------------------------------------------------
// The trouble with reacting to a rotation is that by the time
// JavaScript hears about it, the native side has already laid the
// page out at the new size for a frame or two, so people see the
// wheel and cards rearrange. So the veil does not wait to be told:
//
// 1. It watches the accelerometer (native only, ten times a second).
//    When the phone is clearly being tipped into the other
//    orientation, the veil rises in the page's own ground colour
//    BEFORE the system turns the screen. If the system never turns
//    (rotation lock, a half tip), the veil sinks again.
// 2. When the size really changes it stays up (and rises at once if
//    the tip was missed) until the page says its layout is settled
//    (`settled`), plus a short beat for the last nudges.
// 3. Only then does it dissolve, so the page appears already in its
//    final shape.

import { Accelerometer } from "expo-sensors";
import { useEffect, useRef, useState } from "react";
import {
  Animated,
  Dimensions,
  Easing,
  Platform,
  type ScaledSize,
  StyleSheet,
} from "react-native";

const RISE_MS = 140;
const SETTLE_MS = 260;
const FADE_MS = 300;
const NO_TURN_MS = 700;
const MAX_HOLD_MS = 1200;

function isLand(d: { width: number; height: number }) {
  return d.width > d.height;
}

export function RotationVeil({
  color,
  settled = true,
}: {
  color: string;
  /** False while the page is still re-measuring after a size change. */
  settled?: boolean;
}) {
  const [o] = useState(() => new Animated.Value(0));
  // Read inside the listeners below, never during render.
  const settledRef = useRef(settled);
  useEffect(() => {
    settledRef.current = settled;
  }, [settled]);

  useEffect(() => {
    let land = isLand(Dimensions.get("window"));
    let up = false;
    let turning = false;
    let changedAt = 0;
    let noTurn: ReturnType<typeof setTimeout> | null = null;
    let poll: ReturnType<typeof setInterval> | null = null;
    let streak = 0;
    // Set when a tip did not turn the screen (rotation lock): no more
    // predictions until the phone is held upright for the page again.
    let muted = false;

    const rise = (ms: number) => {
      if (up) return;
      up = true;
      o.stopAnimation();
      if (ms <= 0) o.setValue(1);
      else
        Animated.timing(o, {
          toValue: 1,
          duration: ms,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }).start();
    };
    const sink = () => {
      if (!up) return;
      up = false;
      turning = false;
      o.stopAnimation();
      Animated.timing(o, {
        toValue: 0,
        duration: FADE_MS,
        easing: Easing.inOut(Easing.quad),
        useNativeDriver: true,
      }).start();
    };
    const clearNoTurn = () => {
      if (noTurn) clearTimeout(noTurn);
      noTurn = null;
    };

    // Wait for the page to settle after the last size event, then go.
    const waitToSink = () => {
      if (poll) clearInterval(poll);
      poll = setInterval(() => {
        const since = Date.now() - changedAt;
        if (since < SETTLE_MS) return;
        if (settledRef.current || since > MAX_HOLD_MS) {
          if (poll) clearInterval(poll);
          poll = null;
          sink();
        }
      }, 40);
    };

    const dimSub = Dimensions.addEventListener(
      "change",
      ({ window }: { window: ScaledSize }) => {
        const now = isLand(window);
        if (now === land && !turning) return;
        land = now;
        turning = true;
        clearNoTurn();
        rise(0);
        changedAt = Date.now();
        waitToSink();
      },
    );

    // Predict the turn from gravity, before the system rotates.
    let accSub: { remove: () => void } | null = null;
    if (Platform.OS !== "web") {
      try {
        Accelerometer.setUpdateInterval(100);
        accSub = Accelerometer.addListener(({ x, y }) => {
          const ax = Math.abs(x);
          const ay = Math.abs(y);
          const wantsLand = ax > 0.62 && ax > ay + 0.3;
          const wantsPort = ay > 0.62 && ay > ax + 0.3;
          const tipping = (wantsLand && !land) || (wantsPort && land);
          streak = tipping ? streak + 1 : 0;
          if (!tipping) muted = false;
          if (streak >= 2 && !up && !turning && !muted) {
            rise(RISE_MS);
            clearNoTurn();
            // The screen did not follow (rotation lock): show the page again.
            noTurn = setTimeout(() => {
              if (!turning) {
                muted = true;
                sink();
              }
            }, NO_TURN_MS);
          }
        });
      } catch {
        accSub = null;
      }
    }

    return () => {
      dimSub.remove();
      accSub?.remove();
      clearNoTurn();
      if (poll) clearInterval(poll);
    };
  }, [o]);

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        { backgroundColor: color, opacity: o, zIndex: 50 },
      ]}
    />
  );
}
