// HIGH SEAS — the landscape race console.
// -----------------------------------------------------------------
// A port of hanmackay's approved highseas-ui.html. Takes the place of
// the shared MGC console for High Seas, the way InnardsConsole does,
// and keeps the same ref (setHud / setLevel), the same mission flow
// (one leg = one 21-lap race = three levels, result card from the
// play screen), Touch or Tilt steering, pause with sound, haptics and
// graphics settings, and a rotate prompt.
//
// The world (WebGL ocean and sky, landscapes, buoys, boats, weather,
// bow and spray) runs in ./scene.html through ./scene-view.
//
// Layout (frosted-glass pills, inside safe areas):
//   top left    pause · LEG 01 · LEVEL 1 OF 3 + thin teal bar
//   top centre  LAP 1 / 21 with the M1-M4 chips below
//   top right   score + 3 hearts; BEST LAP pill and sonar below
//   left        glass steering wheel (drag to turn, springs back)
//   right       slim throttle capsule with value bubble, REV pill
//   bottom      KNOTS · THROTTLE · LAP TIME
// No vertical text, no back button, no bank or level buttons: the
// level picker lives only in the pause menu.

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
  ScrollView,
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
import { paintRoot } from "@/src/games/salihub/transition/entrance";
import { haptic, hapticSelection, setHapticsEnabled } from "@/src/games/space/haptics";

import {
  publishSeas,
  readSeas,
  readSeasInput,
  resetSeas,
  resetSeasInput,
  seasEvent,
  useSeasTelemetry,
  writeSeasInput,
  type SeasPhase,
} from "./bus";
import { holdSeasSound, setSeasSound, startSeasSound, stopSeasSound, useSeasSoundPrefs, warmSeasSound } from "./race-sound";
import { firstLapOf, fmtLap, GATE_POINTS, LAPS, LAPS_PER_LEVEL, levelOfLap, ordinal, settleRace } from "./rules";
import { SceneView, type SceneHandle, type SceneMsg } from "./scene-view";

