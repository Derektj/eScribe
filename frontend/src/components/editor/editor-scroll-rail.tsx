// Editor-only scroll rail. Replaces the chunky orange app-wide bar on
// the writing screen with something calmer that does more:
//
//   • Slim tinted track + thumb in the tier's brand colour. Rests at
//     low opacity, brightens while you scroll, widens under your thumb.
//   • Touch anywhere on the rail to jump there; drag to scrub.
//   • While scrubbing, a bubble shows "Page 3 of 7" and the nearest
//     heading, so you always know where you'll land.
//   • Heading ticks (H1 longer than H2/H3) mark where chapters live.
//   • A "back to top" button fades in once you're a screen or more down.
//
// Positions of headings / page breaks come from the WebView (see
// LAYOUT_PROBE_SCRIPT in the editor screen), already converted into
// scroll-content Y coordinates by the parent.

import Feather from "@react-native-vector-icons/feather";
import * as Haptics from "expo-haptics";
import { memo, useCallback, useMemo, useRef, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  type AnimatedRef,
  runOnJS,
  scrollTo,
  type SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from "react-native-reanimated";

import { useTheme } from "@/src/theme";

export interface RailHeading {
  y: number;
  level: number;
  text: string;
}

interface Props {
  scrollRef: AnimatedRef<any>;
  scrollY: SharedValue<number>;
  viewportH: number;
  contentH: number;
  headings: RailHeading[];
  /** Scroll-content Y of every page break. */
  pageBreaks: number[];
  accent?: string;
  /** Reading-theme text colour (keeps the track legible on dark). */
  ink?: string;
  /** Draw heading tick marks beside the track (editor only; list pages
   *  keep a clean rail and still name the section in the bubble). */
  showTicks?: boolean;
  /** Keep the rail faintly visible at rest instead of fading back. */
  alwaysVisible?: boolean;
}

const PAD = 10;
const HIT_W = 30;

function EditorScrollRailBase({
  scrollRef,
  scrollY,
  viewportH,
  contentH,
  headings,
  pageBreaks,
  accent,
  ink = "#1C1C1A",
  showTicks = true,
  alwaysVisible = false,
}: Props) {
  const { colors } = useTheme();
  const brand = accent ?? colors.brandPrimary;
  const trackH = Math.max(0, viewportH - PAD * 2);
  const scrollable = Math.max(1, contentH - viewportH);
  const enabled = contentH > viewportH + 8 && trackH > 80;
  const thumbH = Math.max(44, Math.min(trackH, (viewportH / Math.max(1, contentH)) * trackH));
  const maxThumb = Math.max(1, trackH - thumbH);

  const active = useSharedValue(0); // finger on rail
  const awake = useSharedValue(0); // recently scrolled
  const [bubble, setBubble] = useState<{ page: string; heading: string } | null>(null);
  const [showTop, setShowTop] = useState(false);
  const lastBubbleKey = useRef("");

  const thumbTop = useDerivedValue(() =>
    Math.min(maxThumb, Math.max(0, (scrollY.value / scrollable) * maxThumb)),
  );

  // Wake the rail on scroll, then let it settle back down.
  useAnimatedReaction(
    () => Math.round(scrollY.value),
    (cur, prev) => {
      if (prev === null || cur === prev) return;
      awake.value = withTiming(1, { duration: 120 }, () => {
        awake.value = withDelay(900, withTiming(0, { duration: 500 }));
      });
    },
  );

  const describe = useCallback(
    (y: number) => {
      const probe = y + viewportH * 0.35;
      const total = pageBreaks.length + 1;
      const page = pageBreaks.filter((p) => p <= probe).length + 1;
      let heading = "";
      for (const h of headings) {
        if (h.y <= probe) heading = h.text;
        else break;
      }
      const key = `${page}|${heading}`;
      if (key === lastBubbleKey.current) return;
      lastBubbleKey.current = key;
      setBubble({ page: total > 1 ? `Page ${page} of ${total}` : `${Math.round((y / scrollable) * 100)}%`, heading });
      if (Platform.OS === "ios") Haptics.selectionAsync().catch(() => {});
    },
    [headings, pageBreaks, viewportH, scrollable],
  );

  useAnimatedReaction(
    () => scrollY.value > viewportH * 1.2,
    (cur, prev) => {
      if (cur !== prev) runOnJS(setShowTop)(cur);
    },
    [viewportH],
  );

  useAnimatedReaction(
    () => (active.value > 0.5 ? Math.round(scrollY.value / 12) : -1),
    (cur, prev) => {
      if (cur >= 0 && cur !== prev) runOnJS(describe)(scrollY.value);
    },
    [describe],
  );

  const clearBubble = useCallback(() => {
    lastBubbleKey.current = "";
    setBubble(null);
  }, []);

  const seek = (touchY: number) => {
    "worklet";
    const top = Math.min(maxThumb, Math.max(0, touchY - PAD - thumbH / 2));
    scrollTo(scrollRef, 0, (top / maxThumb) * scrollable, false);
  };

  const pan = Gesture.Pan()
    .minDistance(0)
    .shouldCancelWhenOutside(false)
    .onBegin((e) => {
      active.value = withSpring(1, { damping: 16, stiffness: 260 });
      seek(e.y);
    })
    .onUpdate((e) => seek(e.y))
    .onFinalize(() => {
      active.value = withTiming(0, { duration: 260 });
      runOnJS(clearBubble)();
    });

  const railStyle = useAnimatedStyle(() => ({
    opacity: (alwaysVisible ? 0.75 : 0.6) + (alwaysVisible ? 0.25 : 0.4) * Math.max(active.value, awake.value),
  }));
  const trackStyle = useAnimatedStyle(() => ({
    width: 4 + active.value * 4,
  }));
  const thumbStyle = useAnimatedStyle(() => ({
    height: thumbH,
    width: 4 + active.value * 8,
    transform: [{ translateY: thumbTop.value }],
  }));
  const bubbleStyle = useAnimatedStyle(() => ({
    opacity: active.value,
    transform: [
      { translateY: PAD + thumbTop.value + thumbH / 2 - 26 },
      { scale: 0.9 + active.value * 0.1 },
    ],
  }));

  const ticks = useMemo(
    () =>
      (showTicks ? headings : []).slice(0, 80).map((h) => ({
        top: PAD + Math.min(1, Math.max(0, h.y / Math.max(1, contentH))) * trackH,
        w: h.level === 1 ? 10 : h.level === 2 ? 7 : 5,
      })),
    [headings, contentH, trackH, showTicks],
  );

  if (!enabled) return null;

  return (
    <>
      <Animated.View pointerEvents="box-none" style={[styles.root, railStyle]}>
        {ticks.map((t, i) => (
          <View
            key={i}
            pointerEvents="none"
            style={[styles.tick, { top: t.top, width: t.w, backgroundColor: brand }]}
          />
        ))}
        <GestureDetector gesture={pan}>
          <View style={styles.hit} testID="editor-scroll-rail">
            <Animated.View
              style={[
                styles.track,
                { top: PAD, height: trackH, backgroundColor: accent ? brand : ink, opacity: accent ? 0.18 : 0.08 },
                trackStyle,
              ]}
            />
            <Animated.View style={[styles.thumbWrap, { top: PAD }]}>
              <Animated.View style={[styles.thumb, { backgroundColor: brand }, thumbStyle]} />
            </Animated.View>
          </View>
        </GestureDetector>
        <Animated.View pointerEvents="none" style={[styles.bubble, bubbleStyle]}>
          {bubble ? (
            <>
              <Text style={[styles.bubblePage, { color: brand }]}>{bubble.page}</Text>
              {bubble.heading ? (
                <Text style={styles.bubbleHeading} numberOfLines={1}>
                  {bubble.heading}
                </Text>
              ) : null}
            </>
          ) : null}
        </Animated.View>
      </Animated.View>
      {showTop ? (
        <Pressable
          onPress={() => {
            if (Platform.OS === "ios") Haptics.selectionAsync().catch(() => {});
            // ScrollView has scrollTo; FlatList (Documents library) has scrollToOffset.
            const r = (scrollRef as any).current;
            if (r?.scrollTo) r.scrollTo({ y: 0, animated: true });
            else r?.scrollToOffset?.({ offset: 0, animated: true });
          }}
          style={({ pressed }) => [
            styles.topBtn,
            { borderColor: colors.border, backgroundColor: colors.surface },
            pressed && { transform: [{ scale: 0.92 }] },
          ]}
          accessibilityLabel="Back to top"
          testID="editor-back-to-top"
        >
          <Feather name="arrow-up" size={16} color={brand} />
        </Pressable>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  root: { position: "absolute", top: 0, bottom: 0, right: 0, width: 200 + HIT_W },
  hit: { position: "absolute", top: 0, bottom: 0, right: 0, width: HIT_W },
  track: { position: "absolute", right: 6, borderRadius: 4 },
  thumbWrap: { position: "absolute", right: 6, alignItems: "flex-end" },
  thumb: {
    borderRadius: 6,
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
  },
  tick: { position: "absolute", right: 14, height: 2, borderRadius: 1, opacity: 0.55 },
  bubble: {
    position: "absolute",
    top: 0,
    right: HIT_W + 4,
    maxWidth: 190,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 14,
    backgroundColor: "#FFFFFF",
    shadowColor: "#000",
    shadowOpacity: 0.16,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  bubblePage: { fontSize: 13, fontWeight: "800" },
  bubbleHeading: { fontSize: 12, color: "#4D4B46", marginTop: 1 },
  topBtn: {
    position: "absolute",
    right: HIT_W + 2,
    bottom: 12,
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
});

export const EditorScrollRail = memo(EditorScrollRailBase);
