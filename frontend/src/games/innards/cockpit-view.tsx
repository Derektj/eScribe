// Innards — submersible cockpit interior overlay.
// -----------------------------------------------------------------
// The pilot's POV from inside the pill-sized submersible. Renders
// on top of the game-field SVG and frames the action with:
//   • A round porthole bezel (the "pill" window on the inside).
//   • Ambient hardhat silhouette at the top of the frame.
//   • Goggle-reflection hints along the porthole rim.
//   • A dashboard shelf along the bottom with the killer-whale
//     model (orca mascot) flanked by throttle + depth gauges.
//   • A 4-point racing harness hinted as four straps crossing at
//     the pilot's chest, drawn as X-lines over the porthole.
//
// All personal touches: a sticky-note, a tiny family photo, a MEE
// enamel pin. The chrome darkens based on the "jostle" prop so the
// water-surge in L2 can shake + dim the cockpit.

import { StyleSheet, Text, View } from "react-native";
import Svg, {
  Circle,
  Defs,
  G,
  Line,
  LinearGradient,
  Path,
  Rect,
  Stop,
} from "react-native-svg";

type Props = {
  width: number;
  height: number;
  throttle: number;    // 0..1
  depth: number;       // 0..1 (0 = mouth, 1 = exit)
  jostle: number;      // 0..1 — how shaky the camera feels
  warning?: string | null;
  // Only populated on L4 (Pressure Hull). 1 = pristine, 0 = breach.
  // `null` hides the hull-integrity bar entirely.
  hullIntegrity?: number | null;
  // Generic secondary meter used by L5–L9: FLUSH (L5), STAB (L7),
  // CREST (L8), SWARM (L9a), RESCUE (L9b). Shares the hull-bar slot.
  secondary?: {
    label: string;
    value: number; // 0..1
    tone: "blue" | "pink" | "purple" | "green" | "amber";
  } | null;
};

