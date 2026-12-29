// SPACE — the landscape console: HUD, controls and pause.
// -----------------------------------------------------------------
// Takes the place of the shared MGC console for Space only. It
// produces the same control snapshot (pitch, bank, throttle,
// direction, level, paused) through the same context and ref, so the
// game's logic, 12 levels, scoring and lives are untouched.
//
// Layout: the shared SaliHub glass console (salihub/console-kit,
// taken from the approved Underwater console), inside safe areas:
//   top left     pause · level · progress bar
//   top centre   one mission line with its countdown
//   top right    score · lives
//   bottom left  Touch: one pad (pitch + bank, LEVEL in the middle)
//                Tilt:  a small tilt indicator
//   right        throttle slider · Reverse · Lock Earth (when needed)
//   bottom ctr   altitude · O2
//
// Before the first flight: "How do you want to fly?" (Touch / Tilt),
// remembered. Tilt calibrates the player's own hold as level after a
// 3-2-1. Pause holds everything else: controls, sensitivity,
// recalibrate, haptics, level select, restart and exit. Portrait
// pauses the game and asks to rotate.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { DeviceMotion } from "expo-sensors";
import * as ScreenOrientation from "expo-screen-orientation";
import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Animated,
  Easing,
  PanResponder,
  type PanResponderInstance,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  MGCContext,
  type MGCContextValue,
  type MGCControlState,
  type MGCGameRef,
} from "@/src/games/mgc/console";
import { useEntranceActive } from "@/src/games/salihub/transition/entrance";
import {
  haptic,
  hapticSelection,
  setHapticsEnabled,
} from "@/src/games/space/haptics";
import {
  useKitFonts,
  BottomCenter,
  CalibrateScreen,
  Cap,
  ChoiceSheet,
  F,
  GlassPill,
  HitVignette,
  KitProvider,
  LevelPill,
  MenuButton,
  ObjectivePill,
  PauseButton,
  PauseMenu,
  PillText,
  RotateScreen,
  RoundAction,
  ScorePill,
  SetLabel,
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
  K,
  kitLayout,
} from "@/src/games/salihub/console-kit/kit";
import { sendAction, setStick, useSpaceTelemetry } from "./bus";
import { engineThrottle, spaceSound, startEngine, stopEngine, warmEngine } from "./engine-sound";

type HudState = { score: number; lives: number };
/** The game reports its score every frame: only re-render on a change. */
function mergeHud(prev: HudState, p: Partial<HudState>): HudState {
  const next = { ...prev, ...p };
  return next.score === prev.score && next.lives === prev.lives ? prev : next;
}

// ---------------------------------------------------------------- tokens
const C = { navy: THEMES.space.deep };
const TOTAL_LEVELS = 12;

// ---------------------------------------------------------------- prefs
type Mode = "touch" | "tilt";
type Prefs = { mode: Mode | null; sens: number; haptics: boolean };
const PREFS_KEY = "mee.space.controls.v1";
const DEFAULT_PREFS: Prefs = { mode: null, sens: 0.5, haptics: true };

// ---------------------------------------------------------------- tilt
// Degrees of tilt that give full input, at sensitivity 0 and 1.
const MAX_DEG_LOW = 34;
const MAX_DEG_HIGH = 14;
const DEAD = 0.06; // dead zone, as a share of full input
const SMOOTH = 0.22; // low-pass per reading

type TiltReading = { roll: number; pitch: number };

/** Gravity -> two angles in the screen's frame: rotation in the
 *  screen plane (steering) and lean of the screen (pitch). Works the
 *  same in both landscape directions because both are measured
 *  relative to the calibrated hold. */
function readAngles(g: { x: number; y: number; z: number }): TiltReading {
  const roll = Math.atan2(g.y, g.x);
  const pitch = Math.atan2(g.z, Math.hypot(g.x, g.y));
  return { roll, pitch };
}
function wrap(a: number) {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}
function shape(v: number) {
  const m = Math.abs(v);
  if (m < DEAD) return 0;
  const out = Math.min(1, (m - DEAD) / (1 - DEAD));
  return Math.sign(v) * out;
}

