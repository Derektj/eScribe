// LAND — the landscape race console: HUD, wheel, pedals and pause.
// -----------------------------------------------------------------
// Takes the place of the shared MGC console for Land only, the same
// way SpaceConsole does for Space: it provides the same context and
// ref (setHud / setLevel), so the race logic, 12 levels, scoring and
// lives are untouched. Driver input goes to the game through
// ./bus (wheel, pedals, boost), outside React, so steering is smooth.
//
// Layout (landscape, inside the safe areas, cream shell):
//   top        pause · level + progress · checkpoint · score + lives
//   left       F1 steering wheel (drag to turn, springs back)
//              Tilt: a tilt gauge instead of the wheel
//   centre     the race, full screen like Space (only a
//              small speed / gear / fuel readout at its foot)
//   right      Horn + Boost above, Brake + tall Gas pedal below
//
// Before the first race: "How do you want to drive?" (Touch / Tilt),
// remembered. Tilt asks motion permission on that tap, then
// calibrates the player's hold as straight ahead. Pause holds the
// rest: controls, sensitivity, recalibrate, camera, haptics, restart
// and exit. Portrait pauses the race and asks to rotate.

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
import Svg, {
  Circle,
  G,
  Line,
  Path,
  Rect,
  Text as SvgText,
} from "react-native-svg";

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
import { f1Cue, startF1, stopF1, warmF1 } from "./f1-sound";
import { LandTiltFilter } from "./tilt-feel";

type HudState = { score: number; lives: number };
function mergeHud(prev: HudState, p: Partial<HudState>): HudState {
  const next = { ...prev, ...p };
  return next.score === prev.score && next.lives === prev.lives ? prev : next;
}

