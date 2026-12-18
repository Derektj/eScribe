// AIR — hazards in console mode.
// -----------------------------------------------------------------
// Drawn inside the game's SVG, sized to sit next to the big jet:
//   birds    dark gulls that really flap
//   drones   a stealthy quad with spinning rotors and a red eye
//   tracers  glowing streaks along their flight line
// plus an amber "incoming" chevron on the screen edge for anything
// about to fly in, so every threat is seen before it arrives.

import { memo } from "react";
import { Circle, Ellipse, G, Line, Path, Polygon, Rect } from "react-native-svg";

type Bird = { id: number; x: number; y: number; vx: number; size: number };
type Drone = { id: number; x: number; y: number; vx: number; vy: number };
type Tracer = { id: number; x: number; y: number; vx: number; vy: number };

type Props = {
  w: number;
  h: number;
  /** Size multiplier (the jet is big in console mode). */
  k: number;
  t: number;
  birds: Bird[];
  drones: Drone[];
  tracers: Tracer[];
};

function incoming(key: string, x: number, y: number, w: number, h: number, k: number, red: boolean) {
  // Only for things still off-screen.
  if (x >= 0 && x <= 1) return null;
  const right = x > 1;
  const ex = right ? w - 10 * k : 10 * k;
  const ey = Math.max(16, Math.min(h - 16, y * h));
  const s = 7 * k;
  const d = right ? 1 : -1;
  const near = 1 - Math.min(1, Math.abs(right ? x - 1 : -x) / 0.3);
  const fill = red ? "#F87171" : "#FBBF24";
  return (
    <G key={key} opacity={0.35 + near * 0.6}>
      <Polygon points={`${ex + d * s * 0.6},${ey} ${ex - d * s * 0.6},${ey - s} ${ex - d * s * 0.6},${ey + s}`} fill={fill} />
      <Polygon
        points={`${ex - d * s * 1.1},${ey} ${ex - d * s * 2.1},${ey - s * 0.8} ${ex - d * s * 2.1},${ey + s * 0.8}`}
        fill={fill}
        opacity={0.55}
      />
    </G>
  );
}

function bird(b: Bird, w: number, h: number, k: number, t: number) {
  const x = b.x * w;
  const y = b.y * h;
  const s = b.size * k * 0.9;
  const flap = Math.sin(t * 13 + b.id * 1.7);
  const tip = -flap * s * 0.55;
  const mid = -s * 0.35 - flap * s * 0.2;
  return (
    <G key={`b-${b.id}`}>
      <Path
        d={`M${x - s} ${y + tip} Q${x - s * 0.45} ${y + mid} ${x} ${y} Q${x + s * 0.45} ${y + mid} ${x + s} ${y + tip}`}
        stroke="#111827"
        strokeWidth={Math.max(2, s * 0.2)}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
      <Ellipse cx={x - s * 0.08} cy={y + s * 0.06} rx={s * 0.28} ry={s * 0.11} fill="#111827" />
    </G>
  );
}

function drone(d: Drone, w: number, h: number, k: number, t: number) {
  const x = d.x * w;
  const y = d.y * h;
  const s = 11 * k;
  const spin = Math.sin(t * 40 + d.id) * 0.5 + 0.5;
  const blink = Math.sin(t * 8 + d.id) > 0;
  const tilt = Math.max(-14, Math.min(14, d.vx * -40));
  const rotors: [number, number][] = [
    [-1.15, -0.55],
    [1.15, -0.55],
    [-1.15, 0.45],
    [1.15, 0.45],
  ];
  return (
    <G key={`d-${d.id}`} transform={`rotate(${tilt} ${x} ${y})`}>
      {/* soft red glow so it reads against any sky */}
      <Circle cx={x} cy={y} r={s * 1.9} fill="#EF4444" opacity={0.1} />
      {rotors.map(([rx, ry], i) => (
        <G key={i}>
          <Line x1={x} y1={y} x2={x + rx * s} y2={y + ry * s} stroke="#374151" strokeWidth={s * 0.18} />
          <Ellipse
            cx={x + rx * s}
            cy={y + ry * s - s * 0.12}
            rx={s * (0.55 + spin * 0.12)}
            ry={s * 0.13}
            fill="#CBD5E1"
            opacity={0.35}
          />
        </G>
      ))}
      <Rect x={x - s * 0.7} y={y - s * 0.38} width={s * 1.4} height={s * 0.76} rx={s * 0.3} fill="#1F2937" />
      <Rect x={x - s * 0.55} y={y - s * 0.32} width={s * 1.1} height={s * 0.22} rx={s * 0.1} fill="#4B5563" opacity={0.7} />
      <Circle cx={x} cy={y + s * 0.08} r={s * 0.2} fill={blink ? "#FF3B3B" : "#991B1B"} />
      {blink ? <Circle cx={x} cy={y + s * 0.08} r={s * 0.42} fill="#FF3B3B" opacity={0.3} /> : null}
    </G>
  );
}

function tracer(tr: Tracer, w: number, h: number, k: number) {
  const x = tr.x * w;
  const y = tr.y * h;
  const vx = tr.vx * w;
  const vy = tr.vy * h;
  const m = Math.hypot(vx, vy) || 1;
  const len = 16 * k;
  const x0 = x - (vx / m) * len;
  const y0 = y - (vy / m) * len;
  return (
    <G key={`t-${tr.id}`}>
      <Line x1={x0} y1={y0} x2={x} y2={y} stroke="#F59E0B" strokeWidth={4 * k * 0.6} strokeLinecap="round" opacity={0.45} />
      <Line x1={x0} y1={y0} x2={x} y2={y} stroke="#FDE68A" strokeWidth={1.6 * k * 0.6} strokeLinecap="round" />
      <Circle cx={x} cy={y} r={2.2 * k * 0.6} fill="#FFFBEB" />
    </G>
  );
}

function HazardLayerImpl({ w, h, k, t, birds, drones, tracers }: Props) {
  return (
    <G>
      {birds.map((b) => bird(b, w, h, k, t))}
      {drones.map((d) => drone(d, w, h, k, t))}
      {tracers.map((tr) => tracer(tr, w, h, k))}
      {birds.map((b) => incoming(`ib-${b.id}`, b.x, b.y, w, h, k, false))}
      {drones.map((d) => incoming(`id-${d.id}`, d.x, d.y, w, h, k, true))}
    </G>
  );
}

const HazardLayer = memo(HazardLayerImpl);
export default HazardLayer;
