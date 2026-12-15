// ----------------------------------------------------------------- //
// Mission Replay (Game Over) card                                   //
// ----------------------------------------------------------------- //
// Extracted from space-canvas.tsx so the canvas file can focus on
// the game loop, physics, and scripted mechanics. The card is
// purely presentational: it receives the finished run as `recap`,
// the failure reason as `reason`, and two callbacks for REPLAY /
// EXIT buttons. All measurements adapt to the available viewport
// height so the card never grows past the screen on landscape.

import React from "react";
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

import { LEVELS } from "./levels";

// --- Shared types -------------------------------------------------- //

// Per-level statistics kept across the whole run so the card can
// show one row per level. Mirrors the shape used inside the canvas.
export type LevelStat = {
  level: number;
  score: number;
  livesLost: number;
  o2Low: boolean;
  o2Incidents: number;
  creaturesShaken: number;
  inkCollected: number;
  reached: string;
};

// "Best moment" one-liner surfaced above the per-level table.
export type BestMoment = {
  label: string;
  detail: string;
};

// Rank payload resolved from the local AsyncStorage leaderboard.
export type LocalRank = {
  slot: number | null;
  isNewRecord: boolean;
  previousBest: number | null;
};

// Full recap payload produced by `triggerGameOver` in space-canvas.
export type Recap = {
  stats: LevelStat[];
  moments: BestMoment[];
  finalScore: number;
  maxLevel: number;
  rank: LocalRank | null;
};

// --- Component ----------------------------------------------------- //

type Props = {
  // The failure reason text ("Crossed the event horizon.", etc.) —
  // when null the card is not rendered.
  reason: string | null;
  // Latest recap snapshot. Null until triggerGameOver finishes
  // computing its payload.
  recap: Recap | null;
  // Fallback level + spec used before `recap` is ready so the card
  // never shows "Level undefined · undefined".
  fallbackLevel: number;
  fallbackLevelName: string;
  // Fallback score used before `recap.finalScore` is ready.
  fallbackScore: number;
  // Height of the parent so we can clamp the card height on
  // landscape (card maxes out at 90% of viewport).
  viewportH: number;
  // Button handlers.
  onReplay: () => void;
  onExit?: () => void;
};

