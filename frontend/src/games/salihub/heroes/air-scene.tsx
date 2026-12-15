// SALIHUB living hero — Air.
// -----------------------------------------------------------------
// A chase view: we fly just behind and above the jet. Clouds are
// born small at the horizon and rush outward past the frame,
// growing as they come (eased, so they accelerate like real
// perspective), which reads as forward speed rather than a sideways
// slide. The jet breathes in the air: a slow roll, a gentle heave
// and a small drift, with wingtip vapour trails and a pulsing
// afterburner.
//
// Tilting the phone left or right banks the jet further and slides
// it a little that way (see tilt.ts).
//
// The jet is a refined redraw of src/games/air/jet-hero.tsx (same
// swept delta, accent winglets, teardrop fuselage, bubble canopy,
// twin V-tail and exhaust). That file is untouched.

import { LinearGradient } from "expo-linear-gradient";
import { Animated, Easing, View } from "react-native";
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  LinearGradient as SvgLinear,
  Path,
  Polygon,
  RadialGradient,
  Stop,
} from "react-native-svg";

import { shade } from "./color";
import { useLoop, type SceneProps } from "./motion";
import { useTilt } from "./tilt";
import { useTiltSound } from "./tilt-sound";

const VW = 320;
const VH = 200;
const cx = VW / 2;
const cy = VH / 2;

function Jet({ width, accent }: { width: number; accent: string }) {
  const accentLight = shade(accent, 0.25);
  return (
    <Svg width={width} height={(width * VH) / VW} viewBox={`0 0 ${VW} ${VH}`}>
      <Defs>
        <SvgLinear id="ajBody" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor="#94A3B8" />
          <Stop offset="0.35" stopColor="#F1F5F9" />
          <Stop offset="0.6" stopColor="#CBD5E1" />
          <Stop offset="1" stopColor="#64748B" />
        </SvgLinear>
        <SvgLinear id="ajWing" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#E2E8F0" />
          <Stop offset="0.5" stopColor="#B6C2D1" />
          <Stop offset="1" stopColor="#56657A" />
        </SvgLinear>
        <SvgLinear id="ajCanopy" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#7DD3FC" />
          <Stop offset="0.5" stopColor="#0EA5E9" />
          <Stop offset="1" stopColor="#0C4A6E" />
        </SvgLinear>
      </Defs>

      {/* Wings: swept delta */}
      <Path
        d={`M ${cx - 112} ${cy + 6} L ${cx - 20} ${cy - 11} L ${cx + 20} ${cy - 11} L ${cx + 112} ${cy + 6}
            L ${cx + 92} ${cy + 20} L ${cx - 92} ${cy + 20} Z`}
        fill="url(#ajWing)"
        stroke="#1E293B"
        strokeWidth={0.9}
        strokeLinejoin="round"
      />
      {/* Leading-edge light and a panel line on each wing */}
      <Path
        d={`M ${cx - 110} ${cy + 5} L ${cx - 22} ${cy - 10}`}
        stroke="#FFFFFF"
        strokeWidth={1.2}
        opacity={0.7}
      />
      <Path
        d={`M ${cx + 110} ${cy + 5} L ${cx + 22} ${cy - 10}`}
        stroke="#FFFFFF"
        strokeWidth={1.2}
        opacity={0.7}
      />
      <Path
        d={`M ${cx - 70} ${cy + 15} L ${cx - 30} ${cy + 6} M ${cx + 70} ${cy + 15} L ${cx + 30} ${cy + 6}`}
        stroke="#475569"
        strokeWidth={0.6}
        opacity={0.6}
      />
      {/* Winglets */}
      <Path
        d={`M ${cx - 112} ${cy + 6} L ${cx - 123} ${cy - 6} L ${cx - 101} ${cy + 4} Z`}
        fill={accent}
        stroke="#0F172A"
        strokeWidth={0.5}
      />
      <Path
        d={`M ${cx + 112} ${cy + 6} L ${cx + 123} ${cy - 6} L ${cx + 101} ${cy + 4} Z`}
        fill={accent}
        stroke="#0F172A"
        strokeWidth={0.5}
      />

      {/* Twin V-tail */}
      <Polygon
        points={`${cx - 8},${cy + 28} ${cx - 24},${cy + 12} ${cx - 4},${cy + 14}`}
        fill="#64748B"
        stroke="#1E293B"
        strokeWidth={0.6}
      />
      <Polygon
        points={`${cx + 8},${cy + 28} ${cx + 24},${cy + 12} ${cx + 4},${cy + 14}`}
        fill="#64748B"
        stroke="#1E293B"
        strokeWidth={0.6}
      />

      {/* Fuselage */}
      <Path
        d={`M ${cx - 22} ${cy - 4} Q ${cx - 16} ${cy - 36} ${cx} ${cy - 43} Q ${cx + 16} ${cy - 36} ${cx + 22} ${cy - 4}
            Q ${cx + 34} ${cy + 22} ${cx} ${cy + 36} Q ${cx - 34} ${cy + 22} ${cx - 22} ${cy - 4} Z`}
        fill="url(#ajBody)"
        stroke="#1E293B"
        strokeWidth={1}
      />
      {/* Accent spine + stripe */}
      <Path
        d={`M ${cx - 20} ${cy + 8} Q ${cx} ${cy + 15} ${cx + 20} ${cy + 8}`}
        stroke={accent}
        strokeWidth={2.6}
        fill="none"
        strokeLinecap="round"
      />
      <Path
        d={`M ${cx - 17} ${cy + 13} Q ${cx} ${cy + 19} ${cx + 17} ${cy + 13}`}
        stroke={accentLight}
        strokeWidth={1}
        fill="none"
        strokeLinecap="round"
        opacity={0.8}
      />

      {/* Canopy bubble */}
      <Path
        d={`M ${cx - 12} ${cy - 10} Q ${cx - 12} ${cy - 34} ${cx} ${cy - 38} Q ${cx + 12} ${cy - 34} ${cx + 12} ${cy - 10} Z`}
        fill="url(#ajCanopy)"
        stroke="#0C4A6E"
        strokeWidth={0.8}
      />
      <Path
        d={`M ${cx - 8} ${cy - 29} Q ${cx - 5} ${cy - 34} ${cx - 1} ${cy - 32}`}
        stroke="#E0F2FE"
        strokeWidth={1.6}
        fill="none"
        opacity={0.85}
        strokeLinecap="round"
      />
      <Path
        d={`M ${cx - 8} ${cy - 38} Q ${cx} ${cy - 45} ${cx + 8} ${cy - 38}`}
        stroke={accent}
        strokeWidth={1.8}
        fill="none"
      />

      {/* Nozzle */}
      <Ellipse
        cx={cx}
        cy={cy + 33}
        rx={7}
        ry={4}
        fill="#334155"
        stroke="#0F172A"
        strokeWidth={0.8}
      />
      <Ellipse cx={cx} cy={cy + 33} rx={4.4} ry={2.4} fill="#0F172A" />
    </Svg>
  );
}

