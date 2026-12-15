// SALIHUB living hero — High Seas.
// -----------------------------------------------------------------
// The offshore racer runs left across open water. It heaves and
// pitches on a slow swell (two loops of different lengths, so the
// motion never looks mechanical), while three bands of water slide
// past at different speeds (tilt the phone and the boat leans into
// the turn): far swell lines, a wave band behind the
// hull and a closer band that laps over the waterline. Foam peels
// off the four outboards and spray kicks up at the bow.
//
// The boat is a refined redraw of src/games/high-seas/boat-hero.tsx
// (same cigar hull, accent stripe, "07", yellow-helmeted driver,
// bow flag and four outboards). That file is untouched.

import { LinearGradient } from "expo-linear-gradient";
import { Animated, View } from "react-native";
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  LinearGradient as SvgLinear,
  Path,
  RadialGradient,
  Rect,
  Stop,
  Text as SvgText,
} from "react-native-svg";

import { shade } from "./color";
import { Marquee, useLoop, type SceneProps } from "./motion";
import { useTilt } from "./tilt";
import { useTiltSound } from "./tilt-sound";

// Water speed past the hull in px/s.
const SEA_SPEED = 150;

// Boat artwork box (viewBox units, from the original drawing).
const BX = 20;
const BY = 84;
const BW = 232;
const BH = 50;

function Boat({ width, accent }: { width: number; accent: string }) {
  const stripe = shade(accent, 0.08);
  return (
    <Svg
      width={width}
      height={(width * BH) / BW}
      viewBox={`${BX} ${BY} ${BW} ${BH}`}
    >
      <Defs>
        <SvgLinear id="hsHull" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#334155" />
          <Stop offset="0.45" stopColor="#1E293B" />
          <Stop offset="1" stopColor="#0B1220" />
        </SvgLinear>
        <SvgLinear id="hsMotor" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor="#374151" />
          <Stop offset="0.5" stopColor="#111827" />
          <Stop offset="1" stopColor="#030712" />
        </SvgLinear>
        <SvgLinear id="hsGlass" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#7DD3FC" stopOpacity="0.9" />
          <Stop offset="1" stopColor="#0C4A6E" stopOpacity="0.95" />
        </SvgLinear>
      </Defs>

      {/* Bow flag */}
      <Path
        d="M 48 108 L 48 90"
        stroke="#0B1220"
        strokeWidth={1.1}
        strokeLinecap="round"
      />
      <Path d="M 48.5 90 L 59 92.5 L 48.5 95.5 Z" fill={accent} />

      {/* Hull: long cigar silhouette */}
      <Path
        d="M 38 118 Q 58 107 120 105 L 198 105 Q 219 105 231 111 L 235 117 L 231 124
           Q 210 129 150 129 L 90 129 Q 54 129 38 122 Z"
        fill="url(#hsHull)"
        stroke="#0B1220"
        strokeWidth={0.8}
      />
      {/* Deck edge catching the sun */}
      <Path
        d="M 46 115 Q 66 107.5 120 106.4 L 198 106.4 Q 216 106.6 228 111.5"
        stroke="#94A3B8"
        strokeWidth={0.9}
        fill="none"
        opacity={0.8}
      />
      {/* Accent stripe + pinline */}
      <Path
        d="M 52 116 Q 100 110 198 110 L 223 114 L 223 117.4 Q 180 112.6 100 116.4 L 52 119.4 Z"
        fill={stripe}
      />
      <Path
        d="M 60 121.4 Q 110 117.4 198 117.4 L 221 120.4"
        stroke="#FFFFFF"
        strokeWidth={0.9}
        opacity={0.9}
        fill="none"
      />
      {/* Chine line */}
      <Path
        d="M 70 126 Q 120 124.6 200 124.4"
        stroke="#475569"
        strokeWidth={0.6}
        fill="none"
        opacity={0.7}
      />
      <SvgText
        x={68}
        y={123.6}
        fill="#FFFFFF"
        fontSize={9.5}
        fontWeight="900"
        opacity={0.95}
      >
        07
      </SvgText>

      {/* Windscreen */}
      <Path
        d="M 126 102 L 181 102 Q 193 102 195 108 L 126 108 Z"
        fill="#0B1220"
      />
      <Path
        d="M 131 103 L 180 103 Q 188 103 190.5 107 L 131 107 Z"
        fill="url(#hsGlass)"
      />
      <Path
        d="M 135 104 L 176 104"
        stroke="#E0F2FE"
        strokeWidth={0.7}
        opacity={0.85}
      />

      {/* Driver: yellow helmet, goggles, orange vest */}
      <G>
        <Path
          d="M 150 99 Q 150 91.6 157 91.6 Q 164 91.6 164 99 L 164 103 L 150 103 Z"
          fill="#FACC15"
          stroke="#854D0E"
          strokeWidth={0.5}
        />
        <Path
          d="M 152 94.5 Q 156 92.6 160 93.4"
          stroke="#FEF9C3"
          strokeWidth={0.8}
          fill="none"
        />
        <Rect x={150} y={96.8} width={14} height={2.2} fill="#0B1220" />
        <Circle cx={153.2} cy={97.9} r={1.45} fill="#38BDF8" />
        <Circle cx={160.8} cy={97.9} r={1.45} fill="#38BDF8" />
        <Path
          d="M 148 103 L 166 103 L 164 107 L 150 107 Z"
          fill="#F97316"
          stroke="#7C2D12"
          strokeWidth={0.4}
        />
      </G>

      {/* Four outboards on the transom */}
      {[0, 1, 2, 3].map((i) => {
        const x = 199 + i * 8.6;
        return (
          <G key={i}>
            <Rect
              x={x}
              y={103.4}
              width={6.8}
              height={12.6}
              rx={1.8}
              fill="url(#hsMotor)"
              stroke="#000000"
              strokeWidth={0.3}
            />
            <Rect x={x + 0.9} y={106.6} width={5} height={1.3} fill={accent} />
            <Rect x={x + 2.6} y={116} width={1.6} height={8} fill="#0B1220" />
            <Rect x={x + 1} y={123} width={4.8} height={1.2} fill="#0B1220" />
          </G>
        );
      })}
    </Svg>
  );
}

