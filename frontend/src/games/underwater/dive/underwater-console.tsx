// UNDERWATER — the landscape dive console.
// -----------------------------------------------------------------
// Built from hanmackay's approved Underwater redesign (project files
// salihub/underwater). Takes the place of the shared MGC console for
// Underwater, the way InnardsConsole and HighSeasConsole do, and keeps
// the same ref (setHud / setLevel), the same mission flow (three levels
// per dive, result card from the play screen), Touch or Tilt steering,
// pause with sound, haptics and graphics settings, and a rotate prompt.
//
// The world (the ship-side launch, the WebGL ocean and sea floor, the
// SALI-1 sub, life and hazards in the water) runs in ./scene.html
// through ./scene-view.
//
// Layout (frosted-glass pills, inside safe areas):
//   top left    pause · DIVE 01 · LEVEL 1 OF 3 + thin teal bar
//   top centre  objective: "Reach the coral garden  420 m"
//   top right   score + 3 hearts; PEARLS pill and sonar below
//   left        glass joystick (or the tilt ball)
//   right       slim throttle capsule with value bubble, REV pill
//   bottom      narration over DEPTH · OXYGEN · HULL
// During the launch: stage pill, pre-dive checklist, caption, a 3-2-1
// countdown and Skip. No vertical text, no back button, no bank or
// level buttons: the level picker lives only in the pause menu.
//
// The launch can't hang: the scene runs it on a fixed clock that always
// ends, Skip ends it at once, and a watchdog here hands over control if
// the scene ever goes quiet.

import Feather from "@react-native-vector-icons/feather";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { BlurView } from "expo-blur";
import { useFonts } from "expo-font";
import { LinearGradient } from "expo-linear-gradient";
import { DeviceMotion } from "expo-sensors";
import * as ScreenOrientation from "expo-screen-orientation";
import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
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
import Svg, { Circle, Defs, G, Line, Path, RadialGradient, Rect, Stop } from "react-native-svg";

import type { MGCControlState, MGCGameRef } from "@/src/games/mgc/console";
import { MISSION_CLEARED, type MissionRun, type MissionSpan } from "@/src/games/salihub/missions/engine";
import { fullTilt, readAngles, shapeTilt, TILT_SMOOTH, type TiltReading, wrapAngle } from "@/src/games/salihub/controls/tilt";
import { paintRoot, setEntering } from "@/src/games/salihub/transition/entrance";
import { haptic, hapticSelection, setHapticsEnabled } from "@/src/games/space/haptics";

import {
  diveEvent,
  publishDive,
  readDive,
  readDiveInput,
  resetDive,
  resetDiveInput,
  useDiveTelemetry,
  writeDiveInput,
  type DivePhase,
} from "./bus";
import { holdDiveSound, setDiveAbove, setDiveSound, startDiveSound, stopDiveSound, useDiveSoundPrefs, warmDiveSound } from "./dive-sound";
import { diveLevel, LEVEL_POINTS, PEARL_POINTS } from "./levels";
import { SceneView, type SceneHandle, type SceneMsg } from "./scene-view";

// ---------------------------------------------------------------- tokens (approved palette)
const C = {
  teal: "#1ec9b4",
  aqua: "#8ff5e6",
  amber: "#ffc247",
  coral: "#ff6b6b",
  navy: "#021a26",
  ink: "#f2fffd",
  mute: "rgba(210,245,242,0.62)",
  glass: "rgba(255,255,255,0.08)",
  edge: "rgba(255,255,255,0.18)",
  glassHi: "rgba(255,255,255,0.2)",
};
const F = { reg: "Inter-Regular", med: "Inter-Medium", semi: "Inter-SemiBold", bold: "Inter-Bold" };
const FONT_FILES = {
  [F.med]: require("@/assets/fonts/salihub/Inter_500Medium.ttf"),
  [F.semi]: require("@/assets/fonts/salihub/Inter_600SemiBold.ttf"),
  [F.bold]: require("@/assets/fonts/salihub/Inter_700Bold.ttf"),
};
const SYS = Platform.select({ ios: "System", android: "sans-serif", default: "Inter, system-ui, -apple-system, sans-serif" });
const GFX_NAMES = ["Battery", "Balanced", "High"] as const;

// ---------------------------------------------------------------- prefs
type Mode = "touch" | "tilt";
type Prefs = { mode: Mode; sens: number; haptics: boolean; gfx: number; gfxPicked: boolean };
const PREFS_KEY = "mee.underwater.controls.v1";
const DEFAULT_PREFS: Prefs = { mode: "touch", sens: 0.5, haptics: true, gfx: 2, gfxPicked: false };

// The launch plays when Underwater opens. A restart or the next dive in
// the same visit goes straight into the water.
let launchPlayedThisVisit = false;
/** Call when leaving Underwater for its start page. */
export function resetUnderwaterVisit() {
  launchPlayedThisVisit = false;
}

/** Longest the launch may take before the console takes over (s). */
const LAUNCH_WATCHDOG = 21;

const CHECKS = ["Hatch sealed", "Oxygen 100%", "Hull pressure ok", "Lift line taut"];
const STAGE: Record<string, string> = {
  start: "PRE-DIVE CHECK",
  swing: "LAUNCH · A-FRAME OUT",
  lower: "LAUNCH · LOWERING",
  splash: "SPLASHDOWN",
  release: "RELEASE",
  c3: "DESCENT",
};
const CAPTION: Record<string, string> = {
  start: "Sali's aboard. Running the pre-dive check.",
  check4: "All green. Lifting off the cradle.",
  swing: "A-frame swinging out over the stern.",
  lower: "Lowering to the water.",
  splash: "Splashdown.",
  release: "Lift line released. Flooding ballast.",
  c3: "Ballast flooded. Control is yours in…",
  go: "",
};
const HIT_TEXT: Record<string, string> = {
  jelly: "Jellyfish sting.",
  mine: "Mine blast!",
  shark: "Shark strike.",
  pike: "Pike swarm.",
  squid: "Tentacle hit.",
  net: "Caught in the net.",
  rock: "Rock strike.",
};

