// SALIHUB living hero — Underwater.
// -----------------------------------------------------------------
// The submersible cruises left through open blue water. Sunlight
// falls in slow rays from the surface, specks of plankton drift past
// at two depths, the sea floor slides by underneath, a school of
// fish crosses in the distance and bubbles stream off the thruster.
// The sub breathes up and down on a slow heave.
//
// Tilt: lean the phone left or right and the sub dips or lifts its
// nose to match, while the sun rays swing the other way, as if you
// were turning in the current.
//
// A refined redraw of src/games/underwater/sub-hero-exterior.tsx
// (same capsule hull, bubble canopy, pilot, light ports, torch arm,
// skids and "U" badge). That file is untouched.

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

import { Marquee, useLoop, type SceneProps } from "./motion";
import { fitStage, Piece, span } from "./stage";
import { useTilt } from "./tilt";
import { useTiltSound } from "./tilt-sound";

const VW = 280;
const VH = 160;

function Sub({ accent }: { accent: string }) {
  return (
    <G>
      <Defs>
        <SvgLinear id="uwHull" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#F1F5F9" />
          <Stop offset="0.5" stopColor="#B6BEC9" />
          <Stop offset="1" stopColor="#3F4A5A" />
        </SvgLinear>
        <RadialGradient id="uwBubble" cx="45%" cy="30%" rx="60%" ry="60%">
          <Stop offset="0" stopColor="#F0F9FF" stopOpacity="0.9" />
          <Stop offset="0.6" stopColor="#38BDF8" stopOpacity="0.35" />
          <Stop offset="1" stopColor="#1E3A8A" stopOpacity="0.25" />
        </RadialGradient>
      </Defs>
      {/* Tail fairing and thruster */}
      <Path
        d="M 210 77 L 238 80 Q 244 90 238 100 L 210 102 Z"
        fill="url(#uwHull)"
        stroke="#0F172A"
        strokeWidth={0.8}
      />
      <Path d="M 236 74 L 246 70 L 244 80 Z" fill={accent} opacity={0.9} />
      <Path d="M 236 106 L 246 110 L 244 100 Z" fill={accent} opacity={0.9} />
      <Ellipse
        cx={244}
        cy={90}
        rx={4}
        ry={8}
        fill="#0B1220"
        stroke="#0F172A"
        strokeWidth={0.6}
      />
      <Ellipse cx={244} cy={90} rx={2} ry={4.4} fill="#334155" />
      {/* Main hull */}
      <Path
        d="M 90 74 Q 100 66 140 66 L 200 68 Q 221 70 223 90 Q 221 110 200 112 L 140 114 Q 100 114 90 106 Q 82 90 90 74 Z"
        fill="url(#uwHull)"
        stroke="#0F172A"
        strokeWidth={0.9}
      />
      {/* Accent stripe and highlight */}
      <Path
        d="M 98 97 Q 140 93 200 95 L 220 97 L 220 101 Q 160 99 98 101.5 Z"
        fill={accent}
      />
      <Path
        d="M 100 102.6 Q 150 100.6 216 102.4"
        stroke="#F8FAFC"
        strokeWidth={0.6}
        fill="none"
        opacity={0.6}
      />
      <Path
        d="M 100 77 Q 140 72.6 200 74.6 L 214 76.6"
        stroke="#FFFFFF"
        strokeWidth={1}
        fill="none"
        opacity={0.85}
      />
      {/* Hull ports */}
      <Circle cx={196} cy={84} r={2.4} fill="#0F172A" opacity={0.75} />
      <Circle cx={204} cy={84} r={2.4} fill="#0F172A" opacity={0.75} />
      {/* Bubble canopy */}
      <Path
        d="M 102 86 Q 110 56 140 54 Q 165 54 178 70 L 180 90 Q 180 94 176 94 L 108 94 Q 102 94 102 86 Z"
        fill="url(#uwBubble)"
        stroke="#0F172A"
        strokeWidth={1}
      />
      <G opacity={0.75}>
        <Ellipse cx={148} cy={77} rx={5} ry={6} fill="#1E293B" />
        <Path d="M 141 92 Q 148 82 155 92 Z" fill="#1E293B" />
        <Path
          d="M 144 76 L 152 76"
          stroke="#7DD3FC"
          strokeWidth={1.4}
          strokeLinecap="round"
        />
      </G>
      <Path
        d="M 128 56 L 128 94 M 154 54.5 L 154 94"
        stroke="#0F172A"
        strokeWidth={0.5}
        opacity={0.45}
      />
      <Path
        d="M 110 64 Q 124 57 142 58"
        stroke="#FFFFFF"
        strokeWidth={1.6}
        strokeLinecap="round"
        fill="none"
        opacity={0.85}
      />
      {/* Light ports */}
      <Circle
        cx={93}
        cy={97}
        r={3.2}
        fill="#FEF3C7"
        stroke="#0F172A"
        strokeWidth={0.5}
      />
      <Circle cx={93} cy={97} r={1.3} fill="#FFFFFF" />
      <Circle
        cx={99}
        cy={107}
        r={2.6}
        fill="#FEF3C7"
        stroke="#0F172A"
        strokeWidth={0.5}
      />
      <Circle cx={99} cy={107} r={1} fill="#FFFFFF" />
      {/* Stowed torch arm */}
      <Rect
        x={85}
        y={108}
        width={13}
        height={2.2}
        rx={1}
        fill="#374151"
        stroke="#0F172A"
        strokeWidth={0.4}
      />
      <Circle cx={85} cy={109.1} r={1.4} fill="#F97316" />
      {/* Skids */}
      <Path
        d="M 106 113 L 104 119 M 198 112 L 200 119"
        stroke="#0B1220"
        strokeWidth={2.4}
        strokeLinecap="round"
      />
      <Path
        d="M 98 120 Q 150 121 208 120"
        stroke="#0B1220"
        strokeWidth={2}
        strokeLinecap="round"
        fill="none"
      />
      {/* Badge */}
      <Circle
        cx={214}
        cy={80}
        r={6}
        fill="#FFFFFF"
        stroke="#0F172A"
        strokeWidth={0.5}
      />
      <SvgText
        x={214}
        y={83}
        fill={accent}
        fontFamily="System"
        fontSize={8}
        fontWeight="900"
        textAnchor="middle"
      >
        U
      </SvgText>
    </G>
  );
}

