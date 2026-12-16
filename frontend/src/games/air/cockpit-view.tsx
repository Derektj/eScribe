// Air — interior cockpit POV.
// -----------------------------------------------------------------
// This is the *default* play-surface chrome: writer sees the world
// through the canopy, with instruments framing the SVG game field
// at the top (horizon / HSI) and the dashboard panel at the
// bottom. The dashboard carries personal touches:
//   • Small model of a vintage airship sitting on the glare shield.
//   • A "coffee ring" smudge near the throttle quadrant.
//   • A sticker-style "N-MEE" tail-number decal above the ADI.
//
// The horizon tape, airspeed, altitude, and rudder trim indicators
// are driven live from MGCControlState props so the panel actually
// responds to the writer's inputs. Everything renders in SVG for
// web + native parity and offline-first.

import {
  Defs,
  Ellipse,
  G,
  LinearGradient,
  Line,
  Polygon,
  Rect,
  Stop,
  Svg,
  Text as SvgText,
  Circle,
} from "react-native-svg";
import { View, StyleSheet, Text } from "react-native";

import type { MGCControlState } from "@/src/games/mgc/console";

export type CockpitViewProps = {
  width: number;
  height: number;
  state: MGCControlState | null;
  // 0..1 — airspeed as a fraction of max cruise.
  airspeed: number;
  // 0..1 — altitude as a fraction of service ceiling.
  altitude: number;
  // Heading indicator, 0..360 degrees. Computed by the canvas from
  // integrated bank (rudder yaw).
  heading: number;
  // Warning banner text (empty = hidden).
  warning?: string | null;
  // Children render BELOW the dashboard instruments (the actual
  // SVG game world) and ABOVE the canopy frame. We composite the
  // instrument overlay on top using absolute positioning.
};

// Dashboard height as a fraction of total height — kept narrow so
// the pilot still sees most of the game field through the glass.
const PANEL_FRAC = 0.32;

export default function CockpitView({
  width,
  height,
  state,
  airspeed,
  altitude,
  heading,
  warning,
}: CockpitViewProps) {
  const panelH = Math.round(height * PANEL_FRAC);
  const horizonY = (state?.pitch ?? 0) * 30; // px of pitch offset
  const bankDeg = (state?.bank ?? 0) * 30;   // rudder trim visual

  return (
    <View
      pointerEvents="none"
      style={[styles.wrap, { width, height }]}
    >
      {/* Canopy frame — thin rim around the viewport */}
      <View style={[styles.canopyFrame, { width, height }]} />

      {/* Top strip — tiny HUD row along the canopy top */}
      <View style={styles.topStrip}>
        <Text style={styles.stripText}>
          SPD {Math.round(airspeed * 420)} kt   ·   ALT {Math.round(altitude * 38000)} ft   ·   HDG {Math.round(heading).toString().padStart(3, "0")}°
        </Text>
      </View>

      {/* Warning banner — shown mid-screen when active */}
      {warning ? (
        <View style={styles.warnBanner}>
          <Text style={styles.warnBannerText}>{warning}</Text>
        </View>
      ) : null}

      {/* Dashboard panel — sits at the bottom of the canopy view */}
      <View
        style={[
          styles.panel,
          { width, height: panelH, bottom: 0 },
        ]}
      >
        <Svg width={width} height={panelH} viewBox={`0 0 ${width} ${panelH}`}>
          <Defs>
            <LinearGradient id="panelGrad" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#1F2937" />
              <Stop offset="1" stopColor="#0B1120" />
            </LinearGradient>
            <LinearGradient id="adiSky" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#38BDF8" />
              <Stop offset="1" stopColor="#0369A1" />
            </LinearGradient>
            <LinearGradient id="adiGround" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#B45309" />
              <Stop offset="1" stopColor="#78350F" />
            </LinearGradient>
          </Defs>

          {/* Panel face */}
          <Rect
            x={0}
            y={0}
            width={width}
            height={panelH}
            fill="url(#panelGrad)"
          />
          {/* Glare shield top edge */}
          <Rect
            x={0}
            y={0}
            width={width}
            height={6}
            fill="#0B0F1A"
          />

          {/* Vintage airship model on the glare shield — left side */}
          <G>
            <Ellipse cx={34} cy={14} rx={18} ry={5} fill="#E5E7EB" />
            <Rect x={26} y={16} width={16} height={3} rx={1} fill="#9CA3AF" />
            <Line x1={34} y1={20} x2={34} y2={24} stroke="#9CA3AF" strokeWidth={0.8} />
            <Rect x={30} y={24} width={8} height={2.5} rx={0.6} fill="#CBD5E1" />
            <SvgText
              x={62}
              y={18}
              fill="#64748B"
              fontSize={7}
              fontWeight="700"
              letterSpacing={0.6}
            >
              N-MEE
            </SvgText>
          </G>

          {/* Coffee ring smudge near throttle quadrant — right side */}
          <G opacity={0.55}>
            <Circle
              cx={width - 46}
              cy={16}
              r={9}
              stroke="#78350F"
              strokeWidth={1}
              fill="none"
            />
            <Circle
              cx={width - 46}
              cy={16}
              r={6}
              stroke="#92400E"
              strokeWidth={0.6}
              fill="none"
            />
          </G>

          {/* ADI — attitude director indicator, centre */}
          <ADI
            cx={width / 2}
            cy={panelH / 2 + 8}
            r={Math.min(panelH / 2 - 10, 46)}
            pitchOffset={horizonY}
            bankDeg={bankDeg}
          />

          {/* Airspeed tape — left of ADI */}
          <Tape
            x={width / 2 - 92}
            y={panelH / 2 - 26}
            w={30}
            h={56}
            label="KTS"
            value={Math.round(airspeed * 420)}
          />

          {/* Altitude tape — right of ADI */}
          <Tape
            x={width / 2 + 62}
            y={panelH / 2 - 26}
            w={30}
            h={56}
            label="FT"
            value={Math.round(altitude * 38000)}
          />

          {/* Rudder trim indicator — bottom centre */}
          <G>
            <Rect
              x={width / 2 - 36}
              y={panelH - 14}
              width={72}
              height={6}
              rx={3}
              fill="#111827"
              stroke="#334155"
              strokeWidth={0.5}
            />
            <Rect
              x={width / 2 - 2 + bankDeg * 1.1}
              y={panelH - 15}
              width={4}
              height={8}
              rx={1}
              fill="#FBBF24"
            />
            <SvgText
              x={width / 2}
              y={panelH - 18}
              textAnchor="middle"
              fill="#64748B"
              fontSize={6.5}
              fontWeight="700"
              letterSpacing={0.8}
            >
              RUDDER
            </SvgText>
          </G>

          {/* Left label — PITCH on a plate */}
          <PanelLabel x={10} y={panelH - 28} label="PITCH" />
          {/* Right label — THROTTLE */}
          <PanelLabel x={width - 60} y={panelH - 28} label="THROTTLE" />
        </Svg>
      </View>
    </View>
  );
}

