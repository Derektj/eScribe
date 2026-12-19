// AIR — the desert (Level 4 "Desert Spires", and the L12 home run).
// -----------------------------------------------------------------
// Replaces the old canyon walls (flat cracked slabs either side of
// the screen). Now the desert is open: flat-topped mesas on the
// horizon, dune ridges rolling toward you in perspective, and in
// Level 4 tall sandstone spires that rise out of the haze and sweep
// past. Weave between them: a clean close pass pays, clipping one
// costs a life and knocks you clear.
//
// Spire positions use the game's own lateral scale at the jet's
// depth (x 0..1 across the screen), so what you see is exactly
// what collides.

import { Ellipse, G, Path, Polygon, Rect } from "react-native-svg";

export type Spire = { id: number; x: number; d: number; s: number; passed: boolean };

/** Half-width of a spire's column at the jet, in screen widths. */
export const SPIRE_HALF = 0.032;

// Mesas on the horizon: x (0..1), width, height (fraction of h).
const MESAS_FAR = [
  [0.02, 0.16, 0.05],
  [0.3, 0.1, 0.035],
  [0.55, 0.2, 0.06],
  [0.86, 0.14, 0.045],
];
const MESAS_NEAR = [
  [-0.08, 0.2, 0.075],
  [0.62, 0.12, 0.055],
  [0.92, 0.22, 0.085],
];

function mesa(key: string, x: number, y: number, mw: number, mh: number, body: string, lit: string, cap: string) {
  // Flat top, steep sides with a talus skirt; the sun side is lit.
  const top = y - mh;
  const inset = mw * 0.14;
  const skirt = mw * 0.12;
  return (
    <G key={key}>
      <Polygon
        points={`${x - skirt},${y} ${x + inset},${top + mh * 0.18} ${x + inset * 1.15},${top} ${x + mw - inset * 1.15},${top} ${x + mw - inset},${top + mh * 0.18} ${x + mw + skirt},${y}`}
        fill={body}
      />
      <Polygon
        points={`${x + mw * 0.55},${top} ${x + mw - inset * 1.15},${top} ${x + mw - inset},${top + mh * 0.18} ${x + mw + skirt},${y} ${x + mw * 0.62},${y}`}
        fill={lit}
        opacity={0.75}
      />
      <Rect x={x + inset * 1.15} y={top} width={mw - inset * 2.3} height={Math.max(1, mh * 0.08)} fill={cap} opacity={0.8} />
    </G>
  );
}

/** Open desert floor with mesas and rolling dunes (inside the rolled
 *  world group, so it banks with the horizon). */
export function desertGround(w: number, h: number, cx: number, big: number, horizon: number, travel: number) {
  const out = [];
  // Mesas drift a touch with distance flown for depth.
  const drift = (k: number) => ((travel * k) % 1) * w;
  const far = drift(0.004);
  const near = drift(0.012);
  for (const [i, m] of MESAS_FAR.entries()) {
    for (const rep of [0, 1]) {
      const x = ((m[0] * w - far + rep * w * 1.4) % (w * 1.4)) - w * 0.2;
      out.push(mesa(`mf${i}-${rep}`, x, horizon + 1, m[1] * w, m[2] * h, "#D9A877", "#EBC593", "#F3D7AE"));
    }
  }
  for (const [i, m] of MESAS_NEAR.entries()) {
    for (const rep of [0, 1]) {
      const x = ((m[0] * w - near + rep * w * 1.5) % (w * 1.5)) - w * 0.25;
      out.push(mesa(`mn${i}-${rep}`, x, horizon + 2, m[1] * w, m[2] * h, "#B9713A", "#E09A58", "#F0B878"));
    }
  }
  // Dune ridges rolling toward the camera: a sunlit crest with a
  // soft shadow behind it, wider and faster as they come closer.
  const N = 8;
  const f = (travel * 1.2) % 1;
  for (let i = 0; i < N; i++) {
    const z = (i + f) / N;
    const zz = Math.max(0.06, 1 - z * 0.94);
    const y = horizon + 4 + (1 / zz - 1) * h * 0.045;
    if (y > h + 40) continue;
    const amp = 1 + z * z * h * 0.022;
    const thick = 1 + z * z * h * 0.05;
    const ph = i * 1.7;
    const pts: string[] = [];
    const steps = 10;
    for (let k = 0; k <= steps; k++) {
      const px = cx - big + (k / steps) * big * 2;
      const py = y - Math.sin(px / (w * 0.45) + ph) * amp;
      pts.push(`${px.toFixed(1)} ${py.toFixed(1)}`);
    }
    const crest = `M${pts.join(" L")}`;
    const o = Math.min(1, z * 5);
    out.push(
      <G key={`dn${i}`} opacity={o}>
        <Path d={`${crest} L${cx + big} ${y + thick * 1.6} L${cx - big} ${y + thick * 1.6} Z`} fill="#A9612C" opacity={0.14} />
        <Path d={`${crest} L${cx + big} ${y - thick * 0.9} L${cx - big} ${y - thick * 0.9} Z`} fill="#FBE3B8" opacity={0.16} />
      </G>,
    );
  }
  return <G key="desert">{out}</G>;
}

