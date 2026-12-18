// Drive's "Start writing" dock, and the play button it shrinks into.
//
// derek's idea: swipe the dock in any direction and it shrinks into a
// round play button that lands where you flicked it. Like the editor's
// "Aa" bubble you can drag it anywhere; on release it glides to the
// nearest side and the spot is remembered between visits.
//   • Tap the play button: start writing, same as the big button.
//   • Hold it: the full dock grows back out of it.
//
// Both pieces live in one layer over the Drive page so the shrink and
// the grow can animate between the dock's spot and the bubble's spot.

import Feather from "@react-native-vector-icons/feather";
import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from "react-native-reanimated";

import { storage } from "@/src/utils/storage";

export const GO_BUBBLE = 62;
const KEY = "drive.go.mini.v1";

type Side = "left" | "right";
type Spot = { side: Side; yFrac: number };
type Saved = { mini: boolean; spot: Spot };

const DEFAULT_SPOT: Spot = { side: "right", yFrac: 1 };

function buzz(kind: "light" | "medium" = "light") {
  if (Platform.OS === "web") return;
  Haptics.impactAsync(
    kind === "medium"
      ? Haptics.ImpactFeedbackStyle.Medium
      : Haptics.ImpactFeedbackStyle.Light,
  ).catch(() => {});
}