// ---------------------------------------------------------------- props
export type SpaceConsoleProps = {
  maxLevel: number;
  initialLevel?: number;
  minLevel?: number;
  levelLabel?: (level: number) => string;
  onControlChange?: (state: MGCControlState) => void;
  throttleFloor?: (level: number) => number;
  /** Exit to the game's page. */
  onBack?: () => void;
  /** Mission mode: restart this mission / open the mission list. */
  onRestart?: () => void;
  onMissions?: () => void;
  children: React.ReactNode;
};

// ---------------------------------------------------------------- drag helpers
// Drag handlers live in small controller objects synced from effects,
// so no ref is read during render.
class PadCtl {
  radius = 50;
  onMove: (x: number, y: number) => void = () => {};
  onRelease: (moved: boolean) => void = () => {};
  sync(
    radius: number,
    onMove: (x: number, y: number) => void,
    onRelease: (moved: boolean) => void,
  ) {
    this.radius = radius;
    this.onMove = onMove;
    this.onRelease = onRelease;
  }
  private moved = false;
  // Relative drag (like a real thumbstick): the knob follows the
  // finger's movement from where it touched down. Touch positions
  // inside the pad are not used, because on a phone they are measured
  // from whichever child view was touched (the knob), which made the
  // rocket jump.
  pan: PanResponderInstance = PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => {
      this.moved = false;
    },
    onPanResponderMove: (_e, g) => {
      if (!this.moved && Math.abs(g.dx) + Math.abs(g.dy) < 4) return;
      this.moved = true;
      this.onMove(g.dx * 1.15, g.dy * 1.15);
    },
    onPanResponderRelease: () => this.onRelease(this.moved),
    onPanResponderTerminate: () => this.onRelease(true),
  });
}

class SliderCtl {
  height = 160;
  value = 0.55;
  onValue: (v: number) => void = () => {};
  sync(height: number, value: number, onValue: (v: number) => void) {
    this.height = height;
    this.value = value;
    this.onValue = onValue;
  }
  private start = 0;
  // Relative drag from the current value, like a real throttle lever
  // (touch positions are measured from the touched child view).
  pan: PanResponderInstance = PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => {
      this.start = this.value;
    },
    onPanResponderMove: (_e, g) => {
      this.onValue(this.start - g.dy / this.height);
    },
  });
}

