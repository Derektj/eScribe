// BABY BASHA GERM — the landscape console for the night house.
// -----------------------------------------------------------------
// Takes the place of the shared MGC console for Baby Basha Germ, the
// way InnardsConsole and HighSeasConsole do, and keeps the same ref
// (setHud / setLevel), the same mission flow (one room = three levels,
// result card from the play screen), Touch or Tilt, pause with sound
// and haptics settings, and a rotate prompt.
//
// The world (the 2:14 AM intro, four rooms, germs, bosses, the Shhh
// meter and Freeze, Naptime Rush) runs in ./scene.html through
// ./scene-view. Concept: hanmackay's "Baby Basha Germ: game concept".
//
// Layout (glass pills, inside safe areas, same as Underwater):
//   top     pause · ROOM 01 · LEVEL 2 OF 3 + clean bar · objective ·
//           score + hearts (Skip in its place during the intro)
//   under   STARS chip · the MONITOR (baby monitor as radar), top left
//   left    Toddle joystick (or the tilt ball)
//   right   Wind-up slider (Tap · Big · Mega notches), BASH beside it
//   bottom  tip caption over CLEAN · COMBO · SHHH (DAWN outdoors)

import Feather from "@react-native-vector-icons/feather";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { BlurView } from "expo-blur";
import { useFonts } from "expo-font";
import { LinearGradient } from "expo-linear-gradient";
import { DeviceMotion } from "expo-sensors";
import * as ScreenOrientation from "expo-screen-orientation";
import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Line, Path } from "react-native-svg";

import type { MGCControlState, MGCGameRef } from "@/src/games/mgc/console";
import {
  MISSION_CLEARED,
  type MissionRun,
  type MissionSpan,
} from "@/src/games/salihub/missions/engine";
import {
  fullTilt,
  readAngles,
  shapeTilt,
  TILT_SMOOTH,
  type TiltReading,
  wrapAngle,
} from "@/src/games/salihub/controls/tilt";
import {
  paintRoot,
  setEntering,
} from "@/src/games/salihub/transition/entrance";
import {
  haptic,
  hapticSelection,
  setHapticsEnabled,
} from "@/src/games/space/haptics";

import {
  bbgEvent,
  publishBBG,
  readBBG,
  readBBGInput,
  resetBBG,
  resetBBGInput,
  useBBGTelemetry,
  writeBBGInput,
  type Blip,
} from "./bus";
import {
  bbgCue,
  holdBBGSound,
  setBBGRoom,
  setBBGSound,
  startBBGSound,
  stopBBGSound,
  useBBGSoundPrefs,
  warmBBGSound,
  type BBGRoom,
} from "./bbg-sound";
import { SceneView, type SceneHandle, type SceneMsg } from "./scene-view";

// ---------------------------------------------------------------- tokens
const C = {
  coral: "#8b5cf6", // the accent (named like Innards' so shared pieces fit)
  flesh: "#c4b5fd",
  heart: "#ff6b9a",
  amber: "#ffc65c",
  teal: "#7ee0c3",
  acid: "#ffe7a3",
  ink: "#ffffff",
  mute: "rgba(235,225,255,0.66)",
  bg: "#12072b",
  glass: "rgba(205,180,255,0.10)",
  glassLine: "rgba(255,255,255,0.24)",
  glassHi: "rgba(255,255,255,0.26)",
  heartOff: "rgba(235,225,255,0.22)",
  germ: "#9BE15D",
};
const F = { med: "Inter-Medium", semi: "Inter-SemiBold", bold: "Inter-Bold" };
const FONT_FILES = {
  [F.med]: require("@/assets/fonts/salihub/Inter_500Medium.ttf"),
  [F.semi]: require("@/assets/fonts/salihub/Inter_600SemiBold.ttf"),
  [F.bold]: require("@/assets/fonts/salihub/Inter_700Bold.ttf"),
};
const SYS = Platform.select({
  ios: "System",
  android: "sans-serif",
  default: "Inter, system-ui, -apple-system, sans-serif",
});

// ---------------------------------------------------------------- levels
const ROOM_OF = (n: number): BBGRoom =>
  n <= 3 ? "nursery" : n <= 6 ? "kitchen" : n <= 9 ? "bathroom" : "backyard";
const OBJECTIVE: Record<number, string> = {
  1: "Clean the playmat",
  2: "Clean the crib",
  4: "Clean the highchair",
  5: "Clean the counter",
  7: "Clean the bath puddles",
  8: "Clean the towel rack",
  10: "Clean the sandbox",
  11: "Clean the patio",
};
const CLOCK_START = [
  2 * 60 + 14,
  2 * 60 + 30,
  2 * 60 + 45,
  3 * 60,
  3 * 60 + 20,
  3 * 60 + 40,
  4 * 60 + 10,
  4 * 60 + 30,
  4 * 60 + 50,
  5 * 60 + 20,
  5 * 60 + 35,
  5 * 60 + 50,
];
const TIER = (w: number) => (w < 0.34 ? 1 : w < 0.67 ? 2 : 3);
const TIER_NAME = ["", "TAP", "BIG", "MEGA"];

// ---------------------------------------------------------------- prefs
type Mode = "touch" | "tilt";
type Prefs = { mode: Mode; sens: number; haptics: boolean };
const PREFS_KEY = "mee.bbg.controls.v1";
const SEEN_KEY = "mee.bbg.intro.seen.v1";
const DEFAULT_PREFS: Prefs = { mode: "touch", sens: 0.5, haptics: true };

// The full 2:14 AM intro plays when Room 01 opens on a visit. A restart
// or the next room in the same visit gets the short doorway intro.
let introPlayedThisVisit = false;
/** Call when leaving Baby Basha Germ for its start page. */
export function resetBBGVisit() {
  introPlayedThisVisit = false;
}

// ---------------------------------------------------------------- props
export type BBGConsoleProps = {
  maxLevel: number;
  initialLevel?: number;
  minLevel?: number;
  levelLabel?: (level: number) => string;
  mission?: MissionSpan;
  onMissionEnd?: (run: MissionRun) => void;
  onControlChange?: (state: MGCControlState) => void;
  onBack?: () => void;
  onRestart?: () => void;
  onMissions?: () => void;
};

