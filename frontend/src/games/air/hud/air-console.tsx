// AIR — the landscape flight console: takeoff, HUD, stick, throttle.
// -----------------------------------------------------------------
// Takes the place of the shared MGC console for Air only, the way
// SpaceConsole and LandConsole do: it provides the same context and
// ref (setHud / setLevel), so Air's levels, scoring, lives and the
// High/Low forgiveness setting are untouched. Pilot input goes to the
// game through ./bus, outside React, so the jet answers at once.
//
// Layout: Jovic's control sheet (project files salihub/air/
// jovic-design.png) drawn with the shared SaliHub glass console
// (salihub/console-kit, from the approved Underwater console):
//   top     pause · "Air · Level 1 / 9" · objective · score + hearts
//           (Skip instead of the score during a takeoff already seen)
//   left    flight stick (drag, springs back). Tilt: attitude gauge
//   right   VIEW and LEVEL buttons beside a tall THR lever
//   bottom  airspeed (kt) and altitude (ft)
//
// Flow: "How do you want to fly?" (Touch / Tilt, remembered) ->
// calibrate for Tilt -> the takeoff from runway 27 -> Level 1 in the
// same scene. Portrait pauses and asks to rotate.

import AsyncStorage from "@react-native-async-storage/async-storage";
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
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";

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
import { AirTakeoff } from "../launch/takeoff";
import {
  holdAirSound,
  setAirSound,
  startAirSound,
  stopAirSound,
  useAirSoundPrefs,
  warmAirSound,
} from "./air-sound";
import {
  BottomCenter,
  CalibrateScreen,
  Cap,
  Checklist,
  ChoiceSheet,
  type FF,
  GlassPill,
  HitVignette,
  K,
  KitProvider,
  LevelPill,
  MenuButton,
  ObjectivePill,
  PauseButton,
  PauseMenu,
  PillText,
  RotateScreen,
  ScorePill,
  Seg,
  SetLabel,
  SkipPill,
  StagePill,
  StatsBar,
  StepScale,
  StickArt,
  THEMES,
  ThrottleArt,
  TiltBall,
  Toast,
  TopCenter,
  TopLeft,
  TopRow,
  kitLayout,
  useKitFonts,
} from "@/src/games/salihub/console-kit/kit";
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
export const C = { deep: THEMES.air.deep };

