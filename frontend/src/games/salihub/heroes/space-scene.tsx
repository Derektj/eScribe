// SALIHUB living hero — Space.
// -----------------------------------------------------------------
// The MEE-1 stands on its pad at night between two service towers,
// engines warm, waiting for the count. Stars twinkle out of step,
// the tower lights blink, cold vapour falls from the umbilicals and
// exhaust haze breathes out of the flame trench.
//
// Tilt: tip the top of the phone slightly down (away from you) and
// the rocket wakes up. The engine glow swells, the flames lengthen,
// vapour billows, the tower lights switch to a fast blink and a
// faint rumble runs through the ship as it strains at the clamps.
// Tip back and it settles again.
//
// A refined redraw of src/games/space/ship-launchpad.tsx (same
// 280 × 220 layout, towers, MEE-1 decal, earth sigil and fins).
// That file is untouched; the game still uses it.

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

import { useLoop, type SceneProps } from "./motion";
import { fitStage, Piece, span, unit } from "./stage";
import { useTilt } from "./tilt";
import { useTiltSound } from "./tilt-sound";

const VW = 280;
const VH = 220;
const PAD_Y = 168;
const CX = 140;
const NOSE = 32;
const BELLS = PAD_Y - 10;

// Three star groups twinkle out of step. Positions are fractions of
// the sky so they spread over any screen width.
const STARS: readonly (readonly [number, number, number][])[] = [
  [
    [0.06, 0.1, 1.1],
    [0.21, 0.32, 0.8],
    [0.36, 0.06, 1.2],
    [0.55, 0.2, 0.7],
    [0.71, 0.08, 1],
    [0.88, 0.3, 0.9],
    [0.97, 0.52, 0.8],
  ],
  [
    [0.12, 0.44, 0.9],
    [0.29, 0.14, 1],
    [0.47, 0.36, 0.6],
    [0.63, 0.04, 0.9],
    [0.8, 0.18, 1.3],
    [0.93, 0.08, 0.7],
  ],
  [
    [0.03, 0.28, 0.7],
    [0.17, 0.02, 0.9],
    [0.41, 0.24, 1],
    [0.59, 0.42, 0.8],
    [0.76, 0.34, 0.7],
    [0.85, 0.48, 1],
  ],
];

function Tower({ x }: { x: number }) {
  const top = 58;
  const rungs = [];
  for (let y = top + 8; y + 11 <= PAD_Y; y += 11) rungs.push(y);
  return (
    <G>
      <Rect x={x - 5} y={top} width={10} height={PAD_Y - top} fill="#1B1530" />
      <Path
        d={`M ${x - 5} ${top} L ${x - 5} ${PAD_Y} M ${x + 5} ${top} L ${x + 5} ${PAD_Y}`}
        stroke="#8B86A3"
        strokeWidth={1.1}
      />
      {rungs.map((y, i) => (
        <Path
          key={y}
          d={`M ${x - 5} ${y} L ${x + 5} ${y} M ${i % 2 ? x - 5 : x + 5} ${y} L ${i % 2 ? x + 5 : x - 5} ${y + 11}`}
          stroke="#6E6889"
          strokeWidth={0.6}
        />
      ))}
      {/* Cap and mast */}
      <Rect x={x - 7} y={top - 3} width={14} height={3} rx={1} fill="#A19CB8" />
      <Path
        d={`M ${x} ${top - 3} L ${x} ${top - 12}`}
        stroke="#A19CB8"
        strokeWidth={0.8}
      />
      {/* Light sockets */}
      <Circle cx={x} cy={74} r={2.4} fill="#2A2342" />
      <Circle cx={x} cy={108} r={2.4} fill="#2A2342" />
    </G>
  );
}

