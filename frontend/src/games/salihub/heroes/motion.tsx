// SALIHUB living heroes — shared motion helpers.
// -----------------------------------------------------------------
// Every loop here runs on the native driver (transform + opacity
// only), so the JS thread is idle while a scene plays and the
// motion stays smooth on older phones. Loops start when `active`
// is true and stop when it turns false (the screen lost focus), and
// nothing moves at all when the phone has Reduce Motion switched on.

import {
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";

// One shared Reduce Motion subscription for every loop on screen.
let reduceNow = false;
let reduceStarted = false;
const reduceListeners = new Set<() => void>();
function startReduceWatch() {
  if (reduceStarted) return;
  reduceStarted = true;
  const set = (v: boolean) => {
    if (v === reduceNow) return;
    reduceNow = v;
    reduceListeners.forEach((l) => l());
  };
  AccessibilityInfo.isReduceMotionEnabled()
    .then(set)
    .catch(() => {});
  AccessibilityInfo.addEventListener("reduceMotionChanged", set);
}
function subscribeReduce(l: () => void) {
  startReduceWatch();
  reduceListeners.add(l);
  return () => {
    reduceListeners.delete(l);
  };
}

/** True when the OS asks for reduced motion. */
export function useReduceMotion(): boolean {
  return useSyncExternalStore(
    subscribeReduce,
    () => reduceNow,
    () => false,
  );
}

/**
 * A 0 → 1 value that repeats forever.
 * - `linear` loops jump straight back to 0 (use for things that tile
 *   seamlessly, like a scrolling road).
 * - `pingpong` loops ease 0 → 1 → 0 (use for bobbing and swaying).
 * `delay` offsets the start so several copies can run out of step.
 */
export function useLoop(
  duration: number,
  active: boolean,
  opts: {
    pingpong?: boolean;
    delay?: number;
    easing?: (t: number) => number;
  } = {},
): Animated.Value {
  const [v] = useState(() => new Animated.Value(0));
  const { pingpong = false, delay = 0, easing } = opts;
  const reduce = useReduceMotion();
  const run_ = active && !reduce;
  useEffect(() => {
    if (!run_) {
      v.stopAnimation();
      return undefined;
    }
    const ease =
      easing ?? (pingpong ? Easing.inOut(Easing.sin) : Easing.linear);
    const run = pingpong
      ? Animated.sequence([
          Animated.timing(v, {
            toValue: 1,
            duration: duration / 2,
            easing: ease,
            useNativeDriver: true,
          }),
          Animated.timing(v, {
            toValue: 0,
            duration: duration / 2,
            easing: ease,
            useNativeDriver: true,
          }),
        ])
      : // A zero-length step back to 0 closes every pass, so the loop
        // never depends on a reset between iterations.
        Animated.sequence([
          Animated.timing(v, {
            toValue: 1,
            duration,
            easing: ease,
            useNativeDriver: true,
          }),
          Animated.timing(v, {
            toValue: 0,
            duration: 0,
            useNativeDriver: true,
          }),
        ]);
    v.setValue(0);
    const loop = Animated.loop(run);
    const timer = setTimeout(() => loop.start(), delay);
    return () => {
      clearTimeout(timer);
      loop.stop();
    };
  }, [v, duration, run_, pingpong, delay, easing]);
  return v;
}

/**
 * Scrolls a horizontally tiling layer forever. `children` draws ONE
 * tile `tileW` wide; it is repeated so the strip always covers
 * `width`. direction -1 moves left (scenery behind a car heading
 * right), +1 moves right.
 */
export function Marquee({
  width,
  height,
  tileW,
  duration,
  direction = -1,
  active,
  top = 0,
  style,
  children,
}: {
  width: number;
  height: number;
  tileW: number;
  duration: number;
  direction?: -1 | 1;
  active: boolean;
  top?: number;
  style?: StyleProp<ViewStyle>;
  children: (key: number) => ReactNode;
}) {
  const p = useLoop(duration, active);
  const copies = Math.ceil(width / tileW) + 1;
  const x = p.interpolate({
    inputRange: [0, 1],
    outputRange: direction < 0 ? [0, -tileW] : [-tileW, 0],
  });
  return (
    <View
      pointerEvents="none"
      style={[
        {
          position: "absolute",
          left: 0,
          top,
          width,
          height,
          overflow: "hidden",
        },
        style,
      ]}
    >
      <Animated.View
        style={{
          flexDirection: "row",
          width: tileW * copies,
          height,
          transform: [{ translateX: x }],
        }}
      >
        {Array.from({ length: copies }, (_, i) => (
          <View key={i} style={{ width: tileW, height }}>
            {children(i)}
          </View>
        ))}
      </Animated.View>
    </View>
  );
}

export type SceneProps = {
  /** Full hero width in px. */
  width: number;
  /** Full hero height in px, status-bar area included. */
  height: number;
  /** Status-bar inset at the top of the hero. */
  topInset: number;
  /** Height of the hero's bottom edge hidden under the sheet. */
  bottomCover: number;
  /** Game accent colour. */
  accent: string;
  /** False pauses every loop (screen not focused). */
  active: boolean;
};
