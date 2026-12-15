// Air — Mission Recap card.
// -----------------------------------------------------------------
// Shown on crash / shoot-down / mayday-success. Mirrors the Space
// card shape but with air-specific stats: altitude lows, closest
// wall/ground graze, drones evaded, seconds survived in the swarm.

import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

import { AIR_LEVELS } from "./levels";
import { feel, useFeelOnShow } from "@/src/games/salihub/feel";

export type AirLevelStat = {
  level: number;
  score: number;
  tightestGraze: number | null;  // 0..1, lower is tighter (null if N/A)
  dronesEvaded: number;
  secondsSurvived: number;
  reached: string;
};

export type AirBestMoment = {
  label: string;
  detail: string;
};

export type AirLocalRank = {
  slot: number | null;
  isNewRecord: boolean;
  previousBest: number | null;
};

export type AirRecap = {
  stats: AirLevelStat[];
  moments: AirBestMoment[];
  finalScore: number;
  maxLevel: number;
  rank: AirLocalRank | null;
};

type Props = {
  reason: string | null;
  recap: AirRecap | null;
  fallbackLevel: number;
  fallbackLevelName: string;
  fallbackScore: number;
  viewportH: number;
  onReplay: () => void;
  onExit?: () => void;
};

export default function AirGameOverCard({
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
  const maxH = Math.max(220, Math.floor(viewportH * 0.9));
  const rank = recap?.rank ?? null;

  return (
    <View style={styles.overlay} pointerEvents="box-none">
      <View style={[styles.card, { maxHeight: maxH }]}>
        <ScrollView contentContainerStyle={styles.cardBody} showsVerticalScrollIndicator={false}>
          <Text style={styles.cardKicker}>MISSION DEBRIEF</Text>
          <Text style={styles.cardTitle}>{reason}</Text>

          <View style={styles.statRow}>
            <View style={styles.statCell}>
              <Text style={styles.statLabel}>FINAL SCORE</Text>
              <Text style={styles.statValue}>
                {(recap?.finalScore ?? fallbackScore).toLocaleString()}
              </Text>
            </View>
            <View style={styles.statCell}>
              <Text style={styles.statLabel}>REACHED</Text>
              <Text style={styles.statValue}>
                L{recap?.maxLevel ?? fallbackLevel} ·{" "}
                {recap
                  ? AIR_LEVELS[Math.min(AIR_LEVELS.length, recap.maxLevel) - 1]?.name ?? ""
                  : fallbackLevelName}
              </Text>
            </View>
          </View>

          {rank && rank.slot !== null ? (
            <View style={[styles.rankBadge, rank.isNewRecord ? styles.rankBest : null]}>
              <Text style={styles.rankText}>
                {rank.isNewRecord
                  ? "★ NEW PERSONAL BEST"
                  : `#${rank.slot} on your leaderboard`}
              </Text>
              {rank.previousBest !== null && !rank.isNewRecord ? (
                <Text style={styles.rankMeta}>
                  Best: {rank.previousBest.toLocaleString()}
                </Text>
              ) : null}
            </View>
          ) : null}

          {recap && recap.moments.length > 0 ? (
            <View style={styles.momentsBlock}>
              <Text style={styles.sectionLabel}>BEST MOMENTS</Text>
              {recap.moments.map((m, i) => (
                <View key={`m-${i}`} style={styles.momentRow}>
                  <Text style={styles.momentLabel}>{m.label}</Text>
                  <Text style={styles.momentDetail}>{m.detail}</Text>
                </View>
              ))}
            </View>
          ) : null}

          {recap && recap.stats.length > 0 ? (
            <View style={styles.tableBlock}>
              <Text style={styles.sectionLabel}>LEVEL BREAKDOWN</Text>
              <View style={styles.tableHeadRow}>
                <Text style={[styles.th, { flex: 1 }]}>LEVEL</Text>
                <Text style={styles.th}>SCORE</Text>
                <Text style={styles.th}>DRONES</Text>
                <Text style={styles.th}>TIME</Text>
              </View>
              {recap.stats.map((s) => (
                <View key={`lvl-${s.level}`} style={styles.tableRow}>
                  <Text style={[styles.td, { flex: 1 }]} numberOfLines={1}>
                    L{s.level} · {s.reached}
                  </Text>
                  <Text style={styles.td}>{s.score.toLocaleString()}</Text>
                  <Text style={styles.td}>{s.dronesEvaded}</Text>
                  <Text style={styles.td}>{s.secondsSurvived}s</Text>
                </View>
              ))}
            </View>
          ) : null}

          <View style={styles.btnRow}>
            <TouchableOpacity testID="air-replay" style={styles.replayBtn} onPress={() => { feel("tap"); onReplay(); }}>
              <Text style={styles.replayBtnText}>REPLAY</Text>
            </TouchableOpacity>
            {onExit ? (
              <TouchableOpacity testID="air-exit" style={styles.exitBtn} onPress={() => { feel("tap"); onExit(); }}>
                <Text style={styles.exitBtnText}>EXIT</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(2,6,23,0.6)",
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
    zIndex: 20,
  },
  card: {
    width: "100%",
    maxWidth: 560,
    backgroundColor: "#0F172A",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#1E293B",
    overflow: "hidden",
  },
  cardBody: {
    padding: 18,
    gap: 10,
  },
  cardKicker: {
    color: "#FBBF24",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 2,
  },
  cardTitle: {
    color: "#F9FAFB",
    fontSize: 20,
    fontWeight: "900",
    letterSpacing: -0.4,
  },
  statRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 6,
  },
  statCell: {
    flex: 1,
    backgroundColor: "#1E293B",
    padding: 10,
    borderRadius: 10,
  },
  statLabel: {
    color: "#94A3B8",
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 1.3,
  },
  statValue: {
    color: "#F9FAFB",
    fontSize: 18,
    fontWeight: "900",
    letterSpacing: 0.2,
    marginTop: 2,
  },
  rankBadge: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "#1E293B",
    marginTop: 4,
  },
  rankBest: {
    backgroundColor: "#92400E",
  },
  rankText: {
    color: "#FBBF24",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 0.6,
  },
  rankMeta: {
    color: "#CBD5E1",
    fontSize: 10,
    fontWeight: "700",
  },
  momentsBlock: {
    marginTop: 4,
    gap: 6,
  },
  sectionLabel: {
    color: "#94A3B8",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.6,
  },
  momentRow: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: "#1E293B",
  },
  momentLabel: {
    color: "#F9FAFB",
    fontSize: 12,
    fontWeight: "800",
  },
  momentDetail: {
    color: "#94A3B8",
    fontSize: 11,
    marginTop: 2,
  },
  tableBlock: {
    marginTop: 4,
  },
  tableHeadRow: {
    flexDirection: "row",
    paddingVertical: 4,
    paddingHorizontal: 6,
    borderBottomWidth: 1,
    borderColor: "#1E293B",
  },
  th: {
    width: 64,
    textAlign: "right",
    color: "#94A3B8",
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 1,
  },
  tableRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 6,
    paddingHorizontal: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: "#1E293B",
  },
  td: {
    width: 64,
    textAlign: "right",
    color: "#F9FAFB",
    fontSize: 11,
    fontWeight: "700",
  },
  btnRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 10,
  },
  replayBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 999,
    backgroundColor: "#0369A1",
    alignItems: "center",
    justifyContent: "center",
  },
  replayBtnText: {
    color: "#fff",
    fontWeight: "900",
    letterSpacing: 1.2,
    fontSize: 13,
  },
  exitBtn: {
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 999,
    backgroundColor: "#1E293B",
    alignItems: "center",
    justifyContent: "center",
  },
  exitBtnText: {
    color: "#CBD5E1",
    fontWeight: "900",
    letterSpacing: 1.2,
    fontSize: 13,
  },
});
