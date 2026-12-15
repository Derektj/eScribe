// SALIHUB — Play transition: the two halves around the turn.
// -----------------------------------------------------------------
// Start page:  usePlayDoors() closes the game's doors when Play is
//              pressed, then navigates. When the player comes back,
//              the doors open again on their own (the exit reverse).
// Play screen: <PlayEntrance> mounts with the doors already closed,
//              shows the game's letter medallion while the screen
//              turns to landscape behind them, opens the doors, then
//              counts 3 · 2 · 1 with a light tick on each beat.
//
// Haptics follow the SaliHub vocabulary in feel.ts and only fire at
// moments: commit on Play, select on each beat, commit on go.
// Reduced motion keeps the same order but swaps movement for short
// fades.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFocusEffect } from "expo-router";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  Animated,
  Easing,
  Platform,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import Svg, { Circle } from "react-native-svg";

import { feel } from "@/src/games/salihub/feel";
import { useReduceMotion } from "@/src/games/salihub/heroes/motion";
import { font } from "@/src/games/salihub/hub/theme";

import { GameDoors, shade } from "./doors";

const CLOSE_MS = 640;

// ---------------------------------------------------------------- shared flag
// True while the play-screen entrance is on screen. The one-time
// throttle brief (a native Modal, which would sit above the doors)
// waits for this to clear before it appears.
let entering = false;
const listeners = new Set<() => void>();
function setEntering(v: boolean) {
  if (entering === v) return;
  entering = v;
  listeners.forEach((l) => l());
}
function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}
export function useEntranceActive(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => entering,
    () => false,
  );
}
/** Same key the throttle brief uses: first visit shows the brief. */
const BRIEF_KEY = "mee.brief.throttle-floor.v1.";
const OPEN_MS = 720;
const EASE = Easing.bezier(0.76, 0, 0.24, 1);

// ---------------------------------------------------------------- start page
/**
 * Doors for the start page. `close(go)` runs the doors shut and then
 * calls `go` (the navigation). On returning to the page the doors
 * open again. Pressing twice while closing is ignored.
 */
export function usePlayDoors() {
  const [p] = useState(() => new Animated.Value(0));
  const [busy, setBusy] = useState(false);
  const closedRef = useRef(false);
  const reduce = useReduceMotion();

  const close = useCallback(
    (go: () => void) => {
      if (closedRef.current) return;
      closedRef.current = true;
      setBusy(true);
      feel("commit");
      Animated.timing(p, {
        toValue: 1,
        duration: reduce ? 200 : CLOSE_MS,
        easing: EASE,
        useNativeDriver: true,
      }).start(() => go());
    },
    [p, reduce],
  );

  useFocusEffect(
    useCallback(() => {
      if (!closedRef.current) return;
      // Coming back from the game: let the page settle into portrait
      // behind the doors, then open them.
      const t = setTimeout(() => {
        Animated.timing(p, {
          toValue: 0,
          duration: reduce ? 200 : OPEN_MS,
          easing: EASE,
          useNativeDriver: true,
        }).start(() => {
          closedRef.current = false;
          setBusy(false);
        });
      }, 320);
      return () => clearTimeout(t);
    }, [p, reduce]),
  );

  return { p, close, busy };
}

/** Full-screen doors layer for the start page. */
export function StartDoors({
  slug,
  accent,
  p,
  busy,
}: {
  slug: string;
  accent: string;
  p: Animated.Value;
  busy: boolean;
}) {
  return (
    <View
      pointerEvents={busy ? "auto" : "none"}
      style={[StyleSheet.absoluteFill, { zIndex: 50 }]}
    >
      <GameDoors slug={slug} accent={accent} p={p} />
    </View>
  );
}

// ---------------------------------------------------------------- play screen
type Stage = "hold" | "opening" | "count" | "done";