/** Remembers whether the dock is tucked away, and where the bubble sits. */
export function useGoDockState() {
  const [state, setState] = useState<Saved>({ mini: false, spot: DEFAULT_SPOT });
  useEffect(() => {
    let alive = true;
    storage
      .getItem<string>(KEY, "")
      .then((raw) => {
        if (!alive || !raw) return;
        try {
          const s = JSON.parse(raw) as Saved;
          if (s && s.spot) setState(s);
        } catch {}
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  const save = useCallback((next: Saved) => {
    setState(next);
    storage.setItem(KEY, JSON.stringify(next)).catch(() => {});
  }, []);
  return { ...state, save };
}

type Bounds = { top: number; bottom: number; left: number; right: number };

export function GoDock({
  children,
  wrapStyle,
  area,
  bounds,
  mini,
  spot,
  onSave,
  busy,
  onGo,
  gradient,
  label,
}: {
  /** The full dock (title + Start writing button). */
  children: React.ReactNode;
  /** Style of the absolute row that holds the dock. */
  wrapStyle: StyleProp<ViewStyle>;
  /** Size of the Drive page. */
  area: { w: number; h: number };
  /** Space to keep clear around the bubble. */
  bounds: Bounds;
  mini: boolean;
  spot: Spot;
  onSave: (s: Saved) => void;
  busy: boolean;
  onGo: () => void;
  /** Brand gradient for the bubble, light to deep. */
  gradient: [string, string];
  /** What Start writing will open, for screen readers. */
  label: string;
}) {
  const reduceMotion = useReducedMotion();
  const ready = area.w > 0 && area.h > 0;

  // Bubble geometry (top-left corner of the bubble, in page coordinates).
  const minX = bounds.left;
  const maxX = Math.max(minX, area.w - bounds.right - GO_BUBBLE);
  const minY = bounds.top;
  const maxY = Math.max(minY, area.h - bounds.bottom - GO_BUBBLE);
  const xFor = (s: Side) => (s === "left" ? minX : maxX);
  const yFor = (f: number) => minY + Math.max(0, Math.min(1, f)) * (maxY - minY);

  // Where the dock's centre is, so the shrink can aim from there.
  const wrapPos = useRef({ x: 0, y: 0 });
  const dockBox = useRef({ x: 0, y: 0, w: 0, h: 0 });
  const dockCX = useSharedValue(0);
  const dockCY = useSharedValue(0);
  const dockW = useSharedValue(1);
  const syncDock = () => {
    const d = dockBox.current;
    dockCX.value = wrapPos.current.x + d.x + d.w / 2;
    dockCY.value = wrapPos.current.y + d.y + d.h / 2;
    dockW.value = Math.max(1, d.w);
  };

  // ── Dock: follows the finger, then shrinks into the bubble ──
  const dx = useSharedValue(0);
  const dy = useSharedValue(0);
  const dScale = useSharedValue(1);
  const dFade = useSharedValue(mini ? 0 : 1);
  const [hint, setHint] = useState(false);
  const hintTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (hintTimer.current) clearTimeout(hintTimer.current);
    },
    [],
  );

  // Keep the dock hidden when the page opens already tucked away.
  useEffect(() => {
    if (mini) dFade.value = 0;
  }, [mini, dFade]);

  const finishMinimize = useCallback(
    (side: Side, y: number) => {
      buzz("medium");
      const f = maxY > minY ? (y - minY) / (maxY - minY) : 1;
      onSave({ mini: true, spot: { side, yFrac: Math.max(0, Math.min(1, f)) } });
      setHint(true);
      if (hintTimer.current) clearTimeout(hintTimer.current);
      hintTimer.current = setTimeout(() => setHint(false), 3200);
    },
    [maxY, minY, onSave],
  );

  const dockPan = Gesture.Pan()
    .enabled(!mini && ready)
    .activeOffsetX([-14, 14])
    .activeOffsetY([-14, 14])
    .onUpdate((e) => {
      dx.value = e.translationX * 0.8;
      dy.value = e.translationY * 0.8;
      const pull = Math.min(1, Math.hypot(e.translationX, e.translationY) / 260);
      dScale.value = 1 - pull * 0.25;
    })
    .onEnd((e) => {
      const dist = Math.hypot(e.translationX, e.translationY);
      const speed = Math.hypot(e.velocityX, e.velocityY);
      if (dist < 60 && speed < 650) {
        dx.value = withSpring(0, { damping: 16, stiffness: 220 });
        dy.value = withSpring(0, { damping: 16, stiffness: 220 });
        dScale.value = withSpring(1, { damping: 16, stiffness: 220 });
        return;
      }
      // Land where the flick was heading, then hug the nearest side.
      const aimX = dockCX.value + e.translationX + e.velocityX * 0.15;
      const aimY = dockCY.value + e.translationY + e.velocityY * 0.15;
      const side: Side = aimX < area.w / 2 ? "left" : "right";
      const bx = side === "left" ? minX : maxX;
      const by = Math.max(minY, Math.min(maxY, aimY - GO_BUBBLE / 2));
      const tx = bx + GO_BUBBLE / 2 - dockCX.value;
      const ty = by + GO_BUBBLE / 2 - dockCY.value;
      const cfg = { duration: 260, easing: Easing.bezier(0.3, 0, 0.2, 1) };
      dx.value = withTiming(tx, cfg);
      dy.value = withTiming(ty, cfg);
      dScale.value = withTiming(GO_BUBBLE / dockW.value, cfg);
      dFade.value = withTiming(0, { duration: 260 }, (done) => {
        if (done) runOnJS(finishMinimize)(side, by);
      });
    });

  const dockStyle = useAnimatedStyle(() => ({
    opacity: dFade.value,
    transform: [
      { translateX: dx.value },
      { translateY: dy.value },
      { scale: dScale.value },
    ],
  }));

  // ── Bubble ──
  const bx = useSharedValue(xFor(spot.side));
  const by = useSharedValue(yFor(spot.yFrac));
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const lifted = useSharedValue(0);
  const pulse = useSharedValue(0);
  const [side, setSide] = useState<Side>(spot.side);

  // Place the bubble when the page size or saved spot changes.
  useEffect(() => {
    if (!ready) return;
    bx.value = xFor(spot.side);
    by.value = yFor(spot.yFrac);
    setSide(spot.side);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, area.w, area.h, spot.side, spot.yFrac, minX, maxX, minY, maxY]);

  useEffect(() => {
    if (!mini || reduceMotion) {
      pulse.value = 0;
      return;
    }
    pulse.value = 0;
    pulse.value = withRepeat(
      withTiming(1, { duration: 1800, easing: Easing.out(Easing.quad) }),
      -1,
      false,
    );
  }, [mini, reduceMotion, pulse]);

  const restore = useCallback(() => {
    buzz("medium");
    setHint(false);
    // Grow the dock back out of the bubble.
    dx.value = bx.value + GO_BUBBLE / 2 - dockCX.value;
    dy.value = by.value + GO_BUBBLE / 2 - dockCY.value;
    dScale.value = GO_BUBBLE / dockW.value;
    dFade.value = 0;
    const spring = { damping: 18, stiffness: 190 };
    dx.value = withSpring(0, spring);
    dy.value = withSpring(0, spring);
    dScale.value = withSpring(1, spring);
    dFade.value = withTiming(1, { duration: 200 });
    onSave({ mini: false, spot });
  }, [bx, by, dockCX, dockCY, dockW, dx, dy, dScale, dFade, onSave, spot]);

  const go = useCallback(() => {
    if (busy) return;
    setHint(false);
    onGo();
  }, [busy, onGo]);

  const moved = useCallback(
    (s: Side, y: number) => {
      setSide(s);
      const f = maxY > minY ? (y - minY) / (maxY - minY) : 1;
      onSave({ mini: true, spot: { side: s, yFrac: Math.max(0, Math.min(1, f)) } });
    },
    [maxY, minY, onSave],
  );
  const hideHint = useCallback(() => setHint(false), []);

  const bubblePan = Gesture.Pan()
    .minDistance(6)
    .onStart(() => {
      startX.value = bx.value;
      startY.value = by.value;
      lifted.value = withSpring(1, { damping: 14, stiffness: 240 });
      runOnJS(hideHint)();
    })
    .onUpdate((e) => {
      bx.value = Math.max(0, Math.min(area.w - GO_BUBBLE, startX.value + e.translationX));
      by.value = Math.max(minY, Math.min(maxY, startY.value + e.translationY));
    })
    .onEnd((e) => {
      const toLeft = bx.value + GO_BUBBLE / 2 + e.velocityX * 0.1 < area.w / 2;
      bx.value = withSpring(toLeft ? minX : maxX, { damping: 16, stiffness: 180 });
      runOnJS(moved)(toLeft ? "left" : "right", by.value);
    })
    .onFinalize(() => {
      lifted.value = withTiming(0, { duration: 220 });
    });
  const bubbleHold = Gesture.LongPress()
    .minDuration(420)
    .onStart(() => {
      runOnJS(restore)();
    });
  const bubbleTap = Gesture.Tap()
    .maxDuration(420)
    .onEnd((_e, ok) => {
      if (ok) runOnJS(go)();
    });
  const bubbleGesture = Gesture.Race(
    bubblePan,
    Gesture.Exclusive(bubbleHold, bubbleTap),
  );

  const bubbleStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: bx.value },
      { translateY: by.value },
      { scale: 1 + lifted.value * 0.12 },
    ],
  }));
  const ringStyle = useAnimatedStyle(() => ({
    opacity: 0.45 * (1 - pulse.value),
    transform: [{ scale: 1 + pulse.value * 0.55 }],
  }));

  return (
    <>
      <View
        style={wrapStyle}
        pointerEvents={mini ? "none" : "box-none"}
        onLayout={(e: LayoutChangeEvent) => {
          wrapPos.current = {
            x: e.nativeEvent.layout.x,
            y: e.nativeEvent.layout.y,
          };
          syncDock();
        }}
      >
        <GestureDetector gesture={dockPan}>
          <Animated.View
            style={dockStyle}
            onLayout={(e: LayoutChangeEvent) => {
              const l = e.nativeEvent.layout;
              dockBox.current = { x: l.x, y: l.y, w: l.width, h: l.height };
              syncDock();
            }}
            accessibilityActions={[
              { name: "minimize", label: "Tuck into a play button" },
            ]}
            onAccessibilityAction={(ev) => {
              if (ev.nativeEvent.actionName === "minimize") {
                dFade.value = 0;
                finishMinimize(spot.side, yFor(spot.yFrac));
              }
            }}
          >
            {children}
          </Animated.View>
        </GestureDetector>
      </View>

      {mini && ready ? (
        <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
          <GestureDetector gesture={bubbleGesture}>
            <Animated.View
              entering={reduceMotion ? undefined : FadeIn.duration(160)}
              style={[s.bubbleBox, bubbleStyle]}
              accessible
              accessibilityRole="button"
              accessibilityLabel={`Start writing: opens ${label}`}
              accessibilityHint="Hold to bring back the full Start writing bar"
              accessibilityActions={[
                { name: "activate" },
                { name: "expand", label: "Show the full Start writing bar" },
              ]}
              onAccessibilityAction={(ev) => {
                if (ev.nativeEvent.actionName === "expand") restore();
                else go();
              }}
              testID="home-go-bubble"
            >
              <Animated.View
                pointerEvents="none"
                style={[s.ring, { borderColor: gradient[1] }, ringStyle]}
              />
              <View style={s.bubbleShadow}>
              <View style={s.bubble}>
                <LinearGradient
                  colors={gradient}
                  start={{ x: 0.1, y: 0 }}
                  end={{ x: 0.9, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
                <View style={s.gloss} pointerEvents="none" />
                {busy ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Feather
                    name="play"
                    size={25}
                    color="#fff"
                    style={{ marginLeft: 4 }}
                  />
                )}
              </View>
              </View>
              {hint ? (
                <Animated.View
                  entering={FadeIn.duration(200)}
                  exiting={FadeOut.duration(200)}
                  pointerEvents="none"
                  style={[
                    s.hint,
                    side === "left"
                      ? { left: GO_BUBBLE + 10 }
                      : { right: GO_BUBBLE + 10 },
                  ]}
                >
                  <Text style={s.hintText}>Tap to write · hold to open</Text>
                </Animated.View>
              ) : null}
            </Animated.View>
          </GestureDetector>
        </View>
      ) : null}
    </>
  );
}