// ---------------------------------------------------------------- props
export type UnderwaterConsoleProps = {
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

export const UnderwaterConsole = forwardRef<MGCGameRef, UnderwaterConsoleProps>(function UnderwaterConsole(
  { maxLevel, initialLevel = 1, minLevel = 1, levelLabel, mission, onMissionEnd, onControlChange, onBack, onRestart, onMissions },
  ref,
) {
  const [fontsLoaded, fontErr] = useFonts(FONT_FILES);
  const fontsOk = fontsLoaded || fontErr != null;
  const ff = useCallback(
    (f: string) =>
      fontsOk && !fontErr && f !== F.reg
        ? { fontFamily: f }
        : { fontFamily: SYS, fontWeight: f === F.reg ? ("400" as const) : f === F.med ? ("500" as const) : f === F.semi ? ("600" as const) : ("700" as const) },
    [fontsOk, fontErr],
  );
  const { width: W, height: H } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const portrait = H > W;
  const compact = H <= 400;
  const tele = useDiveTelemetry();
  const scene = useRef<SceneHandle>(null);

  // ---- run state
  const span = Math.max(1, Math.min(3, maxLevel - minLevel + 1));
  const relOf = (lvl: number) => Math.max(1, Math.min(span, lvl - minLevel + 1));
  const clampLevel = useCallback((n: number) => Math.max(minLevel, Math.min(maxLevel, Math.floor(n))), [minLevel, maxLevel]);
  const [level, setLevelState] = useState(() => Math.max(minLevel, Math.min(maxLevel, initialLevel)));
  const levelRef = useRef(level);
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [pearls, setPearls] = useState(0);
  const [userPaused, setUserPaused] = useState(false);
  const [ended, setEnded] = useState(false);
  const [rev, setRev] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const scoreRef = useRef(0);
  const livesRef = useRef(3);
  const endedRef = useRef(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [playLaunch] = useState(() => !launchPlayedThisVisit);
  const [phase, setPhaseState] = useState<DivePhase>(playLaunch ? "launch" : "dive");
  const phaseRef = useRef(phase);
  const setPhase = useCallback((p: DivePhase) => {
    phaseRef.current = p;
    setPhaseState(p);
    publishDive({ phase: p });
  }, []);

  // ---- launch overlay state
  const [stage, setStage] = useState("PRE-DIVE CHECK");
  const [checks, setChecks] = useState(0);
  const [caption, setCaption] = useState<string>(CAPTION.start);
  const [count, setCount] = useState(0);
  const [showChecks, setShowChecks] = useState(true);

  // ---- prefs
  const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS);
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    AsyncStorage.getItem(PREFS_KEY)
      .then((v) => {
        if (!v) return;
        const p = { ...DEFAULT_PREFS, ...(JSON.parse(v) as Partial<Prefs>) };
        setPrefs(p);
        setHapticsEnabled(p.haptics);
        scene.current?.send({ t: "gfx", q: p.gfx, picked: p.gfxPicked });
      })
      .catch(() => {});
    AccessibilityInfo.isReduceMotionEnabled()
      .then((r) => setReduce(!!r))
      .catch(() => {});
  }, []);
  const prefsRef = useRef(prefs);
  useEffect(() => {
    prefsRef.current = prefs;
  }, [prefs]);
  const savePrefs = useCallback((next: Prefs) => {
    setPrefs(next);
    setHapticsEnabled(next.haptics);
    AsyncStorage.setItem(PREFS_KEY, JSON.stringify(next)).catch(() => {});
  }, []);

  // ---- tilt
  const [calibrating, setCalibrating] = useState(false);
  const [calibCount, setCalibCount] = useState(3);
  const [neutral, setNeutral] = useState<TiltReading | null>(null);
  const tiltMode = prefs.mode === "tilt";

  const paused = userPaused || portrait || ended || calibrating;
  const pausedRef = useRef(paused);
  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  const say = useCallback((text: string, ms = 2600) => {
    setToast(text);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), ms);
  }, []);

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

  // ---- mount: landscape, sound, entrance flag
  useEffect(() => {
    ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE).catch(() => {});
    paintRoot(C.navy);
    resetDive();
    resetDiveInput();
    publishDive({ phase: phaseRef.current });
    setDiveAbove(phaseRef.current === "launch");
    if (phaseRef.current === "launch") setEntering(true);
    startDiveSound();
    return () => {
      stopDiveSound();
      ScreenOrientation.unlockAsync().catch(() => {});
      resetDiveInput();
      resetDive();
      setEntering(false);
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
  }, []);

  // Web: no scroll, zoom or text selection while diving.
  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    const b = document.body.style as unknown as Record<string, string>;
    const keep = { t: b.touchAction, s: b.userSelect, o: b.overflow, ob: b.overscrollBehavior };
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
      const i = readDiveInput();
      scene.current?.send({ t: "input", x: i.x, y: i.y, thr: i.thr, rev: i.rev });
    });
  }, []);
  const setSteer = useCallback(
    (x: number, y: number) => {
      writeDiveInput({ x: Math.max(-1, Math.min(1, x)), y: Math.max(-1, Math.min(1, y)) });
      pushInput();
    },
    [pushInput],
  );
  const [thr] = useState(() => new Animated.Value(0.35));
  const [thrPct, setThrPct] = useState(35);
  const setThrottle = useCallback(
    (v: number) => {
      const c = Math.max(0, Math.min(100, Math.round(v * 100))) / 100;
      writeDiveInput({ thr: c });
      thr.setValue(c);
      setThrPct(Math.round(c * 100));
      pushInput();
    },
    [pushInput, thr],
  );
  const toggleRev = useCallback(() => {
    const next = !readDiveInput().rev;
    writeDiveInput({ rev: next });
    setRev(next);
    diveEvent("rev");
    hapticSelection();
    pushInput();
  }, [pushInput]);

  // ---- pause -> scene + sound
  useEffect(() => {
    scene.current?.send({ t: "pause", v: paused });
    holdDiveSound(paused);
    if (paused) {
      writeDiveInput({ x: 0, y: 0 });
      pushInput();
    }
  }, [paused, pushInput]);

  useEffect(() => {
    onControlChange?.({ pitch: 0, bank: 0, throttle: 0, direction: "forward", level, handedness: "right", paused });
  }, [level, paused, onControlChange]);

  // ---- hit flash (red edge) and low-oxygen pulse (blue edge)
  const [hitFlash] = useState(() => new Animated.Value(0));
  const flashHit = useCallback(() => {
    hitFlash.setValue(1);
    Animated.timing(hitFlash, { toValue: 0, duration: 900, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  }, [hitFlash]);
  const lowO2 = phase === "dive" && tele.o2 <= 25;
  const [o2Pulse] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!lowO2 || paused || reduce) {
      o2Pulse.setValue(lowO2 ? 0.5 : 0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(o2Pulse, { toValue: 1, duration: 520, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(o2Pulse, { toValue: 0.2, duration: 520, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [lowO2, paused, reduce, o2Pulse]);

  // ---- level lines while diving
  const holdUntil = useRef(0);
  useEffect(() => {
    if (phase !== "dive" || paused) return;
    const lines = diveLevel(level).lines;
    let i = 0;
    if (Date.now() > holdUntil.current) say(lines[0], 4200);
    const id = setInterval(() => {
      if (Date.now() < holdUntil.current) return;
      i = (i + 1) % lines.length;
      say(lines[i], 4200);
    }, 9000);
    return () => clearInterval(id);
  }, [phase, paused, level, say]);
  const sayHold = useCallback(
    (text: string, ms = 2600) => {
      holdUntil.current = Date.now() + ms;
      say(text, ms);
    },
    [say],
  );

  // ---- run end
  const endRun = useCallback(
    (cleared: boolean, reason: string) => {
      if (endedRef.current) return;
      endedRef.current = true;
      setEnded(true);
      setPhase("done");
      scene.current?.send({ t: "end" });
      onMissionEnd?.({ cleared, reason, score: scoreRef.current, maxLevel: levelRef.current });
    },
    [onMissionEnd, setPhase],
  );

  // ---- launch -> dive
  const finishLaunch = useCallback(() => {
    if (phaseRef.current !== "launch") return;
    launchPlayedThisVisit = true;
    setEntering(false);
    setDiveAbove(false);
    setCount(0);
    setPhase("dive");
  }, [setPhase]);
  const skipLaunch = useCallback(() => {
    if (phaseRef.current !== "launch") return;
    hapticSelection();
    warmDiveSound();
    scene.current?.send({ t: "skip" });
    finishLaunch();
  }, [finishLaunch]);

  // Watchdog: the launch always hands over control, even if the scene
  // stops answering (time spent paused doesn't count).
  useEffect(() => {
    if (phase !== "launch" || paused) return;
    const started = Date.now();
    const t = setTimeout(() => {
      if (phaseRef.current !== "launch") return;
      scene.current?.send({ t: "skip" });
      finishLaunch();
    }, LAUNCH_WATCHDOG * 1000);
    return () => {
      clearTimeout(t);
      void started;
    };
  }, [phase, paused, finishLaunch]);

  const onBeat = useCallback((b: string) => {
    if (STAGE[b]) setStage(STAGE[b]);
    if (CAPTION[b] != null) setCaption(CAPTION[b]);
    switch (b) {
      case "check1":
      case "check2":
      case "check3":
      case "check4":
        setChecks(Number(b.slice(5)));
        diveEvent("check");
        hapticSelection();
        break;
      case "swing":
        setShowChecks(false);
        diveEvent("winch");
        haptic("light");
        break;
      case "splash":
        diveEvent("splash");
        haptic("medium");
        break;
      case "release":
        diveEvent("release");
        haptic("light");
        setDiveAbove(false);
        break;
      case "c3":
      case "c2":
      case "c1":
        setCount(Number(b.slice(1)));
        diveEvent("count");
        hapticSelection();
        break;
      case "go":
        setCount(0);
        diveEvent("go");
        haptic("success");
        break;
    }
  }, []);

  // ---- scene -> console
  const onScene = useCallback(
    (m: SceneMsg) => {
      switch (m.t) {
        case "ready": {
          const p = prefsRef.current;
          scene.current?.send({
            t: "init",
            level: levelRef.current,
            launch: phaseRef.current === "launch",
            gfx: p.gfx,
            gfxPicked: p.gfxPicked,
            reduce,
            paused: pausedRef.current,
          });
          const i = readDiveInput();
          scene.current?.send({ t: "input", x: i.x, y: i.y, thr: i.thr, rev: i.rev });
          break;
        }
        case "beat":
          if (phaseRef.current === "launch" && typeof m.b === "string") onBeat(m.b);
          break;
        case "launched":
          finishLaunch();
          break;
        case "tele":
          publishDive({
            depth: Number(m.depth) || 0,
            o2: typeof m.o2 === "number" ? m.o2 : readDive().o2,
            hull: typeof m.hull === "number" ? m.hull : readDive().hull,
            dist: Number(m.dist) || 0,
            prog: Number(m.prog) || 0,
            speed: Number(m.sp) || 0,
            blips: Array.isArray(m.blips) ? (m.blips as [number, number, number][]) : [],
          });
          break;
        case "pearl":
          if (endedRef.current) break;
          scoreRef.current += PEARL_POINTS;
          setScore(scoreRef.current);
          setPearls(Number(m.n) || 0);
          diveEvent("pearl");
          haptic("light");
          break;
        case "air":
          if (endedRef.current) break;
          diveEvent("air");
          haptic("light");
          sayHold("Air pocket. Oxygen +32%.", 2000);
          break;
        case "gap":
          haptic("light");
          break;
        case "squid":
          sayHold("Tentacles! Get to the other side.", 2200);
          diveEvent("warn", 0.6);
          break;
        case "hit": {
          if (endedRef.current) break;
          diveEvent("hit");
          haptic("error");
          flashHit();
          const kind = typeof m.kind === "string" ? m.kind : "";
          const hull = Math.max(0, Math.round(readDive().hull - (Number(m.v) || 0)));
          sayHold(`${HIT_TEXT[kind] ?? "Impact."} Hull ${hull > 0 ? hull : 100}%.`, 2000);
          break;
        }
        case "scrape":
          diveEvent("scrape", 0.5);
          haptic("light");
          break;
        case "breach": {
          if (endedRef.current) break;
          livesRef.current = Math.max(0, livesRef.current - 1);
          setLives(livesRef.current);
          diveEvent("breach");
          haptic("error");
          flashHit();
          if (livesRef.current <= 0) endRun(false, "The hull gave out.");
          else sayHold(`Hull breach sealed. ${livesRef.current} ${livesRef.current === 1 ? "heart" : "hearts"} left.`, 2600);
          break;
        }
        case "o2low":
          diveEvent("warn");
          haptic("medium");
          sayHold("Oxygen low. Find a bubble ring.", 2800);
          break;
        case "o2out":
          endRun(false, "Out of oxygen.");
          break;
        case "goal": {
          if (endedRef.current) break;
          const cur = levelRef.current;
          scoreRef.current += LEVEL_POINTS;
          setScore(scoreRef.current);
          diveEvent("goal");
          haptic("success");
          if (mission ? cur >= mission.last : cur >= maxLevel) {
            const bonus = Math.max(0, Math.round(Number(m.o2) || 0));
            scoreRef.current += bonus;
            setScore(scoreRef.current);
            diveEvent("finish");
            sayHold(`${diveLevel(cur).goal.replace(/^Reach |^Escape |^Break through |^Rush to |^Follow /, "").replace(/^the /, "The ")} reached. Oxygen bonus +${bonus}.`, 4000);
            setTimeout(() => endRun(true, MISSION_CLEARED), 2400);
            break;
          }
          const next = clampLevel(cur + 1);
          levelRef.current = next;
          setLevelState(next);
          if (livesRef.current < 3) {
            livesRef.current += 1;
            setLives(livesRef.current);
          }
          scene.current?.send({ t: "level", level: next });
          sayHold(`Level ${relOf(next)} · ${diveLevel(next).name}. Oxygen and hull restored.`, 3600);
          break;
        }
        case "gfx":
          if (typeof m.q === "number") {
            savePrefs({ ...prefsRef.current, gfx: m.q, gfxPicked: false });
            if (m.auto) sayHold(`Graphics set to ${GFX_NAMES[m.q]} to keep the dive smooth.`, 3000);
          }
          break;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [reduce, onBeat, finishLaunch, flashHit, sayHold, endRun, clampLevel, mission, maxLevel, savePrefs],
  );

  // ---- a sonar ping every few seconds while diving
  useEffect(() => {
    if (phase !== "dive" || paused) return;
    const id = setInterval(() => diveEvent("ping"), 4200);
    return () => clearInterval(id);
  }, [phase, paused]);

  // Level picked from Pause: start that level fresh.
  const pickLevel = (n: number) => {
    const next = clampLevel(n);
    if (next === levelRef.current) return;
    hapticSelection();
    levelRef.current = next;
    setLevelState(next);
    setPearls(0);
    if (phaseRef.current === "launch") {
      scene.current?.send({ t: "skip" });
      finishLaunch();
    }
    scene.current?.send({ t: "restart", level: next });
    sayHold(`Level ${relOf(next)} · ${diveLevel(next).name}.`, 2600);
  };

  // ---- tilt: calibrate, then stream
  const [tiltDial] = useState(() => new Animated.ValueXY({ x: 0, y: 0 }));
  const fallBack = (why: string) => {
    sayHold(why, 3200);
    setNeutral(null);
    savePrefs({ ...prefsRef.current, mode: "touch" });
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
    const timer = setTimeout(() => fail("No motion sensor answered, so you're steering with Touch."), 1600);
    DeviceMotion.isAvailableAsync()
      .then((ok) => {
        if (!ok) {
          clearTimeout(timer);
          fail("This device has no motion sensor, so you're steering with Touch.");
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
        fail("Motion access was refused, so you're steering with Touch.");
      });
    return () => {
      clearTimeout(timer);
      sub?.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calibrating, calibCount]);

  useEffect(() => {
    if (!tiltMode || neutral != null || calibrating || phase === "launch") return;
    const t = setTimeout(() => {
      setCalibCount(3);
      setCalibrating(true);
    }, 0);
    return () => clearTimeout(t);
  }, [tiltMode, neutral, calibrating, phase]);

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
      // Turn the phone clockwise = steer right (see commit 948ba65).
      const tr = shapeTilt(wrapAngle(a.roll - neutral.roll) / full);
      const tp = shapeTilt(-wrapAngle(a.pitch - neutral.pitch) / (full * 0.9));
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
    setNeutral(null);
    warmDiveSound();
    if (m === "touch") {
      setSteer(0, 0);
      savePrefs({ ...prefsRef.current, mode: "touch" });
      return;
    }
    try {
      const res = await DeviceMotion.requestPermissionsAsync();
      if (!res.granted) {
        fallBack("Motion access wasn't allowed, so you're steering with Touch.");
        return;
      }
    } catch {
      // No permission prompt on this platform: calibration checks.
    }
    savePrefs({ ...prefsRef.current, mode: "tilt" });
  };

  // ---- keyboard: arrows / A D steer left-right, W S up-down,
  //      ↑ ↓ throttle, R reverse, Esc pause, Enter skips the launch
  const [knob] = useState(() => new Animated.ValueXY({ x: 0, y: 0 }));
  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    const k = { l: false, r: false, u: false, d: false, tu: false, td: false };
    let raf = 0;
    let x = 0;
    let y = 0;
    const loop = () => {
      const tx = k.r && !k.l ? 1 : k.l && !k.r ? -1 : 0;
      const ty = k.d && !k.u ? 1 : k.u && !k.d ? -1 : 0;
      x += (tx - x) * 0.16;
      y += (ty - y) * 0.16;
      if (k.tu || k.td) setThrottle(readDiveInput().thr + (k.tu ? 0.012 : -0.012));
      const idle = !tx && !ty && !k.tu && !k.td && Math.abs(x) < 0.01 && Math.abs(y) < 0.01;
      if (idle) {
        x = 0;
        y = 0;
        if (prefsRef.current.mode !== "tilt") {
          setSteer(0, 0);
          knob.setValue({ x: 0, y: 0 });
        }
        raf = 0;
        return;
      }
      if (prefsRef.current.mode !== "tilt") {
        setSteer(x, y);
        knob.setValue({ x, y });
      }
      raf = requestAnimationFrame(loop);
    };
    const set = (e: KeyboardEvent, down: boolean) => {
      const key = e.key.toLowerCase();
      if (key === "arrowleft" || key === "a") k.l = down;
      else if (key === "arrowright" || key === "d") k.r = down;
      else if (key === "w") k.u = down;
      else if (key === "s") k.d = down;
      else if (key === "arrowup") k.tu = down;
      else if (key === "arrowdown") k.td = down;
      else if (key === "r" && down && !e.repeat) {
        toggleRev();
        return;
      } else if (key === "escape" && down) {
        if (!endedRef.current) setUserPaused((v) => !v);
        return;
      } else return;
      e.preventDefault();
      warmDiveSound();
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
  }, [knob, setSteer, setThrottle, toggleRev]);

  // ---- layout (compact under 400 px tall)
  const sl = insets.left, sr = insets.right, st = insets.top, sb = insets.bottom;
  const stickD = compact ? 124 : 148;
  const sonarD = compact ? 78 : 96;
  const sonarTop = (compact ? 58 : 66) + st;
  const thrTop = sonarTop + sonarD + 26;
  const thrH = Math.round(Math.max(104, Math.min(compact ? 150 : 200, H - 62 - sb - thrTop)));
  const rel = relOf(level);
  const label = levelLabel ? levelLabel(level) : `DIVE · LEVEL ${rel} OF ${span}`;
  const lv = diveLevel(level);
  const showHud = !portrait;
  const diving = phase !== "launch";
  const narrow = W < 760;

  return (
    <View style={styles.root}>
      <SceneView ref={scene} onMessage={onScene} />

      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: hitFlash }]}>
        <Svg width="100%" height="100%">
          <Defs>
            <RadialGradient id="hit" cx="50%" cy="50%" r="72%">
              <Stop offset="0.45" stopColor="#ff283c" stopOpacity={0} />
              <Stop offset="1" stopColor="#ff283c" stopOpacity={0.65} />
            </RadialGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill="url(#hit)" />
        </Svg>
      </Animated.View>
      {lowO2 ? (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: o2Pulse }]}>
          <Svg width="100%" height="100%">
            <Defs>
              <RadialGradient id="o2" cx="50%" cy="50%" r="72%">
                <Stop offset="0.5" stopColor="#2a7dff" stopOpacity={0} />
                <Stop offset="1" stopColor="#2a7dff" stopOpacity={0.5} />
              </RadialGradient>
            </Defs>
            <Rect x="0" y="0" width="100%" height="100%" fill="url(#o2)" />
          </Svg>
        </Animated.View>
      ) : null}

      {showHud ? (
        <>
          {/* ---- top row */}
          <View style={[styles.hud, { left: 14 + sl, right: 14 + sr, top: 10 + st }]} pointerEvents="box-none">
            <View style={styles.left} pointerEvents="box-none">
              <GlassButton
                size={44}
                label="Pause"
                testID="uw-pause"
                onPress={() => {
                  if (endedRef.current) return;
                  hapticSelection();
                  warmDiveSound();
                  setUserPaused(true);
                }}
              >
                <View style={styles.pauseIcon} pointerEvents="none">
                  <View style={styles.pauseBar} />
                  <View style={styles.pauseBar} />
                </View>
              </GlassButton>
              {diving ? (
                <Glass style={[styles.lvl, compact && { minWidth: 140 }]} pointerEvents="none">
                  <Text allowFontScaling={false} numberOfLines={1} style={[styles.micro, ff(F.semi)]}>
                    {label}
                  </Text>
                  <View style={styles.bar}>
                    <LinearGradient
                      colors={[C.teal, C.aqua]}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 0 }}
                      style={[styles.barFill, { width: `${Math.round(Math.max(0.02, tele.prog) * 100)}%` }]}
                    />
                  </View>
                </Glass>
              ) : null}
            </View>

            <View style={styles.center} pointerEvents="none">
              {diving ? (
                <Glass style={[styles.obj, compact && { paddingVertical: 8 }]}>
                  <Text allowFontScaling={false} numberOfLines={1} style={[styles.objText, ff(F.semi), narrow && { fontSize: 13 }]}>
                    {narrow ? lv.goal.replace(/^(Reach|Escape|Follow|Rush to|Break through) /, "") : lv.goal}
                  </Text>
                  <Text allowFontScaling={false} style={[styles.objNum, ff(F.bold), narrow && { fontSize: 13 }]}>
                    {tele.dist} m
                  </Text>
                </Glass>
              ) : (
                <Glass style={styles.stage}>
                  <Text allowFontScaling={false} style={[styles.stageText, ff(F.bold)]} accessibilityLiveRegion="polite">
                    {stage}
                  </Text>
                </Glass>
              )}
            </View>

            {diving ? (
              <Glass style={styles.score} pointerEvents="none">
                <View style={{ flexDirection: "row", alignItems: "baseline" }}>
                  <Text allowFontScaling={false} style={[styles.scoreLabel, ff(F.semi)]}>
                    SCORE
                  </Text>
                  <Text allowFontScaling={false} style={[styles.scoreNum, ff(F.bold)]}>
                    {score.toLocaleString("en-US")}
                  </Text>
                </View>
                <Hearts lives={lives} />
              </Glass>
            ) : (
              <GlassPill onPress={skipLaunch} label="Skip the launch" testID="uw-skip">
                <Text allowFontScaling={false} style={[styles.skipText, ff(F.bold)]}>
                  SKIP ›
                </Text>
              </GlassPill>
            )}
          </View>

          {/* ---- pearls + sonar */}
          {diving ? (
            <View style={[styles.sonarRow, { right: 14 + sr, top: sonarTop }]} pointerEvents="none">
              <Glass style={styles.pearls}>
                <View style={styles.pearlDot} />
                <Text allowFontScaling={false} style={[styles.pearlText, ff(F.bold)]}>
                  PEARLS {pearls}
                </Text>
              </Glass>
              <Sonar size={sonarD} blips={tele.blips} reduce={reduce} paused={paused} />
            </View>
          ) : null}

          {/* ---- left: steer */}
          {diving ? (
            tiltMode ? (
              <View style={{ position: "absolute", left: 30 + sl, bottom: 24 + sb }} pointerEvents="none">
                <TiltBall dial={tiltDial} size={stickD} ff={ff} />
              </View>
            ) : (
              <Joystick knob={knob} size={stickD} left={30 + sl} bottom={24 + sb} disabled={paused} onMove={setSteer} ff={ff} />
            )
          ) : null}

          {/* ---- right: REV + throttle */}
          {diving ? (
            <>
              <GlassPill
                onPress={toggleRev}
                label={rev ? "Reverse on" : "Reverse off"}
                testID="uw-rev"
                active={rev}
                style={{ position: "absolute", right: 100 + sr, bottom: 40 + sb }}
              >
                <Text allowFontScaling={false} style={[styles.revText, ff(F.semi), rev && { color: "#2a1d00" }]}>
                  REV
                </Text>
              </GlassPill>
              <View style={{ position: "absolute", right: 28 + sr, bottom: 24 + sb, alignItems: "center" }}>
                <Text allowFontScaling={false} style={[styles.cap, ff(F.semi), { marginBottom: 6 }]}>
                  Throttle
                </Text>
                <Throttle value={thr} pct={thrPct} height={thrH} disabled={paused} onChange={setThrottle} ff={ff} />
              </View>
            </>
          ) : null}

          {/* ---- bottom: narration over stats */}
          <View style={[styles.statsWrap, { bottom: 14 + sb }]} pointerEvents="none">
            {diving ? (
              <>
                {toast ? (
                  <Glass style={styles.toast}>
                    <Text allowFontScaling={false} numberOfLines={2} style={[styles.toastText, ff(F.med)]} accessibilityLiveRegion="polite">
                      {toast}
                    </Text>
                  </Glass>
                ) : null}
                <Glass style={styles.stats} radius={24}>
                  <Stat label="DEPTH" value={`${tele.depth}`} unit="m" ff={ff} />
                  <View style={styles.statDiv} />
                  <Stat label="OXYGEN" value={`${Math.round(tele.o2)}`} unit="%" warn={tele.o2 <= 25} ff={ff} />
                  <View style={styles.statDiv} />
                  <Stat label="HULL" value={`${Math.round(tele.hull)}`} unit="%" warn={tele.hull <= 35} ff={ff} />
                </Glass>
              </>
            ) : caption ? (
              <Glass style={styles.toast}>
                <Text allowFontScaling={false} numberOfLines={2} style={[styles.captionText, ff(F.med)]} accessibilityLiveRegion="polite">
                  {caption}
                </Text>
              </Glass>
            ) : null}
          </View>

          {/* ---- launch: pre-dive checklist and countdown */}
          {!diving && showChecks ? (
            <Glass style={[styles.checks, { right: 14 + sr, top: 66 + st }]} radius={20} pointerEvents="none">
              <Text allowFontScaling={false} style={[styles.micro, ff(F.semi), { marginBottom: 6 }]}>
                PRE-DIVE CHECK
              </Text>
              {CHECKS.map((c, i) => (
                <View key={c} style={styles.checkRow}>
                  {i < checks ? (
                    <Feather name="check" size={14} color={C.aqua} />
                  ) : (
                    <View style={[styles.checkDot, i === checks && { backgroundColor: C.amber }]} />
                  )}
                  <Text allowFontScaling={false} style={[styles.checkText, ff(F.med), i >= checks && { color: C.mute }]}>
                    {c}
                  </Text>
                </View>
              ))}
            </Glass>
          ) : null}
          {!diving && count > 0 ? (
            <View style={[styles.countWrap, { right: 70 + sr }]} pointerEvents="none">
              <Text allowFontScaling={false} style={[styles.countText, ff(F.bold)]}>
                {count}
              </Text>
            </View>
          ) : null}
        </>
      ) : null}

      {/* ---- overlays */}
      {portrait ? (
        <View style={[StyleSheet.absoluteFill, styles.rot]}>
          <RotateIcon reduce={reduce} />
          <Text allowFontScaling={false} style={[styles.rotText, ff(F.semi)]}>
            Rotate your phone to play Underwater
          </Text>
        </View>
      ) : calibrating ? (
        <View style={[StyleSheet.absoluteFill, styles.rot]}>
          <Text allowFontScaling={false} style={[styles.rotText, ff(F.semi)]}>
            Hold your phone comfortably
          </Text>
          <Text allowFontScaling={false} style={[styles.rotSub, ff(F.med)]}>
            This position becomes level and straight ahead.
          </Text>
          <View style={styles.calRing}>
            <Text allowFontScaling={false} style={[styles.calNum, ff(F.bold)]}>
              {calibCount > 0 ? calibCount : "✓"}
            </Text>
          </View>
        </View>
      ) : userPaused && !ended ? (
        <PauseMenu
          ff={ff}
          rel={rel}
          minLevel={minLevel}
          maxLevel={maxLevel}
          level={level}
          prefs={prefs}
          onResume={() => {
            hapticSelection();
            warmDiveSound();
            setUserPaused(false);
          }}
          onLevel={(n) => {
            pickLevel(n);
            setUserPaused(false);
          }}
          onRestart={() => {
            hapticSelection();
            setUserPaused(false);
            if (onRestart) onRestart();
            else {
              scoreRef.current = 0;
              livesRef.current = 3;
              setScore(0);
              setLives(3);
              setPearls(0);
              if (phaseRef.current === "launch") finishLaunch();
              scene.current?.send({ t: "restart", level: levelRef.current });
            }
          }}
          onMissions={onMissions}
          onExit={() => {
            hapticSelection();
            resetUnderwaterVisit();
            onBack?.();
          }}
          onMode={(m) => {
            if (m === prefs.mode) return;
            hapticSelection();
            void chooseMode(m);
            if (m === "tilt") setUserPaused(false);
          }}
          onHaptics={(v) => savePrefs({ ...prefs, haptics: v })}
          onGfx={(q) => {
            hapticSelection();
            savePrefs({ ...prefs, gfx: q, gfxPicked: true });
            scene.current?.send({ t: "gfx", q });
          }}
        />
      ) : null}
    </View>
  );
});