// ---------------------------------------------------------------- tokens (approved palette)
const C = {
  teal: "#1ec9b4",
  aqua: "#8ff5e6",
  amber: "#ffc247",
  coral: "#ff6b6b",
  navy: "#04141f",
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
const WHEEL_MAX = 1.75; // radians, about ±100°
const GFX_NAMES = ["Battery", "Balanced", "High"] as const;

// ---------------------------------------------------------------- prefs
type Mode = "touch" | "tilt";
type Prefs = { mode: Mode; sens: number; haptics: boolean; gfx: number; gfxPicked: boolean };
const PREFS_KEY = "mee.highseas.controls.v1";
const DEFAULT_PREFS: Prefs = { mode: "touch", sens: 0.5, haptics: true, gfx: 2, gfxPicked: false };

// The rules card shows when High Seas opens. A restart or the next leg
// in the same visit goes straight to the start lights.
let rulesSeenThisVisit = false;
/** Call when leaving High Seas for its start page. */
export function resetHighSeasVisit() {
  rulesSeenThisVisit = false;
}

// ---------------------------------------------------------------- props
export type HighSeasConsoleProps = {
  maxLevel: number;
  initialLevel?: number;
  minLevel?: number;
  levelLabel?: (level: number) => string;
  /** Leg (mission) number 1..4: sets the course and the rivals' pace. */
  leg?: number;
  mission?: MissionSpan;
  onMissionEnd?: (run: MissionRun) => void;
  onControlChange?: (state: MGCControlState) => void;
  onBack?: () => void;
  onRestart?: () => void;
  onMissions?: () => void;
};

type Mark = 0 | 1 | 2;

export const HighSeasConsole = forwardRef<MGCGameRef, HighSeasConsoleProps>(function HighSeasConsole(
  { maxLevel, initialLevel = 1, minLevel = 1, levelLabel, leg = 1, mission, onMissionEnd, onControlChange, onBack, onRestart, onMissions },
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
  const tele = useSeasTelemetry();
  const scene = useRef<SceneHandle>(null);

  // ---- race state
  const span = Math.max(1, Math.min(3, maxLevel - minLevel + 1));
  const relOf = (lvl: number) => Math.max(1, Math.min(span, lvl - minLevel + 1));
  const [level, setLevelState] = useState(() => Math.max(minLevel, Math.min(maxLevel, initialLevel)));
  const levelRef = useRef(level);
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [lap, setLap] = useState(firstLapOf(relOf(level)));
  const [best, setBest] = useState(0);
  const [marks, setMarks] = useState<Mark[]>([0, 0, 0, 0]);
  const [userPaused, setUserPaused] = useState(false);
  const [ended, setEnded] = useState(false);
  const [rev, setRev] = useState(false);
  const [lights, setLights] = useState<{ show: boolean; on: number; go: boolean }>({ show: false, on: 0, go: false });
  const [toast, setToast] = useState<string | null>(null);
  const scoreRef = useRef(0);
  const livesRef = useRef(3);
  const endedRef = useRef(false);
  const startLap = useRef(lap);
  const lapTimes = useRef<number[]>([]);
  const lapAvgs = useRef<number[]>([]);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [phase, setPhaseState] = useState<SeasPhase>(rulesSeenThisVisit ? "count" : "rules");
  const phaseRef = useRef(phase);
  const setPhase = useCallback((p: SeasPhase) => {
    phaseRef.current = p;
    setPhaseState(p);
    publishSeas({ phase: p });
  }, []);

  const clampLevel = useCallback((n: number) => Math.max(minLevel, Math.min(maxLevel, Math.floor(n))), [minLevel, maxLevel]);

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

  // ---- mount: landscape, sound
  useEffect(() => {
    ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE).catch(() => {});
    paintRoot(C.navy);
    resetSeas();
    resetSeasInput();
    publishSeas({ phase: phaseRef.current, level: relOf(levelRef.current) });
    startSeasSound();
    return () => {
      stopSeasSound();
      ScreenOrientation.unlockAsync().catch(() => {});
      resetSeasInput();
      resetSeas();
      if (toastTimer.current) clearTimeout(toastTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Web: no scroll, zoom or text selection while racing.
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
      const i = readSeasInput();
      scene.current?.send({ t: "input", steer: i.steer, thr: i.thr, rev: i.rev });
    });
  }, []);

  // Wheel: value in radians, shown by rotating the glass wheel.
  const wheel = useRef(0);
  const dragging = useRef(false);
  const [wheelRot] = useState(() => new Animated.Value(0));
  const springRaf = useRef(0);
  const setWheel = useCallback(
    (v: number) => {
      wheel.current = Math.max(-WHEEL_MAX, Math.min(WHEEL_MAX, v));
      wheelRot.setValue(wheel.current);
      writeSeasInput({ steer: wheel.current / WHEEL_MAX });
      pushInput();
    },
    [pushInput, wheelRot],
  );
  const springBack = useCallback(() => {
    if (springRaf.current) return;
    let last = 0;
    const loop = (now: number) => {
      const k = last ? Math.min(3, (now - last) / (1000 / 60)) : 1;
      last = now;
      if (dragging.current) {
        springRaf.current = 0;
        return;
      }
      const v = wheel.current * Math.pow(0.9, k);
      setWheel(Math.abs(v) < 0.002 ? 0 : v);
      if (wheel.current === 0) {
        springRaf.current = 0;
        return;
      }
      springRaf.current = requestAnimationFrame(loop);
    };
    springRaf.current = requestAnimationFrame(loop);
  }, [setWheel]);
  useEffect(() => () => cancelAnimationFrame(springRaf.current), []);

  const [thr] = useState(() => new Animated.Value(0));
  const [thrPct, setThrPct] = useState(0);
  const setThrottle = useCallback(
    (v: number) => {
      const c = Math.max(0, Math.min(100, Math.round(v * 100))) / 100;
      writeSeasInput({ thr: c });
      thr.setValue(c);
      setThrPct(Math.round(c * 100));
      pushInput();
    },
    [pushInput, thr],
  );
  const toggleRev = useCallback(() => {
    const next = !readSeasInput().rev;
    writeSeasInput({ rev: next });
    setRev(next);
    seasEvent("rev");
    hapticSelection();
    pushInput();
  }, [pushInput]);

  // ---- pause -> scene + sound
  useEffect(() => {
    scene.current?.send({ t: "pause", v: paused });
    holdSeasSound(paused);
  }, [paused]);

  useEffect(() => {
    onControlChange?.({ pitch: 0, bank: 0, throttle: 0, direction: "forward", level, handedness: "right", paused });
  }, [level, paused, onControlChange]);

  // ---- hit flash (approved red edge)
  const [hitFlash] = useState(() => new Animated.Value(0));
  const flashHit = useCallback(() => {
    hitFlash.setValue(1);
    Animated.timing(hitFlash, { toValue: 0, duration: 900, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
  }, [hitFlash]);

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

  // ---- start sequence: red, red, red, green GO
  const resetRace = useCallback(
    (fromLap: number) => {
      startLap.current = fromLap;
      lapTimes.current = [];
      lapAvgs.current = [];
      scoreRef.current = 0;
      livesRef.current = 3;
      setScore(0);
      setLives(3);
      setBest(0);
      setLap(fromLap);
      setMarks([0, 0, 0, 0]);
      publishSeas({ level: levelOfLap(fromLap), knots: 0, lapTime: 0 });
      scene.current?.send({ t: "restart", lap: fromLap, phase: "idle" });
    },
    [],
  );
  const beginCount = useCallback(() => {
    setPhase("count");
    scene.current?.send({ t: "count" });
  }, [setPhase]);

  useEffect(() => {
    if (phase !== "count" || paused) {
      const t = setTimeout(() => setLights((l) => (l.show && !l.go ? { show: false, on: 0, go: false } : l)), 0);
      return () => clearTimeout(t);
    }
    const ts: ReturnType<typeof setTimeout>[] = [setTimeout(() => setLights({ show: true, on: 0, go: false }), 0)];
    [0, 1, 2].forEach((i) =>
      ts.push(
        setTimeout(() => {
          setLights({ show: true, on: i + 1, go: false });
          seasEvent("light");
          hapticSelection();
        }, 600 + i * 800),
      ),
    );
    ts.push(
      setTimeout(() => {
        setLights({ show: true, on: 3, go: true });
        setPhase("race");
        scene.current?.send({ t: "go" });
        seasEvent("go");
        haptic("success");
      }, 3200),
    );
    return () => ts.forEach(clearTimeout);
  }, [phase, paused, setPhase]);
  useEffect(() => {
    if (!lights.go) return;
    const t = setTimeout(() => setLights({ show: false, on: 0, go: false }), 1200);
    return () => clearTimeout(t);
  }, [lights.go]);

  // ---- scene -> console
  const onScene = useCallback(
    (m: SceneMsg) => {
      switch (m.t) {
        case "ready": {
          const p = prefsRef.current;
          scene.current?.send({
            t: "init",
            leg,
            lap: startLap.current,
            gfx: p.gfx,
            gfxPicked: p.gfxPicked,
            reduce,
            paused: pausedRef.current,
            phase: phaseRef.current === "race" ? "race" : "idle",
          });
          const i = readSeasInput();
          scene.current?.send({ t: "input", steer: i.steer, thr: i.thr, rev: i.rev });
          if (phaseRef.current === "count") scene.current?.send({ t: "count" });
          break;
        }
        case "tele":
          publishSeas({
            knots: Number(m.kn) || 0,
            lapTime: Number(m.lapT) || 0,
            cur: typeof m.cur === "number" ? m.cur : -1,
            blips: Array.isArray(m.blips) ? (m.blips as [number, number, number][]) : [],
            boost: Number(m.boost) || 0,
            level: Number(m.lvl) || readSeas().level,
          });
          break;
        case "gate": {
          if (endedRef.current) break;
          const mk = Math.max(0, Math.min(3, Number(m.m) || 0));
          const ok = !!m.ok;
          setMarks((prev) => {
            const n = prev.slice() as Mark[];
            n[mk] = ok ? 1 : 2;
            return n;
          });
          if (ok) {
            scoreRef.current += GATE_POINTS;
            setScore(scoreRef.current);
            seasEvent("gate");
            haptic("light");
          } else {
            livesRef.current = Math.max(0, livesRef.current - 1);
            setLives(livesRef.current);
            seasEvent("miss");
            haptic("error");
            flashHit();
            if (livesRef.current <= 0) endRun(false, "Three gates missed. Out of hearts.");
            else say(`Missed M${mk + 1}. ${livesRef.current} ${livesRef.current === 1 ? "heart" : "hearts"} left.`, 2000);
          }
          break;
        }
        case "lap": {
          if (endedRef.current) break;
          const done = Number(m.lap) || 1;
          const time = Number(m.time) || 0;
          lapTimes.current.push(time);
          lapAvgs.current.push(Number(m.avg) || 0);
          setBest((b) => (!b || time < b ? time : b));
          setMarks([0, 0, 0, 0]);
          haptic("medium");
          const notes: string[] = [];
          if (done % LAPS_PER_LEVEL === 0) {
            // every 7 laps: average knots over those laps, as raw points
            const from = Math.max(startLap.current, done - LAPS_PER_LEVEL + 1);
            const raced = lapAvgs.current.slice(-(done - from + 1));
            const avg = raced.length ? raced.reduce((s, v) => s + v, 0) / raced.length : 0;
            const pts = Math.round(avg);
            scoreRef.current += pts;
            setScore(scoreRef.current);
            notes.push(`Laps ${from}–${done} averaged ${pts} kn · +${pts}`);
          }
          if (done >= LAPS) break; // "finish" follows
          setLap(done + 1);
          const nextLevel = levelOfLap(done + 1);
          if (nextLevel !== levelOfLap(done)) {
            const lv = clampLevel(minLevel + nextLevel - 1);
            levelRef.current = lv;
            setLevelState(lv);
            if (livesRef.current < 3) {
              livesRef.current += 1;
              setLives(livesRef.current);
            }
            haptic("success");
            notes.push(nextLevel === 2 ? "Level 2 · Midday. One heart back." : "Level 3 · Storm at dusk. One heart back.");
          }
          if (notes.length) say(notes.join("  ·  "), 3600);
          break;
        }
        case "finish": {
          if (endedRef.current) break;
          const r = settleRace(leg, startLap.current, lapTimes.current);
          scoreRef.current += r.podium + r.fastest;
          setScore(scoreRef.current);
          seasEvent("finish");
          haptic("success");
          const parts = [`You finished ${ordinal(r.position)}${r.podium ? ` · +${r.podium}` : ""}`];
          if (r.fastest) parts.push(`${r.fastestRank === 1 ? "Fastest" : "Second-fastest"} lap · +${r.fastest}`);
          say(parts.join("  ·  "), 4000);
          setTimeout(() => endRun(true, MISSION_CLEARED), 2800);
          break;
        }
        case "splash":
          seasEvent("splash", Math.min(1, 0.5 + (Number(m.v) || 0) * 0.5));
          haptic("light");
          break;
        case "thunder": {
          const power = Number(m.power) || 0.7;
          setTimeout(() => {
            if (pausedRef.current) return;
            seasEvent("thunder", power);
            if (power > 0.7) haptic("medium");
          }, Math.max(0, Number(m.delay) || 0) * 1000);
          break;
        }
        case "gfx":
          if (typeof m.q === "number") {
            savePrefs({ ...prefsRef.current, gfx: m.q, gfxPicked: false });
            if (m.auto) say(`Graphics set to ${GFX_NAMES[m.q]} to keep the race smooth.`, 3000);
          }
          break;
      }
    },
    [leg, reduce, endRun, flashHit, say, clampLevel, minLevel, savePrefs],
  );

  // ---- start from the rules card / restart paths
  const startRace = useCallback(() => {
    rulesSeenThisVisit = true;
    warmSeasSound();
    hapticSelection();
    resetRace(startLap.current);
    beginCount();
  }, [beginCount, resetRace]);
  // Restart or next leg in the same visit: straight to the lights.
  useEffect(() => {
    if (phaseRef.current === "count") {
      scene.current?.send({ t: "count" });
    }
  }, []);

  // Level picked from Pause: that level's laps, from the start lights.
  const pickLevel = (n: number) => {
    const next = clampLevel(n);
    if (next === levelRef.current) return;
    hapticSelection();
    levelRef.current = next;
    setLevelState(next);
    if (phaseRef.current === "rules") {
      startLap.current = firstLapOf(relOf(next));
      setLap(startLap.current);
      publishSeas({ level: relOf(next) });
      scene.current?.send({ t: "restart", lap: startLap.current, phase: "idle" });
      return;
    }
    resetRace(firstLapOf(relOf(next)));
    beginCount();
  };

  // ---- tilt: calibrate, then stream
  const fallBack = (why: string) => {
    say(why, 3200);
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
    const full = fullTilt(prefs.sens);
    DeviceMotion.setUpdateInterval(33);
    const sub = DeviceMotion.addListener((ev) => {
      const g = ev.accelerationIncludingGravity;
      if (!g) return;
      const a = readAngles(g);
      // Turn the phone clockwise = steer right (see commit 948ba65).
      const tr = shapeTilt(wrapAngle(a.roll - neutral.roll) / full);
      r += (tr - r) * TILT_SMOOTH;
      setWheel(r * WHEEL_MAX);
    });
    return () => {
      sub.remove();
      setWheel(0);
    };
  }, [tiltMode, neutral, paused, prefs.sens, setWheel]);

  const chooseMode = async (m: Mode) => {
    setNeutral(null);
    warmSeasSound();
    if (m === "touch") {
      setWheel(0);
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

  // ---- keyboard: ← → (or A D) steer, ↑ ↓ throttle, R reverse, Esc pause
  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    const k = { l: false, r: false };
    let raf = 0;
    const loop = () => {
      if (pausedRef.current) {
        raf = 0;
        return;
      }
      if (k.l && !k.r) setWheel(wheel.current - 0.05);
      else if (k.r && !k.l) setWheel(wheel.current + 0.05);
      else {
        raf = 0;
        dragging.current = false;
        if (prefsRef.current.mode !== "tilt") springBack();
        return;
      }
      raf = requestAnimationFrame(loop);
    };
    const kd = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (key === "arrowleft" || key === "a") k.l = true;
      else if (key === "arrowright" || key === "d") k.r = true;
      else if (key === "arrowup") setThrottle(readSeasInput().thr + 0.08);
      else if (key === "arrowdown") setThrottle(readSeasInput().thr - 0.08);
      else if (key === "r" && !e.repeat) {
        toggleRev();
        return;
      } else if (key === "escape") {
        if (phaseRef.current !== "rules" && !endedRef.current) setUserPaused((v) => !v);
        return;
      } else return;
      e.preventDefault();
      warmSeasSound();
      if ((k.l || k.r) && !raf && prefsRef.current.mode !== "tilt") {
        dragging.current = true;
        raf = requestAnimationFrame(loop);
      }
    };
    const ku = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (key === "arrowleft" || key === "a") k.l = false;
      else if (key === "arrowright" || key === "d") k.r = false;
    };
    window.addEventListener("keydown", kd);
    window.addEventListener("keyup", ku);
    return () => {
      window.removeEventListener("keydown", kd);
      window.removeEventListener("keyup", ku);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [setWheel, setThrottle, toggleRev, springBack]);

  // ---- layout (approved sizes; compact under 400 px tall)
  const sl = insets.left, sr = insets.right, st = insets.top, sb = insets.bottom;
  const wheelD = compact ? 118 : 150;
  const sonarD = compact ? 84 : 104;
  // The approved capsule is 200 px (150 when short). Its caption sits
  // above the value bubble's highest point and must clear the sonar,
  // so the capsule shrinks on short screens.
  const sonarBottom = (compact ? 58 : 66) + st + 30 + 6 + sonarD;
  const thrH = Math.round(Math.max(104, Math.min(compact ? 150 : 200, H - 62 - sb - sonarBottom - 44)));
  const rel = relOf(level);
  const label = levelLabel ? levelLabel(level) : `LEG ${String(leg).padStart(2, "0")} · LEVEL ${rel} OF ${span}`;
  const passed = marks.filter((x) => x === 1).length;
  const prog = 2 + ((lap - 1) / LAPS + passed / (LAPS * 4)) * 98;
  const racingHud = !portrait;
  const playing = phase !== "rules";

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

      {racingHud ? (
        <>
          {/* ---- top row */}
          <View style={[styles.hud, { left: 14 + sl, right: 14 + sr, top: 10 + st }]} pointerEvents="box-none">
            <View style={styles.left} pointerEvents="box-none">
              <GlassButton
                size={44}
                label="Pause"
                testID="seas-pause"
                onPress={() => {
                  if (phaseRef.current === "rules" || endedRef.current) return;
                  hapticSelection();
                  warmSeasSound();
                  setUserPaused(true);
                }}
              >
                <View style={styles.pauseIcon} pointerEvents="none">
                  <View style={styles.pauseBar} />
                  <View style={styles.pauseBar} />
                </View>
              </GlassButton>
              <Glass style={[styles.lvl, compact && { minWidth: 140 }]} pointerEvents="none">
                <Text allowFontScaling={false} numberOfLines={1} style={[styles.micro, ff(F.semi)]}>
                  {label}
                </Text>
                <View style={styles.bar}>
                  <LinearGradient
                    colors={[C.teal, C.aqua]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={[styles.barFill, { width: `${Math.min(100, prog)}%` }]}
                  />
                </View>
              </Glass>
            </View>

            <View style={styles.center} pointerEvents="none">
              <Glass style={[styles.lap, compact && { paddingVertical: 6, paddingHorizontal: 20 }]}>
                <Text allowFontScaling={false} style={[styles.lapLabel, ff(F.semi)]}>
                  LAP
                </Text>
                <Text allowFontScaling={false} style={[styles.lapNum, ff(F.bold)]}>
                  {Math.min(lap, LAPS)}{" "}
                  <Text style={[styles.lapOf, ff(F.med)]}>/ {LAPS}</Text>
                </Text>
              </Glass>
              <Glass style={styles.marks}>
                {[0, 1, 2, 3].map((i) => {
                  const st2 = marks[i];
                  const next = playing && tele.cur === i && st2 === 0;
                  return (
                    <View
                      key={i}
                      style={[styles.mk, compact && { paddingVertical: 5, paddingHorizontal: 9 }, next && styles.mkNext]}
                      accessibilityLabel={`Mark ${i + 1}: ${st2 === 1 ? "passed" : st2 === 2 ? "missed" : next ? "next" : "pending"}`}
                    >
                      <View
                        style={[
                          styles.mkDot,
                          st2 === 1 && styles.mkDotOn,
                          st2 === 2 && { backgroundColor: C.coral },
                          next && styles.mkDotNext,
                        ]}
                      />
                      <Text
                        allowFontScaling={false}
                        style={[styles.mkText, compact && { fontSize: 11 }, ff(F.semi), (st2 === 1 || next) && { color: C.ink }]}
                      >
                        M{i + 1}
                      </Text>
                    </View>
                  );
                })}
              </Glass>
            </View>

            <Glass style={styles.score} pointerEvents="none">
              <View style={{ flexDirection: "row", alignItems: "baseline" }}>
                <Text allowFontScaling={false} style={[styles.scoreLabel, ff(F.semi)]}>
                  SCORE
                </Text>
                <Text allowFontScaling={false} style={[styles.scoreNum, ff(F.bold)]}>
                  {score}
                </Text>
              </View>
              <Hearts lives={lives} />
            </Glass>
          </View>

          {/* ---- best lap + sonar */}
          <View style={[styles.sonarBox, { right: 14 + sr, top: (compact ? 58 : 66) + st }]} pointerEvents="none">
            <Glass style={styles.best}>
              <Text allowFontScaling={false} style={[styles.bestLabel, ff(F.semi)]}>
                BEST LAP
              </Text>
              <Text allowFontScaling={false} style={[styles.bestNum, ff(F.semi)]}>
                {best ? fmtLap(best) : "—"}
              </Text>
            </Glass>
            <Sonar size={sonarD} blips={tele.blips} reduce={reduce} paused={paused} />
          </View>

          {/* ---- wheel */}
          {playing ? (
            <Wheel
              size={wheelD}
              left={34 + sl}
              bottom={30 + sb}
              rot={wheelRot}
              disabled={paused || tiltMode}
              tilt={tiltMode}
              ff={ff}
              onStart={() => {
                dragging.current = true;
                warmSeasSound();
              }}
              onTurn={setWheel}
              getWheel={() => wheel.current}
              onEnd={() => {
                dragging.current = false;
                if (!tiltMode) springBack();
              }}
            />
          ) : null}

          {/* ---- REV + throttle */}
          {playing ? (
            <>
              <GlassPill
                onPress={toggleRev}
                label={rev ? "Reverse on" : "Reverse off"}
                testID="seas-rev"
                active={rev}
                style={{ position: "absolute", right: 104 + sr, bottom: 62 + sb }}
              >
                <Text allowFontScaling={false} style={[styles.revText, ff(F.semi), rev && { color: "#2a1d00" }]}>
                  REV
                </Text>
              </GlassPill>
              <View style={{ position: "absolute", right: 34 + sr, bottom: 62 + sb, alignItems: "center" }}>
                <Text allowFontScaling={false} style={[styles.cap, ff(F.semi), { marginBottom: 24 }]}>
                  Throttle
                </Text>
                <Throttle value={thr} pct={thrPct} height={thrH} disabled={paused} onChange={setThrottle} ff={ff} />
              </View>
            </>
          ) : null}

          {/* ---- stats */}
          <View style={[styles.statsWrap, { bottom: 14 + sb }]} pointerEvents="none">
            <Glass style={styles.stats}>
              <Stat label="KNOTS" value={`${tele.knots}`} ff={ff} />
              <View style={styles.statDiv} />
              <Stat label="THROTTLE" value={`${thrPct}%`} ff={ff} />
              <View style={styles.statDiv} />
              <Stat label="LAP TIME" value={fmtLap(tele.lapTime)} ff={ff} />
            </Glass>
          </View>

          {/* ---- start lights */}
          {lights.show ? (
            <View style={[styles.lightsWrap, { top: H * 0.34 - 50 }]} pointerEvents="none">
              <Glass style={styles.lights} radius={28}>
                <View style={styles.ls}>
                  {[0, 1, 2].map((i) => (
                    <View
                      key={i}
                      style={[styles.light, lights.go ? styles.lightG : i < lights.on ? styles.lightR : null]}
                    />
                  ))}
                </View>
                <Text allowFontScaling={false} style={[styles.lightsText, ff(F.bold)]} accessibilityLiveRegion="polite">
                  {lights.go ? "GO" : "Get ready"}
                </Text>
              </Glass>
            </View>
          ) : null}

          {toast ? (
            <View style={[styles.toastWrap, { bottom: 14 + sb + 62 }]} pointerEvents="none">
              <Glass style={styles.toast}>
                <Text allowFontScaling={false} numberOfLines={2} style={[styles.toastText, ff(F.med)]} accessibilityLiveRegion="polite">
                  {toast}
                </Text>
              </Glass>
            </View>
          ) : null}
        </>
      ) : null}

      {/* ---- overlays */}
      {portrait ? (
        <View style={[StyleSheet.absoluteFill, styles.rot]}>
          <RotateIcon reduce={reduce} />
          <Text allowFontScaling={false} style={[styles.rotText, ff(F.semi)]}>
            Rotate your phone to play High Seas
          </Text>
        </View>
      ) : calibrating ? (
        <View style={[StyleSheet.absoluteFill, styles.rot]}>
          <Text allowFontScaling={false} style={[styles.rotText, ff(F.semi)]}>
            Hold your phone comfortably
          </Text>
          <Text allowFontScaling={false} style={[styles.rotSub, ff(F.med)]}>
            This position becomes straight ahead.
          </Text>
          <View style={styles.calRing}>
            <Text allowFontScaling={false} style={[styles.calNum, ff(F.bold)]}>
              {calibCount > 0 ? calibCount : "✓"}
            </Text>
          </View>
        </View>
      ) : phase === "rules" ? (
        <RulesCard ff={ff} compact={compact} st={st} onGo={startRace} />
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
            warmSeasSound();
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
              resetRace(startLap.current);
              beginCount();
            }
          }}
          onMissions={onMissions}
          onExit={() => {
            hapticSelection();
            resetHighSeasVisit();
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

function Stat({ label, value, ff }: { label: string; value: string; ff: FF }) {
  return (
    <View style={styles.stat}>
      <Text allowFontScaling={false} style={[styles.statLabel, ff(F.semi)]}>
        {label}
      </Text>
      <Text allowFontScaling={false} style={[styles.statVal, ff(F.semi)]}>
        {value}
      </Text>
    </View>
  );
}

/** Circular glass sonar with a sweep and blips for the next gates. */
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
          const col = b[2] === 1 ? "#27d68a" : b[2] === 2 ? "#ff6b6b" : "#ffc247";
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
class WheelCtl {
  private a0 = 0;
  private r0 = 0;
  private edge = false;
  constructor(
    private size: number,
    private get: () => number,
    private set: (v: number) => void,
  ) {}
  sync(size: number, get: () => number, set: (v: number) => void) {
    this.size = size;
    this.get = get;
    this.set = set;
  }
  private ang(x: number, y: number) {
    return Math.atan2(y - this.size / 2, x - this.size / 2);
  }
  begin(x: number, y: number) {
    this.a0 = this.ang(x, y);
    this.r0 = this.get();
  }
  move(x: number, y: number) {
    let d = this.ang(x, y) - this.a0;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    const v = Math.max(-WHEEL_MAX, Math.min(WHEEL_MAX, this.r0 + d));
    this.set(v);
    const edge = Math.abs(v) >= WHEEL_MAX - 0.01;
    if (edge && !this.edge) hapticSelection();
    this.edge = edge;
  }
}

function Wheel({
  size,
  left,
  bottom,
  rot,
  disabled,
  tilt,
  ff,
  onStart,
  onTurn,
  getWheel,
  onEnd,
}: {
  size: number;
  left: number;
  bottom: number;
  rot: Animated.Value;
  disabled: boolean;
  tilt: boolean;
  ff: FF;
  onStart: () => void;
  onTurn: (v: number) => void;
  getWheel: () => number;
  onEnd: () => void;
}) {
  const [ctl] = useState(() => new WheelCtl(size, getWheel, onTurn));
  useEffect(() => ctl.sync(size, getWheel, onTurn), [ctl, size, getWheel, onTurn]);
  const gesture = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .minDistance(0)
        .shouldCancelWhenOutside(false)
        .enabled(!disabled)
        .onBegin((e) => {
          onStart();
          ctl.begin(e.x, e.y);
        })
        .onUpdate((e) => ctl.move(e.x, e.y))
        .onFinalize(() => onEnd()),
    [ctl, disabled, onStart, onEnd],
  );
  const deg = rot.interpolate({ inputRange: [-WHEEL_MAX, WHEEL_MAX], outputRange: [`${-WHEEL_MAX * 57.3}deg`, `${WHEEL_MAX * 57.3}deg`] });
  return (
    <View style={{ position: "absolute", left, bottom, alignItems: "center" }} pointerEvents="box-none">
      <GestureDetector gesture={gesture}>
        <View
          style={{ width: size, height: size, borderRadius: size / 2 }}
          testID="seas-wheel"
          accessible
          accessibilityLabel={tilt ? "Steering wheel, turned by tilting the phone" : "Steering wheel. Drag around the rim to steer."}
        >
          <Glass style={StyleSheet.absoluteFill} radius={size / 2} pointerEvents="none" />
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: size / 2, overflow: "hidden" }]}>
            <Svg width={size} height={size}>
              <Defs>
                <RadialGradient id="wg" cx="50%" cy="50%" r="50%">
                  <Stop offset="0" stopColor="#fff" stopOpacity={0.04} />
                  <Stop offset="1" stopColor="#fff" stopOpacity={0.1} />
                </RadialGradient>
              </Defs>
              <Circle cx={size / 2} cy={size / 2} r={size / 2} fill="url(#wg)" />
            </Svg>
          </View>
          <Animated.View pointerEvents="none" style={{ position: "absolute", left: 8, top: 8, width: size - 16, height: size - 16, transform: [{ rotate: deg }] }}>
            <Svg width={size - 16} height={size - 16} viewBox="0 0 100 100">
              <Circle cx={50} cy={50} r={44} fill="none" stroke="#e9fffb" strokeOpacity={0.85} strokeWidth={7} />
              <Circle cx={50} cy={50} r={44} fill="none" stroke="#1ec9b4" strokeOpacity={0.5} strokeWidth={1.5} strokeDasharray="2 5" />
              <Path d="M50 50V8M50 50L86 71M50 50L14 71" stroke="#e9fffb" strokeOpacity={0.8} strokeWidth={3.5} strokeLinecap="round" />
              <Circle cx={50} cy={50} r={11} fill="#1ec9b4" />
              <Circle cx={50} cy={50} r={11} fill="none" stroke="#fff" strokeOpacity={0.6} />
              <Circle cx={50} cy={7} r={3} fill="#ffc247" />
            </Svg>
          </Animated.View>
        </View>
      </GestureDetector>
      <Text allowFontScaling={false} style={[styles.cap, ff(F.semi), { marginTop: 4 }]}>
        {tilt ? "Tilt to steer" : "Steer"}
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
          warmSeasSound();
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
        testID="seas-throttle"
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

function RulesCard({ ff, compact, st, onGo }: { ff: FF; compact: boolean; st: number; onGo: () => void }) {
  const row = (tag: string, text: string, amber?: boolean) => (
    <View style={[styles.row, compact && { marginVertical: 5 }]}>
      <View style={[styles.tag, amber && styles.tagA]}>
        <Text allowFontScaling={false} style={[styles.tagText, ff(F.bold), amber && { color: C.amber }]}>
          {tag}
        </Text>
      </View>
      <Text allowFontScaling={false} style={[styles.rowText, compact && { fontSize: 13 }, ff(F.reg)]}>
        {text}
      </Text>
    </View>
  );
  return (
    <View style={[StyleSheet.absoluteFill, styles.ovl, { paddingTop: 10 + st }]}>
      <BlurView intensity={30} tint="dark" style={StyleSheet.absoluteFill} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(4,20,31,0.62)" }]} />
      <View style={[styles.card, compact && { paddingVertical: 16, paddingHorizontal: 20 }]}>
        <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} showsVerticalScrollIndicator={false} bounces={false}>
          <Text allowFontScaling={false} style={[styles.cardEyebrow, ff(F.semi)]}>
            RACE RULES
          </Text>
          <Text allowFontScaling={false} style={[styles.cardTitle, ff(F.bold)]}>
            Twenty-one laps. Three ways to score. Home leg follows.
          </Text>
          <Text allowFontScaling={false} style={[styles.sec, ff(F.semi)]}>
            PODIUM
          </Text>
          {row("1st", "30 points for the race winner.")}
          {row("2nd", "20 points for second place.")}
          {row("3rd", "10 points for third place.")}
          <Text allowFontScaling={false} style={[styles.sec, ff(F.semi)]}>
            LAP SPEED
          </Text>
          {row("+30", "Fastest lap of the race. May be the same driver as the winner.", true)}
          {row("+20", "Second-fastest lap of the race.", true)}
          {row("+pts", "Every 7 laps, your average knots over those laps add as raw points.", true)}
        </ScrollView>
        {/* Kept outside the scroll so it is always in reach on short screens. */}
        <Pressable
          onPress={onGo}
          accessibilityRole="button"
          testID="seas-go"
          style={(s) => [styles.cta, compact && { marginTop: 12, height: 46 }, focusRing(s), s.pressed && { transform: [{ scale: 0.98 }] }]}
        >
          <LinearGradient colors={[C.teal, C.aqua]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[StyleSheet.absoluteFill, { borderRadius: 999 }]} />
          <Text allowFontScaling={false} style={[styles.ctaText, ff(F.bold)]}>
            Start the race
          </Text>
        </Pressable>
      </View>
    </View>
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
  const sound = useSeasSoundPrefs();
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
          <Pressable onPress={onResume} accessibilityRole="button" testID="seas-resume" style={(s) => [styles.menuBtn, focusRing(s), s.pressed && { transform: [{ scale: 0.97 }] }]}>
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
                testID="seas-level-down"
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
                testID="seas-level-up"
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
          {glassBtn("Restart race", onRestart, "seas-restart")}
          {onMissions ? glassBtn("Race select", onMissions, "seas-missions") : null}
          {glassBtn("Exit to Salihub", onExit, "seas-exit")}
        </View>

        <View style={styles.settings}>
          <Text allowFontScaling={false} style={[styles.setLabel, ff(F.semi)]}>
            SOUND
          </Text>
          <View style={styles.soundRow}>
            <Pressable
              onPress={() => {
                hapticSelection();
                warmSeasSound();
                setSeasSound({ ...sound, muted: !sound.muted });
              }}
              accessibilityRole="switch"
              accessibilityState={{ checked: !sound.muted }}
              accessibilityLabel={sound.muted ? "Sound off. Tap to turn on" : "Sound on. Tap to mute"}
              testID="seas-mute"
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
                    warmSeasSound();
                    setSeasSound({ muted: false, volume: v });
                  }}
                  hitSlop={5}
                  accessibilityRole="button"
                  accessibilityLabel={`Volume ${Math.round(v * 5)} of 5`}
                  testID={`seas-vol-${Math.round(v * 5)}`}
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
              testID="seas-haptics"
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
            "seas-mode",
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
            "seas-gfx",
          )}
        </View>
      </View>
    </View>
  );
}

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
  lap: { paddingVertical: 8, paddingHorizontal: 26, flexDirection: "row", alignItems: "baseline", gap: 10 },
  lapLabel: { color: C.mute, fontSize: 10.5, letterSpacing: 1.26 },
  lapNum: { color: C.ink, fontSize: 22, fontVariant: ["tabular-nums"] },
  lapOf: { color: C.mute, fontSize: 14 },
  marks: { flexDirection: "row", gap: 6, padding: 6 },
  mk: { flexDirection: "row", alignItems: "center", gap: 7, paddingVertical: 6, paddingHorizontal: 12, borderRadius: 999, backgroundColor: "rgba(0,0,0,0.25)" },
  mkNext: { borderWidth: 1, borderColor: C.amber, paddingVertical: 5, paddingHorizontal: 11 },
  mkDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: "rgba(255,255,255,0.3)" },
  mkDotOn: { backgroundColor: C.teal, shadowColor: C.teal, shadowOpacity: 1, shadowRadius: 5, shadowOffset: { width: 0, height: 0 } },
  mkDotNext: { backgroundColor: C.amber, shadowColor: C.amber, shadowOpacity: 1, shadowRadius: 5, shadowOffset: { width: 0, height: 0 } },
  mkText: { color: C.mute, fontSize: 12 },
  score: { paddingVertical: 8, paddingHorizontal: 18, flexDirection: "row", alignItems: "center", gap: 14 },
  scoreLabel: { color: C.mute, fontSize: 11, letterSpacing: 1.1 },
  scoreNum: { color: C.ink, fontSize: 22, marginLeft: 6, fontVariant: ["tabular-nums"] },
  hearts: { flexDirection: "row", gap: 5 },
  heartGlow: { shadowColor: C.coral, shadowOpacity: 0.7, shadowRadius: 7, shadowOffset: { width: 0, height: 0 } },
  sonarBox: { position: "absolute", alignItems: "center", gap: 6 },
  best: { paddingVertical: 6, paddingHorizontal: 14, flexDirection: "row", gap: 8, alignItems: "baseline" },
  bestLabel: { color: C.amber, fontSize: 10, letterSpacing: 1.2 },
  bestNum: { color: C.ink, fontSize: 12, fontVariant: ["tabular-nums"] },
  sonarWrap: { overflow: "hidden", borderWidth: 1, borderColor: C.edge, shadowColor: "#000", shadowOpacity: 0.35, shadowRadius: 14, shadowOffset: { width: 0, height: 8 } },
  statsWrap: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  stats: { paddingVertical: 10, paddingHorizontal: 8, flexDirection: "row", alignItems: "center" },
  stat: { paddingHorizontal: 20, alignItems: "center", gap: 1 },
  statLabel: { color: C.mute, fontSize: 10.5, letterSpacing: 1.05 },
  statVal: { color: C.ink, fontSize: 17, fontVariant: ["tabular-nums"] },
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
  lightsWrap: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  lights: { paddingVertical: 16, paddingHorizontal: 26, alignItems: "center", gap: 10 },
  ls: { flexDirection: "row", gap: 14 },
  light: { width: 30, height: 30, borderRadius: 15, backgroundColor: "rgba(255,255,255,0.14)" },
  lightR: { backgroundColor: "#ff3b3b", shadowColor: "#ff3b3b", shadowOpacity: 1, shadowRadius: 11, shadowOffset: { width: 0, height: 0 } },
  lightG: { backgroundColor: "#35f08a", shadowColor: "#35f08a", shadowOpacity: 1, shadowRadius: 11, shadowOffset: { width: 0, height: 0 } },
  lightsText: { color: C.ink, fontSize: 18, letterSpacing: 2.5 },
  toastWrap: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  toast: { paddingVertical: 8, paddingHorizontal: 18, maxWidth: 520 },
  toastText: { color: C.ink, fontSize: 13, textAlign: "center" },
  rot: { backgroundColor: C.navy, alignItems: "center", justifyContent: "center", gap: 16, padding: 30, zIndex: 9 },
  rotText: { color: C.ink, fontSize: 17, textAlign: "center" },
  rotSub: { color: C.mute, fontSize: 14, textAlign: "center" },
  calRing: { width: 74, height: 74, borderRadius: 37, borderWidth: 3, borderColor: C.teal, alignItems: "center", justifyContent: "center" },
  calNum: { color: C.ink, fontSize: 28 },
  ovl: { alignItems: "center", justifyContent: "center", paddingHorizontal: 20, paddingBottom: 10 },
  card: {
    width: "100%",
    maxWidth: 620,
    maxHeight: "100%",
    paddingVertical: 22,
    paddingHorizontal: 26,
    borderRadius: 28,
    backgroundColor: "rgba(10,36,48,0.72)",
    borderWidth: 1,
    borderColor: C.edge,
    shadowColor: "#000",
    shadowOpacity: 0.5,
    shadowRadius: 30,
    shadowOffset: { width: 0, height: 20 },
  },
  cardEyebrow: { color: C.aqua, fontSize: 11, letterSpacing: 1.54 },
  cardTitle: { color: C.ink, fontSize: 21, lineHeight: 26, marginTop: 6, marginBottom: 6 },
  sec: { color: C.mute, fontSize: 11, letterSpacing: 1.54, marginTop: 14, marginBottom: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 14, marginVertical: 7 },
  tag: { minWidth: 58, paddingVertical: 5, paddingHorizontal: 10, borderRadius: 999, alignItems: "center", backgroundColor: "rgba(30,201,180,0.16)", borderWidth: 1, borderColor: "rgba(30,201,180,0.5)" },
  tagA: { backgroundColor: "rgba(255,194,71,0.14)", borderColor: "rgba(255,194,71,0.5)" },
  tagText: { color: C.aqua, fontSize: 13 },
  rowText: { color: C.ink, fontSize: 14.5, flex: 1 },
  cta: { marginTop: 18, height: 50, borderRadius: 999, alignItems: "center", justifyContent: "center", overflow: "hidden", shadowColor: C.teal, shadowOpacity: 0.35, shadowRadius: 12, shadowOffset: { width: 0, height: 8 } },
  ctaText: { color: "#02262a", fontSize: 15, letterSpacing: 0.6 },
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
});
