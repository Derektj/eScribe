// INNARDS — the landscape console for the pill-cam tunnel.
// -----------------------------------------------------------------
// Takes the place of the shared MGC console for Innards, the way
// SpaceConsole, LandConsole and AirConsole do, and keeps the same
// ref (setHud / setLevel), the same mission flow (three levels per
// passage, result card from the play screen), Touch or Tilt steering,
// pause with sound and haptics settings, and a rotate prompt.
//
// The world itself (hospital intro, WebGL tissue tunnel, cells,
// pathogens, the capsule) runs in ./scene.html through ./scene-view.
//
// Layout (glass pills, inside safe areas):
//   top     pause · PASSAGE 01 · LEVEL 1 OF 3 + bar · objective ·
//           score + hearts (Skip in its place during the intro)
//   left    Steer joystick (or the tilt ball)
//   right   Throttle capsule with value bubble, REV pill beside it
//   bottom  narration caption over DEPTH · PULSE · pH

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
import Svg, { Path } from "react-native-svg";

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
import { paintRoot, setEntering } from "@/src/games/salihub/transition/entrance";
import { haptic, hapticSelection, setHapticsEnabled } from "@/src/games/space/haptics";

import {
  innardsEvent,
  publishInnards,
  readInnardsInput,
  resetInnards,
  resetInnardsInput,
  useInnardsTelemetry,
  writeInnardsInput,
} from "./bus";
import {
  holdInnardsSound,
  setInnardsSound,
  startInnardsSound,
  stopInnardsSound,
  useInnardsSoundPrefs,
  warmInnardsSound,
} from "./innards-sound";
import { CHAMBER_CM, sceneLevel, tunnelLevel } from "./levels";
import { SceneView, type SceneHandle, type SceneMsg } from "./scene-view";

// ---------------------------------------------------------------- tokens
const C = {
  coral: "#ff6b7a",
  flesh: "#ff9a6c",
  teal: "#3df2c0",
  acid: "#c8f25a",
  ink: "#fff4f0",
  mute: "rgba(255,226,220,0.6)",
  bg: "#0a0206",
  glass: "rgba(255,255,255,0.075)",
  glassLine: "rgba(255,255,255,0.16)",
  glassHi: "rgba(255,255,255,0.22)",
  heartOff: "rgba(255,226,220,0.22)",
};
const F = { med: "Inter-Medium", semi: "Inter-SemiBold", bold: "Inter-Bold" };
const FONT_FILES = {
  [F.med]: require("@/assets/fonts/salihub/Inter_500Medium.ttf"),
  [F.semi]: require("@/assets/fonts/salihub/Inter_600SemiBold.ttf"),
  [F.bold]: require("@/assets/fonts/salihub/Inter_700Bold.ttf"),
};
const SYS = Platform.select({ ios: "System", android: "sans-serif", default: "Inter, system-ui, -apple-system, sans-serif" });

// ---------------------------------------------------------------- prefs
type Mode = "touch" | "tilt";
type Prefs = { mode: Mode; sens: number; haptics: boolean };
const PREFS_KEY = "mee.innards.controls.v1";
const SEEN_KEY = "mee.innards.intro.seen.v1";
const DEFAULT_PREFS: Prefs = { mode: "touch", sens: 0.5, haptics: true };

// The hospital intro plays when Innards opens. A restart or the next
// passage in the same visit goes straight into the tunnel.
let introPlayedThisVisit = false;
/** Call when leaving Innards for its start page. */
export function resetInnardsVisit() {
  introPlayedThisVisit = false;
}

