// Land — Race Debrief card.
// -----------------------------------------------------------------
// Mirror of the Air mission-debrief card, tuned for the Land race:
// shows total laps completed, best lap, total race time, final
// score, per-level breakdown, and the writer's local rank. "Replay"
// resets the race from Lap 0 (prep lane).

import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

import { LAND_LEVELS, segmentFinalLap } from "./levels";
import type { ChampionshipEntrant } from "./championship";
import ConfettiBurst from "./confetti-burst";
import { feel, useFeelOnShow } from "@/src/games/salihub/feel";

export type LandLevelStat = {
  level: number;
  score: number;
  lapsInLevel: number;
  bestLapMs: number | null;
  reached: string;
};

export type LandBestMoment = {
  label: string;
  detail: string;
};

export type LandLocalRank = {
  slot: number | null;
  isNewRecord: boolean;
  previousBest: number | null;
};

export type LandRecap = {
  stats: LandLevelStat[];
  moments: LandBestMoment[];
  finalScore: number;
  maxLevel: number;
  lapsCompleted: number;
  totalRaceMs: number;
  bestLapMs: number | null;
  rank: LandLocalRank | null;
};

type Props = {
  reason: string | null;
  recap: LandRecap | null;
  fallbackLevel: number;
  fallbackLevelName: string;
  fallbackScore: number;
  viewportH: number;
  onReplay: () => void;
  onInstantRematch?: () => void;
  onExit?: () => void;
  // Elite-tier handoff. When the main race (L1-L9) has just been
  // finished and the next segment (L10 Blind, L11 Grudge, L12
  // Championship) is available, pass a label + handler. The card
  // then shows a prominent "ENTER BLIND" (or similar) primary CTA
  // instead of the REMATCH button.
  eliteNext?: {
    label: string;      // e.g. "ENTER BLIND"
    detail?: string;    // small line under the CTA, e.g. "21-lap sprint · no mirrors"
    onPress: () => void;
  };
  // L12 Championship debrief — final standings table across the
  // three Elite races. When provided (and reason starts with
  // "Chequered flag" on L12) the card renders a sorted standings
  // block with points, so the player sees the final table even
  // after the live overlay is dismissed on game over.
  championshipStandings?: ChampionshipEntrant[] | null;
  isChampionshipFinal?: boolean;
};

