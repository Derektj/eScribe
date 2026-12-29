// SaliHub — a world for each game's mission screens.
// -----------------------------------------------------------------
// The mission list, briefing, pause card and results share one
// layout across all seven games. What changes is the world around
// them, drawn from each game's own concept:
//
//   Space       deep navy, stars, a soft planet      (rocket)
//   Air         dusk at altitude, cloud deck, contrail (jet)
//   Land        a floodlit night circuit, chequer line (car)
//   Innards     warm organic dark, cells, a heartbeat  (pill-cam sub)
//   High Seas   sundown over open water, buoys         (speedboat)
//   Underwater  the water column: light rays to abyss  (mini-sub)
//   Baby Basha  a night nursery: soft germs, bubbles   (baby)
//
// Every backdrop is static SVG, drawn once, so it costs nothing while
// the list scrolls. Colours come from each game's own palette.

import { LinearGradient } from "expo-linear-gradient";
import { memo, type ComponentType } from "react";
import { StyleSheet, View } from "react-native";
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  Image as SvgImage,
  LinearGradient as SvgLinearGradient,
  Line,
  Path,
  Polygon,
  Polyline,
  RadialGradient,
  Rect,
  Stop,
} from "react-native-svg";

export type BackdropProps = { width: number; height: number };

export type MissionTheme = {
  /** Sky / page gradient, top to bottom. */
  bg: [string, string, string];
  /** Solid colour behind everything (matches bg's middle). */
  night: string;
  ink: string;
  soft: string;
  faint: string;
  /** The one colour that moves you on: buttons, "up next". */
  accent: string;
  accentInk: string;
  card: string;
  cardLine: string;
  numeral: string;
  cleared: string;
  fail: string;
  /** Pause card and briefing panel. */
  panel: string;
  Backdrop: ComponentType<BackdropProps>;
};