// ---------------------------------------------------------------- props
export type InnardsConsoleProps = {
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

export const InnardsConsole = forwardRef<MGCGameRef, InnardsConsoleProps>(function InnardsConsole(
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
    (f: string) => (fontsOk && !fontErr ? { fontFamily: f } : { fontFamily: SYS, fontWeight: f === F.med ? ("500" as const) : f === F.semi ? ("600" as const) : ("700" as const) }),
    [fontsOk, fontErr],
  );
  const { width: W, height: H } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const portrait = H > W;
  const tele = useInnardsTelemetry();
  const scene = useRef<SceneHandle>(null);

  // ---- game state
  const [level, setLevelState] = useState(initialLevel);
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [userPaused, setUserPaused] = useState(false);
  const [ended, setEnded] = useState(false);
  const [rev, setRev] = useState(false);
  const levelRef = useRef(level);
  const scoreRef = useRef(0);
  const livesRef = useRef(3);
  const endedRef = useRef(false);
  useEffect(() => {
    levelRef.current = level;
  }, [level]);

  const clampLevel = useCallback(
    (n: number) => Math.max(minLevel, Math.min(maxLevel, Math.floor(n))),
    [minLevel, maxLevel],
  );

  // ---- prefs + "intro seen"
  const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS);
  const [seen, setSeen] = useState(false);
  const [reduce, setReduce] = useState(false);
  const [skipIntro] = useState(() => introPlayedThisVisit);
  useEffect(() => {
    Promise.all([
      AsyncStorage.getItem(PREFS_KEY).catch(() => null),
      AsyncStorage.getItem(SEEN_KEY).catch(() => null),
    ])
      .then(([v, s]) => {
        if (v) {
          const p = { ...DEFAULT_PREFS, ...(JSON.parse(v) as Partial<Prefs>) };
          setPrefs(p);
          setHapticsEnabled(p.haptics);
        }
        if (s === "1") setSeen(true);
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
  const playing = tele.phase === "play";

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
    ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE).catch(() => {});
    paintRoot(C.bg);
    resetInnards();
    resetInnardsInput();
    publishInnards({ phase: skipIntro ? "play" : "intro" });
    if (!skipIntro) setEntering(true);
    startInnardsSound();
    return () => {
      stopInnardsSound();
      ScreenOrientation.unlockAsync().catch(() => {});
      resetInnardsInput();
      resetInnards();
      setEntering(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Web: no scroll, zoom or text selection while playing.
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
      const i = readInnardsInput();
      scene.current?.send({ t: "input", x: i.x, y: i.y, thr: i.thr, rev: i.rev });
    });
  }, []);
  const setSteer = useCallback(
    (x: number, y: number) => {
      writeInnardsInput({ x: Math.max(-1, Math.min(1, x)), y: Math.max(-1, Math.min(1, y)) });
      pushInput();
    },
    [pushInput],
  );
  const [thr] = useState(() => new Animated.Value(0.3));
  const [thrPct, setThrPct] = useState(30);
  const setThrottle = useCallback(
    (v: number) => {
      const c = Math.max(0, Math.min(1, v));
      writeInnardsInput({ thr: c });
      thr.setValue(c);
      setThrPct(Math.round(c * 100));
      pushInput();
    },
    [pushInput, thr],
  );
  const toggleRev = useCallback(() => {
    const next = !readInnardsInput().rev;
    writeInnardsInput({ rev: next });
    setRev(next);
    innardsEvent("rev");
    hapticSelection();
    pushInput();
  }, [pushInput]);

  // ---- pause -> scene + sound
  useEffect(() => {
    scene.current?.send({ t: "pause", v: paused });
    holdInnardsSound(paused);
    if (paused) {
      writeInnardsInput({ x: 0, y: 0 });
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

  // ---- caption cycling while flying
  const holdCaptionUntil = useRef(0);
  const say = useCallback((text: string, speaker = "", hold = 2600) => {
    publishInnards({ caption: text, speaker });
    holdCaptionUntil.current = Date.now() + hold;
  }, []);
  useEffect(() => {
    if (!playing || paused) return;
    const lines = tunnelLevel(level).lines;
    let i = 0;
    if (Date.now() > holdCaptionUntil.current) publishInnards({ caption: lines[0], speaker: "" });
    const id = setInterval(() => {
      if (Date.now() < holdCaptionUntil.current) return;
      i = (i + 1) % lines.length;
      publishInnards({ caption: lines[i], speaker: "" });
    }, 6500);
    return () => clearInterval(id);
  }, [playing, paused, level]);

  // ---- hit flash on the HUD edge
  const [hitFlash] = useState(() => new Animated.Value(0));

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
        case "ready": {
          const i = readInnardsInput();
          scene.current?.send({
            t: "init",
            level: sceneLevel(levelRef.current),
            reduce,
            skipIntro: skipIntro || tele.phase === "play",
            paused,
          });
          scene.current?.send({ t: "input", x: i.x, y: i.y, thr: i.thr, rev: i.rev });
          break;
        }
        case "caption":
          if (typeof m.text === "string") say(m.text, typeof m.speaker === "string" ? m.speaker : "", 3200);
          break;
        case "intro":
          switch (m.step) {
            case "beep":
              innardsEvent("beep");
              break;
            case "open":
              haptic("light");
              break;
            case "place":
              haptic("light");
              break;
            case "gulp":
              innardsEvent("gulp");
              haptic("medium");
              break;
            case "done":
              introPlayedThisVisit = true;
              AsyncStorage.setItem(SEEN_KEY, "1").catch(() => {});
              setSeen(true);
              setEntering(false);
              publishInnards({ phase: "play" });
              say(tunnelLevel(levelRef.current).lines[0], "", 0);
              break;
          }
          break;
        case "tele":
          publishInnards({
            dist: Number(m.dist) || 0,
            progress: Number(m.prog) || 0,
            travel: Number(m.travel) || 0,
            speed: Number(m.speed) || 0,
            near: Number(m.near) || 0,
          });
          break;
        case "collect":
          if (endedRef.current) break;
          scoreRef.current += 1;
          setScore(scoreRef.current);
          innardsEvent("collect");
          haptic("light");
          break;
        case "hit": {
          if (endedRef.current) break;
          livesRef.current = Math.max(0, livesRef.current - 1);
          setLives(livesRef.current);
          innardsEvent("hit");
          haptic("error");
          hitFlash.setValue(1);
          Animated.timing(hitFlash, {
            toValue: 0,
            duration: 900,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }).start();
          if (livesRef.current <= 0) endRun(false, "The pathogens got the pill-cam.");
          else say("Pathogen contact. Hull holding.", "", 2400);
          break;
        }
        case "chamber": {
          if (endedRef.current) break;
          innardsEvent("chamber");
          haptic("success");
          const cur = levelRef.current;
          if (mission ? cur >= mission.last : cur >= maxLevel) {
            say("Chamber reached. Passage complete.", "", 4000);
            setTimeout(() => endRun(true, MISSION_CLEARED), 1400);
            break;
          }
          say("Chamber reached.", "", 2200);
          setTimeout(() => {
            if (endedRef.current) return;
            const next = clampLevel(levelRef.current + 1);
            levelRef.current = next;
            setLevelState(next);
            scene.current?.send({ t: "level", level: sceneLevel(next), fresh: false });
          }, 1200);
          break;
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [reduce, skipIntro, paused, say, endRun, hitFlash, clampLevel, mission, maxLevel],
  );

  // Level picked from Pause: start that level's run fresh.
  const pickLevel = (n: number) => {
    const next = clampLevel(n);
    if (next === levelRef.current) return;
    hapticSelection();
    levelRef.current = next;
    setLevelState(next);
    scene.current?.send({ t: "restart", level: sceneLevel(next) });
    say(tunnelLevel(next).lines[0], "", 0);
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
    setNote(null);
    setNeutral(null);
    warmInnardsSound();
    if (m === "touch") {
      setSteer(0, 0);
      savePrefs({ ...prefs, mode: "touch" });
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
    savePrefs({ ...prefs, mode: "tilt" });
  };

  // ---- keyboard: arrows steer left/right, up/down throttle,
  //      W A S D steer all ways, R reverse, Esc pause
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
      if (k.tu || k.td) setThrottle(readInnardsInput().thr + (k.tu ? 0.012 : -0.012));
      const idle = !tx && !ty && !k.tu && !k.td && Math.abs(x) < 0.01 && Math.abs(y) < 0.01;
      if (idle) {
        x = 0;
        y = 0;
        if (prefs.mode !== "tilt") {
          setSteer(0, 0);
          knob.setValue({ x: 0, y: 0 });
        }
        raf = 0;
        return;
      }
      if (prefs.mode !== "tilt") {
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
        setUserPaused((v) => !v);
        return;
      } else return;
      e.preventDefault();
      warmInnardsSound();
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
  }, [knob, prefs.mode, setSteer, setThrottle, toggleRev]);

  // ---- layout
  const padL = Math.max(16, insets.left + 10);
  const padR = Math.max(16, insets.right + 10);
  const padT = Math.max(10, insets.top + 8);
  const padB = Math.max(10, insets.bottom + 8);
  const TB = 44;
  const stickD = Math.round(Math.max(118, Math.min(148, H * 0.38)));
  const thrH = Math.round(Math.max(130, Math.min(200, H - padT - TB - padB - 56)));
  const compact = W < 740;

  const label = levelLabel ? levelLabel(level) : `PASSAGE · LEVEL ${level}`;
  const lv = tunnelLevel(level);
  const depth = Math.max(0, (level - 1) * CHAMBER_CM + tele.travel);
  const pulse = Math.round(72 + thrPct * 0.42 + tele.near * 14 + (lives < 3 ? (3 - lives) * 3 : 0));
  const ph = (lv.ph + Math.sin(tele.travel / 37) * 0.06).toFixed(1);
  const showHud = !portrait;

  return (
    <View style={styles.root}>
      <SceneView ref={scene} onMessage={onScene} />

      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.hitEdge, { opacity: hitFlash }]} />

      {/* ---- top bar */}
      {showHud ? (
        <View style={[styles.top, { left: padL, right: padR, top: padT, height: TB }]} pointerEvents="box-none">
          <View style={styles.topLeft} pointerEvents="box-none">
            <GlassButton
              size={TB}
              onPress={() => {
                hapticSelection();
                warmInnardsSound();
                setUserPaused(true);
              }}
              label="Pause"
              testID="innards-pause"
            >
              <View style={styles.pauseIcon} pointerEvents="none">
                <View style={styles.pauseBar} />
                <View style={styles.pauseBar} />
              </View>
            </GlassButton>
            {playing ? (
              <Glass style={[styles.pillPad, styles.lvlPill]}>
                <Text allowFontScaling={false} numberOfLines={1} style={[styles.micro, ff(F.semi)]}>
                  {label}
                </Text>
                <View style={styles.bar}>
                  <LinearGradient
                    colors={[C.coral, C.flesh]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={[styles.barFill, { width: `${Math.round(Math.max(0.02, tele.progress) * 100)}%` }]}
                  />
                </View>
              </Glass>
            ) : null}
          </View>

          {playing && !compact ? (
            <View style={styles.topMid} pointerEvents="none">
              <Glass style={[styles.pillPad, styles.objPill]}>
                <Text allowFontScaling={false} numberOfLines={1} style={[styles.obj, ff(F.semi)]}>
                  Reach the next chamber
                </Text>
                <Text allowFontScaling={false} style={[styles.objNum, ff(F.bold)]}>
                  {tele.dist} cm
                </Text>
              </Glass>
            </View>
          ) : null}

          {playing ? (
            <Glass style={[styles.pillPad, styles.scorePill]} pointerEvents="none">
              <Text allowFontScaling={false} style={[styles.micro, ff(F.semi)]}>
                SCORE
              </Text>
              <Text allowFontScaling={false} style={[styles.scoreNum, ff(F.bold)]}>
                {score}
              </Text>
              {compact ? (
                <Text allowFontScaling={false} style={[styles.objNumSmall, ff(F.bold)]}>
                  {tele.dist} cm
                </Text>
              ) : null}
              <Hearts lives={lives} reduce={reduce} paused={paused} />
            </Glass>
          ) : seen ? (
            <GlassPill
              onPress={() => {
                hapticSelection();
                warmInnardsSound();
                scene.current?.send({ t: "skip" });
              }}
              label="Skip the intro"
              testID="innards-skip"
            >
              <Text allowFontScaling={false} style={[styles.skip, ff(F.bold)]}>
                Skip
              </Text>
            </GlassPill>
          ) : null}
        </View>
      ) : null}

      {/* ---- bottom: caption over stats */}
      {showHud ? (
        <View style={[styles.bottom, { bottom: padB }]} pointerEvents="none">
          {tele.caption ? <Caption text={tele.caption} speaker={tele.speaker} ff={ff} reduce={reduce} /> : null}
          {playing ? (
            <Glass style={styles.stats}>
              <Stat label="DEPTH" value={`${depth}`} unit="cm" ff={ff} />
              <View style={styles.statDiv} />
              <Stat label="PULSE" value={`${pulse}`} unit="bpm" ff={ff} />
              <View style={styles.statDiv} />
              <Stat label="pH" value={ph} unit="" ff={ff} />
            </Glass>
          ) : null}
        </View>
      ) : null}

      {/* ---- left: steer */}
      {showHud && playing ? (
        tiltMode ? (
          <View style={{ position: "absolute", left: padL, bottom: padB }} pointerEvents="none">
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

      {/* ---- right: REV + throttle */}
      {showHud && playing ? (
        <View style={[styles.right, { right: padR, bottom: padB }]} pointerEvents="box-none">
          <GlassPill
            onPress={toggleRev}
            label={rev ? "Reverse on" : "Reverse off"}
            testID="innards-rev"
            active={rev}
            style={styles.rev}
          >
            <Text allowFontScaling={false} style={[styles.revText, ff(F.bold), rev && { color: "#1d2406" }]}>
              REV
            </Text>
          </GlassPill>
          <View style={{ alignItems: "center" }}>
            <Text allowFontScaling={false} style={[styles.ctlLabelTop, ff(F.semi)]}>
              Throttle
            </Text>
            <Throttle
              value={thr}
              pct={thrPct}
              height={thrH}
              disabled={paused}
              onChange={setThrottle}
              ff={ff}
            />
          </View>
        </View>
      ) : null}

      {/* ---- overlays */}
      {portrait ? (
        <View style={[StyleSheet.absoluteFill, styles.cover]}>
          <RotateIcon reduce={reduce} />
          <Text allowFontScaling={false} style={[styles.coverTitle, ff(F.bold)]}>
            Rotate your phone to play Innards
          </Text>
          <Text allowFontScaling={false} style={[styles.coverSub, ff(F.med)]}>
            Your expedition is paused.
          </Text>
        </View>
      ) : calibrating ? (
        <View style={[StyleSheet.absoluteFill, styles.cover]}>
          <Text allowFontScaling={false} style={[styles.coverTitle, ff(F.bold)]}>
            Hold your phone comfortably
          </Text>
          <Text allowFontScaling={false} style={[styles.coverSub, ff(F.med)]}>
            This position becomes straight ahead.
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
          label={playing ? label : "Hospital intro"}
          level={level}
          minLevel={minLevel}
          maxLevel={maxLevel}
          prefs={prefs}
          onResume={() => {
            hapticSelection();
            warmInnardsSound();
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
                  scene.current?.send({ t: "restart", level: sceneLevel(levelRef.current) });
                  setUserPaused(false);
                }
          }
          onMissions={onMissions}
          onExit={() => {
            hapticSelection();
            resetInnardsVisit();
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
        <Pressable onPress={() => setNote(null)} style={[styles.note, { top: padT + TB + 12 }]}>
          <Text allowFontScaling={false} style={[styles.noteText, ff(F.med)]}>
            {note}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
});

// ---------------------------------------------------------------- pieces
type FF = (f: string) => object;

/** Web keyboard focus ring (react-native-web passes `focused`).
 *  Shown only after a key press, like :focus-visible. */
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
      <View style={[StyleSheet.absoluteFill, styles.glassClip]} pointerEvents="none">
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
      style={(s) => [{ width: size, height: size, borderRadius: size / 2 }, focusRing(s), s.pressed && { transform: [{ scale: 0.94 }] }]}
    >
      <Glass style={[StyleSheet.absoluteFill, { borderRadius: size / 2, alignItems: "center", justifyContent: "center" }]}>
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
      {active ? (
        <View style={[StyleSheet.absoluteFill, styles.acidFill]} />
      ) : (
        <Glass style={[StyleSheet.absoluteFill, styles.pillRadius]} />
      )}
      {children}
    </Pressable>
  );
}

function Hearts({ lives, reduce, paused }: { lives: number; reduce: boolean; paused: boolean }) {
  const [beat] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduce || paused) {
      beat.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(beat, { toValue: 1, duration: 120, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(beat, { toValue: 0.3, duration: 120, easing: Easing.in(Easing.quad), useNativeDriver: true }),
        Animated.timing(beat, { toValue: 0.7, duration: 110, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(beat, { toValue: 0, duration: 200, easing: Easing.in(Easing.quad), useNativeDriver: true }),
        Animated.delay(280),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [beat, reduce, paused]);
  const scale = beat.interpolate({ inputRange: [0, 1], outputRange: [1, 1.14] });
  return (
    <View style={styles.hearts} accessible accessibilityLabel={`${lives} of 3 hearts`}>
      {[0, 1, 2].map((i) => {
        const on = i < lives;
        return (
          <Animated.View key={i} style={[on && Platform.OS !== "web" && styles.heartGlow, on && { transform: [{ scale }] }]}>
            <Svg width={17} height={16} viewBox="0 0 24 22">
              <Path
                d="M12 21 C5 15 1 11 1 6.5 1 3.4 3.5 1 6.6 1 8.8 1 10.8 2.2 12 4 13.2 2.2 15.2 1 17.4 1 20.5 1 23 3.4 23 6.5 23 11 19 15 12 21Z"
                fill={on ? C.coral : C.heartOff}
              />
              {on ? <Path d="M6 5.2 C7.2 4 8.6 4.1 9.4 4.9" stroke="rgba(255,255,255,0.55)" strokeWidth={1.6} strokeLinecap="round" fill="none" /> : null}
            </Svg>
          </Animated.View>
        );
      })}
    </View>
  );
}

function Stat({ label, value, unit, ff }: { label: string; value: string; unit: string; ff: FF }) {
  return (
    <View style={styles.stat}>
      <Text allowFontScaling={false} style={[styles.micro, ff(F.semi)]}>
        {label}
      </Text>
      <Text allowFontScaling={false} style={[styles.statVal, ff(F.bold)]}>
        {value}
        {unit ? <Text style={[styles.statUnit, ff(F.med)]}> {unit}</Text> : null}
      </Text>
    </View>
  );
}

function Caption({ text, speaker, ff, reduce }: { text: string; speaker: string; ff: FF; reduce: boolean }) {
  const [shown, setShown] = useState({ text, speaker });
  const [o] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (reduce || (text === shown.text && speaker === shown.speaker)) return;
    Animated.timing(o, { toValue: 0, duration: 180, useNativeDriver: true }).start(() => {
      setShown({ text, speaker });
      Animated.timing(o, { toValue: 1, duration: 260, useNativeDriver: true }).start();
    });
  }, [text, speaker, shown, o, reduce]);
  const view = reduce ? { text, speaker } : shown;
  return (
    <Animated.View style={{ opacity: o, marginBottom: 8, maxWidth: "62%" }} accessibilityLiveRegion="polite">
      <Glass style={[styles.pillPad, styles.caption]}>
        <Text allowFontScaling={false} numberOfLines={2} style={[styles.captionText, ff(F.med)]}>
          {view.speaker ? <Text style={[{ color: C.flesh }, ff(F.semi)]}>{view.speaker}: </Text> : null}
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
    // stretch the round pad onto a square so diagonals reach the corners too
    const mm = Math.min(1, Math.hypot(dx, dy));
    const big = Math.max(Math.abs(dx), Math.abs(dy));
    const sq = big > 1e-4 ? mm / big : 0;
    this.onMove(shape(Math.max(-1, Math.min(1, dx * sq))), shape(Math.max(-1, Math.min(1, dy * sq))));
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
          warmInnardsSound();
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
          testID="innards-stick"
          accessible
          accessibilityLabel="Steer. Drag to steer the pill-cam."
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
              borderColor: "rgba(255,226,220,0.28)",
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
                colors={["#ffffff", "#ffc9bd", C.coral]}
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
        Steer
      </Text>
    </View>
  );
}

/** Throttle drag maths, outside render (gestures are built once). */
class LeverCtl {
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
    const notch = Math.round(v * 4);
    if (notch !== this.last) {
      if (this.last >= 0) hapticSelection();
      this.last = notch;
    }
  }
}

/** Slim glass throttle: drag or tap anywhere; it stays where set. */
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
  const W = 54;
  const bubble = 40;
  const pad = 7;
  const track = height - pad * 2 - bubble;
  const [ctl] = useState(() => new LeverCtl(onChange));
  useEffect(() => ctl.sync(track, pad + bubble / 2, onChange), [ctl, track, onChange]);
  const gesture = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .minDistance(0)
        .shouldCancelWhenOutside(false)
        .enabled(!disabled)
        .onBegin((e) => {
          warmInnardsSound();
          ctl.set(e.y);
        })
        .onUpdate((e) => ctl.set(e.y)),
    [disabled, ctl],
  );
  const bubbleY = value.interpolate({ inputRange: [0, 1], outputRange: [pad + track, pad] });
  const fillH = value.interpolate({ inputRange: [0, 1], outputRange: [bubble / 2 + pad, height] });
  return (
    <GestureDetector gesture={gesture}>
      <View
        style={{ width: W, height }}
        testID="innards-throttle"
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Throttle"
        accessibilityValue={{ min: 0, max: 100, now: pct }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(e) => onChange((pct + (e.nativeEvent.actionName === "increment" ? 10 : -10)) / 100)}
      >
        <Glass style={[StyleSheet.absoluteFill, { borderRadius: W / 2 }]} pointerEvents="none" />
        <Animated.View
          pointerEvents="none"
          style={[styles.thrFillWrap, { height: fillH, borderRadius: W / 2 }]}
        >
          <LinearGradient
            colors={[C.flesh, C.coral]}
            start={{ x: 0, y: 0 }}
            end={{ x: 0, y: 1 }}
            style={[StyleSheet.absoluteFill, { borderRadius: W / 2, opacity: 0.92 }]}
          />
        </Animated.View>
        <Animated.View
          pointerEvents="none"
          style={[
            styles.bubble,
            { width: bubble, height: bubble, borderRadius: bubble / 2, left: (W - bubble) / 2, transform: [{ translateY: bubbleY }] },
          ]}
        >
          <Text allowFontScaling={false} style={[styles.bubbleText, ff(F.bold)]}>
            {pct}
          </Text>
        </Animated.View>
      </View>
    </GestureDetector>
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
            backgroundColor: C.coral,
            transform: [
              { translateX: dial.x.interpolate({ inputRange: [-1, 1], outputRange: [-d * 0.3, d * 0.3] }) },
              { translateY: dial.y.interpolate({ inputRange: [-1, 1], outputRange: [-d * 0.3, d * 0.3] }) },
            ],
          }}
        />
      </Glass>
      <Text allowFontScaling={false} style={[styles.ctlLabel, ff(F.semi)]}>
        Tilt to steer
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
        Animated.timing(a, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
        Animated.delay(700),
        Animated.timing(a, { toValue: 0, duration: 0, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [a, reduce]);
  return (
    <Animated.View
      style={[styles.phoneIcon, { transform: [{ rotate: a.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "-90deg"] }) }] }]}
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
  const sound = useInnardsSoundPrefs();
  const span = maxLevel - minLevel + 1;
  const rel = level - minLevel + 1;
  const big = (text: string, onPress: () => void, testID: string) => (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      testID={testID}
      style={(s) => [styles.menuBtn, focusRing(s), s.pressed && { transform: [{ scale: 0.97 }] }]}
    >
      <Glass style={[StyleSheet.absoluteFill, styles.pillRadius]} pointerEvents="none" />
      <Text allowFontScaling={false} style={[styles.menuText, ff(F.semi)]}>
        {text}
      </Text>
    </Pressable>
  );
  const chip = (on: boolean, text: string, onPress: () => void, testID: string, a11y: string) => (
    <Pressable
      onPress={onPress}
      accessibilityRole="switch"
      accessibilityState={{ checked: on }}
      accessibilityLabel={a11y}
      testID={testID}
      hitSlop={4}
      style={(s) => [styles.chip, on && styles.chipOn, focusRing(s)]}
    >
      <Text allowFontScaling={false} style={[styles.chipText, ff(F.semi), on && { color: C.bg }]}>
        {text}
      </Text>
    </Pressable>
  );
  return (
    <View style={[StyleSheet.absoluteFill, styles.dimWrap]}>
      <BlurView intensity={40} tint="dark" style={StyleSheet.absoluteFill} />
      <View style={[StyleSheet.absoluteFill, styles.dim]} />
      <Pressable style={StyleSheet.absoluteFill} onPress={onResume} accessibilityLabel="Close pause menu" />
      <View style={styles.menu}>
        <Text allowFontScaling={false} numberOfLines={1} style={[styles.menuEyebrow, ff(F.semi)]}>
          PAUSED · {label}
        </Text>
        <Pressable
          onPress={onResume}
          accessibilityRole="button"
          testID="innards-resume"
          style={(s) => [styles.menuBtn, styles.resume, focusRing(s), s.pressed && { transform: [{ scale: 0.97 }] }]}
        >
          <LinearGradient colors={[C.coral, C.flesh]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[StyleSheet.absoluteFill, styles.pillRadius]} />
          <Text allowFontScaling={false} style={[styles.menuText, ff(F.bold), { color: "#2a0710" }]}>
            Resume
          </Text>
        </Pressable>
        <View style={styles.menuBtn}>
          <Glass style={[StyleSheet.absoluteFill, styles.pillRadius]} pointerEvents="none" />
          <Pressable
            onPress={() => onLevel(level - 1)}
            disabled={level <= minLevel}
            accessibilityRole="button"
            accessibilityLabel="Previous level"
            testID="innards-level-down"
            hitSlop={8}
            style={(s) => [styles.stepBtn, level <= minLevel && { opacity: 0.3 }, focusRing(s)]}
          >
            <Feather name="minus" size={18} color={C.ink} />
          </Pressable>
          <Text allowFontScaling={false} style={[styles.menuText, ff(F.semi), { flex: 1, textAlign: "center" }]}>
            Level {rel} of {span}
          </Text>
          <Pressable
            onPress={() => onLevel(level + 1)}
            disabled={level >= maxLevel}
            accessibilityRole="button"
            accessibilityLabel="Next level"
            testID="innards-level-up"
            hitSlop={8}
            style={(s) => [styles.stepBtn, level >= maxLevel && { opacity: 0.3 }, focusRing(s)]}
          >
            <Feather name="plus" size={18} color={C.ink} />
          </Pressable>
        </View>
        {big("Restart passage", onRestart, "innards-restart")}
        {onMissions ? big("Passage select", onMissions, "innards-missions") : null}
        {big("Exit to Salihub", onExit, "innards-exit")}
        <View style={styles.chips}>
          <Pressable
            onPress={() => {
              hapticSelection();
              warmInnardsSound();
              setInnardsSound({ ...sound, muted: !sound.muted });
            }}
            accessibilityRole="switch"
            accessibilityState={{ checked: !sound.muted }}
            accessibilityLabel={sound.muted ? "Sound off. Tap to turn on" : "Sound on. Tap to mute"}
            testID="innards-mute"
            hitSlop={6}
            style={(s) => [styles.chip, !sound.muted && styles.chipOn, focusRing(s)]}
          >
            <Feather name={sound.muted ? "volume-x" : "volume-2"} size={15} color={sound.muted ? C.ink : C.bg} />
          </Pressable>
          <View style={styles.vol}>
            {[0.2, 0.4, 0.6, 0.8, 1].map((v) => (
              <Pressable
                key={v}
                onPress={() => {
                  hapticSelection();
                  warmInnardsSound();
                  setInnardsSound({ muted: false, volume: v });
                }}
                hitSlop={5}
                accessibilityRole="button"
                accessibilityLabel={`Volume ${Math.round(v * 5)} of 5`}
                testID={`innards-vol-${Math.round(v * 5)}`}
                style={styles.volHit}
              >
                <View
                  style={[
                    styles.volPip,
                    { height: 6 + v * 14 },
                    !sound.muted && sound.volume >= v - 0.01 && { backgroundColor: C.flesh },
                  ]}
                />
              </Pressable>
            ))}
          </View>
          {chip(prefs.haptics, "Haptics", () => {
            hapticSelection();
            onHaptics(!prefs.haptics);
          }, "innards-haptics", prefs.haptics ? "Haptics on" : "Haptics off")}
          {chip(prefs.mode === "tilt", prefs.mode === "tilt" ? "Tilt" : "Touch", () => onMode(prefs.mode === "tilt" ? "touch" : "tilt"), "innards-mode", prefs.mode === "tilt" ? "Steering with tilt. Tap for touch" : "Steering with touch. Tap for tilt")}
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
  hitEdge: { borderWidth: 12, borderColor: "rgba(200,20,40,0.5)" },
  glassShadow: {
    borderRadius: 999,
    shadowColor: "#000",
    shadowOpacity: 0.35,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
  },
  glassClip: { borderRadius: 999, overflow: "hidden", borderWidth: 1, borderColor: C.glassLine },
  glassFill: { backgroundColor: C.glass },
  glassHi: { position: "absolute", top: 0, left: "12%", right: "12%", height: 1, backgroundColor: C.glassHi },
  pillRadius: { borderRadius: 999 },
  pillPad: { paddingHorizontal: 16, justifyContent: "center" },
  focus: {
    ...(Platform.OS === "web" ? ({ outlineStyle: "solid", outlineWidth: 2, outlineColor: C.teal, outlineOffset: 2 } as object) : null),
  },
  top: { position: "absolute", flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  topLeft: { flexDirection: "row", alignItems: "center", gap: 10 },
  topMid: { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, alignItems: "center", justifyContent: "center" },
  lvlPill: { height: 44, minWidth: 190, paddingVertical: 8 },
  micro: { color: C.mute, fontSize: 10.5, letterSpacing: 1.6 },
  bar: { height: 3, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.12)", marginTop: 6, overflow: "hidden" },
  barFill: { height: 3, borderRadius: 2 },
  objPill: { height: 44, flexDirection: "row", alignItems: "center", gap: 10 },
  obj: { color: C.ink, fontSize: 14.5 },
  objNum: { color: C.flesh, fontSize: 14.5, fontVariant: ["tabular-nums"] },
  objNumSmall: { color: C.flesh, fontSize: 12.5, fontVariant: ["tabular-nums"], marginLeft: 2 },
  scorePill: { height: 44, flexDirection: "row", alignItems: "center", gap: 8 },
  scoreNum: { color: C.ink, fontSize: 18, fontVariant: ["tabular-nums"], minWidth: 18 },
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
  pillBtn: { height: 44, minWidth: 74, paddingHorizontal: 18, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  acidFill: { backgroundColor: C.acid, borderRadius: 999 },
  bottom: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  caption: { minHeight: 36, paddingVertical: 8 },
  captionText: { color: C.ink, fontSize: 13.5, textAlign: "center" },
  stats: { flexDirection: "row", alignItems: "center", paddingHorizontal: 8, height: 50 },
  stat: { paddingHorizontal: 16, alignItems: "center" },
  statVal: { color: C.ink, fontSize: 16.5, fontVariant: ["tabular-nums"], marginTop: 1 },
  statUnit: { color: C.mute, fontSize: 11.5 },
  statDiv: { width: 1, height: 26, backgroundColor: "rgba(255,255,255,0.14)" },
  ctlLabel: { color: C.mute, fontSize: 12, marginTop: 6, letterSpacing: 0.6 },
  ctlLabelTop: { color: C.mute, fontSize: 12, marginBottom: 8, letterSpacing: 0.6 },
  right: { position: "absolute", flexDirection: "row", alignItems: "flex-end", gap: 12 },
  rev: { marginBottom: 30, minWidth: 64, height: 42, paddingHorizontal: 16 },
  revText: { color: C.ink, fontSize: 12.5, letterSpacing: 1.4 },
  knobShadow: {
    shadowColor: C.coral,
    shadowOpacity: 0.6,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 2 },
  },
  thrFillWrap: { position: "absolute", left: 0, right: 0, bottom: 0, overflow: "hidden" },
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
  bubbleText: { color: "#2a0710", fontSize: 13.5, fontVariant: ["tabular-nums"] },
  cover: { backgroundColor: "rgba(10,2,6,0.94)", alignItems: "center", justifyContent: "center", padding: 28 },
  coverTitle: { color: C.ink, fontSize: 20, textAlign: "center", marginTop: 18 },
  coverSub: { color: C.mute, fontSize: 14, textAlign: "center", marginTop: 6 },
  phoneIcon: { width: 34, height: 58, borderRadius: 8, borderWidth: 3, borderColor: C.coral },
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
  dim: { backgroundColor: "rgba(10,2,6,0.55)" },
  menu: { width: 300, gap: 9, alignItems: "stretch" },
  menuEyebrow: { color: C.mute, fontSize: 10.5, letterSpacing: 1.6, textAlign: "center", marginBottom: 4 },
  menuBtn: { height: 46, borderRadius: 999, alignItems: "center", justifyContent: "center", flexDirection: "row", paddingHorizontal: 10 },
  resume: { overflow: "hidden" },
  menuText: { color: C.ink, fontSize: 15.5 },
  stepBtn: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  chips: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 4 },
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
  volPip: { width: 5, borderRadius: 3, backgroundColor: "rgba(255,226,220,0.25)" },
  note: {
    position: "absolute",
    alignSelf: "center",
    backgroundColor: "rgba(10,2,6,0.85)",
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: C.glassLine,
  },
  noteText: { color: C.ink, fontSize: 13 },
});
