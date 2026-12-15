// SALIHUB — Play transition: the two halves around the turn.
// -----------------------------------------------------------------
// Start page:  usePlayDoors() plays the game's scene in (its world
//              fills the screen) when Play is pressed, then
//              navigates. Coming back, the scene drains away.
// Play screen: <PlayEntrance> mounts already fully covered in the
//              SAME solid colour, so the turn to landscape happens
//              behind one flat colour and reads as nothing. The
//              game's letter shows, then a countdown inside the
//              scene (Land uses F1 start lights), then the scene
//              drains to reveal the game.
//
// Haptics follow feel.ts and fire only at moments: commit on Play,
// select on each beat, commit on go.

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

import { feel } from "@/src/games/salihub/feel";
import { useReduceMotion } from "@/src/games/salihub/heroes/motion";
import { font } from "@/src/games/salihub/hub/theme";

import { GameScene, SCENE_EASE, sceneBase, shade } from "./scenes";

export { sceneBase };

const IN_MS = 1050;
const OUT_MS = 900;
const BEAT_MS = 720;

// ---------------------------------------------------------------- shared flag
// True while the play-screen entrance is on screen. The one-time
// throttle brief (a native Modal, which would sit above the scene)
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

// ---------------------------------------------------------------- start page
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
        duration: reduce ? 250 : IN_MS,
        easing: SCENE_EASE,
        useNativeDriver: true,
      }).start(() => go());
    },
    [p, reduce],
  );

  useFocusEffect(
    useCallback(() => {
      if (!closedRef.current) return;
      // Back from the game: let the page settle into portrait behind
      // the solid scene, then drain it.
      const t = setTimeout(() => {
        Animated.timing(p, {
          toValue: 0,
          duration: reduce ? 250 : OUT_MS,
          easing: SCENE_EASE,
          useNativeDriver: true,
        }).start(() => {
          closedRef.current = false;
          setBusy(false);
        });
      }, 380);
      return () => clearTimeout(t);
    }, [p, reduce]),
  );

  return { p, close, busy };
}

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
  if (!busy) return null;
  return (
    <View pointerEvents="auto" style={[StyleSheet.absoluteFill, { zIndex: 50 }]}>
      <GameScene slug={slug} accent={accent} p={p} live />
    </View>
  );
}

// ---------------------------------------------------------------- play screen
type Stage = "hold" | "count" | "reveal" | "done";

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
  const [badge] = useState(() => new Animated.Value(0));
  const [beat] = useState(() => new Animated.Value(0));
  const [stage, setStage] = useState<Stage>("hold");
  const [num, setNum] = useState(3);
  const [briefSeen, setBriefSeen] = useState(true);
  const landscape = W > H;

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

  // The letter badge settles in while the phone turns.
  useEffect(() => {
    Animated.timing(badge, {
      toValue: 1,
      duration: 420,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [badge]);

  // Wait for the turn to land (web and tablets may never turn).
  useEffect(() => {
    if (stage !== "hold") return;
    const settled = landscape || Platform.OS === "web";
    const t = setTimeout(
      () => setStage(briefSeen ? "count" : "reveal"),
      settled ? 650 : 1500,
    );
    return () => clearTimeout(t);
  }, [stage, landscape, briefSeen]);

  useEffect(() => {
    if (stage !== "count") return;
    feel("select");
    beat.setValue(0);
    Animated.timing(beat, {
      toValue: 1,
      duration: BEAT_MS,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
    const t = setTimeout(() => {
      if (num > 1) setNum((n) => n - 1);
      else setStage("reveal");
    }, BEAT_MS);
    return () => clearTimeout(t);
  }, [stage, num, beat]);

  useEffect(() => {
    if (stage !== "reveal") return;
    if (briefSeen) feel("commit");
    Animated.parallel([
      Animated.timing(badge, {
        toValue: 2,
        duration: 260,
        useNativeDriver: true,
      }),
      Animated.timing(p, {
        toValue: 0,
        duration: reduce ? 250 : OUT_MS,
        easing: SCENE_EASE,
        useNativeDriver: true,
      }),
    ]).start(() => setStage("done"));
  }, [stage, p, badge, reduce, briefSeen]);

  if (stage === "done") return null;

  const base = sceneBase(slug, accent);
  const glow = shade(accent, 0.6);
  const disc = Math.max(96, Math.min(124, Math.min(W, H) * 0.3));
  const badgeOp = badge.interpolate({
    inputRange: [0, 1, 2],
    outputRange: [0, 1, 0],
  });
  const badgeScale = badge.interpolate({
    inputRange: [0, 1, 2],
    outputRange: [0.86, 1, 1.08],
  });
  const pop = beat.interpolate({
    inputRange: [0, 0.18, 1],
    outputRange: [1.35, 1, 0.94],
  });
  const fade = beat.interpolate({
    inputRange: [0, 0.12, 0.8, 1],
    outputRange: [0, 1, 1, 0.15],
  });
  const counting = stage === "count";
  const lit = counting ? 4 - num : 0; // 1, 2, 3 lights

  return (
    <View pointerEvents="auto" style={[StyleSheet.absoluteFill, styles.layer]}>
      {/* the solid base under everything: what the turn happens over */}
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          {
            backgroundColor: base,
            opacity: p.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0, 0, 1] }),
          },
        ]}
      />
      <GameScene slug={slug} accent={accent} p={p} live />

      <Animated.View
        pointerEvents="none"
        style={[styles.center, { opacity: badgeOp, transform: [{ scale: badgeScale }] }]}
      >
        {slug === "land" && counting ? (
          <StartLights lit={lit} />
        ) : (
          <View
            style={[
              styles.disc,
              { width: disc, height: disc, borderRadius: disc / 2, borderColor: `${glow}AA` },
            ]}
          >
            {counting ? (
              <Animated.Text
                allowFontScaling={false}
                style={[
                  styles.glyph,
                  font.display,
                  { fontSize: disc * 0.5, opacity: fade, transform: [{ scale: pop }] },
                ]}
              >
                {num}
              </Animated.Text>
            ) : (
              <Text
                allowFontScaling={false}
                style={[styles.glyph, font.display, { fontSize: disc * 0.44 }]}
              >
                {letter}
              </Text>
            )}
          </View>
        )}
        <Text allowFontScaling={false} style={[styles.title, font.bodyHeavy]}>
          {title.toUpperCase()}
        </Text>
      </Animated.View>
    </View>
  );
}

/** Land's countdown: a pod of start lights, one more each beat. */
function StartLights({ lit }: { lit: number }) {
  return (
    <View style={styles.pod}>
      {[1, 2, 3].map((i) => (
        <View key={i} style={styles.lamp}>
          <View
            style={[styles.bulb, { backgroundColor: i <= lit ? "#EF4444" : "#2A1414" }]}
          />
          {i <= lit ? <View style={styles.halo} /> : null}
        </View>
      ))}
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
  disc: {
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    backgroundColor: "rgba(8,10,24,0.32)",
  },
  glyph: { color: "#FFFFFF" },
  title: {
    marginTop: 16,
    fontSize: 12,
    letterSpacing: 3,
    color: "rgba(255,255,255,0.85)",
  },
  pod: {
    flexDirection: "row",
    gap: 14,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderRadius: 22,
    backgroundColor: "#0E0E10",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
  },
  lamp: { width: 46, height: 46, alignItems: "center", justifyContent: "center" },
  bulb: { width: 40, height: 40, borderRadius: 20 },
  halo: {
    position: "absolute",
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 3,
    borderColor: "rgba(248,113,113,0.45)",
  },
});