/** One bubble that streams back off the thruster and rises. */
function WakeBubble({
  k,
  r,
  delay,
  active,
}: {
  k: number;
  r: number;
  delay: number;
  active: boolean;
}) {
  const t = useLoop(1800, active, { delay });
  return (
    <Piece
      k={k}
      x={248 - r - 1}
      y={90 - r - 1}
      w={r * 2 + 2}
      h={r * 2 + 2}
      style={{
        opacity: t.interpolate({
          inputRange: [0, 0.1, 1],
          outputRange: [0, 0.9, 0],
        }),
        transform: [
          { translateX: span(t, 0, 34 * k) },
          {
            translateY: t.interpolate({
              inputRange: [0, 0.5, 1],
              outputRange: [0, -5 * k, -22 * k],
            }),
          },
          { scale: span(t, 0.6, 1.3) },
        ],
      }}
    >
      <Circle
        cx={248}
        cy={90}
        r={r}
        fill="#E0F2FE"
        fillOpacity={0.45}
        stroke="#FFFFFF"
        strokeWidth={0.7}
      />
    </Piece>
  );
}

export default function UnderwaterScene({
  width: W,
  height: H,
  topInset: T,
  bottomCover: B,
  accent,
  active,
}: SceneProps) {
  const { k, ox, oy } = fitStage(W, H, T, B, { x: -12, y: 40, w: 300, h: 104 });
  const floorTop = oy + 132 * k;
  const tiltSound = useTiltSound("underwater");
  const roll = useTilt(active, {
    axis: "roll",
    onTip: tiltSound,
  }).roll;

  const heave = useLoop(3600, active, { pingpong: true });
  const sway = useLoop(5200, active, { pingpong: true, delay: 600 });
  const rays = useLoop(6400, active, { pingpong: true });
  const lamp = useLoop(2200, active, { pingpong: true });
  const fish = useLoop(17000, active, { delay: 1500 });

  const subTilt = Animated.add(
    span(sway, -1.2, 1.2),
    Animated.multiply(roll, 5),
  );
  const subRotate = subTilt.interpolate({
    inputRange: [-10, 10],
    outputRange: ["-10deg", "10deg"],
  });
  const raysX = Animated.add(span(rays, -8, 8), Animated.multiply(roll, -18));

  const rayW = W * 1.3;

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
        colors={["#6FB2FA", "#3F78DE", "#1E40AF", "#172554"]}
        locations={[0, 0.35, 0.75, 1]}
        style={{ position: "absolute", left: 0, top: 0, width: W, height: H }}
      />

      {/* Sun rays from the surface */}
      <Animated.View
        style={{
          position: "absolute",
          left: (W - rayW) / 2,
          top: 0,
          width: rayW,
          height: H,
          opacity: span(rays, 0.55, 0.9),
          transform: [{ translateX: raysX }],
        }}
      >
        <Svg width={rayW} height={H}>
          <Defs>
            <SvgLinear id="uwRay" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.32" />
              <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
            </SvgLinear>
          </Defs>
          {[0.18, 0.36, 0.55, 0.74].map((f, i) => {
            const x = f * rayW;
            const w = 18 + (i % 2) * 14;
            return (
              <Path
                key={f}
                d={`M ${x} 0 L ${x + w} 0 L ${x + w + 60} ${H * 0.85} L ${x + 30} ${H * 0.85} Z`}
                fill="url(#uwRay)"
              />
            );
          })}
        </Svg>
      </Animated.View>

      {/* Surface shimmer */}
      <Marquee
        width={W}
        height={24}
        tileW={140}
        duration={9000}
        direction={1}
        active={active}
        top={T + 2}
      >
        {() => (
          <Svg width={140} height={24}>
            <Path
              d="M 0 8 Q 17.5 3 35 8 T 70 8 T 105 8 T 140 8"
              stroke="#F8FAFC"
              strokeWidth={1}
              fill="none"
              opacity={0.45}
            />
            <Path
              d="M 0 17 Q 35 13 70 17 T 140 17"
              stroke="#F8FAFC"
              strokeWidth={0.8}
              fill="none"
              opacity={0.25}
            />
          </Svg>
        )}
      </Marquee>

      {/* Far plankton */}
      <Marquee
        width={W}
        height={H}
        tileW={180}
        duration={18000}
        direction={1}
        active={active}
      >
        {() => (
          <Svg width={180} height={H}>
            {[
              [20, 0.2, 0.8],
              [70, 0.42, 1],
              [120, 0.28, 0.7],
              [160, 0.6, 0.9],
              [45, 0.72, 0.7],
              [100, 0.86, 1],
            ].map(([x, y, r]) => (
              <Circle
                key={x}
                cx={x}
                cy={y * H}
                r={r}
                fill="#E0F2FE"
                opacity={0.5}
              />
            ))}
          </Svg>
        )}
      </Marquee>

      {/* Distant fish school */}
      <Animated.View
        style={{
          position: "absolute",
          left: 0,
          top: oy + 52 * k,
          width: 70,
          height: 30,
          opacity: fish.interpolate({
            inputRange: [0, 0.08, 0.6, 0.7, 1],
            outputRange: [0, 0.45, 0.45, 0, 0],
          }),
          transform: [
            {
              translateX: fish.interpolate({
                inputRange: [0, 0.7, 1],
                outputRange: [-80, W + 10, W + 10],
              }),
            },
          ],
        }}
      >
        <Svg width={70} height={30} viewBox="0 0 70 30">
          {[
            [10, 8],
            [30, 16],
            [48, 6],
            [22, 24],
          ].map(([x, y]) => (
            <Path
              key={`${x}-${y}`}
              d={`M ${x + 10} ${y} Q ${x + 4} ${y - 4} ${x - 2} ${y} Q ${x + 4} ${y + 4} ${x + 10} ${y} Z M ${x - 2} ${y} L ${x - 6} ${y - 3} L ${x - 6} ${y + 3} Z`}
              fill="#1E3A8A"
            />
          ))}
        </Svg>
      </Animated.View>

      {/* Sea floor */}
      <Marquee
        width={W}
        height={H - floorTop + 40}
        tileW={260}
        duration={13000}
        direction={1}
        active={active}
        top={floorTop - 40}
      >
        {() => (
          <Svg
            width={262}
            height={H - floorTop + 40}
            viewBox={`-1 -40 262 ${H - floorTop + 40}`}
            style={{ marginLeft: -1 }}
          >
            <Path
              d={`M -1 14 Q 31.5 6 64 14 T 129 14 T 194 14 T 259 14 L 261 14 L 261 ${H} L -1 ${H} Z`}
              fill="#172554"
            />
            <Path
              d={`M -1 22 Q 64 14 129 22 T 259 22 L 261 22 L 261 ${H} L -1 ${H} Z`}
              fill="#0F1A3D"
            />
            {/* Kelp and rocks */}
            <Path
              d="M 40 14 Q 34 0 42 -14 Q 48 -26 42 -38"
              stroke="#14532D"
              strokeWidth={3}
              fill="none"
              strokeLinecap="round"
              opacity={0.7}
            />
            <Path
              d="M 48 14 Q 54 2 48 -8"
              stroke="#166534"
              strokeWidth={2.4}
              fill="none"
              strokeLinecap="round"
              opacity={0.6}
            />
            <Ellipse cx={150} cy={14} rx={14} ry={7} fill="#1E293B" />
            <Ellipse cx={164} cy={17} rx={8} ry={5} fill="#0F172A" />
            <Path
              d="M 214 14 Q 220 -2 212 -16"
              stroke="#14532D"
              strokeWidth={2.6}
              fill="none"
              strokeLinecap="round"
              opacity={0.6}
            />
          </Svg>
        )}
      </Marquee>

      {/* Near plankton */}
      <Marquee
        width={W}
        height={H}
        tileW={240}
        duration={8000}
        direction={1}
        active={active}
      >
        {() => (
          <Svg width={240} height={H}>
            {[
              [30, 0.34, 1.6],
              [110, 0.62, 1.3],
              [190, 0.22, 1.8],
              [150, 0.8, 1.2],
            ].map(([x, y, r]) => (
              <Circle
                key={x}
                cx={x}
                cy={y * H}
                r={r}
                fill="#F0F9FF"
                opacity={0.55}
              />
            ))}
          </Svg>
        )}
      </Marquee>

      {/* The sub */}
      <View
        style={{
          position: "absolute",
          left: ox,
          top: oy,
          width: VW * k,
          height: VH * k,
        }}
      >
        {/* Soft shadow on the floor */}
        <Svg
          width={VW * k}
          height={VH * k}
          viewBox={`0 0 ${VW} ${VH}`}
          style={{ position: "absolute", left: 0, top: 0 }}
        >
          <Ellipse
            cx={156}
            cy={136}
            rx={64}
            ry={3.5}
            fill="#000000"
            opacity={0.25}
          />
        </Svg>

        {[1.4, 1.9, 1.1, 1.6, 1.2].map((r, i) => (
          <WakeBubble key={i} k={k} r={r} delay={i * 360} active={active} />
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
              { rotate: subRotate },
            ],
          }}
        >
          {/* Headlights reaching forward */}
          <Piece
            k={k}
            x={0}
            y={60}
            w={100}
            h={70}
            style={{ opacity: span(lamp, 0.75, 1) }}
          >
            <Defs>
              <SvgLinear id="uwBeam" x1="1" y1="0" x2="0" y2="0">
                <Stop offset="0" stopColor="#FEF3C7" stopOpacity="0.75" />
                <Stop offset="1" stopColor="#FEF3C7" stopOpacity="0" />
              </SvgLinear>
            </Defs>
            <Path d="M 93 94 L 93 100 L 6 118 L 10 74 Z" fill="url(#uwBeam)" />
            <Path
              d="M 99 105 L 99 109 L 20 126 L 22 100 Z"
              fill="url(#uwBeam)"
              opacity={0.6}
            />
          </Piece>
          <Svg width={VW * k} height={VH * k} viewBox={`0 0 ${VW} ${VH}`}>
            <Sub accent={accent} />
          </Svg>
        </Animated.View>
      </View>
    </View>
  );
}