function Ship() {
  const body = NOSE + 22;
  return (
    <G>
      <Defs>
        <SvgLinear id="spHull" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor="#7E7564" />
          <Stop offset="0.38" stopColor="#F7F3EA" />
          <Stop offset="0.62" stopColor="#E6DFCF" />
          <Stop offset="1" stopColor="#6F6656" />
        </SvgLinear>
        <SvgLinear id="spNose" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor="#A89D84" />
          <Stop offset="0.45" stopColor="#EDE5D0" />
          <Stop offset="1" stopColor="#8F846C" />
        </SvgLinear>
        <SvgLinear id="spCanopy" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#7DEBFA" />
          <Stop offset="1" stopColor="#1E3A8A" />
        </SvgLinear>
        <SvgLinear id="spFin" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor="#9C8E62" />
          <Stop offset="1" stopColor="#C9BB8C" />
        </SvgLinear>
      </Defs>
      {/* Fins behind the body */}
      <Path
        d={`M ${CX - 13} ${NOSE + 96} L ${CX - 27} ${NOSE + 121} L ${CX - 13} ${NOSE + 117} Z`}
        fill="url(#spFin)"
        stroke="#2B261A"
        strokeWidth={0.8}
      />
      <Path
        d={`M ${CX + 13} ${NOSE + 96} L ${CX + 27} ${NOSE + 121} L ${CX + 13} ${NOSE + 117} Z`}
        fill="url(#spFin)"
        stroke="#2B261A"
        strokeWidth={0.8}
      />
      {/* Nose cone: an ogive rather than a flat triangle */}
      <Path
        d={`M ${CX} ${NOSE} Q ${CX + 11} ${NOSE + 9} ${CX + 14} ${body} L ${CX - 14} ${body} Q ${CX - 11} ${NOSE + 9} ${CX} ${NOSE} Z`}
        fill="url(#spNose)"
        stroke="#2B261A"
        strokeWidth={0.9}
      />
      {/* Body */}
      <Rect
        x={CX - 14}
        y={body}
        width={28}
        height={92}
        fill="url(#spHull)"
        stroke="#2B261A"
        strokeWidth={1}
      />
      {/* Panel seams and a thin accent band */}
      <Rect
        x={CX - 14}
        y={body - 0.6}
        width={28}
        height={1.4}
        fill="#5B5340"
        opacity={0.5}
      />
      <Rect
        x={CX - 14}
        y={NOSE + 60}
        width={28}
        height={1}
        fill="#5B5340"
        opacity={0.5}
      />
      <Rect
        x={CX - 14}
        y={NOSE + 92}
        width={28}
        height={2.2}
        fill="#B45309"
        opacity={0.85}
      />
      {/* Canopy */}
      <Path
        d={`M ${CX} ${NOSE + 32} Q ${CX + 10} ${NOSE + 34} ${CX + 10} ${NOSE + 47} Q ${CX + 9} ${NOSE + 58} ${CX} ${NOSE + 59} Q ${CX - 9} ${NOSE + 58} ${CX - 10} ${NOSE + 47} Q ${CX - 10} ${NOSE + 34} ${CX} ${NOSE + 32} Z`}
        fill="url(#spCanopy)"
        stroke="#1E3A8A"
        strokeWidth={0.9}
      />
      <Path
        d={`M ${CX - 5} ${NOSE + 38} Q ${CX - 7} ${NOSE + 44} ${CX - 6} ${NOSE + 50}`}
        stroke="#F0F9FF"
        strokeWidth={1.6}
        strokeLinecap="round"
        fill="none"
        opacity={0.8}
      />
      <SvgText
        x={CX}
        y={NOSE + 82}
        fontFamily="System"
        fontSize={7.2}
        fontWeight="900"
        fill="#2B261A"
        textAnchor="middle"
        opacity={0.78}
        letterSpacing={0.4}
      >
        MEE-1
      </SvgText>
      {/* Earth sigil */}
      <Circle cx={CX} cy={NOSE + 102} r={3.4} fill="#1E3A8A" />
      <Path
        d={`M ${CX - 2} ${NOSE + 100.5} Q ${CX} ${NOSE + 99} ${CX + 1.5} ${NOSE + 101} Q ${CX + 0.5} ${NOSE + 103.5} ${CX - 1.5} ${NOSE + 103} Z`}
        fill="#22C55E"
        opacity={0.85}
      />
      <Circle
        cx={CX}
        cy={NOSE + 102}
        r={3.4}
        fill="none"
        stroke="#67E8F9"
        strokeWidth={0.6}
      />
      {/* Engine section and bell */}
      <Rect x={CX - 12} y={BELLS - 10} width={24} height={4} fill="#3B3327" />
      <Path
        d={`M ${CX - 11} ${BELLS - 6} L ${CX - 15} ${BELLS} L ${CX + 15} ${BELLS} L ${CX + 11} ${BELLS - 6} Z`}
        fill="#1C1A14"
        stroke="#2B261A"
        strokeWidth={0.7}
      />
      <Path
        d={`M ${CX - 14} ${BELLS - 0.6} L ${CX + 14} ${BELLS - 0.6}`}
        stroke="#F59E0B"
        strokeWidth={0.8}
        opacity={0.8}
      />
    </G>
  );
}