export const BBGConsole = forwardRef<MGCGameRef, BBGConsoleProps>(
  function BBGConsole(
    {
      maxLevel,
      initialLevel = 1,
      minLevel = 1,
      levelLabel,
      mission,
      onMissionEnd,
      onControlChange,
      onBack,
      onRestart,
      onMissions,
    },
    ref,
  ) {
    const [fontsLoaded, fontErr] = useFonts(FONT_FILES);
    const fontsOk = fontsLoaded || fontErr != null;
    const ff = useCallback(
      (f: string) =>
        fontsOk && !fontErr
          ? { fontFamily: f }
          : {
              fontFamily: SYS,
              fontWeight:
                f === F.med
                  ? ("500" as const)
                  : f === F.semi
                    ? ("600" as const)
                    : ("700" as const),
            },
      [fontsOk, fontErr],
    );
    const { width: W, height: H } = useWindowDimensions();
    const insets = useSafeAreaInsets();
    const portrait = H > W;
    const tele = useBBGTelemetry();
    const scene = useRef<SceneHandle>(null);

    // ---- game state
    const [level, setLevelState] = useState(initialLevel);
    const [score, setScore] = useState(0);
    const [lives, setLives] = useState(3);
    const [userPaused, setUserPaused] = useState(false);
    const [ended, setEnded] = useState(false);
    const levelRef = useRef(level);
    const scoreRef = useRef(0);
    const livesRef = useRef(3);
    const endedRef = useRef(false);
    useEffect(() => {
      levelRef.current = level;
      setBBGRoom(ROOM_OF(level));
    }, [level]);

    const clampLevel = useCallback(
      (n: number) => Math.max(minLevel, Math.min(maxLevel, Math.floor(n))),
      [minLevel, maxLevel],
    );

    // ---- prefs + "intro seen"
    const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS);
    const [reduce, setReduce] = useState(false);
    const [introKind] = useState<"full" | "enter">(() =>
      !introPlayedThisVisit && initialLevel === 1 ? "full" : "enter",
    );
    useEffect(() => {
      AsyncStorage.getItem(PREFS_KEY)
        .then((v) => {
          if (v) {
            const p = {
              ...DEFAULT_PREFS,
              ...(JSON.parse(v) as Partial<Prefs>),
            };
            setPrefs(p);
            setHapticsEnabled(p.haptics);
          }
        })
        .catch(() => {});
      AccessibilityInfo.isReduceMotionEnabled()
        .then((r) => setReduce(!!r))
        .catch(() => {});
    }, []);
    const savePrefs = (next: Prefs) => {
      setPrefs(next);
      setHapticsEnabled(next.haptics);
      AsyncStorage.setItem(PREFS_KEY, JSON.stringify(next)).catch(() => {});
    };

    // ---- tilt
    const [calibrating, setCalibrating] = useState(false);
    const [calibCount, setCalibCount] = useState(3);
    const [neutral, setNeutral] = useState<TiltReading | null>(null);
    const [note, setNote] = useState<string | null>(null);
    const tiltMode = prefs.mode === "tilt";

    const paused = userPaused || portrait || ended || calibrating;
    const playing =
      tele.phase === "play" ||
      tele.phase === "clear" ||
      tele.phase === "ending";

    useImperativeHandle(
      ref,
      () => ({
        setHud: (p) => {
          if (typeof p.score === "number") {
            scoreRef.current = p.score;
            setScore(p.score);
          }
          if (typeof p.lives === "number") {
            livesRef.current = p.lives;
            setLives(p.lives);
          }
        },
        setLevel: (n) => {
          levelRef.current = clampLevel(n);
          setLevelState(levelRef.current);
        },
      }),
      [clampLevel],
    );

    // ---- mount: landscape, sound, the entrance flag
    useEffect(() => {
      ScreenOrientation.lockAsync(
        ScreenOrientation.OrientationLock.LANDSCAPE,
      ).catch(() => {});
      paintRoot(C.bg);
      resetBBG();
      resetBBGInput();
      publishBBG({ phase: "intro" });
      setEntering(true);
      setBBGRoom(ROOM_OF(initialLevel));
      startBBGSound();
      return () => {
        stopBBGSound();
        ScreenOrientation.unlockAsync().catch(() => {});
        resetBBGInput();
        resetBBG();
        setEntering(false);
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Web: no scroll, zoom or text selection while playing.
    useEffect(() => {
      if (Platform.OS !== "web" || typeof document === "undefined") return;
      const b = document.body.style as unknown as Record<string, string>;
      const keep = {
        t: b.touchAction,
        s: b.userSelect,
        o: b.overflow,
        ob: b.overscrollBehavior,
      };
      b.touchAction = "none";
      b.userSelect = "none";
      b.overflow = "hidden";
      b.overscrollBehavior = "none";
      const stop = (e: Event) => e.preventDefault();
      document.addEventListener("gesturestart", stop);
      document.addEventListener("contextmenu", stop);
      return () => {
        b.touchAction = keep.t;
        b.userSelect = keep.s;
        b.overflow = keep.o;
        b.overscrollBehavior = keep.ob;
        document.removeEventListener("gesturestart", stop);
        document.removeEventListener("contextmenu", stop);
      };
    }, []);

    // ---- input -> scene, at most once per frame
    const sendQueued = useRef(false);
    const pushInput = useCallback(() => {
      if (sendQueued.current) return;
      sendQueued.current = true;
      requestAnimationFrame(() => {
        sendQueued.current = false;
        const i = readBBGInput();
        scene.current?.send({ t: "input", x: i.x, y: i.y, wind: i.wind });
      });
    }, []);
    const setSteer = useCallback(
      (x: number, y: number) => {
        writeBBGInput({
          x: Math.max(-1, Math.min(1, x)),
          y: Math.max(-1, Math.min(1, y)),
        });
        pushInput();
      },
      [pushInput],
    );

    // ---- the wind-up
    const [wind] = useState(() => new Animated.Value(0));
    const [windPct, setWindPct] = useState(0);
    const tierRef = useRef(1);
    const setWind = useCallback(
      (v: number) => {
        const c = Math.max(0, Math.min(1, v));
        writeBBGInput({ wind: c });
        wind.setValue(c);
        setWindPct(Math.round(c * 100));
        const tier = TIER(c);
        if (tier !== tierRef.current) {
          if (tier > tierRef.current) {
            bbgCue("notch");
            haptic(tier === 3 ? "medium" : "light");
          }
          tierRef.current = tier;
        }
        pushInput();
      },
      [pushInput, wind],
    );

    // ---- BASH
    const lastBash = useRef(0);
    const bash = useCallback(() => {
      warmBBGSound();
      const now = Date.now();
      if (now - lastBash.current < 120) return;
      lastBash.current = now;
      const w = readBBGInput().wind;
      scene.current?.send({ t: "bash", p: w });
      const tier = readBBG_rush() ? 3 : TIER(w);
      haptic(tier === 3 ? "heavy" : tier === 2 ? "medium" : "light");
      // the rattle unwinds after each swing
      writeBBGInput({ wind: 0 });
      tierRef.current = 1;
      setWindPct(0);
      pushInput();
      Animated.timing(wind, {
        toValue: 0,
        duration: 180,
        easing: Easing.out(Easing.quad),
        useNativeDriver: false,
      }).start();
    }, [pushInput, wind]);

    // ---- pause -> scene + sound
    useEffect(() => {
      scene.current?.send({ t: "pause", v: paused });
      holdBBGSound(paused);
      if (paused) {
        writeBBGInput({ x: 0, y: 0 });
        pushInput();
      }
    }, [paused, pushInput]);

    useEffect(() => {
      onControlChange?.({
        pitch: 0,
        bank: 0,
        throttle: 0,
        direction: "forward",
        level,
        handedness: "right",
        paused,
      });
    }, [level, paused, onControlChange]);

    // ---- hit flash on the HUD edge
    const [hitFlash] = useState(() => new Animated.Value(0));
    const flash = useCallback(() => {
      hitFlash.setValue(1);
      Animated.timing(hitFlash, {
        toValue: 0,
        duration: 900,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }).start();
    }, [hitFlash]);

    // ---- mission end
    const endRun = useCallback(
      (cleared: boolean, reason: string) => {
        if (endedRef.current) return;
        endedRef.current = true;
        setEnded(true);
        onMissionEnd?.({
          cleared,
          reason,
          score: scoreRef.current,
          maxLevel: levelRef.current,
        });
      },
      [onMissionEnd],
    );

    // ---- scene -> console
    const onScene = useCallback(
      (m: SceneMsg) => {
        switch (m.t) {
          case "ready":
            scene.current?.send({
              t: "init",
              level: levelRef.current,
              intro: introKind,
              reduce,
              paused,
            });
            break;
          case "caption":
            if (typeof m.text === "string") publishBBG({ caption: m.text });
            break;
          case "chip":
            publishBBG({ chip: typeof m.text === "string" ? m.text : null });
            break;
          case "introDone":
            introPlayedThisVisit = true;
            AsyncStorage.setItem(SEEN_KEY, "1").catch(() => {});
            setEntering(false);
            break;
          case "tele": {
            const { t: _t, ...rest } = m;
            void _t;
            publishBBG(rest as never);
            break;
          }
          case "pts":
            if (endedRef.current) break;
            scoreRef.current += Number(m.v) || 0;
            setScore(scoreRef.current);
            break;
          case "ev": {
            const e = String(m.e);
            const v = m.v as number | string | undefined;
            bbgEvent(e, v);
            if (endedRef.current) break;
            switch (e) {
              case "hit": {
                livesRef.current = Math.max(0, livesRef.current - 1);
                setLives(livesRef.current);
                haptic("error");
                flash();
                if (livesRef.current <= 0) {
                  const why = m.why;
                  endRun(
                    false,
                    why === "caught"
                      ? "Mum caught Officer BB out of bed."
                      : why === "dawn"
                        ? "The sun came up before the room was clean."
                        : "The germs got Officer BB.",
                  );
                }
                break;
              }
              case "freeze":
                haptic("warn");
                break;
              case "caught":
                haptic("error");
                break;
              case "safe":
              case "clear":
                haptic("success");
                break;
              case "star":
              case "pop":
              case "eye":
                haptic("light");
                break;
              case "bossHit":
              case "shieldPop":
              case "sneeze":
                haptic("heavy");
                break;
              case "rush":
                haptic("success");
                break;
              case "warn":
                haptic("warn");
                break;
              case "count":
                hapticSelection();
                break;
              case "go":
                haptic("medium");
                break;
              case "intro":
                if (v === "land") haptic("medium");
                else if (v === "check") hapticSelection();
                break;
            }
            break;
          }
          case "cleared": {
            if (endedRef.current) break;
            const cur = levelRef.current;
            if (mission ? cur >= mission.last : cur >= maxLevel) {
              endRun(true, MISSION_CLEARED);
              break;
            }
            const next = clampLevel(cur + 1);
            levelRef.current = next;
            setLevelState(next);
            scene.current?.send({ t: "level", level: next, how: "next" });
            break;
          }
        }
      },
      [reduce, introKind, paused, endRun, flash, clampLevel, mission, maxLevel],
    );

    // Level picked from Pause: start that level fresh.
    const pickLevel = (n: number) => {
      const next = clampLevel(n);
      if (next === levelRef.current) return;
      hapticSelection();
      levelRef.current = next;
      setLevelState(next);
      scene.current?.send({ t: "restart", level: next });
    };

    // ---- tilt: calibrate, then stream
    const [tiltDial] = useState(() => new Animated.ValueXY({ x: 0, y: 0 }));
    const fallBack = (why: string) => {
      setNote(why);
      setNeutral(null);
      savePrefs({ ...prefs, mode: "touch" });
    };
    useEffect(() => {
      if (!calibrating) return;
      if (calibCount > 0) {
        hapticSelection();
        const t = setTimeout(() => setCalibCount((c) => c - 1), 800);
        return () => clearTimeout(t);
      }
      let done = false;
      let sub: { remove: () => void } | null = null;
      const fail = (why: string) => {
        if (done) return;
        done = true;
        sub?.remove();
        setCalibrating(false);
        fallBack(why);
      };
      const timer = setTimeout(
        () => fail("No motion sensor answered, so you're toddling with Touch."),
        1600,
      );
      DeviceMotion.isAvailableAsync()
        .then((ok) => {
          if (!ok) {
            clearTimeout(timer);
            fail(
              "This device has no motion sensor, so you're toddling with Touch.",
            );
            return;
          }
          DeviceMotion.setUpdateInterval(33);
          sub = DeviceMotion.addListener((ev) => {
            const g = ev.accelerationIncludingGravity;
            if (!g || done) return;
            done = true;
            clearTimeout(timer);
            sub?.remove();
            setNeutral(readAngles(g));
            setCalibrating(false);
            haptic("success");
          });
        })
        .catch(() => {
          clearTimeout(timer);
          fail("Motion access was refused, so you're toddling with Touch.");
        });
      return () => {
        clearTimeout(timer);
        sub?.remove();
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [calibrating, calibCount]);

    useEffect(() => {
      if (!tiltMode || neutral != null || calibrating) return;
      const t = setTimeout(() => {
        setCalibCount(3);
        setCalibrating(true);
      }, 0);
      return () => clearTimeout(t);
    }, [tiltMode, neutral, calibrating]);

    useEffect(() => {
      if (!tiltMode || neutral == null || paused) return;
      let r = 0;
      let p = 0;
      const full = fullTilt(prefs.sens);
      DeviceMotion.setUpdateInterval(33);
      const sub = DeviceMotion.addListener((ev) => {
        const g = ev.accelerationIncludingGravity;
        if (!g) return;
        const a = readAngles(g);
        // Turn the phone clockwise = walk right (see commit 948ba65).
        const tr = shapeTilt(wrapAngle(a.roll - neutral.roll) / full);
        const tp = shapeTilt(
          -wrapAngle(a.pitch - neutral.pitch) / (full * 0.9),
        );
        r += (tr - r) * TILT_SMOOTH;
        p += (tp - p) * TILT_SMOOTH;
        setSteer(r, p);
        tiltDial.setValue({ x: r, y: p });
      });
      return () => {
        sub.remove();
        setSteer(0, 0);
        tiltDial.setValue({ x: 0, y: 0 });
      };
    }, [tiltMode, neutral, paused, prefs.sens, tiltDial, setSteer]);

    const chooseMode = async (m: Mode) => {
      setNote(null);
      setNeutral(null);
      warmBBGSound();
      if (m === "touch") {
        setSteer(0, 0);
        savePrefs({ ...prefs, mode: "touch" });
        return;
      }
      try {
        const res = await DeviceMotion.requestPermissionsAsync();
        if (!res.granted) {
          fallBack(
            "Motion access wasn't allowed, so you're toddling with Touch.",
          );
          return;
        }
      } catch {
        // No permission prompt on this platform: calibration checks.
      }
      savePrefs({ ...prefs, mode: "tilt" });
    };

    // ---- keyboard: arrows / WASD walk (up climbs or hops, down crawls),
    //      hold Z to wind up, Space or X to bash, Esc pause
    const [knob] = useState(() => new Animated.ValueXY({ x: 0, y: 0 }));
    useEffect(() => {
      if (Platform.OS !== "web" || typeof window === "undefined") return;
      const k = { l: false, r: false, u: false, d: false, w: false };
      let raf = 0;
      const loop = () => {
        const x = k.r && !k.l ? 1 : k.l && !k.r ? -1 : 0;
        const y = k.d && !k.u ? 1 : k.u && !k.d ? -1 : 0;
        if (k.w) setWind(readBBGInput().wind + 0.022);
        if (prefs.mode !== "tilt") {
          setSteer(x, y);
          knob.setValue({ x, y });
        }
        if (!x && !y && !k.w) {
          raf = 0;
          return;
        }
        raf = requestAnimationFrame(loop);
      };
      const set = (e: KeyboardEvent, down: boolean) => {
        const key = e.key.toLowerCase();
        if (key === "arrowleft" || key === "a") k.l = down;
        else if (key === "arrowright" || key === "d") k.r = down;
        else if (key === "arrowup" || key === "w") k.u = down;
        else if (key === "arrowdown" || key === "s") k.d = down;
        else if (key === "z" || key === "shift") k.w = down;
        else if (
          (key === " " || key === "x" || key === "enter") &&
          down &&
          !e.repeat
        ) {
          e.preventDefault();
          bash();
          return;
        } else if (key === "escape" && down) {
          setUserPaused((v) => !v);
          return;
        } else return;
        e.preventDefault();
        warmBBGSound();
        if (!raf) raf = requestAnimationFrame(loop);
      };
      const kd = (e: KeyboardEvent) => set(e, true);
      const ku = (e: KeyboardEvent) => set(e, false);
      window.addEventListener("keydown", kd);
      window.addEventListener("keyup", ku);
      return () => {
        window.removeEventListener("keydown", kd);
        window.removeEventListener("keyup", ku);
        if (raf) cancelAnimationFrame(raf);
      };
    }, [knob, prefs.mode, setSteer, setWind, bash]);

    // ---- layout
    const padL = Math.max(16, insets.left + 10);
    const padR = Math.max(16, insets.right + 10);
    const padT = Math.max(10, insets.top + 8);
    const padB = Math.max(10, insets.bottom + 8);
    const TB = 44;
    const stickD = Math.round(Math.max(118, Math.min(148, H * 0.38)));
    const windH = Math.round(
      Math.max(130, Math.min(200, H - padT - TB - padB - 56)),
    );
    const compact = W < 740;

    const label = levelLabel ? levelLabel(level) : `ROOM · LEVEL ${level}`;
    const boss = tele.boss;
    const objective = boss ? boss.name : (OBJECTIVE[level] ?? "Clean the room");
    const clockMin = CLOCK_START[level - 1] + Math.round(tele.dawn * 40);
    const clock = `0${Math.floor(clockMin / 60)}:${String(clockMin % 60).padStart(2, "0")}`;
    const showHud = !portrait;
    const intro = tele.phase === "intro";
    const rushOn = tele.rush > 0;

    return (
      <View style={styles.root}>
        <SceneView ref={scene} onMessage={onScene} />

        <Animated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            styles.hitEdge,
            { opacity: hitFlash },
          ]}
        />
        {rushOn ? (
          <View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, styles.rushEdge]}
          />
        ) : null}

        {/* ---- top bar */}
        {showHud ? (
          <View
            style={[
              styles.top,
              { left: padL, right: padR, top: padT, height: TB },
            ]}
            pointerEvents="box-none"
          >
            <View style={styles.topLeft} pointerEvents="box-none">
              <GlassButton
                size={TB}
                onPress={() => {
                  hapticSelection();
                  warmBBGSound();
                  setUserPaused(true);
                }}
                label="Pause"
                testID="bbg-pause"
              >
                <View style={styles.pauseIcon} pointerEvents="none">
                  <View style={styles.pauseBar} />
                  <View style={styles.pauseBar} />
                </View>
              </GlassButton>
              {!intro ? (
                <Glass style={[styles.pillPad, styles.lvlPill]}>
                  <Text
                    allowFontScaling={false}
                    numberOfLines={1}
                    style={[styles.micro, ff(F.semi)]}
                  >
                    {label}
                  </Text>
                  <View style={styles.bar}>
                    <LinearGradient
                      colors={[C.flesh, "#ffe7a3"]}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 0 }}
                      style={[
                        styles.barFill,
                        {
                          width: `${Math.round(Math.max(0.02, tele.clean) * 100)}%`,
                        },
                      ]}
                    />
                  </View>
                </Glass>
              ) : null}
            </View>

            {intro && tele.chip ? (
              <View style={styles.topMid} pointerEvents="none">
                <Glass style={[styles.pillPad, styles.chipPill]}>
                  <Text
                    allowFontScaling={false}
                    numberOfLines={1}
                    style={[styles.chipTop, ff(F.bold)]}
                  >
                    {tele.chip}
                  </Text>
                </Glass>
              </View>
            ) : !intro && !compact ? (
              <View style={styles.topMid} pointerEvents="none">
                <Glass
                  style={[
                    styles.pillPad,
                    styles.objPill,
                    rushOn && styles.objRush,
                  ]}
                >
                  {rushOn ? (
                    <Text
                      allowFontScaling={false}
                      numberOfLines={1}
                      style={[styles.obj, ff(F.bold), { color: C.acid }]}
                    >
                      NAPTIME RUSH · {Math.ceil(tele.rush)}s
                    </Text>
                  ) : (
                    <>
                      <Text
                        allowFontScaling={false}
                        numberOfLines={1}
                        style={[styles.obj, ff(F.semi)]}
                      >
                        {objective}
                      </Text>
                      {boss ? (
                        <BossBar
                          hp={boss.hp}
                          max={boss.max}
                          shield={boss.shield}
                        />
                      ) : (
                        <Text
                          allowFontScaling={false}
                          style={[styles.objNum, ff(F.bold)]}
                        >
                          {tele.left} {tele.left === 1 ? "germ" : "germs"} left
                        </Text>
                      )}
                    </>
                  )}
                </Glass>
              </View>
            ) : null}

            {!intro ? (
              <Glass
                style={[styles.pillPad, styles.scorePill]}
                pointerEvents="none"
              >
                <Text
                  allowFontScaling={false}
                  style={[styles.micro, ff(F.semi)]}
                >
                  SCORE
                </Text>
                <Text
                  allowFontScaling={false}
                  style={[styles.scoreNum, ff(F.bold)]}
                >
                  {score.toLocaleString("en-US")}
                </Text>
                {compact ? (
                  <Text
                    allowFontScaling={false}
                    style={[styles.objNumSmall, ff(F.bold)]}
                  >
                    {boss ? `${boss.hp}/${boss.max}` : `${tele.left} left`}
                  </Text>
                ) : null}
                <Hearts lives={lives} reduce={reduce} paused={paused} />
              </Glass>
            ) : (
              <GlassPill
                onPress={() => {
                  hapticSelection();
                  warmBBGSound();
                  scene.current?.send({ t: "skip" });
                }}
                label="Skip the intro"
                testID="bbg-skip"
              >
                <Text
                  allowFontScaling={false}
                  style={[styles.skip, ff(F.bold)]}
                >
                  SKIP ›
                </Text>
              </GlassPill>
            )}
          </View>
        ) : null}

        {/* ---- under the score: stars + the baby monitor */}
        {showHud && !intro ? (
          <View
            style={[styles.under, { left: padL, top: padT + TB + 8 }]}
            pointerEvents="none"
          >
            <Monitor
              blips={tele.blips}
              shhh={tele.outdoor ? 0 : tele.shhh}
              ff={ff}
              reduce={reduce}
            />
            <Glass style={[styles.pillPad, styles.starChip]}>
              <Svg width={13} height={13} viewBox="-7 -7 14 14">
                <Path
                  d="M0 -6 L1.8 -1.9 L6 -1.9 L2.6 0.9 L3.8 5.4 L0 2.7 L-3.8 5.4 L-2.6 0.9 L-6 -1.9 L-1.8 -1.9Z"
                  fill="#F2C46F"
                />
              </Svg>
              <Text
                allowFontScaling={false}
                style={[styles.starText, ff(F.bold)]}
              >
                STARS {tele.stars}/{tele.starsTotal}
              </Text>
            </Glass>
          </View>
        ) : null}

        {/* ---- bottom: caption over stats */}
        {showHud ? (
          <View style={[styles.bottom, { bottom: padB }]} pointerEvents="none">
            {tele.caption ? (
              <Caption text={tele.caption} speaker="" ff={ff} reduce={reduce} />
            ) : null}
            {!intro ? (
              <Glass style={styles.stats}>
                <Stat
                  label="CLEAN"
                  value={`${Math.round(tele.clean * 100)}`}
                  unit="%"
                  ff={ff}
                />
                <View style={styles.statDiv} />
                <View style={styles.stat}>
                  <Text
                    allowFontScaling={false}
                    style={[styles.micro, ff(F.semi)]}
                  >
                    COMBO
                  </Text>
                  <Text
                    allowFontScaling={false}
                    style={[
                      styles.statVal,
                      ff(F.bold),
                      tele.combo >= tele.need - 2 &&
                        tele.combo > 0 && { color: C.acid },
                    ]}
                  >
                    ×{tele.combo}
                    <Text style={[styles.statUnit, ff(F.med)]}>
                      {" "}
                      /{tele.need}
                    </Text>
                  </Text>
                </View>
                <View style={styles.statDiv} />
                <MeterStat
                  label={
                    tele.outdoor
                      ? `DAWN · ${clock}`
                      : tele.hidden
                        ? "SHHH · HUM"
                        : "SHHH"
                  }
                  value={tele.outdoor ? tele.dawn : tele.shhh / 100}
                  dawn={tele.outdoor}
                  ff={ff}
                />
              </Glass>
            ) : null}
          </View>
        ) : null}

        {/* ---- left: toddle */}
        {showHud && playing ? (
          tiltMode ? (
            <View
              style={{ position: "absolute", left: padL, bottom: padB }}
              pointerEvents="none"
            >
              <TiltBall dial={tiltDial} size={stickD} ff={ff} />
            </View>
          ) : (
            <Joystick
              knob={knob}
              size={stickD}
              left={padL}
              bottom={padB}
              disabled={paused}
              onMove={setSteer}
              ff={ff}
            />
          )
        ) : null}

        {/* ---- right: BASH + wind-up */}
        {showHud && playing ? (
          <View
            style={[styles.right, { right: padR, bottom: padB }]}
            pointerEvents="box-none"
          >
            <BashButton
              onPress={bash}
              tier={rushOn ? 3 : TIER(windPct / 100)}
              rush={rushOn}
              disabled={paused}
              ff={ff}
            />
            <View style={{ alignItems: "center" }}>
              <Text
                allowFontScaling={false}
                style={[styles.ctlLabelTop, ff(F.semi)]}
              >
                Wind-up
              </Text>
              <WindUp
                value={wind}
                pct={windPct}
                height={windH}
                disabled={paused}
                onChange={setWind}
                ff={ff}
              />
            </View>
          </View>
        ) : null}

        {/* ---- the Freeze */}
        {showHud && tele.freeze !== 0 && !userPaused ? (
          <FreezeBanner state={tele.freeze} ff={ff} />
        ) : null}

        {/* ---- overlays */}
        {portrait ? (
          <View style={[StyleSheet.absoluteFill, styles.cover]}>
            <RotateIcon reduce={reduce} />
            <Text
              allowFontScaling={false}
              style={[styles.coverTitle, ff(F.bold)]}
            >
              Rotate your phone to play Baby Basha Germ
            </Text>
            <Text allowFontScaling={false} style={[styles.coverSub, ff(F.med)]}>
              Officer BB is waiting.
            </Text>
          </View>
        ) : calibrating ? (
          <View style={[StyleSheet.absoluteFill, styles.cover]}>
            <Text
              allowFontScaling={false}
              style={[styles.coverTitle, ff(F.bold)]}
            >
              Hold your phone comfortably
            </Text>
            <Text allowFontScaling={false} style={[styles.coverSub, ff(F.med)]}>
              This position becomes standing still.
            </Text>
            <View style={styles.calRing}>
              <Text
                allowFontScaling={false}
                style={[styles.calNum, ff(F.bold)]}
              >
                {calibCount > 0 ? calibCount : "✓"}
              </Text>
            </View>
          </View>
        ) : userPaused && !ended ? (
          <PauseMenu
            ff={ff}
            label={intro ? "Night watch" : label}
            level={level}
            minLevel={minLevel}
            maxLevel={maxLevel}
            prefs={prefs}
            onResume={() => {
              hapticSelection();
              warmBBGSound();
              setUserPaused(false);
            }}
            onLevel={pickLevel}
            onRestart={
              onRestart
                ? () => {
                    hapticSelection();
                    onRestart();
                  }
                : () => {
                    hapticSelection();
                    scoreRef.current = 0;
                    livesRef.current = 3;
                    setScore(0);
                    setLives(3);
                    scene.current?.send({
                      t: "restart",
                      level: levelRef.current,
                    });
                    setUserPaused(false);
                  }
            }
            onMissions={onMissions}
            onExit={() => {
              hapticSelection();
              resetBBGVisit();
              onBack?.();
            }}
            onMode={(m) => {
              if (m === prefs.mode) return;
              hapticSelection();
              void chooseMode(m);
              if (m === "tilt") setUserPaused(false);
            }}
            onHaptics={(v) => savePrefs({ ...prefs, haptics: v })}
          />
        ) : null}

        {note && !paused ? (
          <Pressable
            onPress={() => setNote(null)}
            style={[styles.note, { top: padT + TB + 12 }]}
          >
            <Text allowFontScaling={false} style={[styles.noteText, ff(F.med)]}>
              {note}
            </Text>
          </Pressable>
        ) : null}
      </View>
    );
  },
);

