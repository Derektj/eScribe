// AIR — real clouds.
// -----------------------------------------------------------------
// The sky used to be built from flat white ellipses, which read as
// cotton wool. These are painted cumulus sprites instead (rendered
// by scripts/air-clouds.py: sun-lit billows, shaded creases, a flat
// grey base and a silver lining), drawn as images inside the scene's
// SVG so the takeoff and the flight share them exactly.
//
// Motion: everything moves off `travel`, the distance flown (it is
// integrated from airspeed every frame). Nothing multiplies the
// clock by the airspeed, so a throttle change can never make the
// clouds jump; they only speed up or slow down.
//
//   skyBanks   fair-weather cumulus above the horizon, three depths
//              of parallax, wrapping off-screen so none pops in.
//   cloudSea   the deck below: stratocumulus tops gliding toward
//              the camera in perspective, fading in at the horizon
//              and out before they reach the bottom edge.
//   rushWisps  vapour that streams past the canopy from the
//              vanishing point, faster as you go faster.

import { G, Image as SvgImage, LinearGradient, Defs, Rect, Stop } from "react-native-svg";

type Pal = "day" | "night";

const SPR = {
  day: {
    bank: [
      require("../../../assets/images/air/clouds/bank-1-day.png"),
      require("../../../assets/images/air/clouds/bank-2-day.png"),
      require("../../../assets/images/air/clouds/bank-3-day.png"),
    ],
    deck: [
      require("../../../assets/images/air/clouds/deck-1-day.png"),
      require("../../../assets/images/air/clouds/deck-2-day.png"),
    ],
    wisp: [
      require("../../../assets/images/air/clouds/wisp-1-day.png"),
      require("../../../assets/images/air/clouds/wisp-2-day.png"),
    ],
  },
  night: {
    bank: [
      require("../../../assets/images/air/clouds/bank-1-night.png"),
      require("../../../assets/images/air/clouds/bank-2-night.png"),
      require("../../../assets/images/air/clouds/bank-3-night.png"),
    ],
    deck: [
      require("../../../assets/images/air/clouds/deck-1-night.png"),
      require("../../../assets/images/air/clouds/deck-2-night.png"),
    ],
    wisp: [
      require("../../../assets/images/air/clouds/wisp-1-night.png"),
      require("../../../assets/images/air/clouds/wisp-2-night.png"),
    ],
  },
} as const;

// Sprite aspect ratios (height / width), from the generator.
const BANK_AR = 288 / 512;
const DECK_AR = 176 / 512;
const WISP_AR = 256 / 320;

/** Night palette for the dark levels; day for the rest. */
export function palFor(puff?: string): Pal {
  if (!puff) return "day";
  const p = puff.toUpperCase();
  return p === "#FFFFFF" || p.startsWith("#FF") ? "day" : "night";
}

// Seeded layouts (stable between renders).
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}
const R = rng(424242);

const BANKS = Array.from({ length: 6 }, (_, i) => {
  const depth = i % 3; // 0 far .. 2 near
  return {
    x: R(),
    depth,
    sprite: i % 3,
    w: [0.15, 0.21, 0.28][depth] * (0.85 + R() * 0.3),
    lift: [0.04, 0.09, 0.15][depth] + R() * 0.04,
    drift: [0.006, 0.012, 0.022][depth],
    o: [0.75, 0.9, 1][depth],
    flip: R() < 0.5,
  };
}).sort((a, b) => a.depth - b.depth);

const DECK_ROWS = 6;
const DECK = Array.from({ length: DECK_ROWS }, () =>
  Array.from({ length: 3 }, () => ({ x: R(), s: 0.8 + R() * 0.5, sprite: R() < 0.5 ? 0 : 1, flip: R() < 0.5 })),
);

const WISPS = Array.from({ length: 9 }, (_, i) => ({
  ang: -Math.PI + R() * Math.PI * 2,
  spread: 0.45 + R() * 0.7,
  phase: i / 9,
  size: 0.7 + R() * 0.7,
  sprite: i % 2,
}));

