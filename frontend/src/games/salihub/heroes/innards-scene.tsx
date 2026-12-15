// SALIHUB living hero — Innards.
// -----------------------------------------------------------------
// The pill-cam glides right along a soft, warm tunnel. The folds of
// the walls roll past, ring-shaped ridges slide by in the middle
// distance, cells drift at two depths, the twin pulse-engines throb
// and little bubbles trail off the tail. The craft rides a gentle
// bob so it always feels afloat.
//
// Tilt: lean the phone and the headlight beam swings that way, as if
// the pilot were looking around the bend.
//
// A refined redraw of src/games/innards/submersible-hero.tsx (same
// pill hull in the game colour, bubble cockpit with the hard-hatted,
// goggled pilot, rear fin, keel fin and twin engines, still with a
// pen-line finish). That file is untouched.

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
} from "react-native-svg";

import { shade } from "./color";
import { Marquee, useLoop, type SceneProps } from "./motion";
import { fitStage, Piece, span } from "./stage";
import { useTilt } from "./tilt";
import { useTiltSound } from "./tilt-sound";

const VW = 280;
const VH = 160;
const INK = "#3B2418";

function Pill({ accent }: { accent: string }) {
  const light = shade(accent, 0.28);
  const dark = shade(accent, -0.22);
  return (
    <G>
      <Defs>
        <SvgLinear id="inHull" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={light} />
          <Stop offset="0.5" stopColor={accent} />
          <Stop offset="1" stopColor={dark} />
        </SvgLinear>
        <RadialGradient id="inGlass" cx="40%" cy="35%" rx="70%" ry="70%">
          <Stop offset="0" stopColor="#F0F9FF" />
          <Stop offset="0.55" stopColor="#BAE6FD" />
          <Stop offset="1" stopColor="#7DD3FC" />
        </RadialGradient>
      </Defs>
      {/* Twin pulse-engines */}
      <Rect
        x={57}
        y={81}
        width={16}
        height={11}
        rx={3}
        fill="#2A2F3A"
        stroke={INK}
        strokeWidth={1.4}
      />
      <Rect
        x={57}
        y={96}
        width={16}
        height={11}
        rx={3}
        fill="#2A2F3A"
        stroke={INK}
        strokeWidth={1.4}
      />
      <Path
        d="M 60 84 L 70 84 M 60 99 L 70 99"
        stroke="#64748B"
        strokeWidth={0.8}
      />
      {/* Rear fin */}
      <Path
        d="M 82 72 Q 74 60 66 52 Q 82 56 96 70 Z"
        fill="url(#inHull)"
        stroke={INK}
        strokeWidth={1.6}
        strokeLinejoin="round"
      />
      {/* Keel fin */}
      <Path
        d="M 112 124 Q 116 136 120 142 Q 136 136 150 124 Z"
        fill="url(#inHull)"
        stroke={INK}
        strokeWidth={1.6}
        strokeLinejoin="round"
      />
      {/* Hull */}
      <Path
        d="M 70 92 Q 70 60 110 58 L 180 58 Q 220 60 220 92 Q 220 124 180 126 L 110 126 Q 70 124 70 92 Z"
        fill="url(#inHull)"
        stroke={INK}
        strokeWidth={1.9}
      />
      {/* Sheen and pen hatching */}
      <Path
        d="M 88 70 Q 110 63 170 63"
        stroke="#FFFFFF"
        strokeWidth={2.2}
        strokeLinecap="round"
        fill="none"
        opacity={0.55}
      />
      <G opacity={0.28} stroke={INK} strokeWidth={0.7}>
        <Path d="M 88 112 L 96 104 M 96 116 L 104 108 M 104 118 L 112 110 M 112 119 L 120 111" />
      </G>
      {/* Plate seams with rivets */}
      <Path
        d="M 130 59 L 130 125 M 160 59 L 160 125"
        stroke={INK}
        strokeWidth={1.2}
        opacity={0.8}
      />
      {[68, 92, 116].map((y) => (
        <G key={y}>
          <Circle cx={134} cy={y} r={1} fill={INK} opacity={0.6} />
          <Circle cx={156} cy={y} r={1} fill={INK} opacity={0.6} />
        </G>
      ))}
      {/* Cockpit bubble */}
      <Circle
        cx={190}
        cy={92}
        r={20}
        fill="#F8FAFC"
        stroke={INK}
        strokeWidth={1.9}
      />
      <Circle cx={190} cy={92} r={16} fill="url(#inGlass)" />
      {/* Pilot: hard hat and goggles */}
      <Path
        d="M 179 96 Q 180 84 190 83 Q 200 84 201 96 Z"
        fill="#F5C26B"
        stroke={INK}
        strokeWidth={1.1}
      />
      <Path
        d="M 177 96 L 203 96"
        stroke={INK}
        strokeWidth={1.6}
        strokeLinecap="round"
      />
      <Circle cx={185.5} cy={100} r={2.6} fill="#0F172A" />
      <Circle cx={194.5} cy={100} r={2.6} fill="#0F172A" />
      <Path d="M 188 100 L 192 100" stroke="#0F172A" strokeWidth={1.2} />
      <Circle cx={186.4} cy={99.2} r={0.7} fill="#FFFFFF" />
      <Circle cx={195.4} cy={99.2} r={0.7} fill="#FFFFFF" />
      <Path
        d="M 179 84 Q 183 79 188 80"
        stroke="#FFFFFF"
        strokeWidth={1.6}
        strokeLinecap="round"
        fill="none"
      />
      {/* Headlamp on the nose */}
      <Circle
        cx={210}
        cy={92}
        r={2.6}
        fill="#FFF7D6"
        stroke={INK}
        strokeWidth={0.8}
      />
    </G>
  );
}