// ---------------------------------------------------------------- tokens
export const C = {
  cream: "#F3ECDF",
  paper: "#FBF7F0",
  ink: "#2B2522",
  inkSoft: "#5A4E47",
  mute: "#8C8075",
  line: "rgba(43,37,34,0.13)",
  rust: "#A44D33",
  rustDeep: "#82391F",
  rustTint: "rgba(164,77,51,0.12)",
  graphite: "#25211F",
  steel: "#3B3532",
  amber: "#E2A13A",
  red: "#C8452F",
  green: "#3E8E5A",
  led: { g: "#4BD37B", r: "#F0503C", b: "#4AA3FF", off: "#3A3431" },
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
    const [fontsLoaded, fontErr] = useFonts(FONT_FILES);
    const fontsOk = fontsLoaded || fontErr != null;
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
    const racing = prefsLoaded && !paused && hud.lives > 0;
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

    // ---- layout
    const padL = Math.max(12, insets.left + 6);
    const padR = Math.max(12, insets.right + 6);
    const padT = Math.max(8, insets.top + 4);
    const padB = Math.max(8, insets.bottom + 4);
    const TB = 48; // top bar
    const GAP = 10;
    const colH = H - padT - TB - GAP - padB;
    const LC = Math.round(Math.max(150, Math.min(250, H * 0.48)));
    const RC = Math.round(Math.max(146, Math.min(210, H * 0.41)));
    const winT = padT + TB + GAP;
    const wheelD = Math.round(Math.min(LC - 4, colH * 0.86, 220));
    const gasH = Math.round(Math.max(120, Math.min(colH * 0.6, 200)));
    const gasW = Math.round(Math.max(56, Math.min(RC * 0.42, 74)));
    const brakeW = Math.round(gasW * 1.12);
    const brakeH = Math.round(gasH * 0.66);
    const btnD = Math.round(Math.max(48, Math.min(60, colH * 0.2)));

    const label = levelLabel
      ? levelLabel(level)
      : `LAND · ${level} / ${TOTAL_LEVELS}`;
    const ff = (f: string) =>
      fontsOk ? { fontFamily: f } : { fontWeight: "700" as const };
    const showHud = !entering && !portrait;

    return (
      <MGCContext.Provider value={ctx}>
        <View style={styles.root}>
          {/* ---- the race, full screen (HUD floats over it) */}
          <View
            style={StyleSheet.absoluteFill}
          >
            <View style={StyleSheet.absoluteFill}>{children}</View>
            <Animated.View
              pointerEvents="none"
              style={[StyleSheet.absoluteFill, styles.hitEdge, { opacity: hit }]}
            />
            {showHud && !tele.cockpit ? (
              <View pointerEvents="none" style={styles.readWrap}>
                <View style={styles.read}>
                  {tele.pos ? (
                    <>
                      <Text allowFontScaling={false} style={[styles.readPos, ff(F.bold)]}>
                        {tele.pos.split(" / ")[0]}
                      </Text>
                      <Text allowFontScaling={false} style={[styles.readUnit, ff(F.med)]}>
                        / {tele.pos.split(" / ")[1]}
                      </Text>
                      <View style={styles.readDot} />
                    </>
                  ) : null}
                  <Text allowFontScaling={false} style={[styles.readBig, ff(F.bold)]}>
                    {Math.abs(tele.kmh)}
                  </Text>
                  <Text allowFontScaling={false} style={[styles.readUnit, ff(F.med)]}>
                    km/h
                  </Text>
                  <View style={styles.readDot} />
                  <Text allowFontScaling={false} style={[styles.readUnit, ff(F.semi)]}>
                    {tele.reversing ? "R" : tele.gear <= 0 ? "N" : `G${tele.gear}`}
                  </Text>
                  <View style={styles.readDot} />
                  <Text allowFontScaling={false} style={[styles.readUnit, ff(F.med)]}>
                    Fuel {Math.round(tele.fuel * 100)}%
                  </Text>
                  <View style={styles.readDot} />
                  <Text allowFontScaling={false} style={[styles.readUnit, ff(F.med)]}>
                    Car
                  </Text>
                  <View style={styles.dmgTrack}>
                    <View
                      style={[
                        styles.dmgFill,
                        {
                          width: `${Math.round((1 - tele.damage) * 100)}%`,
                          backgroundColor:
                            tele.damage >= 0.65
                              ? "#EF4444"
                              : tele.damage >= 0.35
                                ? "#F59E0B"
                                : "#4ADE80",
                        },
                      ]}
                    />
                  </View>
                </View>
              </View>
            ) : null}
          </View>

          {/* ---- top bar */}
          {showHud ? (
            <View
              style={[
                styles.top,
                { left: padL, right: padR, top: padT, height: TB },
              ]}
            >
              <Pressable
                onPress={() => {
                  hapticSelection();
                  setUserPaused(true);
                }}
                style={styles.round44}
                accessibilityRole="button"
                accessibilityLabel="Pause"
                testID="land-pause"
                hitSlop={6}
              >
                <Svg width={14} height={14}>
                  <Rect x={2} y={1} width={3.6} height={12} rx={1.4} fill={C.ink} />
                  <Rect x={8.4} y={1} width={3.6} height={12} rx={1.4} fill={C.ink} />
                </Svg>
              </Pressable>
              <View style={styles.lvlCard}>
                <Text allowFontScaling={false} numberOfLines={1} style={[styles.lvl, ff(F.bold)]}>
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
              <View style={styles.objWrap} pointerEvents="none">
                {tele.line ? (
                  <View style={styles.obj}>
                    <Text allowFontScaling={false} numberOfLines={1} style={[styles.objText, ff(F.med)]}>
                      {W < 720 && tele.dist != null ? "Checkpoint" : tele.line}
                    </Text>
                    {tele.dist != null ? (
                      <Text allowFontScaling={false} style={[styles.objVal, ff(F.bold)]}>
                        {tele.dist} m
                      </Text>
                    ) : tele.secs != null ? (
                      <Text allowFontScaling={false} style={[styles.objVal, ff(F.bold)]}>
                        {tele.secs}s
                      </Text>
                    ) : null}
                    {tele.lap && W >= 720 ? (
                      <Text allowFontScaling={false} style={[styles.objLap, ff(F.semi)]}>
                        {tele.lap}
                      </Text>
                    ) : null}
                  </View>
                ) : null}
              </View>
              <View style={styles.scoreCard} pointerEvents="none">
                <Text allowFontScaling={false} style={[styles.scoreLabel, ff(F.semi)]}>
                  SCORE{" "}
                  <Text style={[styles.scoreVal, ff(F.bold)]}>
                    {hud.score.toLocaleString()}
                  </Text>
                </Text>
                <View style={styles.hearts}>
                  {[0, 1, 2].map((i) => (
                    <Svg key={i} width={15} height={14} viewBox="0 0 24 22">
                      <Path
                        d="M12 21 C5 15 1 11 1 6.5 1 3.4 3.5 1 6.6 1 8.8 1 10.8 2.2 12 4 13.2 2.2 15.2 1 17.4 1 20.5 1 23 3.4 23 6.5 23 11 19 15 12 21Z"
                        fill={i < hud.lives ? C.rust : "rgba(43,37,34,0.14)"}
                      />
                    </Svg>
                  ))}
                </View>
              </View>
            </View>
          ) : null}

          {/* ---- left: wheel or tilt gauge */}
          {showHud ? (
            <View
              style={[
                styles.leftCol,
                { left: padL, top: winT, bottom: padB, width: LC },
              ]}
            >
              {tiltMode ? (
                <TiltGauge ff={ff} dial={tiltDial} size={Math.min(LC - 16, 150)} />
              ) : (
                <SteeringWheel
                  rot={rot}
                  size={wheelD}
                  colW={LC}
                  colH={colH}
                  disabled={paused}
                />
              )}
            </View>
          ) : null}

          {/* ---- right: horn, boost, brake, gas */}
          {showHud ? (
            <View
              style={[
                styles.rightCol,
                { right: padR, top: winT, bottom: padB, width: RC },
              ]}
            >
              <View style={styles.btnRow}>
                <RoundButton
                  ff={ff}
                  size={btnD}
                  label="HORN"
                  testID="land-horn"
                  onPress={honk}
                  icon="horn"
                />
                <BoostButton
                  ff={ff}
                  size={btnD + 8}
                  ring={boostRing}
                  state={boostState}
                  enabled={tele.boostable}
                  onPress={fireBoost}
                />
              </View>
              <View style={styles.pedalRow}>
                <Pedal
                  ff={ff}
                  kind="brake"
                  width={brakeW}
                  height={brakeH}
                  label={tele.reversing ? "REV" : "BRAKE"}
                  disabled={paused}
                />
                <Pedal
                  ff={ff}
                  kind="gas"
                  width={gasW}
                  height={gasH}
                  label="GAS"
                  disabled={paused}
                />
              </View>
            </View>
          ) : null}

          {/* ---- overlays */}
          {portrait && !entering ? (
            <View style={[StyleSheet.absoluteFill, styles.cover]}>
              <RotateIcon />
              <Text allowFontScaling={false} style={[styles.coverTitle, ff(F.bold)]}>
                Rotate your phone
              </Text>
              <Text allowFontScaling={false} style={[styles.coverSub, ff(F.med)]}>
                Land races in landscape. Your race is paused.
              </Text>
            </View>
          ) : choiceOpen && !portrait ? (
            <ChoiceSheet
              ff={ff}
              onPick={(m) => {
                haptic("medium");
                void chooseMode(m);
              }}
            />
          ) : calibrating && !portrait ? (
            <View style={[StyleSheet.absoluteFill, styles.cover]}>
              <Text allowFontScaling={false} style={[styles.coverTitle, ff(F.bold)]}>
                Hold it like a wheel
              </Text>
              <Text allowFontScaling={false} style={[styles.coverSub, ff(F.med)]}>
                Find a comfy grip. This position becomes straight ahead.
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
          ) : userPaused && !portrait ? (
            <PausePanel
              ff={ff}
              label={label}
              prefs={prefs}
              cockpit={tele.cockpit}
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
                sendLandAction("camera");
              }}
              onHaptics={(v) => savePrefs({ ...prefs, haptics: v })}
            />
          ) : null}

          {note && !paused ? (
            <Pressable
              onPress={() => setNote(null)}
              style={[styles.note, { top: winT + 8 }]}
            >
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

// ---------------------------------------------------------------- pieces
type FF = (f: string) => object;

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

/** F1 steering wheel: drag anywhere on the left side to turn it.
 *  It follows the thumb around its centre (like a real wheel), up to
 *  LOCK degrees each way, and springs back to centre on release. */
function SteeringWheel({
  rot,
  size,
  colW,
  colH,
  disabled,
}: {
  rot: Animated.Value;
  size: number;
  colW: number;
  colH: number;
  disabled: boolean;
}) {
  // The touch area is the whole column; the wheel sits low in it,
  // under the thumb.
  const cx = colW / 2;
  const cy = colH - size * 0.5 - 6;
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
        style={StyleSheet.absoluteFill}
        testID="land-wheel"
        accessibilityLabel="Steering wheel. Drag around to steer, let go to straighten."
      >
        <Animated.View
          pointerEvents="none"
          style={{
            position: "absolute",
            left: cx - size / 2,
            top: cy - size / 2,
            width: size,
            height: size,
            transform: [
              {
                rotate: rot.interpolate({
                  inputRange: [-180, 180],
                  outputRange: ["-180deg", "180deg"],
                }),
              },
            ],
          }}
        >
          <WheelArt size={size} />
          <ShiftLights size={size} />
        </Animated.View>
      </View>
    </GestureDetector>
  );
}

// The wheel itself: carbon body, two rubber grips with rust
// stitching, a centre display, rotary dials and paddle hints.
function WheelArt({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="12 30 176 140">
      {/* paddles behind */}
      <Rect x={18} y={60} width={26} height={70} rx={8} fill="#57504B" />
      <Rect x={156} y={60} width={26} height={70} rx={8} fill="#57504B" />
      {/* body */}
      <Path
        d="M38 52 Q100 40 162 52 L176 70 Q188 104 176 140 Q170 156 150 160 L128 158 Q100 170 72 158 L50 160 Q30 156 24 140 Q12 104 24 70 Z"
        fill={C.graphite}
      />
      {/* carbon weave hint */}
      {Array.from({ length: 9 }).map((_, i) => (
        <Line
          key={i}
          x1={44 + i * 14}
          y1={56}
          x2={34 + i * 14}
          y2={156}
          stroke="#2F2A27"
          strokeWidth={4}
        />
      ))}
      {/* grips */}
      <Path
        d="M24 70 Q12 104 24 140 Q30 156 50 160 L56 150 Q42 140 40 104 Q42 74 50 62 Z"
        fill="#3D3633"
      />
      <Path
        d="M176 70 Q188 104 176 140 Q170 156 150 160 L144 150 Q158 140 160 104 Q158 74 150 62 Z"
        fill="#3D3633"
      />
      <Path
        d="M31 78 Q22 104 31 134"
        stroke={C.rust}
        strokeWidth={1.6}
        strokeDasharray="3 3"
        fill="none"
      />
      <Path
        d="M169 78 Q178 104 169 134"
        stroke={C.rust}
        strokeWidth={1.6}
        strokeDasharray="3 3"
        fill="none"
      />
      {/* centre display */}
      <Rect x={70} y={74} width={60} height={42} rx={6} fill="#0E1312" stroke="#4A433F" strokeWidth={1.5} />
      {/* rotary dials and buttons */}
      <Circle cx={62} cy={132} r={8} fill="#4A433F" stroke="#1A1716" strokeWidth={2} />
      <Line x1={62} y1={132} x2={62} y2={125} stroke={C.amber} strokeWidth={2} />
      <Circle cx={138} cy={132} r={8} fill="#4A433F" stroke="#1A1716" strokeWidth={2} />
      <Line x1={138} y1={132} x2={143} y2={127} stroke={C.amber} strokeWidth={2} />
      <Circle cx={88} cy={138} r={5} fill={C.rust} />
      <Circle cx={112} cy={138} r={5} fill="#3F7FBF" />
      <Circle cx={60} cy={92} r={5} fill="#E8E2D8" />
      <Circle cx={140} cy={92} r={5} fill="#5BB07A" />
      {/* top centre mark */}
      <Rect x={97} y={46} width={6} height={10} rx={2} fill={C.rust} />
    </Svg>
  );
}

// Shift lights + gear digit, redrawn only when they change.
function ShiftLights({ size }: { size: number }) {
  const [lit, setLit] = useState(0);
  const [gear, setGear] = useState(0);
  useEffect(() => {
    const id = setInterval(() => {
      const l = readLive();
      const n = l.gear <= 0 ? 0 : Math.round(Math.max(0, (l.rpm - 0.45) / 0.55) * 15);
      setLit(n);
      setGear(l.gear);
    }, 60);
    return () => clearInterval(id);
  }, []);
  const colour = (i: number) =>
    i >= lit ? C.led.off : i < 5 ? C.led.g : i < 10 ? C.led.r : C.led.b;
  return (
    <Svg
      width={size}
      height={size}
      viewBox="12 30 176 140"
      style={StyleSheet.absoluteFill}
    >
      <G>
        {Array.from({ length: 15 }).map((_, i) => (
          <Circle key={i} cx={58 + i * 6} cy={66} r={2.3} fill={colour(i)} />
        ))}
      </G>
      <SvgText
        x={100}
        y={107}
        fontSize={28}
        fontWeight="700"
        fill="#7CF0A4"
        textAnchor="middle"
      >
        {gear < 0 ? "R" : gear === 0 ? "N" : String(gear)}
      </SvgText>
    </Svg>
  );
}

/** Hold-to-press pedal (multi-touch). Presses down while held. */
function Pedal({
  ff,
  kind,
  width,
  height,
  label,
  disabled,
}: {
  ff: FF;
  kind: "gas" | "brake";
  width: number;
  height: number;
  label: string;
  disabled: boolean;
}) {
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
          Animated.timing(press, {
            toValue: 1,
            duration: 70,
            useNativeDriver: true,
          }).start();
        })
        .onFinalize(() => {
          setPedal(kind, false);
          setDown(false);
          Animated.spring(press, {
            toValue: 0,
            useNativeDriver: true,
            friction: 6,
          }).start();
        }),
    [kind, press, disabled],
  );
  const gas = kind === "gas";
  const ribs = Math.max(4, Math.floor((height - 40) / 18));
  return (
    <GestureDetector gesture={gesture}>
      <View
        style={{ width, height: height + 8, justifyContent: "flex-end" }}
        testID={`land-${kind}`}
        accessibilityRole="button"
        accessibilityLabel={gas ? "Gas. Hold to accelerate." : "Brake. Hold to slow down, hold when stopped to reverse."}
      >
        <Animated.View
          style={[
            styles.pedal,
            {
              width,
              height,
              borderColor: down ? C.rust : "rgba(0,0,0,0.25)",
              transform: [
                {
                  translateY: press.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0, 5],
                  }),
                },
                {
                  scaleY: press.interpolate({
                    inputRange: [0, 1],
                    outputRange: [1, 0.965],
                  }),
                },
              ],
            },
            down && styles.pedalDown,
          ]}
        >
          <View
            style={[
              styles.pedalCap,
              { backgroundColor: gas ? C.rust : "#6E625B" },
            ]}
          />
          <View style={styles.ribs}>
            {Array.from({ length: ribs }).map((_, i) => (
              <View key={i} style={styles.rib} />
            ))}
          </View>
          <Text allowFontScaling={false} style={[styles.pedalText, ff(F.bold)]}>
            {label}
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
  icon,
}: {
  ff: FF;
  size: number;
  label: string;
  onPress: () => void;
  testID: string;
  icon: "horn";
}) {
  const [press] = useState(() => new Animated.Value(0));
  const [tap] = useState(() => new Latest(onPress));
  useEffect(() => {
    tap.set(onPress);
  });
  const gesture = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .minDistance(0)
        .onBegin(() => {
          tap.call();
          press.setValue(1);
        })
        .onFinalize(() => {
          Animated.spring(press, {
            toValue: 0,
            useNativeDriver: true,
          }).start();
        }),
    [press, tap],
  );
  return (
    <GestureDetector gesture={gesture}>
      <Animated.View
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={[
          styles.roundBtn,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            transform: [
              {
                scale: press.interpolate({
                  inputRange: [0, 1],
                  outputRange: [1, 0.92],
                }),
              },
            ],
          },
        ]}
      >
        {icon === "horn" ? (
          <Svg width={20} height={16} viewBox="0 0 24 20">
            <Path d="M2 7 H7 L15 2 V18 L7 13 H2 Z" fill={C.ink} />
            <Path d="M18 6 Q21 10 18 14" stroke={C.ink} strokeWidth={2} fill="none" strokeLinecap="round" />
          </Svg>
        ) : null}
        <Text allowFontScaling={false} style={[styles.roundText, ff(F.bold)]}>
          {label}
        </Text>
      </Animated.View>
    </GestureDetector>
  );
}

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

