// LAND — the living race world (console mode).
// -----------------------------------------------------------------
// A chase-camera view of Sali Circuit that matches the Land start
// page: pale sky and sun, grey mountains, rolling green hills, round
// trees, a wooden fence, red-and-white kerbs and dark asphalt with
// white dashes. Everything below the horizon is drawn in perspective
// and streams toward the camera with the car's real speed, so the
// world moves the way the race does.
//
// The race logic is untouched: rivals, crashes, the ghost and the
// player still live in the game's own 0..1 lane/depth space; this
// file only maps those positions onto the road in perspective.
//
// Time of day follows the race: morning on the grid, bright midday,
// golden hour for the late laps, dusk for the Elite races, and a
// grey wet sky when L12 rolls rain.

import { memo, type ReactNode } from "react";
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
  Text as SvgText,
} from "react-native-svg";

/** Short-lived effects the race asks the scene to draw, in the
 *  game's lane/depth space. */
export type SceneFx = {
  id: number;
  kind: "spark" | "pop";
  x: number;
  y: number;
  /** Age in seconds. */
  t: number;
  text?: string;
  color?: string;
};

// ---------------------------------------------------------------- palettes
type Pal = {
  skyTop: string;
  skyLow: string;
  sun: string;
  sunGlow: string;
  sunX: number; // 0..1
  sunY: number; // 0..1 of the sky
  mount: string;
  mountFar: string;
  hill: string;
  hillNear: string;
  grassFar: string;
  grassNear: string;
  stripe: string;
  road: string;
  roadNear: string;
  tree: string;
  treeLight: string;
  fence: string;
  haze: string;
};
const MORNING: Pal = {
  skyTop: "#C9DDE6",
  skyLow: "#EEF0DE",
  sun: "#FFF4CF",
  sunGlow: "#FBE7A6",
  sunX: 0.78,
  sunY: 0.3,
  mount: "#B8C5C4",
  mountFar: "#CDD7D4",
  hill: "#A6C695",
  hillNear: "#93B985",
  grassFar: "#9CC28A",
  grassNear: "#6E9E5E",
  stripe: "rgba(255,255,255,0.07)",
  road: "#5C6169",
  roadNear: "#33373E",
  tree: "#5E8F55",
  treeLight: "#79A96B",
  fence: "#8A6E52",
  haze: "rgba(238,240,222,0.55)",
};
const MIDDAY: Pal = {
  ...MORNING,
  skyTop: "#A9D0EA",
  skyLow: "#E6F0EE",
  sun: "#FFFBEA",
  sunGlow: "#FFF0B8",
  sunX: 0.62,
  sunY: 0.16,
  hill: "#9CC587",
  hillNear: "#86B874",
  grassFar: "#95C47E",
  grassNear: "#5F9A4E",
};
const GOLDEN: Pal = {
  ...MORNING,
  skyTop: "#E9CBA4",
  skyLow: "#F6DFB8",
  sun: "#FFE7B0",
  sunGlow: "#F7C07E",
  sunX: 0.24,
  sunY: 0.62,
  mount: "#B9A99B",
  mountFar: "#D2C1AE",
  hill: "#A9B47E",
  hillNear: "#93A46C",
  grassFar: "#A3B573",
  grassNear: "#6E8B4E",
  tree: "#5C7A45",
  treeLight: "#7E9A5C",
  haze: "rgba(246,223,184,0.6)",
};
const DUSK: Pal = {
  ...MORNING,
  skyTop: "#4E4A72",
  skyLow: "#E3A783",
  sun: "#FFD7A8",
  sunGlow: "#F28C6A",
  sunX: 0.7,
  sunY: 0.82,
  mount: "#6F6880",
  mountFar: "#9A8A98",
  hill: "#5F7563",
  hillNear: "#4E6754",
  grassFar: "#617C5A",
  grassNear: "#3D5A3C",
  road: "#4A4D56",
  roadNear: "#2A2C33",
  tree: "#2F4A33",
  treeLight: "#46634A",
  fence: "#5E4A3C",
  haze: "rgba(227,167,131,0.45)",
};
const WET: Pal = {
  ...MORNING,
  skyTop: "#8E9AA6",
  skyLow: "#C9D0D4",
  sun: "#DDE3E6",
  sunGlow: "#C9D0D4",
  sunY: 0.2,
  mount: "#8F9AA0",
  mountFar: "#AAB3B7",
  hill: "#7E9A82",
  hillNear: "#6D8B71",
  grassFar: "#7FA078",
  grassNear: "#4E7449",
  road: "#4B5058",
  roadNear: "#262A30",
  haze: "rgba(201,208,212,0.7)",
};
export function paletteFor(level: number, wet: boolean): Pal {
  if (wet) return WET;
  if (level <= 3) return MORNING;
  if (level <= 6) return MIDDAY;
  if (level <= 9) return GOLDEN;
  return DUSK;
}

// ---------------------------------------------------------------- geometry
/** Horizon as a share of the height. */
export const HORIZON = 0.37;
/** World depth (game y, 0 far .. 1 near) -> screen depth 0..1. */
export const depthP = (y: number) => Math.pow(Math.max(0, y), 1.5);
/** Player's row in the game (see checkCollisions). */
export const PLAYER_Y = 0.7;