/** A soft exhaust/vapour puff that drifts `dx` while it swells and fades. */
function Puff({
  k,
  x,
  y,
  r,
  dx,
  dy,
  duration,
  delay,
  active,
  boost,
}: {
  k: number;
  x: number;
  y: number;
  r: number;
  dx: number;
  dy: number;
  duration: number;
  delay: number;
  active: boolean;
  boost: Animated.AnimatedInterpolation<number>;
}) {
  const t = useLoop(duration, active, { delay });
  return (
    <Piece
      k={k}
      x={x - r}
      y={y - r}
      w={r * 2}
      h={r * 2}
      style={{
        opacity: Animated.multiply(
          t.interpolate({
            inputRange: [0, 0.2, 1],
            outputRange: [0, 0.75, 0],
          }),
          Animated.add(0.55, Animated.multiply(boost, 0.45)),
        ),
        transform: [
          { translateX: span(t, 0, dx * k) },
          { translateY: span(t, 0, dy * k) },
          {
            scale: Animated.multiply(
              span(t, 0.45, 1.15),
              Animated.add(1, Animated.multiply(boost, 0.5)),
            ),
          },
        ],
      }}
    >
      <Defs>
        <RadialGradient id="spPuff" cx="50%" cy="50%" rx="50%" ry="50%">
          <Stop offset="0" stopColor="#EDE7F6" stopOpacity="0.8" />
          <Stop offset="0.6" stopColor="#C4B5FD" stopOpacity="0.3" />
          <Stop offset="1" stopColor="#C4B5FD" stopOpacity="0" />
        </RadialGradient>
      </Defs>
      <Circle cx={x} cy={y} r={r} fill="url(#spPuff)" />
    </Piece>
  );
}

