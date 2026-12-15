// Land — cockpit interior view.
// -----------------------------------------------------------------
// The driver's POV from inside the F1 landspeed car. Sketched on
// graph paper: gloved hands on the wheel, two gauges (speed + RPM),
// a central lap/warning panel, and three mirrors (left, rear,
// right). Mirrors can be hidden by the game as the race damages
// them (L7: lose one side; L8: lose the other; the rear mirror is
// always kept so the writer can still track aggressors on L9).
//
// When a side mirror is freshly lost (2-lap "adjustment" window),
// the surviving mirrors flicker — simulating the driver re-learning
// how to track rivals without the lost view. See
// `mirrorAdjustActive` in land-canvas.tsx.
//
// Rendered as an absolute-positioned overlay so the game-field
// SVG stays behind (sky/track paper), and the cockpit frames it.

import { StyleSheet, Text, View } from "react-native";
import Svg, {
  Circle,
  G,
  Line,
  Path,
  Rect,
} from "react-native-svg";

import type { MGCControlState } from "@/src/games/mgc/console";

type Props = {
  width: number;
  height: number;
  state: MGCControlState | null;
  speed: number;        // 0..1 (0..top speed)
  rpm: number;          // 0..1
  lap: number;          // current lap (0..21)
  totalLaps: number;
  levelN: number;              // current level number (1..12)
  levelName: string;           // level spec.name
  levelTargetLap: number;      // level spec.endLap (where this level ends)
  bestLapText: string | null;    // "01:14.3" or null
  warning: string | null;
  leftMirror: boolean;
  rightMirror: boolean;
  mirrorAdjustActive: boolean;   // 2-lap grace after a mirror loss
  mirrorFlickerPhase: boolean;   // toggles at ~6Hz when adjust active
  // L10 "Blind" mode. When true, every mirror is hidden and a
  // proximity arc is drawn across the top of the cockpit instead.
  // `proximityBlips` is a fresh snapshot each frame (recomputed in
  // the game loop).
  blindMode?: boolean;
  proximityBlips?: ProximityBlip[];
  // L11 "Grudge" — car damage tier (0..3). 0 = pristine, 1 = light
  // cracks (≥30% dmg), 2 = heavy cracks + warped glass (≥60%), 3 =
  // smoke + heavy cracks + red tint (≥90%, DNF-adjacent). `impactFlashMs`
  // > 0 paints a brief red flash on the viewport. `damagePct` is the
  // raw 0..1 damage for the HUD meter.
  damageTier?: 0 | 1 | 2 | 3;
  damagePct?: number;
  impactFlash?: boolean;
};

// One blip = one nearby rival relative to the player. `angle` is
// radians in a driver-centric frame: 0 = dead ahead, +π/2 = right,
// -π/2 = left, ±π = directly behind. `distance` is 0..1 (0 = right
// on the player, 1 = at the proximity-arc edge). `severity` tints
// the blip: 0 (green/far), 0.5 (amber/closing), 1 (red/imminent).
export type ProximityBlip = {
  id: number;
  angle: number;
  distance: number;
  severity: number;
};

