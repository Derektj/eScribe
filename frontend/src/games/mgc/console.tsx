// MGC — Multi-Game Console.
// -----------------------------------------------------------------
// Shared landscape control chrome every SALIHUB doodle plugs into.
// It owns the controls, the HUD, and the handedness state; each
// game only renders its own play surface in the middle and reads
// the live `MGCControlState` via the `onControlChange` callback.
//
// Landscape layout (right-handed default)
// -----------------------------------------------------------------
// ┌─ top strip ─────────────────────────────────────────────────────┐
// │  ⏸  LEVEL  3 / 9                                 game · letter │
// └──────────────────────────────────────────────────────────────────┘
// ┌──LEFT──────────────┐┌────── PLAY SURFACE ──────┐┌──RIGHT─────────┐
// │ [+]                ││                          ││            [↑] │
// │     ┃             ││      (game renders       ││           [fwd]│
// │     ┃  PITCH      ││        its world         ││      ┃         │
// │     ┃             ││        here)             ││      ┃ THROTTLE│
// │ [−] ┃              ││                          ││      ┃         │
// │                    ││                          ││           [rev]│
// │ ━━━━━ BANK ━━━━━━━ ││                          ││ ━━ BANK ━━━━━━ │
// └────────────────────┘└──────────────────────────┘└────────────────┘
//
// Gesture: double-tap on *both* bank bars within 350ms, performed
// twice in under 1.5s, flips L↔R control clusters (handedness
// swap). A flasher banner confirms the swap and offers a choice
// between a persistent save (Lock) and a one-game override
// (Session). The gesture is always available.