// ---------------------------------------------------------------- pieces
type FF = (f: string) => object;

let keyboardNav = false;
if (Platform.OS === "web" && typeof window !== "undefined") {
  window.addEventListener("keydown", (e) => {
    if (e.key === "Tab" || e.key === "Enter" || e.key === " ") keyboardNav = true;
  }, true);
  window.addEventListener("pointerdown", () => {
    keyboardNav = false;
  }, true);
}
function focusRing(s: unknown): StyleProp<ViewStyle> {
  return keyboardNav && (s as { focused?: boolean }).focused ? styles.focus : null;
}

/** Frosted glass: rgba(255,255,255,.08) fill, 1px light edge, 18px blur. */
function Glass({
  style,
  children,
  pointerEvents,
  radius = 999,
}: {
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
  pointerEvents?: "none" | "box-none" | "auto";
  radius?: number;
}) {
  return (
    <View style={[styles.glassShadow, { borderRadius: radius }, style]} pointerEvents={pointerEvents}>
      <View style={[StyleSheet.absoluteFill, styles.glassClip, { borderRadius: radius }]} pointerEvents="none">
        <BlurView intensity={30} tint="dark" style={StyleSheet.absoluteFill} />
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
      style={(s) => [{ width: size, height: size, borderRadius: size / 2 }, focusRing(s), s.pressed && { transform: [{ scale: 0.94 }] }]}
    >
      <Glass style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center" }]} radius={size / 2}>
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
      style={(s) => [styles.pillBtn, style, focusRing(s), s.pressed && { transform: [{ scale: 0.95 }] }]}
    >
      {active ? <View style={[StyleSheet.absoluteFill, styles.amberFill]} /> : <Glass style={StyleSheet.absoluteFill} />}
      {children}
    </Pressable>
  );
}

