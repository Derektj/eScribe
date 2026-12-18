// AIR — the landscape flight console: takeoff, HUD, stick, throttle.
// -----------------------------------------------------------------
// Takes the place of the shared MGC console for Air only, the way
// SpaceConsole and LandConsole do: it provides the same context and
// ref (setHud / setLevel), so Air's levels, scoring, lives and the
// High/Low forgiveness setting are untouched. Pilot input goes to the
// game through ./bus, outside React, so the jet answers at once.
//
// Layout follows Jovic's control sheet (project files
// salihub/air/jovic-design.png), edge to edge, inside safe areas:
//   top     pause · "Air · Level 1 / 9" · objective · score + hearts
//           (Skip instead of the score during a takeoff already seen)
//   left    flight stick (drag, springs back). Tilt: attitude gauge
//   right   VIEW and LEVEL buttons beside a tall THR lever
//   bottom  airspeed (kt) and altitude (ft)
//
// Flow: "How do you want to fly?" (Touch / Tilt, remembered) ->
// calibrate for Tilt -> the takeoff from runway 27 -> Level 1 in the
// same scene. Portrait pauses and asks to rotate.

import Feather from "@react-native-vector-icons/feather";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFonts } from "expo-font";
import { DeviceMotion } from "expo-sensors";
import * as ScreenOrientation from "expo-screen-orientation";
import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useState,
} from "react";
import {
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Line, Path, Rect } from "react-native-svg";

import {
  MGCContext,
  type MGCContextValue,
  type MGCGameRef,
  type MGCControlState,
} from "@/src/games/mgc/console";
import {
  fullTilt,
  readAngles,
  shapeTilt,
  TILT_SMOOTH,
  type TiltReading,
  wrapAngle,
} from "@/src/games/salihub/controls/tilt";
import { paintRoot, setEntering } from "@/src/games/salihub/transition/entrance";
import {
  haptic,
  hapticSelection,
  setHapticsEnabled,
} from "@/src/games/space/haptics";
import JovicJet from "../art/jovic-jet";
import { AirTakeoff } from "../launch/takeoff";
import {
  holdAirSound,
  setAirSound,
  startAirSound,
  stopAirSound,
  useAirSoundPrefs,
  warmAirSound,
  type AirSoundPrefs,
} from "./air-sound";
import { SKY } from "../scenery";
import {
  airPhase,
  onAirEvent,
  onThrottleSet,
  readAirInput,
  resetAir,
  resetAirInput,
  sendAirAction,
  setAirPhase,
  setStick,
  setThrottle,
  useAirPhase,
  useAirTelemetry,
} from "./bus";

type HudState = { score: number; lives: number; maxLives: number };
function mergeHud(prev: HudState, p: Partial<{ score: number; lives: number }>): HudState {
  const next = { ...prev, ...p };
  next.maxLives = Math.max(prev.maxLives, next.lives);
  return next.score === prev.score && next.lives === prev.lives ? prev : next;
}

// ---------------------------------------------------------------- tokens
export const C = {
  sky: "#C9E2F6",
  pill: "rgba(246,248,247,0.94)",
  ink: "#1E293B",
  inkSoft: "#475569",
  mute: "#64748B",
  line: "rgba(30,41,59,0.12)",
  navy: "#3D669A",
  navyDeep: "#2B4F7C",
  navyTint: "rgba(61,102,154,0.12)",
  amber: "#F7CB62",
  amberDeep: "#E3A92B",
  red: "#D9483B",
};
const F = {
  med: "SpaceGrotesk-Medium",
  semi: "SpaceGrotesk-SemiBold",
  bold: "SpaceGrotesk-Bold",
};
const FONT_FILES = {
  [F.med]: require("@/assets/fonts/salihub/SpaceGrotesk_500Medium.ttf"),
  [F.semi]: require("@/assets/fonts/salihub/SpaceGrotesk_600SemiBold.ttf"),
  [F.bold]: require("@/assets/fonts/salihub/SpaceGrotesk_700Bold.ttf"),
};

// ---------------------------------------------------------------- prefs
type Mode = "touch" | "tilt";
type Prefs = { mode: Mode | null; sens: number; haptics: boolean };
const PREFS_KEY = "mee.air.controls.v1";
const SEEN_KEY = "mee.air.takeoff.seen.v1";
const DEFAULT_PREFS: Prefs = { mode: null, sens: 0.5, haptics: true };

// ---------------------------------------------------------------- props
export type AirConsoleProps = {
  maxLevel: number;
  initialLevel?: number;
  minLevel?: number;
  levelLabel?: (level: number) => string;
  onControlChange?: (state: MGCControlState) => void;
  onBack?: () => void;
  onRestart?: () => void;
  onMissions?: () => void;
  children: React.ReactNode;
};