export function makeView(w: number, h: number, cam = 0.5) {
  const hz = h * HORIZON;
  const ground = h - hz;
  const roadHalf = (p: number) => w * (0.032 + 0.37 * p);
  const sy = (p: number) => hz + ground * p;
  /** Game lane x (road edges at 0.14 and 0.86) -> screen x at depth p. */
  /** Road centre on screen at depth p: the chase camera follows the
   *  car across the road, so the road slides the other way. */
  const cxAt = (p: number) => w / 2 - ((cam - 0.5) / 0.36) * roadHalf(p);
  const sx = (x: number, p: number) => cxAt(p) + ((x - 0.5) / 0.36) * roadHalf(p);
  const playerP = depthP(PLAYER_Y);
  // Car size at the player's row; everything else scales by depth.
  const carW = Math.min(w * 0.18, h * 0.34);
  const scaleAt = (p: number) => p / playerP;
  return { hz, ground, roadHalf, sy, sx, cxAt, playerP, carW, scaleAt };
}
export type View = ReturnType<typeof makeView>;

// ---------------------------------------------------------------- sky layer
// Redrawn only when its inputs change (not every frame).
const SkyLayer = memo(function SkyLayer({
  w,
  h,
  pal,
  pan,
}: {
  w: number;
  h: number;
  pal: Pal;
  pan: number; // px, mountains shift opposite to the car
}) {
  const hz = h * HORIZON;
  const sunR = h * 0.075;
  const sunX = pal.sunX * w;
  const sunY = pal.sunY * hz;
  const mw = w * 1.3;
  const m0 = -w * 0.15 + pan * 0.35;
  const h0 = -w * 0.15 + pan * 0.7;
  const peaks = (x0: number, base: number, amp: number, n: number, seed: number) => {
    let d = `M${x0} ${base}`;
    for (let i = 0; i <= n; i++) {
      const x = x0 + (i / n) * mw;
      const up = i % 2 === 1;
      const k = ((i * 37 + seed) % 10) / 10;
      d += ` L${x} ${up ? base - amp * (0.55 + 0.45 * k) : base - amp * 0.12 * k}`;
    }
    return `${d} L${x0 + mw} ${hz + 2} L${x0} ${hz + 2} Z`;
  };
  return (
    <G>
      <Defs>
        <LinearGradient id="lsSky" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={pal.skyTop} />
          <Stop offset="1" stopColor={pal.skyLow} />
        </LinearGradient>
        <RadialGradient id="lsSun" cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor={pal.sunGlow} stopOpacity={0.9} />
          <Stop offset="1" stopColor={pal.sunGlow} stopOpacity={0} />
        </RadialGradient>
        <LinearGradient id="lsHaze" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={pal.haze} stopOpacity={0} />
          <Stop offset="1" stopColor={pal.haze} stopOpacity={1} />
        </LinearGradient>
      </Defs>
      <Rect x={0} y={0} width={w} height={hz + 4} fill="url(#lsSky)" />
      <Circle cx={sunX} cy={sunY} r={sunR * 3.2} fill="url(#lsSun)" />
      <Circle cx={sunX} cy={sunY} r={sunR} fill={pal.sun} />
      {/* soft clouds */}
      {[
        [0.16, 0.22, 1],
        [0.46, 0.12, 0.8],
        [0.9, 0.38, 0.7],
      ].map(([cx, cy, k], i) => (
        <G key={i} opacity={0.55}>
          <Ellipse cx={cx * w + pan * 0.15} cy={cy * hz} rx={w * 0.06 * k} ry={h * 0.022 * k} fill="#FFFFFF" />
          <Ellipse cx={cx * w + pan * 0.15 + w * 0.035 * k} cy={cy * hz - h * 0.012 * k} rx={w * 0.04 * k} ry={h * 0.02 * k} fill="#FFFFFF" />
        </G>
      ))}
      {/* mountains, far then near */}
      <Path d={peaks(m0, hz - h * 0.04, h * 0.17, 9, 3)} fill={pal.mountFar} />
      <Path d={peaks(m0 + w * 0.08, hz - h * 0.01, h * 0.12, 11, 7)} fill={pal.mount} />
      {/* rolling hills */}
      <Path
        d={`M${h0} ${hz - h * 0.03} Q ${h0 + mw * 0.2} ${hz - h * 0.1} ${h0 + mw * 0.42} ${hz - h * 0.035} T ${h0 + mw * 0.8} ${hz - h * 0.05} T ${h0 + mw * 1.2} ${hz - h * 0.03} V ${hz + 2} H ${h0} Z`}
        fill={pal.hill}
      />
      <Rect x={0} y={hz - h * 0.08} width={w} height={h * 0.085} fill="url(#lsHaze)" />
    </G>
  );
});

// ---------------------------------------------------------------- cars
/** The player's green car seen from behind (same design as the start
 *  page hero: green body, silver pods, white helmet with a blue visor,
 *  tall black rear wing, four exhausts, little spikes). Drawn in a
 *  100 x 60 box, origin at the middle of the ground line. */