/** Takeoff checklist, ticked off from the tower's lines. */
const TAKEOFF_CHECKS = ["Takeoff clearance", "Full power", "Rotate", "Gear up", "Climb out"];
function takeoffStep(t: { line: string; cue: string; hint: string }): number {
  if (!t.line) return 5;
  if (/flight level|climb and maintain/i.test(t.line)) return 4;
  if (/^gear up/i.test(t.line)) return 4;
  if (/positive rate/i.test(t.line)) return 3;
  if (/^rotate/i.test(t.line) || t.cue === "rotate") return 2;
  if (/knots/i.test(t.line) || /rolling|straight/i.test(t.hint)) return 2;
  if (t.cue === "throttle") return 1;
  return 0;
}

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
    const ff = useKitFonts();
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

    // ---- layout (the Underwater console's, from the kit)
    const lay = kitLayout(insets, H);
    const stickD = lay.stickD;
    // During the takeoff the checklist sits above the throttle, so the
    // capsule is shorter until the hand-off.
    const checkBottom = lay.t + 56 + 12 + 18 + TAKEOFF_CHECKS.length * 22 + 12;
    const thrFree = phase === "flight" ? H - lay.t - 120 - insets.bottom : H - checkBottom - 44 - lay.b;
    const thrH = Math.round(Math.max(96, Math.min(lay.compact ? 150 : 200, thrFree)));
    const [thrPct, setThrPct] = useState(0);
    useEffect(() => {
      const id = thr.addListener(({ value }) => setThrPct(Math.round(value * 100)));
      return () => thr.removeListener(id);
    }, [thr]);

    const label = levelLabel ? levelLabel(level) : `AIR · LEVEL ${level} / 9`;
    const flying = phase === "flight";
    const showHud = !portrait && phase !== "brief";
    const narrow = W < 760;
    const radio = tele.line ? `${tele.speaker ? `${tele.speaker[0]}${tele.speaker.slice(1).toLowerCase()}: ` : ""}${tele.line}` : "";
    const step = takeoffStep(tele);

    return (
      <MGCContext.Provider value={ctx}>
        <KitProvider theme={THEMES.air}>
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

            <HitVignette opacity={hit} id="airhit" />

            {showHud ? (
              <>
                {/* ---- top row */}
                <TopRow l={lay.l} r={lay.r} t={lay.t}>
                  <TopLeft>
                    <PauseButton
                      testID="air-pause"
                      onPress={() => {
                        hapticSelection();
                        warmAirSound();
                        setUserPaused(true);
                      }}
                    />
                    {flying ? <LevelPill label={label} progress={tele.progress} ff={ff} compact={lay.compact} /> : null}
                  </TopLeft>
                  <TopCenter>
                    {flying ? (
                      tele.line ? (
                        <ObjectivePill ff={ff} compact={lay.compact} narrow={narrow} text={radio} num={tele.hint || null} />
                      ) : null
                    ) : (
                      <StagePill ff={ff} text={tele.hint ? tele.hint.toUpperCase() : "TAKEOFF · RUNWAY 27"} />
                    )}
                  </TopCenter>
                  {flying ? (
                    <ScorePill score={hud.score} lives={hud.lives} max={hud.maxLives} ff={ff} hit={hit} />
                  ) : seen ? (
                    <SkipPill
                      ff={ff}
                      testID="air-skip"
                      onPress={() => {
                        hapticSelection();
                        warmAirSound();
                        setSkipN((n) => n + 1);
                      }}
                    />
                  ) : (
                    <View style={{ width: 90 }} />
                  )}
                </TopRow>

                {/* ---- takeoff checklist */}
                {!flying ? (
                  <Checklist
                    ff={ff}
                    title="TAKEOFF · RWY 27"
                    items={TAKEOFF_CHECKS}
                    done={step}
                    style={{ right: lay.r, top: lay.t + 56 }}
                  />
                ) : null}

                {/* ---- left: stick (anywhere on the left) or tilt ball */}
                {tiltMode ? (
                  <View style={{ position: "absolute", left: 16 + lay.l, bottom: 10 + lay.b }} pointerEvents="none">
                    <TiltBall x={tiltDial.x} y={tiltDial.y} size={stickD} ff={ff} label="Tilt to fly" />
                  </View>
                ) : (
                  <FlightStick
                    knob={knob}
                    size={stickD}
                    left={16 + lay.l}
                    bottom={10 + lay.b}
                    zoneW={Math.min(W * 0.36, stickD * 2.2 + lay.l)}
                    zoneTop={lay.t + 60}
                    disabled={paused}
                    cue={tele.cue === "rotate"}
                    ff={ff}
                  />
                )}

                {/* ---- right: VIEW + LEVEL pills beside the throttle */}
                {flying ? (
                  <View style={[styles.pillCol, { right: 86 + lay.r, bottom: 26 + lay.b }]} pointerEvents="box-none">
                    <GlassPill
                      label="Change view"
                      testID="air-view"
                      onPress={() => {
                        hapticSelection();
                        sendAirAction("camera");
                      }}
                    >
                      <PillText ff={ff}>VIEW</PillText>
                    </GlassPill>
                    <GlassPill
                      label="Level the wings"
                      testID="air-level"
                      onPress={() => {
                        haptic("light");
                        sendAirAction("level");
                      }}
                    >
                      <PillText ff={ff}>LEVEL</PillText>
                    </GlassPill>
                  </View>
                ) : null}
                <View style={{ position: "absolute", right: 14 + lay.r, bottom: 10 + lay.b, alignItems: "center" }} pointerEvents="box-none">
                  <Cap ff={ff} style={{ marginBottom: 6 }}>
                    Throttle
                  </Cap>
                  <ThrottleCapsule ff={ff} value={thr} pct={thrPct} height={thrH} disabled={paused} cue={tele.cue === "throttle"} />
                </View>

                {/* ---- bottom: radio caption over the instruments */}
                <BottomCenter b={lay.b}>
                  {note && !paused ? (
                    <Toast text={note} ff={ff} onPress={() => setNote(null)} />
                  ) : !flying && radio ? (
                    <Toast text={radio} ff={ff} />
                  ) : null}
                  <StatsBar
                    ff={ff}
                    compact={lay.compact || narrow}
                    items={[
                      { label: "AIRSPEED", value: `${tele.kt}`, unit: "kt" },
                      { label: "ALTITUDE", value: tele.ft.toLocaleString("en-US"), unit: tele.vs > 0 ? "ft ▲" : tele.vs < 0 ? "ft ▼" : "ft" },
                    ]}
                  />
                </BottomCenter>
              </>
            ) : null}

            {/* ---- overlays */}
            {portrait ? (
              <RotateScreen text="Rotate your phone to fly Air" sub="Your flight is paused." ff={ff} />
            ) : choiceOpen ? (
              <ChoiceSheet
                ff={ff}
                testPrefix="air"
                title="How do you want to fly?"
                initial="touch"
                choices={[
                  { key: "touch", icon: "move", title: "Touch", body: "A flight stick under your left thumb and a throttle on the right.", tag: "RECOMMENDED" },
                  { key: "tilt", icon: "smartphone", title: "Tilt", body: "Hold the phone like a yoke: turn to bank, tip to climb or dive.", tag: "MOTION SENSOR" },
                ]}
                goLabel={(m) => (m === "tilt" ? "Calibrate & fly" : "Let's fly")}
                onPick={(m) => {
                  haptic("medium");
                  void chooseMode(m);
                }}
              />
            ) : calibrating ? (
              <CalibrateScreen count={calibCount} ff={ff} title="Hold it like a yoke" sub="Find a comfy grip. This position becomes level flight." />
            ) : userPaused ? (
              <PauseMenu
                ff={ff}
                prefix="air"
                onResume={() => {
                  hapticSelection();
                  warmAirSound();
                  setUserPaused(false);
                }}
                actions={[
                  ...(onRestart ? [{ text: flying ? "Restart sortie" : "Restart takeoff", onPress: onRestart, testID: "air-restart" }] : []),
                  ...(onMissions ? [{ text: "Sortie select", onPress: onMissions, testID: "air-missions" }] : []),
                  ...(onBack ? [{ text: "Exit to SaliHub", onPress: onBack, testID: "air-exit" }] : []),
                ]}
                sound={{ prefs: sound, set: setAirSound }}
                onWarmSound={warmAirSound}
                haptics={{ on: prefs.haptics, onChange: (v) => savePrefs({ ...prefs, haptics: v }) }}
                steering={{
                  mode: tiltMode ? "tilt" : "touch",
                  touchLabel: "Stick",
                  touchA11y: "Fly with the stick",
                  onMode: (m) => {
                    if (m === prefs.mode) return;
                    hapticSelection();
                    void chooseMode(m);
                    if (m === "tilt") setUserPaused(false);
                  },
                }}
              >
                {tiltMode ? (
                  <>
                    <SetLabel ff={ff}>TILT SENSITIVITY</SetLabel>
                    <StepScale value={prefs.sens} ff={ff} testID="air-sens" onChange={(v) => savePrefs({ ...prefs, sens: v })} />
                  </>
                ) : null}
                {flying ? (
                  <>
                    <SetLabel ff={ff}>CAMERA</SetLabel>
                    <Seg
                      ff={ff}
                      testID="air-cam"
                      items={[
                        { key: "chase", label: "Chase", on: !tele.cockpit, onPress: () => (tele.cockpit ? (hapticSelection(), sendAirAction("camera")) : undefined) },
                        { key: "cockpit", label: "Cockpit", on: tele.cockpit, onPress: () => (!tele.cockpit ? (hapticSelection(), sendAirAction("camera")) : undefined) },
                      ]}
                    />
                  </>
                ) : null}
                {tiltMode ? (
                  <MenuButton
                    text="Recalibrate tilt"
                    ff={ff}
                    testID="air-recal"
                    style={{ height: 40, marginTop: 6 }}
                    onPress={() => {
                      hapticSelection();
                      setUserPaused(false);
                      setNeutral(null);
                      startCalibration();
                    }}
                  />
                ) : null}
              </PauseMenu>
            ) : null}
          </View>
        </KitProvider>
      </MGCContext.Provider>
    );
  },
);