export default function CockpitView({
  width,
  height,
  state,
  speed,
  rpm,
  lap,
  totalLaps,
  levelN,
  levelName,
  levelTargetLap,
  bestLapText,
  warning,
  leftMirror,
  rightMirror,
  mirrorAdjustActive,
  mirrorFlickerPhase,
  blindMode = false,
  proximityBlips = [],
  damageTier = 0,
  damagePct = 0,
  impactFlash = false,
}: Props) {
  // Needle angles: 0 = 7 o'clock (-135°), 1 = 5 o'clock (+135°).
  const speedAngle = -135 + Math.max(0, Math.min(1, speed)) * 270;
  const rpmAngle = -135 + Math.max(0, Math.min(1, rpm)) * 270;
  const bank = state?.bank ?? 0;
  // Steering wheel visibly rotates with the bank bars.
  const wheelRotate = bank * 55;

  // During the mirror-adjust window, surviving mirror dots flicker
  // at ~6Hz (driven by `mirrorFlickerPhase` toggled in the canvas).
  // The glass itself also fades to a dim steel so the writer SEES
  // their situational awareness is degraded.
  const dotOpacity = mirrorAdjustActive && !mirrorFlickerPhase ? 0.15 : 1;
  const glassFill = mirrorAdjustActive ? "#334155" : "#1E293B";

  // Clamp the level target to >= 1 for display (L1 has endLap=0).
  const isWarmup = levelTargetLap <= 0;
  const safeTarget = Math.max(1, levelTargetLap);
  const safeLap = Math.min(lap, safeTarget);

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
        {/* ---- Dashboard cowl (bottom third) ---- */}
        <Path
          d={`M 0 ${height * 0.55} Q ${width * 0.5} ${height * 0.42} ${width} ${height * 0.55} L ${width} ${height} L 0 ${height} Z`}
          fill="#0F172A"
          stroke="#334155"
          strokeWidth={2}
        />
        {/* Graph-paper hint on dash */}
        <G opacity={0.08} stroke="#F8FAFC" strokeWidth={0.5}>
          {Array.from({ length: 10 }).map((_, i) => (
            <Line
              key={`dh-${i}`}
              x1={0}
              y1={height * (0.6 + i * 0.04)}
              x2={width}
              y2={height * (0.6 + i * 0.04)}
            />
          ))}
        </G>

        {/* ---- Left mirror ---- */}
        {blindMode ? null : leftMirror ? (
          <G transform={`translate(${width * 0.06} ${height * 0.08})`}>
            <Rect
              x={0}
              y={0}
              width={60}
              height={34}
              rx={6}
              fill={glassFill}
              stroke="#F3F4F6"
              strokeWidth={2}
            />
            {/* Tiny rival dot inside the mirror */}
            <Circle cx={20} cy={18} r={3} fill="#EF4444" opacity={dotOpacity} />
            <Circle cx={38} cy={14} r={2} fill="#F59E0B" opacity={dotOpacity} />
          </G>
        ) : (
          <G transform={`translate(${width * 0.06} ${height * 0.08})`}>
            {/* Broken mirror stub */}
            <Line x1={0} y1={17} x2={28} y2={17} stroke="#F3F4F6" strokeWidth={2} strokeDasharray="4 3" />
          </G>
        )}

        {/* ---- Right mirror ---- */}
        {blindMode ? null : rightMirror ? (
          <G transform={`translate(${width - width * 0.06 - 60} ${height * 0.08})`}>
            <Rect
              x={0}
              y={0}
              width={60}
              height={34}
              rx={6}
              fill={glassFill}
              stroke="#F3F4F6"
              strokeWidth={2}
            />
            <Circle cx={40} cy={20} r={3} fill="#EF4444" opacity={dotOpacity} />
          </G>
        ) : (
          <G transform={`translate(${width - width * 0.06 - 60} ${height * 0.08})`}>
            <Line x1={0} y1={17} x2={28} y2={17} stroke="#F3F4F6" strokeWidth={2} strokeDasharray="4 3" />
          </G>
        )}

        {/* ---- Central rear-view mirror ---- */}
        {blindMode ? null : (
          <G transform={`translate(${width * 0.5 - 50} ${height * 0.05})`}>
            <Rect
              x={0}
              y={0}
              width={100}
              height={26}
              rx={4}
              fill={glassFill}
              stroke="#F3F4F6"
              strokeWidth={2}
            />
            <Circle cx={40} cy={13} r={3} fill="#EF4444" opacity={dotOpacity} />
            <Circle cx={70} cy={13} r={3} fill="#F59E0B" opacity={dotOpacity} />
          </G>
        )}

        {/* ---- L10 Blind proximity arc (replaces all mirrors) ----
            A curved arc across the top of the cockpit with glowing
            blips representing each nearby rival. `angle` is a
            driver-centric bearing (0 = ahead, +pi/2 = right, etc.);
            we map that to an x along the arc. `distance` grows the
            blip inward (closer rivals sit lower / brighter). */}
        {blindMode ? (
          <G>
            {/* Base arc — thin graphite line across the top. */}
            <Path
              d={`M ${width * 0.12} ${height * 0.22} Q ${width * 0.5} ${height * 0.04} ${width - width * 0.12} ${height * 0.22}`}
              stroke="#4C1D95"
              strokeWidth={2.5}
              fill="none"
              strokeDasharray="3 4"
            />
            {/* Centre tick (dead-ahead marker) */}
            <Line
              x1={width * 0.5}
              y1={height * 0.04}
              x2={width * 0.5}
              y2={height * 0.075}
              stroke="#A78BFA"
              strokeWidth={2}
            />
            {/* Behind-you marker — short dashed arc at the bottom
                of the cockpit edge so the player knows there's a
                rear sector of the arc too. */}
            <Path
              d={`M ${width * 0.16} ${height * 0.25} Q ${width * 0.5} ${height * 0.33} ${width - width * 0.16} ${height * 0.25}`}
              stroke="#7C3AED"
              strokeWidth={1.5}
              fill="none"
              strokeDasharray="2 5"
              opacity={0.55}
            />
            {/* Blips */}
            {proximityBlips.map((b) => {
              // Map angle (-pi..pi) to x along the arc. Front half
              // (angle in [-pi/2, pi/2]) rides the top arc; rear half
              // rides the small bottom marker.
              const isFront = Math.abs(b.angle) <= Math.PI / 2;
              const t = isFront
                ? (b.angle + Math.PI / 2) / Math.PI // 0..1 left→right
                : // rear half: fold so pi→0.5 center-back
                  b.angle > 0
                  ? 1 - (b.angle - Math.PI / 2) / Math.PI
                  : (-b.angle - Math.PI / 2) / Math.PI;
              const xStart = width * 0.12;
              const xEnd = width - width * 0.12;
              const x = xStart + t * (xEnd - xStart);
              const y = isFront
                ? height * 0.22 -
                  Math.sin(Math.PI * t) * (height * 0.18) +
                  // Pull closer blips down toward the player (into
                  // the arc's interior) a little.
                  b.distance * 6
                : height * 0.25 +
                  Math.sin(Math.PI * t) * (height * 0.08) +
                  b.distance * 4;
              const sev = Math.max(0, Math.min(1, b.severity));
              const color =
                sev >= 0.66 ? "#EF4444" : sev >= 0.33 ? "#F59E0B" : "#A78BFA";
              const r = 3 + sev * 4;
              return (
                <G key={b.id}>
                  <Circle
                    cx={x}
                    cy={y}
                    r={r + 2}
                    fill={color}
                    opacity={0.18}
                  />
                  <Circle
                    cx={x}
                    cy={y}
                    r={r}
                    fill={color}
                    opacity={0.55 + sev * 0.4}
                  />
                </G>
              );
            })}
          </G>
        ) : null}

        {/* ---- Speed gauge (left) ---- */}
        <G transform={`translate(${width * 0.18} ${height * 0.72})`}>
          <Circle r={38} fill="#1F2937" stroke="#F3F4F6" strokeWidth={2} />
          <Circle r={32} fill="none" stroke="#38BDF8" strokeWidth={1} strokeDasharray="3 3" />
          {/* needle */}
          <G transform={`rotate(${speedAngle})`}>
            <Line x1={0} y1={0} x2={0} y2={-30} stroke="#EF4444" strokeWidth={3} />
          </G>
          <Circle r={4} fill="#F3F4F6" />
        </G>

        {/* ---- RPM gauge (right) ---- */}
        <G transform={`translate(${width * 0.82} ${height * 0.72})`}>
          <Circle r={38} fill="#1F2937" stroke="#F3F4F6" strokeWidth={2} />
          <Circle r={32} fill="none" stroke="#FBBF24" strokeWidth={1} strokeDasharray="3 3" />
          <G transform={`rotate(${rpmAngle})`}>
            <Line x1={0} y1={0} x2={0} y2={-30} stroke="#FBBF24" strokeWidth={3} />
          </G>
          <Circle r={4} fill="#F3F4F6" />
        </G>

        {/* ---- Steering wheel (centre, rotates with bank) ---- */}
        <G
          transform={`translate(${width * 0.5} ${height * 0.82}) rotate(${wheelRotate})`}
        >
          <Circle r={54} fill="#0F172A" stroke="#F3F4F6" strokeWidth={3} />
          <Circle r={40} fill="#1F2937" stroke="#F3F4F6" strokeWidth={2} />
          {/* Top flattening (F1 style) */}
          <Rect x={-30} y={-54} width={60} height={14} fill="#0F172A" stroke="#F3F4F6" strokeWidth={2} />
          {/* Spokes */}
          <Line x1={-40} y1={0} x2={40} y2={0} stroke="#F3F4F6" strokeWidth={2} />
          <Line x1={0} y1={0} x2={0} y2={40} stroke="#F3F4F6" strokeWidth={2} />
          {/* Centre boss */}
          <Circle r={10} fill="#DC2626" stroke="#F3F4F6" strokeWidth={2} />

          {/* ---- Gloved driver hands at 9 + 3 o'clock ---- */}
          {/* Left hand */}
          <G transform="translate(-40 0)">
            <Rect x={-16} y={-12} width={22} height={24} rx={6} fill="#52525B" stroke="#0F172A" strokeWidth={2} />
            <Line x1={-12} y1={-4} x2={2} y2={-4} stroke="#F8FAFC" strokeWidth={1.5} />
          </G>
          {/* Right hand */}
          <G transform="translate(40 0)">
            <Rect x={-6} y={-12} width={22} height={24} rx={6} fill="#52525B" stroke="#0F172A" strokeWidth={2} />
            <Line x1={-2} y1={-4} x2={12} y2={-4} stroke="#F8FAFC" strokeWidth={1.5} />
          </G>
        </G>

        {/* ---- Goggles / helmet brow at top edge of windshield ---- */}
        <G transform={`translate(${width * 0.5 - 90} ${height * 0.42})`}>
          <Path
            d="M 0 10 Q 90 -8 180 10 L 180 20 Q 90 2 0 20 Z"
            fill="#0F172A"
            opacity={0.65}
          />
          {/* Goggle lenses */}
          <Circle cx={50} cy={16} r={9} fill="#1E293B" stroke="#F8FAFC" strokeWidth={1.5} />
          <Circle cx={130} cy={16} r={9} fill="#1E293B" stroke="#F8FAFC" strokeWidth={1.5} />
          {/* Strap */}
          <Line x1={0} y1={16} x2={-10} y2={16} stroke="#0F172A" strokeWidth={2} />
          <Line x1={180} y1={16} x2={190} y2={16} stroke="#0F172A" strokeWidth={2} />
        </G>

        {/* ---- L11 Grudge damage visuals ---- */}
        {/* Cracks across the top of the viewport. Count grows with
            the damage tier: 0 = none, 1 = 1 fine crack, 2 = 3 cracks,
            3 = 5 thick jagged cracks. Rendered inside the SVG so
            they ride above the sky and under the goggles. */}
        {damageTier >= 1 ? (
          <G opacity={0.8}>
            <Path
              d={`M ${width * 0.12} ${height * 0.08} L ${width * 0.28} ${height * 0.18} L ${width * 0.34} ${height * 0.12} L ${width * 0.42} ${height * 0.26}`}
              stroke="#F8FAFC"
              strokeWidth={1.2}
              fill="none"
            />
            {damageTier >= 2 ? (
              <>
                <Path
                  d={`M ${width * 0.6} ${height * 0.06} L ${width * 0.64} ${height * 0.16} L ${width * 0.58} ${height * 0.22} L ${width * 0.72} ${height * 0.3}`}
                  stroke="#FCA5A5"
                  strokeWidth={1.4}
                  fill="none"
                />
                <Path
                  d={`M ${width * 0.82} ${height * 0.1} L ${width * 0.74} ${height * 0.2} L ${width * 0.88} ${height * 0.3}`}
                  stroke="#F8FAFC"
                  strokeWidth={1.2}
                  fill="none"
                />
              </>
            ) : null}
            {damageTier >= 3 ? (
              <>
                <Path
                  d={`M ${width * 0.2} ${height * 0.22} L ${width * 0.3} ${height * 0.34} L ${width * 0.26} ${height * 0.4}`}
                  stroke="#FECACA"
                  strokeWidth={1.6}
                  fill="none"
                />
                <Path
                  d={`M ${width * 0.5} ${height * 0.14} L ${width * 0.56} ${height * 0.28} L ${width * 0.5} ${height * 0.38}`}
                  stroke="#F8FAFC"
                  strokeWidth={1.4}
                  fill="none"
                />
              </>
            ) : null}
          </G>
        ) : null}

        {/* Smoke silhouette — drifts across the right. Visible from
            tier 2 (damage >= 0.5) so the player SEES the engine lose
            it before the DNF frame at tier 3 covers it with the
            game-over card. */}
        {damageTier >= 2 ? (
          <G opacity={damageTier >= 3 ? 0.65 : 0.45}>
            <Circle cx={width * 0.8} cy={height * 0.3} r={width * 0.11} fill="#0F172A" />
            <Circle cx={width * 0.88} cy={height * 0.22} r={width * 0.08} fill="#1F2937" />
            <Circle cx={width * 0.72} cy={height * 0.36} r={width * 0.07} fill="#111827" />
          </G>
        ) : null}

        {/* Impact flash — a red translucent wash that paints over
            the whole viewport right after a Grudge clip. Fades via
            land-canvas's impactFlashMs decay. */}
        {impactFlash ? (
          <Rect x={0} y={0} width={width} height={height} fill="#DC2626" opacity={0.28} />
        ) : null}
      </Svg>

      {/* ---- Lap / warning read-outs overlaid as RN text ---- */}
      {/* Central lap chip — shows "LAP X / levelTarget" (what matters
          THIS stint) and a smaller "RACE X / 21" below for context.
          The level number + name sit above as a small eyebrow. */}
      <View style={styles.lapChip} testID="land-cockpit-lapchip">
        <Text style={styles.levelEyebrow}>
          L{levelN} · {levelName.toUpperCase()}
        </Text>
        {isWarmup ? (
          <Text style={styles.warmupValue}>WARM-UP</Text>
        ) : (
          <Text style={styles.lapValue}>
            {safeLap}
            <Text style={styles.lapTotal}>/{safeTarget}</Text>
          </Text>
        )}
        <Text style={styles.raceTotal}>RACE {Math.min(lap, totalLaps)}/{totalLaps}</Text>
      </View>
      {bestLapText ? (
        <View style={styles.bestLap}>
          <Text style={styles.bestLapLabel}>BEST LAP</Text>
          <Text style={styles.bestLapValue}>{bestLapText}</Text>
        </View>
      ) : null}
      {/* Mirror-adjust badge — flashes in the top-left while the
          2-lap grace window after a mirror loss is still active.
          Not shown in L10 blind mode (no mirrors to begin with). */}
      {mirrorAdjustActive && !blindMode ? (
        <View style={styles.adjustBadge} testID="land-mirror-adjust-badge">
          <Text style={styles.adjustBadgeText}>BLIND SPOT · ADJUSTING</Text>
        </View>
      ) : null}
      {/* L10 BLIND tag — always-on red/purple eyebrow so the player
          immediately knows the mirrors are gone and the arc is
          the only awareness surface. */}
      {blindMode ? (
        <View style={styles.blindBadge} testID="land-blind-badge">
          <Text style={styles.blindBadgeText}>BLIND · ARC ONLY</Text>
        </View>
      ) : null}
      {/* L11 GRUDGE damage meter — a 3-tier HUD bar showing player
          damage % and the current tier label. Only rendered when
          damagePct > 0 (i.e. a Grudge hit has landed OR the Grudge
          level has been entered). */}
      {damagePct > 0 || levelN === 11 ? (
        <View style={styles.damageBox} testID="land-damage-meter">
          <Text style={styles.damageLabel}>
            {damageTier === 0
              ? "CAR · OK"
              : damageTier === 1
                ? "CAR · CRACKED"
                : damageTier === 2
                  ? "CAR · HEAVY"
                  : "CAR · CRITICAL"}
          </Text>
          <View style={styles.damageTrack}>
            <View
              style={[
                styles.damageFill,
                {
                  width: `${Math.round(Math.max(0, Math.min(1, damagePct)) * 100)}%`,
                  backgroundColor:
                    damageTier === 3
                      ? "#DC2626"
                      : damageTier === 2
                        ? "#F97316"
                        : damageTier === 1
                          ? "#FBBF24"
                          : "#10B981",
                },
              ]}
            />
          </View>
        </View>
      ) : null}
      {warning ? (
        <View style={styles.warn} testID="land-hud-warning">
          <Text style={styles.warnText}>{warning}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  lapChip: {
    position: "absolute",
    top: "6%",
    alignSelf: "center",
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: "rgba(15,23,42,0.85)",
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#F8FAFC",
    minWidth: 128,
    alignItems: "center",
  },
  levelEyebrow: {
    color: "#60A5FA",
    fontSize: 8.5,
    letterSpacing: 1.2,
    fontWeight: "900",
    textAlign: "center",
  },
  lapValue: {
    color: "#F8FAFC",
    fontSize: 18,
    fontWeight: "900",
    letterSpacing: 0.4,
    textAlign: "center",
    marginTop: -1,
  },
  lapTotal: {
    color: "#CBD5E1",
    fontSize: 12,
    fontWeight: "800",
  },
  warmupValue: {
    color: "#FBBF24",
    fontSize: 13,
    fontWeight: "900",
    letterSpacing: 1.3,
    textAlign: "center",
    marginTop: 1,
  },
  raceTotal: {
    color: "#94A3B8",
    fontSize: 8.5,
    fontWeight: "900",
    letterSpacing: 1,
    marginTop: -1,
  },
  bestLap: {
    position: "absolute",
    top: "6%",
    right: 14,
    marginTop: 26,
    paddingHorizontal: 8,
    paddingVertical: 3,
    backgroundColor: "rgba(15,23,42,0.8)",
    borderRadius: 6,
    borderLeftWidth: 2,
    borderLeftColor: "#FBBF24",
  },
  bestLapLabel: {
    color: "#FBBF24",
    fontSize: 8,
    letterSpacing: 1,
    fontWeight: "900",
  },
  bestLapValue: {
    color: "#FEF3C7",
    fontSize: 11,
    fontWeight: "900",
  },
  adjustBadge: {
    position: "absolute",
    top: "6%",
    left: 14,
    paddingHorizontal: 8,
    paddingVertical: 3,
    backgroundColor: "rgba(127,29,29,0.9)",
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#FBBF24",
  },
  adjustBadgeText: {
    color: "#FEF3C7",
    fontSize: 8.5,
    letterSpacing: 1,
    fontWeight: "900",
  },
  blindBadge: {
    position: "absolute",
    top: "6%",
    left: 14,
    paddingHorizontal: 8,
    paddingVertical: 3,
    backgroundColor: "rgba(76,29,149,0.92)",
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#A78BFA",
  },
  blindBadgeText: {
    color: "#FEF3C7",
    fontSize: 8.5,
    letterSpacing: 1.3,
    fontWeight: "900",
  },
  damageBox: {
    position: "absolute",
    bottom: "12%",
    left: 14,
    width: 130,
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: "rgba(15,23,42,0.85)",
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#F8FAFC",
  },
  damageLabel: {
    color: "#F8FAFC",
    fontSize: 8,
    letterSpacing: 1.1,
    fontWeight: "900",
    marginBottom: 3,
  },
  damageTrack: {
    height: 6,
    backgroundColor: "#1F2937",
    borderRadius: 3,
    overflow: "hidden",
  },
  damageFill: {
    height: "100%",
    borderRadius: 3,
  },
  warn: {
    position: "absolute",
    top: "45%",
    alignSelf: "center",
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: "rgba(127,29,29,0.9)",
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: "#FBBF24",
    maxWidth: "75%",
  },
  warnText: {
    color: "#FEF3C7",
    fontSize: 12,
    fontWeight: "900",
    letterSpacing: 0.4,
    textAlign: "center",
  },
});