const HEART = "M12 21s-8-5.2-8-11a4.6 4.6 0 0 1 8-3 4.6 4.6 0 0 1 8 3c0 5.8-8 11-8 11z";
function Hearts({ lives }: { lives: number }) {
  return (
    <View style={styles.hearts} accessible accessibilityLabel={`${lives} of 3 hearts`}>
      {[0, 1, 2].map((i) => {
        const on = i < lives;
        return (
          <View key={i} style={on && Platform.OS !== "web" ? styles.heartGlow : null}>
            <Svg width={19} height={19} viewBox="0 0 24 24">
              {on && Platform.OS === "web" ? <Path d={HEART} fill={C.coral} opacity={0.35} transform="translate(-1.2 -1.2) scale(1.1)" /> : null}
              <Path d={HEART} fill={on ? C.coral : "rgba(255,255,255,0.2)"} />
            </Svg>
          </View>
        );
      })}
    </View>
  );
}

function Stat({ label, value, unit, warn, ff }: { label: string; value: string; unit?: string; warn?: boolean; ff: FF }) {
  return (
    <View style={styles.stat}>
      <Text allowFontScaling={false} style={[styles.statLabel, ff(F.semi), warn && { color: C.coral }]}>
        {label}
      </Text>
      <Text allowFontScaling={false} style={[styles.statVal, ff(F.bold), warn && { color: C.coral }]}>
        {value}
        {unit ? <Text style={[styles.statUnit, ff(F.med)]}> {unit}</Text> : null}
      </Text>
    </View>
  );
}