/** True once the takeoff has handed over to the levels. */
export function airFlying() {
  return airPhase() === "flight";
}

// ---------------------------------------------------------------- pieces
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

/** Floating flight stick: put a thumb anywhere on the left side and
 *  drag; the glass stick follows and springs back on release.
 *  Drag down = pull back (nose up), like a real stick. */
function FlightStick({
  knob,
  size,
  left,
  bottom,
  zoneW,
  zoneTop,
  disabled,
  cue,
  ff,
}: {
  knob: Animated.ValueXY;
  size: number;
  left: number;
  bottom: number;
  zoneW: number;
  zoneTop: number;
  disabled: boolean;
  cue: boolean;
  ff: FF;
}) {
  const kD = Math.round(size * 0.38);
  const travel = (size - kD) / 2 - 4;
  const [ctl] = useState(() => new StickCtl(knob));
  useEffect(() => ctl.sync(size * 0.32), [ctl, size]);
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
        style={{ position: "absolute", left: 0, bottom: 0, top: zoneTop, width: zoneW }}
        testID="air-stick"
        accessibilityLabel="Flight stick. Drag down to climb, up to dive, sideways to bank."
      >
        <View pointerEvents="none" style={{ position: "absolute", left, bottom, alignItems: "center" }}>
          <View style={{ width: size, height: size }}>
            {cue ? (
              <Animated.View
                style={{
                  position: "absolute",
                  left: -6,
                  top: -6,
                  width: size + 12,
                  height: size + 12,
                  borderRadius: (size + 12) / 2,
                  borderWidth: 3,
                  borderColor: K.amber,
                  opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }),
                }}
              />
            ) : null}
            <StickArt
              size={size}
              knobSize={kD}
              knobTransform={[
                { translateX: knob.x.interpolate({ inputRange: [-1, 1], outputRange: [-travel, travel] }) },
                { translateY: knob.y.interpolate({ inputRange: [-1, 1], outputRange: [-travel, travel] }) },
              ]}
            >
              {cue ? (
                <Animated.View
                  style={{
                    position: "absolute",
                    left: size / 2 - 13,
                    top: size / 2 + kD / 2 + 2,
                    opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }),
                    transform: [{ translateY: pulse.interpolate({ inputRange: [0, 1], outputRange: [0, size * 0.06] }) }],
                  }}
                >
                  <Svg width={26} height={26} viewBox="0 0 24 24">
                    <Path d="M4 4 L12 11 L20 4 M4 12 L12 19 L20 12" stroke={K.amber} strokeWidth={3.2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
                  </Svg>
                </Animated.View>
              ) : null}
            </StickArt>
          </View>
          <Cap ff={ff} style={{ marginTop: 6 }}>
            {cue ? "Pull back" : "Stick"}
          </Cap>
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
/** The Underwater throttle capsule, driven by Air's lever maths. */
function ThrottleCapsule({
  ff,
  value,
  pct,
  height,
  disabled,
  cue,
}: {
  ff: FF;
  value: Animated.Value;
  pct: number;
  height: number;
  disabled: boolean;
  cue: boolean;
}) {
  const [ctl] = useState(() => new LeverCtl(value));
  useEffect(() => ctl.sync(height), [ctl, height]);
  const gesture = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .minDistance(0)
        .shouldCancelWhenOutside(false)
        .enabled(!disabled)
        .onBegin((e) => {
          warmAirSound();
          ctl.set(e.y);
        })
        .onUpdate((e) => ctl.set(e.y)),
    [ctl, disabled],
  );
  const [pulse] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!cue) {
      pulse.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [cue, pulse]);
  return (
    <GestureDetector gesture={gesture}>
      <View
        style={{ width: 54, height }}
        testID="air-throttle"
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Throttle. Slide up for more power."
        accessibilityValue={{ min: 0, max: 100, now: pct }}
      >
        {cue ? (
          <Animated.View
            pointerEvents="none"
            style={{
              position: "absolute",
              left: -5,
              top: -5,
              right: -5,
              bottom: -5,
              borderRadius: 32,
              borderWidth: 3,
              borderColor: K.amber,
              opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1] }),
            }}
          />
        ) : null}
        <ThrottleArt height={height} pct={pct} fill={value} ff={ff} />
      </View>
    </GestureDetector>
  );
}

// ---------------------------------------------------------------- styles
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.deep, overflow: "hidden", ...(Platform.OS === "web" ? ({ userSelect: "none" } as object) : null) },
  pillCol: { position: "absolute", gap: 12, alignItems: "flex-end" },
});