function readBBG_rush() {
  return readBBG().rush > 0;
}

// ---------------------------------------------------------------- new pieces

function BossBar({
  hp,
  max,
  shield,
}: {
  hp: number;
  max: number;
  shield: number;
}) {
  return (
    <View
      style={styles.bossBar}
      accessible
      accessibilityLabel={`Boss ${hp} of ${max}`}
    >
      <View style={styles.bossTrack}>
        <LinearGradient
          colors={["#ff6b9a", "#ffc65c"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={{
            height: "100%",
            width: `${Math.round((hp / max) * 100)}%`,
            borderRadius: 4,
          }}
        />
      </View>
      {shield > 0 ? (
        <View style={[styles.shieldPip, { width: 10 + shield * 6 }]} />
      ) : null}
    </View>
  );
}

function MeterStat({
  label,
  value,
  dawn,
  ff,
}: {
  label: string;
  value: number;
  dawn: boolean;
  ff: FF;
}) {
  const v = Math.max(0, Math.min(1, value));
  const hot = !dawn && v >= 0.75;
  return (
    <View style={[styles.stat, { width: 136 }]}>
      <Text
        allowFontScaling={false}
        numberOfLines={1}
        style={[styles.micro, ff(F.semi), hot && { color: "#ffb1c4" }]}
      >
        {label}
      </Text>
      <View style={styles.meter}>
        <LinearGradient
          colors={
            dawn
              ? ["#6a7bd8", "#ffb07a"]
              : ["#7ee0c3", hot ? "#ff6b9a" : "#ffc65c"]
          }
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={{
            height: "100%",
            width: `${Math.max(3, Math.round(v * 100))}%`,
            borderRadius: 4,
          }}
        />
      </View>
    </View>
  );
}

/** The baby monitor: germs green, star stickers gold, bosses pink;
 *  germs out of range sit on the rim. Its red light blinks with noise. */
function Monitor({
  blips,
  shhh,
  ff,
  reduce,
}: {
  blips: Blip[];
  shhh: number;
  ff: FF;
  reduce: boolean;
}) {
  const D = 72;
  const [sweep] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduce) return;
    const loop = Animated.loop(
      Animated.timing(sweep, {
        toValue: 1,
        duration: 2600,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [sweep, reduce]);
  const rot = sweep.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "360deg"],
  });
  const r = D / 2 - 4;
  return (
    <View
      style={[styles.monitor, { width: D, height: D, borderRadius: D / 2 }]}
      accessible
      accessibilityLabel={`Baby monitor: ${blips.filter((b) => b[2] === 0 || b[2] === 3).length} germs`}
    >
      <Svg width={D} height={D} style={StyleSheet.absoluteFill}>
        <Circle
          cx={D / 2}
          cy={D / 2}
          r={12}
          fill="none"
          stroke="rgba(196,181,253,0.28)"
        />
        <Circle
          cx={D / 2}
          cy={D / 2}
          r={24}
          fill="none"
          stroke="rgba(196,181,253,0.28)"
        />
        <Line
          x1={D / 2}
          y1={2}
          x2={D / 2}
          y2={D - 2}
          stroke="rgba(196,181,253,0.18)"
        />
        <Line
          x1={2}
          y1={D / 2}
          x2={D - 2}
          y2={D / 2}
          stroke="rgba(196,181,253,0.18)"
        />
        {blips.map((b, i) => (
          <Circle
            key={i}
            cx={D / 2 + b[0] * r}
            cy={D / 2 + b[1] * r}
            r={b[2] === 2 ? 4.2 : b[2] === 1 ? 2.2 : b[2] === 3 ? 2.2 : 2.8}
            fill={b[2] === 1 ? "#F2C46F" : b[2] === 2 ? "#ff6b9a" : C.germ}
            opacity={b[2] === 3 ? 0.55 : 1}
          />
        ))}
        <Circle cx={D / 2} cy={D / 2} r={4} fill="#fff" />
        <Circle
          cx={D / 2}
          cy={D / 2}
          r={7}
          fill="none"
          stroke="rgba(255,255,255,0.5)"
        />
      </Svg>
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { transform: [{ rotate: rot }] }]}
      >
        <Svg width={D} height={D}>
          <Path
            d={`M${D / 2} ${D / 2} L${D / 2} 2 A${D / 2 - 2} ${D / 2 - 2} 0 0 1 ${D / 2 + 25} ${13}Z`}
            fill="rgba(167,139,250,0.3)"
          />
        </Svg>
      </Animated.View>
      <View
        style={[
          styles.monLed,
          {
            opacity: shhh > 10 ? 0.35 + (shhh / 100) * 0.65 : 0.25,
            backgroundColor: shhh >= 75 ? "#ff3d6a" : "#ff8aa5",
          },
        ]}
      />
      <Text allowFontScaling={false} style={[styles.monText, ff(F.semi)]}>
        MONITOR
      </Text>
    </View>
  );
}

