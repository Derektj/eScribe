// Reusable chunky right-rail scrollbar. Drop a `<ChunkyScrollView>`
// anywhere a `<ScrollView>` would normally go and the writer gets:
//   * a thick, always-visible track on the right edge,
//   * a draggable thumb that scrubs the underlying content, and
//   * tap-to-jump on the track that centres the thumb on the tap.
//
// This exists because the browser-preview + react-native-web combo
// renders the native scroll indicator as a hairline that disappears
// quickly, so writers can't tell there's more content below the fold
// (and in some sheet contexts the mouse wheel itself feels unreliable,
// forcing a keyboard-tab-to-scroll workaround).
//
// Interaction is the same shape as the SALIHUB landing page's own
// scrollbar — same refs-based math so drags work past the first frame,
// same `pageY` tap handling so taps don't collapse to NaN on web, and
// the same `userSelect: "none"` guard so a drag never leaves a Range
// selection behind that would terminate the next PanResponder gesture.

import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import {
  Animated,
  NativeScrollEvent,
  NativeSyntheticEvent,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  ScrollViewProps,
  StyleSheet,
  View,
} from "react-native";

import { useTheme } from "@/src/theme";

type Props = ScrollViewProps & {
  trackColor?: string;
  thumbColor?: string;
  /** Extra inset from the right edge (default 4px). */
  rightInset?: number;
};

/**
 * Drop-in replacement for <ScrollView vertical> that layers a thick
 * draggable scrollbar on the right edge. Horizontal mode falls
 * straight through to a plain ScrollView.
 */
export const ChunkyScrollView = forwardRef<ScrollView, Props>(
  function ChunkyScrollView(props, ref) {
    // Horizontal lists don't need a vertical rail.
    if (props.horizontal) {
      const { trackColor: _t, thumbColor: _c, rightInset: _r, ...rest } = props;
      return <ScrollView {...rest} ref={ref as React.ComponentProps<typeof ScrollView>["ref"]} />;
    }
    return <VerticalChunky {...props} ref={ref} />;
  },
);