// ---------------------------------------------------------------- console
export const SpaceConsole = forwardRef<MGCGameRef, SpaceConsoleProps>(
  function SpaceConsole(
    {
      maxLevel,
      initialLevel = 1,
      minLevel = 1,
      levelLabel,
      onControlChange,
      throttleFloor,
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
    const tele = useSpaceTelemetry();

    // ---- control state
    // Pitch and bank skip React entirely (see setStick in ./bus).
    const pitch = 0;
    const bank = 0;
    const [throttle, setThrottle] = useState(0.55);
    const [direction, setDirection] = useState<"forward" | "reverse">(
      "forward",
    );
    const [level, setLevelState] = useState(initialLevel);
    const [userPaused, setUserPaused] = useState(false);
    const [hud, setHud] = useState({ score: 0, lives: 3 });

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
    const [tiltNote, setTiltNote] = useState<string | null>(null);
    const [neutral, setNeutral] = useState<TiltReading | null>(null);
    const tiltMode = prefs.mode === "tilt";

    const clampLevel = (n: number) =>
      Math.max(minLevel, Math.min(maxLevel, Math.floor(n)));

    useImperativeHandle(
      ref,
      () => ({
        setHud: (p) => setHud((prev) => mergeHud(prev, p)),
        setLevel: (n) =>
          setLevelState(Math.max(minLevel, Math.min(maxLevel, Math.floor(n)))),
      }),
      [maxLevel, minLevel],
    );

    // Landscape only while flying.
    useEffect(() => {
      ScreenOrientation.lockAsync(
        ScreenOrientation.OrientationLock.LANDSCAPE,
      ).catch(() => {});
      return () => {
        ScreenOrientation.unlockAsync().catch(() => {});
      };
    }, []);

    const choiceOpen = prefsLoaded && prefs.mode == null && !entering;
    const paused =
      userPaused || choiceOpen || calibrating || portrait || entering;

    // ---- engine sound: runs while flying, follows the throttle.
    const throttleNow = useRef(throttle);
    useEffect(() => {
      throttleNow.current = throttle;
      engineThrottle(throttle);
    }, [throttle]);
    const flying = prefsLoaded && !paused && hud.lives > 0;
    useEffect(() => {
      if (!flying) {
        stopEngine();
        return;
      }
      // A beat after take-over so it never overlaps the launch.
      const t = setTimeout(() => startEngine(throttleNow.current), 500);
      return () => {
        clearTimeout(t);
        stopEngine();
      };
    }, [flying]);

    // Publish one snapshot per change, exactly like the MGC console.
    useEffect(() => {
      onControlChange?.({
        pitch,
        bank,
        throttle,
        direction,
        level,
        handedness: "right",
        paused,
      });
    }, [pitch, bank, throttle, direction, level, paused, onControlChange]);

    const ctx = useMemo<MGCContextValue>(
      () => ({
        pitch,
        bank,
        throttle,
        direction,
        level,
        handedness: "right",
        paused,
        setHud: (p) => setHud((prev) => mergeHud(prev, p)),
        setLevel: (n) =>
          setLevelState(Math.max(minLevel, Math.min(maxLevel, Math.floor(n)))),
      }),
      [pitch, bank, throttle, direction, level, paused, maxLevel, minLevel],
    );

    const [tiltDial] = useState(() => new Animated.ValueXY({ x: 0, y: 0 }));

    // ---- tilt: calibrate, then stream
    const startCalibration = () => {
      setCalibCount(3);
      setCalibrating(true);
    };
    useEffect(() => {
      if (!calibrating) return;
      if (calibCount > 0) {
        hapticSelection();
        const t = setTimeout(() => setCalibCount((c) => c - 1), 800);
        return () => clearTimeout(t);
      }
      // Read the hold now and make it level.
      let done = false;
      let sub: { remove: () => void } | null = null;
      const fail = (why: string) => {
        if (done) return;
        done = true;
        sub?.remove();
        setCalibrating(false);
        setTiltNote(why);
        savePrefs({ ...prefs, mode: "touch" });
      };
      const timer = setTimeout(
        () => fail("No motion sensor answered, so you're flying with Touch."),
        1600,
      );
      DeviceMotion.isAvailableAsync()
        .then((ok) => {
          if (!ok) {
            clearTimeout(timer);
            fail(
              "This device has no motion sensor, so you're flying with Touch.",
            );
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

    // Choosing Tilt for the first time (or after switching) calibrates.
    useEffect(() => {
      if (!(tiltMode && neutral == null && !calibrating && !entering)) return;
      const t = setTimeout(startCalibration, 0);
      return () => clearTimeout(t);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [tiltMode, neutral, entering]);

    useEffect(() => {
      if (!tiltMode || neutral == null || paused) return;
      let sub: { remove: () => void } | null = null;
      let r = 0;
      let p = 0;
      const maxDeg = MAX_DEG_LOW + (MAX_DEG_HIGH - MAX_DEG_LOW) * prefs.sens;
      const full = (maxDeg * Math.PI) / 180;
      DeviceMotion.setUpdateInterval(33);
      sub = DeviceMotion.addListener((m) => {
        const g = m.accelerationIncludingGravity;
        if (!g) return;
        const a = readAngles(g);
        // Clockwise turn of the phone = bank right. Expo reports the
        // gravity vector pointing down on iOS and Android, and that
        // vector's screen angle grows as the phone turns clockwise,
        // so the roll change is used as is (no minus).
        const br = shape(wrap(a.roll - neutral.roll) / full);
        // Top edge tipped away = nose down.
        const pr = shape(-(a.pitch - neutral.pitch) / full);
        r += (br - r) * SMOOTH;
        p += (pr - p) * SMOOTH;
        setStick(p, r);
        tiltDial.setValue({ x: r, y: -p });
      });
      return () => {
        sub?.remove();
        setStick(0, 0);
      };
    }, [tiltMode, neutral, paused, prefs.sens, tiltDial]);

    // ---- layout (the Underwater console's, from the kit)
    const lay = kitLayout(insets, H);
    const PAD = lay.stickD;
    const TH_H = Math.round(Math.max(110, Math.min(lay.compact ? 150 : 200, H - lay.t - 120 - insets.bottom)));

    // ---- touch pad
    const [pad] = useState(() => new PadCtl());
    const [knob] = useState(() => new Animated.ValueXY({ x: 0, y: 0 }));
    useEffect(() => {
      const R = PAD / 2;
      // A longer throw than the knob's room inside the ring, so small
      // thumb moves give small, precise steering (the game adds a
      // response curve on top).
      const travel = Math.max(40, R * 0.75);
      const onMove = (x: number, y: number) => {
        const d = Math.hypot(x, y);
        const k = d > travel ? travel / d : 1;
        const kx = x * k;
        const ky = y * k;
        const room = (R - 28) / travel;
        knob.setValue({ x: kx * room, y: ky * room });
        setStick(-ky / travel, kx / travel);
      };
      const onRelease = (moved: boolean) => {
        // A tap levels the wings and nose; a let-go recentres the
        // stick and the rocket glides to a stop where it is.
        if (!moved) hapticSelection();
        Animated.spring(knob, {
          toValue: { x: 0, y: 0 },
          useNativeDriver: false,
          friction: 7,
        }).start();
        setStick(0, 0);
      };
      pad.sync(R, onMove, onRelease);
    }, [pad, knob, PAD]);

    // ---- throttle
    const [thr] = useState(() => new SliderCtl());
    const floor = throttleFloor ? throttleFloor(level) : 0;
    useEffect(() => {
      let last = -1;
      thr.sync(TH_H, throttle, (v) => {
        let n = Math.max(0, Math.min(1, v));
        // Detent onto the level's floor when close.
        if (floor > 0 && Math.abs(n - floor) < 0.05) n = floor;
        const pct = Math.round(n * 100);
        if (pct % 10 === 0 && pct !== last) hapticSelection();
        last = pct;
        setThrottle(Math.round(n * 100) / 100);
      });
    }, [thr, TH_H, floor, throttle]);

    // ---- Lock Earth pulse
    const [pulse] = useState(() => new Animated.Value(0));
    useEffect(() => {
      if (!tele.lockOpen) return;
      haptic("warn");
      const loop = Animated.loop(
        Animated.sequence([
          Animated.timing(pulse, {
            toValue: 1,
            duration: 800,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
          Animated.timing(pulse, {
            toValue: 0,
            duration: 0,
            useNativeDriver: true,
          }),
        ]),
      );
      loop.start();
      return () => loop.stop();
    }, [tele.lockOpen, pulse]);

    // ---- damage cue on the lives
    const [hit] = useState(() => new Animated.Value(0));
    const [prevLives, setPrevLives] = useState(hud.lives);
    if (hud.lives !== prevLives) {
      setPrevLives(hud.lives);
      if (hud.lives < prevLives) {
        hit.setValue(1);
        Animated.timing(hit, {
          toValue: 0,
          duration: 900,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }).start();
      }
    }

    const label = levelLabel
      ? levelLabel(level)
      : `LEVEL ${level} / ${TOTAL_LEVELS}`;
    const thrPct = Math.round(throttle * 100);
    const rel = level - minLevel + 1;
    const narrow = W < 760;
    const toggleRev = () => {
      hapticSelection();
      setDirection((d) => (d === "reverse" ? "forward" : "reverse"));
    };

    return (
      <MGCContext.Provider value={ctx}>
        <KitProvider theme={THEMES.space}>
          <View style={styles.root}>
            {/* the game, full bleed */}
            <View style={StyleSheet.absoluteFill}>{children}</View>

            <HitVignette opacity={hit} id="spacehit" />

            {!entering && !portrait ? (
              <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
                {/* ---- top row */}
                <TopRow l={lay.l} r={lay.r} t={lay.t}>
                  <TopLeft>
                    <PauseButton
                      testID="space-pause"
                      onPress={() => {
                        hapticSelection();
                        warmEngine();
                        setUserPaused(true);
                      }}
                    />
                    <LevelPill label={label} progress={tele.progress} ff={ff} compact={lay.compact} />
                  </TopLeft>
                  <TopCenter>
                    {tele.line ? (
                      <ObjectivePill
                        text={tele.line}
                        num={tele.secs != null ? `${tele.secs}s` : null}
                        numColor={tele.urgent ? K.coral : K.amber}
                        ff={ff}
                        compact={lay.compact}
                        narrow={narrow}
                      />
                    ) : null}
                  </TopCenter>
                  <ScorePill score={hud.score} lives={hud.lives} ff={ff} hit={hit} />
                </TopRow>

                {/* ---- left: steering pad or tilt ball */}
                {tiltMode ? (
                  <View style={{ position: "absolute", left: 16 + lay.l, bottom: 10 + lay.b }} pointerEvents="none">
                    <TiltBall x={tiltDial.x} y={tiltDial.y} size={PAD} ff={ff} />
                  </View>
                ) : (
                  <View style={{ position: "absolute", left: 16 + lay.l, bottom: 10 + lay.b, alignItems: "center" }} pointerEvents="box-none">
                    <View
                      {...pad.pan.panHandlers}
                      style={{ width: PAD, height: PAD, borderRadius: PAD / 2 }}
                      testID="space-pad"
                      accessibilityLabel="Steering pad. Drag to pitch and bank. Tap to level."
                    >
                      <StickArt size={PAD} knobSize={56} knobTransform={knob.getTranslateTransform()} />
                    </View>
                    <Cap ff={ff} style={{ marginTop: 6 }}>
                      Steer · tap to level
                    </Cap>
                  </View>
                )}

                {/* ---- right: Lock Earth, REV, throttle */}
                {tele.lockOpen ? (
                  <View style={{ position: "absolute", right: 104 + lay.r, bottom: 96 + lay.b }} pointerEvents="box-none">
                    <RoundAction
                      size={70}
                      active
                      pulse={pulse}
                      label="Lock Earth's coordinates"
                      testID="space-lock-earth"
                      ff={ff}
                      onPress={() => {
                        haptic("success");
                        sendAction("lockEarth");
                      }}
                    >
                      <Text allowFontScaling={false} style={[styles.lockText, ff(F.bold)]}>
                        LOCK{"\n"}EARTH
                      </Text>
                    </RoundAction>
                  </View>
                ) : null}
                <GlassPill
                  onPress={toggleRev}
                  label={direction === "reverse" ? "Reverse on" : "Reverse off"}
                  testID="space-reverse"
                  active={direction === "reverse"}
                  style={{ position: "absolute", right: 86 + lay.r, bottom: 26 + lay.b }}
                >
                  <PillText ff={ff} active={direction === "reverse"}>
                    REV
                  </PillText>
                </GlassPill>
                <View style={{ position: "absolute", right: 14 + lay.r, bottom: 10 + lay.b, alignItems: "center" }} pointerEvents="box-none">
                  <Cap ff={ff} style={{ marginBottom: 6 }}>
                    Throttle
                  </Cap>
                  <View
                    {...thr.pan.panHandlers}
                    testID="space-throttle"
                    accessibilityRole="adjustable"
                    accessibilityLabel={`Throttle ${thrPct} percent`}
                  >
                    <ThrottleArt height={TH_H} pct={thrPct} floor={floor} ff={ff} />
                  </View>
                </View>

                {/* ---- bottom: note over stats */}
                <BottomCenter b={lay.b}>
                  {tiltNote && !paused ? <Toast text={tiltNote} ff={ff} onPress={() => setTiltNote(null)} /> : null}
                  <StatsBar
                    ff={ff}
                    compact={lay.compact}
                    items={[
                      { label: "ALTITUDE", value: `${tele.alt}`, unit: "km" },
                      { label: "OXYGEN", value: `${Math.round(tele.o2 * 100)}`, unit: "%", warn: tele.o2 < 0.35 },
                    ]}
                  />
                </BottomCenter>
              </View>
            ) : null}

            {/* ---- overlays ---- */}
            {portrait && !entering ? (
              <RotateScreen text="Rotate your phone to fly Space" sub="Your game is paused." ff={ff} />
            ) : choiceOpen && !portrait ? (
              <ChoiceSheet
                ff={ff}
                testPrefix="space"
                title="How do you want to fly?"
                initial="touch"
                choices={[
                  { key: "touch", icon: "move", title: "Touch", body: "One pad under your left thumb. Drag to pitch and bank, tap to level.", tag: "RECOMMENDED" },
                  { key: "tilt", icon: "smartphone", title: "Tilt", body: "Tip your phone to steer. Your comfy hold becomes level first.", tag: "MOTION SENSOR" },
                ]}
                goLabel={(m) => (m === "tilt" ? "Calibrate & launch" : "Let's fly")}
                onPick={(m) => {
                  haptic("medium");
                  setTiltNote(null);
                  setNeutral(null);
                  savePrefs({ ...prefs, mode: m });
                }}
              />
            ) : calibrating && !portrait ? (
              <CalibrateScreen count={calibCount} ff={ff} title="Hold it how you like" sub="Find a comfy grip. This position becomes level." />
            ) : userPaused && !portrait ? (
              <PauseMenu
                ff={ff}
                prefix="space"
                onResume={() => {
                  hapticSelection();
                  setUserPaused(false);
                }}
                level={{
                  rel,
                  canDown: level > minLevel,
                  canUp: level < maxLevel,
                  onDown: () => {
                    hapticSelection();
                    setLevelState(clampLevel(level - 1));
                    setUserPaused(false);
                  },
                  onUp: () => {
                    hapticSelection();
                    setLevelState(clampLevel(level + 1));
                    setUserPaused(false);
                  },
                }}
                actions={[
                  ...(onRestart ? [{ text: "Restart mission", onPress: onRestart, testID: "space-restart" }] : []),
                  ...(onMissions ? [{ text: "Mission select", onPress: onMissions, testID: "space-missions" }] : []),
                  ...(onBack ? [{ text: "Exit to SaliHub", onPress: onBack, testID: "space-exit" }] : []),
                ]}
                sound={spaceSound}
                onWarmSound={warmEngine}
                haptics={{ on: prefs.haptics, onChange: (v) => savePrefs({ ...prefs, haptics: v }) }}
                steering={{
                  mode: tiltMode ? "tilt" : "touch",
                  touchA11y: "Steer with the pad",
                  onMode: (m) => {
                    if (m === prefs.mode) return;
                    hapticSelection();
                    setTiltNote(null);
                    setNeutral(null);
                    if (m === "touch") setStick(0, 0);
                    savePrefs({ ...prefs, mode: m });
                    if (m === "tilt") setUserPaused(false);
                  },
                }}
              >
                {tiltMode ? (
                  <>
                    <SetLabel ff={ff}>TILT SENSITIVITY</SetLabel>
                    <StepScale value={prefs.sens} ff={ff} testID="space-sens" onChange={(v) => savePrefs({ ...prefs, sens: v })} />
                    <MenuButton
                      text="Recalibrate tilt"
                      ff={ff}
                      testID="space-recal"
                      style={{ height: 40, marginTop: 4 }}
                      onPress={() => {
                        hapticSelection();
                        setUserPaused(false);
                        setNeutral(null);
                        startCalibration();
                      }}
                    />
                  </>
                ) : null}
              </PauseMenu>
            ) : null}
          </View>
        </KitProvider>
      </MGCContext.Provider>
    );
  },
);

// ---------------------------------------------------------------- styles
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.navy, overflow: "hidden" },
  lockText: { color: K.onAmber, fontSize: 11, letterSpacing: 1, textAlign: "center", lineHeight: 13 },
});
