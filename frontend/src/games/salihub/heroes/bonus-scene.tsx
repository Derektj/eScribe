// SALIHUB living hero — Baby Basha Germ.
// -----------------------------------------------------------------
// The nursery standoff. The toddler bounces on the playmat, winding
// the plush rattle back and forth, and blinks now and then. The germ
// on the right wobbles like jelly and bobs, nervous. Dust motes
// drift on the wall.
//
// Tilt: lean the phone and the germ slides toward the low side (it
// can't keep its footing), while the toddler's eyes follow it.
//
// A refined redraw of src/games/bonus/baby-hero.tsx (same room,
// toy blocks, toddler with pacifier and raised rattle, fleeing germ
// and sparkles). That file is untouched.

import { useEffect, useState } from "react";
import { Animated, Easing, View } from "react-native";
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  LinearGradient as SvgLinear,
  Path,
  Rect,
  Stop,
} from "react-native-svg";

import { useLoop, useReduceMotion, type SceneProps } from "./motion";
import { fitStage, Piece, span } from "./stage";
import { useTilt } from "./tilt";
import { useTiltSound } from "./tilt-sound";

const VW = 280;
const VH = 160;
const FLOOR = 108;
// Baby origin in the drawing (the original's translate(118,100)).
const BX = 118;
const BY = 100;
// Shoulder the rattle arm swings from.
const SX = BX + 10;
const SY = BY - 14;
const SKIN = "#FDE2B0";
const SKIN_LINE = "#92400E";