export function PlayEntrance({
  slug,
  accent,
  letter,
  title,
}: {
  slug: string;
  accent: string;
  letter: string;
  title: string;
}) {
  const { width: W, height: H } = useWindowDimensions();
  const reduce = useReduceMotion();
  const [p] = useState(() => new Animated.Value(1));
  const [medal] = useState(() => new Animated.Value(0));
  const [beat] = useState(() => new Animated.Value(0));
  const [stage, setStage] = useState<Stage>("hold");
  const [num, setNum] = useState(3);
  const landscape = W > H;
  // First visit: the throttle brief is the "ready" moment, so skip
  // the countdown and hand straight over to it.
  const [briefSeen, setBriefSeen] = useState(true);

  useEffect(() => {
    setEntering(true);
    let alive = true;
    AsyncStorage.getItem(BRIEF_KEY + slug)
      .then((v) => {
        if (alive && v !== "1") setBriefSeen(false);
      })
      .catch(() => {});
    return () => {
      alive = false;
      setEntering(false);
    };
  }, [slug]);

  useEffect(() => {
    if (stage === "done") setEntering(false);
  }, [stage]);

  // 1. Medallion arrives as soon as the screen mounts.
  useEffect(() => {
    Animated.spring(medal, {
      toValue: 1,
      friction: 7,
      tension: 70,
      useNativeDriver: true,
    }).start();
  }, [medal]);

  // 2. Wait for the turn to land (or a short cap: web and tablets may
  //    never turn), then open the doors.
  useEffect(() => {
    if (stage !== "hold") return;
    const ready = landscape || Platform.OS === "web";
    const t = setTimeout(
      () => setStage("opening"),
      ready ? 700 : 1400,
    );
    return () => clearTimeout(t);
  }, [stage, landscape]);

  useEffect(() => {
    if (stage !== "opening") return;
    Animated.parallel([
      Animated.timing(p, {
        toValue: 0,
        duration: reduce ? 220 : OPEN_MS,
        easing: EASE,
        useNativeDriver: true,
      }),
      Animated.timing(medal, {
        toValue: 2,
        duration: reduce ? 220 : 420,
        easing: Easing.in(Easing.quad),
        useNativeDriver: true,
      }),
    ]).start(() => setStage(briefSeen ? "count" : "done"));
  }, [stage, p, medal, reduce, briefSeen]);

  // 3. 3 · 2 · 1, ~0.62 s a beat.
  useEffect(() => {
    if (stage !== "count") return;
    feel("select");
    beat.setValue(0);
    Animated.timing(beat, {
      toValue: 1,
      duration: 620,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
    const t = setTimeout(() => {
      if (num > 1) setNum((n) => n - 1);
      else {
        feel("commit");
        setStage("done");
      }
    }, 620);
    return () => clearTimeout(t);
  }, [stage, num, beat]);

  if (stage === "done") return null;

  const medalScale = medal.interpolate({
    inputRange: [0, 1, 2],
    outputRange: [0.7, 1, 1.18],
  });
  const medalOpacity = medal.interpolate({
    inputRange: [0, 0.4, 1, 2],
    outputRange: [0, 1, 1, 0],
  });
  const numScale = beat.interpolate({
    inputRange: [0, 0.25, 1],
    outputRange: [1.5, 1, 0.92],
  });
  const numOpacity = beat.interpolate({
    inputRange: [0, 0.15, 0.8, 1],
    outputRange: [0, 1, 1, 0],
  });
  const glow = shade(accent, 0.6);
  const disc = Math.min(112, Math.min(W, H) * 0.26);
  const ring = disc + 14;
  const circ = Math.PI * (ring - 6);

  return (
    <View
      // Block touches until "go" so a stray tap can't fire a control.
      pointerEvents="auto"
      style={[StyleSheet.absoluteFill, styles.layer]}
    >
      <GameDoors slug={slug} accent={accent} p={p} />

      {/* the game's letter, on the screen that reveals landscape */}
      {stage !== "count" ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.center,
            { opacity: medalOpacity, transform: [{ scale: medalScale }] },
          ]}
        >
          <View
            style={[
              styles.halo,
              { width: disc * 3, height: disc * 3, borderRadius: disc * 1.5 },
            ]}
          />
          <View style={{ width: ring, height: ring, alignItems: "center", justifyContent: "center" }}>
            <Svg width={ring} height={ring} style={StyleSheet.absoluteFill}>
              <Circle
                cx={ring / 2}
                cy={ring / 2}
                r={(ring - 6) / 2}
                stroke={glow}
                strokeWidth={2.5}
                fill="none"
                strokeOpacity={0.9}
                strokeDasharray={`${circ * 0.72} ${circ}`}
                strokeLinecap="round"
                transform={`rotate(-90 ${ring / 2} ${ring / 2})`}
              />
            </Svg>
            <View
              style={[
                styles.disc,
                {
                  width: disc,
                  height: disc,
                  borderRadius: disc / 2,
                  backgroundColor: `${accent}CC`,
                  boxShadow: `0px 18px 40px rgba(0,0,0,0.45), inset 0px -6px 18px ${glow}66`,
                },
              ]}
            >
              <View
                style={[
                  styles.sheen,
                  { width: disc * 0.7, height: disc * 0.36, borderRadius: disc },
                ]}
              />
              <Text
                allowFontScaling={false}
                style={[
                  styles.letter,
                  font.display,
                  { fontSize: disc * 0.42, textShadowColor: glow },
                ]}
              >
                {letter}
              </Text>
            </View>
          </View>
          <Text allowFontScaling={false} style={[styles.title, font.displaySemi]}>
            {title}
          </Text>
        </Animated.View>
      ) : (
        <View pointerEvents="none" style={[styles.center, styles.countScrim]}>
          <View
            style={[
              styles.countBack,
              {
                width: disc * 1.3,
                height: disc * 1.3,
                borderRadius: disc * 0.65,
                borderColor: glow,
                backgroundColor: `${shade(accent, -0.45)}E6`,
              },
            ]}
          >
            <Animated.Text
              allowFontScaling={false}
              style={[
                styles.count,
                font.display,
                {
                  fontSize: disc * 0.62,
                  opacity: numOpacity,
                  transform: [{ scale: numScale }],
                },
              ]}
            >
              {num}
            </Animated.Text>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  layer: { zIndex: 100, elevation: 100 },
  center: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  halo: {
    position: "absolute",
    backgroundColor: "rgba(10,8,30,0.35)",
  },
  disc: {
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.45)",
    overflow: "hidden",
  },
  sheen: {
    position: "absolute",
    top: 6,
    backgroundColor: "rgba(255,255,255,0.22)",
  },
  letter: {
    color: "#FFFFFF",
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 12,
  },
  title: {
    marginTop: 14,
    fontSize: 20,
    color: "#FFFFFF",
    letterSpacing: 0.3,
    textShadowColor: "rgba(0,0,0,0.5)",
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 10,
  },
  countScrim: { backgroundColor: "rgba(0,0,0,0.28)" },
  countBack: {
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    boxShadow: "0px 14px 36px rgba(0,0,0,0.45)",
  },
  count: { color: "#FFFFFF" },
});