export default function InnardsCockpitView({
  width,
  height,
  throttle,
  depth,
  jostle,
  warning,
  hullIntegrity = null,
  secondary = null,
}: Props) {
  const stroke = "#1F2937";
  // Portal radius sits as a big circle inside the frame, leaving
  // room for the hardhat up top and dashboard at the bottom.
  const cx = width / 2;
  const cy = height * 0.46;
  const r = Math.min(width, height) * 0.42;

  // Needle angles: 0 = 7 o'clock (-135°), 1 = 5 o'clock (+135°).
  const throttleAngle = -135 + Math.max(0, Math.min(1, throttle)) * 270;
  const depthAngle = -135 + Math.max(0, Math.min(1, depth)) * 270;

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
        <Defs>
          <LinearGradient id="cockpitShade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#0F172A" stopOpacity={0.9} />
            <Stop offset="0.45" stopColor="#0F172A" stopOpacity={0.55} />
            <Stop offset="1" stopColor="#0F172A" stopOpacity={0.92} />
          </LinearGradient>
          <LinearGradient id="rimLight" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#F8FAFC" stopOpacity={0.9} />
            <Stop offset="1" stopColor="#F8FAFC" stopOpacity={0} />
          </LinearGradient>
        </Defs>

        {/* Dark surrounding chrome — the submersible interior shell */}
        <Path
          d={`M0 0 H${width} V${height} H0 Z
             M${cx} ${cy} m-${r} 0 a${r} ${r} 0 1 0 ${r * 2} 0 a${r} ${r} 0 1 0 -${r * 2} 0`}
          fill="url(#cockpitShade)"
          fillRule="evenodd"
        />

        {/* Porthole rim (metal bezel) */}
        <Circle cx={cx} cy={cy} r={r + 6} fill="none" stroke={stroke} strokeWidth={5} />
        <Circle cx={cx} cy={cy} r={r + 2} fill="none" stroke="#334155" strokeWidth={2.5} />
        {/* Six rivets around the bezel */}
        {Array.from({ length: 6 }).map((_, i) => {
          const a = (i / 6) * Math.PI * 2;
          const rx = cx + (r + 8) * Math.cos(a);
          const ry = cy + (r + 8) * Math.sin(a);
          return <Circle key={`riv-${i}`} cx={rx} cy={ry} r={2.6} fill="#94A3B8" stroke={stroke} strokeWidth={1} />;
        })}

        {/* Goggle-reflection glint arc on top-right of the porthole */}
        <Path
          d={`M${cx + r * 0.1} ${cy - r * 0.85}
              Q${cx + r * 0.8} ${cy - r * 0.6} ${cx + r * 0.95} ${cy - r * 0.05}`}
          stroke="url(#rimLight)"
          strokeWidth={6}
          fill="none"
          opacity={0.8}
        />

        {/* Hardhat silhouette — a shadowed dome arcing in from the top */}
        <Path
          d={`M${cx - r * 0.9} ${cy - r * 0.9}
              Q${cx} ${-r * 0.2} ${cx + r * 0.9} ${cy - r * 0.9}`}
          fill="#0F172A"
          opacity={0.78}
        />
        {/* Hardhat chin strap hint on both sides */}
        <Path
          d={`M${cx - r * 0.78} ${cy - r * 0.78}
              Q${cx - r * 0.72} ${cy - r * 0.4} ${cx - r * 0.55} ${cy - r * 0.05}`}
          stroke="#0F172A"
          strokeWidth={3}
          fill="none"
          opacity={0.6}
        />
        <Path
          d={`M${cx + r * 0.78} ${cy - r * 0.78}
              Q${cx + r * 0.72} ${cy - r * 0.4} ${cx + r * 0.55} ${cy - r * 0.05}`}
          stroke="#0F172A"
          strokeWidth={3}
          fill="none"
          opacity={0.6}
        />

        {/* 4-point harness straps crossing the porthole at the bottom */}
        <G opacity={0.55}>
          <Line
            x1={cx - r * 0.95}
            y1={cy + r * 0.2}
            x2={cx + r * 0.4}
            y2={cy + r * 0.95}
            stroke="#1F2937"
            strokeWidth={6}
          />
          <Line
            x1={cx + r * 0.95}
            y1={cy + r * 0.2}
            x2={cx - r * 0.4}
            y2={cy + r * 0.95}
            stroke="#1F2937"
            strokeWidth={6}
          />
          <Circle cx={cx} cy={cy + r * 0.58} r={10} fill="#1F2937" stroke={stroke} strokeWidth={1.5} />
          <Rect x={cx - 4} y={cy + r * 0.58 - 4} width={8} height={8} fill="#F59E0B" />
        </G>

        {/* Dashboard shelf along the bottom — orca + two gauges */}
        <G>
          <Rect
            x={0}
            y={height - 72}
            width={width}
            height={72}
            fill="#0B1220"
            stroke={stroke}
            strokeWidth={2}
          />
          <Line
            x1={0}
            y1={height - 72}
            x2={width}
            y2={height - 72}
            stroke="#334155"
            strokeWidth={1.4}
          />

          {/* Left gauge: THROTTLE */}
          <G transform={`translate(${width * 0.18} ${height - 36})`}>
            <Circle r={24} fill="#1E293B" stroke={stroke} strokeWidth={1.8} />
            <Circle r={20} fill="#0F172A" />
            {/* tick marks */}
            {Array.from({ length: 7 }).map((_, i) => {
              const a = (-135 + (i / 6) * 270) * (Math.PI / 180);
              const x1 = Math.cos(a) * 15;
              const y1 = Math.sin(a) * 15;
              const x2 = Math.cos(a) * 19;
              const y2 = Math.sin(a) * 19;
              return (
                <Line
                  key={`tt-${i}`}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke="#64748B"
                  strokeWidth={1.4}
                />
              );
            })}
            {/* needle */}
            <Line
              x1={0}
              y1={0}
              x2={Math.cos(throttleAngle * (Math.PI / 180)) * 17}
              y2={Math.sin(throttleAngle * (Math.PI / 180)) * 17}
              stroke="#F97316"
              strokeWidth={2.4}
            />
            <Circle r={2.2} fill="#F97316" />
          </G>

          {/* Right gauge: DEPTH (progress through the gut) */}
          <G transform={`translate(${width * 0.82} ${height - 36})`}>
            <Circle r={24} fill="#1E293B" stroke={stroke} strokeWidth={1.8} />
            <Circle r={20} fill="#0F172A" />
            {Array.from({ length: 7 }).map((_, i) => {
              const a = (-135 + (i / 6) * 270) * (Math.PI / 180);
              const x1 = Math.cos(a) * 15;
              const y1 = Math.sin(a) * 15;
              const x2 = Math.cos(a) * 19;
              const y2 = Math.sin(a) * 19;
              return (
                <Line
                  key={`dt-${i}`}
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke="#64748B"
                  strokeWidth={1.4}
                />
              );
            })}
            <Line
              x1={0}
              y1={0}
              x2={Math.cos(depthAngle * (Math.PI / 180)) * 17}
              y2={Math.sin(depthAngle * (Math.PI / 180)) * 17}
              stroke="#22D3EE"
              strokeWidth={2.4}
            />
            <Circle r={2.2} fill="#22D3EE" />
          </G>

          {/* Center: killer whale (orca) mascot model */}
          <G transform={`translate(${cx} ${height - 38})`}>
            <KillerWhale />
          </G>

          {/* Personal touches on the dashboard shelf */}
          {/* Sticky note bottom-left */}
          <Rect
            x={14}
            y={height - 68}
            width={34}
            height={22}
            fill="#FDE68A"
            stroke={stroke}
            strokeWidth={1}
            transform={`rotate(-4 ${14 + 17} ${height - 68 + 11})`}
          />
          {/* MEE pin bottom-right */}
          <Circle
            cx={width - 22}
            cy={height - 58}
            r={6}
            fill="#15803D"
            stroke={stroke}
            strokeWidth={1.4}
          />
        </G>

        {/* Camera jostle vignette — intensifies with jostle */}
        {jostle > 0.15 ? (
          <Rect
            x={0}
            y={0}
            width={width}
            height={height}
            fill="#B91C1C"
            opacity={Math.min(0.22, jostle * 0.3)}
          />
        ) : null}
      </Svg>

      {/* Readout labels (plain Text so screen readers see them) */}
      <View pointerEvents="none" style={[styles.readout, styles.readoutLeft]}>
        <Text style={styles.readoutLabel}>THR</Text>
        <Text style={styles.readoutValue}>
          {Math.round(throttle * 100)}
        </Text>
      </View>
      <View pointerEvents="none" style={[styles.readout, styles.readoutRight]}>
        <Text style={styles.readoutLabel}>DEPTH</Text>
        <Text style={styles.readoutValue}>
          {Math.round(depth * 100)}
        </Text>
      </View>

      {/* Big porthole warning (red, below the hardhat shadow) */}
      {warning ? (
        <View style={styles.warnBanner} pointerEvents="none">
          <Text style={styles.warnBannerText}>{warning}</Text>
        </View>
      ) : null}

      {/* Hull-integrity bar (L4 only). Sits above the dashboard shelf
          so it never fights the orca mascot or gauges for space. */}
      {hullIntegrity !== null ? (
        <View pointerEvents="none" style={styles.hullWrap} testID="innards-hull-bar">
          <View style={styles.hullLabelRow}>
            <Text style={styles.hullLabel}>HULL</Text>
            <Text
              style={[
                styles.hullValue,
                hullIntegrity < 0.25
                  ? styles.hullValueCrit
                  : hullIntegrity < 0.5
                  ? styles.hullValueWarn
                  : null,
              ]}
            >
              {Math.round(hullIntegrity * 100)}%
            </Text>
          </View>
          <View style={styles.hullTrack}>
            <View
              style={[
                styles.hullFill,
                {
                  width: `${Math.max(0, Math.min(1, hullIntegrity)) * 100}%`,
                  backgroundColor:
                    hullIntegrity < 0.25
                      ? "#DC2626"
                      : hullIntegrity < 0.5
                      ? "#F59E0B"
                      : "#22C55E",
                },
              ]}
            />
          </View>
        </View>
      ) : null}

      {/* Secondary meter (L5–L9) — same slot as the hull bar. */}
      {secondary && hullIntegrity === null ? (
        <View pointerEvents="none" style={styles.hullWrap} testID="innards-secondary-bar">
          <View style={styles.hullLabelRow}>
            <Text style={styles.hullLabel}>{secondary.label}</Text>
            <Text style={styles.hullValue}>
              {Math.round(Math.max(0, Math.min(1, secondary.value)) * 100)}%
            </Text>
          </View>
          <View style={styles.hullTrack}>
            <View
              style={[
                styles.hullFill,
                {
                  width: `${Math.max(0, Math.min(1, secondary.value)) * 100}%`,
                  backgroundColor:
                    secondary.tone === "blue"
                      ? "#38BDF8"
                      : secondary.tone === "pink"
                      ? "#F472B6"
                      : secondary.tone === "purple"
                      ? "#A855F7"
                      : secondary.tone === "amber"
                      ? "#F59E0B"
                      : "#22C55E",
                },
              ]}
            />
          </View>
        </View>
      ) : null}
    </View>
  );
}