function Cloud({ w }: { w: number }) {
  return (
    <Svg width={w} height={w * 0.42} viewBox="0 0 120 50">
      <G>
        <Ellipse cx={60} cy={34} rx={54} ry={14} fill="#DCEAF4" />
        <Circle cx={40} cy={26} r={18} fill="#FFFFFF" />
        <Circle cx={66} cy={20} r={20} fill="#FFFFFF" />
        <Circle cx={88} cy={28} r={14} fill="#FFFFFF" />
        <Ellipse cx={60} cy={33} rx={50} ry={11} fill="#FFFFFF" />
      </G>
    </Svg>
  );
}

// Where each cloud ends up, as a share of the hero width, relative to
// the vanishing point. Spread round the jet so the frame stays clear.
const CLOUD_PATHS: [number, number][] = [
  [-0.95, -0.55],
  [0.95, -0.35],
  [-0.9, 0.35],
  [1.0, 0.3],
  [-0.45, -0.95],
  [0.5, -0.9],
  [-0.15, 0.75],
];

function ApproachingCloud({
  vpX,
  vpY,
  end,
  W,
  duration,
  delay,
  active,
}: {
  vpX: number;
  vpY: number;
  end: [number, number];
  W: number;
  duration: number;
  delay: number;
  active: boolean;
}) {
  const p = useLoop(duration, active, {
    delay,
    easing: Easing.in(Easing.quad),
  });
  const cw = 120;
  return (
    <Animated.View
      style={{
        position: "absolute",
        left: vpX - cw / 2,
        top: vpY - (cw * 0.42) / 2,
        width: cw,
        height: cw * 0.42,
        opacity: p.interpolate({
          inputRange: [0, 0.12, 0.8, 1],
          outputRange: [0, 0.95, 0.95, 0],
        }),
        transform: [
          {
            translateX: p.interpolate({
              inputRange: [0, 1],
              outputRange: [0, end[0] * W * 0.75],
            }),
          },
          {
            translateY: p.interpolate({
              inputRange: [0, 1],
              outputRange: [0, end[1] * W * 0.6],
            }),
          },
          {
            scale: p.interpolate({
              inputRange: [0, 1],
              outputRange: [0.1, 2.2],
            }),
          },
        ],
      }}
    >
      <Cloud w={cw} />
    </Animated.View>
  );
}

