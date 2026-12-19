// AIR — the flight world behind the jet (console mode).
// -----------------------------------------------------------------
// The start page's Air sky, amplified: a deep morning-blue sky with
// the sun's bloom, a sea of cloud far below, and cloud puffs born at
// the horizon that rush outward past the frame as you fly (eased, so
// they accelerate like real perspective). The horizon banks and
// pitches with the jet, so the whole world answers the stick.
//
// Levels keep their own skies (desert amber, night violet, swarm
// red); the ground below the horizon follows the level: cloud deck,
// green valley, open desert with mesas, or a dark deck at night.
//
// The takeoff (./launch/takeoff.tsx) ends on exactly this picture
// for Level 1, so the hand-off is a dissolve, never a cut.

import { memo } from "react";
import { View } from "react-native";
import Svg, {
  Circle,
  Defs,
  G,
  LinearGradient,
  Path,
  Polygon,
  RadialGradient,
  Rect,
  Stop,
} from "react-native-svg";

import JovicJet, { JET_VB_H, JET_VB_W } from "./art/jovic-jet";
import { cloudSea, rushWisps, skyBanks } from "./clouds";
import { desertGround, desertSpires, type Spire } from "./desert";
import { jetWidth } from "./hud/bus";
import type { AirLevelSpec } from "./levels";

// The takeoff draws the same clouds from here.
export { cloudSea, skyBanks };

/** Level 1 sky (and the takeoff's), from the start-page hero. */
export const SKY = {
  top: "#4F8FD6",
  mid: "#8CBDEB",
  low: "#D7EAF8",
};

type Look = {
  top: string;
  mid: string;
  low: string;
  ground: "clouds" | "valley" | "desert" | "night";
  deck: [string, string, string]; // horizon -> near
  sun: boolean;
  stars: boolean;
  puff: string;
};

export function lookFor(spec: AirLevelSpec): Look {
  switch (spec.theme) {
    case "takeoff":
    case "circuit":
      return { ...SKY, ground: "clouds", deck: ["#E4EEF7", "#F4F8FC", "#C9D9EA"], sun: true, stars: false, puff: "#FFFFFF" };
    case "valley":
      return { top: "#2F86CF", mid: "#6FB7EA", low: "#D6F0FA", ground: "valley", deck: ["#B9D3B5", "#6E9F68", "#3F7340"], sun: true, stars: false, puff: "#FFFFFF" };
    case "canyon":
      return { top: "#C2611D", mid: "#F0A040", low: "#FCE7C2", ground: "desert", deck: ["#E9C28F", "#C98A4B", "#8E5528"], sun: true, stars: false, puff: "#FFF3DD" };
    case "locked-coords":
      return { top: spec.skyTop, mid: spec.skyMid, low: spec.skyBottom, ground: "desert", deck: ["#F2C98A", "#B9773C", "#6B3B1A"], sun: true, stars: false, puff: "#FFE9C7" };
    default:
      return {
        top: spec.skyTop,
        mid: spec.skyMid,
        low: spec.skyBottom,
        ground: "night",
        deck: [spec.skyBottom, "#1B1F3A", "#0B0E1F"],
        sun: false,
        stars: true,
        puff: "#A5B4FC",
      };
  }
}

// Seeded layouts.
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}
const R = rng(9091);
const STARS = Array.from({ length: 46 }, () => ({ x: R(), y: R() * 0.9, r: 0.5 + R() * 1.1 }));
/** L3 valley: the floor rises toward you as you fly low (same line
 *  the game scores against), with hills, hedgerows and trees racing
 *  past underneath. */