export default function SpaceScene({
  width: W,
  height: H,
  topInset: T,
  bottomCover: B,
  active,
}: SceneProps) {
  const { k, ox, oy } = fitStage(
    W,
    H,
    T,
    B,
    { x: 0, y: 20, w: VW, h: 166 },
    "bottom",
  );
  const padTop = oy + PAD_Y * k;

  // Tip the phone a little (about 15°) for the full wake-up.
  const tiltSound = useTiltSound("space");
  const { pitch } = useTilt(active, {
    axis: "pitch",
    only: 1,
    onTip: tiltSound,
  });
  const wake = unit(pitch, [0.05, 0.6]);
  const calm = wake.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });

  const tw0 = useLoop(2600, active, { pingpong: true });
  const tw1 = useLoop(3400, active, { pingpong: true, delay: 700 });
  const tw2 = useLoop(2100, active, { pingpong: true, delay: 1300 });
  const twinkles = [tw0, tw1, tw2];

  const breathe = useLoop(2400, active, { pingpong: true });
  const flicker = useLoop(140, active, { pingpong: true });
  const slowBlink = useLoop(1800, active, { pingpong: true });
  const fastBlink = useLoop(420, active, { pingpong: true });
  const shake = useLoop(80, active, { pingpong: true });

  const rumbleX = Animated.multiply(
    span(shake, -1, 1),
    Animated.multiply(wake, 0.9),
  );
  const lift = Animated.multiply(wake, -1.4);

  const skyH = padTop;

  const lights = (red: boolean) => (
    <G>
      <Circle cx={CX - 44} cy={74} r={2.2} fill={red ? "#F87171" : "#4ADE80"} />
      <Circle
        cx={CX + 44}
        cy={108}
        r={2.2}
        fill={red ? "#F87171" : "#4ADE80"}
      />
      <Circle
        cx={CX - 44}
        cy={74}
        r={5}
        fill={red ? "#F87171" : "#4ADE80"}
        opacity={0.25}
      />
      <Circle
        cx={CX + 44}
        cy={108}
        r={5}
        fill={red ? "#F87171" : "#4ADE80"}
        opacity={0.25}
      />
    </G>
  );
  const lightsB = (red: boolean) => (
    <G>
      <Circle cx={CX + 44} cy={74} r={2.2} fill={red ? "#F87171" : "#4ADE80"} />
      <Circle
        cx={CX - 44}
        cy={108}
        r={2.2}
        fill={red ? "#F87171" : "#4ADE80"}
      />
      <Circle
        cx={CX + 44}
        cy={74}
        r={5}
        fill={red ? "#F87171" : "#4ADE80"}
        opacity={0.25}
      />
      <Circle
        cx={CX - 44}
        cy={108}
        r={5}
        fill={red ? "#F87171" : "#4ADE80"}
        opacity={0.25}
      />
    </G>
  );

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
        backgroundColor: "#06020F",
      }}
    >
      {/* Night sky */}
      <LinearGradient
        colors={["#05010F", "#1A0944", "#4C1D95"]}
        locations={[0, 0.55, 1]}
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: W,
          height: skyH,
        }}
      />
      <Svg
        width={W}
        height={skyH}
        style={{ position: "absolute", left: 0, top: 0 }}
      >
        <Defs>
          <RadialGradient id="spHorizon" cx="50%" cy="100%" rx="75%" ry="55%">
            <Stop offset="0" stopColor="#F97316" stopOpacity="0.5" />
            <Stop offset="0.55" stopColor="#7C3AED" stopOpacity="0.22" />
            <Stop offset="1" stopColor="#1A0944" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Rect x={0} y={0} width={W} height={skyH} fill="url(#spHorizon)" />
        {/* Faint far ridge for depth */}
        <Path
          d={`M 0 ${skyH} L 0 ${skyH - 10} Q ${W * 0.12} ${skyH - 18} ${W * 0.24} ${skyH - 11} T ${W * 0.5} ${skyH - 9} T ${W * 0.78} ${skyH - 14} T ${W} ${skyH - 8} L ${W} ${skyH} Z`}
          fill="#140A2E"
          opacity={0.85}
        />
      </Svg>

      {/* Stars, three groups twinkling out of step */}
      {STARS.map((group, gi) => (
        <Animated.View
          key={gi}
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: W,
            height: skyH,
            opacity: span(twinkles[gi], 0.25, 1),
          }}
        >
          <Svg width={W} height={skyH}>
            {group.map(([fx, fy, r], i) => (
              <Circle
                key={i}
                cx={fx * W}
                cy={T + fy * (skyH - T)}
                r={r * 1.1}
                fill="#FDE68A"
              />
            ))}
          </Svg>
        </Animated.View>
      ))}

      {/* Pad deck and ground */}
      <Svg
        width={W}
        height={H - padTop}
        style={{ position: "absolute", left: 0, top: padTop }}
      >
        <Defs>
          <SvgLinear id="spDeck" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#57534E" />
            <Stop offset="1" stopColor="#1C1917" />
          </SvgLinear>
        </Defs>
        <Rect x={0} y={0} width={W} height={H - padTop} fill="#0C0817" />
        <Rect x={0} y={0} width={W} height={16 * k} fill="url(#spDeck)" />
        <Rect x={0} y={0} width={W} height={1} fill="#A8A29E" opacity={0.5} />
        <Rect
          x={0}
          y={15 * k}
          width={W}
          height={1}
          fill="#000000"
          opacity={0.5}
        />
        <Ellipse
          cx={ox + CX * k}
          cy={1}
          rx={70 * k}
          ry={6 * k}
          fill="#000000"
          opacity={0.45}
        />
      </Svg>

      {/* The drawing */}
      <View
        style={{
          position: "absolute",
          left: ox,
          top: oy,
          width: VW * k,
          height: VH * k,
        }}
      >
        <Svg width={VW * k} height={VH * k} viewBox={`0 0 ${VW} ${VH}`}>
          <Tower x={CX - 44} />
          <Tower x={CX + 44} />
          {/* Umbilical arms */}
          {[88, 124].map((y) => (
            <G key={y}>
              <Rect x={CX - 39} y={y} width={25} height={2.6} fill="#77718F" />
              <Rect x={CX + 14} y={y} width={25} height={2.6} fill="#77718F" />
              <Rect
                x={CX - 39}
                y={y + 2.6}
                width={25}
                height={0.8}
                fill="#2A2342"
              />
              <Rect
                x={CX + 14}
                y={y + 2.6}
                width={25}
                height={0.8}
                fill="#2A2342"
              />
            </G>
          ))}
          {/* Hold-down clamps */}
          <Rect
            x={CX - 23}
            y={PAD_Y - 5}
            width={7}
            height={5}
            rx={1}
            fill="#71717A"
          />
          <Rect
            x={CX + 16}
            y={PAD_Y - 5}
            width={7}
            height={5}
            rx={1}
            fill="#71717A"
          />
        </Svg>

        {/* Tower lights: slow alternate blink, fast when awake */}
        <Piece
          k={k}
          x={0}
          y={0}
          w={VW}
          h={VH}
          style={{ opacity: Animated.multiply(slowBlink, calm) }}
        >
          {lights(true)}
        </Piece>
        <Piece
          k={k}
          x={0}
          y={0}
          w={VW}
          h={VH}
          style={{ opacity: Animated.multiply(span(slowBlink, 1, 0), calm) }}
        >
          {lightsB(false)}
        </Piece>
        <Piece
          k={k}
          x={0}
          y={0}
          w={VW}
          h={VH}
          style={{ opacity: Animated.multiply(fastBlink, wake) }}
        >
          {lights(true)}
        </Piece>
        <Piece
          k={k}
          x={0}
          y={0}
          w={VW}
          h={VH}
          style={{ opacity: Animated.multiply(span(fastBlink, 1, 0), wake) }}
        >
          {lightsB(true)}
        </Piece>

        {/* Cold vapour falling from the umbilicals */}
        {[
          [CX - 16, 91, 0],
          [CX + 16, 91, 900],
          [CX - 16, 127, 1700],
          [CX + 16, 127, 500],
        ].map(([x, y, d]) => (
          <Puff
            key={`${x}-${y}`}
            k={k}
            x={x}
            y={y}
            r={9}
            dx={x < CX ? -10 : 10}
            dy={14}
            duration={2600}
            delay={d}
            active={active}
            boost={wake}
          />
        ))}

        {/* The ship, with its glow and flame */}
        <Animated.View
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: VW * k,
            height: VH * k,
            transform: [{ translateX: rumbleX }, { translateY: lift }],
          }}
        >
          {/* Engine glow */}
          <Piece
            k={k}
            x={CX - 40}
            y={BELLS - 28}
            w={80}
            h={80}
            style={{
              opacity: Animated.add(
                span(breathe, 0.6, 0.85),
                Animated.multiply(wake, 0.25),
              ),
              transform: [
                {
                  scale: Animated.add(
                    span(breathe, 0.85, 1.05),
                    Animated.multiply(wake, 0.4),
                  ),
                },
              ],
            }}
          >
            <Defs>
              <RadialGradient id="spGlow" cx="50%" cy="50%" rx="50%" ry="50%">
                <Stop offset="0" stopColor="#FDE68A" stopOpacity="0.95" />
                <Stop offset="0.35" stopColor="#F97316" stopOpacity="0.55" />
                <Stop offset="1" stopColor="#F97316" stopOpacity="0" />
              </RadialGradient>
            </Defs>
            <Circle cx={CX} cy={BELLS + 12} r={40} fill="url(#spGlow)" />
          </Piece>
          <Svg
            width={VW * k}
            height={VH * k}
            viewBox={`0 0 ${VW} ${VH}`}
            style={{ position: "absolute", left: 0, top: 0 }}
          >
            <Ship />
          </Svg>
          {/* Flame tongues; the piece is centred on the bell mouth so
              scaling stretches the flame downward from it. */}
          <Piece
            k={k}
            x={CX - 16}
            y={BELLS - 24}
            w={32}
            h={48}
            style={{
              opacity: span(flicker, 0.75, 1),
              transform: [
                {
                  scaleY: Animated.add(
                    span(flicker, 0.85, 1.1),
                    Animated.multiply(wake, 0.9),
                  ),
                },
              ],
            }}
          >
            <Defs>
              <SvgLinear id="spFlame" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#FFF7D6" />
                <Stop offset="0.45" stopColor="#FBBF24" />
                <Stop offset="1" stopColor="#F97316" stopOpacity="0" />
              </SvgLinear>
            </Defs>
            <Path
              d={`M ${CX - 12} ${BELLS} Q ${CX - 9} ${BELLS + 8} ${CX - 4} ${BELLS + 12} L ${CX} ${BELLS + 18} L ${CX + 4} ${BELLS + 12} Q ${CX + 9} ${BELLS + 8} ${CX + 12} ${BELLS} Z`}
              fill="url(#spFlame)"
            />
            <Path
              d={`M ${CX - 5} ${BELLS} Q ${CX} ${BELLS + 14} ${CX + 5} ${BELLS} Z`}
              fill="#FFFBEB"
              opacity={0.9}
            />
          </Piece>
        </Animated.View>

        {/* Exhaust haze out of the flame trench */}
        {[
          [-1, 0],
          [1, 1100],
          [-1, 2000],
          [1, 3000],
        ].map(([side, d]) => (
          <Puff
            key={`${side}-${d}`}
            k={k}
            x={CX + side * 22}
            y={PAD_Y + 4}
            r={20}
            dx={side * 46}
            dy={-6}
            duration={3600}
            delay={d}
            active={active}
            boost={wake}
          />
        ))}
      </View>
    </View>
  );
}
