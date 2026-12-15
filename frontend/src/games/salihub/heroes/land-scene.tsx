// SALIHUB living hero — Land.
// -----------------------------------------------------------------
// The F1 landspeed car holds the centre of the frame while the world
// streams past: far mountains, rolling hills, fence posts and trees,
// a red-and-white kerb and the lane markings all scroll at their own
// speed, so the parallax reads as real speed. The wheels turn at the
// rate the road moves, the body rides its suspension, the three
// tailpipes flicker and dust kicks up behind the rear tyre.
//
// Tilt the phone right and the car surges forward, nose up, flames
// stretched and speed streaks showing; tilt left and it settles back
// with the nose dipped, like braking.
//
// The car is a refined redraw of src/games/land/racecar-hero.tsx
// (same silhouette, wings, triple exhausts, side stacks, fins and
// nose plate). That file is untouched because the game itself still
// uses it.

import { LinearGradient } from "expo-linear-gradient";
import { Animated, View } from "react-native";
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  Line,
  LinearGradient as SvgLinear,
  Path,
  Polygon,
  RadialGradient,
  Rect,
  Stop,
} from "react-native-svg";

import { shade } from "./color";
import { Marquee, useLoop, type SceneProps } from "./motion";
import { useTilt } from "./tilt";
import { useTiltSound } from "./tilt-sound";

// Road speed in px/s. Every layer derives its speed from this.
const ROAD_SPEED = 290;