// -------- helpers ------------------------------------------------- //

function ADI({
  cx,
  cy,
  r,
  pitchOffset,
  bankDeg,
}: {
  cx: number;
  cy: number;
  r: number;
  pitchOffset: number;
  bankDeg: number;
}) {
  // ADI ball — rotate the sky/ground split around centre by bankDeg
  // and shift vertically by pitchOffset.
  return (
    <G>
      {/* Outer bezel */}
      <Circle cx={cx} cy={cy} r={r + 3} fill="#0B0F1A" />
      <Circle cx={cx} cy={cy} r={r} fill="#0B0F1A" stroke="#334155" strokeWidth={1} />
      {/* Inner ball (clipped visually by the bezel ring by sitting
          under the mask ring). We draw the two halves as rectangles
          and skip actual clipping to keep RN-SVG happy on web. */}
      <G transform={`rotate(${bankDeg} ${cx} ${cy}) translate(0 ${pitchOffset})`}>
        <Rect x={cx - r} y={cy - r} width={r * 2} height={r} fill="url(#adiSky)" />
        <Rect x={cx - r} y={cy} width={r * 2} height={r} fill="url(#adiGround)" />
        <Line
          x1={cx - r}
          y1={cy}
          x2={cx + r}
          y2={cy}
          stroke="#FEF3C7"
          strokeWidth={1.4}
        />
      </G>
      {/* Mask off everything outside the circle with a ring of body
          colour so the rotated rect doesn't bleed. */}
      <Circle
        cx={cx}
        cy={cy}
        r={r + 2}
        fill="none"
        stroke="#0B0F1A"
        strokeWidth={6}
      />
      {/* Fixed pointer — the plane silhouette on the ball */}
      <Polygon
        points={`${cx - 10},${cy} ${cx - 2},${cy - 2} ${cx},${cy - 6} ${cx + 2},${cy - 2} ${cx + 10},${cy} ${cx},${cy + 2}`}
        fill="#FBBF24"
        stroke="#92400E"
        strokeWidth={0.6}
      />
    </G>
  );
}

function Tape({
  x,
  y,
  w,
  h,
  label,
  value,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
  value: number;
}) {
  return (
    <G>
      <Rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx={2}
        fill="#0B0F1A"
        stroke="#334155"
        strokeWidth={0.6}
      />
      <SvgText
        x={x + w / 2}
        y={y + 11}
        textAnchor="middle"
        fill="#64748B"
        fontSize={6.4}
        fontWeight="700"
        letterSpacing={1.2}
      >
        {label}
      </SvgText>
      <SvgText
        x={x + w / 2}
        y={y + h / 2 + 6}
        textAnchor="middle"
        fill="#F9FAFB"
        fontSize={14}
        fontWeight="900"
        letterSpacing={0.4}
      >
        {value}
      </SvgText>
    </G>
  );
}

function PanelLabel({ x, y, label }: { x: number; y: number; label: string }) {
  return (
    <G>
      <Rect x={x} y={y} width={50} height={14} rx={2} fill="#111827" stroke="#1F2937" strokeWidth={0.6} />
      <SvgText
        x={x + 25}
        y={y + 9.5}
        textAnchor="middle"
        fill="#9CA3AF"
        fontSize={7.4}
        fontWeight="800"
        letterSpacing={1.2}
      >
        {label}
      </SvgText>
    </G>
  );
}

const styles = StyleSheet.create({
  wrap: {
    ...StyleSheet.absoluteFill,
  },
  canopyFrame: {
    position: "absolute",
    top: 0,
    left: 0,
    borderWidth: 3,
    borderColor: "rgba(15,23,42,0.55)",
    borderRadius: 14,
  },
  topStrip: {
    position: "absolute",
    top: 6,
    alignSelf: "center",
    paddingHorizontal: 10,
    paddingVertical: 2,
    backgroundColor: "rgba(15,23,42,0.6)",
    borderRadius: 6,
  },
  stripText: {
    color: "#FBBF24",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1,
  },
  warnBanner: {
    position: "absolute",
    top: "32%",
    alignSelf: "center",
    paddingHorizontal: 14,
    paddingVertical: 6,
    backgroundColor: "#DC2626",
    borderRadius: 8,
  },
  warnBannerText: {
    color: "#fff",
    fontWeight: "900",
    letterSpacing: 1.5,
    fontSize: 12,
  },
  panel: {
    position: "absolute",
    left: 0,
  },
});