function BashButton({
  onPress,
  tier,
  rush,
  disabled,
  ff,
}: {
  onPress: () => void;
  tier: number;
  rush: boolean;
  disabled: boolean;
  ff: FF;
}) {
  const D = 70;
  return (
    <Pressable
      onPressIn={disabled ? undefined : onPress}
      accessibilityRole="button"
      accessibilityLabel={`Bash, ${TIER_NAME[tier].toLowerCase()}`}
      testID="bbg-bash"
      hitSlop={10}
      style={(s) => [
        { width: D, height: D, borderRadius: D / 2, marginBottom: 14 },
        focusRing(s),
        s.pressed && { transform: [{ scale: 0.92 }] },
      ]}
    >
      <View
        style={[
          styles.bashGlow,
          { borderRadius: D / 2, shadowColor: rush ? C.acid : C.flesh },
        ]}
      />
      <LinearGradient
        colors={
          rush
            ? ["rgba(255,231,163,0.7)", "rgba(200,120,40,0.6)"]
            : ["rgba(196,160,255,0.5)", "rgba(90,40,190,0.55)"]
        }
        style={[
          StyleSheet.absoluteFill,
          {
            borderRadius: D / 2,
            borderWidth: 1.5,
            borderColor:
              tier === 3 || rush
                ? "rgba(255,230,160,0.9)"
                : "rgba(255,255,255,0.4)",
          },
        ]}
      />
      <View style={styles.bashInner} pointerEvents="none">
        <Text allowFontScaling={false} style={[styles.bashText, ff(F.bold)]}>
          BASH
        </Text>
        <Text
          allowFontScaling={false}
          style={[
            styles.bashTier,
            ff(F.bold),
            { color: tier === 3 || rush ? C.acid : C.flesh },
          ]}
        >
          {rush ? "RUSH" : TIER_NAME[tier]}
        </Text>
      </View>
    </Pressable>
  );
}

