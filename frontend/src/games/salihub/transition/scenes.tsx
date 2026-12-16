// SALIHUB — Play transition scenes.
// -----------------------------------------------------------------
// Each game fills the screen with its own world, the phone turns to
// landscape while the screen is one solid colour (so the turn reads
// as nothing at all), a countdown plays inside that world, then the
// world drains away to reveal the game.
//
//   space       warp: stars stream out from the centre into deep navy
//   air         sky floods in, cloud banks rush past and settle
//   land        tarmac drops in behind a chequered edge; F1 start
//               lights count down and go out
//   innards     a heartbeat: the colour swells in lub-dub pulses,
//               an ECG trace runs across the middle
//   high-seas   a rolling sea with a foam crest, gently rocking
//   underwater  water rises with a soft wave, bubbles and light rays
//   bonus       bubbles bloom out from the centre
//
// At rest (p = 1) every scene is ONE flat colour: decorations fade
// with `amb`, so the turn to landscape happens over a screen that
// looks identical either way up.
//
// ONE value `p` drives each scene (0 = nothing drawn, 1 = screen
// fully covered). Only transform and opacity animate, on the native
// driver. No shadows, no skew, no transform-origin tricks: those are
// costly or unreliable on some phones, and the scenes must run the
// same on iOS, Android and web. Every fill is sized from the LONGER
// side of the screen, so it stays covered while the phone turns.