export const CarRear = memo(function CarRear({
  body = "#1F8A47",
  dark = "#13673A",
  accent,
  num,
  damage = 0,
  flame = 0,
  brake = false,
}: {
  body?: string;
  dark?: string;
  /** Livery stripe colour. */
  accent?: string;
  /** Race number on the wing. */
  num?: number;
  /** 0..1: scuffs, a cracked pod, a bent wing, scorch marks. */
  damage?: number;
  flame?: number; // 0..1 exhaust glow
  brake?: boolean;
}) {
  const bent = damage > 0.5 ? Math.min(14, (damage - 0.5) * 28) : 0;
  return (
    <G>
      {/* shadow */}
      <Ellipse cx={0} cy={0} rx={52} ry={6} fill="#000" opacity={0.28} />
      {/* rear tyres */}
      <Rect x={-50} y={-26} width={20} height={26} rx={5} fill="#1C1C20" />
      <Rect x={30} y={-26} width={20} height={26} rx={5} fill="#1C1C20" />
      <Rect x={-47} y={-23} width={14} height={2} fill="#3A3A40" />
      <Rect x={33} y={-23} width={14} height={2} fill="#3A3A40" />
      {/* floor + diffuser */}
      <Path d="M-34 -6 H34 L30 -1 H-30 Z" fill="#202026" />
      {/* body */}
      <Path d={`M-30 -8 Q-30 -26 -14 -30 H14 Q30 -26 30 -8 Z`} fill={body} />
      {/* silver pods */}
      <Path d="M-30 -9 L-29 -20 L-19 -22 L-19 -9 Z" fill="#DDE3EA" />
      <Path d="M30 -9 L29 -20 L19 -22 L19 -9 Z" fill="#DDE3EA" />
      <Rect x={-30} y={-14} width={60} height={2} fill="#F4F6F8" opacity={0.9} />
      {/* engine cover + spikes */}
      <Path d="M-12 -30 Q0 -40 12 -30 Z" fill={dark} />
      <Path d="M-22 -28 L-19 -36 L-16 -28 Z" fill="#D8DEE6" />
      <Path d="M16 -28 L19 -36 L22 -28 Z" fill="#D8DEE6" />
      {/* helmet with visor arch and antennae */}
      <Circle cx={0} cy={-36} r={7} fill="#F7F8FA" />
      <Path d="M-6 -37 Q0 -43 6 -37" stroke="#3FA9F5" strokeWidth={2} fill="none" />
      <Path d="M-5 -40 L-9 -48 M5 -40 L9 -48" stroke="#1C1C20" strokeWidth={1.4} />
      <Circle cx={-9} cy={-48} r={1.6} fill="#1C1C20" />
      <Circle cx={9} cy={-48} r={1.6} fill="#1C1C20" />
      {/* rear wing (bends when the car is badly hurt) */}
      <G transform={bent ? `rotate(${bent} -36 -47)` : undefined}>
        <Rect x={-36} y={-50} width={72} height={6} rx={1.5} fill="#1C1C20" />
        <Rect x={-36} y={-50} width={72} height={2} fill={accent ?? body} />
        {num != null ? (
          <SvgText x={0} y={-45.2} fontSize={5.5} fontWeight="900" fill="#F4F1EC" textAnchor="middle">
            {String(num)}
          </SvgText>
        ) : null}
        {damage > 0.8 ? null : <Rect x={34} y={-54} width={4} height={22} rx={1} fill={dark} />}
      </G>
      <Rect x={-38} y={-54} width={4} height={22} rx={1} fill={dark} />
      <Rect x={-2} y={-44} width={4} height={10} fill="#1C1C20" />
      {/* livery stripe */}
      {accent ? <Rect x={-4} y={-30} width={8} height={21} fill={accent} opacity={0.9} /> : null}
      {/* damage: scuffs, a cracked pod, scorch */}
      {damage > 0.2 ? (
        <G>
          <Path d="M-26 -20 l5 -3 l3 4 l4 -2 l1 5 l-7 2 Z" fill="#1C1C20" opacity={0.45} />
          <Path d="M21 -12 l4 -6 l3 3 l2 -2" stroke="#1C1C20" strokeWidth={1.2} fill="none" opacity={0.7} />
        </G>
      ) : null}
      {damage > 0.45 ? (
        <G>
          <Path d="M19 -9 L19 -22 L29 -20 L30 -9 Z" fill="#4A4F57" />
          <Path d="M20 -20 l3 4 l-2 3 l4 3" stroke="#F4F1EC" strokeWidth={0.8} fill="none" />
          <Path d="M-14 -27 q6 -4 12 0 q-2 6 -8 6 Z" fill="#1C1C20" opacity={0.55} />
        </G>
      ) : null}
      {damage > 0.75 ? (
        <Path d="M-10 -31 Q0 -38 10 -31 L8 -26 Q0 -30 -8 -26 Z" fill="#111" opacity={0.75} />
      ) : null}
      {/* rain light */}
      <Rect x={-4} y={-12} width={8} height={4} rx={1} fill={brake ? "#FF3B2E" : "#6B1F1A"} />
      {brake ? <Circle cx={0} cy={-10} r={7} fill="#FF3B2E" opacity={0.3} /> : null}
      {/* four exhausts */}
      {[-17, -9, 9, 17].map((x) => (
        <G key={x}>
          <Circle cx={x} cy={-10} r={3} fill="#9AA3AD" />
          <Circle cx={x} cy={-10} r={1.7} fill="#2A2A30" />
          {flame > 0.05 ? (
            <Circle cx={x} cy={-10} r={2 + flame * 3} fill="#FFB347" opacity={0.35 + flame * 0.5} />
          ) : null}
        </G>
      ))}
    </G>
  );
});