export function fmtLap(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return "—";
  const m = Math.floor(ms / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  const t = Math.floor((ms % 1000) / 100);
  return `${m}:${String(s).padStart(2, "0")}.${t}`;
}

export default function LandGameOverCard({
  reason,
  recap,
  fallbackLevel,
  fallbackLevelName,
  fallbackScore,
  viewportH,
  onReplay,
  onInstantRematch,
  onExit,
  eliteNext,
  championshipStandings,
  isChampionshipFinal,
}: Props) {
  useFeelOnShow(!!reason, "alert");
  if (!reason) return null;
  // Cap the card height so the sticky footer (INSTANT REMATCH / REPLAY /
  // EXIT) is always visible in landscape (844x390) without scrolling.
  const maxH = Math.max(220, Math.floor(viewportH * 0.92));
  // Short-screen mode: on landscape phones (viewport height ~390) the
  // full level-breakdown table + rank badge + moments won't fit even
  // after scrolling without pushing the sticky footer out. Below 440
  // px of viewport, trim to the hero stats and top moments and let
  // the per-level breakdown collapse (iter 42).
  const compact = viewportH < 440;
  const rank = recap?.rank ?? null;
  const rematch = onInstantRematch ?? onReplay;
  const trimmedMoments = compact
    ? (recap?.moments ?? []).slice(0, 2)
    : (recap?.moments ?? []);
  // Championship win — confetti only when the player wins L12 as
  // champion (reason contains "CHAMPION"). Non-winning L12 finishes
  // get the standings table but skip the confetti.
  const showConfetti =
    !!isChampionshipFinal && !!reason && reason.includes("CHAMPION");

  return (
    <View style={styles.overlay} pointerEvents="box-none">
      <View style={[styles.card, { maxHeight: maxH }]} testID="land-gameover-card">
        {showConfetti ? (
          <ConfettiBurst width={560} height={Math.max(220, maxH)} />
        ) : null}
        <ScrollView
          contentContainerStyle={[
            styles.cardBody,
            compact ? styles.cardBodyCompact : null,
          ]}
          showsVerticalScrollIndicator={false}
        >
          {compact ? null : (
            <Text style={styles.cardKicker}>RACE DEBRIEF</Text>
          )}
          <Text style={[styles.cardTitle, compact ? styles.cardTitleCompact : null]}>
            {reason}
          </Text>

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
                  ? LAND_LEVELS[Math.min(LAND_LEVELS.length, recap.maxLevel) - 1]?.name ?? ""
                  : fallbackLevelName}
              </Text>
            </View>
          </View>

          {/* L12 Championship — final standings block. Shown at the top
              on L12 chequered-flag so the title moment is visible
              without scrolling on landscape (844x390). Sorted by points
              (ties broken by L12 then L10 position); player row amber. */}
          {isChampionshipFinal && championshipStandings && championshipStandings.length > 0 ? (
            <View
              style={styles.standingsBlock}
              testID="land-gameover-standings"
            >
              <Text style={styles.sectionLabel}>FINAL STANDINGS</Text>
              <View style={styles.standingsHead}>
                <Text style={[styles.standingsTh, styles.standingsPosCol]}>#</Text>
                <Text style={[styles.standingsTh, { flex: 1, textAlign: "left" }]}>DRIVER</Text>
                <Text style={[styles.standingsTh, styles.standingsRaceCol]}>L10</Text>
                <Text style={[styles.standingsTh, styles.standingsRaceCol]}>L11</Text>
                <Text style={[styles.standingsTh, styles.standingsRaceCol]}>L12</Text>
                <Text style={[styles.standingsTh, styles.standingsPtsCol]}>PTS</Text>
              </View>
              {championshipStandings.map((e, i) => {
                const isPlayer = e.id === "PLAYER";
                return (
                  <View
                    key={e.id}
                    style={[styles.standingsRow, isPlayer ? styles.standingsRowPlayer : null]}
                  >
                    <Text style={[styles.standingsTd, styles.standingsPosCol, isPlayer ? styles.standingsTdPlayer : null]}>
                      {i + 1}
                    </Text>
                    <Text
                      style={[styles.standingsTd, { flex: 1, textAlign: "left" }, isPlayer ? styles.standingsTdPlayer : null]}
                      numberOfLines={1}
                    >
                      {e.name}
                    </Text>
                    <Text style={[styles.standingsTd, styles.standingsRaceCol, isPlayer ? styles.standingsTdPlayer : null]}>
                      {e.positions.L10 ? `P${e.positions.L10}` : "—"}
                    </Text>
                    <Text style={[styles.standingsTd, styles.standingsRaceCol, isPlayer ? styles.standingsTdPlayer : null]}>
                      {e.positions.L11 ? `P${e.positions.L11}` : "—"}
                    </Text>
                    <Text style={[styles.standingsTd, styles.standingsRaceCol, isPlayer ? styles.standingsTdPlayer : null]}>
                      {e.positions.L12 ? `P${e.positions.L12}` : "—"}
                    </Text>
                    <Text style={[styles.standingsPts, isPlayer ? styles.standingsTdPlayer : null]}>
                      {e.points}
                    </Text>
                  </View>
                );
              })}
            </View>
          ) : null}

          <View style={styles.statRow}>
            <View style={styles.statCell}>
              <Text style={styles.statLabel}>LAPS</Text>
              <Text style={styles.statValue}>
                {recap?.lapsCompleted ?? 0} / {segmentFinalLap(recap?.maxLevel ?? fallbackLevel)}
              </Text>
            </View>
            <View style={styles.statCell}>
              <Text style={styles.statLabel}>BEST LAP</Text>
              <Text style={styles.statValue}>{fmtLap(recap?.bestLapMs ?? null)}</Text>
            </View>
            <View style={styles.statCell}>
              <Text style={styles.statLabel}>TOTAL</Text>
              <Text style={styles.statValue}>{fmtLap(recap?.totalRaceMs ?? 0)}</Text>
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

          {recap && trimmedMoments.length > 0 && !compact ? (
            <View style={styles.momentsBlock}>
              <Text style={styles.sectionLabel}>BEST MOMENTS</Text>
              {trimmedMoments.map((m, i) => (
                <View key={`m-${i}`} style={styles.momentRow}>
                  <Text style={styles.momentLabel}>{m.label}</Text>
                  <Text style={styles.momentDetail}>{m.detail}</Text>
                </View>
              ))}
            </View>
          ) : null}

          {/* Compact mode: inline a one-line summary of the top moment
              so the writer still sees a highlight without pushing
              the rank badge or footer out of view (iter 42). */}
          {recap && trimmedMoments.length > 0 && compact ? (
            <View style={styles.momentStrip}>
              <Text style={styles.momentStripLabel}>★</Text>
              <Text style={styles.momentStripText} numberOfLines={1}>
                {trimmedMoments[0].label} · {trimmedMoments[0].detail}
              </Text>
            </View>
          ) : null}

          {recap && recap.stats.length > 0 && !compact ? (
            <View style={styles.tableBlock}>
              <Text style={styles.sectionLabel}>LEVEL BREAKDOWN</Text>
              <View style={styles.tableHeadRow}>
                <Text style={[styles.th, { flex: 1 }]}>LEVEL</Text>
                <Text style={styles.th}>SCORE</Text>
                <Text style={styles.th}>LAPS</Text>
                <Text style={styles.th}>BEST</Text>
              </View>
              {recap.stats.map((s) => (
                <View key={`lvl-${s.level}`} style={styles.tableRow}>
                  <Text style={[styles.td, { flex: 1 }]} numberOfLines={1}>
                    L{s.level} · {s.reached}
                  </Text>
                  <Text style={styles.td}>{s.score.toLocaleString()}</Text>
                  <Text style={styles.td}>{s.lapsInLevel}</Text>
                  <Text style={styles.td}>{fmtLap(s.bestLapMs)}</Text>
                </View>
              ))}
            </View>
          ) : null}
        </ScrollView>

        {/* Sticky footer — always visible, no scroll required.
            A single row keeps vertical real estate for stats + moments
            on short landscape viewports (iter 42). When elite tier is
            unlocked, the primary CTA becomes "ENTER BLIND" (or
            similar) and REMATCH drops to secondary. */}
        <View style={styles.footer}>
          {eliteNext ? (
            <TouchableOpacity
              style={styles.eliteBtn}
              onPress={() => { feel("commit"); eliteNext.onPress(); }}
              testID="land-gameover-elite-next"
              accessibilityLabel={eliteNext.label}
            >
              <Text style={styles.eliteBtnText}>{eliteNext.label} ▸</Text>
              {eliteNext.detail ? (
                <Text style={styles.eliteBtnDetail}>{eliteNext.detail}</Text>
              ) : null}
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              style={styles.rematchBtn}
              onPress={() => { feel("tap"); rematch(); }}
              testID="land-gameover-rematch"
              accessibilityLabel="Instant rematch"
            >
              <Text style={styles.rematchBtnText}>⟳ REMATCH</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity
            style={styles.secondaryBtn}
            onPress={() => { feel("tap"); onReplay(); }}
            testID="land-gameover-replay"
            accessibilityLabel="Replay"
          >
            <Text style={styles.secondaryBtnText}>REPLAY</Text>
          </TouchableOpacity>
          {onExit ? (
            <TouchableOpacity
              style={styles.secondaryBtn}
              onPress={() => { feel("tap"); onExit(); }}
              testID="land-gameover-exit"
              accessibilityLabel="Exit race"
            >
              <Text style={styles.secondaryBtnText}>EXIT</Text>
            </TouchableOpacity>
          ) : null}
        </View>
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
    flexShrink: 1,
  },
  cardBody: { padding: 16, paddingBottom: 12, gap: 8 },
  cardBodyCompact: { padding: 12, paddingBottom: 8, gap: 6 },
  cardKicker: {
    color: "#15803D",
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
  cardTitleCompact: {
    fontSize: 15,
    letterSpacing: -0.3,
  },
  momentStrip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 4,
    paddingHorizontal: 8,
    backgroundColor: "#1E293B",
    borderRadius: 8,
    marginTop: 2,
  },
  momentStripLabel: {
    color: "#FDE68A",
    fontSize: 11,
    fontWeight: "900",
  },
  momentStripText: {
    color: "#F9FAFB",
    fontSize: 11,
    fontWeight: "700",
    flexShrink: 1,
  },
  statRow: { flexDirection: "row", gap: 10, marginTop: 6 },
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
    fontSize: 16,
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
  rankBest: { backgroundColor: "#166534" },
  rankText: {
    color: "#BBF7D0",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 0.6,
  },
  rankMeta: { color: "#CBD5E1", fontSize: 10, fontWeight: "700" },
  momentsBlock: { marginTop: 4, gap: 6 },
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
  momentLabel: { color: "#F9FAFB", fontSize: 12, fontWeight: "800" },
  momentDetail: { color: "#94A3B8", fontSize: 11, marginTop: 2 },
  tableBlock: { marginTop: 4 },
  tableHeadRow: {
    flexDirection: "row",
    paddingVertical: 4,
    paddingHorizontal: 6,
    borderBottomWidth: 1,
    borderColor: "#1E293B",
  },
  th: {
    width: 56,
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
    width: 56,
    textAlign: "right",
    color: "#F9FAFB",
    fontSize: 10,
    fontWeight: "700",
  },
  standingsBlock: {
    marginTop: 8,
    padding: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#F59E0B",
    backgroundColor: "rgba(245,158,11,0.08)",
    gap: 2,
  },
  standingsHead: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 4,
    paddingHorizontal: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: "#F59E0B",
  },
  standingsTh: {
    color: "#F59E0B",
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 0.8,
    textAlign: "right",
  },
  standingsRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 5,
    paddingHorizontal: 4,
    borderRadius: 6,
  },
  standingsRowPlayer: {
    backgroundColor: "rgba(245,158,11,0.22)",
  },
  standingsTd: {
    color: "#CBD5E1",
    fontSize: 11,
    fontWeight: "700",
    textAlign: "right",
  },
  standingsTdPlayer: {
    color: "#FDE68A",
    fontWeight: "900",
  },
  standingsPts: {
    width: 40,
    color: "#F59E0B",
    fontSize: 12,
    fontWeight: "900",
    textAlign: "right",
  },
  standingsPosCol: {
    width: 22,
    paddingRight: 6,
    textAlign: "left",
  },
  standingsRaceCol: {
    width: 36,
    textAlign: "right",
  },
  standingsPtsCol: {
    width: 40,
    textAlign: "right",
  },
  footer: {
    flexDirection: "row",
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 10,
    gap: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: "#1E293B",
    backgroundColor: "#0B1220",
    alignItems: "stretch",
  },
  rematchBtn: {
    flex: 1.4,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: "#15803D",
    alignItems: "center",
    justifyContent: "center",
    minHeight: 44,
  },
  rematchBtnText: {
    color: "#F0FDF4",
    fontWeight: "900",
    letterSpacing: 1.1,
    fontSize: 13,
  },
  footerRow: { flexDirection: "row", gap: 8 },
  secondaryBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: "#1E293B",
    alignItems: "center",
    justifyContent: "center",
    minHeight: 44,
  },
  secondaryBtnText: {
    color: "#CBD5E1",
    fontWeight: "900",
    letterSpacing: 1.2,
    fontSize: 12,
  },
  eliteBtn: {
    flex: 1.8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 999,
    backgroundColor: "#7C3AED",
    borderWidth: 1.5,
    borderColor: "#FBBF24",
    alignItems: "center",
    justifyContent: "center",
    minHeight: 44,
  },
  eliteBtnText: {
    color: "#FEF3C7",
    fontWeight: "900",
    letterSpacing: 1.3,
    fontSize: 13,
  },
  eliteBtnDetail: {
    color: "#E9D5FF",
    fontWeight: "700",
    letterSpacing: 0.4,
    fontSize: 9,
    marginTop: 2,
    textAlign: "center",
  },
});
