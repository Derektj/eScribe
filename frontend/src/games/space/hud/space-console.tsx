// SPACE — the landscape console: HUD, controls and pause.
// -----------------------------------------------------------------
// Takes the place of the shared MGC console for Space only. It
// produces the same control snapshot (pitch, bank, throttle,
// direction, level, paused) through the same context and ref, so the
// game's logic, 12 levels, scoring and lives are untouched.
//
// Layout (landscape, inside the safe areas):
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

import Feather from "@react-native-vector-icons/feather";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFonts } from "expo-font";
import { DeviceMotion } from "expo-sensors";
import * as ScreenOrientation from "expo-screen-orientation";
import { LinearGradient } from "expo-linear-gradient";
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
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Path, Rect } from "react-native-svg";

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
import { sendAction, setStick, useSpaceTelemetry } from "./bus";
import { engineThrottle, startEngine, stopEngine } from "./engine-sound";

type HudState = { score: number; lives: number };
/** The game reports its score every frame: only re-render on a change. */
function mergeHud(prev: HudState, p: Partial<HudState>): HudState {
  const next = { ...prev, ...p };
  return next.score === prev.score && next.lives === prev.lives ? prev : next;
}

// ---------------------------------------------------------------- tokens
const C = {
  navy: "#070B24",
  panel: "rgba(13,20,64,0.66)",
  panelSolid: "#0E143C",
  line: "rgba(168,151,255,0.24)",
  ink: "#E9ECFF",
  mute: "#8F97C9",
  violet: "#7B61FF",
  violetSoft: "#A897FF",
  amber: "#FFB547",
  red: "#FF5A6E",
  green: "#4BE0A8",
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

class SensCtl {
  width = 140;
  value = 0.5;
  onValue: (v: number) => void = () => {};
  sync(width: number, value: number, onValue: (v: number) => void) {
    this.width = width;
    this.value = value;
    this.onValue = onValue;
  }
  private start = 0;
  pan: PanResponderInstance = PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => {
      this.start = this.value;
    },
    onPanResponderMove: (_e, g) => this.onValue(this.start + g.dx / this.width),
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
    const [fontsLoaded, fontErr] = useFonts(FONT_FILES);
    const fontsOk = fontsLoaded || fontErr != null;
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
      });
      return () => {
        sub?.remove();
        setStick(0, 0);
      };
    }, [tiltMode, neutral, paused, prefs.sens]);

    // ---- touch pad
    const PAD = Math.max(112, Math.min(150, H * 0.34));
    const [pad] = useState(() => new PadCtl());
    const [knob] = useState(() => new Animated.ValueXY({ x: 0, y: 0 }));
    useEffect(() => {
      const R = PAD / 2;
      const travel = R - 26;
      const onMove = (x: number, y: number) => {
        const d = Math.hypot(x, y);
        const k = d > travel ? travel / d : 1;
        const kx = x * k;
        const ky = y * k;
        knob.setValue({ x: kx, y: ky });
        setStick(-ky / travel, kx / travel);
      };
      const onRelease = (moved: boolean) => {
        if (!moved) {
          // A tap: LEVEL (wings level, nose level).
          hapticSelection();
          Animated.spring(knob, {
            toValue: { x: 0, y: 0 },
            useNativeDriver: false,
            friction: 7,
          }).start();
          setStick(0, 0);
          return;
        }
        // Let go: the stick recentres and the rocket glides to a stop
        // where it is, like any analog stick.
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
    const TH_H = Math.max(140, Math.min(210, H * 0.46));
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

    // ---- sensitivity slider (pause)
    const [sensCtl] = useState(() => new SensCtl());
    useEffect(() => {
      sensCtl.sync(140, prefs.sens, (v) => {
        const n = Math.round(Math.max(0, Math.min(1, v)) * 20) / 20;
        if (n !== prefs.sens) savePrefs({ ...prefs, sens: n });
      });
    }, [sensCtl, prefs]);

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

    // ---- layout
    const padL = Math.max(16, insets.left + 8);
    const padR = Math.max(16, insets.right + 8);
    const padT = Math.max(10, insets.top + 6);
    const padB = Math.max(10, insets.bottom + 6);
    const label = levelLabel
      ? levelLabel(level)
      : `LEVEL ${level} / ${TOTAL_LEVELS}`;
    const ff = (f: string) =>
      fontsOk ? { fontFamily: f } : { fontWeight: "700" as const };
    const thrPct = Math.round(throttle * 100);

    return (
      <MGCContext.Provider value={ctx}>
        <View style={styles.root}>
          {/* the game, full bleed */}
          <View style={StyleSheet.absoluteFill}>{children}</View>

          {/* damage edge */}
          <Animated.View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, styles.hitEdge, { opacity: hit }]}
          />

          {!entering && !portrait ? (
            <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
              {/* top left */}
              <View style={[styles.tl, { left: padL, top: padT }]}>
                <Pressable
                  onPress={() => {
                    hapticSelection();
                    setUserPaused(true);
                  }}
                  style={styles.round44}
                  accessibilityRole="button"
                  accessibilityLabel="Pause"
                  testID="space-pause"
                  hitSlop={6}
                >
                  <Svg width={14} height={14}>
                    <Rect
                      x={2}
                      y={1}
                      width={3.6}
                      height={12}
                      rx={1.4}
                      fill={C.ink}
                    />
                    <Rect
                      x={8.4}
                      y={1}
                      width={3.6}
                      height={12}
                      rx={1.4}
                      fill={C.ink}
                    />
                  </Svg>
                </Pressable>
                <View style={{ gap: 6 }}>
                  <Text
                    allowFontScaling={false}
                    style={[styles.lvl, ff(F.bold)]}
                  >
                    {label}
                  </Text>
                  <View style={styles.bar}>
                    <View
                      style={[
                        styles.barFill,
                        { width: `${Math.round(tele.progress * 100)}%` },
                      ]}
                    />
                  </View>
                </View>
              </View>

              {/* top centre: mission line */}
              {tele.line ? (
                <View
                  pointerEvents="none"
                  style={[styles.tc, { top: padT + 2 }]}
                >
                  <View style={styles.chip}>
                    <Text
                      allowFontScaling={false}
                      style={[styles.chipText, ff(F.med)]}
                    >
                      {tele.line}
                    </Text>
                    {tele.secs != null ? (
                      <Text
                        allowFontScaling={false}
                        style={[
                          styles.chipSecs,
                          ff(F.bold),
                          { color: tele.urgent ? C.amber : C.violetSoft },
                        ]}
                      >
                        {tele.secs}s
                      </Text>
                    ) : null}
                  </View>
                </View>
              ) : null}

              {/* top right: score + lives */}
              <View
                pointerEvents="none"
                style={[styles.tr, { right: padR, top: padT + 8 }]}
              >
                <Text
                  allowFontScaling={false}
                  style={[styles.scoreLabel, ff(F.med)]}
                >
                  SCORE{" "}
                  <Text style={[styles.scoreVal, ff(F.bold)]}>
                    {hud.score.toLocaleString()}
                  </Text>
                </Text>
                <View style={styles.hearts}>
                  {[0, 1, 2].map((i) => (
                    <Svg key={i} width={16} height={15} viewBox="0 0 24 22">
                      <Path
                        d="M12 21 C5 15 1 11 1 6.5 1 3.4 3.5 1 6.6 1 8.8 1 10.8 2.2 12 4 13.2 2.2 15.2 1 17.4 1 20.5 1 23 3.4 23 6.5 23 11 19 15 12 21Z"
                        fill={i < hud.lives ? C.red : "rgba(255,255,255,0.16)"}
                      />
                    </Svg>
                  ))}
                </View>
              </View>

              {/* bottom left: pad or tilt badge */}
              {tiltMode ? (
                <View
                  pointerEvents="none"
                  style={[
                    styles.tiltBadge,
                    { left: padL + 6, bottom: padB + 6 },
                  ]}
                >
                  <View style={styles.tiltRing}>
                    <View
                      style={[
                        styles.tiltDot,
                        {
                          transform: [
                            { translateX: bank * 30 },
                            { translateY: -pitch * 30 },
                          ],
                        },
                      ]}
                    />
                  </View>
                  <Text
                    allowFontScaling={false}
                    style={[styles.tiltText, ff(F.semi)]}
                  >
                    TILT{"\n"}STEERING
                  </Text>
                </View>
              ) : (
                <View
                  {...pad.pan.panHandlers}
                  style={[
                    styles.pad,
                    {
                      left: padL + 4,
                      bottom: padB + 4,
                      width: PAD,
                      height: PAD,
                      borderRadius: PAD / 2,
                    },
                  ]}
                  testID="space-pad"
                  accessibilityLabel="Steering pad. Drag to pitch and bank. Tap the middle to level."
                >
                  <Svg width={PAD} height={PAD} pointerEvents="none">
                    <Circle
                      cx={PAD / 2}
                      cy={PAD / 2}
                      r={PAD / 2 - 26}
                      stroke={C.line}
                      strokeWidth={1}
                      strokeDasharray="3 5"
                      fill="none"
                    />
                    {[
                      `M${PAD / 2 - 5} 16 L${PAD / 2} 10 L${PAD / 2 + 5} 16`,
                      `M${PAD / 2 - 5} ${PAD - 16} L${PAD / 2} ${PAD - 10} L${PAD / 2 + 5} ${PAD - 16}`,
                      `M16 ${PAD / 2 - 5} L10 ${PAD / 2} L16 ${PAD / 2 + 5}`,
                      `M${PAD - 16} ${PAD / 2 - 5} L${PAD - 10} ${PAD / 2} L${PAD - 16} ${PAD / 2 + 5}`,
                    ].map((d, i) => (
                      <Path
                        key={i}
                        d={d}
                        stroke={C.violetSoft}
                        strokeWidth={2}
                        fill="none"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        opacity={0.8}
                      />
                    ))}
                  </Svg>
                  <Animated.View
                    pointerEvents="none"
                    style={[
                      styles.knob,
                      {
                        left: PAD / 2 - 26,
                        top: PAD / 2 - 26,
                        transform: knob.getTranslateTransform(),
                      },
                    ]}
                  >
                    <Text
                      allowFontScaling={false}
                      style={[styles.knobText, ff(F.bold)]}
                    >
                      LEVEL
                    </Text>
                  </Animated.View>
                </View>
              )}

              {/* bottom centre: altitude + O2 */}
              <View
                pointerEvents="none"
                style={[styles.bc, { bottom: padB + 4 }]}
              >
                <Text
                  allowFontScaling={false}
                  style={[styles.gLabel, ff(F.med)]}
                >
                  ALT{" "}
                  <Text style={[styles.gVal, ff(F.bold)]}>{tele.alt} km</Text>
                </Text>
                <View style={styles.o2Row}>
                  <Text
                    allowFontScaling={false}
                    style={[styles.gLabel, ff(F.med)]}
                  >
                    O₂
                  </Text>
                  <View style={styles.o2Bar}>
                    <View
                      style={{
                        height: "100%",
                        width: `${Math.round(tele.o2 * 100)}%`,
                        borderRadius: 3,
                        backgroundColor:
                          tele.o2 < 0.35
                            ? C.red
                            : tele.o2 < 0.6
                              ? C.amber
                              : C.green,
                      }}
                    />
                  </View>
                  <Text
                    allowFontScaling={false}
                    style={[styles.gVal, ff(F.bold)]}
                  >
                    {Math.round(tele.o2 * 100)}%
                  </Text>
                </View>
              </View>

              {/* right: throttle */}
              <Text
                allowFontScaling={false}
                style={[
                  styles.thrLabel,
                  ff(F.semi),
                  { right: padR + 4, bottom: padB + 8 + TH_H + 6 },
                ]}
              >
                THROTTLE
              </Text>
              <View
                {...thr.pan.panHandlers}
                style={[
                  styles.thr,
                  { right: padR + 4, bottom: padB + 4, height: TH_H },
                ]}
                testID="space-throttle"
                accessibilityRole="adjustable"
                accessibilityLabel={`Throttle ${thrPct} percent`}
              >
                <LinearGradient
                  colors={[C.violetSoft, C.violet]}
                  style={[styles.thrFill, { height: `${thrPct}%` }]}
                />
                {floor > 0 ? (
                  <View
                    pointerEvents="none"
                    style={[
                      styles.floorTick,
                      { bottom: `${Math.round(floor * 100)}%` },
                    ]}
                  />
                ) : null}
                <View
                  pointerEvents="none"
                  style={[
                    styles.thrThumb,
                    {
                      bottom: Math.max(
                        0,
                        Math.min(TH_H - 44, throttle * TH_H - 22),
                      ),
                    },
                  ]}
                >
                  <Text
                    allowFontScaling={false}
                    style={[styles.thrNum, ff(F.bold)]}
                  >
                    {thrPct}
                  </Text>
                </View>
              </View>

              {/* Reverse */}
              <Pressable
                onPress={() => {
                  hapticSelection();
                  setDirection((d) =>
                    d === "reverse" ? "forward" : "reverse",
                  );
                }}
                style={[
                  styles.rev,
                  { right: padR + 4 + 56 + 12, bottom: padB + 4 },
                  direction === "reverse" && styles.revOn,
                ]}
                accessibilityRole="button"
                accessibilityLabel={
                  direction === "reverse" ? "Reverse on" : "Reverse"
                }
                testID="space-reverse"
              >
                <Text
                  allowFontScaling={false}
                  style={[
                    styles.revText,
                    ff(F.bold),
                    direction === "reverse" && { color: C.navy },
                  ]}
                >
                  REV
                </Text>
              </Pressable>

              {/* Lock Earth (only when it can be used) */}
              {tele.lockOpen ? (
                <View
                  style={[
                    styles.lockWrap,
                    {
                      right: padR + 4 + 56 + 12 - 12,
                      bottom: padB + 4 + 44 + 14,
                    },
                  ]}
                  pointerEvents="box-none"
                >
                  <Animated.View
                    pointerEvents="none"
                    style={[
                      styles.lockRing,
                      {
                        opacity: pulse.interpolate({
                          inputRange: [0, 1],
                          outputRange: [0.7, 0],
                        }),
                        transform: [
                          {
                            scale: pulse.interpolate({
                              inputRange: [0, 1],
                              outputRange: [1, 1.35],
                            }),
                          },
                        ],
                      },
                    ]}
                  />
                  <Pressable
                    onPress={() => {
                      haptic("success");
                      sendAction("lockEarth");
                    }}
                    style={styles.lock}
                    accessibilityRole="button"
                    accessibilityLabel="Lock Earth's coordinates"
                    testID="space-lock-earth"
                  >
                    <Text
                      allowFontScaling={false}
                      style={[styles.lockText, ff(F.bold)]}
                    >
                      LOCK{"\n"}EARTH
                    </Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          ) : null}

          {/* ---- overlays ---- */}
          {portrait && !entering ? (
            <View style={[StyleSheet.absoluteFill, styles.cover]}>
              <RotateIcon />
              <Text
                allowFontScaling={false}
                style={[styles.coverTitle, ff(F.bold)]}
              >
                Rotate your phone
              </Text>
              <Text
                allowFontScaling={false}
                style={[styles.coverSub, ff(F.med)]}
              >
                Space flies in landscape. Your game is paused.
              </Text>
            </View>
          ) : choiceOpen && !portrait ? (
            <ChoiceSheet
              ff={ff}
              onPick={(m) => {
                haptic("medium");
                setTiltNote(null);
                setNeutral(null);
                savePrefs({ ...prefs, mode: m });
              }}
            />
          ) : calibrating && !portrait ? (
            <View style={[StyleSheet.absoluteFill, styles.cover]}>
              <Text
                allowFontScaling={false}
                style={[styles.coverTitle, ff(F.bold)]}
              >
                Hold it how you like
              </Text>
              <Text
                allowFontScaling={false}
                style={[styles.coverSub, ff(F.med)]}
              >
                Find a comfy grip. This position becomes level.
              </Text>
              <View style={styles.calRing}>
                <Text
                  allowFontScaling={false}
                  style={[styles.calNum, ff(F.bold)]}
                >
                  {calibCount > 0 ? calibCount : "✓"}
                </Text>
              </View>
              <Text
                allowFontScaling={false}
                style={[styles.coverSub, ff(F.med)]}
              >
                Hold still…
              </Text>
            </View>
          ) : userPaused && !portrait ? (
            <PausePanel
              ff={ff}
              label={label}
              level={level}
              minLevel={minLevel}
              maxLevel={maxLevel}
              prefs={prefs}
              sensPan={sensCtl}
              onResume={() => {
                hapticSelection();
                setUserPaused(false);
              }}
              onRestart={onRestart}
              onMissions={onMissions}
              onExit={onBack}
              onMode={(m) => {
                if (m === prefs.mode) return;
                hapticSelection();
                setTiltNote(null);
                setNeutral(null);
                if (m === "touch") setStick(0, 0);
                savePrefs({ ...prefs, mode: m });
                if (m === "tilt") setUserPaused(false);
              }}
              onRecal={() => {
                hapticSelection();
                setUserPaused(false);
                setNeutral(null);
                startCalibration();
              }}
              onHaptics={(v) => savePrefs({ ...prefs, haptics: v })}
              onLevel={(n) => {
                hapticSelection();
                setLevelState(clampLevel(n));
                setUserPaused(false);
              }}
            />
          ) : null}

          {tiltNote && !paused ? (
            <Pressable
              onPress={() => setTiltNote(null)}
              style={[styles.note, { top: padT + 52 }]}
            >
              <Text
                allowFontScaling={false}
                style={[styles.noteText, ff(F.med)]}
              >
                {tiltNote}
              </Text>
            </Pressable>
          ) : null}
        </View>
      </MGCContext.Provider>
    );
  },
);

// ---------------------------------------------------------------- pieces
type FF = (f: string) => object;

function RotateIcon() {
  const [a] = useState(() => new Animated.Value(0));
  useEffect(() => {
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
  }, [a]);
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

function ChoiceSheet({ ff, onPick }: { ff: FF; onPick: (m: Mode) => void }) {
  const [pick, setPick] = useState<Mode>("touch");
  const card = (m: Mode, title: string, body: string, tag: string) => {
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
        testID={`space-choose-${m}`}
      >
        <View style={styles.cardIcon}>
          {m === "touch" ? (
            <Svg width={26} height={26} viewBox="0 0 26 26">
              <Circle
                cx={13}
                cy={13}
                r={11}
                stroke={C.violetSoft}
                strokeWidth={2}
                fill="none"
              />
              <Circle cx={13} cy={13} r={4} fill={C.violetSoft} />
            </Svg>
          ) : (
            <Svg width={26} height={26} viewBox="0 0 26 26">
              <Rect
                x={4}
                y={7}
                width={18}
                height={11}
                rx={3}
                stroke={C.violetSoft}
                strokeWidth={2}
                fill="none"
                transform="rotate(-14 13 13)"
              />
              <Path
                d="M4 22 Q13 26 22 22"
                stroke={C.violetSoft}
                strokeWidth={2}
                fill="none"
              />
            </Svg>
          )}
        </View>
        <Text allowFontScaling={false} style={[styles.cardTitle, ff(F.bold)]}>
          {title}
        </Text>
        <Text allowFontScaling={false} style={[styles.cardBody, ff(F.med)]}>
          {body}
        </Text>
        <Text allowFontScaling={false} style={[styles.cardTag, ff(F.semi)]}>
          {tag}
        </Text>
      </Pressable>
    );
  };
  return (
    <View style={[StyleSheet.absoluteFill, styles.cover]}>
      <Text
        allowFontScaling={false}
        style={[styles.coverTitle, ff(F.bold), { fontSize: 24 }]}
      >
        How do you want to fly?
      </Text>
      <Text allowFontScaling={false} style={[styles.coverSub, ff(F.med)]}>
        You can change this anytime from Pause.
      </Text>
      <View style={styles.cards}>
        {card(
          "touch",
          "Touch",
          "One pad under your left thumb. Drag to pitch and bank, tap the middle to level.",
          "RECOMMENDED",
        )}
        {card(
          "tilt",
          "Tilt",
          "Tip your phone to steer. Your comfy hold becomes level first.",
          "MOTION SENSOR",
        )}
      </View>
      <Pressable
        onPress={() => onPick(pick)}
        style={styles.primary}
        accessibilityRole="button"
        testID="space-choose-go"
      >
        <Text allowFontScaling={false} style={[styles.primaryText, ff(F.bold)]}>
          {pick === "tilt" ? "Calibrate & launch" : "Let's fly"}
        </Text>
      </Pressable>
    </View>
  );
}

function PausePanel({
  ff,
  label,
  level,
  minLevel,
  maxLevel,
  prefs,
  sensPan,
  onResume,
  onRestart,
  onMissions,
  onExit,
  onMode,
  onRecal,
  onHaptics,
  onLevel,
}: {
  ff: FF;
  label: string;
  level: number;
  minLevel: number;
  maxLevel: number;
  prefs: Prefs;
  sensPan: SensCtl;
  onResume: () => void;
  onRestart?: () => void;
  onMissions?: () => void;
  onExit?: () => void;
  onMode: (m: Mode) => void;
  onRecal: () => void;
  onHaptics: (v: boolean) => void;
  onLevel: (n: number) => void;
}) {
  const tilt = prefs.mode === "tilt";
  const SENS_W = 140;
  const seg = (on: boolean, text: string, press: () => void, id: string) => (
    <Pressable
      onPress={press}
      style={[styles.segBtn, on && styles.segOn]}
      testID={id}
    >
      <Text
        allowFontScaling={false}
        style={[styles.segText, ff(F.semi), on && { color: "#fff" }]}
      >
        {text}
      </Text>
    </Pressable>
  );
  return (
    <View style={[StyleSheet.absoluteFill, styles.dim]}>
      {/* Tapping anywhere outside the panel resumes. */}
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={onResume}
        accessibilityLabel="Close pause menu"
        testID="space-pause-scrim"
      />
      <View style={styles.panel}>
        <Pressable
          onPress={onResume}
          hitSlop={10}
          style={styles.closeX}
          accessibilityRole="button"
          accessibilityLabel="Close"
          testID="space-pause-close"
        >
          <Feather name="x" size={18} color="rgba(255,255,255,0.8)" />
        </Pressable>
        <Text
          allowFontScaling={false}
          style={[styles.panelEyebrow, ff(F.semi)]}
        >
          PAUSED · {label}
        </Text>
        <View style={styles.panelCols}>
          <View style={styles.col}>
            <Pressable
              onPress={onResume}
              style={[styles.big, styles.bigP]}
              testID="space-resume"
            >
              <Text
                allowFontScaling={false}
                style={[styles.bigText, ff(F.bold)]}
              >
                Resume
              </Text>
            </Pressable>
            {onRestart ? (
              <Pressable onPress={onRestart} style={styles.big}>
                <Text
                  allowFontScaling={false}
                  style={[styles.bigText, ff(F.semi)]}
                >
                  Restart mission
                </Text>
              </Pressable>
            ) : null}
            {onMissions ? (
              <Pressable onPress={onMissions} style={styles.big}>
                <Text
                  allowFontScaling={false}
                  style={[styles.bigText, ff(F.semi)]}
                >
                  Mission select
                </Text>
              </Pressable>
            ) : null}
            {onExit ? (
              <Pressable
                onPress={onExit}
                style={styles.big}
                testID="space-exit"
              >
                <Text
                  allowFontScaling={false}
                  style={[styles.bigText, ff(F.semi)]}
                >
                  Exit to Space
                </Text>
              </Pressable>
            ) : null}
          </View>
          <View style={styles.col}>
            <View style={styles.row}>
              <Text
                allowFontScaling={false}
                style={[styles.rowText, ff(F.med)]}
              >
                Controls
              </Text>
              <View style={styles.seg}>
                {seg(!tilt, "Touch", () => onMode("touch"), "space-mode-touch")}
                {seg(tilt, "Tilt", () => onMode("tilt"), "space-mode-tilt")}
              </View>
            </View>
            {tilt ? (
              <>
                <View style={styles.row}>
                  <Text
                    allowFontScaling={false}
                    style={[styles.rowText, ff(F.med)]}
                  >
                    Sensitivity
                  </Text>
                  <View
                    {...sensPan.pan.panHandlers}
                    style={{
                      width: SENS_W,
                      height: 44,
                      justifyContent: "center",
                    }}
                  >
                    <View style={styles.sensTrack} pointerEvents="none">
                      <View
                        style={[
                          styles.sensFill,
                          { width: `${prefs.sens * 100}%` },
                        ]}
                      />
                    </View>
                    <View
                      pointerEvents="none"
                      style={[
                        styles.sensThumb,
                        { left: prefs.sens * SENS_W - 10 },
                      ]}
                    />
                  </View>
                </View>
                <Pressable
                  onPress={onRecal}
                  style={styles.row}
                  testID="space-recal"
                >
                  <Text
                    allowFontScaling={false}
                    style={[styles.rowText, ff(F.med)]}
                  >
                    Recalibrate tilt
                  </Text>
                  <Text
                    allowFontScaling={false}
                    style={[
                      styles.rowText,
                      ff(F.bold),
                      { color: C.violetSoft },
                    ]}
                  >
                    ↻
                  </Text>
                </Pressable>
              </>
            ) : null}
            <View style={styles.row}>
              <Text
                allowFontScaling={false}
                style={[styles.rowText, ff(F.med)]}
              >
                Haptics
              </Text>
              <View style={styles.seg}>
                {seg(
                  prefs.haptics,
                  "On",
                  () => onHaptics(true),
                  "space-hap-on",
                )}
                {seg(
                  !prefs.haptics,
                  "Off",
                  () => onHaptics(false),
                  "space-hap-off",
                )}
              </View>
            </View>
          </View>
        </View>
        <Text
          allowFontScaling={false}
          style={[styles.panelEyebrow, ff(F.semi), { marginTop: 4 }]}
        >
          LEVELS
        </Text>
        <View style={styles.levels}>
          {Array.from({ length: TOTAL_LEVELS }, (_, i) => i + 1).map((n) => {
            const ok = n >= minLevel && n <= maxLevel;
            const cur = n === level;
            return (
              <Pressable
                key={n}
                disabled={!ok || cur}
                onPress={() => onLevel(n)}
                style={[
                  styles.lvlChip,
                  cur && styles.lvlCur,
                  !ok && { opacity: 0.3 },
                ]}
                testID={`space-level-${n}`}
              >
                <Text
                  allowFontScaling={false}
                  style={[styles.lvlChipText, ff(F.semi)]}
                >
                  {n}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

// ---------------------------------------------------------------- styles
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.navy, overflow: "hidden" },
  hitEdge: {
    borderWidth: 18,
    borderColor: "rgba(255,90,110,0.45)",
    borderRadius: 24,
  },
  tl: {
    position: "absolute",
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  round44: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: C.panel,
    borderWidth: 1,
    borderColor: C.line,
    alignItems: "center",
    justifyContent: "center",
  },
  lvl: { color: C.ink, fontSize: 12, letterSpacing: 1.6 },
  bar: {
    width: 120,
    height: 5,
    borderRadius: 3,
    backgroundColor: "rgba(255,255,255,0.12)",
    overflow: "hidden",
  },
  barFill: { height: "100%", backgroundColor: C.violetSoft, borderRadius: 3 },
  tc: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    height: 38,
    borderRadius: 19,
    backgroundColor: C.panel,
    borderWidth: 1,
    borderColor: C.line,
    maxWidth: 380,
  },
  chipText: { color: C.ink, fontSize: 13 },
  chipSecs: { fontSize: 13, fontVariant: ["tabular-nums"] },
  tr: {
    position: "absolute",
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
  },
  scoreLabel: { color: C.mute, fontSize: 11, letterSpacing: 1.6 },
  scoreVal: {
    color: "#fff",
    fontSize: 18,
    letterSpacing: 0,
    fontVariant: ["tabular-nums"],
  },
  hearts: { flexDirection: "row", gap: 4 },
  pad: {
    position: "absolute",
    backgroundColor: "rgba(13,20,64,0.5)",
    borderWidth: 1,
    borderColor: C.line,
  },
  knob: {
    position: "absolute",
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: "rgba(123,97,255,0.32)",
    borderWidth: 1.5,
    borderColor: C.violetSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  knobText: { color: C.ink, fontSize: 9, letterSpacing: 1 },
  tiltBadge: {
    position: "absolute",
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  tiltRing: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: C.line,
    alignItems: "center",
    justifyContent: "center",
  },
  tiltDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: C.violetSoft,
    shadowColor: C.violet,
    shadowOpacity: 0.9,
    shadowRadius: 8,
  },
  tiltText: { color: C.mute, fontSize: 10, letterSpacing: 1.6 },
  bc: {
    position: "absolute",
    left: 0,
    right: 0,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 20,
  },
  gLabel: { color: C.mute, fontSize: 11, letterSpacing: 1.4 },
  gVal: {
    color: "#fff",
    fontSize: 13,
    letterSpacing: 0,
    fontVariant: ["tabular-nums"],
  },
  o2Row: { flexDirection: "row", alignItems: "center", gap: 8 },
  o2Bar: {
    width: 64,
    height: 6,
    borderRadius: 3,
    backgroundColor: "rgba(255,255,255,0.12)",
    overflow: "hidden",
  },
  thrLabel: {
    position: "absolute",
    width: 56,
    textAlign: "center",
    color: C.mute,
    fontSize: 9,
    letterSpacing: 1.6,
  },
  thr: {
    position: "absolute",
    width: 56,
    borderRadius: 28,
    backgroundColor: "rgba(13,20,64,0.6)",
    borderWidth: 1,
    borderColor: C.line,
    overflow: "hidden",
  },
  thrFill: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    opacity: 0.85,
  },
  floorTick: {
    position: "absolute",
    left: 6,
    right: 6,
    height: 2,
    backgroundColor: C.amber,
    borderRadius: 1,
  },
  thrThumb: {
    position: "absolute",
    left: 6,
    right: 6,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOpacity: 0.35,
    shadowRadius: 8,
  },
  thrNum: { color: C.navy, fontSize: 13 },
  rev: {
    position: "absolute",
    width: 56,
    height: 44,
    borderRadius: 14,
    backgroundColor: C.panel,
    borderWidth: 1,
    borderColor: C.line,
    alignItems: "center",
    justifyContent: "center",
  },
  revOn: { backgroundColor: C.violetSoft, borderColor: C.violetSoft },
  revText: { color: C.ink, fontSize: 11, letterSpacing: 1.4 },
  lockWrap: {
    position: "absolute",
    width: 80,
    height: 80,
    alignItems: "center",
    justifyContent: "center",
  },
  lockRing: {
    position: "absolute",
    width: 80,
    height: 80,
    borderRadius: 40,
    borderWidth: 2,
    borderColor: C.amber,
  },
  lock: {
    width: 78,
    height: 78,
    borderRadius: 39,
    borderWidth: 2,
    borderColor: C.amber,
    backgroundColor: "rgba(255,181,71,0.18)",
    alignItems: "center",
    justifyContent: "center",
  },
  lockText: {
    color: C.amber,
    fontSize: 11,
    letterSpacing: 1.2,
    textAlign: "center",
    lineHeight: 14,
  },
  cover: {
    backgroundColor: "rgba(7,11,36,0.92)",
    alignItems: "center",
    justifyContent: "center",
    gap: 14,
    zIndex: 80,
    elevation: 80,
  },
  coverTitle: { color: C.ink, fontSize: 21 },
  coverSub: { color: C.mute, fontSize: 13 },
  phoneIcon: {
    width: 40,
    height: 70,
    borderRadius: 9,
    borderWidth: 3,
    borderColor: C.violetSoft,
  },
  calRing: {
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 2,
    borderColor: C.violetSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  calNum: { color: "#fff", fontSize: 40 },
  cards: { flexDirection: "row", gap: 16 },
  card: {
    width: 220,
    borderRadius: 22,
    padding: 18,
    gap: 8,
    backgroundColor: C.panel,
    borderWidth: 1.5,
    borderColor: C.line,
  },
  cardOn: {
    borderColor: C.violetSoft,
    backgroundColor: "rgba(123,97,255,0.18)",
  },
  cardIcon: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: "rgba(123,97,255,0.2)",
    alignItems: "center",
    justifyContent: "center",
  },
  cardTitle: { color: C.ink, fontSize: 17 },
  cardBody: { color: C.mute, fontSize: 12, lineHeight: 17 },
  cardTag: { color: C.violetSoft, fontSize: 10, letterSpacing: 1.8 },
  primary: {
    minWidth: 200,
    height: 48,
    borderRadius: 24,
    paddingHorizontal: 28,
    backgroundColor: C.violet,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryText: { color: "#fff", fontSize: 15 },
  dim: {
    backgroundColor: "rgba(5,8,28,0.66)",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 80,
    elevation: 80,
  },
  closeX: {
    position: "absolute",
    top: 10,
    right: 10,
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.08)",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.18)",
    zIndex: 2,
  },
  panel: {
    width: 560,
    maxWidth: "92%",
    borderRadius: 24,
    padding: 16,
    paddingHorizontal: 20,
    gap: 10,
    backgroundColor: "rgba(14,20,60,0.95)",
    borderWidth: 1,
    borderColor: C.line,
  },
  panelEyebrow: { color: C.mute, fontSize: 11, letterSpacing: 2.2 },
  panelCols: { flexDirection: "row", gap: 14 },
  col: { flex: 1, gap: 6 },
  big: {
    minHeight: 44,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.06)",
  },
  bigP: { backgroundColor: C.violet },
  bigText: { color: "#fff", fontSize: 14 },
  row: {
    minHeight: 44,
    borderRadius: 14,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "rgba(255,255,255,0.04)",
  },
  rowText: { color: C.ink, fontSize: 13 },
  seg: {
    flexDirection: "row",
    backgroundColor: "rgba(255,255,255,0.06)",
    borderRadius: 999,
    padding: 3,
  },
  segBtn: {
    minWidth: 52,
    height: 32,
    paddingHorizontal: 10,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  segOn: { backgroundColor: C.violet },
  segText: { color: C.mute, fontSize: 12 },
  sensTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.15)",
    overflow: "hidden",
  },
  sensFill: { height: "100%", backgroundColor: C.violetSoft },
  sensThumb: {
    position: "absolute",
    top: 12,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: "#fff",
  },
  levels: { flexDirection: "row", gap: 5 },
  lvlChip: {
    flex: 1,
    height: 34,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.06)",
  },
  lvlCur: { backgroundColor: C.violet },
  lvlChipText: { color: "#fff", fontSize: 12 },
  note: {
    position: "absolute",
    alignSelf: "center",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: "rgba(255,181,71,0.16)",
    borderWidth: 1,
    borderColor: "rgba(255,181,71,0.45)",
  },
  noteText: { color: C.amber, fontSize: 12 },
});