// ---------------------------------------------------------------- scene
type RivalLite = {
  id: number;
  x: number;
  y: number;
  color: string;
  accent?: string;
  num?: number;
  hitT?: number;
  dmg?: number;
  braking?: boolean;
  out?: boolean;
};
type CrashLite = { id: number; x: number; y: number; t: number };

export type SceneProps = {
  w: number;
  h: number;
  level: number;
  wet: boolean;
  scroll: number; // game's trackScroll (0..1000, wraps)
  carX: number;
  steer: number; // -1..1, for parallax and lean
  speed: number; // 0..1.25
  brake: boolean;
  boost: boolean;
  airLift: number; // px
  invuln: boolean; // flash after a hit
  showPlayer: boolean; // false in cockpit view
  rivals: RivalLite[];
  grudge: { x: number; y: number } | null;
  crashes: CrashLite[];
  ghostX: number | null;
  lightsStage: number; // L2 0..3
  chicanes: boolean;
  banking: number; // degrees
  water: boolean;
  hairpin: boolean;
  pitLane: boolean;
  /** ms clock for wobble, smoke and shake. */
  now?: number;
  /** 0..1 our car's damage. */
  damage?: number;
  /** 0..1 camera shake. */
  shake?: number;
  /** 0..1 our car hopping after a hit. */
  bounce?: number;
  /** 0..1 slipstream build-up. */
  slip?: number;
  fx?: SceneFx[];
  /** Depth (game y) of the chequered finish line, or null. */
  finishY?: number | null;
  /** Last lap: the line gets the FINISH gantry. */
  finishGantry?: boolean;
  /** Chase camera's lane position (follows the car). */
  cam?: number;
  /** Our sideways speed, for the car's yaw into a turn. */
  yaw?: number;
};

const DASH = 50; // world units per dash cycle (1000 / 20)
const KERB = 40; // per kerb block (1000 / 25)
const POST = 62.5; // fence post spacing (1000 / 16)
const TREE = 100; // tree spacing (1000 / 10)
const STRIPE = 100; // grass mowing stripes (1000 / 10)
const N_DASH = 14;
const N_KERB = 22;
const N_POST = 16;
const N_TREE = 9;
const N_STRIPE = 9;

/** Repeating items streaming toward the camera. Calls `f(u0, u1, id)`
 *  for each item between the horizon (u = 0) and the camera (u = 1). */
function stream(
  scroll: number,
  period: number,
  n: number,
  f: (u0: number, u1: number, id: number) => void,
) {
  const s = scroll / period;
  const k = Math.floor(s);
  const frac = s - k;
  for (let i = -1; i <= n; i++) {
    const u0 = (i + frac) / n;
    const u1 = (i + frac + 1) / n;
    if (u1 <= 0 || u0 >= 1.05) continue;
    f(Math.max(0, u0), Math.min(1.05, u1), i - k);
  }
}