/** Wind-up drag maths, outside render (gestures are built once). */
class WindCtl {
  private track = 150;
  private top = 27;
  private last = -1;
  constructor(private onChange: (v: number) => void) {}
  sync(track: number, top: number, onChange: (v: number) => void) {
    this.track = track;
    this.top = top;
    this.onChange = onChange;
  }
  set(y: number) {
    const v = Math.max(0, Math.min(1, 1 - (y - this.top) / this.track));
    this.onChange(v);
    const click = Math.round(v * 12);
    if (click !== this.last) {
      if (this.last >= 0 && click > this.last) {
        hapticSelection();
        bbgCue("tick");
      }
      this.last = click;
    }
  }
}

/** The wind-up: drag up to wind the rattle; it clicks at Big and Mega
 *  and snaps back to 0 after every bash. */
function WindUp({
  value,
  pct,
  height,
  disabled,
  onChange,
  ff,
}: {
  value: Animated.Value;
  pct: number;
  height: number;
  disabled: boolean;
  onChange: (v: number) => void;
  ff: FF;
}) {
  const W = 54;
  const bubble = 46;
  const pad = 6;
  const track = height - pad * 2 - bubble;
  const [ctl] = useState(() => new WindCtl(onChange));
  useEffect(
    () => ctl.sync(track, pad + bubble / 2, onChange),
    [ctl, track, onChange],
  );
  const gesture = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .minDistance(0)
        .shouldCancelWhenOutside(false)
        .enabled(!disabled)
        .onBegin((e) => {
          warmBBGSound();
          ctl.set(e.y);
        })
        .onUpdate((e) => ctl.set(e.y)),
    [disabled, ctl],
  );
  const bubbleY = value.interpolate({
    inputRange: [0, 1],
    outputRange: [pad + track, pad],
  });
  const fillH = value.interpolate({
    inputRange: [0, 1],
    outputRange: [bubble / 2 + pad, height],
  });
  const tier = TIER(pct / 100);
  return (
    <GestureDetector gesture={gesture}>
      <View
        style={{ width: W, height }}
        testID="bbg-wind"
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Wind-up"
        accessibilityValue={{
          min: 0,
          max: 100,
          now: pct,
          text: TIER_NAME[tier],
        }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(e) =>
          onChange(
            (pct + (e.nativeEvent.actionName === "increment" ? 34 : -34)) / 100,
          )
        }
      >
        <Glass
          style={[StyleSheet.absoluteFill, { borderRadius: W / 2 }]}
          pointerEvents="none"
        />
        <Animated.View
          pointerEvents="none"
          style={[styles.thrFillWrap, { height: fillH, borderRadius: W / 2 }]}
        >
          <LinearGradient
            colors={["#ffe7a3", C.flesh, "#7c3aed"]}
            locations={[0, 0.45, 1]}
            start={{ x: 0, y: 0 }}
            end={{ x: 0, y: 1 }}
            style={[
              StyleSheet.absoluteFill,
              { borderRadius: W / 2, opacity: 0.92 },
            ]}
          />
        </Animated.View>
        {[0.34, 0.67].map((n) => (
          <View
            key={n}
            pointerEvents="none"
            style={[
              styles.notch,
              { top: pad + bubble / 2 + (1 - n) * track - 1 },
            ]}
          />
        ))}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.bubble,
            {
              width: bubble,
              height: bubble,
              borderRadius: bubble / 2,
              left: (W - bubble) / 2,
              transform: [{ translateY: bubbleY }],
              borderWidth: tier === 3 ? 3 : 0,
              borderColor: "rgba(255,217,138,0.7)",
            },
          ]}
        >
          <Text
            allowFontScaling={false}
            style={[styles.bubbleText, ff(F.bold)]}
          >
            {pct}
          </Text>
          <Text
            allowFontScaling={false}
            style={[styles.bubbleTier, ff(F.bold)]}
          >
            {TIER_NAME[tier]}
          </Text>
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