// ---- Car body (wheels are drawn separately so they can spin) ----------------
function CarBody({ size, accent }: { size: number; accent: string }) {
  const light = shade(accent, 0.28);
  const dark = shade(accent, -0.35);
  return (
    <Svg width={size} height={size * 0.56} viewBox="0 0 1000 560">
      <Defs>
        <SvgLinear id="lcBody" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={light} />
          <Stop offset="0.55" stopColor={accent} />
          <Stop offset="1" stopColor={dark} />
        </SvgLinear>
        <SvgLinear id="lcPod" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#F1F5F9" />
          <Stop offset="1" stopColor="#94A3B8" />
        </SvgLinear>
        <SvgLinear id="lcPipe" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#D1D5DB" />
          <Stop offset="0.5" stopColor="#6B7280" />
          <Stop offset="1" stopColor="#374151" />
        </SvgLinear>
        <SvgLinear id="lcGlass" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#334155" />
          <Stop offset="1" stopColor="#0F172A" />
        </SvgLinear>
      </Defs>

      {/* Rear wing: two-element with an endplate */}
      <Line
        x1={132}
        y1={292}
        x2={140}
        y2={356}
        stroke="#1E293B"
        strokeWidth={7}
        strokeLinecap="round"
      />
      <Line
        x1={192}
        y1={292}
        x2={198}
        y2={352}
        stroke="#1E293B"
        strokeWidth={7}
        strokeLinecap="round"
      />
      <Rect
        x={92}
        y={270}
        width={136}
        height={18}
        rx={5}
        fill="url(#lcBody)"
        stroke="#0F172A"
        strokeWidth={3}
      />
      <Rect x={104} y={292} width={112} height={8} rx={3} fill="#1E293B" />
      <Rect x={86} y={258} width={14} height={50} rx={4} fill="#1E293B" />

      {/* Triple tailpipes (the landspeed signature) */}
      <G stroke="#0F172A" strokeWidth={2.5}>
        <Rect
          x={150}
          y={328}
          width={74}
          height={15}
          rx={6}
          fill="url(#lcPipe)"
        />
        <Rect
          x={140}
          y={349}
          width={84}
          height={15}
          rx={6}
          fill="url(#lcPipe)"
        />
        <Rect
          x={160}
          y={370}
          width={64}
          height={15}
          rx={6}
          fill="url(#lcPipe)"
        />
      </G>
      <Circle cx={152} cy={335.5} r={6} fill="#1F2937" />
      <Circle cx={142} cy={356.5} r={6.5} fill="#1F2937" />
      <Circle cx={162} cy={377.5} r={6} fill="#1F2937" />

      {/* Main body: long coke-bottle fuselage */}
      <Path
        d="M 212 352 C 258 330 300 306 350 296 C 420 280 482 268 560 266
           C 662 264 742 282 800 306 L 880 338 C 896 346 904 360 904 374
           L 904 392 C 904 398 898 402 890 402 L 226 402 C 215 402 210 396 210 388 Z"
        fill="url(#lcBody)"
        stroke="#0F172A"
        strokeWidth={4}
        strokeLinejoin="round"
      />
      {/* Light catching the top of the body */}
      <Path
        d="M 362 300 C 440 282 520 274 600 274 C 680 275 742 289 792 309"
        stroke="#FFFFFF"
        strokeOpacity={0.42}
        strokeWidth={5}
        strokeLinecap="round"
        fill="none"
      />
      {/* Livery stripe + pinline */}
      <Path
        d="M 300 358 L 886 352 L 890 364 L 296 372 Z"
        fill="#FFFFFF"
        opacity={0.92}
      />
      <Path
        d="M 300 377 L 886 370"
        stroke={dark}
        strokeWidth={2}
        opacity={0.8}
      />
      {/* Floor */}
      <Rect x={226} y={396} width={664} height={9} rx={3} fill="#111827" />

      {/* Side pods */}
      <Path
        d="M 312 346 C 316 344 322 344 326 346 L 346 398 L 500 398 L 500 350 C 500 347 498 346 495 346 Z"
        fill="url(#lcPod)"
        stroke="#0F172A"
        strokeWidth={3}
        strokeLinejoin="round"
      />
      <Path
        d="M 572 346 L 572 398 L 758 398 L 742 350 C 741 347 739 346 736 346 Z"
        fill="url(#lcPod)"
        stroke="#0F172A"
        strokeWidth={3}
        strokeLinejoin="round"
      />
      <Path
        d="M 360 360 L 488 360 M 584 360 L 736 360"
        stroke="#64748B"
        strokeWidth={2}
        opacity={0.6}
      />

      {/* Side exhaust stacks */}
      <G stroke="#0F172A" strokeWidth={2.5}>
        <Rect
          x={360}
          y={318}
          width={13}
          height={36}
          rx={4}
          fill="url(#lcPipe)"
        />
        <Rect
          x={381}
          y={318}
          width={13}
          height={36}
          rx={4}
          fill="url(#lcPipe)"
        />
        <Rect
          x={660}
          y={318}
          width={13}
          height={36}
          rx={4}
          fill="url(#lcPipe)"
        />
        <Rect
          x={681}
          y={318}
          width={13}
          height={36}
          rx={4}
          fill="url(#lcPipe)"
        />
      </G>

      {/* Shark fins */}
      <Path
        d="M 306 302 L 322 266 L 344 302 Z"
        fill="url(#lcPod)"
        stroke="#0F172A"
        strokeWidth={2.5}
        strokeLinejoin="round"
      />
      <Path
        d="M 698 282 L 716 248 L 744 284 Z"
        fill="url(#lcPod)"
        stroke="#0F172A"
        strokeWidth={2.5}
        strokeLinejoin="round"
      />

      {/* Cockpit: halo hump, helmet and visor glint */}
      <Path
        d="M 436 302 C 456 262 500 240 580 240 C 630 240 652 260 664 292 Z"
        fill="url(#lcGlass)"
        stroke="#0F172A"
        strokeWidth={3}
        strokeLinejoin="round"
      />
      <Circle
        cx={548}
        cy={270}
        r={22}
        fill="#F8FAFC"
        stroke="#0F172A"
        strokeWidth={2.5}
      />
      <Path d="M 532 266 L 570 262 L 570 274 L 534 278 Z" fill="#0EA5E9" />
      <Path
        d="M 470 292 C 520 266 590 264 640 278"
        stroke="#38BDF8"
        strokeWidth={4}
        strokeLinecap="round"
        fill="none"
        opacity={0.85}
      />

      {/* Mirrors */}
      <Line
        x1={520}
        y1={276}
        x2={500}
        y2={242}
        stroke="#0F172A"
        strokeWidth={3}
      />
      <Ellipse
        cx={498}
        cy={236}
        rx={13}
        ry={9}
        fill="#1E293B"
        stroke="#0F172A"
        strokeWidth={2.5}
      />
      <Line
        x1={584}
        y1={276}
        x2={612}
        y2={242}
        stroke="#0F172A"
        strokeWidth={3}
      />
      <Ellipse
        cx={616}
        cy={236}
        rx={13}
        ry={9}
        fill="#1E293B"
        stroke="#0F172A"
        strokeWidth={2.5}
      />

      {/* Front wing + nose */}
      <Path
        d="M 864 390 L 974 428 L 966 442 L 856 424 Z"
        fill="#E5E7EB"
        stroke="#0F172A"
        strokeWidth={3}
        strokeLinejoin="round"
      />
      <Rect
        x={858}
        y={420}
        width={112}
        height={11}
        rx={3}
        fill="url(#lcBody)"
        stroke="#0F172A"
        strokeWidth={2.5}
      />
      <Rect x={958} y={410} width={16} height={34} rx={3} fill="#1E293B" />

      {/* Nose plate */}
      <Rect
        x={818}
        y={358}
        width={50}
        height={32}
        rx={5}
        fill="#F8FAFC"
        stroke="#0F172A"
        strokeWidth={2.5}
      />
      <Polygon
        points="826,362 835,362 838,369 837,386 824,386 824,369"
        fill="#DC2626"
      />
    </Svg>
  );
}