export const AirConsole = forwardRef<MGCGameRef, AirConsoleProps>(
  function AirConsole(
    {
      maxLevel,
      initialLevel = 1,
      minLevel = 1,
      levelLabel,
      onControlChange,
      onBack,
      onRestart,
      onMissions,
      children,
    },
    ref,
  ) {
    const [fontsLoaded, fontErr] = useFonts(FONT_FILES);
    const fontsOk = fontsLoaded || fontErr != null;
    const { width: W, height: H } = useWindowDimensions();
    const insets = useSafeAreaInsets();
    const portrait = H > W;
    const tele = useAirTelemetry();
    const phase = useAirPhase();

    const [level, setLevelState] = useState(initialLevel);
    const [userPaused, setUserPaused] = useState(false);
    const [hud, setHud] = useState<HudState>({ score: 0, lives: 3, maxLives: 3 });

    // ---- prefs + "takeoff seen"
    const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS);
    const [prefsLoaded, setPrefsLoaded] = useState(false);
    const [seen, setSeen] = useState(false);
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
        .catch(() => {})
        .finally(() => setPrefsLoaded(true));
    }, []);
    const savePrefs = (next: Prefs) => {
      setPrefs(next);
      setHapticsEnabled(next.haptics);
      AsyncStorage.setItem(PREFS_KEY, JSON.stringify(next)).catch(() => {});
    };

    // ---- tilt state
    const [calibrating, setCalibrating] = useState(false);
    const [calibCount, setCalibCount] = useState(3);
    const [note, setNote] = useState<string | null>(null);
    const [neutral, setNeutral] = useState<TiltReading | null>(null);
    const tiltMode = prefs.mode === "tilt";

    useImperativeHandle(
      ref,
      () => ({
        setHud: (p) => setHud((prev) => mergeHud(prev, p)),
        setLevel: (n) =>
          setLevelState(Math.max(minLevel, Math.min(maxLevel, Math.floor(n)))),
      }),
      [maxLevel, minLevel],
    );

    // Landscape only while flying. The game holds still until the
    // takeoff hands over (the shared entrance flag).
    useEffect(() => {
      ScreenOrientation.lockAsync(
        ScreenOrientation.OrientationLock.LANDSCAPE,
      ).catch(() => {});
      paintRoot(SKY.mid);
      setEntering(true);
      setAirPhase("brief");
      resetAirInput();
      startAirSound();
      return () => {
        stopAirSound();
        ScreenOrientation.unlockAsync().catch(() => {});
        resetAirInput();
        resetAir();
        setAirPhase("brief");
        setEntering(false);
      };
    }, []);

    // Web (Windows, Linux, browsers): no scroll, zoom or selection.
    useEffect(() => {
      if (Platform.OS !== "web" || typeof document === "undefined") return;
      const b = document.body.style as unknown as Record<string, string>;
      const h = document.documentElement.style as unknown as Record<string, string>;
      const keep = {
        bTouch: b.touchAction,
        bSel: b.userSelect,
        bWSel: b.webkitUserSelect,
        bOver: b.overscrollBehavior,
        bFlow: b.overflow,
        hTouch: h.touchAction,
        hOver: h.overscrollBehavior,
      };
      b.touchAction = "none";
      b.userSelect = "none";
      b.webkitUserSelect = "none";
      b.overscrollBehavior = "none";
      b.overflow = "hidden";
      h.touchAction = "none";
      h.overscrollBehavior = "none";
      const stop = (e: Event) => e.preventDefault();
      document.addEventListener("gesturestart", stop);
      document.addEventListener("selectstart", stop);
      document.addEventListener("contextmenu", stop);
      return () => {
        b.touchAction = keep.bTouch;
        b.userSelect = keep.bSel;
        b.webkitUserSelect = keep.bWSel;
        b.overscrollBehavior = keep.bOver;
        b.overflow = keep.bFlow;
        h.touchAction = keep.hTouch;
        h.overscrollBehavior = keep.hOver;
        document.removeEventListener("gesturestart", stop);
        document.removeEventListener("selectstart", stop);
        document.removeEventListener("contextmenu", stop);
      };
    }, []);

    const choiceOpen = prefsLoaded && prefs.mode == null;
    const briefing = !prefsLoaded || choiceOpen || calibrating || (tiltMode && neutral == null);
    const paused = userPaused || choiceOpen || calibrating || portrait;

    // Once the pilot has chosen (and calibrated), roll onto the runway.
    useEffect(() => {
      if (phase === "brief" && !briefing && !portrait) setAirPhase("takeoff");
    }, [phase, briefing, portrait]);

    const [skipN, setSkipN] = useState(0);
    const takeoffDone = () => {
      AsyncStorage.setItem(SEEN_KEY, "1").catch(() => {});
      setSeen(true);
      setAirPhase("flight");
      setEntering(false);
    };

    // Stick lets go whenever the flight holds; the sound glides down.
    useEffect(() => {
      if (paused) setStick(0, 0);
      holdAirSound(paused);
    }, [paused]);
    const sound = useAirSoundPrefs();

    // ---- moments -> haptics (never continuous)
    const [hit] = useState(() => new Animated.Value(0));
    useEffect(
      () =>
        onAirEvent((e) => {
          switch (e) {
            case "clearance":
              haptic("light");
              break;
            case "brakes":
              haptic("medium");
              break;
            case "rotate":
              haptic("medium");
              setTimeout(() => haptic("light"), 120);
              break;
            case "liftoff":
              haptic("heavy");
              break;
            case "gear":
              haptic("light");
              setTimeout(() => haptic("medium"), 900);
              break;
            case "clouds":
              haptic("light");
              break;
            case "handoff":
            case "level":
              haptic("success");
              break;
            case "warn":
              haptic("warn");
              break;
            case "hit":
              haptic("error");
              hit.setValue(1);
              Animated.timing(hit, {
                toValue: 0,
                duration: 900,
                easing: Easing.out(Easing.quad),
                useNativeDriver: true,
              }).start();
              break;
          }
        }),
      [hit],
    );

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

    const ctx = useMemo<MGCContextValue>(
      () => ({
        pitch: 0,
        bank: 0,
        throttle: 0,
        direction: "forward",
        level,
        handedness: "right",
        paused,
        setHud: (p) => setHud((prev) => mergeHud(prev, p)),
        setLevel: (n) =>
          setLevelState(Math.max(minLevel, Math.min(maxLevel, Math.floor(n)))),
      }),
      [level, paused, maxLevel, minLevel],
    );

    // ---- stick (Touch) and throttle lever
    const [knob] = useState(() => new Animated.ValueXY({ x: 0, y: 0 }));
    const [thr] = useState(() => new Animated.Value(0));
    useEffect(() => onThrottleSet((v) => thr.setValue(v)), [thr]);

    // ---- tilt: calibrate, then stream
    const [tiltDial] = useState(() => new Animated.ValueXY({ x: 0, y: 0 }));
    const startCalibration = () => {
      setCalibCount(3);
      setCalibrating(true);
    };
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
        () => fail("No motion sensor answered, so you're flying with Touch."),
        1600,
      );
      DeviceMotion.isAvailableAsync()
        .then((ok) => {
          if (!ok) {
            clearTimeout(timer);
            fail("This device has no motion sensor, so you're flying with Touch.");
            return;
          }
          DeviceMotion.setUpdateInterval(33);
          sub = DeviceMotion.addListener((m) => {
            const g = m.accelerationIncludingGravity;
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
          fail("Motion access was refused, so you're flying with Touch.");
        });
      return () => {
        clearTimeout(timer);
        sub?.remove();
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [calibrating, calibCount]);

    useEffect(() => {
      if (!(tiltMode && neutral == null && !calibrating && prefsLoaded)) return;
      const t = setTimeout(startCalibration, 0);
      return () => clearTimeout(t);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [tiltMode, neutral, prefsLoaded]);

    useEffect(() => {
      if (!tiltMode || neutral == null || paused) return;
      let r = 0;
      let p = 0;
      const full = fullTilt(prefs.sens);
      DeviceMotion.setUpdateInterval(33);
      const sub = DeviceMotion.addListener((m) => {
        const g = m.accelerationIncludingGravity;
        if (!g) return;
        const a = readAngles(g);
        // Turn the phone clockwise = roll right. Tip the top edge
        // toward you = pull back (nose up).
        // The roll angle grows clockwise (see readAngles), no minus.
        const tr = shapeTilt(wrapAngle(a.roll - neutral.roll) / full);
        const tp = shapeTilt(-wrapAngle(a.pitch - neutral.pitch) / (full * 0.9));
        r += (tr - r) * TILT_SMOOTH;
        p += (tp - p) * TILT_SMOOTH;
        setStick(p, r);
        tiltDial.setValue({ x: r, y: p });
      });
      return () => {
        sub.remove();
        setStick(0, 0);
        tiltDial.setValue({ x: 0, y: 0 });
      };
    }, [tiltMode, neutral, paused, prefs.sens, tiltDial]);

    // Asking for motion access must happen inside the tap (iOS).
    const chooseMode = async (m: Mode) => {
      setNote(null);
      setNeutral(null);
      warmAirSound(); // inside the tap: unlocks audio on browsers
      if (m === "touch") {
        setStick(0, 0);
        savePrefs({ ...prefs, mode: "touch" });
        return;
      }
      try {
        const res = await DeviceMotion.requestPermissionsAsync();
        if (!res.granted) {
          fallBack("Motion access wasn't allowed, so you're flying with Touch.");
          return;
        }
      } catch {
        // No permission prompt on this platform: calibration checks.
      }
      savePrefs({ ...prefs, mode: "tilt" });
    };

    // ---- keyboard (Windows, Linux, any browser with keys)
    const [kbd] = useState(() => ({ up: false, down: false, left: false, right: false, tUp: false, tDown: false }));
    useEffect(() => {
      if (Platform.OS !== "web" || typeof window === "undefined") return;
      let raf = 0;
      let p = 0;
      let r = 0;
      const step = () => {
        const k = kbd;
        const tp = k.down && !k.up ? 1 : k.up && !k.down ? -1 : 0;
        const tr = k.right && !k.left ? 1 : k.left && !k.right ? -1 : 0;
        p += (tp - p) * 0.14;
        r += (tr - r) * 0.14;
        if (k.tUp || k.tDown) {
          const v = Math.max(0, Math.min(1, readAirInput().throttle + (k.tUp ? 0.012 : -0.012)));
          setThrottle(v, "game");
        }
        const idle = tp === 0 && tr === 0 && !k.tUp && !k.tDown && Math.abs(p) < 0.01 && Math.abs(r) < 0.01;
        if (idle) {
          p = 0;
          r = 0;
          if (!tiltMode) {
            setStick(0, 0);
            knob.setValue({ x: 0, y: 0 });
          }
          raf = 0;
          return;
        }
        if (!tiltMode) {
          setStick(p, r);
          knob.setValue({ x: r, y: p });
        }
        raf = requestAnimationFrame(step);
      };
      const kick = () => {
        if (!raf) raf = requestAnimationFrame(step);
      };
      const set = (e: KeyboardEvent, down: boolean) => {
        const key = e.key.toLowerCase();
        // Flight-sim keys: up pushes the nose down, down pulls back.
        if (key === "arrowup" || key === "w") kbd.up = down;
        else if (key === "arrowdown" || key === "s") kbd.down = down;
        else if (key === "arrowleft" || key === "a") kbd.left = down;
        else if (key === "arrowright" || key === "d") kbd.right = down;
        else if (key === "shift" || key === "pageup" || key === "r") kbd.tUp = down;
        else if (key === "control" || key === "pagedown" || key === "f") kbd.tDown = down;
        else if (key === "escape" && down) {
          setUserPaused((v) => !v);
          return;
        } else if (key === "v" && down && !e.repeat) {
          sendAirAction("camera");
          return;
        } else if (key === "l" && down && !e.repeat) {
          sendAirAction("level");
          return;
        } else return;
        e.preventDefault();
        kick();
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
    }, [kbd, knob, tiltMode]);

    // ---- layout
    const padL = Math.max(14, insets.left + 8);
    const padR = Math.max(14, insets.right + 8);
    const padT = Math.max(10, insets.top + 6);
    const padB = Math.max(10, insets.bottom + 6);
    const TB = 46;
    const stickD = Math.round(Math.max(118, Math.min(170, H * 0.4)));
    const thrH = Math.round(Math.max(130, Math.min(250, H * 0.56)));
    const thrW = Math.round(Math.max(46, Math.min(58, W * 0.06)));
    const btnD = Math.round(Math.max(48, Math.min(62, H * 0.15)));

    const label = levelLabel ? levelLabel(level) : `Air · Level ${level} / 9`;
    const ff = (f: string) => (fontsOk ? { fontFamily: f } : { fontWeight: "700" as const });
    const flying = phase === "flight";
    const showHud = !portrait && phase !== "brief";
    const small = W < 720;

    return (
      <MGCContext.Provider value={ctx}>
        <View style={styles.root}>
          {/* ---- the flight, edge to edge */}
          <View style={StyleSheet.absoluteFill}>{children}</View>

          {/* ---- the takeoff, on top of the held flight until hand-off */}
          {phase !== "flight" ? (
            <View style={StyleSheet.absoluteFill} pointerEvents="none">
              {phase === "brief" ? (
                <View style={[StyleSheet.absoluteFill, { backgroundColor: SKY.mid }]} />
              ) : (
                <AirTakeoff paused={paused} skipRequested={skipN} onDone={takeoffDone} />
              )}
            </View>
          ) : null}

          <Animated.View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, styles.hitEdge, { opacity: hit }]}
          />

          {/* ---- top bar */}
          {showHud ? (
            <View style={[styles.top, { left: padL, right: padR, top: padT, height: TB }]}>
              <Pressable
                onPress={() => {
                  hapticSelection();
                  setUserPaused(true);
                }}
                style={styles.round44}
                accessibilityRole="button"
                accessibilityLabel="Pause"
                testID="air-pause"
                hitSlop={6}
              >
                <Svg width={14} height={14}>
                  <Rect x={2} y={1} width={3.6} height={12} rx={1.4} fill={C.ink} />
                  <Rect x={8.4} y={1} width={3.6} height={12} rx={1.4} fill={C.ink} />
                </Svg>
              </Pressable>
              {flying ? (
                <View style={[styles.pill, styles.lvlCard]}>
                  <Text allowFontScaling={false} numberOfLines={1} style={[styles.lvl, ff(F.semi)]}>
                    {label}
                  </Text>
                  <View style={styles.bar}>
                    <View style={[styles.barFill, { width: `${Math.round(tele.progress * 100)}%` }]} />
                  </View>
                </View>
              ) : null}
              <View style={styles.objWrap} pointerEvents="none">
                {tele.line ? (
                  <View style={[styles.pill, styles.obj, !flying && styles.objTall]}>
                    <Text allowFontScaling={false} numberOfLines={1} style={[styles.objText, ff(F.semi)]}>
                      {tele.speaker ? `${tele.speaker}: ` : ""}
                      {tele.line}
                    </Text>
                    {tele.hint ? (
                      <Text allowFontScaling={false} numberOfLines={1} style={[styles.objHint, ff(F.semi)]}>
                        {tele.hint}
                      </Text>
                    ) : null}
                  </View>
                ) : null}
              </View>
              {!flying ? (
                seen ? (
                  <Pressable
                    onPress={() => {
                      hapticSelection();
                      warmAirSound();
                      setSkipN((n) => n + 1);
                    }}
                    style={[styles.pill, styles.skip]}
                    accessibilityRole="button"
                    accessibilityLabel="Skip the takeoff"
                    testID="air-skip"
                    hitSlop={6}
                  >
                    <Text allowFontScaling={false} style={[styles.skipText, ff(F.bold)]}>
                      SKIP
                    </Text>
                  </Pressable>
                ) : (
                  <View style={styles.skipSpace} />
                )
              ) : (
                <View style={[styles.pill, styles.scoreCard]} pointerEvents="none">
                  <Text allowFontScaling={false} style={[styles.scoreLabel, ff(F.semi)]}>
                    SCORE <Text style={ff(F.bold)}>{hud.score.toLocaleString()}</Text>
                  </Text>
                  <View style={styles.hearts}>
                    {Array.from({ length: hud.maxLives }).map((_, i) => (
                      <Svg key={i} width={15} height={14} viewBox="0 0 24 22">
                        <Path
                          d="M12 21 C5 15 1 11 1 6.5 1 3.4 3.5 1 6.6 1 8.8 1 10.8 2.2 12 4 13.2 2.2 15.2 1 17.4 1 20.5 1 23 3.4 23 6.5 23 11 19 15 12 21Z"
                          fill={i < hud.lives ? C.red : "rgba(30,41,59,0.16)"}
                        />
                      </Svg>
                    ))}
                  </View>
                </View>
              )}
            </View>
          ) : null}

          {/* ---- left: stick or tilt gauge */}
          {showHud ? (
            <View
              style={[
                styles.leftZone,
                { left: 0, bottom: 0, width: Math.min(W * 0.36, stickD * 2.2 + padL), top: padT + TB + 10 },
              ]}
            >
              {tiltMode ? (
                <View style={{ position: "absolute", left: padL, bottom: padB + 4 }}>
                  <TiltBall dial={tiltDial} size={stickD} ff={ff} />
                </View>
              ) : (
                <FlightStick
                  knob={knob}
                  size={stickD}
                  left={padL}
                  bottom={padB + 4}
                  disabled={paused}
                  cue={tele.cue === "rotate"}
                />
              )}
            </View>
          ) : null}

          {/* ---- bottom readouts */}
          {showHud ? (
            <View pointerEvents="none" style={[styles.readRow, { bottom: padB + 6 }]}>
              <View style={[styles.pill, styles.read]}>
                <Text allowFontScaling={false} style={[styles.readText, ff(F.semi)]}>
                  {tele.kt} kt
                </Text>
              </View>
              <View style={{ width: small ? W * 0.16 : W * 0.2 }} />
              <View style={[styles.pill, styles.read, styles.readRowIn]}>
                {tele.vs !== 0 ? (
                  <Svg width={10} height={10} viewBox="0 0 10 10">
                    <Path
                      d={tele.vs > 0 ? "M5 1 L9 8 H1 Z" : "M5 9 L9 2 H1 Z"}
                      fill={tele.vs > 0 ? C.navy : C.amberDeep}
                    />
                  </Svg>
                ) : null}
                <Text allowFontScaling={false} style={[styles.readText, ff(F.semi)]}>
                  {tele.ft.toLocaleString()} ft
                </Text>
              </View>
            </View>
          ) : null}

          {/* ---- right: VIEW + LEVEL beside the THR lever */}
          {showHud ? (
            <View style={[styles.rightZone, { right: padR, bottom: padB + 4 }]}>
              {flying ? (
                <View style={styles.btnCol}>
                  <RoundButton
                    ff={ff}
                    size={btnD}
                    label="VIEW"
                    testID="air-view"
                    onPress={() => {
                      hapticSelection();
                      sendAirAction("camera");
                    }}
                  />
                  <RoundButton
                    ff={ff}
                    size={btnD}
                    label="LEVEL"
                    testID="air-level"
                    onPress={() => {
                      haptic("light");
                      sendAirAction("level");
                    }}
                  />
                </View>
              ) : null}
              <ThrottleLever
                ff={ff}
                value={thr}
                width={thrW}
                height={thrH}
                disabled={paused}
                cue={tele.cue === "throttle"}
              />
            </View>
          ) : null}

          {/* ---- overlays */}
          {portrait ? (
            <View style={[StyleSheet.absoluteFill, styles.cover]}>
              <RotateIcon />
              <Text allowFontScaling={false} style={[styles.coverTitle, ff(F.bold)]}>
                Rotate your phone
              </Text>
              <Text allowFontScaling={false} style={[styles.coverSub, ff(F.med)]}>
                Air flies in landscape. Your flight is paused.
              </Text>
            </View>
          ) : choiceOpen ? (
            <ChoiceSheet
              ff={ff}
              onPick={(m) => {
                haptic("medium");
                void chooseMode(m);
              }}
            />
          ) : calibrating ? (
            <View style={[StyleSheet.absoluteFill, styles.cover]}>
              <Text allowFontScaling={false} style={[styles.coverTitle, ff(F.bold)]}>
                Hold it like a yoke
              </Text>
              <Text allowFontScaling={false} style={[styles.coverSub, ff(F.med)]}>
                Find a comfy grip. This position becomes level flight.
              </Text>
              <View style={styles.calRing}>
                <Text allowFontScaling={false} style={[styles.calNum, ff(F.bold)]}>
                  {calibCount > 0 ? calibCount : "✓"}
                </Text>
              </View>
              <Text allowFontScaling={false} style={[styles.coverSub, ff(F.med)]}>
                Hold still…
              </Text>
            </View>
          ) : userPaused ? (
            <PausePanel
              ff={ff}
              label={flying ? label : "Takeoff"}
              prefs={prefs}
              sound={sound}
              onSound={(s) => {
                hapticSelection();
                warmAirSound();
                setAirSound(s);
              }}
              cockpit={tele.cockpit}
              flying={flying}
              onResume={() => {
                hapticSelection();
                warmAirSound();
                setUserPaused(false);
              }}
              onRestart={onRestart}
              onMissions={onMissions}
              onExit={onBack}
              onMode={(m) => {
                if (m === prefs.mode) return;
                hapticSelection();
                void chooseMode(m);
                if (m === "tilt") setUserPaused(false);
              }}
              onSens={(v) => savePrefs({ ...prefs, sens: v })}
              onRecal={() => {
                hapticSelection();
                setUserPaused(false);
                setNeutral(null);
                startCalibration();
              }}
              onCamera={() => {
                hapticSelection();
                sendAirAction("camera");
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
      </MGCContext.Provider>
    );
  },
);

/** True once the takeoff has handed over to the levels. */
export function airFlying() {
  return airPhase() === "flight";
}

// ---------------------------------------------------------------- pieces
type FF = (f: string) => object;

/** Stick drag maths, outside render (gesture handlers are built once). */
class StickCtl {
  private x0 = 0;
  private y0 = 0;
  private r = 60;
  private edge = false;
  constructor(private knob: Animated.ValueXY) {}
  sync(r: number) {
    this.r = r;
  }
  begin(x: number, y: number) {
    this.knob.stopAnimation();
    this.x0 = x;
    this.y0 = y;
  }
  move(x: number, y: number) {
    let dx = (x - this.x0) / this.r;
    let dy = (y - this.y0) / this.r;
    const m = Math.hypot(dx, dy);
    if (m > 1) {
      dx /= m;
      dy /= m;
    }
    // Softer near the centre so small corrections are easy.
    const shape = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), 1.35);
    setStick(shape(dy), shape(dx));
    this.knob.setValue({ x: dx, y: dy });
    const edge = m >= 0.98;
    if (edge && !this.edge) hapticSelection();
    this.edge = edge;
  }
  release() {
    setStick(0, 0);
    this.edge = false;
    Animated.spring(this.knob, {
      toValue: { x: 0, y: 0 },
      useNativeDriver: false,
      friction: 6,
      tension: 80,
    }).start();
  }
}

/** Floating flight stick: put a thumb anywhere on the left side, the
 *  stick follows it, and springs back to centre on release.
 *  Drag down = pull back (nose up), like a real stick. */
function FlightStick({
  knob,
  size,
  left,
  bottom,
  disabled,
  cue,
}: {
  knob: Animated.ValueXY;
  size: number;
  left: number;
  bottom: number;
  disabled: boolean;
  cue: boolean;
}) {
  const travel = size * 0.32;
  const [ctl] = useState(() => new StickCtl(knob));
  useEffect(() => ctl.sync(travel), [ctl, travel]);
  const gesture = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .minDistance(0)
        .shouldCancelWhenOutside(false)
        .enabled(!disabled)
        .onBegin((e) => ctl.begin(e.absoluteX, e.absoluteY))
        .onUpdate((e) => ctl.move(e.absoluteX, e.absoluteY))
        .onFinalize(() => ctl.release()),
    [ctl, disabled],
  );
  const kD = size * 0.42;
  const [pulse] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!cue) {
      pulse.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 650, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 650, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [cue, pulse]);
  return (
    <GestureDetector gesture={gesture}>
      <View
        style={StyleSheet.absoluteFill}
        testID="air-stick"
        accessibilityLabel="Flight stick. Drag down to climb, up to dive, sideways to bank."
      >
        <View
          pointerEvents="none"
          style={[styles.stickRing, { left, bottom, width: size, height: size, borderRadius: size / 2 }]}
        >
          {cue ? (
            <>
              <Animated.View
                style={{
                  position: "absolute",
                  left: -6,
                  top: -6,
                  width: size + 12,
                  height: size + 12,
                  borderRadius: (size + 12) / 2,
                  borderWidth: 4,
                  borderColor: C.amber,
                  opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }),
                }}
              />
              <Animated.View
                style={{
                  position: "absolute",
                  top: size / 2 + kD / 2 - 2,
                  alignItems: "center",
                  opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }),
                  transform: [{ translateY: pulse.interpolate({ inputRange: [0, 1], outputRange: [0, size * 0.08] }) }],
                }}
              >
                <Svg width={26} height={26} viewBox="0 0 24 24">
                  <Path d="M4 4 L12 11 L20 4 M4 12 L12 19 L20 12" stroke={C.amber} strokeWidth={3.2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
                </Svg>
              </Animated.View>
            </>
          ) : null}
          <Animated.View
            style={[
              styles.knob,
              {
                width: kD,
                height: kD,
                borderRadius: kD / 2,
                transform: [
                  { translateX: knob.x.interpolate({ inputRange: [-1, 1], outputRange: [-travel, travel] }) },
                  { translateY: knob.y.interpolate({ inputRange: [-1, 1], outputRange: [-travel, travel] }) },
                ],
              },
            ]}
          >
            <View style={[styles.knobCore, { width: kD * 0.78, height: kD * 0.78, borderRadius: kD * 0.39 }]}>
              <Svg width={kD * 0.36} height={kD * 0.36} viewBox="0 0 24 24">
                <Path
                  d="M12 2 L15 6 H13 V11 H18 V9 L22 12 L18 15 V13 H13 V18 H15 L12 22 L9 18 H11 V13 H6 V15 L2 12 L6 9 V11 H11 V6 H9 Z"
                  fill="#FFFFFF"
                />
              </Svg>
            </View>
          </Animated.View>
        </View>
      </View>
    </GestureDetector>
  );
}