export function LandScene(props: SceneProps) {
  const { w, h, level, wet, scroll, carX, steer, speed } = props;
  const v = makeView(w, h, props.cam ?? 0.5);
  const pal = paletteFor(level, wet);
  const { hz, sy, sx, roadHalf, cxAt } = v;
  // Strip depth u (even spacing in the world) -> screen depth p.
  const P = (u: number) => u * u;

  // --- ground: grass with mowing stripes
  let stripes = "";
  stream(scroll, STRIPE, N_STRIPE, (u0, u1, id) => {
    if (((id % 2) + 2) % 2) return;
    const y0 = sy(P(u0));
    const y1 = sy(P(u1));
    stripes += `M0 ${y0} H${w} V${y1} H0 Z `;
  });

  // --- road edges + kerbs
  const edge = (side: -1 | 1, p: number) => cxAt(p) + side * roadHalf(p);
  const roadPath = `M${edge(-1, 0)} ${hz} L${edge(1, 0)} ${hz} L${edge(1, 1.05)} ${sy(1.05)} L${edge(-1, 1.05)} ${sy(1.05)} Z`;
  let kerbRed = "";
  let kerbWhite = "";
  stream(scroll, KERB, N_KERB, (u0, u1, id) => {
    const p0 = P(u0);
    const p1 = P(u1);
    const t0 = 0.012 * w * (0.2 + p0 * 1.6);
    const t1 = 0.012 * w * (0.2 + p1 * 1.6);
    const red = ((id % 2) + 2) % 2 === 0;
    for (const side of [-1, 1] as const) {
      const a = edge(side, p0);
      const b = edge(side, p1);
      const quad = `M${a} ${sy(p0)} L${a + side * t0} ${sy(p0)} L${b + side * t1} ${sy(p1)} L${b} ${sy(p1)} Z `;
      if (red) kerbRed += quad;
      else kerbWhite += quad;
    }
  });

  // --- centre dashes
  let dashes = "";
  stream(scroll, DASH, N_DASH, (u0, u1, id) => {
    if (((id % 2) + 2) % 2) return;
    const p0 = P(u0);
    const p1 = P(u1);
    const hw0 = Math.max(0.4, w * 0.0035 * (0.3 + p0 * 2));
    const hw1 = Math.max(0.4, w * 0.0035 * (0.3 + p1 * 2));
    const cx0 = cxAt(p0);
    const cx1 = cxAt(p1);
    dashes += `M${cx0 - hw0} ${sy(p0)} L${cx0 + hw0} ${sy(p0)} L${cx1 + hw1} ${sy(p1)} L${cx1 - hw1} ${sy(p1)} Z `;
  });

  // --- fence: posts and a rail on both sides, beyond the kerbs
  let fence = "";
  const fenceX = (side: -1 | 1, p: number) => cxAt(p) + side * roadHalf(p) * 1.55;
  stream(scroll, POST, N_POST, (u0) => {
    const p = P(u0);
    const ph = h * 0.06 * (0.15 + p * 1.2);
    const pw = Math.max(0.6, w * 0.003 * (0.2 + p * 2));
    for (const side of [-1, 1] as const) {
      const x = fenceX(side, p);
      fence += `M${x - pw} ${sy(p)} H${x + pw} V${sy(p) - ph} H${x - pw} Z `;
    }
  });
  const railTop = (side: -1 | 1, p: number) => sy(p) - h * 0.06 * (0.15 + p * 1.2) * 0.8;
  const rail = (side: -1 | 1) =>
    `M${fenceX(side, 0)} ${railTop(side, 0)} L${fenceX(side, 1.05)} ${railTop(side, 1.05)}`;

  // --- trees: big round tops further out, alternate sides
  const trees: { x: number; y: number; s: number; id: number }[] = [];
  stream(scroll, TREE, N_TREE, (u0, _u1, id) => {
    const p = P(u0);
    // A tree on each side, staggered in distance from the road, plus
    // a smaller one further out every other spot.
    for (const side of [-1, 1] as const) {
      const j = id * 2 + (side > 0 ? 1 : 0);
      const far = 2.2 + (((((j * 7) % 5) + 5) % 5) / 5) * 0.9;
      trees.push({ x: cxAt(p) + side * roadHalf(p) * far, y: sy(p), s: 0.12 + p * 1.25, id: j });
      if (((j % 2) + 2) % 2 === 0) {
        trees.push({ x: cxAt(p) + side * roadHalf(p) * (far + 1.3), y: sy(p) - 1, s: (0.12 + p * 1.25) * 0.75, id: j + 10000 });
      }
    }
  });
  trees.sort((a, b) => a.y - b.y);

  // --- cars, sorted far to near
  const now = props.now ?? 0;
  const cars: {
    key: string;
    x: number;
    p: number;
    color: string;
    dark: string;
    big?: boolean;
    ghost?: boolean;
    r?: RivalLite;
  }[] = [];
  for (const r of props.rivals) {
    if (r.y < -0.02 || r.y > 1.2) continue;
    cars.push({ key: `r${r.id}`, x: r.x, p: depthP(r.y), color: r.color, dark: "#1C1C20", r });
  }
  if (props.grudge) {
    cars.push({ key: "grudge", x: props.grudge.x, p: depthP(props.grudge.y), color: "#7F1D1D", dark: "#450A0A", big: true });
  }
  cars.sort((a, b) => a.p - b.p);
  const pP = v.playerP;
  const near = cars.filter((c) => c.p > pP);
  const far = cars.filter((c) => c.p <= pP);
  const carAt = (c: (typeof cars)[number]) => {
    const k = (v.carW / 100) * Math.min(1.3, v.scaleAt(c.p)) * (c.big ? 1.15 : 0.92);
    // Cars that have been passed slip out of shot instead of filling it.
    const fade = c.p > 0.9 ? Math.max(0, 1 - (c.p - 0.9) / 0.25) : 1;
    const r = c.r;
    // A car that was just hit wobbles; a wrecked one spins.
    const rot = r?.out
      ? ((now / 3) % 360)
      : r?.hitT
        ? Math.sin(now / 28) * r.hitT * 16
        : 0;
    const dmg = r?.dmg ?? 0;
    return (
      <G key={c.key} opacity={fade} transform={`translate(${sx(c.x, c.p)} ${sy(c.p)}) scale(${k})`}>
        <G transform={rot ? `rotate(${rot} 0 -20)` : undefined}>
          <CarRear
            body={c.color}
            dark={c.dark}
            accent={r?.accent}
            num={r?.num}
            damage={dmg}
            brake={!!r?.braking}
          />
        </G>
        {dmg > 0.45 || r?.out ? <Smoke now={now + (r?.id ?? 0) * 137} amount={r?.out ? 1 : dmg} /> : null}
      </G>
    );
  };

  const pan = -(carX - 0.5) * w * 0.12 - steer * w * 0.01;
  const shake = props.shake ?? 0;
  const shX = shake ? Math.sin(now / 19) * shake * w * 0.012 : 0;
  const shY = shake ? Math.cos(now / 23) * shake * h * 0.014 : 0;
  const bounce = props.bounce ?? 0;
  const tilt = props.banking + (props.showPlayer ? -steer * 0.6 : 0);
  const k = v.carW / 100;
  const px = sx(carX, pP);
  const py =
    sy(pP) - props.airLift - Math.abs(Math.sin(bounce * 10)) * bounce * k * 16;

  return (
    <Svg width={w} height={h}>
      <G
        transform={
          `translate(${shX} ${shY})` +
          (tilt ? ` rotate(${tilt} ${w / 2} ${h * 0.75})` : "")
        }
      >
        <SkyLayer w={w} h={h} pal={pal} pan={Math.round(pan)} />
        {/* ground */}
        <Defs>
          <LinearGradient id="lsGrass" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={pal.grassFar} />
            <Stop offset="1" stopColor={pal.grassNear} />
          </LinearGradient>
          <LinearGradient id="lsRoad" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={pal.road} />
            <Stop offset="1" stopColor={pal.roadNear} />
          </LinearGradient>
        </Defs>
        <Rect x={-w * 0.2} y={hz} width={w * 1.4} height={h} fill="url(#lsGrass)" />
        <Path d={stripes} fill={pal.stripe} />
        {/* far trees sit behind the fence */}
        {trees
          .filter((t) => t.y < sy(0.35))
          .map((t) => (
            <Tree key={`t${t.id}`} {...t} pal={pal} h={h} />
          ))}
        <Path d={rail(-1)} stroke={pal.fence} strokeWidth={Math.max(1, h * 0.004)} />
        <Path d={rail(1)} stroke={pal.fence} strokeWidth={Math.max(1, h * 0.004)} />
        <Path d={fence} fill={pal.fence} />
        {/* road */}
        <Path d={roadPath} fill="url(#lsRoad)" />
        {wet ? <Path d={roadPath} fill="#9FB6C8" opacity={0.18} /> : null}
        <Path d={kerbRed} fill="#C8452F" />
        <Path d={kerbWhite} fill="#F4F1EC" />
        <Path d={dashes} fill="#F4F1EC" opacity={0.92} />
        {/* rubbered-in racing lines */}
        {[0.36, 0.64].map((lx) => (
          <Path
            key={lx}
            d={`M${sx(lx - 0.035, 0)} ${hz} L${sx(lx + 0.035, 0)} ${hz} L${sx(lx + 0.035, 1.05)} ${sy(1.05)} L${sx(lx - 0.035, 1.05)} ${sy(1.05)} Z`}
            fill="#000"
            opacity={0.07}
          />
        ))}
        {props.finishY != null && props.finishY >= 0 && props.finishY < 1.1 ? (
          <FinishLine v={v} y={props.finishY} w={w} h={h} gantry={!!props.finishGantry} />
        ) : null}
        {props.pitLane ? (
          <Path
            d={`M${edge(-1, 0) - 2} ${hz} L${edge(-1, 0) + roadHalf(0) * 0.35} ${hz} L${edge(-1, 1.05) + roadHalf(1.05) * 0.35} ${sy(1.05)} L${edge(-1, 1.05)} ${sy(1.05)} Z`}
            fill="#F59E0B"
            opacity={0.22}
          />
        ) : null}
        {/* L3 chicanes: a red/white racing line painted flat on the
            road (paint, not an obstacle) weaving through the bends */}
        {props.chicanes
          ? (() => {
              const out: ReactNode[] = [];
              stream(scroll, 60, 9, (u0, _u1, id) => {
                const p = P(u0);
                const swing = Math.sin(scroll / 100 + id * 0.9) * 0.18;
                const bw = roadHalf(p) * 0.28;
                const bh = Math.max(1, h * 0.012 * p);
                out.push(
                  <Rect
                    key={`ch${id}`}
                    opacity={0.7}
                    x={sx(0.5 + swing, p) - bw / 2}
                    y={sy(p) - bh}
                    width={bw}
                    height={bh}
                    rx={bh * 0.2}
                    fill={((id % 2) + 2) % 2 ? "#F3F4F6" : "#DC2626"}
                  />,
                );
              });
              return out;
            })()
          : null}
        {/* L4 water spot and hairpin line */}
        {props.water ? (
          <G opacity={0.75}>
            <Ellipse cx={cxAt(depthP(0.47))} cy={sy(depthP(0.47))} rx={roadHalf(depthP(0.47)) * 0.8} ry={Math.max(3, h * 0.025)} fill="#38BDF8" />
            <Ellipse cx={cxAt(depthP(0.47)) - roadHalf(depthP(0.47)) * 0.2} cy={sy(depthP(0.47)) - 1} rx={roadHalf(depthP(0.47)) * 0.3} ry={Math.max(1, h * 0.006)} fill="#E0F2FE" opacity={0.8} />
          </G>
        ) : null}
        {props.hairpin ? (
          <Path
            d={`M${sx(0.2, depthP(0.25))} ${sy(depthP(0.25))} Q ${cxAt(depthP(0.4))} ${sy(depthP(0.4))} ${sx(0.8, depthP(0.25))} ${sy(depthP(0.25))}`}
            stroke="#F97316"
            strokeWidth={3}
            strokeDasharray="6 4"
            fill="none"
          />
        ) : null}
        {/* L2 start gantry over the road */}
        {level === 2 ? (
          <G>
            <Rect x={edge(-1, 0.05) - 4} y={sy(0.05) - h * 0.14} width={3} height={h * 0.14} fill="#3A3330" />
            <Rect x={edge(1, 0.05) + 1} y={sy(0.05) - h * 0.14} width={3} height={h * 0.14} fill="#3A3330" />
            <Rect x={cxAt(0.05) - w * 0.07} y={sy(0.05) - h * 0.15} width={w * 0.14} height={h * 0.05} rx={4} fill="#1F1B1A" />
            {[0, 1, 2].map((i) => {
              const on = props.lightsStage >= i + 1;
              const col = i === 0 ? "#FF3B2E" : i === 1 ? "#FBBF24" : "#22C55E";
              return (
                <G key={i}>
                  {on ? <Circle cx={cxAt(0.05) + (i - 1) * w * 0.04} cy={sy(0.05) - h * 0.125} r={h * 0.028} fill={col} opacity={0.35} /> : null}
                  <Circle cx={cxAt(0.05) + (i - 1) * w * 0.04} cy={sy(0.05) - h * 0.125} r={h * 0.015} fill={on ? col : "#3A2421"} />
                </G>
              );
            })}
          </G>
        ) : null}
        {far.map(carAt)}
        {/* near trees overlap the road edge a little */}
        {trees
          .filter((t) => t.y >= sy(0.35))
          .map((t) => (
            <Tree key={`t${t.id}`} {...t} pal={pal} h={h} />
          ))}
        {/* ghost of your best lap */}
        {props.ghostX != null ? (
          <G opacity={0.32} transform={`translate(${sx(props.ghostX, pP)} ${py}) scale(${k})`}>
            <CarRear body="#86EFAC" dark="#15803D" />
          </G>
        ) : null}
        {props.showPlayer && (props.slip ?? 0) > 0.25 ? (
          <G opacity={Math.min(0.7, (props.slip ?? 0) * 0.8)}>
            {[-34, -18, 18, 34].map((ox, i) => {
              const ph = ((now / 260 + i * 0.27) % 1);
              return (
                <Rect
                  key={i}
                  x={px + ox * k}
                  y={py - (70 - ph * 90) * k}
                  width={Math.max(1, 1.4 * k)}
                  height={22 * k}
                  rx={1}
                  fill="#FFFFFF"
                  opacity={1 - ph}
                />
              );
            })}
          </G>
        ) : null}
        {props.showPlayer ? (
          <G opacity={props.invuln ? 0.55 : 1} transform={`translate(${px} ${py}) scale(${k}) rotate(${(props.yaw ?? steer * 0.9) * 7 + (bounce ? Math.sin(now / 30) * bounce * 4 : 0)})`}>
            <CarRear
              flame={props.boost ? 1 : Math.max(0, speed - 0.6)}
              brake={props.brake}
              damage={props.damage ?? 0}
              accent="#F4F1EC"
              num={8}
            />
            {(props.damage ?? 0) > 0.35 ? <Smoke now={now} amount={props.damage ?? 0} /> : null}
          </G>
        ) : null}
        {near.map(carAt)}
        {props.crashes.map((c) => {
          const p = depthP(c.y);
          const a = Math.max(0, 1 - c.t / 2.2);
          const s = v.scaleAt(p);
          return (
            <G key={`c${c.id}`} transform={`translate(${sx(c.x, p)} ${sy(p) - 10 * s})`}>
              <Circle r={(30 - c.t * 10) * s} fill="#F97316" opacity={a} />
              <Circle r={(15 - c.t * 5) * s} fill="#FBBF24" opacity={a} />
            </G>
          );
        })}
        {/* sparks from contact */}
        {(props.fx ?? []).map((f) => {
          const p = depthP(f.y);
          const s2 = v.scaleAt(p);
          const fx = sx(f.x, p);
          const fy = sy(p) - 14 * s2 * (v.carW / 100);
          if (f.kind === "pop") {
            const a = Math.max(0, 1 - f.t / 1.2);
            return (
              <SvgText
                key={`fx${f.id}`}
                x={fx}
                y={fy - f.t * h * 0.08}
                fontSize={Math.max(12, h * 0.05)}
                fontWeight="900"
                textAnchor="middle"
                fill={f.color ?? "#FFFFFF"}
                stroke="#1C1C20"
                strokeWidth={0.8}
                opacity={a}
              >
                {f.text ?? ""}
              </SvgText>
            );
          }
          const a = Math.max(0, 1 - f.t / 0.7);
          const len = (4 + f.t * 70) * s2 * (v.carW / 100);
          return (
            <G key={`fx${f.id}`} opacity={a}>
              <Circle cx={fx} cy={fy} r={(10 - f.t * 10) * s2 * (v.carW / 100)} fill="#FFF7CC" opacity={0.7} />
              {Array.from({ length: 9 }).map((_, i) => {
                const ang = (i / 9) * Math.PI * 2 + f.id;
                const x2 = fx + Math.cos(ang) * len;
                const y2 = fy + Math.sin(ang) * len * 0.7 + f.t * f.t * 120 * s2;
                return (
                  <Path
                    key={i}
                    d={`M${fx + Math.cos(ang) * len * 0.45} ${fy + Math.sin(ang) * len * 0.3} L${x2} ${y2}`}
                    stroke={i % 3 === 0 ? "#FFFFFF" : i % 3 === 1 ? "#FBBF24" : "#F97316"}
                    strokeWidth={Math.max(1, 1.6 * s2)}
                    strokeLinecap="round"
                  />
                );
              })}
            </G>
          );
        })}
        {/* a car closing from behind: a pulsing marker on its lane */}
        {[
          ...props.rivals,
          ...(props.grudge ? [{ id: -1, x: props.grudge.x, y: props.grudge.y, out: false }] : []),
        ]
          .filter((r) => r.y > 0.9 && r.y < 1.35 && !r.out)
          .map((r) => {
            const bx = Math.max(16, Math.min(w - 16, sx(r.x, 1)));
            const a = 0.55 + 0.45 * Math.abs(Math.sin(now / 140));
            return (
              <G key={`bh${r.id}`} opacity={a}>
                <Path
                  d={`M${bx - 13} ${h - 6} L${bx} ${h - 22} L${bx + 13} ${h - 6} Z`}
                  fill="#F59E0B"
                  stroke="#1C1C20"
                  strokeWidth={1.2}
                />
              </G>
            );
          })}
        {/* speed rush at the screen edges */}
        {speed > 0.75 ? (
          <G opacity={Math.min(0.5, (speed - 0.75) * 1.4)}>
            {[0.1, 0.3, 0.55, 0.8].map((f, i) => {
              const yy = hz + (h - hz) * (0.3 + f * 0.7);
              const off = ((scroll * 3 + i * 97) % 200) / 200;
              return (
                <G key={i}>
                  <Rect x={-w * 0.02 + off * w * 0.06} y={yy} width={w * 0.08} height={1.5} fill="#FFFFFF" />
                  <Rect x={w * 0.94 - off * w * 0.06} y={yy + 8} width={w * 0.08} height={1.5} fill="#FFFFFF" />
                </G>
              );
            })}
          </G>
        ) : null}
      </G>
    </Svg>
  );
}

