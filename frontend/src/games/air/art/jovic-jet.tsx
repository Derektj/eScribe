// AIR — Jovic's jet, seen from behind (chase camera).
// -----------------------------------------------------------------
// Traced from Jovic's own design (project files
// salihub/air/jovic-design.png): egg-shaped fuselage with a blue
// arched canopy and a blue "smile" line, grey swept wings with a
// dark outline, thin blue wingtip antennas and a yellow exhaust.
// Shapes and colours are kept as drawn. The only additions are what
// a takeoff needs: landing gear that folds away, and an exhaust that
// glows with thrust.
//
// Drawn in a 268 x 100 box, centred on the fuselage (x = 134).

import { memo } from "react";
import Svg, {
  Circle,
  Defs,
  G,
  Line,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from "react-native-svg";

export const JET_VB_W = 268;
export const JET_VB_H = 100;
/** Fuselage centre as a share of the drawing (for collisions). */
export const JET_CY = 0.5;

const INK = "#1E293B";
const WING = "#8991A3";
const BODY = "#DDE1E9";
const CANOPY = "#4376A9";
const SMILE = "#3D669A";
const EXHAUST = "#F7CB62";

export default memo(JovicJet);

function JovicJet({
  width,
  gear = 0,
  thrust = 0.4,
}: {
  width: number;
  /** 1 = gear down, 0 = folded away. */
  gear?: number;
  /** 0..1, how hot the exhaust glows. */
  thrust?: number;
}) {
  const height = (width * JET_VB_H) / JET_VB_W;
  const g = Math.max(0, Math.min(1, gear));
  const t = Math.max(0, Math.min(1, thrust));
  // Gear legs fold up into the wings / belly.
  const leg = 14 * g;
  return (
    <Svg
      width={width}
      height={height * 1.25}
      viewBox={`0 0 ${JET_VB_W} ${JET_VB_H * 1.25}`}
    >
      <Defs>
        <RadialGradient id="jjGlow" cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor="#FFF3C4" stopOpacity={0.95} />
          <Stop offset="0.45" stopColor={EXHAUST} stopOpacity={0.55} />
          <Stop offset="1" stopColor="#F59E0B" stopOpacity={0} />
        </RadialGradient>
      </Defs>

      {/* Landing gear (behind the wings) */}
      {g > 0.02 ? (
        <G opacity={Math.min(1, g * 1.6)}>
          {[64, 204].map((x) => (
            <G key={x}>
              <Rect x={x - 1.6} y={70} width={3.2} height={leg} fill="#475569" />
              <Rect x={x - 4.5} y={68 + leg} width={9} height={5 * g + 1} rx={2.5} fill="#111827" />
            </G>
          ))}
          <Rect x={132.4} y={84} width={3.2} height={leg * 0.7} fill="#475569" />
          <Rect x={129.5} y={84 + leg * 0.7} width={9} height={5 * g + 1} rx={2.5} fill="#111827" />
        </G>
      ) : null}

      {/* Wingtip antennas */}
      <Line x1={25} y1={54} x2={8} y2={47} stroke={CANOPY} strokeWidth={1.2} strokeLinecap="round" />
      <Line x1={243} y1={54} x2={260} y2={47} stroke={CANOPY} strokeWidth={1.2} strokeLinecap="round" />

      {/* Wings */}
      <Path
        d="M109 41 L17 57 L39 72 L108 72 Z"
        fill={WING}
        stroke={INK}
        strokeWidth={1.4}
        strokeLinejoin="round"
      />
      <Path
        d="M159 41 L251 57 L229 72 L160 72 Z"
        fill={WING}
        stroke={INK}
        strokeWidth={1.4}
        strokeLinejoin="round"
      />

      {/* Exhaust glow, grows with thrust */}
      <Circle cx={134} cy={88} r={8 + 16 * t} fill="url(#jjGlow)" opacity={0.25 + 0.75 * t} />

      {/* Fuselage: an egg, narrow at the top */}
      <Path
        d="M134 6 C121 6 112 26 109 44 C106 60 108 76 120 84 C126 88 142 88 148 84 C160 76 162 60 159 44 C156 26 147 6 134 6 Z"
        fill={BODY}
        stroke={INK}
        strokeWidth={1.5}
      />
      {/* Canopy */}
      <Path d="M122 42 L122 26 C122 17 127 12 134.5 12 C142 12 147 17 147 26 L147 42 Z" fill={CANOPY} />
      {/* Smile */}
      <Path
        d="M112 61.5 Q134.5 71 157 61.5"
        stroke={SMILE}
        strokeWidth={2}
        fill="none"
        strokeLinecap="round"
      />
      {/* Exhaust */}
      <Circle cx={134} cy={88} r={8} fill={EXHAUST} />
    </Svg>
  );
}