/** 0 most of the time, a quick 0 → 1 → 0 blink every few seconds. */
function useBlink(active: boolean): Animated.Value {
  const [v] = useState(() => new Animated.Value(0));
  const reduce = useReduceMotion();
  const on = active && !reduce;
  useEffect(() => {
    if (!on) {
      v.setValue(0);
      return undefined;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(3200),
        Animated.timing(v, {
          toValue: 1,
          duration: 70,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(v, {
          toValue: 0,
          duration: 110,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [on, v]);
  return v;
}

function Room({ k, ox, W }: { k: number; ox: number; W: number }) {
  // Stitch lines and blocks keep the drawing's spacing, laid across
  // the full screen width.
  const step = 58;
  const first = Math.floor(-ox / k / step) * step + 42;
  const stitches: number[] = [];
  for (let x = first; x * k + ox < W + 2; x += step) stitches.push(x);
  return (
    <G>
      {stitches.map((x) => (
        <Path
          key={x}
          d={`M ${x} ${FLOOR} L ${x} 200`}
          stroke="#9D174D"
          strokeOpacity={0.16}
          strokeWidth={1}
        />
      ))}
      <Path
        d={`M -400 ${FLOOR} L 700 ${FLOOR}`}
        stroke="#F9A8D4"
        strokeWidth={1.2}
      />
      {/* Toy blocks */}
      <G strokeWidth={1.3}>
        <Rect
          x={20}
          y={128}
          width={14}
          height={14}
          rx={2.5}
          fill="#A5F3FC"
          stroke="#0E7490"
        />
        <Path
          d="M 24 132 L 30 138 M 30 132 L 24 138"
          stroke="#0E7490"
          strokeWidth={1}
          opacity={0.5}
        />
        <Rect
          x={38}
          y={132}
          width={10}
          height={10}
          rx={2}
          fill="#FDBA74"
          stroke="#9A3412"
        />
        <Rect
          x={238}
          y={128}
          width={14}
          height={14}
          rx={2.5}
          fill="#A7F3D0"
          stroke="#065F46"
        />
        <Circle
          cx={245}
          cy={135}
          r={3}
          fill="none"
          stroke="#065F46"
          strokeWidth={1}
          opacity={0.5}
        />
        <Rect
          x={256}
          y={132}
          width={10}
          height={10}
          rx={2}
          fill="#FCA5A5"
          stroke="#991B1B"
        />
      </G>
      {/* Shadows on the mat */}
      <Ellipse
        cx={BX}
        cy={BY + 31}
        rx={20}
        ry={3}
        fill="#9D174D"
        opacity={0.14}
      />
    </G>
  );
}

function Baby({ accent }: { accent: string }) {
  return (
    <G transform={`translate(${BX},${BY})`}>
      <Defs>
        <SvgLinear id="bbDiaper" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#FFFFFF" />
          <Stop offset="1" stopColor="#E2E8F0" />
        </SvgLinear>
        <SvgLinear id="bbOnesie" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#FDB4B4" />
          <Stop offset="1" stopColor="#F59393" />
        </SvgLinear>
      </Defs>
      {/* Legs and shoes */}
      <Rect
        x={-10}
        y={10}
        width={8}
        height={18}
        rx={3.5}
        fill={SKIN}
        stroke={SKIN_LINE}
        strokeWidth={1.5}
      />
      <Rect
        x={2}
        y={10}
        width={8}
        height={18}
        rx={3.5}
        fill={SKIN}
        stroke={SKIN_LINE}
        strokeWidth={1.5}
      />
      <Rect
        x={-12.5}
        y={25.5}
        width={12.5}
        height={5.5}
        rx={2.6}
        fill="#E11D48"
      />
      <Rect x={0} y={25.5} width={12.5} height={5.5} rx={2.6} fill="#E11D48" />
      {/* Diaper */}
      <Path
        d="M -14 -4 Q -16 12 -6 14 L 8 14 Q 18 12 14 -4 Z"
        fill="url(#bbDiaper)"
        stroke="#475569"
        strokeWidth={1.4}
      />
      <Path
        d="M -12 2 Q 0 4.5 12 2"
        stroke={accent}
        strokeWidth={2}
        fill="none"
        strokeLinecap="round"
      />
      {/* Onesie */}
      <Path
        d="M -11 -14 Q -12 -4 0 -4 Q 12 -4 11 -14 Q 10 -22 0 -22 Q -10 -22 -11 -14 Z"
        fill="url(#bbOnesie)"
        stroke="#9F1239"
        strokeWidth={1.4}
      />
      {/* Left arm, hanging to balance */}
      <Path
        d="M -11 -12 Q -16 -4 -14 6"
        stroke={SKIN}
        strokeWidth={6}
        strokeLinecap="round"
        fill="none"
      />
      <Path
        d="M -11 -12 Q -16 -4 -14 6"
        stroke={SKIN_LINE}
        strokeWidth={1.4}
        fill="none"
        opacity={0.7}
      />
      <Circle
        cx={-14}
        cy={7}
        r={3.5}
        fill={SKIN}
        stroke={SKIN_LINE}
        strokeWidth={1.3}
      />
      {/* Head */}
      <Circle
        cx={0}
        cy={-30}
        r={14}
        fill={SKIN}
        stroke={SKIN_LINE}
        strokeWidth={1.7}
      />
      <Path
        d="M -13 -34 Q -10 -44 0 -44"
        stroke="#FFFFFF"
        strokeWidth={1.4}
        fill="none"
        opacity={0.45}
        strokeLinecap="round"
      />
      <Path
        d="M -4 -40 Q 0 -47 4 -41"
        stroke={SKIN_LINE}
        strokeWidth={2.2}
        fill="none"
        strokeLinecap="round"
      />
      {/* Determined brows */}
      <Path
        d="M -7.5 -35.5 L -2.8 -34"
        stroke={SKIN_LINE}
        strokeWidth={1.4}
        strokeLinecap="round"
      />
      <Path
        d="M 2.8 -34 L 7.5 -35.5"
        stroke={SKIN_LINE}
        strokeWidth={1.4}
        strokeLinecap="round"
      />
      {/* Cheeks */}
      <Circle cx={-9} cy={-26} r={2.2} fill="#F472B6" opacity={0.45} />
      <Circle cx={9} cy={-26} r={2.2} fill="#F472B6" opacity={0.45} />
      {/* Mouth and pacifier */}
      <Ellipse cx={0} cy={-25} rx={2} ry={2.5} fill="#9F1239" />
      <Ellipse
        cx={0}
        cy={-22}
        rx={3}
        ry={3.6}
        fill="#FDE68A"
        stroke={SKIN_LINE}
        strokeWidth={1.2}
      />
      <Circle
        cx={0}
        cy={-16}
        r={5.5}
        fill="#F0ABFC"
        stroke="#86198F"
        strokeWidth={1.3}
      />
      <Circle cx={-2.2} cy={-16} r={0.9} fill="#86198F" />
      <Circle cx={2.2} cy={-16} r={0.9} fill="#86198F" />
      <Circle
        cx={0}
        cy={-10}
        r={2.6}
        fill="none"
        stroke="#86198F"
        strokeWidth={1.3}
      />
    </G>
  );
}

function RattleArm({ accent }: { accent: string }) {
  return (
    <G transform={`translate(${BX},${BY})`}>
      <Path
        d="M 10 -14 Q 22 -22 32 -34"
        stroke={SKIN}
        strokeWidth={6}
        strokeLinecap="round"
        fill="none"
      />
      <Path
        d="M 10 -14 Q 22 -22 32 -34"
        stroke={SKIN_LINE}
        strokeWidth={1.4}
        fill="none"
        opacity={0.7}
      />
      <Path
        d="M 34 -38 L 50 -58"
        stroke="#92400E"
        strokeWidth={3}
        strokeLinecap="round"
      />
      <Circle
        cx={32}
        cy={-34}
        r={4}
        fill={SKIN}
        stroke={SKIN_LINE}
        strokeWidth={1.4}
      />
      <Circle
        cx={54}
        cy={-62}
        r={14}
        fill={accent}
        stroke="#1E1B4B"
        strokeWidth={1.8}
      />
      <Path
        d="M 44 -68 Q 48 -74 55 -75"
        stroke="#FFFFFF"
        strokeWidth={2.2}
        strokeLinecap="round"
        fill="none"
        opacity={0.6}
      />
      <Path
        d="M 54 -70 L 55.6 -64 L 61 -62 L 55.6 -60 L 54 -54 L 52.4 -60 L 47 -62 L 52.4 -64 Z"
        fill="#FEF3C7"
        stroke="#B45309"
        strokeWidth={1}
        strokeLinejoin="round"
      />
    </G>
  );
}

export default function BonusScene({
  width: W,
  height: H,
  topInset: T,
  bottomCover: B,
  accent,
  active,
}: SceneProps) {
  const { k, ox, oy } = fitStage(
    W,
    H,
    T,
    B,
    { x: 6, y: 20, w: 268, h: 128 },
    "bottom",
  );
  const floorTop = oy + FLOOR * k;
  const tiltSound = useTiltSound("bonus");
  const roll = useTilt(active, {
    axis: "roll",
    onTip: tiltSound,
  }).roll;

  const swing = useLoop(1300, active, { pingpong: true });
  const wobble = useLoop(760, active, { pingpong: true });
  const bob = useLoop(1500, active, { pingpong: true, delay: 300 });
  const motes = useLoop(5200, active, { pingpong: true });
  const blink = useBlink(active);

  const armRotate = swing.interpolate({
    inputRange: [0, 1],
    outputRange: ["-9deg", "7deg"],
  });
  const germX = Animated.multiply(roll, 16 * k);
  const lookX = Animated.multiply(roll, 1.4 * k);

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
      {/* Wall and playmat */}
      <Svg
        width={W}
        height={H}
        style={{ position: "absolute", left: 0, top: 0 }}
      >
        <Defs>
          <SvgLinear id="bbWall" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#FEF6D8" />
            <Stop offset="1" stopColor="#FDE9A6" />
          </SvgLinear>
          <SvgLinear id="bbFloor" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#FBCFE8" />
            <Stop offset="1" stopColor="#F5A3CC" />
          </SvgLinear>
        </Defs>
        <Rect x={0} y={0} width={W} height={floorTop} fill="url(#bbWall)" />
        <Rect
          x={0}
          y={floorTop}
          width={W}
          height={H - floorTop}
          fill="url(#bbFloor)"
        />
      </Svg>

      {/* Dust motes drifting on the wall */}
      <Animated.View
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: W,
          height: floorTop,
          opacity: span(motes, 0.35, 0.7),
          transform: [{ translateY: span(motes, 3, -3) }],
        }}
      >
        <Svg width={W} height={floorTop}>
          {[
            [0.12, 0.3, 2],
            [0.8, 0.22, 2.4],
            [0.55, 0.16, 1.6],
            [0.34, 0.44, 1.4],
            [0.92, 0.5, 1.6],
          ].map(([fx, fy, r]) => (
            <Circle
              key={fx}
              cx={fx * W}
              cy={T + fy * (floorTop - T)}
              r={r}
              fill="#B45309"
            />
          ))}
        </Svg>
      </Animated.View>

      <View
        style={{
          position: "absolute",
          left: ox,
          top: oy,
          width: VW * k,
          height: VH * k,
        }}
      >
        <Svg
          width={VW * k}
          height={VH * k}
          viewBox={`0 0 ${VW} ${VH}`}
          style={{ position: "absolute", left: 0, top: 0 }}
        >
          <Room k={k} ox={ox} W={W} />
        </Svg>

        {/* The germ, wobbling, sliding with the tilt */}
        <Animated.View
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: VW * k,
            height: VH * k,
            transform: [{ translateX: germX }],
          }}
        >
          <Piece
            k={k}
            x={192}
            y={86}
            w={56}
            h={34}
            style={{ opacity: span(wobble, 0.55, 0.85) }}
          >
            <Ellipse
              cx={220}
              cy={113}
              rx={14}
              ry={2.6}
              fill="#9D174D"
              opacity={0.16}
            />
            <Path
              d="M 196 94 L 203 94 M 194 100 L 201 100"
              stroke="#166534"
              strokeWidth={1.4}
              strokeLinecap="round"
              opacity={0.6}
            />
          </Piece>
          <Piece
            k={k}
            x={204}
            y={82}
            w={32}
            h={32}
            style={{
              transform: [
                { translateY: span(bob, 1, -3) },
                { scaleX: span(wobble, 0.95, 1.06) },
                { scaleY: span(wobble, 1.05, 0.94) },
              ],
            }}
          >
            {/* Little bumps round the body */}
            {[0, 60, 120, 180, 240, 300].map((a) => {
              const r = (a * Math.PI) / 180;
              return (
                <Circle
                  key={a}
                  cx={220 + Math.cos(r) * 13.5}
                  cy={98 + Math.sin(r) * 11.5}
                  r={2.2}
                  fill="#4ADE80"
                  stroke="#166534"
                  strokeWidth={1}
                />
              );
            })}
            <Ellipse
              cx={220}
              cy={98}
              rx={13}
              ry={11}
              fill="#86EFAC"
              stroke="#166534"
              strokeWidth={1.5}
            />
            <Ellipse
              cx={216}
              cy={93}
              rx={4}
              ry={2.4}
              fill="#FFFFFF"
              opacity={0.45}
            />
            <Circle cx={216} cy={96} r={2.6} fill="#FFFFFF" />
            <Circle cx={224} cy={96} r={2.6} fill="#FFFFFF" />
            <Circle cx={216.6} cy={96.4} r={1.5} fill="#0F172A" />
            <Circle cx={224.6} cy={96.4} r={1.5} fill="#0F172A" />
            <Path
              d="M 215 103.5 Q 217.5 101.5 220 103.5 Q 222.5 105.5 225 103.5"
              stroke="#0F172A"
              strokeWidth={1.2}
              fill="none"
              strokeLinecap="round"
            />
          </Piece>
        </Animated.View>

        {/* The toddler, bouncing gently */}
        <Animated.View
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: VW * k,
            height: VH * k,
            transform: [{ translateY: span(swing, 0, -1.5 * k) }],
          }}
        >
          <Svg
            width={VW * k}
            height={VH * k}
            viewBox={`0 0 ${VW} ${VH}`}
            style={{ position: "absolute", left: 0, top: 0 }}
          >
            <Baby accent={accent} />
          </Svg>
          {/* Eyes: follow the germ, blink now and then */}
          <Piece
            k={k}
            x={BX - 10}
            y={BY - 35}
            w={20}
            h={8}
            style={{
              transform: [
                { translateX: lookX },
                { scaleY: span(blink, 1, 0.12) },
              ],
            }}
          >
            <Ellipse
              cx={BX - 5}
              cy={BY - 31}
              rx={1.9}
              ry={2.1}
              fill="#0F172A"
            />
            <Ellipse
              cx={BX + 5}
              cy={BY - 31}
              rx={1.9}
              ry={2.1}
              fill="#0F172A"
            />
            <Circle cx={BX - 4.4} cy={BY - 31.8} r={0.6} fill="#FFFFFF" />
            <Circle cx={BX + 5.6} cy={BY - 31.8} r={0.6} fill="#FFFFFF" />
          </Piece>
          {/* Rattle arm, swinging from the shoulder */}
          <Piece
            k={k}
            x={SX - 64}
            y={SY - 64}
            w={128}
            h={128}
            style={{ transform: [{ rotate: armRotate }] }}
          >
            <RattleArm accent={accent} />
          </Piece>
        </Animated.View>

        {/* Sparkles flare at the top of each swing */}
        <Piece
          k={k}
          x={164}
          y={20}
          w={44}
          h={40}
          style={{
            opacity: swing.interpolate({
              inputRange: [0, 0.6, 1],
              outputRange: [0.15, 0.3, 1],
            }),
            transform: [{ scale: span(swing, 0.85, 1.1) }],
          }}
        >
          <Path
            d="M 180 36 L 186 28"
            stroke={accent}
            strokeWidth={2.2}
            strokeLinecap="round"
          />
          <Path
            d="M 190 44 L 198 40"
            stroke={accent}
            strokeWidth={2.2}
            strokeLinecap="round"
          />
          <Circle cx={200} cy={30} r={2} fill={accent} />
          <Path
            d="M 176 48 L 172 52"
            stroke={accent}
            strokeWidth={2}
            strokeLinecap="round"
          />
        </Piece>
      </View>
    </View>
  );
}