function Cell({ x, y, r, o }: { x: number; y: number; r: number; o: number }) {
  return (
    <G opacity={o}>
      <Circle cx={x} cy={y} r={r} fill="#E2665A" />
      <Ellipse
        cx={x}
        cy={y}
        rx={r * 0.5}
        ry={r * 0.42}
        fill="#C24A42"
        opacity={0.6}
      />
      <Path
        d={`M ${x - r * 0.6} ${y - r * 0.55} Q ${x} ${y - r * 0.9} ${x + r * 0.6} ${y - r * 0.55}`}
        stroke="#FBC4B8"
        strokeWidth={r * 0.18}
        strokeLinecap="round"
        fill="none"
      />
    </G>
  );
}

/** A pen-line bubble rising off the engines. */
function TailBubble({
  k,
  y,
  r,
  delay,
  active,
}: {
  k: number;
  y: number;
  r: number;
  delay: number;
  active: boolean;
}) {
  const t = useLoop(2000, active, { delay });
  return (
    <Piece
      k={k}
      x={52 - r - 1}
      y={y - r - 1}
      w={r * 2 + 2}
      h={r * 2 + 2}
      style={{
        opacity: t.interpolate({
          inputRange: [0, 0.15, 1],
          outputRange: [0, 0.8, 0],
        }),
        transform: [
          { translateX: span(t, 0, -30 * k) },
          {
            translateY: t.interpolate({
              inputRange: [0, 0.5, 1],
              outputRange: [0, -6 * k, -24 * k],
            }),
          },
        ],
      }}
    >
      <Circle cx={52} cy={y} r={r} fill="none" stroke={INK} strokeWidth={0.9} />
    </Piece>
  );
}

