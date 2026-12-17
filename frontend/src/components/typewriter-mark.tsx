// Typewriter MEE mark for the Start page.
//
// The MEE wordmark is drawn in code (two striped end blocks + three
// letter keys) so each piece can move on its own. It plays like a
// typewriter warming up:
//
//   1. The striped end blocks slide in like a carriage settling.
//   2. M, E, E strike one after the other: each key drops in, squashes
//      on impact, leaves a small orange ink ring, and (on phones) taps
//      a light haptic. An orange caret hops along after each key.
//   3. The caret drops to the next line and types the app name,
//      blinks twice and rests. The ™ stamps in at the end.
//
// It waits for the boot splash to start fading so the writer actually
// sees it, plays in about 1.4 s, and shows the finished mark straight
// away when the phone has Reduce Motion turned on.

import * as Haptics from "expo-haptics";
import { useEffect, useMemo, useState } from "react";
import {
  AccessibilityInfo,
  Platform,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";

import { onBootSplashExit } from "@/src/components/boot-splash";
import { mee, tierStyles, useAccent } from "@/src/theme";

const INK = "#1C1917";
const PAPER = "#F7F1E3";

const W = 240;
const H = 50;
const CELL = W / 5;

const KEY_T0 = 260; // first strike
const KEY_GAP = 170; // between strikes
const TYPE_T0 = KEY_T0 + KEY_GAP * 2 + 230;
const CHAR_MS = 32;

interface Props {
  title: string;
  titleStyle?: object;
}

export function TypewriterMark({ title, titleStyle }: Props) {
  useAccent();
  const [play, setPlay] = useState(false);
  const [still, setStill] = useState(false);
  const [typedN, setTyped] = useState(0);
  const [caretOn, setCaretOn] = useState(true);
  const [caretDone, setCaretGone] = useState(false);

  // Pieces
  const left = useSharedValue(0);
  const right = useSharedValue(0);
  const keys = [useSharedValue(0), useSharedValue(0), useSharedValue(0)];
  const rings = [useSharedValue(0), useSharedValue(0), useSharedValue(0)];
  const caretX = useSharedValue(CELL * 1);
  const caretIn = useSharedValue(0);
  const tm = useSharedValue(0);
  const carriage = useSharedValue(0);

  // Start when the boot splash begins to fade (or now, if it's gone).
  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (!alive) return;
        if (reduce) setStill(true);
      });
    const off = onBootSplashExit(() => alive && setPlay(true));
    return () => {
      alive = false;
      off();
    };
  }, []);

  useEffect(() => {
    if (!still) return;
    left.value = 1;
    right.value = 1;
    keys.forEach((k) => (k.value = 1));
    tm.value = 1;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [still, title]);

  useEffect(() => {
    if (!play || still) return;
    const ease = Easing.out(Easing.cubic);

    // 1. Carriage: end blocks slide in.
    left.value = withSpring(1, { damping: 14, stiffness: 160 });
    right.value = withDelay(60, withSpring(1, { damping: 14, stiffness: 160 }));
    caretIn.value = withDelay(120, withTiming(1, { duration: 160 }));

    // 2. Key strikes.
    const tick = () => {
      if (Platform.OS !== "web") {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(
          () => {},
        );
      }
    };
    keys.forEach((k, i) => {
      const t = KEY_T0 + i * KEY_GAP;
      // 0 → 0.8 = falling, 0.8 → 0.9 = squash, 1 = rest
      k.value = withDelay(
        t,
        withSequence(
          withTiming(
            0.8,
            { duration: 120, easing: Easing.in(Easing.quad) },
            (done) => {
              if (done) runOnJS(tick)();
            },
          ),
          withTiming(0.9, { duration: 60 }),
          withSpring(1, { damping: 9, stiffness: 260 }),
        ),
      );
      rings[i].value = withDelay(
        t + 115,
        withSequence(
          withTiming(0.01, { duration: 0 }),
          withTiming(1, { duration: 420, easing: ease }),
        ),
      );
      // Caret hops to just past the key it struck.
      caretX.value = withDelay(
        t + 120,
        withTiming(CELL * (i + 2), { duration: 90, easing: ease }),
      );
    });

    // Small carriage-return nudge once the keys are in.
    carriage.value = withDelay(
      TYPE_T0 - 160,
      withSequence(
        withTiming(-4, { duration: 90 }),
        withSpring(0, { damping: 10, stiffness: 220 }),
      ),
    );
    // Caret leaves the key row (it reappears inline in the typed name).
    caretIn.value = withDelay(TYPE_T0 - 140, withTiming(0, { duration: 120 }));
    tm.value = withDelay(
      TYPE_T0 + title.length * CHAR_MS,
      withSpring(1, { damping: 8, stiffness: 240 }),
    );

    // 3. Type the name.
    const timers: ReturnType<typeof setTimeout>[] = [];
    let iv: ReturnType<typeof setInterval> | null = null;
    timers.push(
      setTimeout(() => {
        let n = 0;
        iv = setInterval(() => {
          n += 1;
          setTyped(n);
          if (n >= title.length && iv) {
            clearInterval(iv);
            iv = null;
            // Blink twice, then rest.
            let b = 0;
            const blink = setInterval(() => {
              b += 1;
              setCaretOn((v) => !v);
              if (b >= 4) {
                clearInterval(blink);
                setCaretGone(true);
              }
            }, 260);
            timers.push(blink as unknown as ReturnType<typeof setTimeout>);
          }
        }, CHAR_MS);
      }, TYPE_T0),
    );
    return () => {
      timers.forEach((t) => clearTimeout(t));
      timers.forEach((t) =>
        clearInterval(t as unknown as ReturnType<typeof setInterval>),
      );
      if (iv) clearInterval(iv);
    };
    // Shared values are stable; play once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [play, still, title]);

  const rowStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: carriage.value }],
  }));
  const leftStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, left.value * 1.4),
    transform: [{ translateX: (1 - left.value) * -36 }],
  }));
  const rightStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, right.value * 1.4),
    transform: [{ translateX: (1 - right.value) * 36 }],
  }));
  const caretStyle = useAnimatedStyle(() => ({
    opacity: caretIn.value,
    transform: [{ translateX: caretX.value }],
  }));
  const tmStyle = useAnimatedStyle(() => ({
    opacity: tm.value,
    transform: [{ scale: 0.6 + 0.4 * tm.value }],
  }));

  const typed = still ? title.length : typedN;
  const caretGone = still || caretDone;
  const done = typed >= title.length;
  const shown = title.slice(0, typed);
  const rest = title.slice(typed);

  return (
    <View style={styles.wrap} accessible accessibilityLabel={`MEE, ${title}`}>
      <Animated.View style={[styles.row, rowStyle]}>
        <Animated.View style={[styles.cell, leftStyle]}>
          <Stripes />
        </Animated.View>
        {["M", "E", "E"].map((ch, i) => (
          <Key key={i} ch={ch} v={keys[i]} ring={rings[i]} />
        ))}
        <Animated.View style={[styles.cell, rightStyle]}>
          <Stripes />
        </Animated.View>
        <Animated.Text style={[styles.tm, tmStyle]}>TM</Animated.Text>
        <Animated.View
          style={[styles.caret, caretStyle]}
          pointerEvents="none"
        />
      </Animated.View>

      <Text style={[styles.title, titleStyle]} numberOfLines={1}>
        {shown}
        {/* Always present (so the centred line never shifts); only
            coloured while typing and blinking. */}
        <Text
          style={[
            styles.inlineCaret,
            (caretGone || typed === 0 || (!caretOn && done)) && {
              color: "transparent",
            },
          ]}
        >
          |
        </Text>
        <Text style={{ color: "transparent" }}>{rest}</Text>
      </Text>
    </View>
  );
}