import { LinearGradient } from "expo-linear-gradient";
import { useMemo } from "react";
import {
  Animated,
  Easing,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import Svg, { Path, Polyline } from "react-native-svg";

import { useLoop } from "@/src/games/salihub/heroes/motion";

/** Mixes a hex colour toward black (amt < 0) or white (amt > 0). */
export function shade(hex: string, amt: number): string {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.replace(/./g, "$&$&") : h, 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) =>
    Math.round(amt < 0 ? c * (1 + amt) : c + (255 - c) * amt),
  );
  return `#${ch.map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}

/** The solid colour each scene ends on (used under the turn too). */
export function sceneBase(slug: string, accent: string): string {
  switch (slug) {
    case "space":
      return "#0B0A24";
    case "land":
      return "#1C2620";
    case "air":
      return accent;
    default:
      return shade(accent, -0.35);
  }
}

function seg(p: Animated.Value, a: number, b: number, from: number, to: number) {
  return p.interpolate({
    inputRange: [a, b],
    outputRange: [from, to],
    extrapolate: "clamp",
  });
}

/** Tiny deterministic random so layouts never change between renders. */
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 9301 + 49297) % 233280;
    return s / 233280;
  };
}

type Amb = Animated.Value | Animated.AnimatedInterpolation<number>;

type SceneProps = {
  slug: string;
  accent: string;
  p: Animated.Value;
  /** 0..1 strength of the decorations (0 = flat colour only) */
  amb: Amb;
  /** ambient motion runs only while the scene is on screen */
  live: boolean;
};

export function GameScene({ slug, accent, p, amb, live }: SceneProps) {
  const { width: W, height: H } = useWindowDimensions();
  const M = Math.max(W, H);
  const props = { W, H, M, p, amb, accent, live };
  let body: React.ReactNode;
  switch (slug) {
    case "space":
      body = <Space {...props} />;
      break;
    case "air":
      body = <Air {...props} />;
      break;
    case "land":
      body = <Land {...props} />;
      break;
    case "innards":
      body = <Innards {...props} />;
      break;
    case "high-seas":
      body = <Water {...props} kind="sea" />;
      break;
    case "underwater":
      body = <Water {...props} kind="deep" />;
      break;
    case "bonus":
      body = <Bubbles {...props} />;
      break;
    default:
      body = <Water {...props} kind="deep" />;
  }
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.clip]}>
      {body}
    </View>
  );
}

type Part = {
  W: number;
  H: number;
  M: number;
  p: Animated.Value;
  amb: Amb;
  accent: string;
  live: boolean;
};

// ================================================================ water
// Underwater and High Seas share one body of water with a wave on top.
function wavePath(width: number, amp: number, period: number, h: number) {
  let d = `M0 ${h}`;
  for (let x = 0; x <= width; x += 8) {
    d += ` L${x} ${(amp + amp * Math.sin((x / period) * Math.PI * 2)).toFixed(1)}`;
  }
  return `${d} L${width} ${h} Z`;
}

function Water({ W, H, M, p, amb, accent, live, kind }: Part & { kind: "sea" | "deep" }) {
  const sea = kind === "sea";
  const WAVE = sea ? 46 : 34;
  const period = sea ? 220 : 160;
  const stripW = M + period * 2;
  const top = shade(accent, sea ? 0.18 : 0.12);
  // depth of the coloured band under the wave; below it the water is
  // the flat base colour, and at rest only that flat part is on screen
  const BAND = 280;
  const deep = sceneBase(kind === "sea" ? "high-seas" : "underwater", accent);

  const roll = useLoop(sea ? 2600 : 3400, live);
  const roll2 = useLoop(sea ? 1900 : 2600, live);
  const rock = useLoop(4200, live && sea, { pingpong: true });

  // Body rises from below the screen to above its top edge.
  const rise = p.interpolate({
    inputRange: [0, 1],
    outputRange: [H + WAVE + 10, -WAVE - BAND - 12],
  });
  const shiftA = roll.interpolate({ inputRange: [0, 1], outputRange: [0, -period] });
  const shiftB = roll2.interpolate({ inputRange: [0, 1], outputRange: [-period, 0] });
  const tilt = rock.interpolate({
    inputRange: [0, 1],
    outputRange: ["-1.2deg", "1.2deg"],
  });

  const bubbles = useMemo(() => {
    const r = rng(sea ? 31 : 17);
    return Array.from({ length: sea ? 0 : 12 }, () => ({
      x: r(),
      size: 4 + r() * 9,
      delay: r() * 2600,
      dur: 2200 + r() * 1800,
    }));
  }, [sea]);

  return (
    <Animated.View
      style={[
        styles.abs,
        {
          left: -60,
          width: W + 120,
          top: 0,
          height: M + WAVE + BAND + 160,
          transform: [{ translateY: rise }, { rotate: sea ? tilt : "0deg" }],
        },
      ]}
    >
      {/* back wave, slower and darker */}
      <Animated.View
        style={[styles.abs, { left: 0, top: -10, transform: [{ translateX: shiftB }] }]}
      >
        <Svg width={stripW} height={WAVE + 12}>
          <Path d={wavePath(stripW, WAVE / 2.6, period * 1.3, WAVE + 12)} fill={shade(accent, -0.1)} />
        </Svg>
      </Animated.View>
      {/* front wave */}
      <Animated.View
        style={[styles.abs, { left: 0, top: 0, transform: [{ translateX: shiftA }] }]}
      >
        <Svg width={stripW} height={WAVE + 2}>
          <Path d={wavePath(stripW, WAVE / 2.2, period, WAVE + 2)} fill={top} />
          {sea ? (
            <Path
              d={wavePath(stripW, WAVE / 2.2, period, WAVE + 2).replace(/ L\d+ \d+ Z$/, "")}
              stroke="rgba(236,254,250,0.85)"
              strokeWidth={4}
              fill="none"
            />
          ) : null}
        </Svg>
      </Animated.View>
      <LinearGradient
        colors={[top, accent, deep]}
        locations={[0, 0.4, 1]}
        style={[styles.abs, { left: 0, right: 0, top: WAVE, height: BAND }]}
      />
      <View
        style={[styles.abs, { left: 0, right: 0, top: WAVE + BAND - 1, bottom: 0, backgroundColor: deep }]}
      />
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: amb }]}>
        {bubbles.map((b, i) => (
          <Bubble key={i} {...b} W={W + 120} H={M + BAND} top={WAVE + BAND} live={live} />
        ))}
      </Animated.View>
    </Animated.View>
  );
}

function Bubble({
  x,
  size,
  delay,
  dur,
  W,
  H,
  top,
  live,
}: {
  x: number;
  size: number;
  delay: number;
  dur: number;
  W: number;
  H: number;
  top: number;
  live: boolean;
}) {
  const v = useLoop(dur, live, { delay });
  const ty = v.interpolate({ inputRange: [0, 1], outputRange: [H, top + 10] });
  const op = v.interpolate({ inputRange: [0, 0.1, 0.85, 1], outputRange: [0, 0.7, 0.7, 0] });
  return (
    <Animated.View
      style={[
        styles.abs,
        {
          left: x * W,
          top: 0,
          width: size,
          height: size,
          borderRadius: size / 2,
          borderWidth: 1.5,
          borderColor: "rgba(219,234,254,0.9)",
          opacity: op,
          transform: [{ translateY: ty }],
        },
      ]}
    />
  );
}

// ================================================================ space
function Space({ W, H, M, p, amb, live }: Part) {
  const D = Math.hypot(M, M) * 1.15;
  const grow = seg(p, 0, 0.75, 0.02, 1);
  const warp = seg(p, 0, 1, 0.15, 1);
  const streakOp = p.interpolate({
    inputRange: [0, 0.25, 0.7, 1],
    outputRange: [0, 1, 0.6, 0],
    extrapolate: "clamp",
  });
  const starOp = seg(p, 0.35, 0.8, 0, 1);
  const drift = useLoop(24000, live);
  const spin = drift.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "8deg"] });

  const stars = useMemo(() => {
    const r = rng(5);
    return Array.from({ length: 46 }, () => ({
      dx: (r() - 0.5) * M,
      dy: (r() - 0.5) * M,
      s: 1 + r() * 2.2,
      o: 0.35 + r() * 0.65,
    }));
  }, [M]);
  const streaks = useMemo(() => {
    const r = rng(11);
    return Array.from({ length: 18 }, () => ({
      a: r() * 360,
      len: 60 + r() * 120,
      at: 40 + r() * M * 0.35,
    }));
  }, [M]);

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
            borderRadius: D / 2,
            backgroundColor: "#0B0A24",
            transform: [{ scale: grow }],
          },
        ]}
      />
      <Animated.View
        style={[
          styles.abs,
          {
            left: W / 2 - D * 0.3,
            top: H / 2 - D * 0.3,
            width: D * 0.6,
            height: D * 0.6,
            borderRadius: D * 0.3,
            backgroundColor: "#1E1B4B",
            opacity: Animated.multiply(seg(p, 0.4, 1, 0, 0.7), amb),
          },
        ]}
      />
      {/* streaks radiating from the centre */}
      {streaks.map((s, i) => (
        <View
          key={i}
          style={[
            styles.abs,
            { left: W / 2, top: H / 2, width: 0, height: 0, transform: [{ rotate: `${s.a}deg` }] },
          ]}
        >
          <Animated.View
            style={{
              position: "absolute",
              left: 0,
              top: -1,
              width: s.len,
              height: 2,
              borderRadius: 1,
              backgroundColor: "#C7D2FE",
              opacity: streakOp,
              transform: [{ translateX: seg(p, 0, 1, s.at * 0.2, s.at + M * 0.3) }],
            }}
          />
        </View>
      ))}
      {/* the settled starfield, slowly turning */}
      <Animated.View
        style={[
          styles.abs,
          {
            left: W / 2,
            top: H / 2,
            width: 0,
            height: 0,
            opacity: Animated.multiply(starOp, amb),
            transform: [{ rotate: spin }],
          },
        ]}
      >
        {stars.map((s, i) => (
          <Animated.View
            key={i}
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              width: s.s,
              height: s.s,
              borderRadius: s.s,
              backgroundColor: "#FFFFFF",
              opacity: s.o,
              transform: [
                { translateX: Animated.multiply(warp, s.dx) },
                { translateY: Animated.multiply(warp, s.dy) },
              ],
            }}
          />
        ))}
      </Animated.View>
    </>
  );
}

// ================================================================ air
function Air({ W, H, M, p, amb, accent, live }: Part) {
  const skyOp = seg(p, 0.15, 0.7, 0, 1);
  const drift = useLoop(9000, live, { pingpong: true });
  const banks = useMemo(() => {
    const r = rng(3);
    return [0.06, 0.5, 0.94].map((y, bi) => ({
      y,
      dir: bi % 2 ? 1 : -1,
      puffs: Array.from({ length: 9 }, (_, i) => ({
        x: i / 8,
        r: 46 + r() * 46,
        dy: (r() - 0.5) * 40,
      })),
      tint: ["#E0F2FE", "#F0F9FF", "#FFFFFF"][bi],
    }));
  }, []);
  const lines = [0.24, 0.36, 0.58, 0.7, 0.88];
  return (
    <>
      <Animated.View
        style={[styles.abs, { left: 0, top: 0, width: M, height: M, backgroundColor: accent, opacity: skyOp }]}
      />
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: Animated.multiply(skyOp, amb) }]}>
        <LinearGradient
          colors={[shade(accent, -0.3), accent, shade(accent, 0.35)]}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: amb }]}>
      {banks.map((b, bi) => {
        const tx = seg(p, bi * 0.08, 0.7 + bi * 0.08, b.dir * (M + 200), 0);
        const sway = drift.interpolate({
          inputRange: [0, 1],
          outputRange: [-18 * b.dir, 18 * b.dir],
        });
        return (
          <Animated.View
            key={bi}
            style={[
              styles.abs,
              {
                left: -80,
                width: M + 160,
                top: H * b.y - 60,
                height: 120,
                transform: [{ translateX: tx }, { translateX: sway }],
              },
            ]}
          >
            {b.puffs.map((c, i) => (
              <View
                key={i}
                style={{
                  position: "absolute",
                  left: c.x * (M + 160) - c.r,
                  top: 60 - c.r + c.dy,
                  width: c.r * 2,
                  height: c.r * 2,
                  borderRadius: c.r,
                  backgroundColor: b.tint,
                  // the middle bank stays thin so the countdown reads
                  opacity: bi === 1 ? 0.4 : 0.95,
                }}
              />
            ))}
          </Animated.View>
        );
      })}
      {lines.map((y, i) => (
        <Animated.View
          key={i}
          style={[
            styles.abs,
            {
              left: 0,
              top: H * y,
              width: 90 + i * 16,
              height: 2,
              borderRadius: 1,
              backgroundColor: "rgba(255,255,255,0.8)",
              opacity: p.interpolate({
                inputRange: [0, 0.2, 0.75, 1],
                outputRange: [0, 1, 0.8, 0],
                extrapolate: "clamp",
              }),
              transform: [{ translateX: seg(p, 0.1 + i * 0.04, 0.8, -200, W + 200) }],
            },
          ]}
        />
      ))}
      </Animated.View>
    </>
  );
}

// ================================================================ land
function Land({ W, M, p, amb, live }: Part) {
  const SQ = 14;
  const cols = Math.ceil((M + 40) / SQ);
  const drop = seg(p, 0, 1, -M - SQ * 2 - 10, 0);
  const lane = useLoop(700, live);
  const laneY = lane.interpolate({ inputRange: [0, 1], outputRange: [0, 80] });
  const row = (offset: number) => (
    <View style={{ flexDirection: "row", height: SQ }}>
      {Array.from({ length: cols }, (_, i) => (
        <View
          key={i}
          style={{
            width: SQ,
            height: SQ,
            backgroundColor: (i + offset) % 2 ? "#F4F1EA" : "#111111",
          }}
        />
      ))}
    </View>
  );
  return (
    <Animated.View
      style={[
        styles.abs,
        { left: -20, top: 0, width: M + 40, height: M + SQ * 2, transform: [{ translateY: drop }] },
      ]}
    >
      <View style={[styles.abs, { left: 0, right: 0, top: 0, height: M, backgroundColor: "#1C2620" }]} />
      {/* centre lane dashes, scrolling toward the viewer */}
      <Animated.View
        style={[
          styles.abs,
          { left: W / 2 + 20 - 3, top: -80, opacity: amb, transform: [{ translateY: laneY }] },
        ]}
      >
        {Array.from({ length: Math.ceil(M / 80) + 2 }, (_, i) => (
          <View
            key={i}
            style={{ width: 6, height: 40, marginBottom: 40, borderRadius: 3, backgroundColor: "rgba(250,204,21,0.55)" }}
          />
        ))}
      </Animated.View>
      <View style={[styles.abs, { left: 0, top: M }]}>
        {row(0)}
        {row(1)}
      </View>
    </Animated.View>
  );
}

// ================================================================ innards
function Innards({ W, H, M, p, amb, accent, live }: Part) {
  const D = Math.hypot(M, M) * 1.1;
  // lub-dub: two swells with a small settle between, then full.
  const beat = p.interpolate({
    inputRange: [0, 0.22, 0.3, 0.42, 0.5, 0.72, 0.8, 1],
    outputRange: [0, 0.3, 0.24, 0.42, 0.36, 0.8, 0.74, 1],
    extrapolate: "clamp",
  });
  const tint = p.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [0, 0.4, 1],
    extrapolate: "clamp",
  });
  const run = useLoop(2200, live);
  const period = 220;
  const stripW = M + period * 2;
  const scroll = run.interpolate({ inputRange: [0, 1], outputRange: [0, -period] });
  const ecg = useMemo(() => {
    const pts: string[] = [];
    for (let x = 0; x <= stripW; x += period) {
      pts.push(
        `${x},40`,
        `${x + 70},40`,
        `${x + 82},34`,
        `${x + 92},40`,
        `${x + 104},40`,
        `${x + 112},8`,
        `${x + 122},70`,
        `${x + 130},40`,
        `${x + 150},40`,
        `${x + 166},30`,
        `${x + 182},40`,
      );
    }
    return pts.join(" ");
  }, [stripW]);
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
            borderRadius: D / 2,
            backgroundColor: shade(accent, -0.35),
            transform: [{ scale: beat }],
          },
        ]}
      />
      <Animated.View
        style={[
          styles.abs,
          {
            left: W / 2 - D * 0.28,
            top: H / 2 - D * 0.28,
            width: D * 0.56,
            height: D * 0.56,
            borderRadius: D * 0.28,
            backgroundColor: accent,
            opacity: Animated.multiply(Animated.multiply(tint, 0.55), amb),
            transform: [{ scale: beat }],
          },
        ]}
      />
      <Animated.View
        style={[
          styles.abs,
          {
            left: 0,
            top: H / 2 + Math.min(W, H) * 0.24,
            opacity: Animated.multiply(seg(p, 0.6, 1, 0, 0.75), amb),
            transform: [{ translateX: scroll }],
          },
        ]}
      >
        <Svg width={stripW} height={80}>
          <Polyline
            points={ecg}
            fill="none"
            stroke="#FDE68A"
            strokeWidth={2.5}
            strokeLinejoin="round"
          />
        </Svg>
      </Animated.View>
    </>
  );
}

// ================================================================ bonus
function Bubbles({ W, H, M, p, amb, accent }: Part) {
  const cells = useMemo(() => {
    const r = rng(7);
    const step = 96;
    const out: { x: number; y: number; r: number; d: number; c: string }[] = [];
    const cx = W / 2;
    const cy = H / 2;
    const maxD = Math.hypot(M, M) / 2;
    const tints = [shade(accent, 0.55), shade(accent, 0.35), shade(accent, 0.15), accent];
    for (let y = -60; y < M + step; y += step) {
      for (let x = -60; x < M + step; x += step) {
        const bx = x + (r() - 0.5) * 50;
        const by = y + (r() - 0.5) * 50;
        out.push({
          x: bx,
          y: by,
          r: 62 + r() * 34,
          d: Math.min(1, Math.hypot(bx - cx, by - cy) / maxD),
          c: tints[Math.floor(r() * tints.length)],
        });
      }
    }
    return out;
  }, [W, H, M, accent]);
  return (
    <>
      <Animated.View
        style={[
          styles.abs,
          {
            left: 0,
            top: 0,
            width: M,
            height: M,
            backgroundColor: shade(accent, -0.35),
            opacity: seg(p, 0.55, 0.9, 0, 1),
          },
        ]}
      />
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: amb }]}>
      {cells.map((c, i) => {
        const s = c.d * 0.45;
        const sc = p.interpolate({
          inputRange: [0, s, s + 0.3, s + 0.4, 2],
          outputRange: [0, 0, 1.12, 1, 1],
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
              backgroundColor: c.c,
              transform: [{ scale: sc }],
            }}
          >
            <View
              style={{
                position: "absolute",
                left: c.r * 0.45,
                top: c.r * 0.38,
                width: c.r * 0.36,
                height: c.r * 0.2,
                borderRadius: c.r,
                backgroundColor: "rgba(255,255,255,0.55)",
                transform: [{ rotate: "-28deg" }],
              }}
            />
          </Animated.View>
        );
      })}
      </Animated.View>
    </>
  );
}

const styles = StyleSheet.create({
  abs: { position: "absolute" },
  clip: { overflow: "hidden" },
});

export const SCENE_EASE = Easing.bezier(0.65, 0, 0.35, 1);