// Simple pen-sketch killer whale mascot. Faces slightly up and
// right, as if riding the console.
function KillerWhale() {
  return (
    <G>
      {/* Body */}
      <Path
        d="M-30 -2
           Q-20 -14 0 -14
           Q22 -14 30 -2
           Q22 10 0 10
           Q-20 10 -30 -2 Z"
        fill="#0F172A"
        stroke="#F8FAFC"
        strokeWidth={1.4}
      />
      {/* Tail */}
      <Path
        d="M-30 -2
           L-40 -8
           L-38 0
           L-40 8
           Z"
        fill="#0F172A"
        stroke="#F8FAFC"
        strokeWidth={1.2}
      />
      {/* Dorsal fin */}
      <Path d="M-4 -14 L0 -22 L6 -14 Z" fill="#0F172A" stroke="#F8FAFC" strokeWidth={1.2} />
      {/* White belly patch */}
      <Path
        d="M-18 4 Q0 12 20 4 Q10 8 0 8 Q-10 8 -18 4 Z"
        fill="#F8FAFC"
      />
      {/* Eye patch */}
      <Path d="M14 -6 L22 -8 L22 -2 L14 -3 Z" fill="#F8FAFC" />
      <Circle cx={19} cy={-5} r={1} fill="#0F172A" />
    </G>
  );
}

