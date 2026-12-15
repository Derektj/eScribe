// SALIHUB — Play transition doors.
// -----------------------------------------------------------------
// Each game has its own pair of "doors" that close when Play is
// pressed on the start page and open again on the play screen once
// it has turned to landscape, so the turn itself is never seen.
//
//   space       brushed-metal blast doors, hazard band, blue seam
//   air         banks of cloud sweeping in from alternating sides
//   land        roller shutter, slat by slat, onto a chequered rail
//   innards     theatre curtains with a gold fringe
//   high-seas   a wave that rolls up the screen with a foam crest
//   underwater  an eight-blade iris inside a bolted porthole
//   bonus       glossy bubbles blooming out from the centre
//
// Everything is driven by ONE Animated value `p` (0 = open, 1 =
// closed) on the native driver, using only transform and opacity, so
// it runs the same on iOS, Android and web. Shapes are sized from the
// current window, so the doors cover the screen in either
// orientation.

import { LinearGradient } from "expo-linear-gradient";
import { useMemo } from "react";
import { Animated, StyleSheet, View, useWindowDimensions } from "react-native";

export type DoorStyle =
  | "space"
  | "air"
  | "land"
  | "innards"
  | "high-seas"
  | "underwater"
  | "bonus";

type Props = {
  slug: string;
  accent: string;
  /** 0 = fully open (nothing drawn), 1 = fully closed. */
  p: Animated.Value;
};