import Feather from "@react-native-vector-icons/feather";
import * as ScreenOrientation from "expo-screen-orientation";
import {
  createContext,
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Animated,
  Easing,
  LayoutChangeEvent,
  PanResponder,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";

import { colors } from "@/src/theme";

// ----------------------------------------------------------------- //
// Public types                                                      //
// ----------------------------------------------------------------- //

/** Live snapshot of every control on the console. */
export type MGCControlState = {
  pitch: number;     // −1 dive … 0 level … +1 climb
  bank: number;      // −1 left … 0 wings level … +1 right
  throttle: number;  // 0 idle … 1 full
  direction: "forward" | "neutral" | "reverse";
  level: number;     // current difficulty level (1-based)
  handedness: Handedness;
  /** True when the writer tapped the PAUSE pill — games must freeze
   *  their RAF step while this is set so the scene stops scrolling. */
  paused: boolean;
};

export type Handedness = "right" | "left";

export type MGCGameRef = {
  /** Called by the game to publish score / lives into the top HUD. */
  setHud: (hud: { score?: number; lives?: number }) => void;
  /** Called by the game to set the current level shown in the HUD. */
  setLevel: (level: number) => void;
};

export type MGCConsoleProps = {
  /** Writer-facing game name — shown on the top strip. */
  title: string;
  /** Carousel letter (S / A / L / …). */
  letter: string;
  /** Max difficulty level available to this writer for this game. */
  maxLevel: number;
  /** Starting level (default 1). */
  initialLevel?: number;
  /** Lowest level the +/- buttons reach (default 1). Space missions
   *  keep the buttons inside the mission's three levels. */
  minLevel?: number;
  /** Replaces the "LEVEL n / max" line in the top strip. */
  levelLabel?: (level: number) => string;
  /** Replaces the small "Paused" overlay with a full-console view.
   *  `resume` un-pauses; `hud` is the latest score and lives. */
  renderPause?: (api: {
    resume: () => void;
    hud: { score: number; lives: number };
    level: number;
  }) => React.ReactNode;
  /** Back to the game's page. When set, a back button sits beside pause. */
  onBack?: () => void;
  /** Starting handedness (default "right"). */
  initialHandedness?: Handedness;
  /** Fired every time any control value changes. Debounce / sample
   *  inside the game — this callback runs on every PanResponder
   *  move, not just on commit. */
  onControlChange?: (state: MGCControlState) => void;
  /**
   * Optional per-level throttle floor. If supplied, the throttle
   * slider shows a tick at the floor and detents to it when the
   * finger lands within ±6% of the floor — so writers can park the
   * thumb on the lowest legal power without over-thinking it.
   */
  throttleFloor?: (level: number) => number;
  /** Game's play surface. Receives no props directly — it reads
   *  state via `onControlChange` (push model) or `useMGC()` (pull). */
  children: React.ReactNode;
};

// ----------------------------------------------------------------- //
// Context — lets the game pull state via `useMGC()` if it prefers   //
// the pull model.                                                   //
// ----------------------------------------------------------------- //

export type MGCContextValue = MGCControlState & {
  /** Called by the game to update HUD stats without re-renders. */
  setHud: (hud: { score?: number; lives?: number }) => void;
  /** Called by the game to update the current level shown in the HUD. */
  setLevel: (level: number) => void;
};

export const MGCContext = createContext<MGCContextValue | null>(null);

export function useMGC(): MGCContextValue {
  const v = useContext(MGCContext);
  if (!v)
    throw new Error(
      "useMGC() must be called inside a <MGCConsole> subtree.",
    );
  return v;
}

// ----------------------------------------------------------------- //
// Small inline slider — PanResponder-based, works on web + native   //
// without pulling in another dependency.                            //
// ----------------------------------------------------------------- //

type SliderProps = {
  orientation: "horizontal" | "vertical";
  bipolar?: boolean;          // true = range −1..+1, false = 0..1
  value: number;
  onChange: (v: number) => void;
  onDoubleTap?: () => void;   // used by the hand-swap gesture
  label?: string;
  /**
   * For vertical sliders only: which side of the track to float the
   * stacked letters on. Defaults to "right" (facing the play surface
   * from a left-side cluster). Use "left" for a right-side cluster so
   * the letters sit toward the centre of the screen, away from the
   * paired round buttons.
   */
  labelSide?: "left" | "right";
  trackColor?: string;
  thumbColor?: string;
  testID?: string;
  size?: number;              // longest dimension in px
  thickness?: number;         // cross-axis dimension
  /**
   * When true, the slider springs back to a resting value as soon as
   * the finger lifts — mimicking a real joystick. `restValue`
   * controls where it returns to (default 0 for bipolar sliders).
   * Used for PITCH / BANK so the aircraft doesn't drift when the
   * writer isn't actively steering.
   */
  springBack?: boolean;
  restValue?: number;
  /**
   * Snap targets with a threshold — if the live finger value lands
   * within `snapThreshold` of any of these, it clamps to that target.
   * Used for the pitch centre-snap (0 ± 0.1) and the throttle floor
   * detent (level-specific floor ± 0.06).
   */
  snapTargets?: number[];
  snapThreshold?: number;
  /**
   * Render a small tick mark at each of these values on the track.
   * Independent of `snapTargets` so a game can show the floor without
   * detenting to it (or vice versa).
   */
  tickValues?: number[];
};

function MGCSlider({
  orientation,
  bipolar = true,
  value,
  onChange,
  onDoubleTap,
  label,
  labelSide = "right",
  trackColor,
  thumbColor,
  testID,
  size = 180,
  thickness = 38,
  springBack = false,
  restValue = 0,
  snapTargets,
  snapThreshold = 0.06,
  tickValues,
}: SliderProps) {
  const [extent, setExtent] = useState(size);
  const lastTapRef = useRef(0);

  const onLayout = useCallback(
    (e: LayoutChangeEvent) => {
      const { width, height } = e.nativeEvent.layout;
      setExtent(orientation === "horizontal" ? width : height);
    },
    [orientation],
  );

  // Convert a pointer offset (0..extent) to a value in the configured
  // range, clamped, then apply any detent snapping. Returns both the
  // resolved value AND whether a snap happened so the caller can fire
  // haptics only when the thumb detents (not on every drag frame).
  const offsetToValue = useCallback(
    (offset: number) => {
      const t = Math.max(0, Math.min(1, offset / extent));
      // On vertical sliders the top = +1 (climb / full throttle),
      // the bottom = −1 (dive) or 0 (idle), so invert.
      const u = orientation === "vertical" ? 1 - t : t;
      const raw = bipolar ? u * 2 - 1 : u;
      if (snapTargets && snapTargets.length) {
        for (const target of snapTargets) {
          if (Math.abs(raw - target) <= snapThreshold) {
            return { value: target, snapped: true };
          }
        }
      }
      return { value: raw, snapped: false };
    },
    [extent, bipolar, orientation, snapTargets, snapThreshold],
  );

  // Track whether the *previous* commit landed on a snap target so a
  // continuous drag through a detent fires haptics once (on entry)
  // instead of on every move frame.
  const wasSnappedRef = useRef(false);

  const commit = useCallback(
    (locationX: number, locationY: number) => {
      const res = offsetToValue(
        orientation === "horizontal" ? locationX : locationY,
      );
      if (res.snapped && !wasSnappedRef.current) {
        // Only trigger on the leading edge — the moment the thumb
        // *enters* the detent, not for every frame it dwells there.
        Haptics.selectionAsync().catch(() => {});
      }
      wasSnappedRef.current = res.snapped;
      onChange(res.value);
    },
    [offsetToValue, onChange, orientation],
  );

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (evt) => {
          // Detect double-tap by proximity in time (<300ms).
          const now = Date.now();
          if (onDoubleTap && now - lastTapRef.current < 300) {
            onDoubleTap();
          }
          lastTapRef.current = now;
          commit(evt.nativeEvent.locationX, evt.nativeEvent.locationY);
        },
        onPanResponderMove: (evt) => {
          commit(evt.nativeEvent.locationX, evt.nativeEvent.locationY);
        },
        onPanResponderRelease: () => {
          // Spring-back axes (pitch + bank) centre themselves when
          // the finger lifts so the aircraft doesn't drift. Throttle
          // is left alone — it's a sticky power setting by design.
          if (springBack) onChange(restValue);
        },
        onPanResponderTerminate: () => {
          if (springBack) onChange(restValue);
        },
      }),
    [commit, onDoubleTap, springBack, restValue, onChange],
  );

  // Visual thumb position.
  const t = bipolar ? (value + 1) / 2 : value;
  const posPct = orientation === "vertical" ? (1 - t) * 100 : t * 100;

  const trackStyle =
    orientation === "horizontal"
      ? { width: size, height: thickness }
      : { width: thickness, height: size };

  const thumbSize = thickness - 10;
  const thumbStyle =
    orientation === "horizontal"
      ? {
          left: `${posPct}%` as const,
          top: (thickness - thumbSize) / 2,
          marginLeft: -thumbSize / 2,
          width: thumbSize,
          height: thumbSize,
        }
      : {
          top: `${posPct}%` as const,
          left: (thickness - thumbSize) / 2,
          marginTop: -thumbSize / 2,
          width: thumbSize,
          height: thumbSize,
        };

  return (
    <View
      {...responder.panHandlers}
      onLayout={onLayout}
      style={[
        styles.sliderTrack,
        trackStyle,
        { backgroundColor: trackColor ?? colors.border },
      ]}
      testID={testID}
    >
      {bipolar ? (
        <View
          style={[
            styles.sliderCenterTick,
            orientation === "horizontal"
              ? { left: "50%", width: 1, height: "60%", top: "20%" }
              : { top: "50%", height: 1, width: "60%", left: "20%" },
          ]}
        />
      ) : null}
      {/* Detent / floor ticks — a short bright bar across the track
          so the writer can see where the throttle floor (or any
          other "resting" value) sits without peeking at the HUD. */}
      {tickValues?.map((tv, i) => {
        const tTick = bipolar ? (tv + 1) / 2 : tv;
        const tickPct = orientation === "vertical" ? (1 - tTick) * 100 : tTick * 100;
        return (
          <View
            key={`tick-${i}`}
            pointerEvents="none"
            style={[
              styles.sliderDetentTick,
              orientation === "horizontal"
                ? {
                    left: `${tickPct}%`,
                    top: 2,
                    bottom: 2,
                    width: 2,
                    marginLeft: -1,
                  }
                : {
                    top: `${tickPct}%`,
                    left: 2,
                    right: 2,
                    height: 2,
                    marginTop: -1,
                  },
            ]}
          />
        );
      })}
      <View
        style={[
          styles.sliderThumb,
          thumbStyle,
          {
            backgroundColor: thumbColor ?? colors.brandPrimary,
            borderRadius: thumbSize / 2,
          },
        ]}
      />
      {label ? (
        orientation === "vertical" ? (
          // Stack each character vertically so the word reads
          // top-to-bottom alongside the thumb's travel axis. The
          // column floats *outside* the track on `labelSide` so the
          // thumb never covers mid-word letters, and spans the full
          // track height (space-between) so the label is obviously
          // the slider's name — not a tooltip hiding in one corner.
          <View
            style={[
              styles.sliderLabelVertical,
              labelSide === "left"
                ? { left: -16, right: undefined as any }
                : { right: -16, left: undefined as any },
            ]}
            pointerEvents="none"
          >
            {label.split("").map((ch, i) => (
              <Text key={`${label}-${i}`} style={styles.sliderLabelCharVertical}>
                {ch}
              </Text>
            ))}
          </View>
        ) : (
          // Horizontal label stays ON the slider. Letters spread
          // across the full track width via a flex row with
          // space-between so "BANK" reaches edge-to-edge and is
          // unmistakably the pedal's name.
          <View style={styles.sliderLabelHorizontal} pointerEvents="none">
            {label.split("").map((ch, i) => (
              <Text key={`${label}-${i}`} style={styles.sliderLabelCharHorizontal}>
                {ch}
              </Text>
            ))}
          </View>
        )
      ) : null}
    </View>
  );
}