/** Level 4 spires, far ones first. Drawn in the rolled world group,
 *  under the jet. `groundY` is the desert floor right under the jet. */
export function desertSpires(
  spires: Spire[],
  w: number,
  h: number,
  cx: number,
  horizon: number,
  groundY: number,
  haze: string,
) {
  const sorted = [...spires].sort((a, b) => b.d - a.d);
  return sorted.map((sp) => {
    const f = 1 / (1 + Math.max(-0.12, sp.d) * 7);
    const x = cx + (sp.x * w - cx) * f;
    const base = horizon + (groundY - horizon) * f;
    const hh = h * 1.15 * f * sp.s;
    const top = base - hh;
    const half = SPIRE_HALF * w * f;
    const bw = half * 1.25; // base flare
    const tw = half * 0.85;
    const capW = half * 1.35;
    const capH = Math.max(2, hh * 0.07);
    const fadeIn = Math.min(1, (1 - sp.d) * 6);
    const fadeOut = sp.d < 0 ? Math.max(0, 1 + sp.d * 8) : 1;
    const o = fadeIn * fadeOut;
    if (o <= 0.01) return null;
    const hazeO = Math.min(0.75, Math.max(0, sp.d) * 0.85);
    const col = `M${x - bw} ${base} Q${x - half * 1.05} ${base - hh * 0.5} ${x - tw} ${top + capH} L${x + tw} ${top + capH} Q${x + half * 1.05} ${base - hh * 0.5} ${x + bw} ${base} Z`;
    const litFace = `M${x + half * 0.1} ${base} L${x + half * 0.05} ${top + capH} L${x + tw} ${top + capH} Q${x + half * 1.05} ${base - hh * 0.5} ${x + bw} ${base} Z`;
    return (
      <G key={`sp${sp.id}`} opacity={o}>
        <Ellipse cx={x + half * 0.6} cy={base} rx={bw * 2.2} ry={Math.max(1, bw * 0.35)} fill="#7A4019" opacity={0.25} />
        <Path d={col} fill="#9A4E22" />
        <Path d={litFace} fill="#DB8A47" />
        {[0.28, 0.5, 0.71].map((k) => (
          <Rect key={k} x={x - half} y={base - hh * k} width={half * 2} height={Math.max(1, hh * 0.012)} fill="#6E3313" opacity={0.35} />
        ))}
        <Rect x={x - capW} y={top} width={capW * 2} height={capH} rx={capH * 0.3} fill="#7C3B16" />
        <Rect x={x} y={top} width={capW} height={capH * 0.45} fill="#F0B070" opacity={0.7} />
        {hazeO > 0.02 ? <Path d={col} fill={haze} opacity={hazeO} /> : null}
      </G>
    );
  });
}