function WaveTile({
  w,
  h,
  amp,
  fill,
  crest,
}: {
  w: number;
  h: number;
  amp: number;
  fill: string;
  crest: string;
}) {
  // One wavelength per tile, so the strip joins up seamlessly.
  const a = amp;
  return (
    <Svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
      <Path
        d={`M0 ${a} C ${w * 0.25} 0 ${w * 0.25} 0 ${w * 0.5} ${a} C ${w * 0.75} ${a * 2} ${w * 0.75} ${a * 2} ${w} ${a} L ${w} ${h} L 0 ${h} Z`}
        fill={fill}
      />
      <Path
        d={`M0 ${a} C ${w * 0.25} 0 ${w * 0.25} 0 ${w * 0.5} ${a}`}
        stroke={crest}
        strokeWidth={2}
        strokeLinecap="round"
        fill="none"
      />
    </Svg>
  );
}

function Foam({
  x,
  y,
  delay,
  active,
  dx,
  dy,
  size,
  duration,
}: {
  x: number;
  y: number;
  delay: number;
  active: boolean;
  dx: number;
  dy: number;
  size: number;
  duration: number;
}) {
  const p = useLoop(duration, active, { delay });
  return (
    <Animated.View
      style={{
        position: "absolute",
        left: x - size,
        top: y - size / 3,
        width: size * 2,
        height: (size * 2) / 3,
        borderRadius: size,
        backgroundColor: "#FFFFFF",
        opacity: p.interpolate({
          inputRange: [0, 0.1, 1],
          outputRange: [0, 0.9, 0],
        }),
        transform: [
          {
            translateX: p.interpolate({
              inputRange: [0, 1],
              outputRange: [0, dx],
            }),
          },
          {
            translateY: p.interpolate({
              inputRange: [0, 1],
              outputRange: [0, dy],
            }),
          },
          {
            scaleX: p.interpolate({
              inputRange: [0, 1],
              outputRange: [0.6, 1.9],
            }),
          },
        ],
      }}
    />
  );
}