// ----------------------------------------------------------------- //
// Small round button — used for level up/down + forward/reverse.    //
// ----------------------------------------------------------------- //

function MGCRoundButton({
  icon,
  label,
  active,
  onPress,
  tint,
  testID,
}: {
  icon: React.ComponentProps<typeof Feather>["name"];
  label: string;
  active?: boolean;
  onPress: () => void;
  tint?: string;
  testID?: string;
}) {
  const bg = active ? tint ?? colors.brandPrimary : colors.surface;
  const fg = active ? "#fff" : colors.onSurface;

  // Pulsing glow halo used on the FORWARD / REVERSE pedals.
  const glow = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    glow.stopAnimation();
    if (!active) {
      glow.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(glow, {
          toValue: 1,
          duration: 700,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: Platform.OS !== "web",
        }),
        Animated.timing(glow, {
          toValue: 0,
          duration: 700,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: Platform.OS !== "web",
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [active, glow]);

  // When inactive we render the TouchableOpacity bare so nothing
  // intercepts its click/pointer events. Only when active do we nest
  // the halo under a wrapping View — the halo itself is pointer-
  // events: none so the button stays clickable either way.
  const button = (
    <TouchableOpacity
      onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        onPress();
      }}
      style={[
        styles.roundBtn,
        { backgroundColor: bg, borderColor: tint ?? colors.border },
      ]}
      testID={testID}
      accessibilityLabel={label}
    >
      <Feather name={icon} size={18} color={fg} />
    </TouchableOpacity>
  );

  if (!active) return button;

  return (
    <View style={styles.roundBtnWrap}>
      <Animated.View
        pointerEvents="none"
        style={[
          styles.roundBtnGlow,
          {
            backgroundColor: tint ?? colors.brandPrimary,
            opacity: glow.interpolate({
              inputRange: [0, 1],
              outputRange: [0.18, 0.55],
            }),
            transform: [
              {
                scale: glow.interpolate({
                  inputRange: [0, 1],
                  outputRange: [1, 1.22],
                }),
              },
            ],
          },
        ]}
      />
      {button}
    </View>
  );
}

