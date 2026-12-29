// LAND — the landscape race console: HUD, wheel, pedals and pause.
// -----------------------------------------------------------------
// Takes the place of the shared MGC console for Land only, the same
// way SpaceConsole does for Space: it provides the same context and
// ref (setHud / setLevel), so the race logic, 12 levels, scoring and
// lives are untouched. Driver input goes to the game through
// ./bus (wheel, pedals, boost), outside React, so steering is smooth.
//
// Layout: the shared SaliHub glass console (salihub/console-kit,
// taken from the approved Underwater console), inside safe areas:
//   top        pause · level + bar · objective · score + hearts,
//              race position and lap pills under the score
//   left       glass steering wheel (drag to turn, springs back);
//              Tilt turns the same wheel
//   right      Horn + Boost above, Brake + tall Gas pedal below
//   bottom     SPEED · GEAR · FUEL · CAR
//
// Before the first race: "How do you want to drive?" (Touch / Tilt),
// remembered. Tilt asks motion permission on that tap, then
// calibrates the player's hold as straight ahead. Pause holds the
// rest: controls, sensitivity, recalibrate, camera, haptics, restart
// and exit. Portrait pauses the race and asks to rotate.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { LinearGradient } from "expo-linear-gradient";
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
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";

import {
  MGCContext,
  type MGCContextValue,
  type MGCControlState,
  type MGCGameRef,
} from "@/src/games/mgc/console";
import {
  fullTilt,
  readAngles,
  type TiltReading,
  wrapAngle,
} from "@/src/games/salihub/controls/tilt";
import { useEntranceActive } from "@/src/games/salihub/transition/entrance";
import {
  haptic,
  hapticHorn,
  hapticSelection,
  setHapticsEnabled,
} from "@/src/games/space/haptics";
import {
  onLandEvent,
  readLive,
  resetLand,
  resetLandInput,
  sendLandAction,
  setBoost,
  setPedal,
  setSteer,
  useLandTelemetry,
} from "./bus";
import {
  BottomCenter,
  CalibrateScreen,
  Cap,
  ChoiceSheet,
  F,
  type FF,
  Glass,
  HitVignette,
  InfoPill,
  K,
  KitProvider,
  LevelPill,
  MenuButton,
  ObjectivePill,
  PauseButton,
  PauseMenu,
  RotateScreen,
  RoundAction,
  ScorePill,
  Seg,
  SetLabel,
  StatsBar,
  StepScale,
  THEMES,
  Toast,
  TopCenter,
  TopLeft,
  TopRow,
  WheelArt,
  kitLayout,
  useKitFonts,
  useKitTheme,
} from "@/src/games/salihub/console-kit/kit";
import { f1Cue, landSound, startF1, stopF1, warmF1 } from "./f1-sound";
import { LandTiltFilter } from "./tilt-feel";

type HudState = { score: number; lives: number };
function mergeHud(prev: HudState, p: Partial<HudState>): HudState {
  const next = { ...prev, ...p };
  return next.score === prev.score && next.lives === prev.lives ? prev : next;
}

// ---------------------------------------------------------------- tokens
export const C = { deep: THEMES.land.deep };
const TOTAL_LEVELS = 12;

// Wheel: degrees of lock each way, and the steering curve (a little
// softer near the centre so small corrections are easy).
const LOCK = 120;
const steerFromDeg = (deg: number) => {
  const u = Math.max(-1, Math.min(1, deg / LOCK));
  return Math.sign(u) * Math.pow(Math.abs(u), 1.25);
};

// Boost: ERS deploy length and recharge.
const BOOST_MS = 2400;
const BOOST_COOL_MS = 8000;

// ---------------------------------------------------------------- prefs
type Mode = "touch" | "tilt";
type Prefs = { mode: Mode | null; sens: number; haptics: boolean };
const PREFS_KEY = "mee.land.controls.v1";
const DEFAULT_PREFS: Prefs = { mode: null, sens: 0.5, haptics: true };