function valleyFloor(w: number, h: number, travel: number, alt: number) {
  const top = h * (1 - 0.18 + Math.max(0, alt - 0.05) * 0.3);
  const out = [];
  out.push(
    <Polygon
      key="vh"
      points={`-20,${h + 20} -20,${top + 6} ${w * 0.18},${top - 10} ${w * 0.4},${top + 2} ${w * 0.62},${top - 14} ${w * 0.84},${top - 2} ${w + 20},${top - 8} ${w + 20},${h + 20}`}
      fill="#4F8A47"
    />,
  );
  out.push(<Rect key="vf" x={-20} y={top + 4} width={w + 40} height={h} fill="#3F7A3A" />);
  for (let i = 0; i < 6; i++) {
    const k = (i / 6 + travel * 0.9) % 1;
    const y = top + 6 + k * k * (h - top);
    out.push(<Rect key={`vr${i}`} x={-20} y={y} width={w + 40} height={2 + k * 6} fill="#2F6A2E" opacity={0.35} />);
  }
  for (let i = 0; i < 14; i++) {
    const k = ((i * 0.37) % 1 + travel * 0.9) % 1;
    const x = ((i * 0.61) % 1) * w;
    const y = top + k * k * (h - top) * 1.1;
    const r = 3 + k * 16;
    out.push(<Circle key={`vt${i}`} cx={x} cy={y - r * 0.6} r={r} fill="#2E5E2B" />);
  }
  return <G key="valley">{out}</G>;
}

type Props = {
  w: number;
  h: number;
  spec: AirLevelSpec;
  t: number;
  /** Cloud deck travel (see bus.readSkyTravel). */
  travel: number;
  /** −1..1 roll input, smoothed. */
  bank: number;
  /** −1..1 pitch input, smoothed (positive = nose up). */
  pitch: number;
  /** 0..1 airspeed. */
  speed: number;
  planeX: number;
  /** 0..1 jet height on screen (0.5 = centre). */
  planeY?: number;
  /** 0..1 game altitude (valley terrain rises as you get low). */
  alt: number;
  /** Hit shake, px. */
  shake: number;
  showJet: boolean;
  thrust: number;
  blink: boolean;
  /** Level 4 rock spires. */
  spires?: Spire[];
};