// ----------------------------------------------------------------- //
// Bank tapper — replaces the horizontal bank slider. Each tap on   //
// the ◀ or ▶ chevron pulses `bank` to ±1 for ~220ms (handled by    //
// the parent via `onTap`), which the game physics translates into  //
// one visible lateral nudge. Multi-tapping extends/refreshes the   //
// pulse so holding a direction is as simple as rapid taps.         //
// ----------------------------------------------------------------- //

function BankTapper({
  onTap,
  onDoubleTap,
  testID,
}: {
  onTap: (dir: -1 | 1) => void;
  onDoubleTap?: () => void;
  testID: string;
}) {
  // Used for the side-swap gesture (double-tap in rapid succession
  // triggers the cluster flip). Tracks the last tap time locally.
  const lastTapRef = useRef(0);

  const handle = useCallback(
    (dir: -1 | 1) => {
      const now = Date.now();
      if (onDoubleTap && now - lastTapRef.current < 320) {
        onDoubleTap();
      }
      lastTapRef.current = now;
      onTap(dir);
      Haptics.selectionAsync().catch(() => {});
    },
    [onDoubleTap, onTap],
  );

  return (
    <View style={bankTapperStyles.outer} testID={testID}>
      <Text style={bankTapperStyles.label}>BANK</Text>
      <View style={bankTapperStyles.row}>
        <TouchableOpacity
          style={bankTapperStyles.btn}
          onPress={() => handle(-1)}
          testID={`${testID}-left`}
          accessibilityLabel="Bank left"
        >
          <Feather name="chevron-left" size={30} color={colors.onSurface} />
        </TouchableOpacity>
        <View style={bankTapperStyles.centerMark} />
        <TouchableOpacity
          style={bankTapperStyles.btn}
          onPress={() => handle(1)}
          testID={`${testID}-right`}
          accessibilityLabel="Bank right"
        >
          <Feather name="chevron-right" size={30} color={colors.onSurface} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

const bankTapperStyles = StyleSheet.create({
  outer: {
    alignItems: "center",
    paddingVertical: 4,
  },
  label: {
    color: colors.onMuted,
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1.6,
    marginBottom: 4,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  btn: {
    width: 56,
    height: 44,
    borderRadius: 10,
    borderWidth: 1.4,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  centerMark: {
    width: 3,
    height: 18,
    borderRadius: 2,
    backgroundColor: colors.onMuted,
    opacity: 0.6,
  },
});

// ----------------------------------------------------------------- //
// The console                                                       //
// ----------------------------------------------------------------- //

export const MGCConsole = forwardRef<MGCGameRef, MGCConsoleProps>(function MGCConsole(
  {
    title,
    letter,
    maxLevel,
    initialLevel = 1,
    minLevel = 1,
    levelLabel,
    renderPause,
    initialHandedness = "right",
    onControlChange,
    throttleFloor,
    onBack,
    children,
  },
  ref,
) {
  // Live control state. We hold each as React state to drive the HUD
  // + control glyphs, but publish each change via `onControlChange`
  // for the game to consume at high frequency.
  const [pitch, setPitch] = useState(0);
  const [bank, setBank] = useState(0);
  const [throttle, setThrottle] = useState(0);
  const [direction, setDirection] = useState<"forward" | "neutral" | "reverse">(
    "neutral",
  );
  const [level, setLevel] = useState(initialLevel);
  const [handedness, setHandedness] = useState<Handedness>(initialHandedness);
  const [paused, setPaused] = useState(false);
  const [hud, setHud] = useState<{ score: number; lives: number }>({
    score: 0,
    lives: 3,
  });
  // Pulses the LIVES counter red for ~1s every time `hud.lives`
  // decreases. Initial mount (lives = 3) does NOT fire; only real
  // hits do. Owned here so every game that drives setHud gets the
  // feedback for free.
  const livesPulseAnim = useRef(new Animated.Value(0)).current;
  const lastLivesRef = useRef(hud.lives);
  useEffect(() => {
    if (hud.lives < lastLivesRef.current) {
      livesPulseAnim.stopAnimation();
      livesPulseAnim.setValue(1);
      Animated.timing(livesPulseAnim, {
        toValue: 0,
        duration: 1000,
        easing: Easing.out(Easing.quad),
        useNativeDriver: false, // color interpolation
      }).start();
    }
    lastLivesRef.current = hud.lives;
  }, [hud.lives, livesPulseAnim]);
  // Colors used for the pulse — normal muted → vivid red.
  const livesColor = livesPulseAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [colors.muted, "#EF4444"],
  });
  const livesScale = livesPulseAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.18],
  });

  // Flasher for the hand-swap gesture.
  const flashAnim = useRef(new Animated.Value(0)).current;
  const [flashVisible, setFlashVisible] = useState(false);

  // Expose setHud + setLevel to game via ref (imperative, zero
  // re-renders of game surface).
  useImperativeHandle(
    ref,
    () => ({
      setHud: (partial) =>
        setHud((prev) => ({ ...prev, ...partial })),
      setLevel: (n) => setLevel(Math.max(minLevel, Math.min(maxLevel, Math.floor(n)))),
    }),
    [maxLevel, minLevel],
  );

  // --- Bank tapper plumbing -----------------------------------------
  // Each tap on a chevron sets `bank` to ±1 for a short pulse, then
  // releases to 0. Rapid taps extend/refresh the pulse so multiple
  // taps feel like continuous bank — matches the writer's "one tap,
  // one move" ask. Pulse length is tuned so a single tap moves the
  // Space ship by ~20 % of screen width.
  const bankPulseResetRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pulseBank = useCallback((dir: -1 | 1) => {
    setBank(dir);
    if (bankPulseResetRef.current) clearTimeout(bankPulseResetRef.current);
    bankPulseResetRef.current = setTimeout(() => {
      setBank(0);
      bankPulseResetRef.current = null;
    }, 180);
  }, []);
  useEffect(() => {
    return () => {
      if (bankPulseResetRef.current) clearTimeout(bankPulseResetRef.current);
    };
  }, []);

  // Lock the screen to landscape while the console is mounted.
  useEffect(() => {
    ScreenOrientation.lockAsync(
      ScreenOrientation.OrientationLock.LANDSCAPE,
    ).catch(() => {});
    return () => {
      ScreenOrientation.unlockAsync().catch(() => {});
    };
  }, []);

  // Publish a fresh snapshot whenever anything changes.
  useEffect(() => {
    onControlChange?.({
      pitch,
      bank,
      throttle,
      direction,
      level,
      handedness,
      paused,
    });
  }, [pitch, bank, throttle, direction, level, handedness, paused, onControlChange]);

  // Hand-swap gesture — ONE simultaneous double-tap on both bank
  // bars (within 350ms) flips every cluster from left↔right. No
  // lock dialog any more: writers can swap back at any time with
  // the same gesture, so the "session / lock" choice became noise.
  const bothTapRef = useRef<{ left: number; right: number }>({
    left: 0,
    right: 0,
  });
  const triggerSwap = useCallback(() => {
    setFlashVisible(true);
    Animated.sequence([
      Animated.timing(flashAnim, {
        toValue: 1,
        duration: 150,
        useNativeDriver: Platform.OS !== "web",
        easing: Easing.out(Easing.cubic),
      }),
      Animated.timing(flashAnim, {
        toValue: 0,
        duration: 150,
        delay: 400,
        useNativeDriver: Platform.OS !== "web",
      }),
    ]).start(() => setFlashVisible(false));
    const next: Handedness = handedness === "right" ? "left" : "right";
    setHandedness(next);
  }, [flashAnim, handedness]);

  const noteBankTap = useCallback(
    (side: "left" | "right") => {
      const now = Date.now();
      bothTapRef.current[side] = now;
      const other =
        side === "left" ? bothTapRef.current.right : bothTapRef.current.left;
      if (other && now - other < 350) {
        // Reset so the next swap requires a fresh combo rather
        // than coasting on the previous timestamps.
        bothTapRef.current.left = 0;
        bothTapRef.current.right = 0;
        triggerSwap();
      }
    },
    [triggerSwap],
  );

  // Toggle forward → neutral → reverse → forward.
  const cycleDirection = useCallback((btn: "fwd" | "rev") => {
    setDirection((d) => {
      if (btn === "fwd") {
        return d === "forward" ? "neutral" : "forward";
      }
      return d === "reverse" ? "neutral" : "reverse";
    });
  }, []);

  // Context value for games that prefer pull-based reads.
  const ctxValue = useMemo<MGCContextValue>(
    () => ({
      pitch,
      bank,
      throttle,
      direction,
      level,
      handedness,
      paused,
      setHud: (p) => setHud((prev) => ({ ...prev, ...p })),
      setLevel: (n) =>
        setLevel(Math.max(minLevel, Math.min(maxLevel, Math.floor(n)))),
    }),
    [pitch, bank, throttle, direction, level, handedness, paused, maxLevel, minLevel],
  );

  // Build the two clusters, then swap them on left-handed mode.
  const leftCluster = (
    <View style={styles.cluster}>
      <View style={styles.topRow}>
        {/* "GAME LEVELS" rail label, stacked top-to-bottom to the
            left of the ±round-buttons so it's obvious the two
            buttons bump the game's difficulty level up or down. */}
        <View style={styles.levelsRail} pointerEvents="none">
          {"GAME LEVELS".split("").map((ch, i) => (
            <Text
              key={`gl-${i}`}
              style={[
                styles.levelsRailChar,
                ch === " " ? styles.levelsRailSpace : null,
              ]}
            >
              {ch === " " ? "·" : ch}
            </Text>
          ))}
        </View>
        <View style={styles.btnColumn}>
          <MGCRoundButton
            icon="plus"
            label="Increase level"
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              setLevel((l) => Math.min(maxLevel, l + 1));
            }}
            testID="mgc-level-up"
          />
          <MGCRoundButton
            icon="minus"
            label="Decrease level"
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              setLevel((l) => Math.max(minLevel, l - 1));
            }}
            testID="mgc-level-down"
          />
        </View>
        <MGCSlider
          orientation="vertical"
          bipolar
          value={pitch}
          onChange={setPitch}
          label="PITCH"
          labelSide="right"
          testID="mgc-pitch"
          // Spring-back to centre on release. Writers reported the
          // ship kept climbing/diving the moment they lifted the
          // thumb because `pitch` persisted at its last value.
          // Returning to 0 on release stops the pitching cleanly
          // without the writer having to drag back to centre.
          springBack
          restValue={0}
          // Centre tick kept as a visual marker for wings-level.
          tickValues={[0]}
        />
      </View>
      <BankTapper
        onTap={pulseBank}
        onDoubleTap={() => noteBankTap("left")}
        testID="mgc-bank-left"
      />
    </View>
  );

  const rightCluster = (
    <View style={styles.cluster}>
      <View style={styles.topRow}>
        <View style={styles.throttleColumn}>
          {/* Pause / resume right above the throttle rail — the
              right thumb is already there, so stopping the game
              never asks the writer to reach across the device. */}
          <TouchableOpacity
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              setPaused((p) => !p);
            }}
            style={styles.throttlePauseBtn}
            testID="mgc-pause-throttle"
            accessibilityLabel={paused ? "Resume" : "Pause"}
          >
            <Feather
              name={paused ? "play" : "pause"}
              size={16}
              color={colors.onSurface}
            />
            <Text style={styles.throttlePauseLabel}>
              {paused ? "RESUME" : "PAUSE"}
            </Text>
          </TouchableOpacity>
          {/* Level-flight button: zeroes pitch AND bank in one tap,
              so a writer caught in a spiral can recover without
              having to reach for both sliders separately. Pulses a
              subtle orange tint when either axis is non-zero so the
              affordance reads as "trim me" mid-manoeuvre. */}
          <TouchableOpacity
            onPress={() => {
              setPitch(0);
              setBank(0);
              Haptics.selectionAsync().catch(() => {});
            }}
            style={[
              styles.throttlePauseBtn,
              (Math.abs(pitch) > 0.02 || Math.abs(bank) > 0.02) && styles.levelBtnActive,
            ]}
            testID="mgc-level"
            accessibilityLabel="Level flight"
          >
            <Feather name="crosshair" size={16} color={colors.onSurface} />
            <Text style={styles.throttlePauseLabel}>LEVEL</Text>
          </TouchableOpacity>
          <MGCSlider
            orientation="vertical"
            bipolar={false}
            value={throttle}
            onChange={setThrottle}
            label="THROTTLE"
            labelSide="left"
            testID="mgc-throttle"
            trackColor={colors.border}
            thumbColor={colors.brandPrimary}
            // Visible tick at the current level's throttle floor so
            // writers can still see where the legal minimum sits.
            // The detent that used to park the thumb there is gone
            // — the floor clamp still lives in game logic (step()
            // forces `effectiveThrottle = max(floor, ctrl.throttle)`),
            // but the slider itself is now fully continuous for
            // fine-grained speed control during tight dodges.
            tickValues={throttleFloor ? [throttleFloor(level)] : undefined}
          />
        </View>
        {/* FORWARD / REVERSE labels sandwich the arrow buttons so
            the direction cluster reads top-to-bottom as a legend. */}
        <View style={styles.directionColumn}>
          <Text style={styles.directionLabel}>FORWARD</Text>
          <View style={styles.btnColumn}>
            <MGCRoundButton
              icon="arrow-up"
              label="Forward"
              active={direction === "forward"}
              onPress={() => cycleDirection("fwd")}
              tint={colors.brandPrimary}
              testID="mgc-forward"
            />
            <MGCRoundButton
              icon="arrow-down"
              label="Reverse"
              active={direction === "reverse"}
              onPress={() => cycleDirection("rev")}
              tint="#B45309"
              testID="mgc-reverse"
            />
          </View>
          <Text style={styles.directionLabel}>REVERSE</Text>
        </View>
      </View>
      <BankTapper
        onTap={pulseBank}
        onDoubleTap={() => noteBankTap("right")}
        testID="mgc-bank-right"
      />
    </View>
  );

  const [clusterA, clusterB] =
    handedness === "right" ? [leftCluster, rightCluster] : [rightCluster, leftCluster];

  const backBtn = onBack ? (
    <TouchableOpacity
      onPress={onBack}
      style={styles.hudPause}
      testID="mgc-back"
      accessibilityRole="button"
      accessibilityLabel="Back to the game page"
      hitSlop={8}
    >
      <Feather name="chevron-left" size={18} color={colors.onSurface} />
    </TouchableOpacity>
  ) : null;

  return (
    <MGCContext.Provider value={ctxValue}>
      <SafeAreaView
        style={styles.root}
        edges={Platform.OS === "web" ? [] : ["top", "bottom"]}
      >
        {/* Top HUD strip — Level + Pause per spec. We also
            softly surface title + letter for context. The pause
            chip and the SCORE/LIVES readout mirror their sides
            when handedness flips, matching the left/right cluster
            swap below. */}
        <View style={styles.hud}>
          {handedness === "right" ? (
            <View style={styles.hudLeftRow}>
            {backBtn}
            <TouchableOpacity
              onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              setPaused((p) => !p);
            }}
              style={styles.hudPause}
              testID="mgc-pause"
              accessibilityLabel={paused ? "Resume" : "Pause"}
            >
              <Feather
                name={paused ? "play" : "pause"}
                size={16}
                color={colors.onSurface}
              />
            </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.hudRight}>
              {/* Games push into these via `ref.setHud({...})` */}
              <Text style={styles.hudStat}>SCORE {hud.score}</Text>
              <Animated.Text
                style={[
                  styles.hudStat,
                  {
                    color: livesColor,
                    transform: [{ scale: livesScale }],
                  },
                ]}
              >
                LIVES {hud.lives}
              </Animated.Text>
            </View>
          )}
          <View style={styles.hudCenter}>
            <Text style={styles.hudTitle}>
              <Text style={styles.hudLetter}>{letter}</Text>
              {"  "}
              {title}
            </Text>
            {levelLabel ? (
              <Text style={styles.hudLevel} numberOfLines={1}>
                {levelLabel(level)}
              </Text>
            ) : (
              <Text style={styles.hudLevel}>
                LEVEL <Text style={styles.hudLevelNum}>{level}</Text> / {maxLevel}
              </Text>
            )}
          </View>
          {handedness === "right" ? (
            <View style={styles.hudRight}>
              {/* Games push into these via `ref.setHud({...})` */}
              <Text style={styles.hudStat}>SCORE {hud.score}</Text>
              <Animated.Text
                style={[
                  styles.hudStat,
                  {
                    color: livesColor,
                    transform: [{ scale: livesScale }],
                  },
                ]}
              >
                LIVES {hud.lives}
              </Animated.Text>
            </View>
          ) : (
            <View style={styles.hudLeftRow}>
            <TouchableOpacity
              onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
              setPaused((p) => !p);
            }}
              style={styles.hudPause}
              testID="mgc-pause"
              accessibilityLabel={paused ? "Resume" : "Pause"}
            >
              <Feather
                name={paused ? "play" : "pause"}
                size={16}
                color={colors.onSurface}
              />
            </TouchableOpacity>
            {backBtn}
            </View>
          )}
        </View>

        {/* Three-column body */}
        <View style={styles.body}>
          {clusterA}
          <View style={styles.playSurface} testID="mgc-play-surface">
            {paused && !renderPause ? (
              <View style={styles.pauseOverlay}>
                <Feather name="pause" size={34} color={colors.onSurface} />
                <Text style={styles.pauseText}>Paused</Text>
              </View>
            ) : null}
            {children}
          </View>
          {clusterB}
        </View>

        {/* Flasher — shown briefly during a hand swap */}
        {flashVisible ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.flasher,
              {
                opacity: flashAnim,
              },
            ]}
          >
            <Text style={styles.flasherText}>CONTROLS INVERTED</Text>
          </Animated.View>
        ) : null}
        {paused && renderPause
          ? renderPause({ resume: () => setPaused(false), hud, level })
          : null}
      </SafeAreaView>
    </MGCContext.Provider>
  );
});