export default function GameOverCard({
  reason,
  recap,
  fallbackLevel,
  fallbackLevelName,
  fallbackScore,
  viewportH,
  onReplay,
  onExit,
}: Props) {
  if (!reason) return null;

  const shownLevel = recap?.maxLevel ?? fallbackLevel;
  const shownLevelName =
    (recap?.maxLevel ? LEVELS[(recap.maxLevel ?? 1) - 1]?.name : undefined) ??
    fallbackLevelName;
  const shownScore = recap?.finalScore ?? fallbackScore;

  return (
    <View style={styles.gameOver} pointerEvents="box-none">
      <View style={[styles.gameOverCard, { maxHeight: viewportH * 0.9 }]}>
        <ScrollView
          style={{ alignSelf: "stretch" }}
          contentContainerStyle={styles.gameOverCardContent}
          showsVerticalScrollIndicator={false}
        >
          <Text style={styles.gameOverTitle}>MISSION REPLAY</Text>
          <Text style={styles.gameOverSub}>
            Level {shownLevel} · {shownLevelName}
          </Text>
          <Text style={styles.gameOverReason}>{reason}</Text>

          {/* Final score block — padded so the badge has a seat. */}
          <View style={styles.scoreRow}>
            <Text style={styles.gameOverScore}>SCORE {shownScore}</Text>
            {recap?.rank?.isNewRecord ? (
              <View style={styles.newHighBadge}>
                <Text style={styles.newHighBadgeText}>NEW HIGH</Text>
              </View>
            ) : null}
          </View>

          {/* Leaderboard slot — only once storage has answered. */}
          {recap?.rank && !recap.rank.isNewRecord && recap.rank.slot ? (
            <Text style={styles.rankLine}>
              Ranked #{recap.rank.slot} locally
              {recap.rank.previousBest != null
                ? ` · best ${recap.rank.previousBest}`
                : ""}
            </Text>
          ) : null}
          {recap?.rank?.isNewRecord ? (
            <Text style={styles.rankLine}>
              You beat
              {recap.rank.previousBest != null
                ? ` the previous best of ${recap.rank.previousBest}.`
                : " a blank board — first run on record."}
            </Text>
          ) : null}

          {/* Best moments — up to 4 lines. */}
          {recap && recap.moments.length > 0 ? (
            <View style={styles.momentsBox}>
              {recap.moments.map((m, i) => (
                <View key={`${m.label}-${i}`} style={styles.momentRow}>
                  <Text style={styles.momentLabel}>{m.label}</Text>
                  <Text style={styles.momentDetail}>{m.detail}</Text>
                </View>
              ))}
            </View>
          ) : null}

          {/* Per-level table — flattened into the outer scroll so
              gesture handling stays simple on native. */}
          {recap && recap.stats.length > 0 ? (
            <View style={styles.statsBox}>
              <View style={styles.statsHeaderRow}>
                <Text style={[styles.statsHeader, styles.colLvl]}>LVL</Text>
                <Text style={[styles.statsHeader, styles.colName]}>NAME</Text>
                <Text style={[styles.statsHeader, styles.colScore]}>
                  SCORE
                </Text>
                <Text style={[styles.statsHeader, styles.colFlags]}>FLAGS</Text>
              </View>
              {recap.stats.map((s) => {
                const lvlName = LEVELS[s.level - 1]?.name ?? "—";
                return (
                  <View key={s.level} style={styles.statsRow}>
                    <Text style={[styles.statsCell, styles.colLvl]}>
                      L{s.level}
                    </Text>
                    <Text
                      style={[styles.statsCell, styles.colName]}
                      numberOfLines={1}
                    >
                      {lvlName}
                    </Text>
                    <Text style={[styles.statsCell, styles.colScore]}>
                      {s.score}
                    </Text>
                    <Text
                      style={[styles.statsCell, styles.colFlags]}
                      numberOfLines={1}
                    >
                      {s.o2Incidents > 0
                        ? `O₂×${s.o2Incidents}`
                        : s.o2Low
                        ? "O₂!"
                        : ""}
                      {s.livesLost > 0 ? ` ♥-${s.livesLost}` : ""}
                    </Text>
                  </View>
                );
              })}
            </View>
          ) : null}

          <View style={styles.btnRow}>
            <TouchableOpacity
              onPress={onReplay}
              style={styles.replayBtn}
              testID="space-replay"
            >
              <Text style={styles.replayText}>REPLAY</Text>
            </TouchableOpacity>
            {onExit ? (
              <TouchableOpacity
                onPress={onExit}
                style={styles.exitBtn}
                testID="space-exit"
              >
                <Text style={styles.exitText}>EXIT</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        </ScrollView>
      </View>
    </View>
  );
}

// --- Styles -------------------------------------------------------- //

const styles = StyleSheet.create({
  gameOver: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(5,0,23,0.6)",
  },
  gameOverCard: {
    paddingHorizontal: 0,
    paddingVertical: 0,
    backgroundColor: "#1A0944",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#7C3AED",
    minWidth: 260,
    maxWidth: 360,
    width: "92%",
    overflow: "hidden",
  },
  gameOverCardContent: {
    paddingHorizontal: 20,
    paddingVertical: 18,
    alignItems: "center",
    gap: 4,
  },
  gameOverTitle: {
    color: "#F5E9FF",
    fontSize: 22,
    fontWeight: "900",
    letterSpacing: 1.2,
  },
  gameOverSub: {
    color: "#C4B5FD",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.2,
  },
  gameOverReason: {
    color: "#FCA5A5",
    fontSize: 12,
    marginTop: 4,
    textAlign: "center",
  },
  gameOverScore: {
    color: "#FDE68A",
    fontSize: 14,
    fontWeight: "900",
    letterSpacing: 1.4,
    marginVertical: 8,
    textAlign: "center",
  },
  scoreRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 6,
    marginBottom: 2,
    flexWrap: "wrap",
    justifyContent: "center",
  },
  newHighBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    backgroundColor: "#FACC15",
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#B45309",
  },
  newHighBadgeText: {
    color: "#452210",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.6,
  },
  rankLine: {
    color: "#C4B5FD",
    fontSize: 11,
    fontWeight: "700",
    textAlign: "center",
    marginBottom: 6,
  },
  momentsBox: {
    width: "100%",
    marginTop: 6,
    marginBottom: 6,
    gap: 3,
  },
  momentRow: {
    // Stacked label-on-top / detail-below layout. Long elite labels
    // like "HOME COORDS · LOCKED" used to crowd the detail column
    // and wrap awkwardly; stacking gives every moment room to
    // breathe without touching the detail string.
    flexDirection: "column",
    alignItems: "stretch",
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: "rgba(124,58,237,0.18)",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "rgba(167,139,250,0.35)",
    gap: 2,
  },
  momentLabel: {
    color: "#A7F3D0",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.1,
  },
  momentDetail: {
    color: "#F5E9FF",
    fontSize: 11,
    fontWeight: "700",
    textAlign: "left",
  },
  statsBox: {
    width: "100%",
    marginTop: 4,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: "rgba(124,58,237,0.45)",
    borderRadius: 10,
    overflow: "hidden",
    backgroundColor: "rgba(0,0,0,0.3)",
  },
  statsHeaderRow: {
    flexDirection: "row",
    paddingHorizontal: 8,
    paddingVertical: 5,
    backgroundColor: "rgba(124,58,237,0.35)",
  },
  statsHeader: {
    color: "#F5E9FF",
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1.1,
  },
  statsRow: {
    flexDirection: "row",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(167,139,250,0.25)",
  },
  statsCell: {
    color: "#E9D5FF",
    fontSize: 11,
    fontWeight: "700",
  },
  colLvl: { width: 28 },
  colName: { flex: 1 },
  colScore: { width: 54, textAlign: "right" },
  colFlags: { width: 72, textAlign: "right" },
  btnRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 4,
    justifyContent: "center",
  },
  replayBtn: {
    paddingHorizontal: 22,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: "#F97316",
  },
  replayText: {
    color: "#fff",
    fontWeight: "900",
    letterSpacing: 1.4,
    fontSize: 12,
  },
  exitBtn: {
    paddingHorizontal: 22,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: "transparent",
    borderWidth: 1,
    borderColor: "#A78BFA",
  },
  exitText: {
    color: "#E9D5FF",
    fontWeight: "900",
    letterSpacing: 1.4,
    fontSize: 12,
  },
});