function AirSceneImpl({ w, h, spec, t, travel, bank, pitch, planeX, planeY = 0.5, alt, shake, showJet, thrust, blink, spires }: Props) {
  const sx = shake ? Math.sin(t * 90) * shake : 0;
  const sy = shake ? Math.cos(t * 77) * shake * 0.6 : 0;
  const L = lookFor(spec);
  const cx = w / 2;
  // Nose up: the horizon sinks. Bank: the world rolls the other way.
  const horizon = h * 0.5 + pitch * h * 0.16;
  const roll = -bank * 16;
  const big = Math.hypot(w, h) * 1.3;
  const jw = jetWidth(w, h);
  const jh = (jw * JET_VB_H) / JET_VB_W;

  return (
    <>
      <Svg width={w} height={h} style={{ position: "absolute", left: 0, top: 0 }}>
        <Defs>
          <LinearGradient id="asSky" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={L.top} />
            <Stop offset="0.6" stopColor={L.mid} />
            <Stop offset="1" stopColor={L.low} />
          </LinearGradient>
          <RadialGradient id="asSun" cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor="#FFFBEA" stopOpacity={1} />
            <Stop offset="0.18" stopColor="#FFF3C4" stopOpacity={0.85} />
            <Stop offset="0.5" stopColor="#FFE7A3" stopOpacity={0.22} />
            <Stop offset="1" stopColor="#FFE7A3" stopOpacity={0} />
          </RadialGradient>
          <LinearGradient id="asGround" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={L.deck[0]} />
            <Stop offset="0.3" stopColor={L.deck[1]} />
            <Stop offset="1" stopColor={L.deck[2]} />
          </LinearGradient>
          <LinearGradient id="asHaze" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={L.low} stopOpacity={0} />
            <Stop offset="0.5" stopColor={L.low} stopOpacity={0.8} />
            <Stop offset="1" stopColor={L.low} stopOpacity={0} />
          </LinearGradient>
        </Defs>

        <G transform={`translate(${sx} ${sy})`}>
        <G transform={`rotate(${roll} ${cx} ${horizon})`}>
          <Rect x={cx - big} y={horizon - big} width={big * 2} height={big} fill="url(#asSky)" />
          {L.stars
            ? STARS.map((s, i) => (
                <Circle
                  key={i}
                  cx={cx - big / 2 + s.x * big}
                  cy={horizon - s.y * h * 0.9}
                  r={s.r}
                  fill="#E0E7FF"
                  opacity={0.4 + 0.5 * Math.abs(Math.sin(t * 0.7 + i))}
                />
              ))
            : null}
          {L.sun ? <Circle cx={w * 0.8} cy={horizon - h * 0.3} r={h * 0.42} fill="url(#asSun)" /> : null}
          {L.sun ? skyBanks(w, h, horizon, travel, 1, L.puff) : null}

          {L.ground === "clouds" || L.ground === "night" ? (
            cloudSea(w, h, horizon, travel, L.deck, L.puff)
          ) : L.ground === "desert" ? (
            <G>
              <Rect x={cx - big} y={horizon} width={big * 2} height={big} fill="url(#asGround)" />
              {desertGround(w, h, cx, big, horizon, travel)}
            </G>
          ) : (
            <G>
              <Rect x={cx - big} y={horizon} width={big * 2} height={big} fill="url(#asGround)" />
              {/* Fields / dunes sliding toward the camera */}
              {Array.from({ length: 9 }).map((_, i) => {
                const z = ((i + ((travel * 1.4) % 1)) / 9) * 0.94 + 0.04;
                const y0 = horizon + (1 / Math.max(0.05, 1 - z) - 1) * h * 0.05;
                const y1 = horizon + (1 / Math.max(0.05, 1 - z - 0.05) - 1) * h * 0.05;
                return (
                  <Rect
                    key={i}
                    x={cx - big}
                    y={y0}
                    width={big * 2}
                    height={Math.max(1, y1 - y0)}
                    fill="#FFFFFF"
                    opacity={0.07}
                  />
                );
              })}
              {/* Distant ridge */}
              <Polygon
                points={`${cx - big},${horizon} ${cx - w * 0.4},${horizon - h * 0.05} ${cx - w * 0.15},${horizon - h * 0.02} ${cx + w * 0.1},${horizon - h * 0.06} ${cx + w * 0.38},${horizon - h * 0.025} ${cx + big},${horizon - h * 0.04} ${cx + big},${horizon + 1} ${cx - big},${horizon + 1}`}
                fill="#8FAF9A"
                opacity={0.85}
              />
            </G>
          )}
          <Rect x={cx - big} y={horizon - h * 0.035} width={big * 2} height={h * 0.07} fill="url(#asHaze)" />
          {spires && spires.length
            ? desertSpires(spires, w, h, cx, horizon, h * planeY + jh * 0.9, L.low)
            : null}
        </G>

        </G>
        {spec.sprites?.ground ? valleyFloor(w, h, travel, alt) : null}

        {/* Vapour rushing past: born at the vanishing point, it
            grows and accelerates outward, faster with airspeed.
            (Not over the open desert: no cloud down there.) */}
        {L.ground === "desert" ? null : rushWisps(w, h, cx, horizon, travel, L.puff)}
      </Svg>

      {!showJet ? <CockpitHud w={w} h={h} bank={bank} pitch={pitch} planeX={planeX} planeY={planeY} /> : null}
      {showJet ? (
        <JetSprite
          left={planeX * w - jw / 2 + sx}
          top={h * planeY - jh / 2 + sy}
          width={jw}
          bank={bank}
          pitch={pitch}
          thrust={thrust}
          blink={blink}
          t={t}
        />
      ) : null}
    </>
  );
}

/** Cockpit view: a clean glass head-up display instead of the jet.
 *  Pitch ladder and bank arc move with the jet, the flight-path
 *  marker shows where she's heading across the screen. */