export default function InnardsScene({
  width: W,
  height: H,
  topInset: T,
  bottomCover: B,
  accent,
  active,
}: SceneProps) {
  const { k, ox, oy } = fitStage(W, H, T, B, { x: -4, y: 36, w: 330, h: 120 });
  const roofH = T + 34;
  const floorTop = oy + 146 * k;
  const tiltSound = useTiltSound("innards");
  const roll = useTilt(active, {
    axis: "roll",
    onTip: tiltSound,
  }).roll;

  const heave = useLoop(3000, active, { pingpong: true });
  const pitchIdle = useLoop(4400, active, { pingpong: true, delay: 500 });
  const throb = useLoop(520, active, { pingpong: true });
  const look = useLoop(5000, active, { pingpong: true, delay: 1200 });

  const beamTurn = Animated.add(span(look, -3, 3), Animated.multiply(roll, 11));
  const beamRotate = beamTurn.interpolate({
    inputRange: [-20, 20],
    outputRange: ["-20deg", "20deg"],
  });
  const craftRotate = pitchIdle.interpolate({
    inputRange: [0, 1],
    outputRange: ["-1.4deg", "1.4deg"],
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
      <LinearGradient
        colors={["#EFB394", "#F8DEC0", "#F6D3B3", "#EDB08E"]}
        locations={[0, 0.35, 0.7, 1]}
        style={{ position: "absolute", left: 0, top: 0, width: W, height: H }}
      />

      {/* Ring ridges of the tunnel in the middle distance */}
      <Marquee width={W} height={H} tileW={120} duration={6000} active={active}>
        {() => (
          <Svg width={120} height={H}>
            <Path
              d={`M 60 0 Q 44 ${H * 0.5} 60 ${H}`}
              stroke="#E39A78"
              strokeWidth={10}
              fill="none"
              opacity={0.22}
            />
            <Path
              d={`M 66 0 Q 50 ${H * 0.5} 66 ${H}`}
              stroke="#FFF1E4"
              strokeWidth={2}
              fill="none"
              opacity={0.35}
            />
          </Svg>
        )}
      </Marquee>

      {/* Far cells */}
      <Marquee
        width={W}
        height={H}
        tileW={210}
        duration={14000}
        active={active}
      >
        {() => (
          <Svg width={210} height={H}>
            <Cell x={40} y={T + (H - T) * 0.22} r={5} o={0.35} />
            <Cell x={130} y={T + (H - T) * 0.62} r={4} o={0.3} />
            <Cell x={180} y={T + (H - T) * 0.36} r={3.5} o={0.3} />
          </Svg>
        )}
      </Marquee>

      {/* Roof and floor folds */}
      <Marquee
        width={W}
        height={roofH + 14}
        tileW={150}
        duration={4200}
        active={active}
      >
        {() => (
          <Svg
            width={152}
            height={roofH + 14}
            viewBox={`-1 0 152 ${roofH + 14}`}
            style={{ marginLeft: -1 }}
          >
            <Path
              d={`M -1 0 L 151 0 L 151 ${roofH - 4} Q 112.5 ${roofH + 14} 75 ${roofH - 4} Q 37.5 ${roofH + 14} -1 ${roofH - 4} Z`}
              fill="#DE9675"
            />
            <Path
              d={`M -1 ${roofH - 4} Q 37.5 ${roofH + 14} 75 ${roofH - 4} Q 112.5 ${roofH + 14} 151 ${roofH - 4}`}
              stroke="#F7CBB0"
              strokeWidth={2}
              fill="none"
              opacity={0.8}
            />
          </Svg>
        )}
      </Marquee>
      <Marquee
        width={W}
        height={H - floorTop + 14}
        tileW={170}
        duration={4800}
        active={active}
        top={floorTop - 14}
      >
        {() => (
          <Svg
            width={172}
            height={H - floorTop + 14}
            viewBox={`-1 0 172 ${H - floorTop + 14}`}
            style={{ marginLeft: -1 }}
          >
            <Path
              d={`M -1 14 Q 42.5 -4 85 14 Q 127.5 -4 171 14 L 171 ${H} L -1 ${H} Z`}
              fill="#DA8D6B"
            />
            <Path
              d="M -1 14 Q 42.5 -4 85 14 Q 127.5 -4 171 14"
              stroke="#F7CBB0"
              strokeWidth={2}
              fill="none"
              opacity={0.8}
            />
          </Svg>
        )}
      </Marquee>

      {/* The pill-cam */}
      <View
        style={{
          position: "absolute",
          left: ox,
          top: oy,
          width: VW * k,
          height: VH * k,
        }}
      >
        {[
          [88, 1.8, 0],
          [102, 1.4, 700],
          [92, 1.2, 1300],
        ].map(([y, r, d]) => (
          <TailBubble key={d} k={k} y={y} r={r} delay={d} active={active} />
        ))}
        <Animated.View
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: VW * k,
            height: VH * k,
            transform: [
              { translateY: span(heave, 3, -3) },
              { rotate: craftRotate },
            ],
          }}
        >
          {/* Headlight beam, pivoting on the lamp */}
          <Piece
            k={k}
            x={110}
            y={32}
            w={200}
            h={120}
            style={{ transform: [{ rotate: beamRotate }] }}
          >
            <Defs>
              <SvgLinear id="inBeam" x1="0" y1="0" x2="1" y2="0">
                <Stop offset="0" stopColor="#FFF7D6" stopOpacity="0.85" />
                <Stop offset="1" stopColor="#FFF7D6" stopOpacity="0" />
              </SvgLinear>
            </Defs>
            <Path
              d="M 210 89 L 306 66 L 306 118 L 210 95 Z"
              fill="url(#inBeam)"
            />
          </Piece>
          {/* Engine glow */}
          <Piece
            k={k}
            x={36}
            y={74}
            w={24}
            h={40}
            style={{
              opacity: span(throb, 0.55, 1),
              transform: [{ scale: span(throb, 0.85, 1.15) }],
            }}
          >
            <Defs>
              <RadialGradient id="inBurn" cx="50%" cy="50%" rx="50%" ry="50%">
                <Stop offset="0" stopColor="#FDE68A" stopOpacity="1" />
                <Stop offset="0.5" stopColor="#F59E0B" stopOpacity="0.7" />
                <Stop offset="1" stopColor="#F59E0B" stopOpacity="0" />
              </RadialGradient>
            </Defs>
            <Circle cx={52} cy={86.5} r={7} fill="url(#inBurn)" />
            <Circle cx={52} cy={101.5} r={7} fill="url(#inBurn)" />
          </Piece>
          <Svg width={VW * k} height={VH * k} viewBox={`0 0 ${VW} ${VH}`}>
            <Pill accent={accent} />
          </Svg>
        </Animated.View>
      </View>

      {/* Near cells sweeping past in front */}
      <Marquee width={W} height={H} tileW={340} duration={6200} active={active}>
        {() => (
          <Svg width={340} height={H}>
            <Cell x={90} y={T + (H - T) * 0.14} r={8} o={0.55} />
            <Cell x={260} y={T + (H - T) * 0.74} r={7} o={0.5} />
          </Svg>
        )}
      </Marquee>
    </View>
  );
}