/** Mixes a hex colour toward black (amt < 0) or white (amt > 0). */
export function shade(hex: string, amt: number): string {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.replace(/./g, "$&$&") : h, 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) =>
    Math.round(amt < 0 ? c * (1 + amt) : c + (255 - c) * amt),
  );
  return `#${ch.map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}

/** Interpolate p over a sub-window [a, b] of the 0..1 timeline. */
function win(p: Animated.Value, a: number, b: number, from: number, to: number) {
  return p.interpolate({
    inputRange: [a, b],
    outputRange: [from, to],
    extrapolate: "clamp",
  });
}

export function GameDoors({ slug, accent, p }: Props) {
  const { width: W, height: H } = useWindowDimensions();
  // Hide the whole layer when fully open so it never eats touches
  // or draws a stray pixel at the screen edge.
  const shown = p.interpolate({
    inputRange: [0, 0.001, 1],
    outputRange: [0, 1, 1],
  });
  let body: React.ReactNode;
  switch (slug) {
    case "space":
      body = <SpaceDoors W={W} H={H} p={p} />;
      break;
    case "air":
      body = <AirDoors W={W} H={H} p={p} />;
      break;
    case "land":
      body = <LandDoors W={W} H={H} p={p} accent={accent} />;
      break;
    case "innards":
      body = <InnardsDoors W={W} H={H} p={p} />;
      break;
    case "high-seas":
      body = <SeaDoors W={W} H={H} p={p} accent={accent} />;
      break;
    case "underwater":
      body = <IrisDoors W={W} H={H} p={p} accent={accent} />;
      break;
    case "bonus":
      body = <BubbleDoors W={W} H={H} p={p} accent={accent} />;
      break;
    default:
      body = <SpaceDoors W={W} H={H} p={p} />;
  }
  return (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { opacity: shown, overflow: "hidden" }]}
    >
      {body}
    </Animated.View>
  );
}

type Part = { W: number; H: number; p: Animated.Value; accent?: string };

// ---------------------------------------------------------------- space
function SpaceDoors({ W, H, p }: Part) {
  const half = W / 2 + 2;
  const seam = win(p, 0.85, 1, 0, 1);
  const door = (side: -1 | 1) => {
    const tx = p.interpolate({
      inputRange: [0, 0.92, 1],
      outputRange: [side * (half + 40), side * -4, 0],
    });
    const stripes = Math.ceil(half / 22) + 2;
    return (
      <Animated.View
        style={[
          styles.abs,
          {
            top: 0,
            bottom: 0,
            width: half,
            [side < 0 ? "left" : "right"]: 0,
            transform: [{ translateX: tx }],
            overflow: "hidden",
            boxShadow: "0px 0px 40px rgba(0,0,0,0.55)",
          },
        ]}
      >
        <LinearGradient
          colors={["#161B36", "#2C3561", "#232A4E", "#121731"]}
          start={{ x: side < 0 ? 0 : 1, y: 0 }}
          end={{ x: side < 0 ? 1 : 0, y: 0 }}
          style={StyleSheet.absoluteFill}
        />
        {[0.16, 0.6].map((y) => (
          <View
            key={y}
            style={[
              styles.abs,
              {
                left: 14,
                right: 14,
                top: H * y,
                height: H * 0.24,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: "rgba(160,180,255,0.18)",
                backgroundColor: "rgba(255,255,255,0.03)",
              },
            ]}
          />
        ))}
        {/* hazard band */}
        <View
          style={[
            styles.abs,
            {
              left: 0,
              right: 0,
              top: H * 0.47,
              height: Math.max(22, H * 0.04),
              overflow: "hidden",
              backgroundColor: "#1B2140",
              opacity: 0.9,
            },
          ]}
        >
          {Array.from({ length: stripes }, (_, i) => (
            <View
              key={i}
              style={{
                position: "absolute",
                top: -10,
                bottom: -10,
                left: i * 22 - 11,
                width: 11,
                backgroundColor: "#F0A75A",
                transform: [{ skewX: side < 0 ? "-35deg" : "35deg" }],
              }}
            />
          ))}
        </View>
        {/* rivets */}
        {Array.from({ length: Math.floor(H / 70) }, (_, i) => (
          <View
            key={i}
            style={[
              styles.rivet,
              { top: 30 + i * 70, [side < 0 ? "left" : "right"]: 8 },
            ]}
          />
        ))}
        {/* seam light */}
        <Animated.View
          style={[
            styles.abs,
            {
              top: 0,
              bottom: 0,
              width: 3,
              [side < 0 ? "right" : "left"]: 0,
              backgroundColor: "#7DD3FC",
              opacity: seam,
              boxShadow: "0px 0px 16px #7DD3FC",
            },
          ]}
        />
      </Animated.View>
    );
  };
  return (
    <>
      {door(-1)}
      {door(1)}
    </>
  );
}

// ---------------------------------------------------------------- air
const CLOUD_ROWS = [
  { y: 0.05, c: "#CFE7F7", dir: -1 },
  { y: 0.27, c: "#E8F4FC", dir: 1 },
  { y: 0.5, c: "#F7FBFF", dir: -1 },
  { y: 0.72, c: "#E3F1FB", dir: 1 },
  { y: 0.95, c: "#CFE7F7", dir: -1 },
];
function AirDoors({ W, H, p }: Part) {
  const sky = win(p, 0.2, 0.9, 0, 1);
  const R = Math.max(W, H) * 0.2;
  return (
    <>
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: sky }]}>
        <LinearGradient
          colors={["#7CC4EC", "#DDF0FB"]}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
      {CLOUD_ROWS.map((row, ri) => {
        const tx = win(p, ri * 0.05, 0.75 + ri * 0.05, row.dir * W * 1.4, 0);
        const n = Math.ceil(W / (R * 1.1)) + 2;
        return (
          <Animated.View
            key={ri}
            style={[
              styles.abs,
              {
                left: -R,
                width: W + 2 * R,
                top: H * row.y - R * 1.2,
                height: R * 2.4,
                transform: [{ translateX: tx }],
              },
            ]}
          >
            {Array.from({ length: n }, (_, i) => {
              const r = R * (0.85 + ((i * 37 + ri * 11) % 5) * 0.08);
              return (
                <View
                  key={i}
                  style={{
                    position: "absolute",
                    left: i * R * 1.1 - r * 0.2,
                    top: R * 1.2 - r + (((i + ri) % 3) - 1) * R * 0.25,
                    width: r * 2,
                    height: r * 2,
                    borderRadius: r,
                    backgroundColor: row.c,
                    boxShadow: "0px 14px 24px rgba(3,60,100,0.16)",
                  }}
                />
              );
            })}
          </Animated.View>
        );
      })}
    </>
  );
}

// ---------------------------------------------------------------- land
function LandDoors({ W, H, p }: Part) {
  const N = Math.max(10, Math.round(H / 52));
  const h = H / N;
  const rail = 26;
  return (
    <>
      {Array.from({ length: N }, (_, i) => {
        // bottom slats arrive first so the shutter "unrolls" down.
        const s = ((N - 1 - i) / N) * 0.3;
        const ty = win(p, s, s + 0.7, -(i + 1) * h - rail - 4, 0);
        return (
          <Animated.View
            key={i}
            style={[
              styles.abs,
              {
                left: 0,
                right: 0,
                top: i * h,
                height: h + 1,
                transform: [{ translateY: ty }],
                boxShadow:
                  "inset 0px 1px 0px rgba(255,255,255,0.16), inset 0px -2px 0px rgba(0,0,0,0.35)",
              },
            ]}
          >
            <LinearGradient
              colors={["#2F6B43", "#1D4A2D", "#14361F"]}
              style={StyleSheet.absoluteFill}
            />
            <View
              style={{
                position: "absolute",
                left: 18,
                right: 18,
                top: h * 0.45,
                height: 2,
                backgroundColor: "rgba(0,0,0,0.2)",
              }}
            />
          </Animated.View>
        );
      })}
      <Animated.View
        style={[
          styles.abs,
          {
            left: 0,
            right: 0,
            top: H - rail,
            height: rail,
            flexDirection: "row",
            flexWrap: "wrap",
            overflow: "hidden",
            transform: [{ translateY: win(p, 0, 0.7, -H - rail, 0) }],
            boxShadow: "0px -6px 18px rgba(0,0,0,0.4)",
          },
        ]}
      >
        {Array.from({ length: Math.ceil(W / 13) * 2 }, (_, i) => {
          const col = i % Math.ceil(W / 13);
          const row = Math.floor(i / Math.ceil(W / 13));
          return (
            <View
              key={i}
              style={{
                width: 13,
                height: 13,
                backgroundColor: (col + row) % 2 ? "#F4F1EA" : "#111111",
              }}
            />
          );
        })}
      </Animated.View>
    </>
  );
}

// ---------------------------------------------------------------- innards
function InnardsDoors({ W, H, p }: Part) {
  const half = W / 2 + 4;
  const folds = Math.ceil(half / 36);
  const curtain = (side: -1 | 1) => {
    const tx = p.interpolate({
      inputRange: [0, 0.9, 1],
      outputRange: [side * half, side * -6, 0],
    });
    return (
      <Animated.View
        style={[
          styles.abs,
          {
            top: 0,
            bottom: 0,
            width: half,
            [side < 0 ? "left" : "right"]: 0,
            flexDirection: "row",
            overflow: "hidden",
            transform: [{ translateX: tx }],
            boxShadow: "0px 0px 30px rgba(0,0,0,0.5)",
          },
        ]}
      >
        {Array.from({ length: folds }, (_, i) => (
          <LinearGradient
            key={i}
            colors={["#5E1A10", "#9A2E1A", "#C0462A", "#8A2716", "#5E1A10"]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={{ width: 36, height: "100%" }}
          />
        ))}
        <LinearGradient
          colors={["rgba(255,220,180,0.12)", "rgba(0,0,0,0)", "rgba(0,0,0,0.35)"]}
          style={StyleSheet.absoluteFill}
        />
        <View
          style={[
            styles.abs,
            { left: 0, right: 0, bottom: 0, height: 12, backgroundColor: "#D9A93E" },
          ]}
        />
      </Animated.View>
    );
  };
  return (
    <>
      {curtain(-1)}
      {curtain(1)}
      <Animated.View
        style={[
          styles.abs,
          {
            left: -10,
            right: -10,
            top: 0,
            height: Math.min(70, H * 0.09),
            backgroundColor: "#7A2213",
            borderBottomWidth: 5,
            borderBottomColor: "#E9B949",
            borderBottomLeftRadius: 40,
            borderBottomRightRadius: 40,
            boxShadow: "0px 10px 22px rgba(0,0,0,0.45)",
            transform: [{ translateY: win(p, 0, 0.5, -90, 0) }],
          },
        ]}
      />
    </>
  );
}

// ---------------------------------------------------------------- high seas
function SeaDoors({ W, H, p, accent = "#0F766E" }: Part) {
  const layers = [
    { c: shade(accent, -0.25), lag: 0 },
    { c: accent, lag: 0.08 },
    { c: shade(accent, 0.12), lag: 0.16 },
  ];
  const r = Math.max(28, W / 9);
  return (
    <>
      {layers.map((l, i) => {
        const ty = win(p, l.lag, 0.8 + l.lag * 0.25, H + r * 2, 0);
        const tx = win(p, l.lag, 1, -r * (i + 1), 0);
        const n = Math.ceil(W / (r * 1.6)) + 3;
        return (
          <Animated.View
            key={i}
            style={[
              styles.abs,
              {
                left: -r * 3,
                width: W + r * 6,
                top: -r * 0.6 + i * 6,
                height: H + r,
                transform: [{ translateY: ty }, { translateX: tx }],
              },
            ]}
          >
            {Array.from({ length: n }, (_, k) => (
              <View
                key={k}
                style={{
                  position: "absolute",
                  top: 0,
                  left: k * r * 1.6,
                  width: r * 2,
                  height: r * 2,
                  borderRadius: r,
                  backgroundColor: l.c,
                  borderTopWidth: 4,
                  borderColor: "rgba(230,255,250,0.7)",
                }}
              />
            ))}
            <View
              style={[
                styles.abs,
                { left: 0, right: 0, top: r, bottom: 0, backgroundColor: l.c },
              ]}
            />
          </Animated.View>
        );
      })}
    </>
  );
}

// ---------------------------------------------------------------- underwater
function IrisDoors({ W, H, p, accent = "#1D4ED8" }: Part) {
  const D = Math.hypot(W, H) * 1.25;
  const scale = win(p, 0, 1, 0.15, 1);
  const rot = win(p, 0, 1, -140, 0).interpolate({
    inputRange: [-140, 0],
    outputRange: ["-140deg", "0deg"],
  });
  const fade = win(p, 0, 0.12, 0, 1);
  const ringR = Math.min(W, H) * 0.42;
  const port = win(p, 0.3, 1, 0, 1);
  const blade = shade(accent, -0.2);
  return (
    <>
      <Animated.View
        style={[
          styles.abs,
          {
            left: W / 2 - D / 2,
            top: H / 2 - D / 2,
            width: D,
            height: D,
            opacity: fade,
            transform: [{ scale }, { rotate: rot }],
          },
        ]}
      >
        {Array.from({ length: 8 }, (_, i) => (
          <View
            key={i}
            style={[StyleSheet.absoluteFill, { transform: [{ rotate: `${i * 45}deg` }] }]}
          >
            <View
              style={{
                position: "absolute",
                left: D / 2,
                top: 0,
                width: D * 0.62,
                height: D / 2,
                backgroundColor: blade,
                borderLeftWidth: 2,
                borderLeftColor: "rgba(147,197,253,0.55)",
                transformOrigin: "0% 100%",
                transform: [{ skewX: "-22deg" }],
                boxShadow: "-8px 0px 18px rgba(0,0,0,0.35)",
              }}
            />
          </View>
        ))}
      </Animated.View>
      {/* bolted porthole rim */}
      <Animated.View
        style={[
          styles.abs,
          {
            left: W / 2 - ringR - 600,
            top: H / 2 - ringR - 600,
            width: (ringR + 600) * 2,
            height: (ringR + 600) * 2,
            borderRadius: ringR + 600,
            borderWidth: 600,
            borderColor: "#0B1640",
            opacity: port,
          },
        ]}
      />
      <Animated.View
        style={[
          styles.abs,
          {
            left: W / 2 - ringR - 6,
            top: H / 2 - ringR - 6,
            width: (ringR + 6) * 2,
            height: (ringR + 6) * 2,
            borderRadius: ringR + 6,
            borderWidth: 8,
            borderColor: "#2B3F8F",
            opacity: port,
          },
        ]}
      >
        {Array.from({ length: 12 }, (_, i) => {
          const a = (i / 12) * Math.PI * 2;
          const rr = ringR + 22;
          return (
            <View
              key={i}
              style={[
                styles.rivet,
                {
                  left: ringR + 6 - 8 + Math.cos(a) * rr - 3,
                  top: ringR + 6 - 8 + Math.sin(a) * rr - 3,
                },
              ]}
            />
          );
        })}
      </Animated.View>
    </>
  );
}

// ---------------------------------------------------------------- bonus
function BubbleDoors({ W, H, p, accent = "#7C3AED" }: Part) {
  const cells = useMemo(() => {
    const step = 90;
    const out: { x: number; y: number; r: number; d: number }[] = [];
    let seed = 7;
    const rnd = () => {
      seed = (seed * 9301 + 49297) % 233280;
      return seed / 233280;
    };
    const maxD = Math.hypot(W / 2, H / 2);
    for (let y = -20; y < H + step; y += step) {
      for (let x = -20; x < W + step; x += step) {
        const cx = x + (rnd() - 0.5) * 50;
        const cy = y + (rnd() - 0.5) * 50;
        out.push({
          x: cx,
          y: cy,
          r: 70 + rnd() * 35,
          d: Math.hypot(cx - W / 2, cy - H / 2) / maxD,
        });
      }
    }
    return out;
  }, [W, H]);
  const light = shade(accent, 0.55);
  const mid = shade(accent, 0.25);
  return (
    <>
      {cells.map((c, i) => {
        const s = c.d * 0.4;
        const sc = p.interpolate({
          inputRange: [0, s, s + 0.45, s + 0.55, 1.6],
          outputRange: [0, 0, 1.08, 1, 1],
          extrapolate: "clamp",
        });
        return (
          <Animated.View
            key={i}
            style={{
              position: "absolute",
              left: c.x - c.r,
              top: c.y - c.r,
              width: c.r * 2,
              height: c.r * 2,
              borderRadius: c.r,
              overflow: "hidden",
              transform: [{ scale: sc }],
              boxShadow: `0px 8px 22px ${shade(accent, -0.5)}55`,
            }}
          >
            <LinearGradient
              colors={[light, mid, accent]}
              start={{ x: 0.2, y: 0.1 }}
              end={{ x: 0.9, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
            <View
              style={{
                position: "absolute",
                left: c.r * 0.42,
                top: c.r * 0.34,
                width: c.r * 0.34,
                height: c.r * 0.22,
                borderRadius: c.r,
                backgroundColor: "rgba(255,255,255,0.75)",
                transform: [{ rotate: "-30deg" }],
              }}
            />
          </Animated.View>
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  abs: { position: "absolute" },
  rivet: {
    position: "absolute",
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "#8F9BC0",
    boxShadow: "inset -1px -1px 1px rgba(0,0,0,0.5)",
  },
});