function Tree({ x, y, s, id, pal, h }: { x: number; y: number; s: number; id: number; pal: Pal; h: number }) {
  const r = h * 0.07 * s * (0.85 + (((id * 13) % 5) / 5) * 0.35);
  return (
    <G>
      <Ellipse cx={x} cy={y} rx={r * 1.1} ry={r * 0.22} fill="#000" opacity={0.12} />
      <Rect x={x - r * 0.12} y={y - r * 1.5} width={r * 0.24} height={r * 1.5} fill={pal.fence} />
      <Circle cx={x} cy={y - r * 1.85} r={r} fill={pal.tree} />
      <Circle cx={x - r * 0.35} cy={y - r * 2.05} r={r * 0.6} fill={pal.treeLight} />
    </G>
  );
}

/** Grey smoke curling up from a damaged car, in CarRear's own units. */
function Smoke({ now, amount }: { now: number; amount: number }) {
  const dark = amount > 0.8;
  return (
    <G>
      {[0, 1, 2, 3, 4].map((i) => {
        const ph = ((now / 900 + i / 5) % 1);
        const x = Math.sin(i * 2.3 + ph * 3) * 10 + ph * 8;
        const y = -34 - ph * 70;
        const r = 6 + ph * 18;
        return (
          <Circle
            key={i}
            cx={x}
            cy={y}
            r={r}
            fill={dark ? "#3A3A40" : "#9CA3AF"}
            opacity={(1 - ph) * Math.min(0.55, amount * 0.6)}
          />
        );
      })}
      {dark ? (
        <G opacity={0.6 + 0.4 * Math.abs(Math.sin(now / 70))}>
          <Path d="M-6 -30 Q-3 -44 0 -36 Q3 -46 6 -30 Z" fill="#F97316" />
          <Path d="M-3 -30 Q0 -38 3 -30 Z" fill="#FDE68A" />
        </G>
      ) : null}
    </G>
  );
}