const s = StyleSheet.create({
  bubbleBox: {
    position: "absolute",
    left: 0,
    top: 0,
    width: GO_BUBBLE,
    height: GO_BUBBLE,
  },
  ring: {
    position: "absolute",
    left: 0,
    top: 0,
    width: GO_BUBBLE,
    height: GO_BUBBLE,
    borderRadius: GO_BUBBLE / 2,
    borderWidth: 3,
  },
  bubble: {
    width: GO_BUBBLE,
    height: GO_BUBBLE,
    borderRadius: GO_BUBBLE / 2,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 3,
    borderColor: "rgba(255,255,255,0.9)",
  },
  bubbleShadow: {
    width: GO_BUBBLE,
    height: GO_BUBBLE,
    borderRadius: GO_BUBBLE / 2,
    backgroundColor: "#fff",
    shadowColor: "#000",
    shadowOpacity: 0.28,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 10,
  },
  gloss: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: "48%",
    backgroundColor: "rgba(255,255,255,0.2)",
  },
  hint: {
    position: "absolute",
    top: GO_BUBBLE / 2 - 16,
    height: 32,
    width: 196,
    borderRadius: 16,
    paddingHorizontal: 12,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "rgba(28,25,23,0.92)",
  },
  hintText: { color: "#fff", fontSize: 12, fontWeight: "700" },
});