function CockpitHud({ w, h, bank, pitch, planeX, planeY }: { w: number; h: number; bank: number; pitch: number; planeX: number; planeY: number }) {
  const cx = w / 2;
  const cy = h * 0.5;
  const ink = "#34E28A";
  const glow = "rgba(6,48,30,0.55)";
  const step = h * 0.11; // px per 5 degrees
  const deg = bank * 55;
  const off = pitch * step * 2;
  const fx = planeX * w;
  const fy = planeY * h;
  const rungs = [-10, -5, 5, 10];
  const line = (k: string, d: string, wd = 2) => [
    <Path key={`${k}s`} d={d} stroke={glow} strokeWidth={wd + 2} fill="none" strokeLinecap="round" />,
    <Path key={k} d={d} stroke={ink} strokeWidth={wd} fill="none" strokeLinecap="round" />,
  ];
  return (
    <Svg width={w} height={h} style={{ position: "absolute", left: 0, top: 0 }} pointerEvents="none">
      {/* canopy frame, just at the corners */}
      <Path d={`M0 0 L${w * 0.1} 0 Q ${w * 0.03} ${h * 0.2} 0 ${h * 0.45} Z`} fill="#0F1B2D" opacity={0.6} />
      <Path d={`M${w} 0 L${w * 0.9} 0 Q ${w * 0.97} ${h * 0.2} ${w} ${h * 0.45} Z`} fill="#0F1B2D" opacity={0.6} />
      <G transform={`rotate(${-deg} ${cx} ${cy})`}>
        {line("hz", `M${cx - w * 0.3} ${cy + off} H${cx - w * 0.06} M${cx + w * 0.06} ${cy + off} H${cx + w * 0.3}`, 2)}
        {rungs.map((r) => {
          const y = cy + off - (r / 5) * step;
          const half = w * (Math.abs(r) === 10 ? 0.09 : 0.06);
          const tick = r > 0 ? 6 : -6;
          return line(
            `r${r}`,
            `M${cx - half} ${y + tick} V${y} H${cx - w * 0.03} M${cx + w * 0.03} ${y} H${cx + half} V${y + tick}`,
            1.4,
          );
        })}
      </G>
      {/* bank arc + pointer */}
      {line("arc", `M${cx - h * 0.3} ${cy - h * 0.2} A ${h * 0.36} ${h * 0.36} 0 0 1 ${cx + h * 0.3} ${cy - h * 0.2}`, 1.4)}
      <G transform={`rotate(${deg} ${cx} ${cy})`}>
        <Polygon points={`${cx},${cy - h * 0.36 + 2} ${cx - 5},${cy - h * 0.36 + 11} ${cx + 5},${cy - h * 0.36 + 11}`} fill={ink} />
      </G>
      {/* boresight + flight-path marker */}
      {line("bore", `M${cx - 16} ${cy} H${cx - 6} M${cx + 6} ${cy} H${cx + 16} M${cx} ${cy - 6} V${cy - 12}`, 2)}
      <Circle cx={fx} cy={fy} r={7} stroke={ink} strokeWidth={2} fill="none" />
      {line("fpm", `M${fx - 16} ${fy} H${fx - 7} M${fx + 7} ${fy} H${fx + 16} M${fx} ${fy - 7} V${fy - 13}`, 2)}
    </Svg>
  );
}

/** Jovic's jet in flight: rolls with the bank, lifts a touch with pitch. */
function JetSprite({
  left,
  top,
  width,
  bank,
  pitch,
  thrust,
  blink,
  t,
}: {
  left: number;
  top: number;
  width: number;
  bank: number;
  pitch: number;
  thrust: number;
  blink: boolean;
  t: number;
}) {
  // A living airframe: gentle turbulence bob and sway, never still.
  const bob = Math.sin(t * 1.9) * 2.2 + Math.sin(t * 3.7) * 0.8;
  const sway = Math.sin(t * 1.3) * 1.2;
  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        left,
        top,
        width,
        opacity: blink ? 0.35 : 1,
        transform: [
          { translateY: -pitch * 10 + bob },
          { rotate: `${bank * 40 + sway}deg` },
          { scaleY: 1 - Math.abs(pitch) * 0.08 },
        ],
      }}
    >
      <JovicJet width={width} thrust={thrust} gear={0} />
    </View>
  );
}

export const AirScene = memo(AirSceneImpl);