export default function SeaScene({
  width: W,
  height: H,
  topInset: T,
  bottomCover: B,
  accent,
  active,
}: SceneProps) {
  const art = H - B - T;
  const horizon = T + art * 0.42;
  const waterline = T + art * 0.72;

  const boatW = Math.min(W * 0.86, 360);
  const kb = boatW / BW;
  const boatH = BH * kb;
  // Waterline sits at y≈125 in the drawing.
  const boatTop = waterline - (125 - BY) * kb;
  const boatLeft = (W - boatW) / 2;
  const bowX = boatLeft + (38 - BX) * kb;
  const sternX = boatLeft + (233 - BX) * kb;

  const heave = useLoop(2600, active, { pingpong: true });
  const pitch = useLoop(3400, active, { pingpong: true, delay: 500 });
  const lift = heave.interpolate({
    inputRange: [0, 1],
    outputRange: [2.5, -2.5],
  });
  const rock = pitch.interpolate({
    inputRange: [0, 1],
    outputRange: ["-1.6deg", "1.4deg"],
  });
  // Tilt: the boat leans into the turn and drifts a little that way.
  const tiltSound = useTiltSound("high-seas");
  const { roll } = useTilt(active, {
    axis: "roll",
    onTip: tiltSound,
  });
  const heel = roll.interpolate({
    inputRange: [-1, 1],
    outputRange: ["-4deg", "4deg"],
    extrapolate: "clamp",
  });
  const carve = roll.interpolate({
    inputRange: [-1, 1],
    outputRange: [-10, 10],
    extrapolate: "clamp",
  });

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
      {/* Sky */}
      <LinearGradient
        colors={["#B9DEF6", "#DDF0FB", "#EEF7FB"]}
        locations={[0, 0.7, 1]}
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: W,
          height: horizon + 1,
        }}
      />
      <Svg
        width={W}
        height={horizon}
        style={{ position: "absolute", left: 0, top: 0 }}
      >
        <Defs>
          <RadialGradient id="ssSun" cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor="#FFF4C7" stopOpacity="1" />
            <Stop offset="0.3" stopColor="#FDE68A" stopOpacity="0.85" />
            <Stop offset="1" stopColor="#FDE68A" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Circle cx={W * 0.8} cy={T + art * 0.14} r={42} fill="url(#ssSun)" />
        <Circle cx={W * 0.8} cy={T + art * 0.14} r={11} fill="#FCD34D" />
      </Svg>
      {/* Clouds drifting */}
      <Marquee
        width={W}
        height={60}
        top={T + art * 0.04}
        tileW={W}
        duration={60000}
        direction={1}
        active={active}
      >
        {() => (
          <Svg
            width={W}
            height={60}
            viewBox="0 0 400 60"
            preserveAspectRatio="none"
          >
            <G fill="#FFFFFF" opacity={0.92}>
              <Ellipse cx={70} cy={30} rx={34} ry={8} />
              <Ellipse cx={88} cy={24} rx={18} ry={7} />
              <Ellipse cx={250} cy={18} rx={40} ry={8} />
              <Ellipse cx={272} cy={12} rx={20} ry={7} />
            </G>
          </Svg>
        )}
      </Marquee>
      {/* Distant islands */}
      <Marquee
        width={W}
        height={16}
        top={horizon - 13}
        tileW={W * 1.3}
        duration={70000}
        direction={1}
        active={active}
      >
        {() => (
          <Svg
            width={W * 1.3}
            height={16}
            viewBox="0 0 520 16"
            preserveAspectRatio="none"
          >
            <Path
              d="M 40 16 C 50 8 70 6 86 16 Z M 300 16 C 312 4 340 3 362 16 Z M 380 16 C 386 11 396 10 404 16 Z"
              fill="#64748B"
              opacity={0.45}
            />
          </Svg>
        )}
      </Marquee>

      {/* Sea */}
      <LinearGradient
        colors={["#3AA6B6", "#167487", "#0C5466"]}
        locations={[0, 0.45, 1]}
        style={{
          position: "absolute",
          left: 0,
          top: horizon,
          width: W,
          height: H - horizon,
        }}
      />
      <View
        style={{
          position: "absolute",
          left: 0,
          top: horizon,
          width: W,
          height: 1,
          backgroundColor: "rgba(255,255,255,0.55)",
        }}
      />
      {/* Far swell lines */}
      <Marquee
        width={W}
        height={waterline - horizon - 14}
        top={horizon + 6}
        tileW={180}
        duration={(180 / (SEA_SPEED * 0.25)) * 1000}
        direction={1}
        active={active}
      >
        {() => (
          <Svg width={180} height={60} viewBox="0 0 180 60">
            <G
              stroke="#FFFFFF"
              strokeWidth={1.2}
              strokeLinecap="round"
              fill="none"
              opacity={0.28}
            >
              <Path d="M 10 8 q 12 -4 24 0" />
              <Path d="M 100 16 q 16 -5 32 0" />
              <Path d="M 40 30 q 18 -6 36 0" />
              <Path d="M 130 42 q 20 -6 40 0" />
            </G>
          </Svg>
        )}
      </Marquee>
      {/* Wave band behind the hull */}
      <Marquee
        width={W}
        height={26}
        top={waterline - 16}
        tileW={150}
        duration={(150 / (SEA_SPEED * 0.6)) * 1000}
        direction={1}
        active={active}
      >
        {() => (
          <WaveTile
            w={150}
            h={26}
            amp={8}
            fill="#1F8497"
            crest="rgba(255,255,255,0.45)"
          />
        )}
      </Marquee>

      {/* Bow spray */}
      {[0, 230, 460].map((d) => (
        <Foam
          key={`s${d}`}
          x={bowX + 4}
          y={waterline - 3}
          delay={d}
          active={active}
          dx={-18}
          dy={-12}
          size={5}
          duration={700}
        />
      ))}

      {/* The boat */}
      <Animated.View
        style={{
          position: "absolute",
          left: boatLeft,
          top: boatTop,
          width: boatW,
          height: boatH,
          transform: [
            { translateX: carve },
            { translateY: lift },
            { rotate: rock },
            { rotate: heel },
          ],
        }}
      >
        <Boat width={boatW} accent={accent} />
      </Animated.View>

      {/* Wake peeling off the outboards */}
      {[0, 280, 560, 840].map((d) => (
        <Foam
          key={`w${d}`}
          x={sternX}
          y={waterline + 1}
          delay={d}
          active={active}
          dx={W - sternX + 20}
          dy={6}
          size={7}
          duration={1120}
        />
      ))}

      {/* Near wave band, lapping over the waterline */}
      <Marquee
        width={W}
        height={H - waterline}
        top={waterline - 2}
        tileW={120}
        duration={(120 / SEA_SPEED) * 1000}
        direction={1}
        active={active}
      >
        {() => (
          <WaveTile
            w={120}
            h={Math.max(30, H - waterline)}
            amp={6}
            fill="#126A7C"
            crest="rgba(255,255,255,0.7)"
          />
        )}
      </Marquee>
    </View>
  );
}
