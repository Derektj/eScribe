// Swipe from the left edge to leave a page, on Android too.
//
// iOS gets this from the native stack (see screenOptions in
// app/_layout.tsx, which makes the swipe work across the whole page).
// Android only has the system back gesture, which phones on 3-button
// navigation don't have, so this adds a thin strip on the left edge of
// every pushed page: drag it to the right and an orange arrow bubble
// follows the finger; let go past the line (or flick) to go back.
//
// Not on the tab screens (nothing to go back to), the start page, or
// inside a SaliHub game, where the edge belongs to the game.
import Feather from "@react-native-vector-icons/feather";
import * as Haptics from "expo-haptics";
import { router, useSegments } from "expo-router";
import { useCallback } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { mee, tierStyles } from "@/src/theme";

const EDGE = 22; // touch strip width
const TRIGGER = 84; // drag distance that counts as "go back"

export function SwipeBack() {
  const segments = useSegments() as string[];
  const insets = useSafeAreaInsets();
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const armed = useSharedValue(0);

  const first = segments[0] ?? "";
  const inGame = first === "salihub" && segments.includes("play");
  const enabled =
    Platform.OS === "android" &&
    !!first &&
    first !== "(tabs)" &&
    first !== "start" &&
    first !== "index" &&
    !inGame;

  const goBack = useCallback(() => {
    if (router.canGoBack()) router.back();
  }, []);
  const buzz = useCallback(() => {
    Haptics.selectionAsync().catch(() => {});
  }, []);

  const pan = Gesture.Pan()
    .activeOffsetX(10)
    .failOffsetY([-24, 24])
    .onBegin((e) => {
      y.value = e.absoluteY;
    })
    .onUpdate((e) => {
      x.value = Math.max(0, e.translationX);
      const on = x.value > TRIGGER ? 1 : 0;
      if (on !== armed.value) {
        armed.value = on;
        if (on) runOnJS(buzz)();
      }
    })
    .onEnd((e) => {
      const go = e.translationX > TRIGGER || (e.velocityX > 900 && e.translationX > 30);
      if (go) runOnJS(goBack)();
      x.value = withTiming(0, { duration: 180 });
      armed.value = 0;
    })
    .onFinalize(() => {
      if (x.value !== 0) x.value = withTiming(0, { duration: 180 });
    });

  // A plain string for the worklet (never hand the live `mee` object to one).
  const accent = mee.orange;
  const bubble = useAnimatedStyle(() => {
    const p = interpolate(x.value, [0, TRIGGER], [0, 1], Extrapolation.CLAMP);
    return {
      opacity: interpolate(x.value, [0, 14, TRIGGER], [0, 0.6, 1], Extrapolation.CLAMP),
      top: y.value - 22,
      transform: [
        { translateX: interpolate(p, [0, 1], [-30, 14]) },
        { scale: armed.value ? 1.08 : interpolate(p, [0, 1], [0.7, 1]) },
      ],
      backgroundColor: armed.value ? accent : "#FFFFFF",
    };
  });
  const arrow = useAnimatedStyle(() => ({
    opacity: armed.value ? 0 : 1,
  }));
  const arrowOn = useAnimatedStyle(() => ({
    opacity: armed.value ? 1 : 0,
  }));

  if (!enabled) return null;

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <GestureDetector gesture={pan}>
        <View
          style={[styles.strip, { top: insets.top + 56, bottom: insets.bottom + 24 }]}
          collapsable={false}
        />
      </GestureDetector>
      <Animated.View pointerEvents="none" style={[styles.bubble, bubble]}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.center, arrow]}>
          <Feather name="chevron-left" size={24} color={mee.orange} />
        </Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, styles.center, arrowOn]}>
          <Feather name="chevron-left" size={24} color="#FFFFFF" />
        </Animated.View>
      </Animated.View>
    </View>
  );
}

const styles = tierStyles(() => ({
  strip: { position: "absolute", left: 0, width: EDGE },
  bubble: {
    position: "absolute",
    left: 0,
    width: 44,
    height: 44,
    borderRadius: 22,
    shadowColor: "#000",
    shadowOpacity: 0.16,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 6,
  },
  center: { alignItems: "center", justifyContent: "center" },
}));