function sprite(
  key: string,
  src: number,
  x: number,
  y: number,
  w: number,
  h: number,
  opacity: number,
  flip = false,
) {
  // Horizontal flip doubles the variety of the same few sprites.
  const img = (
    <SvgImage
      key={flip ? undefined : key}
      href={src}
      x={flip ? 0 : x}
      y={y}
      width={w}
      height={h}
      opacity={opacity}
      preserveAspectRatio="none"
    />
  );
  if (!flip) return img;
  return (
    <G key={key} transform={`translate(${x + w} 0) scale(-1 1)`}>
      {img}
    </G>
  );
}

/** Fair-weather cumulus above the horizon. `lift` 0 on the runway
 *  .. 1 in the air (the banks sink a little as you climb). */
export function skyBanks(W: number, H: number, horizon: number, travel: number, lift: number, color?: string) {
  const pal = palFor(color);
  return BANKS.map((c, i) => {
    const bw = c.w * W;
    const bh = bw * BANK_AR;
    // Wrap over a span wider than the screen plus the sprite, so a
    // bank always leaves and enters fully off-screen.
    const span = W + bw * 2;
    const x = ((((c.x * span - travel * c.drift * W * 6) % span) + span) % span) - bw;
    const y = horizon - H * c.lift - bh * 0.85 - lift * H * 0.06 * (1 + c.depth * 0.3);
    return sprite(`bank${i}`, SPR[pal].bank[c.sprite], x, y, bw, bh, c.o, c.flip);
  });
}

/** The cloud deck below the horizon (also used by the takeoff). */
export function cloudSea(
  W: number,
  H: number,
  horizon: number,
  travel: number,
  deck: [string, string, string] = ["#E4EEF7", "#F4F8FC", "#C9D9EA"],
  puff = "#FFFFFF",
) {
  const pal = palFor(puff);
  const depth = H * 1.6;
  const rows = [];
  const f = travel % 1;
  // Far rows first so nearer ones overlap them.
  for (let i = 0; i < DECK_ROWS; i++) {
    const z = (i + f) / DECK_ROWS; // 0 horizon .. 1 under the jet
    const zz = Math.max(0.07, 1 - z * 0.93);
    const y = horizon + 3 + (1 / zz - 1) * H * 0.05;
    const sc = 0.1 + z * z * 1.25;
    // Fade in out of the haze, fade out well before the bottom edge.
    const o = Math.min(1, z * 6) * Math.min(1, (1 - z) * 3);
    if (o <= 0.01) continue;
    const row = DECK[i];
    for (let j = 0; j < row.length; j++) {
      const p = row[j];
      const dw = W * 0.55 * sc * p.s;
      const dh = dw * DECK_AR;
      // Spread wider than the screen as rows come closer.
      const x = W / 2 + ((p.x + i * 0.37) % 1 - 0.5) * (W + dw) * (0.9 + z * 0.8) - dw / 2;
      rows.push(sprite(`d${i}-${j}`, SPR[pal].deck[p.sprite], x, y - dh * 0.6, dw, dh, o, p.flip));
    }
  }
  return (
    <G key="sea">
      <Defs>
        <LinearGradient id="seaFill" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={deck[0]} />
          <Stop offset="0.3" stopColor={deck[1]} />
          <Stop offset="1" stopColor={deck[2]} />
        </LinearGradient>
      </Defs>
      <Rect x={-W} y={horizon} width={W * 3} height={depth} fill="url(#seaFill)" />
      {rows}
    </G>
  );
}

/** Vapour streaming past from the vanishing point. */
export function rushWisps(W: number, H: number, cx: number, horizon: number, travel: number, puff?: string) {
  const pal = palFor(puff);
  const out = [];
  for (let i = 0; i < WISPS.length; i++) {
    const p = WISPS[i];
    const k = (travel * 0.75 + p.phase) % 1;
    const r = Math.pow(k, 2.2);
    const x = cx + Math.cos(p.ang) * p.spread * W * 0.85 * r;
    const y = horizon + Math.sin(p.ang) * p.spread * H * 0.75 * r - H * 0.02;
    const ww = (W * 0.03 + W * 0.75 * r) * p.size;
    const hh = ww * WISP_AR;
    const o = Math.min(1, k * 5) * (1 - r) * (pal === "night" ? 0.4 : 0.5);
    if (o < 0.02) continue;
    out.push(sprite(`w${i}`, SPR[pal].wisp[p.sprite], x - ww / 2, y - hh / 2, ww, hh, o));
  }
  return out;
}