const VerticalChunky = forwardRef<ScrollView, Props>(
  function VerticalChunky(props, ref) {
    const {
      children,
      onScroll,
      onContentSizeChange,
      onLayout,
      horizontal: _horizontal,
      scrollEventThrottle = 16,
      style,
      contentContainerStyle,
      trackColor,
      thumbColor,
      rightInset = 4,
      ...rest
    } = props;

    const { colors } = useTheme();
    const innerRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
    useImperativeHandle(ref, () => innerRef.current as unknown as ScrollView);

    const scrollY = useRef(new Animated.Value(0)).current;
    const scrollYValueRef = useRef(0);
    useEffect(() => {
      const id = scrollY.addListener(({ value }) => {
        scrollYValueRef.current = value;
      });
      return () => scrollY.removeListener(id);
    }, [scrollY]);

    const [viewportH, setViewportH] = useState(0);
    const [contentH, setContentH] = useState(0);
    const scrollable = Math.max(1, contentH - viewportH);
    const needsThumb = contentH > viewportH + 2;
    const thumbH =
      viewportH > 0 && contentH > 0
        ? Math.max(40, (viewportH / contentH) * viewportH)
        : 40;
    const maxThumbTranslate = Math.max(0, viewportH - thumbH);
    const thumbTranslateY = scrollY.interpolate({
      inputRange: [0, scrollable],
      outputRange: [0, maxThumbTranslate],
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });

    // Latest-render refs so the PanResponder (captured once in
    // useRef) always reads current maths instead of the all-zero
    // snapshot from first mount.
    const scrollableRef = useRef(scrollable);
    const maxThumbTranslateRef = useRef(maxThumbTranslate);
    const thumbHRef = useRef(thumbH);
    const viewportHRef = useRef(viewportH);
    scrollableRef.current = scrollable;
    maxThumbTranslateRef.current = maxThumbTranslate;
    thumbHRef.current = thumbH;
    viewportHRef.current = viewportH;

    // Track measurement for pageY → local Y conversion.
    const trackRef = useRef<React.ComponentRef<typeof View>>(null);
    const trackPageYRef = useRef(0);
    const measureTrack = useCallback(() => {
      trackRef.current?.measureInWindow?.(
        (_x: number, y: number) => {
          trackPageYRef.current = y;
        },
      );
    }, []);

    // Suppress the trailing track-tap that fires after a thumb-drag
    // release on web (mouseup → click).
    const draggingRef = useRef(false);
    const dragStartScrollYRef = useRef(0);
    const scrollbarPan = useRef(
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          dragStartScrollYRef.current = scrollYValueRef.current;
          draggingRef.current = false;
        },
        onPanResponderMove: (_, gesture) => {
          const maxT = maxThumbTranslateRef.current;
          if (maxT <= 0) return;
          if (Math.abs(gesture.dy) > 2) draggingRef.current = true;
          const ratio = scrollableRef.current / maxT;
          const nextY = Math.max(
            0,
            Math.min(
              scrollableRef.current,
              dragStartScrollYRef.current + gesture.dy * ratio,
            ),
          );
          innerRef.current?.scrollTo({ y: nextY, animated: false });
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

    const handleTrackTap = useCallback((pageY: number) => {
      if (draggingRef.current) return;
      const maxT = maxThumbTranslateRef.current;
      if (maxT <= 0 || viewportHRef.current <= 0) return;
      const localY = pageY - trackPageYRef.current;
      const targetTranslate = Math.max(
        0,
        Math.min(maxT, localY - thumbHRef.current / 2),
      );
      const ratio = scrollableRef.current / maxT;
      const nextY = targetTranslate * ratio;
      innerRef.current?.scrollTo({ y: nextY, animated: true });
    }, []);

    const resolvedTrackColor = trackColor ?? "rgba(15,23,42,0.08)";
    const resolvedThumbColor = thumbColor ?? colors.brandPrimary;

    return (
      <View style={[styles.wrap, style]}>
        <ScrollView
          {...rest}
          ref={innerRef}
          onScroll={Animated.event(
            [{ nativeEvent: { contentOffset: { y: scrollY } } }],
            {
              useNativeDriver: Platform.OS !== "web",
              listener: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
                onScroll?.(e);
              },
            },
          )}
          onLayout={(e) => {
            setViewportH(e.nativeEvent.layout.height);
            // Re-measure track position on any layout change.
            measureTrack();
            onLayout?.(e);
          }}
          onContentSizeChange={(w, h) => {
            setContentH(h);
            onContentSizeChange?.(w, h);
          }}
          scrollEventThrottle={scrollEventThrottle}
          showsVerticalScrollIndicator={false}
          style={styles.innerFill}
          contentContainerStyle={[
            contentContainerStyle,
            // Make sure long rows don't slide underneath the thumb.
            { paddingRight: 28 },
          ]}
        >
          {children}
        </ScrollView>
        {needsThumb ? (
          <Pressable
            ref={trackRef}
            style={[
              styles.track,
              { right: rightInset, backgroundColor: resolvedTrackColor },
            ]}
            onLayout={measureTrack}
            onPress={(e) => handleTrackTap(e.nativeEvent.pageY)}
            hitSlop={{ left: 10, right: 6, top: 0, bottom: 0 }}
            testID="chunky-scrollbar"
          >
            <Animated.View
              style={[
                styles.thumb,
                {
                  height: thumbH,
                  backgroundColor: resolvedThumbColor,
                  transform: [{ translateY: thumbTranslateY }],
                },
              ]}
              {...scrollbarPan.panHandlers}
            >
              <View style={styles.grip} />
              <View style={styles.grip} />
              <View style={styles.grip} />
            </Animated.View>
          </Pressable>
        ) : null}
      </View>
    );
  },
);

const styles = StyleSheet.create({
  wrap: { flex: 1, position: "relative" },
  innerFill: { flex: 1 },
  track: {
    position: "absolute",
    top: 0,
    bottom: 0,
    width: 14,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: "rgba(15,23,42,0.08)",
    zIndex: 5,
    // React-native-web: block the selection-changed teardown of the
    // next PanResponder cycle.
    ...(Platform.OS === "web" ? ({ userSelect: "none" } as any) : null),
  },
  thumb: {
    position: "absolute",
    left: 1,
    right: 1,
    borderRadius: 6,
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.35)",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.18,
    shadowRadius: 2,
    elevation: 2,
  },
  grip: {
    width: 4,
    height: 2,
    borderRadius: 1,
    backgroundColor: "rgba(255,255,255,0.75)",
  },
});

export default ChunkyScrollView;