/** Tall THR lever: drag (or tap) anywhere on it; it stays where set. */
class LeverCtl {
  private h = 200;
  private top = 0;
  private last = -1;
  constructor(private value: Animated.Value) {}
  sync(h: number) {
    this.h = h;
  }
  set(y: number) {
    const v = Math.max(0, Math.min(1, 1 - (y - this.top) / this.h));
    setThrottle(v);
    this.value.setValue(v);
    const notch = Math.round(v * 4);
    if (notch !== this.last) {
      if (this.last >= 0) hapticSelection();
      this.last = notch;
    }
  }
}
function ThrottleLever({
  ff,
  value,
  width,
  height,
  disabled,
  cue,
}: {
  ff: FF;
  value: Animated.Value;
  width: number;
  height: number;
  disabled: boolean;
  cue: boolean;
}) {
  const [ctl] = useState(() => new LeverCtl(value));
  const handle = width + 8;
  const track = height - handle;
  useEffect(() => ctl.sync(track), [ctl, track]);
  const gesture = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .minDistance(0)
        .shouldCancelWhenOutside(false)
        .enabled(!disabled)
        .onBegin((e) => ctl.set(e.y - handle / 2))
        .onUpdate((e) => ctl.set(e.y - handle / 2)),
    [ctl, disabled, handle],
  );
  const [pulse] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!cue) {
      pulse.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: false }),
        Animated.timing(pulse, { toValue: 0, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: false }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [cue, pulse]);
  const fillH = value.interpolate({ inputRange: [0, 1], outputRange: [handle / 2, track + handle / 2] });
  const handleY = value.interpolate({ inputRange: [0, 1], outputRange: [track, 0] });
  return (
    <GestureDetector gesture={gesture}>
      <View
        style={{ width: handle + 6, height }}
        testID="air-throttle"
        accessibilityRole="adjustable"
        accessibilityLabel="Throttle. Slide up for more power."
      >
        <Animated.View
          style={[
            styles.thrTrack,
            {
              left: (handle + 6 - width) / 2,
              width,
              height,
              borderRadius: width / 2,
              borderColor: pulse.interpolate({ inputRange: [0, 1], outputRange: ["rgba(255,255,255,0.55)", C.amber] }),
            },
          ]}
        >
          <Animated.View style={[styles.thrFill, { height: fillH, borderRadius: width / 2 }]} />
        </Animated.View>
        <Animated.View
          style={[
            styles.thrHandle,
            { width: handle, height: handle, borderRadius: handle / 2, left: 3, transform: [{ translateY: handleY }] },
          ]}
        >
          <Text allowFontScaling={false} style={[styles.thrText, ff(F.bold)]}>
            THR
          </Text>
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

function RoundButton({
  ff,
  size,
  label,
  onPress,
  testID,
}: {
  ff: FF;
  size: number;
  label: string;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
      style={({ pressed }) => [
        styles.roundBtn,
        { width: size, height: size, borderRadius: size / 2, transform: [{ scale: pressed ? 0.94 : 1 }] },
      ]}
    >
      <Text allowFontScaling={false} style={[styles.roundText, ff(F.bold)]}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Tilt mode: an attitude ball that shows how the phone is held. */
function TiltBall({ dial, size, ff }: { dial: Animated.ValueXY; size: number; ff: FF }) {
  const d = size * 0.86;
  return (
    <View pointerEvents="none" style={{ width: size, alignItems: "center" }}>
      <View style={[styles.ball, { width: d, height: d, borderRadius: d / 2 }]}>
        <Animated.View
          style={{
            position: "absolute",
            width: d * 2,
            height: d * 2,
            left: -d / 2,
            top: -d / 2,
            transform: [
              { translateY: dial.y.interpolate({ inputRange: [-1, 1], outputRange: [-d * 0.25, d * 0.25] }) },
              { rotate: dial.x.interpolate({ inputRange: [-1, 1], outputRange: ["30deg", "-30deg"] }) },
            ],
          }}
        >
          <View style={{ flex: 1, backgroundColor: "#7DB3E3" }} />
          <View style={{ flex: 1, backgroundColor: "#6B8F5E" }} />
        </Animated.View>
        <Svg width={d} height={d} style={StyleSheet.absoluteFill}>
          <Line x1={d * 0.22} y1={d / 2} x2={d * 0.42} y2={d / 2} stroke={C.amber} strokeWidth={3} strokeLinecap="round" />
          <Line x1={d * 0.58} y1={d / 2} x2={d * 0.78} y2={d / 2} stroke={C.amber} strokeWidth={3} strokeLinecap="round" />
          <Circle cx={d / 2} cy={d / 2} r={3} fill={C.amber} />
        </Svg>
      </View>
      <Text allowFontScaling={false} style={[styles.tiltTitle, ff(F.bold)]}>
        TILT
      </Text>
    </View>
  );
}

function RotateIcon() {
  const [a] = useState(() => new Animated.Value(0));
  useEffect(() => {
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
  }, [a]);
  return (
    <Animated.View
      style={[
        styles.phoneIcon,
        { transform: [{ rotate: a.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "-90deg"] }) }] },
      ]}
    />
  );
}

