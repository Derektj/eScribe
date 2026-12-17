// Shared "always-visible, chunky, DRAGGABLE right-side scrollbar"
// overlay used by both AppScrollView and AppFlatList. Centralising
// the thumb math and visual style here means the two wrappers stay
// in lockstep and any future design changes happen in one place.
//
// What the overlay provides:
//   * Always-visible thick right rail (14px default, 20px when
//     `thick` is set) — writers can see at a glance how far down a
//     long list they are, even on the web preview where the native
//     scroll indicator is a hairline that disappears quickly.
//   * Draggable thumb — mouse / touch on the thumb and scrub up or
//     down scrolls the underlying list 1:1 with the gesture.
//   * Tap-to-jump — tapping anywhere on the track centres the thumb
//     on the tap and animates the list to that position.
//
// Nuances that tripped earlier iterations:
//   * `e.nativeEvent.locationY` on react-native-web Pressable is
//     undefined; we use `pageY` minus the track's measured page
//     position instead.
//   * PanResponder is created once in `useRef`, which means it
//     captures the first-render (all-zero) scroll maths unless we
//     stash them in refs that update every render.
//   * On the web, a drag that leaves a Range text-selection behind
//     causes react-native-web to terminate the next PanResponder
//     gesture; `userSelect: "none"` on the track blocks that.
//   * A mouseup after a drag also fires an onPress on the track
//     (would snap-to-top). We stash `dragging = true` for 120ms
//     after release to suppress the trailing tap.

import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  Animated,
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
  PanResponder,
  Platform,
  Pressable,
  View,
} from "react-native";
import { accentAlpha, mee, tierStyles } from "@/src/theme";

const TRACK_WIDTH = 20;
const TRACK_WIDTH_THICK = 28;
const MIN_THUMB_HEIGHT = 56;

type ScrollableLike = {
  scrollTo?: (opts: { y: number; animated?: boolean }) => void;
  scrollToOffset?: (opts: { offset: number; animated?: boolean }) => void;
};

/**
 * `scrollRef` is an opaque imperative handle; the hook calls either
 * `scrollTo` (ScrollView) or `scrollToOffset` (FlatList) depending on
 * which method exists, so the same overlay can drive either kind.
 */
export function useScrollbarThumb(
  scrollRef?: React.RefObject<ScrollableLike | null>,
) {
  const [viewportH, setViewportH] = useState(0);
  const [contentH, setContentH] = useState(0);
  const thumbTop = useRef(new Animated.Value(0)).current;
  const thumbTopValueRef = useRef(0);

  useEffect(() => {
    const id = thumbTop.addListener(({ value }) => {
      thumbTopValueRef.current = value;
    });
    return () => thumbTop.removeListener(id);
  }, [thumbTop]);

  const needsThumb = contentH > viewportH + 1;
  const thumbHeight = needsThumb
    ? Math.max(MIN_THUMB_HEIGHT, (viewportH / contentH) * viewportH)
    : 0;
  const maxTop = Math.max(0, viewportH - thumbHeight);
  const scrollable = Math.max(1, contentH - viewportH);

  // Latest-render refs so the PanResponder (captured once in useRef)
  // always reads current maths instead of a stale snapshot.
  const maxTopRef = useRef(maxTop);
  const scrollableRef = useRef(scrollable);
  const viewportHRef = useRef(viewportH);
  const thumbHeightRef = useRef(thumbHeight);
  maxTopRef.current = maxTop;
  scrollableRef.current = scrollable;
  viewportHRef.current = viewportH;
  thumbHeightRef.current = thumbHeight;

  const scrollToY = useCallback(
    (y: number, animated: boolean) => {
      const inst = scrollRef?.current;
      if (!inst) return;
      if (typeof inst.scrollToOffset === "function") {
        inst.scrollToOffset({ offset: y, animated });
      } else if (typeof inst.scrollTo === "function") {
        inst.scrollTo({ y, animated });
      }
    },
    [scrollRef],
  );

  const onScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (contentH <= viewportH + 1) return;
      const y = e.nativeEvent.contentOffset.y;
      const scrollRange = Math.max(1, contentH - viewportH);
      const ratio = Math.min(1, Math.max(0, y / scrollRange));
      thumbTop.setValue(ratio * maxTop);
    },
    [contentH, viewportH, maxTop, thumbTop],
  );

  const onLayout = useCallback((e: LayoutChangeEvent) => {
    setViewportH(e.nativeEvent.layout.height);
  }, []);

  const onContentSizeChange = useCallback((_w: number, h: number) => {
    setContentH(h);
  }, []);

  return {
    needsThumb,
    thumbHeight,
    thumbTop,
    onScroll,
    onLayout,
    onContentSizeChange,
    // Imperative handles for ScrollbarTrack:
    _refs: {
      thumbTopValueRef,
      maxTopRef,
      scrollableRef,
      viewportHRef,
      thumbHeightRef,
      scrollToY,
    },
  };
}

type TrackProps = {
  thumbHeight: number;
  thumbTop: Animated.Value;
  thick?: boolean;
  thumbColor?: string;
  trackColor?: string;
  // The refs bundle returned by useScrollbarThumb. Omitting it falls
  // back to a non-interactive (read-only) indicator.
  interactive?: ReturnType<typeof useScrollbarThumb>["_refs"];
  // Positions (0..1 along the scrollable content) to paint fixed
  // notch markers on the track — used by the editor to show where
  // H1/H2/H3 headings sit so writers can jump straight to a chapter.
  markers?: number[];
};