/** Circular glass sonar with a sweep: pearls, hazards, air and the goal. */
function Sonar({ size, blips, reduce, paused }: { size: number; blips: [number, number, number][]; reduce: boolean; paused: boolean }) {
  const [spin] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduce || paused) return;
    const loop = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 5236, easing: Easing.linear, useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [spin, reduce, paused]);
  const c = 104;
  const wedges = useMemo(() => {
    const out: { d: string; o: number }[] = [];
    const n = 10;
    const spanA = (0.14 * 2 * Math.PI) / n;
    for (let i = 0; i < n; i++) {
      const a0 = i * spanA - Math.PI / 2;
      const a1 = a0 + spanA + 0.01;
      const r = 96;
      out.push({
        d: `M${c} ${c} L${c + Math.cos(a0) * r} ${c + Math.sin(a0) * r} A${r} ${r} 0 0 1 ${c + Math.cos(a1) * r} ${c + Math.sin(a1) * r} Z`,
        o: 0.5 * (1 - i / n),
      });
    }
    return out;
  }, []);
  return (
    <View style={[styles.sonarWrap, { width: size, height: size, borderRadius: size / 2 }]}>
      {Platform.OS === "web" ? null : <BlurView intensity={24} tint="dark" style={StyleSheet.absoluteFill} />}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: Platform.OS === "web" ? "rgba(4,20,31,0.66)" : "rgba(4,20,31,0.5)" }]} />
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          { transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] }) }] },
        ]}
      >
        <Svg width={size} height={size} viewBox="0 0 208 208">
          {wedges.map((w, i) => (
            <Path key={i} d={w.d} fill="#1ec9b4" opacity={w.o} />
          ))}
        </Svg>
      </Animated.View>
      <Svg width={size} height={size} viewBox="0 0 208 208" style={StyleSheet.absoluteFill}>
        <G stroke="rgba(143,245,230,0.28)" strokeWidth={1} fill="none">
          <Circle cx={c} cy={c} r={28} />
          <Circle cx={c} cy={c} r={56} />
          <Circle cx={c} cy={c} r={84} />
          <Line x1={c} y1={8} x2={c} y2={200} />
          <Line x1={8} y1={c} x2={200} y2={c} />
        </G>
        {blips.map((b, i) => {
          const x = c + b[0] * 88;
          const y = c + b[1] * 88;
          const col = b[2] === 1 ? "#8ff5e6" : b[2] === 2 ? "#ff6b6b" : b[2] === 3 ? "#ffffff" : "#ffc247";
          return (
            <G key={i}>
              <Circle cx={x} cy={y} r={9} fill={col} opacity={0.25} />
              <Circle cx={x} cy={y} r={4.5} fill={col} />
            </G>
          );
        })}
        <Path d={`M${c} ${c - 9} L${c + 6} ${c + 6} L${c - 6} ${c + 6} Z`} fill="#fff" />
      </Svg>
    </View>
  );
}

