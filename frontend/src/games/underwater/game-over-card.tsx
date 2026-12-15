// Underwater — Game-over debrief card.
// -----------------------------------------------------------------
// Mirrors High Seas' debrief shape: shows per-level breakdown, final
// score, best stretch time, and the local ranking slot. Adds a chip
// for whether the writer locked the mothership beacon on L2 —
// that's the "fatal error trigger" the brief said would come due.

import Feather from "@react-native-vector-icons/feather";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";

import { colors } from "@/src/theme";
import { feel, useFeelOnShow } from "@/src/games/salihub/feel";

export type UWLevelStat = {
  level: number;
  score: number;
  beatsInLevel: number;
  reached: string;
};

export type UWLocalRank = {
  slot: number | null;
  isNewRecord: boolean;
  previousBest: number | null;
};

export type UWRecap = {
  stats: UWLevelStat[];
  finalScore: number;
  maxLevel: number;
  beatsCompleted: number;
  totalDiveMs: number;
  beaconLocked: boolean;
  rank: UWLocalRank | null;
};

export function fmtTime(ms: number): string {
  if (!ms || !Number.isFinite(ms)) return "—";
  const secs = ms / 1000;
  if (secs < 10) return `${secs.toFixed(2)}s`;
  if (secs < 60) return `${secs.toFixed(1)}s`;
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

type Props = {
  reason: string | null;
  recap: UWRecap | null;
  fallbackLevel: number;
  fallbackLevelName: string;
  fallbackScore: number;
  viewportH: number;
  onReplay: () => void;
  onExit: () => void;
};

export default function UWGameOverCard({
  reason,
  recap,
  fallbackLevel,
  fallbackLevelName,
  fallbackScore,
  viewportH,
  onReplay,
  onExit,
}: Props) {
  useFeelOnShow(!!reason, "alert");
  if (!reason) return null;

  const usingRecap = recap !== null;
  const score = usingRecap ? recap.finalScore : fallbackScore;
  const maxLevel = usingRecap ? recap.maxLevel : fallbackLevel;
  const beats = usingRecap ? recap.beatsCompleted : 0;
  // Pick the deepest-reached level's display name — prefer the recap
  // entry for `maxLevel` and fall back to `fallbackLevelName` so the
  // header never ends with a dangling " · ".
  const reachedName =
    (usingRecap
      ? recap.stats.find((s) => s.level === maxLevel)?.reached
      : null) ?? fallbackLevelName;

  return (
    <View
      style={[
        styles.overlay,
        { maxHeight: Math.max(240, viewportH - 40) },
      ]}
      pointerEvents="box-none"
    >
      <View style={styles.card} pointerEvents="auto">
        <View style={styles.headerRow}>
          <Feather name="life-buoy" size={16} color="#BAE6FD" />
          <Text style={styles.headerText}>MISSION DEBRIEF</Text>
          <Text style={styles.headerLevel}>
            L{maxLevel} · {reachedName}
          </Text>
        </View>

        <Text style={styles.reasonText}>{reason}</Text>

        <View style={styles.scoreRow}>
          <View style={styles.scoreChip}>
            <Text style={styles.scoreLabel}>FINAL SCORE</Text>
            <Text style={styles.scoreValue}>
              {score.toLocaleString()}
            </Text>
          </View>
          <View style={styles.scoreChip}>
            <Text style={styles.scoreLabel}>BEATS</Text>
            <Text style={styles.scoreValue}>{beats} / 21</Text>
          </View>
          <View style={styles.scoreChip}>
            <Text style={styles.scoreLabel}>DIVE TIME</Text>
            <Text style={styles.scoreValue}>
              {usingRecap ? fmtTime(recap.totalDiveMs) : "—"}
            </Text>
          </View>
        </View>

        {usingRecap ? (
          <View style={styles.beaconChipRow}>
            <Feather
              name={recap.beaconLocked ? "navigation" : "alert-triangle"}
              size={12}
              color={recap.beaconLocked ? "#86EFAC" : "#FCA5A5"}
            />
            <Text
              style={[
                styles.beaconChipText,
                { color: recap.beaconLocked ? "#86EFAC" : "#FCA5A5" },
              ]}
            >
              {recap.beaconLocked
                ? "Mothership beacon locked at L2"
                : "Beacon never locked — fatal error trigger armed"}
            </Text>
          </View>
        ) : null}

        {usingRecap && recap.stats.length > 0 ? (
          <View style={styles.statsBlock}>
            <Text style={styles.statsHeader}>PER-LEVEL</Text>
            {recap.stats.map((s) => (
              <View key={s.level} style={styles.statRow}>
                <Text style={styles.statLevel}>L{s.level}</Text>
                <Text style={styles.statName} numberOfLines={1}>
                  {s.reached}
                </Text>
                <Text style={styles.statBeats}>{s.beatsInLevel}×</Text>
                <Text style={styles.statScore}>
                  {s.score.toLocaleString()}
                </Text>
              </View>
            ))}
          </View>
        ) : null}

        {usingRecap && recap.rank ? (
          <View style={styles.rankChip}>
            <Feather
              name={recap.rank.isNewRecord ? "star" : "award"}
              size={12}
              color={recap.rank.isNewRecord ? "#FBBF24" : "#BAE6FD"}
            />
            <Text style={styles.rankText}>
              {recap.rank.isNewRecord
                ? "New personal best"
                : recap.rank.slot
                  ? `Slot #${recap.rank.slot} local`
                  : "Not top-10 local"}
              {recap.rank.previousBest !== null &&
              recap.rank.previousBest > 0
                ? `  ·  prev ${recap.rank.previousBest.toLocaleString()}`
                : ""}
            </Text>
          </View>
        ) : null}

        <View style={styles.actionRow}>
          <TouchableOpacity
            style={[styles.btn, styles.btnPrimary]}
            onPress={() => { feel("tap"); onReplay(); }}
            testID="uw-replay"
          >
            <Feather name="rotate-ccw" size={14} color="#0F172A" />
            <Text style={styles.btnPrimaryText}>Dive again</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.btn, styles.btnGhost]}
            onPress={() => { feel("tap"); onExit(); }}
            testID="uw-exit"
          >
            <Feather name="log-out" size={14} color="#BAE6FD" />
            <Text style={styles.btnGhostText}>Surface</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(2,6,23,0.72)",
    padding: 18,
    zIndex: 40,
  },
  card: {
    width: "100%",
    maxWidth: 420,
    backgroundColor: "#0F172A",
    borderRadius: 18,
    padding: 18,
    gap: 10,
    borderWidth: 1,
    borderColor: "rgba(59,130,246,0.4)",
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  headerText: {
    color: "#BAE6FD",
    fontSize: 12,
    fontWeight: "900",
    letterSpacing: 1.6,
  },
  headerLevel: {
    marginLeft: "auto",
    color: colors.muted,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1,
  },
  reasonText: {
    color: "#F8FAFC",
    fontSize: 14,
    lineHeight: 20,
  },
  scoreRow: {
    flexDirection: "row",
    gap: 8,
  },
  scoreChip: {
    flex: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: "rgba(30,58,138,0.35)",
    borderWidth: 1,
    borderColor: "rgba(59,130,246,0.35)",
  },
  scoreLabel: {
    color: "#BAE6FD",
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1.3,
  },
  scoreValue: {
    color: "#F8FAFC",
    fontSize: 16,
    fontWeight: "900",
    letterSpacing: 0.3,
    marginTop: 2,
  },
  beaconChipRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: "rgba(15,23,42,0.55)",
    borderWidth: 1,
    borderColor: "rgba(100,116,139,0.35)",
  },
  beaconChipText: {
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.4,
  },
  statsBlock: {
    marginTop: 4,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: "rgba(59,130,246,0.15)",
  },
  statsHeader: {
    color: "#BAE6FD",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.4,
    marginBottom: 6,
  },
  statRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 2,
  },
  statLevel: {
    color: "#60A5FA",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 0.5,
    width: 22,
  },
  statName: {
    color: "#CBD5F5",
    fontSize: 11,
    flex: 1,
  },
  statBeats: {
    color: "#60A5FA",
    fontSize: 10,
    fontWeight: "800",
  },
  statScore: {
    color: "#F8FAFC",
    fontSize: 12,
    fontWeight: "900",
    minWidth: 48,
    textAlign: "right",
  },
  rankChip: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: "rgba(59,130,246,0.2)",
    borderWidth: 1,
    borderColor: "rgba(59,130,246,0.4)",
  },
  rankText: {
    color: "#F8FAFC",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.3,
  },
  actionRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 4,
  },
  btn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    borderRadius: 999,
  },
  btnPrimary: {
    backgroundColor: "#BAE6FD",
  },
  btnPrimaryText: {
    color: "#0F172A",
    fontSize: 13,
    fontWeight: "900",
    letterSpacing: 0.3,
  },
  btnGhost: {
    borderWidth: 1,
    borderColor: "rgba(186,230,253,0.45)",
  },
  btnGhostText: {
    color: "#BAE6FD",
    fontSize: 13,
    fontWeight: "900",
    letterSpacing: 0.3,
  },
});