function ChoiceSheet({ ff, onPick }: { ff: FF; onPick: (m: Mode) => void }) {
  const [pick, setPick] = useState<Mode>("touch");
  const { width: W } = useWindowDimensions();
  const card = (m: Mode, title: string, body: string) => {
    const on = pick === m;
    return (
      <Pressable
        onPress={() => {
          hapticSelection();
          setPick(m);
        }}
        style={[styles.card, on && styles.cardOn]}
        accessibilityRole="radio"
        accessibilityState={{ selected: on }}
        testID={`air-choose-${m}`}
      >
        <Text allowFontScaling={false} style={[styles.cardTitle, ff(F.bold)]}>
          {title}
        </Text>
        <Text allowFontScaling={false} style={[styles.cardBody, ff(F.med)]}>
          {body}
        </Text>
      </Pressable>
    );
  };
  return (
    <View style={[StyleSheet.absoluteFill, styles.choice]}>
      <Text allowFontScaling={false} style={[styles.choiceTitle, ff(F.bold)]}>
        How do you want to fly?
      </Text>
      <Text allowFontScaling={false} style={[styles.choiceSub, ff(F.med)]}>
        You can change this from Pause
      </Text>
      <View style={styles.cards}>
        {card("touch", "Touch", "Flight stick and throttle")}
        {card("tilt", "Tilt", "Tip your phone to steer")}
      </View>
      <View style={styles.choiceFoot}>
        <JovicJet width={Math.min(190, W * 0.2)} thrust={0.5} />
        <Pressable
          onPress={() => onPick(pick)}
          style={({ pressed }) => [styles.primary, pressed && { opacity: 0.85 }]}
          accessibilityRole="button"
          testID="air-choose-go"
        >
          <Text allowFontScaling={false} style={[styles.primaryText, ff(F.bold)]}>
            {pick === "tilt" ? "Calibrate & go to runway" : "Go to runway"}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

function PausePanel({
  ff,
  label,
  prefs,
  sound,
  onSound,
  cockpit,
  flying,
  onResume,
  onRestart,
  onMissions,
  onExit,
  onMode,
  onSens,
  onRecal,
  onCamera,
  onHaptics,
}: {
  ff: FF;
  label: string;
  prefs: Prefs;
  sound: AirSoundPrefs;
  onSound: (s: AirSoundPrefs) => void;
  cockpit: boolean;
  flying: boolean;
  onResume: () => void;
  onRestart?: () => void;
  onMissions?: () => void;
  onExit?: () => void;
  onMode: (m: Mode) => void;
  onSens: (v: number) => void;
  onRecal: () => void;
  onCamera: () => void;
  onHaptics: (v: boolean) => void;
}) {
  const tilt = prefs.mode === "tilt";
  const seg = (on: boolean, text: string, press: () => void, id: string) => (
    <Pressable onPress={press} style={[styles.segBtn, on && styles.segOn]} testID={id}>
      <Text allowFontScaling={false} style={[styles.segText, ff(F.semi), on && { color: "#fff" }]}>
        {text}
      </Text>
    </Pressable>
  );
  const sensSteps = [0, 0.25, 0.5, 0.75, 1];
  return (
    <View style={[StyleSheet.absoluteFill, styles.dim]}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onResume} accessibilityLabel="Close pause menu" />
      <View style={styles.panel}>
        <Pressable onPress={onResume} hitSlop={10} style={styles.closeX} accessibilityRole="button" accessibilityLabel="Close">
          <Feather name="x" size={18} color={C.inkSoft} />
        </Pressable>
        <Text allowFontScaling={false} style={[styles.panelEyebrow, ff(F.semi)]}>
          PAUSED · {label}
        </Text>
        <View style={styles.panelCols}>
          <View style={styles.col}>
            <Pressable onPress={onResume} style={[styles.big, styles.bigP]} testID="air-resume">
              <Text allowFontScaling={false} style={[styles.bigText, ff(F.bold), { color: "#fff" }]}>
                Resume
              </Text>
            </Pressable>
            {onRestart ? (
              <Pressable onPress={onRestart} style={styles.big}>
                <Text allowFontScaling={false} style={[styles.bigText, ff(F.semi)]}>
                  Restart sortie
                </Text>
              </Pressable>
            ) : null}
            {onMissions ? (
              <Pressable onPress={onMissions} style={styles.big}>
                <Text allowFontScaling={false} style={[styles.bigText, ff(F.semi)]}>
                  Sortie select
                </Text>
              </Pressable>
            ) : null}
            {onExit ? (
              <Pressable onPress={onExit} style={styles.big} testID="air-exit">
                <Text allowFontScaling={false} style={[styles.bigText, ff(F.semi)]}>
                  Exit to Air
                </Text>
              </Pressable>
            ) : null}
          </View>
          <View style={styles.col}>
            <View style={styles.row}>
              <Text allowFontScaling={false} style={[styles.rowText, ff(F.med)]}>
                Controls
              </Text>
              <View style={styles.seg}>
                {seg(!tilt, "Touch", () => onMode("touch"), "air-mode-touch")}
                {seg(tilt, "Tilt", () => onMode("tilt"), "air-mode-tilt")}
              </View>
            </View>
            {tilt ? (
              <>
                <View style={styles.row}>
                  <Text allowFontScaling={false} style={[styles.rowText, ff(F.med)]}>
                    Sensitivity
                  </Text>
                  <View style={styles.sensRow}>
                    {sensSteps.map((v) => (
                      <Pressable
                        key={v}
                        onPress={() => {
                          hapticSelection();
                          onSens(v);
                        }}
                        hitSlop={6}
                        style={styles.sensHit}
                        accessibilityLabel={`Sensitivity ${v * 4 + 1} of 5`}
                      >
                        <View style={[styles.sensPip, { height: 8 + v * 14 }, prefs.sens >= v && { backgroundColor: C.navy }]} />
                      </Pressable>
                    ))}
                  </View>
                </View>
                <Pressable onPress={onRecal} style={styles.row} testID="air-recal">
                  <Text allowFontScaling={false} style={[styles.rowText, ff(F.med)]}>
                    Recalibrate tilt
                  </Text>
                  <Feather name="rotate-ccw" size={16} color={C.navy} />
                </Pressable>
              </>
            ) : null}
            {flying ? (
              <View style={styles.row}>
                <Text allowFontScaling={false} style={[styles.rowText, ff(F.med)]}>
                  View
                </Text>
                <View style={styles.seg}>
                  {seg(!cockpit, "Chase", () => cockpit && onCamera(), "air-cam-chase")}
                  {seg(cockpit, "Cockpit", () => !cockpit && onCamera(), "air-cam-cockpit")}
                </View>
              </View>
            ) : null}
            <View style={styles.row}>
              <Text allowFontScaling={false} style={[styles.rowText, ff(F.med)]}>
                Sound
              </Text>
              <View style={styles.soundRow}>
                <Pressable
                  onPress={() => onSound({ ...sound, muted: !sound.muted })}
                  hitSlop={8}
                  style={styles.muteBtn}
                  accessibilityRole="switch"
                  accessibilityState={{ checked: !sound.muted }}
                  accessibilityLabel={sound.muted ? "Sound off. Tap to turn on" : "Sound on. Tap to mute"}
                  testID="air-mute"
                >
                  <Feather name={sound.muted ? "volume-x" : "volume-2"} size={17} color={sound.muted ? C.mute : C.navy} />
                </Pressable>
                <View style={styles.sensRow}>
                  {[0.2, 0.4, 0.6, 0.8, 1].map((v) => (
                    <Pressable
                      key={v}
                      onPress={() => onSound({ muted: false, volume: v })}
                      hitSlop={6}
                      style={styles.sensHit}
                      accessibilityLabel={`Volume ${Math.round(v * 5)} of 5`}
                      testID={`air-vol-${Math.round(v * 5)}`}
                    >
                      <View
                        style={[
                          styles.sensPip,
                          { height: 8 + v * 14 },
                          !sound.muted && sound.volume >= v - 0.01 && { backgroundColor: C.navy },
                        ]}
                      />
                    </Pressable>
                  ))}
                </View>
              </View>
            </View>
            <View style={styles.row}>
              <Text allowFontScaling={false} style={[styles.rowText, ff(F.med)]}>
                Haptics
              </Text>
              <View style={styles.seg}>
                {seg(prefs.haptics, "On", () => onHaptics(true), "air-hap-on")}
                {seg(!prefs.haptics, "Off", () => onHaptics(false), "air-hap-off")}
              </View>
            </View>
          </View>
        </View>
      </View>
    </View>
  );
}

// ---------------------------------------------------------------- styles
const shadow = {
  shadowColor: "#0F2A4A",
  shadowOpacity: 0.16,
  shadowRadius: 10,
  shadowOffset: { width: 0, height: 3 },
  elevation: 3,
};
const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: SKY.mid,
    overflow: "hidden",
    ...(Platform.OS === "web" ? ({ userSelect: "none" } as object) : null),
  },
  hitEdge: {
    borderWidth: 10,
    borderColor: "rgba(217,72,59,0.55)",
  },
  top: {
    position: "absolute",
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  round44: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: C.pill,
    alignItems: "center",
    justifyContent: "center",
    ...shadow,
  },
  pill: {
    backgroundColor: C.pill,
    borderRadius: 999,
    ...shadow,
  },
  lvlCard: {
    height: 44,
    paddingHorizontal: 18,
    justifyContent: "center",
    minWidth: 128,
  },
  lvl: { color: C.ink, fontSize: 13, letterSpacing: 0.2 },
  bar: {
    height: 3,
    borderRadius: 2,
    backgroundColor: "rgba(30,41,59,0.12)",
    marginTop: 5,
    overflow: "hidden",
  },
  barFill: { height: 3, backgroundColor: C.navy, borderRadius: 2 },
  objWrap: { flex: 1, alignItems: "center" },
  obj: {
    minHeight: 44,
    paddingHorizontal: 26,
    paddingVertical: 6,
    justifyContent: "center",
    alignItems: "center",
    maxWidth: 520,
  },
  objTall: { borderRadius: 16, minWidth: 300 },
  objText: { color: C.ink, fontSize: 13, textAlign: "center" },
  objHint: { color: C.navy, fontSize: 13, marginTop: 2, textAlign: "center" },
  skip: { height: 44, paddingHorizontal: 22, justifyContent: "center" },
  skipText: { color: C.ink, fontSize: 13, letterSpacing: 1 },
  skipSpace: { width: 80 },
  scoreCard: {
    height: 44,
    paddingHorizontal: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  scoreLabel: { color: C.ink, fontSize: 13, letterSpacing: 0.4 },
  hearts: { flexDirection: "row", gap: 2 },
  leftZone: { position: "absolute" },
  stickRing: {
    position: "absolute",
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.95)",
    backgroundColor: "rgba(30,58,95,0.16)",
    alignItems: "center",
    justifyContent: "center",
  },
  knob: {
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    ...shadow,
  },
  knobCore: {
    backgroundColor: C.navy,
    alignItems: "center",
    justifyContent: "center",
  },
  readRow: {
    position: "absolute",
    left: 0,
    right: 0,
    flexDirection: "row",
    justifyContent: "center",
  },
  read: {
    height: 42,
    minWidth: 100,
    paddingHorizontal: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  readRowIn: { flexDirection: "row", gap: 6 },
  readText: { color: C.ink, fontSize: 14, fontVariant: ["tabular-nums"] },
  rightZone: {
    position: "absolute",
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 14,
  },
  btnCol: { gap: 14, marginBottom: 10 },
  roundBtn: {
    backgroundColor: C.pill,
    alignItems: "center",
    justifyContent: "center",
    ...shadow,
  },
  roundText: { color: C.ink, fontSize: 11, letterSpacing: 0.6 },
  thrTrack: {
    position: "absolute",
    top: 0,
    backgroundColor: "rgba(255,255,255,0.35)",
    borderWidth: 4,
    overflow: "hidden",
    justifyContent: "flex-end",
  },
  thrFill: { width: "100%", backgroundColor: C.amber },
  thrHandle: {
    position: "absolute",
    top: 0,
    backgroundColor: "#FBFBF7",
    alignItems: "center",
    justifyContent: "center",
    ...shadow,
  },
  thrText: { color: C.ink, fontSize: 11, letterSpacing: 0.4 },
  ball: {
    overflow: "hidden",
    borderWidth: 3,
    borderColor: "rgba(255,255,255,0.9)",
    ...shadow,
  },
  tiltTitle: { color: "#FFFFFF", fontSize: 11, letterSpacing: 1.4, marginTop: 6 },
  cover: {
    backgroundColor: C.sky,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    paddingHorizontal: 24,
  },
  coverTitle: { color: C.ink, fontSize: 22, textAlign: "center" },
  coverSub: { color: C.inkSoft, fontSize: 14, textAlign: "center" },
  phoneIcon: {
    width: 34,
    height: 58,
    borderRadius: 8,
    borderWidth: 3,
    borderColor: C.navy,
    marginBottom: 8,
  },
  calRing: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 4,
    borderColor: C.navy,
    alignItems: "center",
    justifyContent: "center",
    marginVertical: 8,
  },
  calNum: { color: C.navy, fontSize: 32 },
  choice: {
    backgroundColor: C.sky,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: "8%",
  },
  choiceTitle: { color: C.ink, fontSize: 26, textAlign: "center" },
  choiceSub: { color: C.ink, fontSize: 12, marginTop: 6, textAlign: "center" },
  cards: { flexDirection: "row", gap: 24, marginTop: 20, alignSelf: "stretch", justifyContent: "center" },
  card: {
    flex: 1,
    maxWidth: 360,
    minHeight: 120,
    borderRadius: 18,
    backgroundColor: "#F8F8F5",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
    borderWidth: 2.5,
    borderColor: "transparent",
  },
  cardOn: { borderColor: C.navy, backgroundColor: "#DDEBF8" },
  cardTitle: { color: C.ink, fontSize: 20 },
  cardBody: { color: C.ink, fontSize: 12, marginTop: 8, textAlign: "center" },
  choiceFoot: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    alignSelf: "stretch",
    maxWidth: 744,
    width: "100%",
    marginTop: 18,
    paddingHorizontal: 12,
    alignContent: "center",
    marginHorizontal: "auto",
  },
  primary: {
    height: 52,
    minWidth: 270,
    borderRadius: 26,
    backgroundColor: C.navy,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 28,
    ...shadow,
  },
  primaryText: { color: "#FFFFFF", fontSize: 15 },
  dim: {
    backgroundColor: "rgba(15,32,58,0.42)",
    alignItems: "center",
    justifyContent: "center",
  },
  panel: {
    width: "78%",
    maxWidth: 680,
    borderRadius: 22,
    backgroundColor: "#F7F9FB",
    padding: 20,
    paddingTop: 18,
    ...shadow,
  },
  closeX: { position: "absolute", right: 14, top: 14, zIndex: 2 },
  panelEyebrow: { color: C.mute, fontSize: 11, letterSpacing: 1.6, marginBottom: 12 },
  panelCols: { flexDirection: "row", gap: 18 },
  col: { flex: 1, gap: 8 },
  big: {
    height: 44,
    borderRadius: 12,
    backgroundColor: "#E9EFF5",
    alignItems: "center",
    justifyContent: "center",
  },
  bigP: { backgroundColor: C.navy },
  bigText: { color: C.ink, fontSize: 14 },
  row: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: C.line,
  },
  rowText: { color: C.ink, fontSize: 14 },
  seg: { flexDirection: "row", backgroundColor: "#E9EFF5", borderRadius: 10, padding: 3 },
  segBtn: { paddingHorizontal: 12, height: 30, borderRadius: 8, justifyContent: "center" },
  segOn: { backgroundColor: C.navy },
  segText: { color: C.inkSoft, fontSize: 12 },
  soundRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  muteBtn: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center", backgroundColor: "#E9EFF5" },
  sensRow: { flexDirection: "row", alignItems: "flex-end", gap: 4 },
  sensHit: { width: 18, height: 30, justifyContent: "flex-end", alignItems: "center" },
  sensPip: { width: 8, borderRadius: 3, backgroundColor: "rgba(30,41,59,0.15)" },
  note: {
    position: "absolute",
    alignSelf: "center",
    backgroundColor: C.pill,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 10,
    ...shadow,
  },
  noteText: { color: C.ink, fontSize: 13 },
});