function BoostButton({
  ff,
  size,
  ring,
  state,
  enabled,
  onPress,
}: {
  ff: FF;
  size: number;
  ring: Animated.Value;
  state: "ready" | "on" | "cool";
  enabled: boolean;
  onPress: () => void;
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
  const r = size / 2 - 4;
  const circ = 2 * Math.PI * r;
  const ready = state === "ready" && enabled;
  return (
    <GestureDetector gesture={gesture}>
      <View
        testID="land-boost"
        accessibilityRole="button"
        accessibilityLabel={
          state === "ready" ? "Boost ready" : state === "on" ? "Boosting" : "Boost recharging"
        }
        style={[
          styles.boost,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: state === "on" ? C.rust : C.graphite,
            opacity: enabled ? 1 : 0.55,
          },
        ]}
      >
        <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke="rgba(255,255,255,0.12)"
            strokeWidth={3}
            fill="none"
          />
          <AnimatedCircle
            cx={size / 2}
            cy={size / 2}
            r={r}
            stroke={ready ? C.amber : state === "on" ? "#FFE2C4" : C.amber}
            strokeWidth={3}
            fill="none"
            strokeLinecap="round"
            strokeDasharray={`${circ} ${circ}`}
            strokeDashoffset={ring.interpolate({
              inputRange: [0, 1],
              outputRange: [circ, 0],
            })}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
          />
        </Svg>
        <Text
          allowFontScaling={false}
          style={[
            styles.boostText,
            ff(F.bold),
            { color: ready ? C.amber : "#F4E9DC" },
          ]}
        >
          BOOST
        </Text>
      </View>
    </GestureDetector>
  );
}