// Latest-callback holder: lets gesture handlers (built once) call the
// newest press handler without reading a ref during render.
class Latest {
  fn: () => void;
  constructor(fn: () => void) {
    this.fn = fn;
  }
  set(fn: () => void) {
    this.fn = fn;
  }
  call() {
    this.fn();
  }
}

// ---------------------------------------------------------------- props
export type LandConsoleProps = {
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

// ---------------------------------------------------------------- console
export const LandConsole = forwardRef<MGCGameRef, LandConsoleProps>(
  function LandConsole(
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
    const entering = useEntranceActive();
    const tele = useLandTelemetry();

    const [level, setLevelState] = useState(initialLevel);
    const [userPaused, setUserPaused] = useState(false);
    const [hud, setHud] = useState<HudState>({ score: 0, lives: 3 });

    // ---- prefs
    const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS);
    const [prefsLoaded, setPrefsLoaded] = useState(false);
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

    // Landscape only while racing.
    useEffect(() => {
      ScreenOrientation.lockAsync(
        ScreenOrientation.OrientationLock.LANDSCAPE,
      ).catch(() => {});
      warmF1();
      return () => {
        ScreenOrientation.unlockAsync().catch(() => {});
        resetLandInput();
        resetLand();
        stopF1();
      };
    }, []);

    // Web (Windows, Linux, browsers): no page scroll, pinch zoom,
    // double-tap zoom or text selection while racing.
    useEffect(() => {
      if (Platform.OS !== "web" || typeof document === "undefined") return;
      const b = document.body.style as unknown as Record<string, string>;
      const h = document.documentElement.style as unknown as Record<
        string,
        string
      >;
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

    const choiceOpen = prefsLoaded && prefs.mode == null && !entering;
    const paused =
      userPaused || choiceOpen || calibrating || portrait || entering;

    // Controls let go whenever the race holds.
    useEffect(() => {
      if (paused) {
        setPedal("gas", false);
        setPedal("brake", false);
      }
    }, [paused]);

    // ---- F1 engine: runs while racing, revs with the gearbox.
    const racing = prefsLoaded && !paused && hud.lives > 0 && !tele.over;
    // Race over: let go of everything so nothing carries into the
    // results or the next race.
    useEffect(() => {
      if (!tele.over) return;
      setPedal("gas", false);
      setPedal("brake", false);
      setBoost(false);
    }, [tele.over]);
    useEffect(() => {
      if (!racing) {
        stopF1();
        return;
      }
      const t = setTimeout(() => startF1(() => readLive().rpm), 250);
      return () => {
        clearTimeout(t);
        stopF1();
      };
    }, [racing]);

    // ---- moments -> sound + haptics (never continuous)
    const [hit] = useState(() => new Animated.Value(0));
    useEffect(
      () =>
        onLandEvent((e) => {
          switch (e) {
            case "upshift":
              f1Cue("upshift");
              hapticSelection();
              break;
            case "downshift":
              f1Cue("downshift");
              break;
            case "kerb":
              haptic("light");
              setTimeout(() => haptic("light"), 70);
              break;
            case "red":
              haptic("light");
              break;
            case "green":
              haptic("heavy");
              break;
            case "lap":
              haptic("success");
              break;
            case "level":
              haptic("medium");
              break;
            case "bump":
              haptic("medium");
              hit.setValue(0.45);
              Animated.timing(hit, {
                toValue: 0,
                duration: 450,
                easing: Easing.out(Easing.quad),
                useNativeDriver: true,
              }).start();
              break;
            case "crash":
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

    // Publish one snapshot per change, like the MGC console. The race
    // reads wheel and pedals from the bus; this carries level + pause.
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

    // ---- wheel rotation (drives steering in Touch mode)
    const [rot] = useState(() => new Animated.Value(0));
    useEffect(() => {
      const id = rot.addListener(({ value }) => {
        if (!tiltMode) setSteer(steerFromDeg(value));
      });
      return () => rot.removeListener(id);
    }, [rot, tiltMode]);

    // ---- tilt: calibrate, then stream
    const [tiltDial] = useState(() => new Animated.Value(0));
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
        () => fail("No motion sensor answered, so you're driving with Touch."),
        1600,
      );
      DeviceMotion.isAvailableAsync()
        .then((ok) => {
          if (!ok) {
            clearTimeout(timer);
            fail("This device has no motion sensor, so you're driving with Touch.");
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
          fail("Motion access was refused, so you're driving with Touch.");
        });
      return () => {
        clearTimeout(timer);
        sub?.remove();
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [calibrating, calibCount]);

    useEffect(() => {
      if (!(tiltMode && neutral == null && !calibrating && !entering)) return;
      const t = setTimeout(startCalibration, 0);
      return () => clearTimeout(t);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [tiltMode, neutral, entering]);

    useEffect(() => {
      if (!tiltMode || neutral == null || paused) return;
      const full = fullTilt(prefs.sens);
      // Land's own tilt feel: adaptive smoothing, soft centre, flat-
      // phone guard and a rate limit (see ./tilt-feel). Turn the phone
      // clockwise (like a wheel) = steer right; roll grows clockwise.
      const filter = new LandTiltFilter();
      DeviceMotion.setUpdateInterval(16);
      const sub = DeviceMotion.addListener((m) => {
        const g = m.accelerationIncludingGravity;
        if (!g) return;
        const r = filter.update(g, neutral.roll, full, Date.now());
        setSteer(r);
        tiltDial.setValue(r);
      });
      return () => {
        sub.remove();
        setSteer(0);
        tiltDial.setValue(0);
      };
    }, [tiltMode, neutral, paused, prefs.sens, tiltDial]);

    // Asking for motion access must happen inside the tap (iOS).
    const chooseMode = async (m: Mode) => {
      setNote(null);
      setNeutral(null);
      if (m === "touch") {
        setSteer(0);
        savePrefs({ ...prefs, mode: "touch" });
        return;
      }
      try {
        const res = await DeviceMotion.requestPermissionsAsync();
        if (!res.granted) {
          fallBack("Motion access wasn't allowed, so you're driving with Touch.");
          return;
        }
      } catch {
        // Platforms without a permission prompt answer here; the
        // calibration step still checks the sensor.
      }
      savePrefs({ ...prefs, mode: "tilt" });
    };

    // ---- boost
    const [boostRing] = useState(() => new Animated.Value(1)); // 1 = ready
    const [boostState, setBoostState] = useState<"ready" | "on" | "cool">(
      "ready",
    );
    const fireBoost = () => {
      if (boostState !== "ready" || paused || !tele.boostable) return;
      setBoostState("on");
      setBoost(true);
      f1Cue("boost");
      haptic("heavy");
      boostRing.setValue(0);
      Animated.timing(boostRing, {
        toValue: 1,
        duration: BOOST_MS + BOOST_COOL_MS,
        easing: Easing.linear,
        useNativeDriver: false,
      }).start();
    };
    useEffect(() => {
      if (boostState === "on") {
        const t = setTimeout(() => {
          setBoost(false);
          setBoostState("cool");
        }, BOOST_MS);
        return () => clearTimeout(t);
      }
      if (boostState === "cool") {
        const t = setTimeout(() => {
          setBoostState("ready");
          haptic("light");
        }, BOOST_COOL_MS);
        return () => clearTimeout(t);
      }
    }, [boostState]);
    useEffect(() => {
      if (paused) setBoost(false);
      else if (boostState === "on") setBoost(true);
    }, [paused, boostState]);

    const honk = () => {
      f1Cue("horn");
      hapticHorn();
    };

    // ---- keyboard (Windows, Linux, any browser with keys)
    const [kbd] = useState(() => ({ left: false, right: false }));
    const [boostKey] = useState(() => new Latest(() => {}));
    useEffect(() => {
      if (Platform.OS !== "web" || typeof window === "undefined") return;
      let raf = 0;
      let deg = 0;
      const step = () => {
        const k = kbd;
        const target = k.left && !k.right ? -LOCK * 0.8 : k.right && !k.left ? LOCK * 0.8 : 0;
        deg += (target - deg) * 0.16;
        if (Math.abs(deg) < 0.4 && target === 0) {
          deg = 0;
          rot.setValue(0);
          raf = 0;
          return;
        }
        rot.setValue(deg);
        raf = requestAnimationFrame(step);
      };
      const kick = () => {
        if (!raf) raf = requestAnimationFrame(step);
      };
      const set = (e: KeyboardEvent, down: boolean) => {
        const key = e.key.toLowerCase();
        if (key === "arrowleft" || key === "a") {
          kbd.left = down;
          kick();
        } else if (key === "arrowright" || key === "d") {
          kbd.right = down;
          kick();
        } else if (key === "arrowup" || key === "w") setPedal("gas", down);
        else if (key === "arrowdown" || key === "s") setPedal("brake", down);
        else if (key === " " && down) boostKey.call();
        else if (key === "h" && down && !e.repeat) honk();
        else if (key === "escape" && down) setUserPaused((p) => !p);
        else return;
        e.preventDefault();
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
    }, [rot, boostKey, kbd]);
    useEffect(() => {
      boostKey.set(fireBoost);
    });

    // ---- layout (the Underwater console's, from the kit)
    const lay = kitLayout(insets, H);
    const wheelD = lay.compact ? 136 : 160;
    const gasH = Math.round(Math.max(112, Math.min(lay.compact ? 150 : 196, H - lay.t - 116 - insets.bottom)));
    const brakeH = Math.round(gasH * 0.62);
    const label = levelLabel
      ? levelLabel(level)
      : `LAND · ${level} / ${TOTAL_LEVELS}`;
    const showHud = !entering && !portrait;
    const narrow = W < 760;
    const [posNow, posOf] = tele.pos ? tele.pos.split(" / ") : [null, null];
    const tiltDeg = tiltDial.interpolate({ inputRange: [-1, 1], outputRange: ["-120deg", "120deg"] });
    const wheelDeg = rot.interpolate({ inputRange: [-180, 180], outputRange: ["-180deg", "180deg"] });

    return (
      <MGCContext.Provider value={ctx}>
        <KitProvider theme={THEMES.land}>
          <View style={styles.root}>
            {/* ---- the race, full screen (HUD floats over it) */}
            <View style={StyleSheet.absoluteFill}>{children}</View>
            <HitVignette opacity={hit} id="landhit" />

            {showHud ? (
              <>
                {/* ---- top row */}
                <TopRow l={lay.l} r={lay.r} t={lay.t}>
                  <TopLeft>
                    <PauseButton
                      testID="land-pause"
                      onPress={() => {
                        hapticSelection();
                        warmF1();
                        setUserPaused(true);
                      }}
                    />
                    <LevelPill label={label} progress={tele.progress} ff={ff} compact={lay.compact} />
                  </TopLeft>
                  <TopCenter>
                    {tele.line ? (
                      <ObjectivePill
                        ff={ff}
                        compact={lay.compact}
                        narrow={narrow}
                        text={narrow && tele.dist != null ? "Checkpoint" : tele.line}
                        num={tele.dist != null ? `${tele.dist} m` : tele.secs != null ? `${tele.secs}s` : null}
                      />
                    ) : null}
                  </TopCenter>
                  <ScorePill score={hud.score} lives={hud.lives} ff={ff} hit={hit} />
                </TopRow>

                {/* ---- under the level pill: race position and lap (kept clear of Horn/Boost) */}
                {posNow || tele.lap ? (
                  <View style={[styles.infoCol, { left: lay.l, top: lay.t + (lay.compact ? 52 : 58) }]} pointerEvents="none">
                    {posNow ? <InfoPill ff={ff} text={`P${posNow.replace(/^P/, "")} / ${posOf}`} dotColor={K.amber} /> : null}
                    {tele.lap && !narrow ? <InfoPill ff={ff} text={tele.lap.toUpperCase()} /> : null}
                  </View>
                ) : null}

                {/* ---- left: glass wheel (drag) or the same wheel turned by tilt */}
                {tiltMode ? (
                  <View style={{ position: "absolute", left: 22 + lay.l, bottom: 6 + lay.b, alignItems: "center" }} pointerEvents="none">
                    <View style={{ width: wheelD, height: wheelD }}>
                      <WheelArt size={wheelD} rotate={tiltDeg} />
                    </View>
                    <Cap ff={ff} style={{ marginTop: 4 }}>
                      Tilt to steer
                    </Cap>
                  </View>
                ) : (
                  <SteeringWheel
                    rot={rot}
                    size={wheelD}
                    rotate={wheelDeg}
                    left={lay.l}
                    bottom={lay.b}
                    colW={wheelD + 60}
                    colH={H - lay.t - 70 - lay.b}
                    disabled={paused}
                    ff={ff}
                  />
                )}

                {/* ---- right: horn + boost above, brake + gas below */}
                <View style={[styles.rightCol, { right: 14 + lay.r, bottom: 6 + lay.b }]} pointerEvents="box-none">
                  <View style={styles.btnRow} pointerEvents="box-none">
                    <HoldAction ff={ff} size={54} label="Horn" caption="Horn" testID="land-horn" onPress={honk}>
                      <Svg width={20} height={16} viewBox="0 0 24 20">
                        <Path d="M2 7 H7 L15 2 V18 L7 13 H2 Z" fill={K.ink} />
                        <Path d="M18 6 Q21 10 18 14" stroke={K.ink} strokeWidth={2} fill="none" strokeLinecap="round" />
                      </Svg>
                    </HoldAction>
                    <BoostAction
                      ff={ff}
                      ring={boostRing}
                      state={boostState}
                      enabled={tele.boostable}
                      onPress={fireBoost}
                    />
                  </View>
                  <View style={styles.pedalRow} pointerEvents="box-none">
                    <GlassPedal ff={ff} kind="brake" height={brakeH} label={tele.reversing ? "REV" : "BRAKE"} disabled={paused} />
                    <GlassPedal ff={ff} kind="gas" height={gasH} label="GAS" disabled={paused} />
                  </View>
                </View>

                {/* ---- bottom: note over the race readout */}
                <BottomCenter b={lay.b}>
                  {note && !paused ? <Toast text={note} ff={ff} onPress={() => setNote(null)} /> : null}
                  {!tele.cockpit ? (
                    <StatsBar
                      ff={ff}
                      compact={lay.compact || narrow}
                      items={[
                        { label: "SPEED", value: `${Math.abs(tele.kmh)}`, unit: "km/h" },
                        { label: "GEAR", value: tele.reversing ? "R" : tele.gear <= 0 ? "N" : `${tele.gear}` },
                        { label: "FUEL", value: `${Math.round(tele.fuel * 100)}`, unit: "%", warn: tele.fuel <= 0.2 },
                        { label: "CAR", value: `${Math.round((1 - tele.damage) * 100)}`, unit: "%", warn: tele.damage >= 0.65 },
                      ]}
                    />
                  ) : null}
                </BottomCenter>
              </>
            ) : null}

            {/* ---- overlays */}
            {portrait && !entering ? (
              <RotateScreen text="Rotate your phone to race Land" sub="Your race is paused." ff={ff} />
            ) : choiceOpen && !portrait ? (
              <ChoiceSheet
                ff={ff}
                testPrefix="land"
                title="How do you want to drive?"
                initial="touch"
                choices={[
                  { key: "touch", icon: "disc", title: "Touch", body: "Turn the wheel with your left thumb. Hold Gas and Brake on the right.", tag: "RECOMMENDED" },
                  { key: "tilt", icon: "smartphone", title: "Tilt", body: "Turn the phone like a steering wheel. Your comfy hold becomes straight ahead.", tag: "MOTION SENSOR" },
                ]}
                goLabel={(m) => (m === "tilt" ? "Calibrate & race" : "Let's race")}
                onPick={(m) => {
                  haptic("medium");
                  void chooseMode(m);
                }}
              />
            ) : calibrating && !portrait ? (
              <CalibrateScreen count={calibCount} ff={ff} title="Hold it like a wheel" sub="Find a comfy grip. This position becomes straight ahead." />
            ) : userPaused && !portrait ? (
              <PauseMenu
                ff={ff}
                prefix="land"
                onResume={() => {
                  hapticSelection();
                  setUserPaused(false);
                }}
                actions={[
                  ...(onRestart ? [{ text: "Restart race", onPress: onRestart, testID: "land-restart" }] : []),
                  ...(onMissions ? [{ text: "Round select", onPress: onMissions, testID: "land-missions" }] : []),
                  ...(onBack ? [{ text: "Exit to SaliHub", onPress: onBack, testID: "land-exit" }] : []),
                ]}
                sound={landSound}
                onWarmSound={warmF1}
                haptics={{ on: prefs.haptics, onChange: (v) => savePrefs({ ...prefs, haptics: v }) }}
                steering={{
                  mode: tiltMode ? "tilt" : "touch",
                  touchLabel: "Wheel",
                  touchA11y: "Steer with the wheel",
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
                    <StepScale value={prefs.sens} ff={ff} testID="land-sens" onChange={(v) => savePrefs({ ...prefs, sens: v })} />
                  </>
                ) : null}
                <SetLabel ff={ff}>CAMERA</SetLabel>
                <Seg
                  ff={ff}
                  testID="land-camera"
                  items={[
                    { key: "chase", label: "Chase", on: !tele.cockpit, onPress: () => (tele.cockpit ? (hapticSelection(), sendLandAction("camera")) : undefined) },
                    { key: "cockpit", label: "Cockpit", on: tele.cockpit, onPress: () => (!tele.cockpit ? (hapticSelection(), sendLandAction("camera")) : undefined) },
                  ]}
                />
                {tiltMode ? (
                  <MenuButton
                    text="Recalibrate tilt"
                    ff={ff}
                    testID="land-recal"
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

// ---------------------------------------------------------------- pieces
/** Wheel drag maths, kept in a small controller object. */
class WheelCtl {
  private base = 0;
  private last = 0;
  private acc = 0;
  private startX = 0;
  private deg = 0;
  private edge = false;
  private centred = true;
  private cx = 0;
  private cy = 0;
  private size = 160;
  constructor(private rot: Animated.Value) {}
  sync(cx: number, cy: number, size: number) {
    this.cx = cx;
    this.cy = cy;
    this.size = size;
  }
  track(deg: number) {
    this.deg = deg;
  }
  private angle(x: number, y: number) {
    return Math.atan2(y - this.cy, x - this.cx);
  }
  begin(x: number, y: number) {
    this.rot.stopAnimation();
    this.base = this.deg;
    this.acc = 0;
    this.last = this.angle(x, y);
    this.startX = x;
  }
  move(x: number, y: number) {
    const r = Math.hypot(x - this.cx, y - this.cy);
    const a = this.angle(x, y);
    let side = 0;
    if (r > this.size * 0.16) {
      // Around the centre: follow the thumb's angle.
      this.acc += (wrapAngle(a - this.last) * 180) / Math.PI;
    } else {
      // Too close to the hub to read an angle: sideways drag.
      side = (x - this.startX) * 0.9;
    }
    this.last = a;
    const want = this.base + this.acc + side;
    const d = Math.max(-LOCK, Math.min(LOCK, want));
    // Past full lock the wheel stops; turning back moves it at once.
    if (d !== want) this.acc = d - this.base - side;
    this.rot.setValue(d);
    // Detents: a tick through centre, a tap at full lock.
    const centred = Math.abs(d) < 3;
    if (centred && !this.centred) hapticSelection();
    this.centred = centred;
    const edge = Math.abs(d) >= LOCK - 0.5;
    if (edge && !this.edge) haptic("light");
    this.edge = edge;
  }
  release() {
    Animated.spring(this.rot, {
      toValue: 0,
      useNativeDriver: false,
      friction: 6,
      tension: 70,
    }).start();
  }
}

/** Glass steering wheel: drag anywhere near it to turn. It follows
 *  the thumb around its centre (like a real wheel), up to LOCK
 *  degrees each way, and springs back to centre on release. */
function SteeringWheel({
  rot,
  size,
  rotate,
  left,
  bottom,
  colW,
  colH,
  disabled,
  ff,
}: {
  rot: Animated.Value;
  size: number;
  rotate: Animated.AnimatedInterpolation<string>;
  left: number;
  bottom: number;
  colW: number;
  colH: number;
  disabled: boolean;
  ff: FF;
}) {
  // The touch area is a tall column; the wheel sits low in it, under
  // the thumb, with its caption below.
  const capH = 20;
  const cx = colW / 2;
  const cy = colH - capH - size / 2;
  const [ctl] = useState(() => new WheelCtl(rot));
  useEffect(() => {
    ctl.sync(cx, cy, size);
  }, [ctl, cx, cy, size]);
  useEffect(() => {
    const id = rot.addListener(({ value }) => ctl.track(value));
    return () => rot.removeListener(id);
  }, [rot, ctl]);
  const gesture = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .minDistance(0)
        .shouldCancelWhenOutside(false)
        .enabled(!disabled)
        .onBegin((e) => ctl.begin(e.x, e.y))
        .onUpdate((e) => ctl.move(e.x, e.y))
        .onFinalize(() => ctl.release()),
    [ctl, disabled],
  );
  return (
    <GestureDetector gesture={gesture}>
      <View
        style={{ position: "absolute", left, bottom, width: colW, height: colH }}
        testID="land-wheel"
        accessibilityLabel="Steering wheel. Drag around to steer, let go to straighten."
      >
        <View pointerEvents="none" style={{ position: "absolute", left: cx - size / 2, top: cy - size / 2, width: size, height: size }}>
          <WheelArt size={size} rotate={rotate} />
        </View>
        <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: capH, justifyContent: "flex-end" }}>
          <Cap ff={ff}>Steer</Cap>
        </View>
      </View>
    </GestureDetector>
  );
}

/** Hold-to-press glass pedal: tall Gas, shorter Brake. It fills with
 *  the accent while held. */
function GlassPedal({
  ff,
  kind,
  height,
  label,
  disabled,
}: {
  ff: FF;
  kind: "gas" | "brake";
  height: number;
  label: string;
  disabled: boolean;
}) {
  const th = useKitTheme();
  const [down, setDown] = useState(false);
  const [press] = useState(() => new Animated.Value(0));
  const gesture = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .minDistance(0)
        .shouldCancelWhenOutside(false)
        .enabled(!disabled)
        .onBegin(() => {
          setPedal(kind, true);
          setDown(true);
          if (kind === "brake") haptic("light");
          Animated.timing(press, { toValue: 1, duration: 70, useNativeDriver: true }).start();
        })
        .onFinalize(() => {
          setPedal(kind, false);
          setDown(false);
          Animated.spring(press, { toValue: 0, useNativeDriver: true, friction: 6 }).start();
        }),
    [kind, press, disabled],
  );
  const gas = kind === "gas";
  const w = gas ? 58 : 62;
  return (
    <GestureDetector gesture={gesture}>
      <View
        style={{ alignItems: "center" }}
        testID={`land-${kind}`}
        accessibilityRole="button"
        accessibilityLabel={gas ? "Gas. Hold to accelerate." : "Brake. Hold to slow down, hold when stopped to reverse."}
      >
        <Animated.View
          style={{
            width: w,
            height,
            transform: [{ scale: press.interpolate({ inputRange: [0, 1], outputRange: [1, 0.96] }) }],
          }}
        >
          <Glass style={StyleSheet.absoluteFill} radius={w / 2} pointerEvents="none" />
          {down ? (
            <View pointerEvents="none" style={[styles.pedalFill, { shadowColor: gas ? th.accent : K.amber }]}>
              <LinearGradient
                colors={gas ? [th.accentHi, th.accent] : ["#ffe3a3", K.amber]}
                start={{ x: 0, y: 0 }}
                end={{ x: 0, y: 1 }}
                style={[StyleSheet.absoluteFill, { borderRadius: (w - 6) / 2 }]}
              />
            </View>
          ) : null}
          <View pointerEvents="none" style={styles.ribs}>
            {Array.from({ length: Math.max(3, Math.floor((height - 50) / 22)) }).map((_, i) => (
              <View key={i} style={[styles.rib, down && { backgroundColor: "rgba(0,0,0,0.14)" }]} />
            ))}
          </View>
          <Text
            allowFontScaling={false}
            style={[styles.pedalText, ff(F.bold), down && { color: gas ? th.onAccent : K.onAmber }]}
          >
            {label}
          </Text>
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

/** Round glass button that fires on touch-down (no tap delay). */
function HoldAction({
  ff,
  size,
  label,
  caption,
  testID,
  onPress,
  children,
}: {
  ff: FF;
  size: number;
  label: string;
  caption: string;
  testID: string;
  onPress: () => void;
  children: React.ReactNode;
}) {
  const [tap] = useState(() => new Latest(onPress));
  useEffect(() => {
    tap.set(onPress);
  });
  const gesture = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .minDistance(0)
        .onBegin(() => tap.call()),
    [tap],
  );
  return (
    <GestureDetector gesture={gesture}>
      <View testID={testID}>
        <RoundAction size={size} label={label} caption={caption} ff={ff}>
          {children}
        </RoundAction>
      </View>
    </GestureDetector>
  );
}

function BoostAction({
  ff,
  ring,
  state,
  enabled,
  onPress,
}: {
  ff: FF;
  ring: Animated.Value;
  state: "ready" | "on" | "cool";
  enabled: boolean;
  onPress: () => void;
}) {
  // The recharge ring reads the Animated value as a number.
  const [charge, setCharge] = useState(1);
  useEffect(() => {
    const id = ring.addListener(({ value }) => setCharge(Math.round(value * 40) / 40));
    return () => ring.removeListener(id);
  }, [ring]);
  const [tap] = useState(() => new Latest(onPress));
  useEffect(() => {
    tap.set(onPress);
  });
  const gesture = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .minDistance(0)
        .onBegin(() => tap.call()),
    [tap],
  );
  const ready = state === "ready" && enabled;
  return (
    <GestureDetector gesture={gesture}>
      <View testID="land-boost" accessibilityLabel={state === "ready" ? "Boost ready" : state === "on" ? "Boosting" : "Boost recharging"}>
        <RoundAction
          size={66}
          label="Boost"
          caption={state === "on" ? "Boosting" : ready ? "Boost" : "Charging"}
          ff={ff}
          active={state === "on"}
          disabled={!enabled}
          charge={state === "ready" ? undefined : charge}
        >
          <Text allowFontScaling={false} style={[styles.boostText, ff(F.bold), { color: state === "on" ? K.onAmber : ready ? K.amber : K.ink }]}>
            BOOST
          </Text>
        </RoundAction>
      </View>
    </GestureDetector>
  );
}

// ---------------------------------------------------------------- styles
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.deep, overflow: "hidden", ...(Platform.OS === "web" ? ({ userSelect: "none" } as object) : null) },
  infoCol: { position: "absolute", alignItems: "flex-start", gap: 8 },
  rightCol: { position: "absolute", alignItems: "flex-end", gap: 14 },
  btnRow: { flexDirection: "row", alignItems: "flex-end", gap: 14 },
  pedalRow: { flexDirection: "row", alignItems: "flex-end", gap: 14 },
  pedalFill: { position: "absolute", left: 3, right: 3, top: 3, bottom: 3, borderRadius: 999, overflow: "hidden", shadowOpacity: 0.55, shadowRadius: 12, shadowOffset: { width: 0, height: 0 } },
  ribs: { position: "absolute", left: 14, right: 14, top: 18, bottom: 34, justifyContent: "space-evenly" },
  rib: { height: 2, borderRadius: 1, backgroundColor: "rgba(255,255,255,0.16)" },
  pedalText: { position: "absolute", left: 0, right: 0, bottom: 12, textAlign: "center", color: K.ink, fontSize: 11.5, letterSpacing: 1.2 },
  boostText: { fontSize: 11.5, letterSpacing: 1.1 },
});