function seeded(i: number) {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function Base({ bg, children }: { bg: [string, string, string]; children?: React.ReactNode }) {
  return (
    <View style={[StyleSheet.absoluteFill, { overflow: "hidden" }]} pointerEvents="none">
      <LinearGradient colors={bg} style={StyleSheet.absoluteFill} />
      {children}
    </View>
  );
}

// ----------------------------------------------------------------- //
// Space                                                              //
// ----------------------------------------------------------------- //

const STARS = Array.from({ length: 70 }, (_, i) => ({
  x: seeded(i),
  y: seeded(i + 100),
  r: 0.5 + seeded(i + 200) * 0.9,
  o: 0.25 + seeded(i + 300) * 0.6,
}));

const SpaceBackdrop = memo(function SpaceBackdrop({ width, height }: BackdropProps) {
  const pr = Math.min(width, height) * 0.36;
  return (
    <View style={[StyleSheet.absoluteFill, { overflow: "hidden" }]} pointerEvents="none">
      <LinearGradient
        colors={["#1B2A5C", "#0E1633", "#070B1C"]}
        start={{ x: 0.85, y: 0 }}
        end={{ x: 0.15, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id="pl" cx="38%" cy="34%" r="70%">
            <Stop offset="0" stopColor="#8593CC" stopOpacity="0.8" />
            <Stop offset="0.55" stopColor="#2B3566" stopOpacity="0.6" />
            <Stop offset="1" stopColor="#141A38" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        {STARS.map((s, i) => (
          <Circle
            key={i}
            cx={s.x * width}
            cy={s.y * height}
            r={s.r}
            fill="#FFFFFF"
            opacity={s.o}
          />
        ))}
        <Circle cx={width - pr * 0.35} cy={height * 0.17} r={pr} fill="url(#pl)" />
      </Svg>
    </View>
  );
});

// ----------------------------------------------------------------- //
// Air — dusk at altitude above a cloud deck                          //
// ----------------------------------------------------------------- //

const AIR_DECK = [
  require("../../../../assets/images/air/clouds/deck-1-day.png"),
  require("../../../../assets/images/air/clouds/deck-2-day.png"),
];

const AirBackdrop = memo(function AirBackdrop({ width: W, height: H }: BackdropProps) {
  const deck = H * 0.78;
  return (
    <Base bg={["#0A2747", "#0B4F86", "#3A8FC7"]}>
      <Svg width={W} height={H} style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id="sun" cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor="#F7D58F" stopOpacity="0.55" />
            <Stop offset="1" stopColor="#F7D58F" stopOpacity="0" />
          </RadialGradient>
          <SvgLinearGradient id="airDeckFade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#E6EFF8" stopOpacity="0" />
            <Stop offset="1" stopColor="#E6EFF8" stopOpacity="0.85" />
          </SvgLinearGradient>
        </Defs>
        <Circle cx={W * 0.82} cy={deck - 10} r={Math.max(W, H) * 0.32} fill="url(#sun)" />
        {/* A high contrail crossing the sky. */}
        <Line
          x1={-20}
          y1={H * 0.34}
          x2={W * 0.78}
          y2={H * 0.08}
          stroke="#FFFFFF"
          strokeOpacity={0.16}
          strokeWidth={3}
          strokeLinecap="round"
        />
        <Line
          x1={-20}
          y1={H * 0.345}
          x2={W * 0.78}
          y2={H * 0.085}
          stroke="#FFFFFF"
          strokeOpacity={0.08}
          strokeWidth={9}
          strokeLinecap="round"
        />
        {/* Cloud deck below: painted cumulus tops (Air's own sprites). */}
        {[0, 1].map((row) =>
          Array.from({ length: row ? 4 : 6 }, (_, i) => {
            const n = row ? 4 : 6;
            const cw = (W / n) * (row ? 1.9 : 1.5);
            const ch = cw * (176 / 512);
            const x = (i / n) * W - cw * 0.25 + (seeded(i + row * 10 + 40) - 0.5) * 40;
            const y = deck + (row ? 70 : 10) - ch * 0.6;
            return (
              <SvgImage
                key={`c${row}-${i}`}
                href={AIR_DECK[(i + row) % 2]}
                x={x}
                y={y}
                width={cw}
                height={ch}
                opacity={row ? 0.95 : 0.6}
                preserveAspectRatio="none"
              />
            );
          }),
        )}
        <Rect x={0} y={deck + 20} width={W} height={H - deck} fill="url(#airDeckFade)" />
      </Svg>
    </Base>
  );
});

// ----------------------------------------------------------------- //
// Land — a floodlit circuit at night                                 //
// ----------------------------------------------------------------- //

const LandBackdrop = memo(function LandBackdrop({ width: W, height: H }: BackdropProps) {
  const vx = W * 0.5;
  const vy = H * 0.52;
  const sq = 10;
  const cols = Math.ceil(W / sq) + 1;
  return (
    <Base bg={["#0B130E", "#142019", "#1C2620"]}>
      <Svg width={W} height={H} style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id="flood" cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.16" />
            <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Circle cx={W * 0.08} cy={H * 0.06} r={W * 0.55} fill="url(#flood)" />
        <Circle cx={W * 0.95} cy={H * 0.1} r={W * 0.45} fill="url(#flood)" />
        {/* The track running away from you, drawn like the pen-sketch
            graph paper of the game. */}
        <G stroke="#FFFFFF" strokeOpacity={0.09} strokeWidth={1.2}>
          {Array.from({ length: 9 }, (_, i) => {
            const bx = (i / 8) * W * 1.8 - W * 0.4;
            return <Line key={i} x1={vx} y1={vy} x2={bx} y2={H + 4} />;
          })}
        </G>
        <Polygon
          points={`${vx - 4},${vy} ${vx + 4},${vy} ${W * 0.86},${H} ${W * 0.14},${H}`}
          fill="#FFFFFF"
          fillOpacity={0.035}
        />
        <G stroke="#F2C46F" strokeOpacity={0.35} strokeWidth={2}>
          {Array.from({ length: 6 }, (_, i) => {
            const t0 = Math.pow((i + 0.2) / 6, 1.7);
            const t1 = Math.pow((i + 0.55) / 6, 1.7);
            return (
              <Line
                key={i}
                x1={vx}
                y1={vy + (H - vy) * t0}
                x2={vx}
                y2={vy + (H - vy) * t1}
              />
            );
          })}
        </G>
        {/* Chequered line along the foot of the page. */}
        {[0, 1].map((row) =>
          Array.from({ length: cols }, (_, c) =>
            (c + row) % 2 === 0 ? (
              <Rect
                key={`q${row}-${c}`}
                x={c * sq}
                y={H - sq * (2 - row)}
                width={sq}
                height={sq}
                fill="#FFFFFF"
                fillOpacity={0.22}
              />
            ) : null,
          ),
        )}
      </Svg>
    </Base>
  );
});

// ----------------------------------------------------------------- //
// Innards — warm, organic, a heartbeat across the dark               //
// ----------------------------------------------------------------- //

const CELLS = Array.from({ length: 18 }, (_, i) => ({
  x: seeded(i + 500),
  y: seeded(i + 600),
  r: 10 + seeded(i + 700) * 42,
}));

const InnardsBackdrop = memo(function InnardsBackdrop({ width: W, height: H }: BackdropProps) {
  const y = H * 0.27;
  const ecg = [
    [0, 0], [0.3, 0], [0.34, -0.02], [0.37, 0.02], [0.4, -0.16],
    [0.43, 0.12], [0.46, 0], [0.6, 0], [0.63, -0.03], [0.66, 0], [1, 0],
  ]
    .map(([px, py]) => `${px * W},${y + py * H * 0.5}`)
    .join(" ");
  return (
    <Base bg={["#1E0904", "#43170A", "#6E2D0E"]}>
      <Svg width={W} height={H} style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id="cell" cx="40%" cy="38%" r="60%">
            <Stop offset="0" stopColor="#F5B27A" stopOpacity="0.22" />
            <Stop offset="1" stopColor="#E08A3C" stopOpacity="0.05" />
          </RadialGradient>
        </Defs>
        {CELLS.map((c, i) => (
          <G key={i}>
            <Circle cx={c.x * W} cy={c.y * H} r={c.r} fill="url(#cell)" />
            <Circle
              cx={c.x * W}
              cy={c.y * H}
              r={c.r}
              fill="none"
              stroke="#F5B27A"
              strokeOpacity={0.14}
              strokeWidth={1.2}
            />
            <Circle
              cx={c.x * W + c.r * 0.2}
              cy={c.y * H - c.r * 0.1}
              r={c.r * 0.28}
              fill="#F5B27A"
              fillOpacity={0.12}
            />
          </G>
        ))}
        <Polyline
          points={ecg}
          fill="none"
          stroke="#F5B27A"
          strokeOpacity={0.3}
          strokeWidth={1.6}
          strokeLinejoin="round"
        />
        {/* Villi along the floor. */}
        <G fill="#E08A3C" fillOpacity={0.12}>
          {Array.from({ length: Math.ceil(W / 22) + 1 }, (_, i) => {
            const h = 26 + seeded(i + 800) * 34;
            return (
              <Rect
                key={i}
                x={i * 22}
                y={H - h}
                width={16}
                height={h + 10}
                rx={8}
              />
            );
          })}
        </G>
      </Svg>
    </Base>
  );
});

// ----------------------------------------------------------------- //
// High Seas — sundown over open water                                //
// ----------------------------------------------------------------- //

const HighSeasBackdrop = memo(function HighSeasBackdrop({ width: W, height: H }: BackdropProps) {
  const hz = H * 0.6;
  const glints = Array.from({ length: 34 }, (_, i) => ({
    x: seeded(i + 900) * W,
    y: hz + 8 + Math.pow(seeded(i + 950), 1.4) * (H - hz - 10),
    w: 6 + seeded(i + 990) * 18,
  }));
  return (
    <Base bg={["#062C2A", "#0B5650", "#11736B"]}>
      <Svg width={W} height={H} style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id="sun" cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor="#F7D58F" stopOpacity="0.5" />
            <Stop offset="1" stopColor="#F7D58F" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Circle cx={W * 0.72} cy={hz} r={Math.max(W, H) * 0.3} fill="url(#sun)" />
        <Circle cx={W * 0.72} cy={hz} r={26} fill="#F7D58F" fillOpacity={0.55} />
        {/* The sea below the horizon. */}
        <Rect x={0} y={hz} width={W} height={H - hz} fill="#073B37" />
        <Line x1={0} y1={hz} x2={W} y2={hz} stroke="#F7D58F" strokeOpacity={0.4} strokeWidth={1} />
        {/* The sun's road on the water. */}
        <G stroke="#F7D58F" strokeOpacity={0.3} strokeWidth={2} strokeLinecap="round">
          {Array.from({ length: 8 }, (_, i) => {
            const y = hz + 10 + i * i * 6;
            const w = 14 + i * 7;
            return <Line key={i} x1={W * 0.72 - w} y1={y} x2={W * 0.72 + w} y2={y} />;
          })}
        </G>
        <G stroke="#FFFFFF" strokeOpacity={0.14} strokeWidth={1.4} strokeLinecap="round">
          {glints.map((g, i) => (
            <Line key={i} x1={g.x} y1={g.y} x2={g.x + g.w} y2={g.y} />
          ))}
        </G>
        {/* Two race buoys on the water. */}
        {[
          [0.2, 0.74, 7],
          [0.42, 0.68, 5],
        ].map(([x, y, r], i) => (
          <G key={i}>
            <Circle cx={W * x} cy={H * y} r={r} fill="#E8746A" fillOpacity={0.85} />
            <Rect x={W * x - r} y={H * y - 1.5} width={r * 2} height={3} fill="#FFFFFF" fillOpacity={0.8} />
            <Ellipse cx={W * x} cy={H * y + r + 2} rx={r * 1.8} ry={2} fill="#FFFFFF" fillOpacity={0.15} />
          </G>
        ))}
      </Svg>
    </Base>
  );
});

// ----------------------------------------------------------------- //
// Underwater — the water column, light at the top, dark below        //
// ----------------------------------------------------------------- //

const SNOW = Array.from({ length: 50 }, (_, i) => ({
  x: seeded(i + 1100),
  y: seeded(i + 1200),
  r: 0.6 + seeded(i + 1300) * 1.1,
}));

const UnderwaterBackdrop = memo(function UnderwaterBackdrop({ width: W, height: H }: BackdropProps) {
  return (
    <Base bg={["#0D3F96", "#071D52", "#020A22"]}>
      <Svg width={W} height={H} style={StyleSheet.absoluteFill}>
        {/* Sunlight from the surface, fading with depth. */}
        <G fill="#BFDBFE">
          {[
            [0.12, 0.05, 0.22],
            [0.38, 0.04, 0.3],
            [0.62, 0.06, 0.26],
            [0.86, 0.04, 0.2],
          ].map(([x, w, d], i) => (
            <Polygon
              key={i}
              points={`${W * (x - w)},0 ${W * (x + w)},0 ${W * (x + w + d)},${H * 0.7} ${W * (x + d - w * 2)},${H * 0.7}`}
              fillOpacity={0.05}
            />
          ))}
        </G>
        {SNOW.map((s, i) => (
          <Circle
            key={i}
            cx={s.x * W}
            cy={s.y * H}
            r={s.r}
            fill="#DBEAFE"
            opacity={0.12 + (1 - s.y) * 0.25}
          />
        ))}
        {/* A rising column of bubbles. */}
        {Array.from({ length: 9 }, (_, i) => (
          <Circle
            key={`b${i}`}
            cx={W * 0.9 + Math.sin(i * 1.7) * 8}
            cy={H * 0.95 - i * H * 0.09}
            r={2 + (8 - i) * 0.55}
            fill="none"
            stroke="#DBEAFE"
            strokeOpacity={0.3}
            strokeWidth={1}
          />
        ))}
        {/* The depth gauge along the left edge. */}
        <G stroke="#DBEAFE" strokeOpacity={0.22}>
          {Array.from({ length: Math.floor(H / 36) }, (_, i) => (
            <Line
              key={i}
              x1={0}
              y1={18 + i * 36}
              x2={i % 4 === 0 ? 12 : 6}
              y2={18 + i * 36}
              strokeWidth={1}
            />
          ))}
        </G>
      </Svg>
    </Base>
  );
});

// ----------------------------------------------------------------- //
// Baby Basha Germ — a night nursery, soft germs and soap bubbles     //
// ----------------------------------------------------------------- //

const GERMS = Array.from({ length: 11 }, (_, i) => ({
  x: seeded(i + 1400),
  y: seeded(i + 1500),
  r: 8 + seeded(i + 1600) * 20,
  gold: i % 4 === 0,
}));

function germPath(cx: number, cy: number, r: number) {
  let d = "";
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    d += `M${cx + Math.cos(a) * r} ${cy + Math.sin(a) * r} L${cx + Math.cos(a) * r * 1.35} ${cy + Math.sin(a) * r * 1.35} `;
  }
  return d;
}

const BonusBackdrop = memo(function BonusBackdrop({ width: W, height: H }: BackdropProps) {
  return (
    <Base bg={["#1E0D45", "#341778", "#4C1D95"]}>
      <Svg width={W} height={H} style={StyleSheet.absoluteFill}>
        {GERMS.map((g, i) => {
          const c = g.gold ? "#F2C46F" : "#A879F5";
          const cx = g.x * W;
          const cy = g.y * H;
          return (
            <G key={i} opacity={g.gold ? 0.22 : 0.26}>
              <Circle cx={cx} cy={cy} r={g.r} fill={c} fillOpacity={0.35} />
              <Path d={germPath(cx, cy, g.r)} stroke={c} strokeWidth={2} strokeLinecap="round" />
              <Circle cx={cx - g.r * 0.3} cy={cy - g.r * 0.2} r={g.r * 0.16} fill="#FFFFFF" fillOpacity={0.6} />
              <Circle cx={cx + g.r * 0.25} cy={cy - g.r * 0.2} r={g.r * 0.16} fill="#FFFFFF" fillOpacity={0.6} />
            </G>
          );
        })}
        {/* Soap bubbles, the officer's weapon of choice. */}
        {[
          [0.82, 0.2, 26],
          [0.12, 0.62, 18],
          [0.9, 0.78, 34],
          [0.3, 0.9, 12],
        ].map(([x, y, r], i) => (
          <G key={`s${i}`}>
            <Circle cx={W * x} cy={H * y} r={r} fill="#FFFFFF" fillOpacity={0.04} stroke="#FFFFFF" strokeOpacity={0.28} strokeWidth={1.2} />
            <Path
              d={`M${W * x - r * 0.55} ${H * y - r * 0.2} A${r * 0.6} ${r * 0.6} 0 0 1 ${W * x - r * 0.15} ${H * y - r * 0.6}`}
              stroke="#FFFFFF"
              strokeOpacity={0.55}
              strokeWidth={1.6}
              fill="none"
              strokeLinecap="round"
            />
          </G>
        ))}
        {/* A few sparkles. */}
        {[
          [0.6, 0.08],
          [0.22, 0.32],
          [0.72, 0.55],
        ].map(([x, y], i) => (
          <Path
            key={`k${i}`}
            d={`M${W * x} ${H * y - 7} L${W * x + 2} ${H * y - 2} L${W * x + 7} ${H * y} L${W * x + 2} ${H * y + 2} L${W * x} ${H * y + 7} L${W * x - 2} ${H * y + 2} L${W * x - 7} ${H * y} L${W * x - 2} ${H * y - 2} Z`}
            fill="#F2C46F"
            fillOpacity={0.6}
          />
        ))}
      </Svg>
    </Base>
  );
});

// ----------------------------------------------------------------- //

const common = {
  ink: "#F3F5FB",
  soft: "rgba(235,240,250,0.78)",
  faint: "rgba(225,232,245,0.55)",
  card: "rgba(255,255,255,0.06)",
  cardLine: "rgba(255,255,255,0.09)",
  numeral: "rgba(255,255,255,0.8)",
  cleared: "#7FD3A6",
  fail: "#E8746A",
};

export const MISSION_THEMES: Record<string, MissionTheme> = {
  space: {
    ...common,
    ink: "#EEF1FA",
    soft: "#B9C1DA",
    faint: "#8C96B5",
    numeral: "#C9D0E6",
    bg: ["#1B2A5C", "#0E1633", "#070B1C"],
    night: "#0E1633",
    accent: "#F0A75A",
    accentInk: "#2A1A0C",
    panel: "#141C3A",
    Backdrop: SpaceBackdrop,
  },
  air: {
    ...common,
    bg: ["#0A2747", "#0B4F86", "#3A8FC7"],
    night: "#0B3B66",
    accent: "#FFFFFF",
    accentInk: "#0B4F86",
    card: "rgba(255,255,255,0.1)",
    cardLine: "rgba(255,255,255,0.16)",
    panel: "#0B355E",
    Backdrop: AirBackdrop,
  },
  land: {
    ...common,
    bg: ["#0B130E", "#142019", "#1C2620"],
    night: "#142019",
    accent: "#6FD08C",
    accentInk: "#0B2414",
    cleared: "#F2C46F",
    panel: "#18241D",
    Backdrop: LandBackdrop,
  },
  innards: {
    ...common,
    bg: ["#1E0904", "#43170A", "#6E2D0E"],
    night: "#3A1408",
    accent: "#F5B27A",
    accentInk: "#2A1206",
    panel: "#3A1408",
    Backdrop: InnardsBackdrop,
  },
  "high-seas": {
    ...common,
    bg: ["#062C2A", "#0B5650", "#11736B"],
    night: "#08403C",
    accent: "#F2C46F",
    accentInk: "#2A1E06",
    panel: "#07403C",
    Backdrop: HighSeasBackdrop,
  },
  underwater: {
    ...common,
    bg: ["#0D3F96", "#071D52", "#020A22"],
    night: "#071D52",
    accent: "#FFD98A",
    accentInk: "#231A05",
    panel: "#0A2154",
    Backdrop: UnderwaterBackdrop,
  },
  bonus: {
    ...common,
    bg: ["#1E0D45", "#341778", "#4C1D95"],
    night: "#341778",
    accent: "#F2C46F",
    accentInk: "#2B1260",
    panel: "#2E1466",
    Backdrop: BonusBackdrop,
  },
};

export function missionTheme(slug: string): MissionTheme {
  return MISSION_THEMES[slug] ?? MISSION_THEMES.space;
}
