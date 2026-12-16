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
import * as ScreenOrientation from "expo-screen-orientation";
import { Accelerometer } from "expo-sensors";
import * as SystemUI from "expo-system-ui";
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
export function setEntering(v: boolean) {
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

// ---------------------------------------------------------------- root colour
// While the phone turns, iOS and Android show the app's ROOT view in
// the corners (black by default). Paint it the scene's colour for the
// whole hand-off, and put the old colour back afterwards.
let savedRoot: string | null | undefined;
export function paintRoot(color: string) {
  if (savedRoot === undefined) {
    savedRoot = null;
    SystemUI.getBackgroundColorAsync()
      .then((c) => {
        savedRoot = typeof c === "string" ? c : null;
      })
      .catch(() => {});
  }
  SystemUI.setBackgroundColorAsync(color).catch(() => {});
}
export function restoreRoot() {
  if (savedRoot === undefined) return;
  const c = savedRoot;
  savedRoot = undefined;
  SystemUI.setBackgroundColorAsync(c ?? "#000000").catch(() => {});
}

// ---------------------------------------------------------------- start page
export function usePlayDoors(slug: string, accent: string) {
  const [p] = useState(() => new Animated.Value(0));
  // decorations fade out over the last fifth, so the screen is one
  // flat colour by the time the play screen (and the turn) arrives
  const [amb] = useState(() =>
    p.interpolate({ inputRange: [0, 0.8, 1], outputRange: [1, 1, 0] }),
  );
  const [busy, setBusy] = useState(false);
  const closedRef = useRef(false);
  const reduce = useReduceMotion();

  const close = useCallback(
    (go: () => void) => {
      if (closedRef.current) return;
      closedRef.current = true;
      setBusy(true);
      feel("commit");
      paintRoot(sceneBase(slug, accent));
      Animated.timing(p, {
        toValue: 1,
        duration: reduce ? 250 : IN_MS,
        easing: SCENE_EASE,
        useNativeDriver: true,
      }).start(() => go());
    },
    [p, reduce, slug, accent],
  );

  // Leaving the start page for good (e.g. back to the hub from a game).
  useEffect(() => () => restoreRoot(), []);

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
          restoreRoot();
        });
      }, 450);
      return () => clearTimeout(t);
    }, [p, reduce]),
  );

  return { p, amb, close, busy };
}

export function StartDoors({
  slug,
  accent,
  p,
  amb,
  busy,
}: {
  slug: string;
  accent: string;
  p: Animated.Value;
  amb: Animated.AnimatedInterpolation<number>;
  busy: boolean;
}) {
  if (!busy) return null;
  return (
    <View pointerEvents="auto" style={[StyleSheet.absoluteFill, { zIndex: 50 }]}>
      <GameScene slug={slug} accent={accent} p={p} amb={amb} live />
    </View>
  );
}

// ---------------------------------------------------------------- play screen
type Stage = "hold" | "intro" | "count" | "reveal" | "done";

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
  const [amb] = useState(() => new Animated.Value(0));
  const [stage, setStage] = useState<Stage>("hold");
  const [num, setNum] = useState(3);
  const [briefSeen, setBriefSeen] = useState(true);
  const landscape = W > H;

  useEffect(() => {
    setEntering(true);
    paintRoot(sceneBase(slug, accent));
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);

  useEffect(() => {
    if (stage === "done") setEntering(false);
  }, [stage]);

  // Hold on the flat colour until the turn has landed (web and
  // tablets may never turn). Nothing on screen moves meanwhile, so the
  // turn itself is invisible.
  useEffect(() => {
    if (stage !== "hold") return;
    const settled = landscape || Platform.OS === "web";
    const t = setTimeout(() => setStage("intro"), settled ? 380 : 1500);
    return () => clearTimeout(t);
  }, [stage, landscape]);

  // The world comes back in around the game's letter.
  useEffect(() => {
    if (stage !== "intro") return;
    Animated.parallel([
      Animated.timing(amb, {
        toValue: 1,
        duration: 520,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(badge, {
        toValue: 1,
        duration: 460,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
    const t = setTimeout(() => setStage(briefSeen ? "count" : "reveal"), 900);
    return () => clearTimeout(t);
  }, [stage, amb, badge, briefSeen]);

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
      <GameScene slug={slug} accent={accent} p={p} amb={amb} live />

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

// ---------------------------------------------------------------- exit
/**
 * Back to SaliHub from a game: the scene fills in, the phone turns
 * back to portrait behind the flat colour, then `onDone` navigates.
 */
/** How the phone is physically held, read from one accelerometer
 *  sample (the screen itself is locked, so it can't tell us). Falls
 *  back to portrait if the sensor is missing or slow. */
function heldInLandscape(): Promise<boolean> {
  return new Promise((resolve) => {
    let done = false;
    let sub: { remove: () => void } | null = null;
    const finish = (v: boolean) => {
      if (done) return;
      done = true;
      sub?.remove();
      resolve(v);
    };
    const timer = setTimeout(() => finish(false), 350);
    try {
      Accelerometer.setUpdateInterval(50);
      sub = Accelerometer.addListener(({ x, y }) => {
        clearTimeout(timer);
        finish(Math.abs(x) > Math.abs(y) + 0.15);
      });
    } catch {
      clearTimeout(timer);
      finish(false);
    }
  });
}

export function PlayExit({
  slug,
  accent,
  onDone,
}: {
  slug: string;
  accent: string;
  onDone: () => void;
}) {
  const reduce = useReduceMotion();
  const [p] = useState(() => new Animated.Value(0));
  const [amb] = useState(() =>
    p.interpolate({ inputRange: [0, 0.8, 1], outputRange: [1, 1, 0] }),
  );
  const doneRef = useRef(onDone);
  useEffect(() => {
    doneRef.current = onDone;
  }, [onDone]);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    feel("tap");
    paintRoot(sceneBase(slug, accent));
    Animated.timing(p, {
      toValue: 1,
      duration: reduce ? 250 : 850,
      easing: SCENE_EASE,
      useNativeDriver: true,
    }).start(() => {
      if (Platform.OS === "web") {
        doneRef.current();
        return;
      }
      // Turn the screen to match how the phone is really held, behind
      // the flat colour, then leave. Rotation is handed back to the
      // device once the next page is up, so nothing stays stuck.
      heldInLandscape().then((land) => {
        ScreenOrientation.lockAsync(
          land
            ? ScreenOrientation.OrientationLock.LANDSCAPE
            : ScreenOrientation.OrientationLock.PORTRAIT_UP,
        )
          .catch(() => {})
          .finally(() => {
            t = setTimeout(() => {
              doneRef.current();
              setTimeout(() => {
                ScreenOrientation.unlockAsync().catch(() => {});
              }, 900);
            }, land ? 120 : 450);
          });
      });
    });
    return () => {
      if (t) clearTimeout(t);
    };
  }, [p, reduce, slug, accent]);
  return (
    <View pointerEvents="auto" style={[StyleSheet.absoluteFill, styles.layer]}>
      <GameScene slug={slug} accent={accent} p={p} amb={amb} live />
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