/** Glass steering wheel: drag around the rim to turn (about ±100°);
 *  it springs back to centre when let go. */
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
    Animated.spring(this.knob, { toValue: { x: 0, y: 0 }, useNativeDriver: false, friction: 7, tension: 70 }).start();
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
          warmDiveSound();
          ctl.begin(e.x, e.y, size);
        })
        .onUpdate((e) => ctl.move(e.x, e.y))
        .onFinalize(() => ctl.release()),
    [ctl, disabled, size],
  );
  return (
    <View style={{ position: "absolute", left, bottom, alignItems: "center" }} pointerEvents="box-none">
      <GestureDetector gesture={gesture}>
        <View
          style={{ width: size, height: size, borderRadius: size / 2 }}
          testID="uw-stick"
          accessible
          accessibilityLabel="Steer. Drag to steer the sub up, down, left and right."
        >
          <Glass style={[StyleSheet.absoluteFill, { borderRadius: size / 2 }]} pointerEvents="none" />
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
              borderColor: "rgba(210,245,242,0.3)",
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
                { translateX: knob.x.interpolate({ inputRange: [-1, 1], outputRange: [-travel, travel] }) },
                { translateY: knob.y.interpolate({ inputRange: [-1, 1], outputRange: [-travel, travel] }) },
              ],
            }}
          >
            <View style={[styles.knobShadow, { borderRadius: kD / 2 }]}>
              <LinearGradient
                colors={["#ffffff", "#b9fbf2", C.teal]}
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
      <Text allowFontScaling={false} style={[styles.cap, ff(F.semi)]}>
        Steer
      </Text>
    </View>
  );
}

function TiltBall({ dial, size, ff }: { dial: Animated.ValueXY; size: number; ff: FF }) {
  const d = size * 0.8;
  return (
    <View style={{ width: size, alignItems: "center" }}>
      <Glass style={{ width: d, height: d, borderRadius: d / 2, alignItems: "center", justifyContent: "center" }}>
        <Animated.View
          style={{
            width: d * 0.3,
            height: d * 0.3,
            borderRadius: d * 0.15,
            backgroundColor: C.teal,
            transform: [
              { translateX: dial.x.interpolate({ inputRange: [-1, 1], outputRange: [-d * 0.3, d * 0.3] }) },
              { translateY: dial.y.interpolate({ inputRange: [-1, 1], outputRange: [-d * 0.3, d * 0.3] }) },
            ],
          }}
        />
      </Glass>
      <Text allowFontScaling={false} style={[styles.cap, ff(F.semi)]}>
        Tilt to steer
      </Text>
    </View>
  );
}

/** Throttle drag maths, outside render (gestures are built once). */
class LeverCtl {
  private h = 200;
  private last = -1;
  constructor(private onChange: (v: number) => void) {}
  sync(h: number, onChange: (v: number) => void) {
    this.h = h;
    this.onChange = onChange;
  }
  set(y: number) {
    const v = Math.max(0, Math.min(1, (this.h - y) / this.h));
    this.onChange(v);
    const notch = Math.round(v * 4);
    if (notch !== this.last) {
      if (this.last >= 0) hapticSelection();
      this.last = notch;
    }
  }
}