function Wheel({ size, accent }: { size: number; accent: string }) {
  return (
    <Svg width={size} height={size} viewBox="-100 -100 200 200">
      <Defs>
        <SvgLinear id="lcRim" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#F3F4F6" />
          <Stop offset="1" stopColor="#6B7280" />
        </SvgLinear>
      </Defs>
      <Circle r={98} fill="#111827" />
      <Circle r={80} fill="none" stroke="#2B3440" strokeWidth={6} />
      <Circle r={54} fill="url(#lcRim)" stroke="#0F172A" strokeWidth={4} />
      {[0, 72, 144, 216, 288].map((a) => (
        <Line
          key={a}
          x1={0}
          y1={0}
          x2={50 * Math.cos((a * Math.PI) / 180)}
          y2={50 * Math.sin((a * Math.PI) / 180)}
          stroke="#334155"
          strokeWidth={10}
          strokeLinecap="round"
        />
      ))}
      <Circle r={14} fill={accent} stroke="#0F172A" strokeWidth={3} />
      {/* Tread blocks make the spin readable */}
      {Array.from({ length: 16 }, (_, i) => {
        const a = (i * 360) / 16;
        const r1 = 88;
        const r2 = 97;
        const c = Math.cos((a * Math.PI) / 180);
        const s = Math.sin((a * Math.PI) / 180);
        return (
          <Line
            key={i}
            x1={r1 * c}
            y1={r1 * s}
            x2={r2 * c}
            y2={r2 * s}
            stroke="#374151"
            strokeWidth={5}
          />
        );
      })}
    </Svg>
  );
}

function SpinningWheel({
  cx,
  cy,
  r,
  k,
  accent,
  active,
}: {
  cx: number;
  cy: number;
  r: number;
  k: number;
  accent: string;
  active: boolean;
}) {
  const d = r * 2 * k;
  // One full turn per wheel circumference travelled.
  const perTurn = ((Math.PI * d) / ROAD_SPEED) * 1000;
  const p = useLoop(perTurn, active);
  const rotate = p.interpolate({
    inputRange: [0, 1],
    outputRange: ["0deg", "360deg"],
  });
  return (
    <Animated.View
      style={{
        position: "absolute",
        left: (cx - r) * k,
        top: (cy - r) * k,
        width: d,
        height: d,
        transform: [{ rotate }],
      }}
    >
      <Wheel size={d} accent={accent} />
    </Animated.View>
  );
}