/** Chequered finish line across the road with a gantry above it. */
function FinishLine({
  v,
  y,
  w,
  h,
  gantry,
}: {
  v: View;
  y: number;
  w: number;
  h: number;
  gantry: boolean;
}) {
  const p = depthP(y);
  const n = 14;
  const left = v.sx(0.14, p) - v.roadHalf(p) * 0.06;
  const right = v.sx(0.86, p) + v.roadHalf(p) * 0.06;
  const cw = (right - left) / n;
  const bh = Math.max(1.5, h * 0.022 * p * 1.4);
  const yy = v.sy(p);
  const sq: ReactNode[] = [];
  for (let row = 0; row < 2; row++) {
    for (let i = 0; i < n; i++) {
      if ((i + row) % 2) continue;
      sq.push(
        <Rect key={`${row}-${i}`} x={left + i * cw} y={yy - bh * (2 - row)} width={cw} height={bh} fill="#111" />,
      );
    }
  }
  const postH = h * 0.2 * (0.15 + p * 1.1);
  const s = v.scaleAt(p);
  return (
    <G>
      <Rect x={left} y={yy - bh * 2} width={right - left} height={bh * 2} fill="#F4F1EC" />
      {sq}
      {gantry ? (
        <G>
      <Rect x={left - 3 * s} y={yy - postH} width={Math.max(1.5, 4 * s)} height={postH} fill="#2B2522" />
      <Rect x={right} y={yy - postH} width={Math.max(1.5, 4 * s)} height={postH} fill="#2B2522" />
      <Rect x={left} y={yy - postH} width={right - left} height={Math.max(4, postH * 0.18)} fill="#C8452F" />
      <SvgText
        x={w / 2 + (left + right - w) / 2}
        y={yy - postH + Math.max(4, postH * 0.18) * 0.78}
        fontSize={Math.max(5, postH * 0.14)}
        fontWeight="900"
        fill="#F4F1EC"
        textAnchor="middle"
      >
        FINISH
      </SvgText>
        </G>
      ) : null}
    </G>
  );
}