const styles = StyleSheet.create({
  readout: {
    position: "absolute",
    bottom: 76,
    paddingHorizontal: 8,
    paddingVertical: 3,
    backgroundColor: "rgba(15,23,42,0.75)",
    borderRadius: 6,
    minWidth: 42,
    alignItems: "center",
  },
  readoutLeft: { left: 16 },
  readoutRight: { right: 16 },
  readoutLabel: {
    color: "#94A3B8",
    fontSize: 8,
    fontWeight: "800",
    letterSpacing: 1.2,
  },
  readoutValue: {
    color: "#F9FAFB",
    fontSize: 14,
    fontWeight: "900",
    letterSpacing: 0.4,
  },
  warnBanner: {
    position: "absolute",
    top: 44,
    alignSelf: "center",
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "#B91C1C",
  },
  warnBannerText: {
    color: "#FEF2F2",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1,
  },
  hullWrap: {
    position: "absolute",
    left: 70,
    right: 70,
    bottom: 112,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: "rgba(15,23,42,0.88)",
    borderWidth: 1,
    borderColor: "#1F2937",
  },
  hullLabelRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 4,
  },
  hullLabel: {
    color: "#94A3B8",
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1.6,
  },
  hullValue: {
    color: "#BBF7D0",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 0.6,
  },
  hullValueWarn: { color: "#FDE68A" },
  hullValueCrit: { color: "#FCA5A5" },
  hullTrack: {
    height: 6,
    borderRadius: 999,
    backgroundColor: "#0B1220",
    overflow: "hidden",
  },
  hullFill: {
    height: 6,
    borderRadius: 999,
  },
});