function Flame({
  x,
  y,
  k,
  delay,
  active,
  boost,
}: {
  x: number;
  y: number;
  k: number;
  delay: number;
  active: boolean;
  boost: Animated.AnimatedInterpolation<number>;
}) {
  const p = useLoop(150, active, { pingpong: true, delay });
  const w = 46 * k;
  const h = 16 * k;
  return (
    <Animated.View
      style={{
        position: "absolute",
        left: x * k - w,
        top: y * k - h / 2,
        width: w,
        height: h,
        opacity: p.interpolate({ inputRange: [0, 1], outputRange: [0.75, 1] }),
        transform: [
          { translateX: w / 2 },
          {
            scaleX: Animated.multiply(
              p.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1.1] }),
              boost,
            ),
          },
          { translateX: -w / 2 },
        ],
      }}
    >
      <Svg width={w} height={h} viewBox="0 0 46 16">
        <Path
          d="M 46 2 C 30 2 12 4 0 8 C 12 12 30 14 46 14 Z"
          fill="#F97316"
          opacity={0.85}
        />
        <Path
          d="M 46 5 C 36 5 24 6 16 8 C 24 10 36 11 46 11 Z"
          fill="#FDE68A"
        />
      </Svg>
    </Animated.View>
  );
}

function Dust({
  x,
  y,
  k,
  delay,
  active,
}: {
  x: number;
  y: number;
  k: number;
  delay: number;
  active: boolean;
}) {
  const p = useLoop(950, active, { delay });
  const s = 26 * k;
  return (
    <Animated.View
      style={{
        position: "absolute",
        left: x - s / 2,
        top: y - s / 2,
        width: s,
        height: s,
        borderRadius: s / 2,
        backgroundColor: "#D8CBB0",
        opacity: p.interpolate({
          inputRange: [0, 0.15, 1],
          outputRange: [0, 0.55, 0],
        }),
        transform: [
          {
            translateX: p.interpolate({
              inputRange: [0, 1],
              outputRange: [0, -70 * k * 3],
            }),
          },
          {
            translateY: p.interpolate({
              inputRange: [0, 1],
              outputRange: [0, -14 * k * 3],
            }),
          },
          {
            scale: p.interpolate({
              inputRange: [0, 1],
              outputRange: [0.5, 1.8],
            }),
          },
        ],
      }}
    />
  );
}