function FreezeBanner({ state, ff }: { state: number; ff: FF }) {
  const title =
    state === -1 ? "BACK TO BED!" : state === -2 ? "PHEW!" : "FREEZE!";
  const sub =
    state === -1
      ? "Mum saw you move."
      : state === -2
        ? "\u201CMust be the cat.\u201D"
        : state === 4
          ? "The hallway light is on\u2026"
          : "Don't touch anything!";
  return (
    <View
      pointerEvents="none"
      style={styles.freezeWrap}
      accessibilityLiveRegion="assertive"
    >
      <Text
        allowFontScaling={false}
        style={[
          styles.freezeTitle,
          ff(F.bold),
          state === -1 && { color: "#ff9ab4" },
          state === -2 && { color: C.teal },
        ]}
      >
        {title}
      </Text>
      <Text allowFontScaling={false} style={[styles.freezeSub, ff(F.semi)]}>
        {sub}
      </Text>
      {state >= 1 && state <= 3 ? (
        <View style={styles.freezeRing}>
          <Text allowFontScaling={false} style={[styles.freezeNum, ff(F.bold)]}>
            {state}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

// ---------------------------------------------------------------- shared pieces (from Innards)
// ---------------------------------------------------------------- pieces
type FF = (f: string) => object;

/** Web keyboard focus ring (react-native-web passes `focused`).
 *  Shown only after a key press, like :focus-visible. */
let keyboardNav = false;
if (Platform.OS === "web" && typeof window !== "undefined") {
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Tab" || e.key === "Enter" || e.key === " ")
        keyboardNav = true;
    },
    true,
  );
  window.addEventListener(
    "pointerdown",
    () => {
      keyboardNav = false;
    },
    true,
  );
}
function focusRing(s: unknown): StyleProp<ViewStyle> {
  return keyboardNav && (s as { focused?: boolean }).focused
    ? styles.focus
    : null;
}

function Glass({
  style,
  children,
  pointerEvents,
}: {
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
  pointerEvents?: "none" | "box-none" | "auto";
}) {
  return (
    <View style={[styles.glassShadow, style]} pointerEvents={pointerEvents}>
      <View
        style={[StyleSheet.absoluteFill, styles.glassClip]}
        pointerEvents="none"
      >
        <BlurView intensity={28} tint="dark" style={StyleSheet.absoluteFill} />
        <View style={[StyleSheet.absoluteFill, styles.glassFill]} />
        <View style={styles.glassHi} />
      </View>
      {children}
    </View>
  );
}

function GlassButton({
  size,
  onPress,
  label,
  testID,
  children,
}: {
  size: number;
  onPress: () => void;
  label: string;
  testID: string;
  children: React.ReactNode;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      hitSlop={8}
      style={(s) => [
        { width: size, height: size, borderRadius: size / 2 },
        focusRing(s),
        s.pressed && { transform: [{ scale: 0.94 }] },
      ]}
    >
      <Glass
        style={[
          StyleSheet.absoluteFill,
          {
            borderRadius: size / 2,
            alignItems: "center",
            justifyContent: "center",
          },
        ]}
      >
        {children}
      </Glass>
    </Pressable>
  );
}

function GlassPill({
  onPress,
  label,
  testID,
  active,
  style,
  children,
}: {
  onPress: () => void;
  label: string;
  testID: string;
  active?: boolean;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={active != null ? { selected: active } : undefined}
      testID={testID}
      hitSlop={6}
      style={(s) => [
        styles.pillBtn,
        style,
        focusRing(s),
        s.pressed && { transform: [{ scale: 0.95 }] },
      ]}
    >
      {active ? (
        <View style={[StyleSheet.absoluteFill, styles.acidFill]} />
      ) : (
        <Glass style={[StyleSheet.absoluteFill, styles.pillRadius]} />
      )}
      {children}
    </Pressable>
  );
}

function Hearts({
  lives,
  reduce,
  paused,
}: {
  lives: number;
  reduce: boolean;
  paused: boolean;
}) {
  const [beat] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduce || paused) {
      beat.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(beat, {
          toValue: 1,
          duration: 120,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(beat, {
          toValue: 0.3,
          duration: 120,
          easing: Easing.in(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(beat, {
          toValue: 0.7,
          duration: 110,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(beat, {
          toValue: 0,
          duration: 200,
          easing: Easing.in(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.delay(280),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [beat, reduce, paused]);
  const scale = beat.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.14],
  });
  return (
    <View
      style={styles.hearts}
      accessible
      accessibilityLabel={`${lives} of 3 hearts`}
    >
      {[0, 1, 2].map((i) => {
        const on = i < lives;
        return (
          <Animated.View
            key={i}
            style={[
              on && Platform.OS !== "web" && styles.heartGlow,
              on && { transform: [{ scale }] },
            ]}
          >
            <Svg width={17} height={16} viewBox="0 0 24 22">
              <Path
                d="M12 21 C5 15 1 11 1 6.5 1 3.4 3.5 1 6.6 1 8.8 1 10.8 2.2 12 4 13.2 2.2 15.2 1 17.4 1 20.5 1 23 3.4 23 6.5 23 11 19 15 12 21Z"
                fill={on ? C.heart : C.heartOff}
              />
              {on ? (
                <Path
                  d="M6 5.2 C7.2 4 8.6 4.1 9.4 4.9"
                  stroke="rgba(255,255,255,0.55)"
                  strokeWidth={1.6}
                  strokeLinecap="round"
                  fill="none"
                />
              ) : null}
            </Svg>
          </Animated.View>
        );
      })}
    </View>
  );
}

function Stat({
  label,
  value,
  unit,
  ff,
}: {
  label: string;
  value: string;
  unit: string;
  ff: FF;
}) {
  return (
    <View style={styles.stat}>
      <Text allowFontScaling={false} style={[styles.micro, ff(F.semi)]}>
        {label}
      </Text>
      <Text allowFontScaling={false} style={[styles.statVal, ff(F.bold)]}>
        {value}
        {unit ? (
          <Text style={[styles.statUnit, ff(F.med)]}> {unit}</Text>
        ) : null}
      </Text>
    </View>
  );
}

function Caption({
  text,
  speaker,
  ff,
  reduce,
}: {
  text: string;
  speaker: string;
  ff: FF;
  reduce: boolean;
}) {
  const [shown, setShown] = useState({ text, speaker });
  const [o] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (reduce || (text === shown.text && speaker === shown.speaker)) return;
    Animated.timing(o, {
      toValue: 0,
      duration: 180,
      useNativeDriver: true,
    }).start(() => {
      setShown({ text, speaker });
      Animated.timing(o, {
        toValue: 1,
        duration: 260,
        useNativeDriver: true,
      }).start();
    });
  }, [text, speaker, shown, o, reduce]);
  const view = reduce ? { text, speaker } : shown;
  return (
    <Animated.View
      style={{ opacity: o, marginBottom: 8, maxWidth: "62%" }}
      accessibilityLiveRegion="polite"
    >
      <Glass style={[styles.pillPad, styles.caption]}>
        <Text
          allowFontScaling={false}
          numberOfLines={2}
          style={[styles.captionText, ff(F.med)]}
        >
          {view.speaker ? (
            <Text style={[{ color: C.flesh }, ff(F.semi)]}>
              {view.speaker}:{" "}
            </Text>
          ) : null}
          {view.text}
        </Text>
      </Glass>
    </Animated.View>
  );
}

/** Fixed glass joystick; the coral knob eases back to centre. */
class StickCtl {
  private cx = 0;
  private cy = 0;
  private r = 50;
  private edge = false;
  constructor(
    private knob: Animated.ValueXY,
    private onMove: (x: number, y: number) => void,
  ) {}
  sync(r: number, onMove: (x: number, y: number) => void) {
    this.r = r;
    this.onMove = onMove;
  }
  begin(x: number, y: number, size: number) {
    this.knob.stopAnimation();
    this.cx = size / 2;
    this.cy = size / 2;
    this.move(x, y);
  }
  move(x: number, y: number) {
    let dx = (x - this.cx) / this.r;
    let dy = (y - this.cy) / this.r;
    const m = Math.hypot(dx, dy);
    if (m > 1) {
      dx /= m;
      dy /= m;
    }
    const shape = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), 1.25);
    this.onMove(shape(dx), shape(dy));
    this.knob.setValue({ x: dx, y: dy });
    const edge = m >= 0.98;
    if (edge && !this.edge) hapticSelection();
    this.edge = edge;
  }
  release() {
    this.onMove(0, 0);
    this.edge = false;
    Animated.spring(this.knob, {
      toValue: { x: 0, y: 0 },
      useNativeDriver: false,
      friction: 7,
      tension: 70,
    }).start();
  }
}

function Joystick({
  knob,
  size,
  left,
  bottom,
  disabled,
  onMove,
  ff,
}: {
  knob: Animated.ValueXY;
  size: number;
  left: number;
  bottom: number;
  disabled: boolean;
  onMove: (x: number, y: number) => void;
  ff: FF;
}) {
  const kD = Math.round(size * 0.38);
  const travel = (size - kD) / 2 - 4;
  const [ctl] = useState(() => new StickCtl(knob, onMove));
  useEffect(() => ctl.sync(travel, onMove), [ctl, travel, onMove]);
  const gesture = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .minDistance(0)
        .shouldCancelWhenOutside(false)
        .enabled(!disabled)
        .onBegin((e) => {
          warmBBGSound();
          ctl.begin(e.x, e.y, size);
        })
        .onUpdate((e) => ctl.move(e.x, e.y))
        .onFinalize(() => ctl.release()),
    [ctl, disabled, size],
  );
  return (
    <View
      style={{ position: "absolute", left, bottom, alignItems: "center" }}
      pointerEvents="box-none"
    >
      <GestureDetector gesture={gesture}>
        <View
          style={{ width: size, height: size, borderRadius: size / 2 }}
          testID="bbg-stick"
          accessible
          accessibilityLabel="Toddle. Drag to walk. Up climbs or hops, down crawls."
        >
          <Glass
            style={[StyleSheet.absoluteFill, { borderRadius: size / 2 }]}
            pointerEvents="none"
          />
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              left: size * 0.18,
              top: size * 0.18,
              width: size * 0.64,
              height: size * 0.64,
              borderRadius: size * 0.32,
              borderWidth: 1.5,
              borderStyle: "dashed",
              borderColor: "rgba(225,210,255,0.3)",
            }}
          />
          <Animated.View
            pointerEvents="none"
            style={{
              position: "absolute",
              left: (size - kD) / 2,
              top: (size - kD) / 2,
              width: kD,
              height: kD,
              borderRadius: kD / 2,
              transform: [
                {
                  translateX: knob.x.interpolate({
                    inputRange: [-1, 1],
                    outputRange: [-travel, travel],
                  }),
                },
                {
                  translateY: knob.y.interpolate({
                    inputRange: [-1, 1],
                    outputRange: [-travel, travel],
                  }),
                },
              ],
            }}
          >
            <View style={[styles.knobShadow, { borderRadius: kD / 2 }]}>
              <LinearGradient
                colors={["#ffffff", "#ddd0ff", C.coral]}
                locations={[0, 0.38, 1]}
                start={{ x: 0.3, y: 0.15 }}
                end={{ x: 0.8, y: 1 }}
                style={{ width: kD, height: kD, borderRadius: kD / 2 }}
              />
              <View
                style={{
                  position: "absolute",
                  left: kD * 0.2,
                  top: kD * 0.1,
                  width: kD * 0.42,
                  height: kD * 0.2,
                  borderRadius: kD * 0.1,
                  backgroundColor: "rgba(255,255,255,0.45)",
                  transform: [{ rotate: "-18deg" }],
                }}
              />
            </View>
          </Animated.View>
        </View>
      </GestureDetector>
      <Text allowFontScaling={false} style={[styles.ctlLabel, ff(F.semi)]}>
        Toddle
      </Text>
    </View>
  );
}

function TiltBall({
  dial,
  size,
  ff,
}: {
  dial: Animated.ValueXY;
  size: number;
  ff: FF;
}) {
  const d = size * 0.8;
  return (
    <View style={{ width: size, alignItems: "center" }}>
      <Glass
        style={{
          width: d,
          height: d,
          borderRadius: d / 2,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Animated.View
          style={{
            width: d * 0.3,
            height: d * 0.3,
            borderRadius: d * 0.15,
            backgroundColor: C.coral,
            transform: [
              {
                translateX: dial.x.interpolate({
                  inputRange: [-1, 1],
                  outputRange: [-d * 0.3, d * 0.3],
                }),
              },
              {
                translateY: dial.y.interpolate({
                  inputRange: [-1, 1],
                  outputRange: [-d * 0.3, d * 0.3],
                }),
              },
            ],
          }}
        />
      </Glass>
      <Text allowFontScaling={false} style={[styles.ctlLabel, ff(F.semi)]}>
        Tilt to toddle
      </Text>
    </View>
  );
}

function RotateIcon({ reduce }: { reduce: boolean }) {
  const [a] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduce) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(500),
        Animated.timing(a, {
          toValue: 1,
          duration: 900,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.delay(700),
        Animated.timing(a, { toValue: 0, duration: 0, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [a, reduce]);
  return (
    <Animated.View
      style={[
        styles.phoneIcon,
        {
          transform: [
            {
              rotate: a.interpolate({
                inputRange: [0, 1],
                outputRange: ["0deg", "-90deg"],
              }),
            },
          ],
        },
      ]}
    />
  );
}

function PauseMenu({
  ff,
  label,
  level,
  minLevel,
  maxLevel,
  prefs,
  onResume,
  onLevel,
  onRestart,
  onMissions,
  onExit,
  onMode,
  onHaptics,
}: {
  ff: FF;
  label: string;
  level: number;
  minLevel: number;
  maxLevel: number;
  prefs: Prefs;
  onResume: () => void;
  onLevel: (n: number) => void;
  onRestart: () => void;
  onMissions?: () => void;
  onExit: () => void;
  onMode: (m: Mode) => void;
  onHaptics: (v: boolean) => void;
}) {
  const sound = useBBGSoundPrefs();
  const span = maxLevel - minLevel + 1;
  const rel = level - minLevel + 1;
  const big = (text: string, onPress: () => void, testID: string) => (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      testID={testID}
      style={(s) => [
        styles.menuBtn,
        focusRing(s),
        s.pressed && { transform: [{ scale: 0.97 }] },
      ]}
    >
      <Glass
        style={[StyleSheet.absoluteFill, styles.pillRadius]}
        pointerEvents="none"
      />
      <Text allowFontScaling={false} style={[styles.menuText, ff(F.semi)]}>
        {text}
      </Text>
    </Pressable>
  );
  const chip = (
    on: boolean,
    text: string,
    onPress: () => void,
    testID: string,
    a11y: string,
  ) => (
    <Pressable
      onPress={onPress}
      accessibilityRole="switch"
      accessibilityState={{ checked: on }}
      accessibilityLabel={a11y}
      testID={testID}
      hitSlop={4}
      style={(s) => [styles.chip, on && styles.chipOn, focusRing(s)]}
    >
      <Text
        allowFontScaling={false}
        style={[styles.chipText, ff(F.semi), on && { color: C.bg }]}
      >
        {text}
      </Text>
    </Pressable>
  );
  return (
    <View style={[StyleSheet.absoluteFill, styles.dimWrap]}>
      <BlurView intensity={40} tint="dark" style={StyleSheet.absoluteFill} />
      <View style={[StyleSheet.absoluteFill, styles.dim]} />
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={onResume}
        accessibilityLabel="Close pause menu"
      />
      <View style={styles.menu}>
        <Text
          allowFontScaling={false}
          numberOfLines={1}
          style={[styles.menuEyebrow, ff(F.semi)]}
        >
          PAUSED · {label}
        </Text>
        <Pressable
          onPress={onResume}
          accessibilityRole="button"
          testID="bbg-resume"
          style={(s) => [
            styles.menuBtn,
            styles.resume,
            focusRing(s),
            s.pressed && { transform: [{ scale: 0.97 }] },
          ]}
        >
          <LinearGradient
            colors={[C.coral, C.flesh]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={[StyleSheet.absoluteFill, styles.pillRadius]}
          />
          <Text
            allowFontScaling={false}
            style={[styles.menuText, ff(F.bold), { color: "#2a0b5e" }]}
          >
            Resume
          </Text>
        </Pressable>
        <View style={styles.menuBtn}>
          <Glass
            style={[StyleSheet.absoluteFill, styles.pillRadius]}
            pointerEvents="none"
          />
          <Pressable
            onPress={() => onLevel(level - 1)}
            disabled={level <= minLevel}
            accessibilityRole="button"
            accessibilityLabel="Previous level"
            testID="bbg-level-down"
            hitSlop={8}
            style={(s) => [
              styles.stepBtn,
              level <= minLevel && { opacity: 0.3 },
              focusRing(s),
            ]}
          >
            <Feather name="minus" size={18} color={C.ink} />
          </Pressable>
          <Text
            allowFontScaling={false}
            style={[
              styles.menuText,
              ff(F.semi),
              { flex: 1, textAlign: "center" },
            ]}
          >
            Level {rel} of {span}
          </Text>
          <Pressable
            onPress={() => onLevel(level + 1)}
            disabled={level >= maxLevel}
            accessibilityRole="button"
            accessibilityLabel="Next level"
            testID="bbg-level-up"
            hitSlop={8}
            style={(s) => [
              styles.stepBtn,
              level >= maxLevel && { opacity: 0.3 },
              focusRing(s),
            ]}
          >
            <Feather name="plus" size={18} color={C.ink} />
          </Pressable>
        </View>
        {big("Restart room", onRestart, "bbg-restart")}
        {onMissions ? big("Room select", onMissions, "bbg-missions") : null}
        {big("Exit to Salihub", onExit, "bbg-exit")}
        <View style={styles.chips}>
          <Pressable
            onPress={() => {
              hapticSelection();
              warmBBGSound();
              setBBGSound({ ...sound, muted: !sound.muted });
            }}
            accessibilityRole="switch"
            accessibilityState={{ checked: !sound.muted }}
            accessibilityLabel={
              sound.muted
                ? "Sound off. Tap to turn on"
                : "Sound on. Tap to mute"
            }
            testID="bbg-mute"
            hitSlop={6}
            style={(s) => [
              styles.chip,
              !sound.muted && styles.chipOn,
              focusRing(s),
            ]}
          >
            <Feather
              name={sound.muted ? "volume-x" : "volume-2"}
              size={15}
              color={sound.muted ? C.ink : C.bg}
            />
          </Pressable>
          <View style={styles.vol}>
            {[0.2, 0.4, 0.6, 0.8, 1].map((v) => (
              <Pressable
                key={v}
                onPress={() => {
                  hapticSelection();
                  warmBBGSound();
                  setBBGSound({ muted: false, volume: v });
                }}
                hitSlop={5}
                accessibilityRole="button"
                accessibilityLabel={`Volume ${Math.round(v * 5)} of 5`}
                testID={`bbg-vol-${Math.round(v * 5)}`}
                style={styles.volHit}
              >
                <View
                  style={[
                    styles.volPip,
                    { height: 6 + v * 14 },
                    !sound.muted &&
                      sound.volume >= v - 0.01 && { backgroundColor: C.flesh },
                  ]}
                />
              </Pressable>
            ))}
          </View>
          {chip(
            prefs.haptics,
            "Haptics",
            () => {
              hapticSelection();
              onHaptics(!prefs.haptics);
            },
            "bbg-haptics",
            prefs.haptics ? "Haptics on" : "Haptics off",
          )}
          {chip(
            prefs.mode === "tilt",
            prefs.mode === "tilt" ? "Tilt" : "Touch",
            () => onMode(prefs.mode === "tilt" ? "touch" : "tilt"),
            "bbg-mode",
            prefs.mode === "tilt"
              ? "Steering with tilt. Tap for touch"
              : "Steering with touch. Tap for tilt",
          )}
        </View>
      </View>
    </View>
  );
}

// ---------------------------------------------------------------- styles
const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: C.bg,
    overflow: "hidden",
    ...(Platform.OS === "web" ? ({ userSelect: "none" } as object) : null),
  },
  hitEdge: { borderWidth: 12, borderColor: "rgba(255,90,130,0.5)" },
  glassShadow: {
    borderRadius: 999,
    shadowColor: "#000",
    shadowOpacity: 0.35,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
  },
  glassClip: {
    borderRadius: 999,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: C.glassLine,
  },
  glassFill: { backgroundColor: C.glass },
  glassHi: {
    position: "absolute",
    top: 0,
    left: "12%",
    right: "12%",
    height: 1,
    backgroundColor: C.glassHi,
  },
  pillRadius: { borderRadius: 999 },
  pillPad: { paddingHorizontal: 16, justifyContent: "center" },
  focus: {
    ...(Platform.OS === "web"
      ? ({
          outlineStyle: "solid",
          outlineWidth: 2,
          outlineColor: C.teal,
          outlineOffset: 2,
        } as object)
      : null),
  },
  top: {
    position: "absolute",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  topLeft: { flexDirection: "row", alignItems: "center", gap: 10 },
  topMid: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  lvlPill: { height: 44, minWidth: 190, paddingVertical: 8 },
  micro: { color: C.mute, fontSize: 10.5, letterSpacing: 1.6 },
  bar: {
    height: 3,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.12)",
    marginTop: 6,
    overflow: "hidden",
  },
  barFill: { height: 3, borderRadius: 2 },
  objPill: { height: 44, flexDirection: "row", alignItems: "center", gap: 10 },
  obj: { color: C.ink, fontSize: 14.5 },
  objNum: { color: C.amber, fontSize: 14.5, fontVariant: ["tabular-nums"] },
  objNumSmall: {
    color: C.amber,
    fontSize: 12.5,
    fontVariant: ["tabular-nums"],
    marginLeft: 2,
  },
  scorePill: { height: 44, flexDirection: "row", alignItems: "center", gap: 8 },
  scoreNum: {
    color: C.ink,
    fontSize: 18,
    fontVariant: ["tabular-nums"],
    minWidth: 18,
  },
  hearts: { flexDirection: "row", gap: 5, marginLeft: 4 },
  heartGlow: {
    shadowColor: C.coral,
    shadowOpacity: 0.85,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 0 },
  },
  pauseIcon: { flexDirection: "row", gap: 4 },
  pauseBar: { width: 4, height: 14, borderRadius: 2, backgroundColor: C.ink },
  skip: { color: C.ink, fontSize: 14, letterSpacing: 0.4 },
  pillBtn: {
    height: 44,
    minWidth: 74,
    paddingHorizontal: 18,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
  },
  acidFill: { backgroundColor: C.acid, borderRadius: 999 },
  bottom: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  caption: { minHeight: 36, paddingVertical: 8 },
  captionText: { color: C.ink, fontSize: 13.5, textAlign: "center" },
  stats: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    height: 50,
  },
  stat: { paddingHorizontal: 16, alignItems: "center" },
  statVal: {
    color: C.ink,
    fontSize: 16.5,
    fontVariant: ["tabular-nums"],
    marginTop: 1,
  },
  statUnit: { color: C.mute, fontSize: 11.5 },
  statDiv: { width: 1, height: 26, backgroundColor: "rgba(255,255,255,0.14)" },
  ctlLabel: { color: C.mute, fontSize: 12, marginTop: 6, letterSpacing: 0.6 },
  ctlLabelTop: {
    color: C.mute,
    fontSize: 12,
    marginBottom: 8,
    letterSpacing: 0.6,
  },
  right: {
    position: "absolute",
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 12,
  },
  rev: { marginBottom: 30, minWidth: 64, height: 42, paddingHorizontal: 16 },
  revText: { color: C.ink, fontSize: 12.5, letterSpacing: 1.4 },
  knobShadow: {
    shadowColor: C.coral,
    shadowOpacity: 0.6,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
  },
  thrFillWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    overflow: "hidden",
  },
  bubble: {
    position: "absolute",
    top: 0,
    backgroundColor: "#ffffff",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOpacity: 0.35,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  bubbleText: {
    color: "#2a0b5e",
    fontSize: 13.5,
    fontVariant: ["tabular-nums"],
  },
  cover: {
    backgroundColor: "rgba(14,5,34,0.94)",
    alignItems: "center",
    justifyContent: "center",
    padding: 28,
  },
  coverTitle: {
    color: C.ink,
    fontSize: 20,
    textAlign: "center",
    marginTop: 18,
  },
  coverSub: { color: C.mute, fontSize: 14, textAlign: "center", marginTop: 6 },
  phoneIcon: {
    width: 34,
    height: 58,
    borderRadius: 8,
    borderWidth: 3,
    borderColor: C.coral,
  },
  calRing: {
    marginTop: 18,
    width: 74,
    height: 74,
    borderRadius: 37,
    borderWidth: 3,
    borderColor: C.coral,
    alignItems: "center",
    justifyContent: "center",
  },
  calNum: { color: C.ink, fontSize: 28 },
  dimWrap: { alignItems: "center", justifyContent: "center" },
  dim: { backgroundColor: "rgba(14,5,34,0.55)" },
  menu: { width: 300, gap: 9, alignItems: "stretch" },
  menuEyebrow: {
    color: C.mute,
    fontSize: 10.5,
    letterSpacing: 1.6,
    textAlign: "center",
    marginBottom: 4,
  },
  menuBtn: {
    height: 46,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    paddingHorizontal: 10,
  },
  resume: { overflow: "hidden" },
  menuText: { color: C.ink, fontSize: 15.5 },
  stepBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  chips: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 4,
  },
  chip: {
    height: 34,
    minWidth: 34,
    paddingHorizontal: 12,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: C.glassLine,
    backgroundColor: C.glass,
  },
  chipOn: { backgroundColor: C.ink, borderColor: C.ink },
  chipText: { color: C.ink, fontSize: 12.5 },
  vol: { flexDirection: "row", alignItems: "flex-end", height: 24 },
  volHit: { paddingHorizontal: 3, height: 24, justifyContent: "flex-end" },
  volPip: {
    width: 5,
    borderRadius: 3,
    backgroundColor: "rgba(225,210,255,0.25)",
  },
  note: {
    position: "absolute",
    alignSelf: "center",
    backgroundColor: "rgba(14,5,34,0.85)",
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: C.glassLine,
  },
  noteText: { color: C.ink, fontSize: 13 },
  // ---- Baby Basha Germ pieces
  rushEdge: { borderWidth: 10, borderColor: "rgba(255,214,120,0.45)" },
  chipPill: {
    height: 44,
    minWidth: 220,
    alignItems: "center",
    borderColor: "rgba(255,214,120,0.5)",
  },
  chipTop: { color: C.acid, fontSize: 13.5, letterSpacing: 2.2 },
  objRush: { borderColor: "rgba(255,214,120,0.7)" },
  under: {
    position: "absolute",
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  starChip: {
    height: 30,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
  },
  starText: {
    color: C.ink,
    fontSize: 11.5,
    letterSpacing: 1.2,
    fontVariant: ["tabular-nums"],
  },
  bossBar: { flexDirection: "row", alignItems: "center", gap: 6 },
  bossTrack: {
    width: 110,
    height: 8,
    borderRadius: 4,
    backgroundColor: "rgba(255,255,255,0.14)",
    overflow: "hidden",
  },
  shieldPip: {
    height: 8,
    borderRadius: 4,
    backgroundColor: "rgba(126,224,195,0.85)",
  },
  meter: {
    width: 96,
    height: 8,
    borderRadius: 4,
    marginTop: 6,
    backgroundColor: "rgba(255,255,255,0.14)",
    overflow: "hidden",
  },
  monitor: {
    overflow: "hidden",
    backgroundColor: "rgba(20,8,48,0.55)",
    borderWidth: 1,
    borderColor: C.glassLine,
  },
  monLed: {
    position: "absolute",
    top: 8,
    right: 14,
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  monText: {
    position: "absolute",
    bottom: 7,
    left: 0,
    right: 0,
    textAlign: "center",
    color: C.mute,
    fontSize: 7.5,
    letterSpacing: 1.4,
  },
  bashGlow: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    shadowOpacity: 0.6,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 0 },
  },
  bashInner: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  bashText: { color: C.ink, fontSize: 16, letterSpacing: 1.6 },
  bashTier: { fontSize: 9.5, letterSpacing: 1.4, marginTop: 1 },
  notch: {
    position: "absolute",
    left: 9,
    right: 9,
    height: 2,
    borderRadius: 1,
    backgroundColor: "rgba(255,255,255,0.55)",
  },
  bubbleTier: {
    color: "#7c3aed",
    fontSize: 7.5,
    letterSpacing: 1,
    marginTop: -1,
  },
  freezeWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    top: "26%",
    alignItems: "center",
  },
  freezeTitle: {
    color: "#bfe7ff",
    fontSize: 44,
    letterSpacing: 4,
    textShadowColor: "rgba(0,0,0,0.6)",
    textShadowRadius: 12,
    textShadowOffset: { width: 0, height: 2 },
  },
  freezeSub: {
    color: C.ink,
    fontSize: 15,
    marginTop: 4,
    textShadowColor: "rgba(0,0,0,0.6)",
    textShadowRadius: 8,
  },
  freezeRing: {
    marginTop: 12,
    width: 58,
    height: 58,
    borderRadius: 29,
    borderWidth: 3,
    borderColor: "rgba(191,231,255,0.8)",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(20,8,48,0.5)",
  },
  freezeNum: { color: C.ink, fontSize: 26 },
});