export function ScrollbarTrack({
  thumbHeight,
  thumbTop,
  thick,
  // Orange thumb across the whole app — pinned to the Blueprint
  // terracotta so the bar reads the same regardless of which tier
  // palette the user has selected (brandPrimary shifts per tier).
  // Chosen to be impossible-to-miss: saturated orange thumb on a
  // tinted orange track with a dark outline for legibility against
  // every background in the app (cream, paper, dark modes).
  thumbColor = mee.orange,
  trackColor = accentAlpha(0.22),
  interactive,
  markers,
}: TrackProps) {
  const trackW = thick ? TRACK_WIDTH_THICK : TRACK_WIDTH;
  const trackRef = useRef<React.ComponentRef<typeof View>>(null);
  const trackPageYRef = useRef(0);
  const measureTrack = useCallback(() => {
    trackRef.current?.measureInWindow?.(
      (_x: number, y: number) => {
        trackPageYRef.current = y;
      },
    );
  }, []);

  // Drag-release suppresses the trailing track tap for 120ms.
  const draggingRef = useRef(false);
  const dragStartThumbTopRef = useRef(0);

  const scrollbarPan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !!interactive,
      onMoveShouldSetPanResponder: () => !!interactive,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        if (!interactive) return;
        dragStartThumbTopRef.current = interactive.thumbTopValueRef.current;
        draggingRef.current = false;
      },
      onPanResponderMove: (_, gesture) => {
        if (!interactive) return;
        const maxT = interactive.maxTopRef.current;
        if (maxT <= 0) return;
        if (Math.abs(gesture.dy) > 2) draggingRef.current = true;
        const nextTop = Math.max(
          0,
          Math.min(maxT, dragStartThumbTopRef.current + gesture.dy),
        );
        const ratio = interactive.scrollableRef.current / maxT;
        interactive.scrollToY(nextTop * ratio, false);
      },
      onPanResponderRelease: () => {
        if (draggingRef.current) {
          setTimeout(() => {
            draggingRef.current = false;
          }, 120);
        }
      },
    }),
  ).current;

  const handleTrackTap = useCallback(
    (pageY: number) => {
      if (!interactive) return;
      if (draggingRef.current) return;
      const maxT = interactive.maxTopRef.current;
      if (maxT <= 0 || interactive.viewportHRef.current <= 0) return;
      const localY = pageY - trackPageYRef.current;
      const targetTranslate = Math.max(
        0,
        Math.min(maxT, localY - interactive.thumbHeightRef.current / 2),
      );
      const ratio = interactive.scrollableRef.current / maxT;
      interactive.scrollToY(targetTranslate * ratio, true);
    },
    [interactive],
  );

  if (!interactive) {
    // Legacy non-interactive mode for callers that haven't passed the
    // refs bundle (keeps older imports from this file working).
    return (
      <View
        pointerEvents="none"
        style={[
          styles.track,
          {
            width: trackW,
            borderRadius: trackW / 2,
            backgroundColor: trackColor,
          },
        ]}
      >
        <Animated.View
          style={[
            styles.thumb,
            {
              width: Math.max(6, trackW - 4),
              left: 2,
              borderRadius: Math.max(3, (trackW - 4) / 2),
              height: thumbHeight,
              backgroundColor: thumbColor,
              transform: [{ translateY: thumbTop }],
            },
          ]}
        />
      </View>
    );
  }

  return (
    <Pressable
      ref={trackRef}
      style={[
        styles.track,
        {
          width: trackW,
          borderRadius: trackW / 2,
          backgroundColor: trackColor,
        },
      ]}
      onLayout={measureTrack}
      onPress={(e) => handleTrackTap(e.nativeEvent.pageY)}
      hitSlop={{ left: 10, right: 6, top: 0, bottom: 0 }}
      testID="chunky-scrollbar"
    >
      {/* Heading-break notches — drawn on the track behind the thumb
          so writers can see where every chapter sits at a glance.
          Positions are 0..1 along the scrollable content. */}
      {markers?.map((m, i) => {
        const pct = Math.max(0, Math.min(1, m)) * 100;
        return (
          <View
            key={`marker-${i}`}
            pointerEvents="none"
            style={[
              styles.marker,
              { top: `${pct}%` },
            ]}
          />
        );
      })}
      <Animated.View
        style={[
          styles.thumb,
          {
            width: Math.max(10, trackW - 4),
            left: 2,
            borderRadius: Math.max(5, (trackW - 4) / 2),
            height: thumbHeight,
            backgroundColor: thumbColor,
            borderWidth: 1,
            borderColor: "rgba(255,255,255,0.35)",
            alignItems: "center",
            justifyContent: "center",
            transform: [{ translateY: thumbTop }],
          },
        ]}
        {...scrollbarPan.panHandlers}
      >
        <View style={styles.grip} />
        <View style={styles.grip} />
        <View style={styles.grip} />
      </Animated.View>
    </Pressable>
  );
}

const styles = tierStyles(() => ({
  track: {
    position: "absolute",
    top: 4,
    bottom: 4,
    right: 4,
    borderWidth: 1.5,
    borderColor: accentAlpha(0.45),
    zIndex: 5,
    // React-native-web: block the text-selection teardown that
    // terminates subsequent PanResponder gestures.
    ...(Platform.OS === "web" ? ({ userSelect: "none" } as any) : null),
  },
  thumb: {
    position: "absolute",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.28,
    shadowRadius: 3,
    elevation: 3,
    gap: 4,
  },
  grip: {
    width: 7,
    height: 2,
    borderRadius: 1,
    backgroundColor: "rgba(255,255,255,0.9)",
  },
  // Heading-break notch: a dark horizontal bar painted across the
  // orange track so the writer sees where every H1/H2/H3 lives.
  marker: {
    position: "absolute",
    left: 1,
    right: 1,
    height: 2,
    marginTop: -1,
    backgroundColor: "rgba(15,23,42,0.6)",
    borderRadius: 1,
  },
}));