export default function AirScene({
  width: W,
  height: H,
  topInset: T,
  bottomCover: B,
  accent,
  active,
}: SceneProps) {
  // Phone tilt banks the jet (0 when unavailable).
  const tiltSound = useTiltSound("air");
  const tilt = useTilt(active, {
    axis: "roll",
    onTip: tiltSound,
  }).roll;
  const art = H - B - T;
  const horizon = T + art * 0.66;
  const vpX = W / 2;
  const vpY = horizon - 4;

  const jetW = Math.min(W * 0.72, 300);
  const jetH = (jetW * VH) / VW;
  const jetLeft = (W - jetW) / 2;
  const jetTop = T + art * 0.44 - jetH / 2;

  const roll = useLoop(4200, active, { pingpong: true });
  const heave = useLoop(3000, active, { pingpong: true, delay: 400 });
  const drift = useLoop(5600, active, { pingpong: true, delay: 900 });
  const flicker = useLoop(160, active, { pingpong: true });
  const trail = useLoop(900, active, { pingpong: true });

  const idleRoll = roll.interpolate({
    inputRange: [0, 1],
    outputRange: [-3.5, 3.5],
  });
  const bank = Animated.add(idleRoll, Animated.multiply(tilt, 14));
  const rotate = bank.interpolate({
    inputRange: [-30, 30],
    outputRange: ["-30deg", "30deg"],
    extrapolate: "clamp",
  });
  const slide = Animated.add(
    drift.interpolate({ inputRange: [0, 1], outputRange: [-4, 4] }),
    Animated.multiply(tilt, 16),
  );

  const k = jetW / VW;
  const trailW = 30 * k;
  const trailH = 90 * k;

  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        width: W,
        height: H,
        overflow: "hidden",
      }}
    >
      {/* Sky and the cloud deck far below */}
      <LinearGradient
        colors={["#6FB3E4", "#A9D5F2", "#DDEEF8"]}
        locations={[0, 0.6, 1]}
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: W,
          height: horizon + 1,
        }}
      />
      <LinearGradient
        colors={["#F3F8FB", "#DCEAF3", "#C9DDEB"]}
        style={{
          position: "absolute",
          left: 0,
          top: horizon,
          width: W,
          height: H - horizon,
        }}
      />
      <Svg
        width={W}
        height={H}
        style={{ position: "absolute", left: 0, top: 0 }}
      >
        <Defs>
          <RadialGradient id="asSun" cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor="#FFFBEA" stopOpacity="1" />
            <Stop offset="0.3" stopColor="#FFF4C2" stopOpacity="0.8" />
            <Stop offset="1" stopColor="#FFF4C2" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Circle cx={W * 0.82} cy={T + art * 0.12} r={56} fill="url(#asSun)" />
        {/* Soft cloud deck tops along the horizon */}
        <G fill="#FFFFFF" opacity={0.85}>
          {Array.from({ length: 9 }, (_, i) => (
            <Ellipse
              key={i}
              cx={(i + 0.5) * (W / 9)}
              cy={horizon + 2}
              rx={W / 12}
              ry={7 + (i % 3) * 2}
            />
          ))}
        </G>
      </Svg>

      {/* Clouds rushing past */}
      {CLOUD_PATHS.map((end, i) => (
        <ApproachingCloud
          key={i}
          vpX={vpX}
          vpY={vpY}
          end={end}
          W={W}
          duration={3800}
          delay={(i * 3800) / CLOUD_PATHS.length}
          active={active}
        />
      ))}

      {/* The jet */}
      <Animated.View
        style={{
          position: "absolute",
          left: jetLeft,
          top: jetTop,
          width: jetW,
          height: jetH,
          transform: [
            { translateX: slide },
            {
              translateY: heave.interpolate({
                inputRange: [0, 1],
                outputRange: [3, -3],
              }),
            },
            { rotate },
          ],
        }}
      >
        {/* Wingtip vapour trails */}
        {[-1, 1].map((side) => (
          <Animated.View
            key={side}
            style={{
              position: "absolute",
              left: (cx + side * 116) * k - trailW / 2,
              top: (cy + 4) * k,
              width: trailW,
              height: trailH,
              opacity: trail.interpolate({
                inputRange: [0, 1],
                outputRange: [0.35, 0.65],
              }),
            }}
          >
            <Svg width={trailW} height={trailH} viewBox="0 0 30 90">
              <Defs>
                <SvgLinear id={`asTrail${side}`} x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.95" />
                  <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
                </SvgLinear>
              </Defs>
              <Path
                d={`M 14 0 L 16 0 L ${15 + side * 8 + 4} 90 L ${15 + side * 8 - 4} 90 Z`}
                fill={`url(#asTrail${side})`}
              />
            </Svg>
          </Animated.View>
        ))}
        <Jet width={jetW} accent={accent} />
        {/* Afterburner */}
        <Animated.View
          style={{
            position: "absolute",
            left: cx * k - 14 * k,
            top: (cy + 33) * k - 14 * k,
            width: 28 * k,
            height: 28 * k,
            opacity: flicker.interpolate({
              inputRange: [0, 1],
              outputRange: [0.75, 1],
            }),
            transform: [
              {
                scale: flicker.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0.85, 1.15],
                }),
              },
            ],
          }}
        >
          <Svg width={28 * k} height={28 * k} viewBox="0 0 28 28">
            <Defs>
              <RadialGradient id="asBurn" cx="50%" cy="50%" rx="50%" ry="50%">
                <Stop offset="0" stopColor="#FFF7D6" stopOpacity="1" />
                <Stop offset="0.4" stopColor="#FBBF24" stopOpacity="0.85" />
                <Stop offset="1" stopColor="#F97316" stopOpacity="0" />
              </RadialGradient>
            </Defs>
            <Circle cx={14} cy={14} r={14} fill="url(#asBurn)" />
          </Svg>
        </Animated.View>
      </Animated.View>
    </View>
  );
}