function TiltGauge({
  ff,
  dial,
  size,
}: {
  ff: FF;
  dial: Animated.Value;
  size: number;
}) {
  return (
    <View style={styles.tiltWrap} pointerEvents="none">
      <View style={{ width: size, height: size * 0.62 }}>
        <Svg width={size} height={size * 0.62} viewBox="0 0 100 62">
          <Path
            d="M10 56 A40 40 0 0 1 90 56"
            stroke={C.line}
            strokeWidth={6}
            fill="none"
            strokeLinecap="round"
          />
          <Line x1={50} y1={10} x2={50} y2={18} stroke={C.rust} strokeWidth={2} />
        </Svg>
        <Animated.View
          style={{
            position: "absolute",
            left: size / 2 - 1.5,
            top: size * 0.62 * 0.9 - size * 0.4,
            width: 3,
            height: size * 0.4,
            borderRadius: 2,
            backgroundColor: C.rust,
            transform: [
              { translateY: size * 0.2 },
              {
                rotate: dial.interpolate({
                  inputRange: [-1, 1],
                  outputRange: ["-80deg", "80deg"],
                }),
              },
              { translateY: -size * 0.2 },
            ],
          }}
        />
      </View>
      <Text allowFontScaling={false} style={[styles.tiltTitle, ff(F.bold)]}>
        TILT STEERING
      </Text>
      <Text allowFontScaling={false} style={[styles.tiltSub, ff(F.med)]}>
        Turn the phone like a wheel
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
        testID={`land-choose-${m}`}
      >
        <View style={styles.cardIcon}>
          {m === "touch" ? (
            <Svg width={28} height={28} viewBox="0 0 28 28">
              <Circle cx={14} cy={14} r={11} stroke={C.rust} strokeWidth={2.4} fill="none" />
              <Path d="M3.5 14 H24.5 M14 14 V25" stroke={C.rust} strokeWidth={2.4} />
              <Circle cx={14} cy={14} r={3} fill={C.rust} />
            </Svg>
          ) : (
            <Svg width={28} height={28} viewBox="0 0 28 28">
              <Rect
                x={4}
                y={8}
                width={20}
                height={12}
                rx={3}
                stroke={C.rust}
                strokeWidth={2.2}
                fill="none"
                transform="rotate(-16 14 14)"
              />
              <Path d="M5 24 Q14 28 23 24" stroke={C.rust} strokeWidth={2.2} fill="none" />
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
      <Text allowFontScaling={false} style={[styles.coverTitle, ff(F.bold), { fontSize: 24 }]}>
        How do you want to drive?
      </Text>
      <Text allowFontScaling={false} style={[styles.coverSub, ff(F.med)]}>
        You can change this anytime from Pause.
      </Text>
      <View style={styles.cards}>
        {card(
          "touch",
          "Touch",
          "An F1 wheel under your left thumb. Drag it round to steer, let go to straighten.",
          "RECOMMENDED",
        )}
        {card(
          "tilt",
          "Tilt",
          "Turn your phone like a wheel. Pedals stay on screen. Your hold becomes straight first.",
          "MOTION SENSOR",
        )}
      </View>
      <Pressable
        onPress={() => onPick(pick)}
        style={styles.primary}
        accessibilityRole="button"
        testID="land-choose-go"
      >
        <Text allowFontScaling={false} style={[styles.primaryText, ff(F.bold)]}>
          {pick === "tilt" ? "Calibrate & race" : "Let's race"}
        </Text>
      </Pressable>
    </View>
  );
}

function PausePanel({
  ff,
  label,
  prefs,
  cockpit,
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
  cockpit: boolean;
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
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={onResume}
        accessibilityLabel="Close pause menu"
        testID="land-pause-scrim"
      />
      <View style={styles.panel}>
        <Pressable
          onPress={onResume}
          hitSlop={10}
          style={styles.closeX}
          accessibilityRole="button"
          accessibilityLabel="Close"
          testID="land-pause-close"
        >
          <Feather name="x" size={18} color={C.inkSoft} />
        </Pressable>
        <Text allowFontScaling={false} style={[styles.panelEyebrow, ff(F.semi)]}>
          PAUSED · {label}
        </Text>
        <View style={styles.panelCols}>
          <View style={styles.col}>
            <Pressable onPress={onResume} style={[styles.big, styles.bigP]} testID="land-resume">
              <Text allowFontScaling={false} style={[styles.bigText, ff(F.bold), { color: "#fff" }]}>
                Resume
              </Text>
            </Pressable>
            {onRestart ? (
              <Pressable onPress={onRestart} style={styles.big}>
                <Text allowFontScaling={false} style={[styles.bigText, ff(F.semi)]}>
                  Restart round
                </Text>
              </Pressable>
            ) : null}
            {onMissions ? (
              <Pressable onPress={onMissions} style={styles.big}>
                <Text allowFontScaling={false} style={[styles.bigText, ff(F.semi)]}>
                  Round select
                </Text>
              </Pressable>
            ) : null}
            {onExit ? (
              <Pressable onPress={onExit} style={styles.big} testID="land-exit">
                <Text allowFontScaling={false} style={[styles.bigText, ff(F.semi)]}>
                  Exit to Land
                </Text>
              </Pressable>
            ) : null}
          </View>
          <View style={styles.col}>
            <View style={styles.row}>
              <Text allowFontScaling={false} style={[styles.rowText, ff(F.med)]}>
                Steering
              </Text>
              <View style={styles.seg}>
                {seg(!tilt, "Touch", () => onMode("touch"), "land-mode-touch")}
                {seg(tilt, "Tilt", () => onMode("tilt"), "land-mode-tilt")}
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
                        <View
                          style={[
                            styles.sensPip,
                            { height: 8 + v * 14 },
                            prefs.sens >= v && { backgroundColor: C.rust },
                          ]}
                        />
                      </Pressable>
                    ))}
                  </View>
                </View>
                <Pressable onPress={onRecal} style={styles.row} testID="land-recal">
                  <Text allowFontScaling={false} style={[styles.rowText, ff(F.med)]}>
                    Recalibrate tilt
                  </Text>
                  <Feather name="rotate-ccw" size={16} color={C.rust} />
                </Pressable>
              </>
            ) : null}
            <View style={styles.row}>
              <Text allowFontScaling={false} style={[styles.rowText, ff(F.med)]}>
                Camera
              </Text>
              <View style={styles.seg}>
                {seg(!cockpit, "Chase", () => cockpit && onCamera(), "land-cam-chase")}
                {seg(cockpit, "Cockpit", () => !cockpit && onCamera(), "land-cam-cockpit")}
              </View>
            </View>
            <View style={styles.row}>
              <Text allowFontScaling={false} style={[styles.rowText, ff(F.med)]}>
                Haptics
              </Text>
              <View style={styles.seg}>
                {seg(prefs.haptics, "On", () => onHaptics(true), "land-hap-on")}
                {seg(!prefs.haptics, "Off", () => onHaptics(false), "land-hap-off")}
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
  shadowColor: "#3B2A20",
  shadowOpacity: 0.12,
  shadowRadius: 10,
  shadowOffset: { width: 0, height: 3 },
  elevation: 2,
};
const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: C.cream,
    overflow: "hidden",
    // web: no text selection while racing
    userSelect: "none",
  } as object,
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
    backgroundColor: "rgba(251,247,240,0.92)",
    borderWidth: 1,
    borderColor: C.line,
    alignItems: "center",
    justifyContent: "center",
    ...shadow,
  },
  lvlCard: {
    height: 44,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: "rgba(251,247,240,0.92)",
    borderWidth: 1,
    borderColor: C.line,
    justifyContent: "center",
    gap: 6,
    maxWidth: 230,
    ...shadow,
  },
  lvl: { color: C.ink, fontSize: 12, letterSpacing: 1.3 },
  bar: {
    width: 128,
    height: 5,
    borderRadius: 3,
    backgroundColor: "rgba(43,37,34,0.1)",
    overflow: "hidden",
  },
  barFill: { height: "100%", backgroundColor: C.rust, borderRadius: 3 },
  objWrap: { flex: 1, alignItems: "center" },
  obj: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    height: 40,
    paddingHorizontal: 16,
    borderRadius: 20,
    backgroundColor: C.ink,
    maxWidth: "100%",
  },
  objText: { color: "#F4EDE2", fontSize: 13, flexShrink: 1 },
  objVal: {
    color: "#F2B38E",
    fontSize: 13,
    fontVariant: ["tabular-nums"],
    flexShrink: 0,
  },
  objLap: {
    color: "rgba(244,237,226,0.55)",
    fontSize: 11,
    letterSpacing: 1.2,
    flexShrink: 0,
  },
  scoreCard: {
    height: 44,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: "rgba(251,247,240,0.92)",
    borderWidth: 1,
    borderColor: C.line,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    ...shadow,
  },
  scoreLabel: { color: C.mute, fontSize: 11, letterSpacing: 1.4 },
  scoreVal: {
    color: C.ink,
    fontSize: 17,
    letterSpacing: 0,
    fontVariant: ["tabular-nums"],
  },
  hearts: { flexDirection: "row", gap: 3 },
  window: {
    position: "absolute",
    borderRadius: 22,
    overflow: "hidden",
    borderWidth: 3,
    borderColor: C.ink,
    backgroundColor: "#E2E8F0",
  },
  hitEdge: {
    borderWidth: 14,
    borderColor: "rgba(200,69,47,0.5)",
    borderRadius: 18,
  },
  readWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 8,
    alignItems: "center",
  },
  read: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    height: 28,
    paddingHorizontal: 12,
    borderRadius: 14,
    backgroundColor: "rgba(31,27,25,0.78)",
  },
  readBig: {
    color: "#fff",
    fontSize: 16,
    fontVariant: ["tabular-nums"],
    minWidth: 30,
    textAlign: "right",
  },
  readUnit: { color: "rgba(255,255,255,0.78)", fontSize: 11 },
  readPos: { color: "#FDE68A", fontSize: 16, fontVariant: ["tabular-nums"] },
  dmgTrack: {
    width: 46,
    height: 6,
    borderRadius: 3,
    backgroundColor: "rgba(255,255,255,0.18)",
    overflow: "hidden",
  },
  dmgFill: { height: 6, borderRadius: 3 },
  readDot: {
    width: 3,
    height: 3,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.4)",
  },
  leftCol: { position: "absolute" },
  rightCol: {
    position: "absolute",
    justifyContent: "flex-end",
    alignItems: "center",
    gap: 14,
  },
  btnRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 14,
  },
  pedalRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "center",
    gap: 12,
  },
  pedal: {
    borderRadius: 16,
    backgroundColor: C.steel,
    borderWidth: 2,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "space-between",
    paddingBottom: 10,
    ...shadow,
    shadowOpacity: 0.25,
  },
  pedalDown: {
    backgroundColor: "#4A2A20",
    shadowOpacity: 0.05,
  },
  pedalCap: { alignSelf: "stretch", height: 6 },
  ribs: { alignSelf: "stretch", gap: 9, paddingHorizontal: 10, paddingTop: 4 },
  rib: {
    height: 4,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.12)",
  },
  pedalText: { color: "#F4E9DC", fontSize: 11, letterSpacing: 1.4 },
  roundBtn: {
    backgroundColor: C.paper,
    borderWidth: 1,
    borderColor: C.line,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    ...shadow,
  },
  roundText: { color: C.ink, fontSize: 9, letterSpacing: 1.2 },
  boost: {
    alignItems: "center",
    justifyContent: "center",
    ...shadow,
    shadowOpacity: 0.25,
  },
  boostText: { fontSize: 11, letterSpacing: 1.4 },
  tiltWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 12,
    alignItems: "center",
    gap: 6,
  },
  tiltTitle: { color: C.ink, fontSize: 11, letterSpacing: 1.6 },
  tiltSub: { color: C.mute, fontSize: 11, textAlign: "center" },
  cover: {
    backgroundColor: "rgba(243,236,223,0.97)",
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
    borderColor: C.rust,
  },
  calRing: {
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 2,
    borderColor: C.rust,
    alignItems: "center",
    justifyContent: "center",
  },
  calNum: { color: C.ink, fontSize: 40 },
  cards: { flexDirection: "row", gap: 16 },
  card: {
    width: 230,
    borderRadius: 22,
    padding: 18,
    gap: 8,
    backgroundColor: C.paper,
    borderWidth: 1.5,
    borderColor: C.line,
  },
  cardOn: { borderColor: C.rust, backgroundColor: "#FFF9F2" },
  cardIcon: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: C.rustTint,
    alignItems: "center",
    justifyContent: "center",
  },
  cardTitle: { color: C.ink, fontSize: 17 },
  cardBody: { color: C.inkSoft, fontSize: 12, lineHeight: 17 },
  cardTag: { color: C.rust, fontSize: 10, letterSpacing: 1.8 },
  primary: {
    minWidth: 200,
    height: 48,
    borderRadius: 24,
    paddingHorizontal: 28,
    backgroundColor: C.rust,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryText: { color: "#fff", fontSize: 15 },
  dim: {
    backgroundColor: "rgba(43,37,34,0.45)",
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
    backgroundColor: "rgba(43,37,34,0.06)",
    zIndex: 2,
  },
  panel: {
    width: 560,
    maxWidth: "92%",
    borderRadius: 24,
    padding: 16,
    paddingHorizontal: 20,
    gap: 10,
    backgroundColor: C.paper,
    borderWidth: 1,
    borderColor: C.line,
  },
  panelEyebrow: { color: C.mute, fontSize: 11, letterSpacing: 2 },
  panelCols: { flexDirection: "row", gap: 14 },
  col: { flex: 1, gap: 6 },
  big: {
    minHeight: 44,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(43,37,34,0.06)",
  },
  bigP: { backgroundColor: C.rust },
  bigText: { color: C.ink, fontSize: 14 },
  row: {
    minHeight: 44,
    borderRadius: 14,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "rgba(43,37,34,0.04)",
  },
  rowText: { color: C.ink, fontSize: 13 },
  seg: {
    flexDirection: "row",
    backgroundColor: "rgba(43,37,34,0.07)",
    borderRadius: 999,
    padding: 3,
  },
  segBtn: {
    minWidth: 54,
    height: 32,
    paddingHorizontal: 10,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  segOn: { backgroundColor: C.rust },
  segText: { color: C.inkSoft, fontSize: 12 },
  sensRow: { flexDirection: "row", alignItems: "flex-end", gap: 4 },
  sensHit: {
    width: 22,
    height: 32,
    alignItems: "center",
    justifyContent: "flex-end",
  },
  sensPip: {
    width: 8,
    borderRadius: 3,
    backgroundColor: "rgba(43,37,34,0.15)",
  },
  note: {
    position: "absolute",
    alignSelf: "center",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: C.paper,
    borderWidth: 1,
    borderColor: C.rust,
    zIndex: 60,
  },
  noteText: { color: C.rust, fontSize: 12 },
});