export default function LandScene({
  width: W,
  height: H,
  topInset: T,
  bottomCover: B,
  accent,
  active,
}: SceneProps) {
  const art = H - B - T;
  const horizon = T + art * 0.5;
  const roadTop = T + art * 0.7;
  const laneY = roadTop + (H - B - roadTop) * 0.5;

  const carW = Math.min(W * 0.8, 340);
  const k = carW / 1000;
  const carH = carW * 0.56;
  const wheelBottom = laneY + 24;
  const carTop = wheelBottom - 490 * k;
  const carLeft = (W - carW) / 2 - carW * 0.04;

  const bob = useLoop(300, active, { pingpong: true });
  // Tilt right = on the throttle, tilt left = braking.
  const tiltSound = useTiltSound("land");
  const { roll } = useTilt(active, {
    axis: "roll",
    onTip: tiltSound,
  });
  const surge = roll.interpolate({
    inputRange: [-1, 1],
    outputRange: [-12, 14],
    extrapolate: "clamp",
  });
  const pitchCar = roll.interpolate({
    inputRange: [-1, 0, 1],
    outputRange: ["1.4deg", "0deg", "-1.2deg"],
    extrapolate: "clamp",
  });
  const boost = roll.interpolate({
    inputRange: [-1, 0, 1],
    outputRange: [0.6, 1, 1.7],
    extrapolate: "clamp",
  });
  const streaks = roll.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 0.7],
    extrapolate: "clamp",
  });
  const bodyY = bob.interpolate({ inputRange: [0, 1], outputRange: [0, -1.4] });

  const tileHill = W;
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
        colors={["#C9DFEA", "#E3ECDD", "#F1EAD2"]}
        locations={[0, 0.6, 1]}
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: W,
          height: horizon + 2,
        }}
      />
      <Svg
        width={W}
        height={horizon}
        style={{ position: "absolute", left: 0, top: 0 }}
      >
        <Defs>
          <RadialGradient id="lsSun" cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor="#FFF7D6" stopOpacity="1" />
            <Stop offset="0.35" stopColor="#FFF1C2" stopOpacity="0.9" />
            <Stop offset="1" stopColor="#FFF1C2" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Circle cx={W * 0.8} cy={T + art * 0.16} r={46} fill="url(#lsSun)" />
      </Svg>

      {/* Far mountains */}
      <Marquee
        width={W}
        height={70}
        top={horizon - 66}
        tileW={tileHill}
        duration={(tileHill / (ROAD_SPEED * 0.03)) * 1000}
        active={active}
      >
        {() => (
          <Svg
            width={tileHill}
            height={70}
            viewBox="0 0 400 70"
            preserveAspectRatio="none"
          >
            <Path
              d="M0 70 L0 44 L40 22 L70 34 L110 8 L150 30 L190 18 L240 40 L280 14 L330 36 L370 24 L400 44 L400 70 Z"
              fill="#A8C1C6"
              opacity={0.7}
            />
          </Svg>
        )}
      </Marquee>
      {/* Rolling hills */}
      <Marquee
        width={W}
        height={46}
        top={horizon - 38}
        tileW={tileHill}
        duration={(tileHill / (ROAD_SPEED * 0.08)) * 1000}
        active={active}
      >
        {() => (
          <Svg
            width={tileHill}
            height={46}
            viewBox="0 0 400 46"
            preserveAspectRatio="none"
          >
            <Path
              d="M0 46 L0 24 C 40 24 80 8 140 14 C 200 20 230 34 290 26 C 340 19 370 24 400 24 L400 46 Z"
              fill="#9CC59A"
            />
          </Svg>
        )}
      </Marquee>
      {/* Fields */}
      <LinearGradient
        colors={["#9CC59A", "#8DB977"]}
        style={{
          position: "absolute",
          left: 0,
          top: horizon,
          width: W,
          height: roadTop - horizon + 2,
        }}
      />
      {/* Fence posts and trees */}
      <Marquee
        width={W}
        height={46}
        top={roadTop - 44}
        tileW={220}
        duration={(220 / (ROAD_SPEED * 0.45)) * 1000}
        active={active}
      >
        {() => (
          <Svg width={220} height={46} viewBox="0 0 220 46">
            <Path
              d="M0 36 L220 36"
              stroke="#7A5C3E"
              strokeWidth={1.5}
              opacity={0.6}
            />
            {[10, 65, 120, 175].map((x) => (
              <Rect
                key={x}
                x={x}
                y={28}
                width={3}
                height={16}
                fill="#7A5C3E"
                opacity={0.8}
              />
            ))}
            <Rect x={146} y={22} width={4} height={22} fill="#6B4F35" />
            <Circle cx={148} cy={16} r={13} fill="#5E9E5C" />
            <Circle cx={140} cy={20} r={9} fill="#6FB06B" />
          </Svg>
        )}
      </Marquee>

      {/* Road */}
      <LinearGradient
        colors={["#50555D", "#2E3238"]}
        style={{
          position: "absolute",
          left: 0,
          top: roadTop,
          width: W,
          height: H - roadTop,
        }}
      />
      {/* Kerb */}
      <Marquee
        width={W}
        height={7}
        top={roadTop}
        tileW={32}
        duration={(32 / ROAD_SPEED) * 1000}
        active={active}
      >
        {() => (
          <View style={{ flexDirection: "row", height: 7 }}>
            <View style={{ width: 16, backgroundColor: "#D94A3D" }} />
            <View style={{ width: 16, backgroundColor: "#F8FAFC" }} />
          </View>
        )}
      </Marquee>
      <View
        style={{
          position: "absolute",
          left: 0,
          top: roadTop + 9,
          width: W,
          height: 2,
          backgroundColor: "rgba(255,255,255,0.55)",
        }}
      />
      {/* Lane dashes */}
      <Marquee
        width={W}
        height={4}
        top={laneY - 2}
        tileW={64}
        duration={(64 / ROAD_SPEED) * 1000}
        active={active}
      >
        {() => (
          <View
            style={{
              width: 34,
              height: 4,
              borderRadius: 2,
              backgroundColor: "rgba(255,255,255,0.85)",
            }}
          />
        )}
      </Marquee>

      {/* Speed streaks when you tilt to accelerate */}
      <Animated.View
        pointerEvents="none"
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: W,
          height: H,
          opacity: streaks,
        }}
      >
        <Marquee
          width={W}
          height={H - roadTop + 30}
          top={roadTop - 40}
          tileW={170}
          duration={260}
          active={active}
        >
          {() => (
            <Svg width={170} height={H - roadTop + 30}>
              <Path
                d="M 10 12 L 90 12 M 60 34 L 160 34 M 20 62 L 110 62"
                stroke="#FFFFFF"
                strokeWidth={1.5}
                strokeLinecap="round"
                opacity={0.7}
              />
            </Svg>
          )}
        </Marquee>
      </Animated.View>

      <Animated.View
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: W,
          height: H,
          transform: [{ translateX: surge }],
        }}
      >
        {/* Car shadow */}
        <Svg
          width={carW}
          height={18}
          style={{ position: "absolute", left: carLeft, top: wheelBottom - 9 }}
        >
          <Defs>
            <RadialGradient id="lsShadow" cx="50%" cy="50%" rx="50%" ry="50%">
              <Stop offset="0" stopColor="#000000" stopOpacity="0.45" />
              <Stop offset="1" stopColor="#000000" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Ellipse
            cx={carW * 0.52}
            cy={9}
            rx={carW * 0.44}
            ry={8}
            fill="url(#lsShadow)"
          />
        </Svg>

        {/* Dust behind the rear tyre */}
        {[0, 320, 640].map((d) => (
          <Dust
            key={d}
            x={carLeft + 230 * k}
            y={wheelBottom - 8}
            k={k}
            delay={d}
            active={active}
          />
        ))}

        {/* The car */}
        <Animated.View
          style={{
            position: "absolute",
            left: carLeft,
            top: carTop,
            width: carW,
            height: carH,
            transform: [{ rotate: pitchCar }],
          }}
        >
          <Animated.View
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              transform: [{ translateY: bodyY }],
            }}
          >
            <CarBody size={carW} accent={accent} />
            <Flame
              x={146}
              y={335.5}
              k={k}
              delay={0}
              active={active}
              boost={boost}
            />
            <Flame
              x={136}
              y={356.5}
              k={k}
              delay={60}
              active={active}
              boost={boost}
            />
            <Flame
              x={156}
              y={377.5}
              k={k}
              delay={30}
              active={active}
              boost={boost}
            />
          </Animated.View>
          <SpinningWheel
            cx={280}
            cy={420}
            r={70}
            k={k}
            accent={accent}
            active={active}
          />
          <SpinningWheel
            cx={820}
            cy={430}
            r={55}
            k={k}
            accent={accent}
            active={active}
          />
        </Animated.View>
      </Animated.View>
    </View>
  );
}