// ----------------------------------------------------------------- //
// Styles                                                            //
// ----------------------------------------------------------------- //

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  hud: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    gap: 10,
  },
  hudPause: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  hudLeftRow: { flexDirection: "row", gap: 8 },
  hudCenter: {
    flex: 1,
    alignItems: "center",
  },
  hudTitle: {
    color: colors.onSurface,
    fontSize: 13,
    fontWeight: "800",
    letterSpacing: 0.4,
  },
  hudLetter: {
    color: colors.brandPrimary,
    fontWeight: "900",
  },
  hudLevel: {
    color: colors.muted,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1.2,
    marginTop: 1,
  },
  hudLevelNum: {
    color: colors.brandPrimary,
    fontSize: 12,
  },
  hudRight: {
    flexDirection: "row",
    gap: 10,
  },
  hudStat: {
    color: colors.muted,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.8,
  },
  body: {
    flex: 1,
    flexDirection: "row",
    padding: 10,
    gap: 10,
  },
  cluster: {
    gap: 10,
    alignItems: "center",
    justifyContent: "flex-end",
  },
  topRow: {
    flexDirection: "row",
    gap: 10,
    alignItems: "center",
    // Allow absolutely-positioned vertical slider labels (negative
    // left/right offsets) to paint outside the slider's bounding box.
    overflow: "visible",
  },
  btnColumn: {
    gap: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  // "GAME LEVELS" rail label — stacks top-to-bottom beside the ±
  // round buttons so writers understand what the two buttons do.
  // Space characters are rendered as a small middle-dot to keep
  // the two words visually separated without needing a line break.
  levelsRail: {
    alignItems: "center",
    justifyContent: "center",
    width: 14,
    gap: 1,
  },
  levelsRailChar: {
    color: "#000",
    fontSize: 11,
    fontWeight: "900",
    lineHeight: 12,
    textAlign: "center",
  },
  levelsRailSpace: {
    fontSize: 8,
    color: colors.muted,
    lineHeight: 10,
  },
  // Column that wraps the direction buttons with a "FORWARD" label
  // above and "REVERSE" label below, so the two arrows read as a
  // labelled direction cluster.
  directionColumn: {
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  directionLabel: {
    color: "#000",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.4,
    textAlign: "center",
  },
  // Vertical column that stacks a pause/resume button directly above
  // the throttle slider, so the right-thumb can halt play without
  // reaching across the device to the top-left HUD pause.
  throttleColumn: {
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 6,
  },
  throttlePauseBtn: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: colors.onSurface,
    backgroundColor: colors.surface,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    minWidth: 68,
    justifyContent: "center",
  },
  throttlePauseLabel: {
    color: colors.onSurface,
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.1,
  },
  // Tinted outline when either pitch or bank is off-centre, hinting
  // "tap me to trim level flight in one motion".
  levelBtnActive: {
    borderColor: "#EA580C",
    backgroundColor: "rgba(234,88,12,0.12)",
  },
  roundBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
  },
  // Wrapper around the round button so the glow halo (absolutely-
  // positioned, 1.2× the button's size) can paint beneath without
  // inflating the button's hit area or layout.
  roundBtnWrap: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  roundBtnGlow: {
    position: "absolute",
    width: 44,
    height: 44,
    borderRadius: 22,
  },
  sliderTrack: {
    borderRadius: 10,
    justifyContent: "center",
    position: "relative",
    // `visible` (was `hidden`) so the vertical label column can
    // paint outside the track; the thumb never leaves the track so
    // nothing bleeds that we care about hiding.
    overflow: "visible",
  },
  sliderCenterTick: {
    position: "absolute",
    backgroundColor: colors.muted,
    opacity: 0.4,
  },
  sliderDetentTick: {
    position: "absolute",
    // High-contrast orange so the tick stays visible against the
    // light grey track and darker thumb — mirrors the orange
    // scrollbar vocabulary used elsewhere in the app.
    backgroundColor: "#EA580C",
    borderRadius: 1,
  },
  sliderThumb: {
    position: "absolute",
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowOffset: { width: 0, height: 1 },
    shadowRadius: 2,
    elevation: 2,
  },
  sliderLabel: {
    // Legacy horizontal label — kept for any caller that still
    // references it. The active path is now sliderLabelHorizontal.
    position: "absolute",
    alignSelf: "center",
    color: "#000",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 2,
    top: 4,
  },
  // Horizontal slider labels: letters spread edge-to-edge along the
  // track so the word "BANK" (or whatever the pedal is named)
  // reaches both ends of its slider. Black, bold, impossible to miss.
  sliderLabelHorizontal: {
    position: "absolute",
    left: 10,
    right: 10,
    top: 0,
    bottom: 0,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  sliderLabelCharHorizontal: {
    color: "#000",
    fontSize: 12,
    fontWeight: "900",
    letterSpacing: 0,
    textAlign: "center",
  },
  // Vertical slider labels: one character per row, spread top-to-
  // bottom along the full track length. Floats *outside* the track
  // on `labelSide` so the thumb never covers mid-word letters.
  sliderLabelVertical: {
    position: "absolute",
    top: 4,
    bottom: 4,
    width: 14,
    alignItems: "center",
    justifyContent: "space-between",
  },
  sliderLabelCharVertical: {
    color: "#000",
    fontSize: 12,
    fontWeight: "900",
    letterSpacing: 0,
    lineHeight: 13,
    textAlign: "center",
  },
  playSurface: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "hidden",
  },
  pauseOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(0,0,0,0.35)",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 10,
    gap: 6,
  },
  pauseText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "800",
    letterSpacing: 1.2,
  },
  flasher: {
    position: "absolute",
    top: "40%",
    alignSelf: "center",
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: "#DC2626",
    borderRadius: 8,
  },
  flasherText: {
    color: "#fff",
    fontWeight: "900",
    letterSpacing: 2,
    fontSize: 14,
  },
});
