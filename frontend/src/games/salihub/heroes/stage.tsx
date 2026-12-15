// SALIHUB living heroes — stage helpers for scenes drawn in one
// fixed viewBox (the original hero's coordinates).
// -----------------------------------------------------------------
// `fitStage` scales a region of the drawing to fit the visible hero
// area, and `Piece` lifts one part of the drawing into its own
// Animated.View so it can move on the native driver. A Piece draws in
// the drawing's own coordinates, and its transforms (scale, rotate)
// pivot around the centre of the rectangle you give it, so centre
// that rectangle on the point the part should pivot from.

import type { ReactNode } from "react";
import { Animated, type StyleProp, type ViewStyle } from "react-native";
import Svg from "react-native-svg";

export type Stage = {
  /** Screen px per viewBox unit. */
  k: number;
  /** Screen position of viewBox (0, 0). */
  ox: number;
  oy: number;
};

/**
 * Fit `region` (viewBox units) inside the visible hero area: below
 * the status bar, above the part the sheet covers. Centred both
 * ways unless `align` is "bottom".
 */
export function fitStage(
  W: number,
  H: number,
  T: number,
  B: number,
  region: { x: number; y: number; w: number; h: number },
  align: "center" | "bottom" = "center",
): Stage {
  const art = H - B - T;
  const k = Math.min(W / region.w, art / region.h);
  const ox = (W - region.w * k) / 2 - region.x * k;
  const free = art - region.h * k;
  const oy = T + (align === "bottom" ? free : free / 2) - region.y * k;
  return { k, ox, oy };
}

export function Piece({
  k,
  x,
  y,
  w,
  h,
  style,
  children,
}: {
  k: number;
  x: number;
  y: number;
  w: number;
  h: number;
  style?: StyleProp<Animated.WithAnimatedValue<ViewStyle>>;
  children: ReactNode;
}) {
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          position: "absolute",
          left: x * k,
          top: y * k,
          width: w * k,
          height: h * k,
        },
        style,
      ]}
    >
      <Svg width={w * k} height={h * k} viewBox={`${x} ${y} ${w} ${h}`}>
        {children}
      </Svg>
    </Animated.View>
  );
}

/** Clamp an animated value into 0..1 after mapping `from` → 0..1. */
export function unit(
  v: Animated.Value | Animated.AnimatedInterpolation<number>,
  from: [number, number],
) {
  return (v as Animated.Value).interpolate({
    inputRange: from,
    outputRange: [0, 1],
    extrapolate: "clamp",
  });
}

/** Map a 0..1 loop value onto [a, b]. */
export function span(
  v: Animated.Value | Animated.AnimatedInterpolation<number>,
  a: number,
  b: number,
) {
  return (v as Animated.Value).interpolate({
    inputRange: [0, 1],
    outputRange: [a, b],
  });
}