function Key({
  ch,
  v,
  ring,
}: {
  ch: string;
  v: SharedValue<number>;
  ring: SharedValue<number>;
}) {
  const keyStyle = useAnimatedStyle(() => {
    const p = v.value;
    // Falling (0..0.8): from above, slightly big. Squash (0.8..0.9). Rest (1).
    const fall = Math.min(1, p / 0.8);
    const y = (1 - fall) * -30;
    let sy = 1.16 - 0.16 * fall;
    let sx = sy;
    if (p > 0.8) {
      const q = (p - 0.8) / 0.2; // 0..1
      const squash = Math.sin(q * Math.PI) * 0.12;
      sy = 1 - squash;
      sx = 1 + squash * 0.6;
    }
    return {
      opacity: p <= 0 ? 0 : Math.min(1, p * 2),
      transform: [{ translateY: y }, { scaleX: sx }, { scaleY: sy }],
    };
  });
  const ringStyle = useAnimatedStyle(() => ({
    opacity: ring.value <= 0 ? 0 : 0.55 * (1 - ring.value),
    transform: [{ scale: 0.5 + ring.value * 0.9 }],
  }));
  return (
    <View style={styles.cellSlot}>
      <Animated.View style={[styles.ring, ringStyle]} pointerEvents="none" />
      <Animated.View style={[styles.cell, styles.key, keyStyle]}>
        <Text style={styles.keyText}>{ch}</Text>
      </Animated.View>
    </View>
  );
}

function Stripes() {
  const bars = useMemo(() => Array.from({ length: 6 }, (_, i) => i), []);
  return (
    <View style={styles.stripes}>
      {bars.map((i) => (
        <View key={i} style={[styles.bar, { left: -30 + i * 15 }]} />
      ))}
    </View>
  );
}

const styles = tierStyles(() => ({
  wrap: { alignItems: "center" },
  row: {
    width: W,
    height: H,
    flexDirection: "row",
    marginBottom: 20,
  },
  cellSlot: {
    width: CELL,
    height: H,
    alignItems: "center",
    justifyContent: "center",
  },
  cell: {
    width: CELL,
    height: H,
    backgroundColor: INK,
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.28)",
  },
  key: { alignItems: "center", justifyContent: "center", borderRadius: 3 },
  keyText: {
    color: PAPER,
    fontSize: 28,
    fontWeight: "900",
    letterSpacing: -0.5,
  },
  ring: {
    position: "absolute",
    width: CELL + 18,
    height: CELL + 18,
    borderRadius: (CELL + 18) / 2,
    borderWidth: 3,
    borderColor: mee.orange,
  },
  stripes: { flex: 1 },
  bar: {
    position: "absolute",
    top: -20,
    width: 6,
    height: H + 40,
    backgroundColor: PAPER,
    transform: [{ rotate: "45deg" }],
  },
  tm: {
    position: "absolute",
    right: -20,
    top: -10,
    color: INK,
    fontSize: 13,
    fontWeight: "800",
  },
  caret: {
    position: "absolute",
    left: -1,
    bottom: -8,
    width: CELL - 10,
    marginLeft: 5,
    height: 3,
    borderRadius: 2,
    backgroundColor: mee.orange,
  },
  title: {
    color: INK,
    fontSize: 26,
    fontWeight: "700",
    letterSpacing: -0.4,
    textAlign: "center",
  },
  inlineCaret: { color: mee.orange, fontWeight: "300" },
}));