/** Slim glass capsule: drag or tap anywhere; it stays where set. */
function Throttle({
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
  const TW = 54;
  const bubble = 42;
  const [ctl] = useState(() => new LeverCtl(onChange));
  useEffect(() => ctl.sync(height, onChange), [ctl, height, onChange]);
  const gesture = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .minDistance(0)
        .shouldCancelWhenOutside(false)
        .enabled(!disabled)
        .onBegin((e) => {
          warmDiveSound();
          ctl.set(e.y);
        })
        .onUpdate((e) => ctl.set(e.y)),
    [disabled, ctl],
  );
  // approved: fill height calc(thr% - thr*.06px) inside a 3px inset;
  // the bubble's centre rides the top of the fill.
  const fillH = value.interpolate({ inputRange: [0, 1], outputRange: [0, height - 12] });
  const bubbleY = value.interpolate({ inputRange: [0, 1], outputRange: [height - bubble / 2, -bubble / 2] });
  return (
    <GestureDetector gesture={gesture}>
      <View
        style={{ width: TW, height }}
        testID="uw-throttle"
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Throttle"
        accessibilityValue={{ min: 0, max: 100, now: pct }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(e) => onChange((pct + (e.nativeEvent.actionName === "increment" ? 10 : -10)) / 100)}
      >
        <Glass style={StyleSheet.absoluteFill} radius={27} pointerEvents="none" />
        <Animated.View pointerEvents="none" style={[styles.thrFill, { height: fillH }]}>
          <LinearGradient colors={[C.aqua, C.teal]} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={[StyleSheet.absoluteFill, { borderRadius: 24 }]} />
        </Animated.View>
        <Animated.View
          pointerEvents="none"
          style={[styles.bubble, { width: bubble, height: bubble, borderRadius: bubble / 2, left: (TW - bubble) / 2, transform: [{ translateY: bubbleY }] }]}
        >
          <Text allowFontScaling={false} style={[styles.bubbleText, ff(F.bold)]}>
            {pct}
          </Text>
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

function RotateIcon({ reduce }: { reduce: boolean }) {
  const [a] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduce) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(700),
        Animated.timing(a, { toValue: 1, duration: 720, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
        Animated.delay(960),
        Animated.timing(a, { toValue: 0, duration: 0, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [a, reduce]);
  return (
    <Animated.View style={{ transform: [{ rotate: a.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "-90deg"] }) }] }}>
      <Svg width={54} height={54} viewBox="0 0 24 24" fill="none" stroke={C.teal} strokeWidth={1.6}>
        <Rect x="7" y="2.5" width="10" height="19" rx="2.5" />
        <Path d="M11 18.5h2" />
      </Svg>
    </Animated.View>
  );
}

function PauseMenu({
  ff,
  rel,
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
  onGfx,
}: {
  ff: FF;
  rel: number;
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
  onGfx: (q: number) => void;
}) {
  const sound = useDiveSoundPrefs();
  const glassBtn = (text: string, onPress: () => void, testID: string) => (
    <Pressable onPress={onPress} accessibilityRole="button" testID={testID} style={(s) => [styles.menuBtn, focusRing(s), s.pressed && { transform: [{ scale: 0.97 }] }]}>
      <Glass style={StyleSheet.absoluteFill} pointerEvents="none" />
      <Text allowFontScaling={false} style={[styles.menuText, ff(F.semi)]}>
        {text}
      </Text>
    </Pressable>
  );
  const seg = (items: { key: string; label: string; on: boolean; onPress: () => void; a11y: string }[], testID: string) => (
    <View style={styles.seg} testID={testID}>
      {items.map((it) => (
        <Pressable
          key={it.key}
          onPress={it.onPress}
          accessibilityRole="radio"
          accessibilityState={{ checked: it.on }}
          accessibilityLabel={it.a11y}
          testID={`${testID}-${it.key}`}
          hitSlop={4}
          style={(s) => [styles.segBtn, it.on && styles.segOn, focusRing(s)]}
        >
          <Text allowFontScaling={false} style={[styles.segText, ff(F.semi), it.on && { color: "#02262a" }]}>
            {it.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
  return (
    <View style={[StyleSheet.absoluteFill, styles.ovl]}>
      <BlurView intensity={30} tint="dark" style={StyleSheet.absoluteFill} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(4,20,31,0.62)" }]} />
      <Pressable style={StyleSheet.absoluteFill} onPress={onResume} accessibilityLabel="Close pause menu" />
      <View style={styles.pauseRow}>
        <View style={styles.menu}>
          <Text allowFontScaling={false} style={[styles.menuTitle, ff(F.bold)]}>
            Paused
          </Text>
          <Pressable onPress={onResume} accessibilityRole="button" testID="uw-resume" style={(s) => [styles.menuBtn, focusRing(s), s.pressed && { transform: [{ scale: 0.97 }] }]}>
            <LinearGradient colors={[C.teal, C.aqua]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[StyleSheet.absoluteFill, { borderRadius: 999 }]} />
            <Text allowFontScaling={false} style={[styles.menuText, ff(F.bold), { color: "#02262a" }]}>
              Resume
            </Text>
          </Pressable>
          <View style={[styles.menuBtn, styles.lvRow]}>
            <Glass style={StyleSheet.absoluteFill} pointerEvents="none" />
            <Text allowFontScaling={false} style={[styles.menuText, ff(F.med)]}>
              Level
            </Text>
            <View style={styles.lvCtl}>
              <Pressable
                onPress={() => onLevel(level - 1)}
                disabled={level <= minLevel}
                accessibilityRole="button"
                accessibilityLabel="Previous level"
                testID="uw-level-down"
                hitSlop={6}
                style={(s) => [styles.stepBtn, level <= minLevel && { opacity: 0.35 }, focusRing(s)]}
              >
                <Glass style={StyleSheet.absoluteFill} pointerEvents="none" />
                <Text allowFontScaling={false} style={[styles.stepText, ff(F.semi)]}>
                  −
                </Text>
              </Pressable>
              <Text allowFontScaling={false} style={[styles.menuText, ff(F.semi), { minWidth: 14, textAlign: "center" }]}>
                {rel}
              </Text>
              <Pressable
                onPress={() => onLevel(level + 1)}
                disabled={level >= maxLevel}
                accessibilityRole="button"
                accessibilityLabel="Next level"
                testID="uw-level-up"
                hitSlop={6}
                style={(s) => [styles.stepBtn, level >= maxLevel && { opacity: 0.35 }, focusRing(s)]}
              >
                <Glass style={StyleSheet.absoluteFill} pointerEvents="none" />
                <Text allowFontScaling={false} style={[styles.stepText, ff(F.semi)]}>
                  +
                </Text>
              </Pressable>
            </View>
          </View>
          {glassBtn("Restart dive", onRestart, "uw-restart")}
          {onMissions ? glassBtn("Dive select", onMissions, "uw-missions") : null}
          {glassBtn("Exit to SaliHub", onExit, "uw-exit")}
        </View>

        <View style={styles.settings}>
          <Text allowFontScaling={false} style={[styles.setLabel, ff(F.semi)]}>
            SOUND
          </Text>
          <View style={styles.soundRow}>
            <Pressable
              onPress={() => {
                hapticSelection();
                warmDiveSound();
                setDiveSound({ ...sound, muted: !sound.muted });
              }}
              accessibilityRole="switch"
              accessibilityState={{ checked: !sound.muted }}
              accessibilityLabel={sound.muted ? "Sound off. Tap to turn on" : "Sound on. Tap to mute"}
              testID="uw-mute"
              hitSlop={6}
              style={(s) => [styles.chip, !sound.muted && styles.chipOn, focusRing(s)]}
            >
              <Feather name={sound.muted ? "volume-x" : "volume-2"} size={15} color={sound.muted ? C.ink : "#02262a"} />
            </Pressable>
            <View style={styles.vol}>
              {[0.2, 0.4, 0.6, 0.8, 1].map((v) => (
                <Pressable
                  key={v}
                  onPress={() => {
                    hapticSelection();
                    warmDiveSound();
                    setDiveSound({ muted: false, volume: v });
                  }}
                  hitSlop={5}
                  accessibilityRole="button"
                  accessibilityLabel={`Volume ${Math.round(v * 5)} of 5`}
                  testID={`uw-vol-${Math.round(v * 5)}`}
                  style={styles.volHit}
                >
                  <View style={[styles.volPip, { height: 6 + v * 14 }, !sound.muted && sound.volume >= v - 0.01 && { backgroundColor: C.teal }]} />
                </Pressable>
              ))}
            </View>
            <Pressable
              onPress={() => {
                hapticSelection();
                onHaptics(!prefs.haptics);
              }}
              accessibilityRole="switch"
              accessibilityState={{ checked: prefs.haptics }}
              accessibilityLabel={prefs.haptics ? "Haptics on" : "Haptics off"}
              testID="uw-haptics"
              hitSlop={4}
              style={(s) => [styles.chip, prefs.haptics && styles.chipOn, focusRing(s)]}
            >
              <Text allowFontScaling={false} style={[styles.chipText, ff(F.semi), prefs.haptics && { color: "#02262a" }]}>
                Haptics
              </Text>
            </Pressable>
          </View>
          <Text allowFontScaling={false} style={[styles.setLabel, ff(F.semi)]}>
            STEERING
          </Text>
          {seg(
            [
              { key: "touch", label: "Touch", on: prefs.mode === "touch", onPress: () => onMode("touch"), a11y: "Steer with the wheel" },
              { key: "tilt", label: "Tilt", on: prefs.mode === "tilt", onPress: () => onMode("tilt"), a11y: "Steer by tilting the phone" },
            ],
            "uw-mode",
          )}
          <Text allowFontScaling={false} style={[styles.setLabel, ff(F.semi)]}>
            GRAPHICS
          </Text>
          {seg(
            [2, 1, 0].map((q) => ({
              key: GFX_NAMES[q].toLowerCase(),
              label: GFX_NAMES[q],
              on: prefs.gfx === q,
              onPress: () => onGfx(q),
              a11y: `Graphics ${GFX_NAMES[q]}`,
            })),
            "uw-gfx",
          )}
        </View>
      </View>
    </View>
  );
}

// ---------------------------------------------------------------- styles

// ---------------------------------------------------------------- styles
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.navy, overflow: "hidden", ...(Platform.OS === "web" ? ({ userSelect: "none" } as object) : null) },
  glassShadow: { shadowColor: "#000", shadowOpacity: 0.3, shadowRadius: 14, shadowOffset: { width: 0, height: 8 } },
  glassClip: { overflow: "hidden", borderWidth: 1, borderColor: C.edge },
  glassFill: { backgroundColor: C.glass },
  glassHi: { position: "absolute", top: 0, left: "12%", right: "12%", height: 1, backgroundColor: C.glassHi },
  focus: { ...(Platform.OS === "web" ? ({ outlineStyle: "solid", outlineWidth: 2, outlineColor: C.amber, outlineOffset: 2 } as object) : null) },
  hud: { position: "absolute", flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  left: { flexDirection: "row", gap: 10, alignItems: "center" },
  lvl: { paddingTop: 8, paddingBottom: 10, paddingHorizontal: 18, minWidth: 164 },
  micro: { color: C.mute, fontSize: 10.5, letterSpacing: 1.26 },
  bar: { height: 3, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.16)", marginTop: 7, overflow: "hidden" },
  barFill: { height: 3, borderRadius: 3 },
  center: { position: "absolute", left: 0, right: 0, top: 0, alignItems: "center", gap: 8 },
  score: { paddingVertical: 8, paddingHorizontal: 18, flexDirection: "row", alignItems: "center", gap: 14 },
  scoreLabel: { color: C.mute, fontSize: 11, letterSpacing: 1.1 },
  scoreNum: { color: C.ink, fontSize: 22, marginLeft: 6, fontVariant: ["tabular-nums"] },
  hearts: { flexDirection: "row", gap: 5 },
  heartGlow: { shadowColor: C.coral, shadowOpacity: 0.7, shadowRadius: 7, shadowOffset: { width: 0, height: 0 } },
  sonarWrap: { overflow: "hidden", borderWidth: 1, borderColor: C.edge, shadowColor: "#000", shadowOpacity: 0.35, shadowRadius: 14, shadowOffset: { width: 0, height: 8 } },
  statsWrap: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  stats: { paddingVertical: 9, paddingHorizontal: 10, flexDirection: "row", alignItems: "center" },
  stat: { paddingHorizontal: 22, alignItems: "center", gap: 1, minWidth: 92 },
  statLabel: { color: C.mute, fontSize: 10.5, letterSpacing: 1.05 },
  statVal: { color: C.ink, fontSize: 19, fontVariant: ["tabular-nums"] },
  statDiv: { width: 1, alignSelf: "stretch", backgroundColor: C.edge },
  cap: { color: C.mute, fontSize: 11, letterSpacing: 0.88, textAlign: "center" },
  pauseIcon: { flexDirection: "row", gap: 4 },
  pauseBar: { width: 5, height: 16, borderRadius: 1.5, backgroundColor: C.ink },
  pillBtn: { paddingVertical: 10, paddingHorizontal: 20, borderRadius: 999, alignItems: "center", justifyContent: "center", minHeight: 40 },
  amberFill: { backgroundColor: C.amber, borderRadius: 999, borderWidth: 1, borderColor: C.amber },
  revText: { color: C.ink, fontSize: 13, letterSpacing: 1.04 },
  thrFill: { position: "absolute", left: 3, right: 3, bottom: 3, borderRadius: 24, overflow: "hidden", shadowColor: C.teal, shadowOpacity: 0.5, shadowRadius: 11, shadowOffset: { width: 0, height: 0 } },
  bubble: { position: "absolute", top: 0, backgroundColor: "#ffffff", alignItems: "center", justifyContent: "center", shadowColor: "#000", shadowOpacity: 0.45, shadowRadius: 7, shadowOffset: { width: 0, height: 4 } },
  bubbleText: { color: "#04303a", fontSize: 15, fontVariant: ["tabular-nums"] },
  toastText: { color: C.ink, fontSize: 13, textAlign: "center" },
  rot: { backgroundColor: C.navy, alignItems: "center", justifyContent: "center", gap: 16, padding: 30, zIndex: 9 },
  rotText: { color: C.ink, fontSize: 17, textAlign: "center" },
  rotSub: { color: C.mute, fontSize: 14, textAlign: "center" },
  calRing: { width: 74, height: 74, borderRadius: 37, borderWidth: 3, borderColor: C.teal, alignItems: "center", justifyContent: "center" },
  calNum: { color: C.ink, fontSize: 28 },
  ovl: { alignItems: "center", justifyContent: "center", paddingHorizontal: 20, paddingBottom: 10 },
  pauseRow: { flexDirection: "row", gap: 28, alignItems: "center" },
  menu: { width: 260, gap: 10 },
  menuTitle: { color: C.ink, fontSize: 20, textAlign: "center", marginBottom: 2 },
  menuBtn: { height: 46, borderRadius: 999, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  menuText: { color: C.ink, fontSize: 15 },
  lvRow: { flexDirection: "row", justifyContent: "space-between", paddingLeft: 22, paddingRight: 7, overflow: "visible" },
  lvCtl: { flexDirection: "row", alignItems: "center", gap: 10 },
  stepBtn: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  stepText: { color: C.ink, fontSize: 18, marginTop: -1 },
  settings: { width: 250, gap: 8 },
  setLabel: { color: C.mute, fontSize: 10.5, letterSpacing: 1.26, marginTop: 4 },
  soundRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  chip: { height: 34, minWidth: 34, paddingHorizontal: 12, borderRadius: 999, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: C.edge, backgroundColor: C.glass },
  chipOn: { backgroundColor: C.aqua, borderColor: C.aqua },
  chipText: { color: C.ink, fontSize: 12.5 },
  vol: { flexDirection: "row", alignItems: "flex-end", height: 24 },
  volHit: { paddingHorizontal: 3, height: 24, justifyContent: "flex-end" },
  volPip: { width: 5, borderRadius: 3, backgroundColor: "rgba(210,245,242,0.25)" },
  seg: { flexDirection: "row", borderRadius: 999, borderWidth: 1, borderColor: C.edge, backgroundColor: C.glass, padding: 3, gap: 3 },
  segBtn: { flex: 1, height: 32, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  segOn: { backgroundColor: C.aqua },
  segText: { color: C.ink, fontSize: 12.5 },
  obj: { paddingVertical: 10, paddingHorizontal: 22, flexDirection: "row", alignItems: "baseline", gap: 10, maxWidth: 360 },
  objText: { color: C.ink, fontSize: 14.5 },
  objNum: { color: C.amber, fontSize: 14.5, fontVariant: ["tabular-nums"] },
  stage: { paddingVertical: 9, paddingHorizontal: 22 },
  stageText: { color: C.amber, fontSize: 11.5, letterSpacing: 2.2 },
  skipText: { color: C.ink, fontSize: 12.5, letterSpacing: 1.6 },
  sonarRow: { position: "absolute", flexDirection: "row", alignItems: "flex-start", gap: 8 },
  pearls: { paddingVertical: 7, paddingHorizontal: 13, flexDirection: "row", alignItems: "center", gap: 7 },
  pearlDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: C.aqua, shadowColor: C.aqua, shadowOpacity: 1, shadowRadius: 5, shadowOffset: { width: 0, height: 0 } },
  pearlText: { color: C.ink, fontSize: 11, letterSpacing: 1.3, fontVariant: ["tabular-nums"] },
  statUnit: { color: C.mute, fontSize: 11 },
  toast: { paddingVertical: 8, paddingHorizontal: 18, maxWidth: 460, marginBottom: 8 },
  captionText: { color: C.ink, fontSize: 13.5, textAlign: "center" },
  checks: { position: "absolute", paddingVertical: 12, paddingHorizontal: 16, width: 196 },
  checkRow: { flexDirection: "row", alignItems: "center", gap: 9, height: 22 },
  checkDot: { width: 8, height: 8, borderRadius: 4, marginHorizontal: 3, backgroundColor: "rgba(255,255,255,0.25)" },
  checkText: { color: C.ink, fontSize: 13 },
  countWrap: { position: "absolute", top: "34%" },
  countText: { color: C.ink, fontSize: 76, textShadowColor: "rgba(0,0,0,0.45)", textShadowRadius: 18, textShadowOffset: { width: 0, height: 4 }, fontVariant: ["tabular-nums"] },
  knobShadow: { shadowColor: C.teal, shadowOpacity: 0.55, shadowRadius: 10, shadowOffset: { width: 0, height: 2 } },
});
