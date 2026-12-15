// High Seas — Race Debrief card.
// -----------------------------------------------------------------
// Simplified port of the Land debrief: shows final score, laps,
// best lap, race time, and per-level breakdown. REPLAY wipes the
// hull and relaunches from Harbor Burble.

import { useEffect, useRef, useState } from "react";
import {
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

import { renameRun } from "./highscores";
import { SEA_LEVELS } from "./levels";
import VictoryRibbon from "./victory-ribbon";
import type { HSFinalStanding } from "./high-seas-canvas";
import { feel, useFeelOnShow } from "@/src/games/salihub/feel";

export type SeaLevelStat = {
  level: number;
  score: number;
  lapsInLevel: number;
  bestLapMs: number | null;
  reached: string;
};

export type SeaLocalRank = {
  slot: number | null;
  isNewRecord: boolean;
  previousBest: number | null;
  // Timestamp of the saved run — used as a stable ID so the
  // debrief's "Name this run" input can call renameRun(endedAt, …)
  // once the writer types a title. Absent means the run wasn't
  // persisted (store error) and the input is hidden.
  endedAt?: string;
};

export type SeaEnding =
  | "guided-clean"
  | "guided-battered"
  | "found-clean"
  | "found-battered"
  | "ran-out";

export type SeaRecap = {
  stats: SeaLevelStat[];
  finalScore: number;
  maxLevel: number;
  lapsCompleted: number;
  totalRaceMs: number;
  bestLapMs: number | null;
  rank: SeaLocalRank | null;
  // ---- Added for the podium / fastest-lap breakdown ----
  standings?: HSFinalStanding[];
  buoyHits?: number;
  sevenLapBonuses?: { atLap: number; knots: number }[];
  coordLocked?: boolean;
  // L10/L11/L12 additions
  silentOvertakes?: number;
  hullDamage?: number;
  ending?: SeaEnding | null;
  fuelBonus?: number;
  fuelRemaining?: number;
};

type Props = {
  reason: string | null;
  recap: SeaRecap | null;
  fallbackLevel: number;
  fallbackLevelName: string;
  fallbackScore: number;
  viewportH: number;
  onReplay: () => void;
  onExit?: () => void;
};

export function fmtLap(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return "—";
  const m = Math.floor(ms / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  const t = Math.floor((ms % 1000) / 100);
  return `${m}:${String(s).padStart(2, "0")}.${t}`;
}

function fmtRace(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "—";
  const m = Math.floor(ms / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  return `${m}m ${String(s).padStart(2, "0")}s`;
}

export default function SeaGameOverCard({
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
  // Name-this-run form state. Scoped to the debrief card, which
  // unmounts on replay, so a fresh race starts with an empty draft.
  // We reset whenever the backing endedAt id changes (e.g. a replay
  // produced a new saved run). We also wipe the "saved" pill the
  // moment the writer edits after saving, so the pill never lies
  // about whether the current text is the persisted text.
  const [nameDraft, setNameDraft] = useState("");
  const [nameSavedAt, setNameSavedAt] = useState<string | null>(null);
  const savedForEndedAtRef = useRef<string | null>(null);
  const endedAt = recap?.rank?.endedAt ?? null;
  // Only prompt for a name when the run actually persisted AND the
  // row would be visible to the writer. The SALIHUB leaderboard
  // renders the top 3 only, so a slot-4-to-10 name would never
  // surface anywhere — we skip the input for those runs.
  const canNameRun = !!endedAt && (recap?.rank?.slot ?? 0) > 0 && (recap?.rank?.slot ?? 0) <= 3;
  useEffect(() => {
    if (endedAt !== savedForEndedAtRef.current) {
      setNameDraft("");
      setNameSavedAt(null);
      savedForEndedAtRef.current = endedAt;
    }
  }, [endedAt]);
  const commitName = async () => {
    if (!endedAt) return;
    const ok = await renameRun(endedAt, nameDraft);
    if (ok) setNameSavedAt(new Date().toISOString());
  };
  const onDraftChange = (v: string) => {
    setNameDraft(v);
    // If the writer edits after the last save, drop the pill so
    // they're not told "✓ saved" for text that hasn't been
    // committed yet.
    if (nameSavedAt) setNameSavedAt(null);
  };

  if (!reason) return null;
  const maxCardH = Math.min(viewportH * 0.86, 520);
  return (
    <View style={styles.backdrop} pointerEvents="auto" testID="hs-gameover">
      <View style={[styles.card, { maxHeight: maxCardH }]}>
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollInner}
          showsVerticalScrollIndicator={false}
        >
          <Text style={styles.title}>Race Debrief</Text>
          <Text style={styles.reason}>{reason}</Text>

          {/* Name this run — rendered at the TOP of the scroll area
              (right under the reason line) so it's visible on the
              initial paint of the card, without the writer needing
              to scroll past the stat grids on short viewports
              (844×390 only shows the first ~200px of the scroll). */}
          {canNameRun ? (
            <View style={styles.nameRow} testID="hs-name-run-row">
              <Text style={styles.nameLabel}>NAME THIS RUN</Text>
              <View style={styles.nameInputWrap}>
                <TextInput
                  style={styles.nameInput}
                  placeholder="foggy morning draft…"
                  placeholderTextColor="rgba(148,163,184,0.7)"
                  value={nameDraft}
                  onChangeText={onDraftChange}
                  onBlur={commitName}
                  onSubmitEditing={commitName}
                  maxLength={24}
                  returnKeyType="done"
                  autoCorrect={false}
                  autoCapitalize="none"
                  testID="hs-name-run-input"
                />
                {nameSavedAt ? (
                  <Text style={styles.nameSavedPill} testID="hs-name-run-saved">
                    ✓ saved
                  </Text>
                ) : null}
              </View>
            </View>
          ) : null}

          {recap?.ending ? (
            <View
              style={[
                styles.endingBanner,
                { backgroundColor: endingTint(recap.ending) },
              ]}
            >
              <Text style={styles.endingTitle}>{endingTitle(recap.ending)}</Text>
              <Text style={styles.endingBlurb}>{endingBlurb(recap.ending)}</Text>
            </View>
          ) : null}

          <View style={styles.topRow}>
            <Stat label="SCORE" value={String(recap?.finalScore ?? fallbackScore)} />
            <Stat
              label="LAPS"
              value={`${recap?.lapsCompleted ?? 0}/${SEA_LEVELS[SEA_LEVELS.length - 1].endLap}`}
            />
            <Stat
              label="LEVEL"
              value={`L${recap?.maxLevel ?? fallbackLevel}`}
              sub={recap ? SEA_LEVELS[recap.maxLevel - 1]?.name : fallbackLevelName}
            />
          </View>

          <View style={styles.topRow}>
            <Stat label="BEST LAP" value={fmtLap(recap?.bestLapMs ?? null)} />
            <Stat label="RACE TIME" value={fmtRace(recap?.totalRaceMs ?? 0)} />
          </View>

          {recap?.rank?.isNewRecord &&
          recap.standings?.some((s) => s.isPlayer && s.podiumBonus > 0) ? (
            <VictoryRibbon previousBest={recap.rank.previousBest} />
          ) : recap?.rank?.slot ? (
            <Text style={styles.rank}>Local slot #{recap.rank.slot}</Text>
          ) : null}

          {recap?.standings && recap.standings.length > 0 ? (
            <>
              <Text style={styles.section}>Final standings</Text>
              <View style={styles.standHeadRow}>
                <Text style={styles.standHead}>POS</Text>
                <Text style={[styles.standHead, { flex: 1 }]}>DRIVER</Text>
                <Text style={styles.standHead}>TOTAL</Text>
                <Text style={styles.standHead}>PLC</Text>
                <Text style={styles.standHead}>FL</Text>
              </View>
              {recap.standings.map((s) => (
                <View
                  key={`st-${s.rank}`}
                  style={[
                    styles.standRow,
                    s.isPlayer ? styles.standRowPlayer : null,
                  ]}
                >
                  <Text style={styles.standRank}>{s.rank}</Text>
                  <Text
                    style={[
                      styles.standName,
                      s.isPlayer ? styles.standNamePlayer : null,
                    ]}
                  >
                    {s.name}
                    {s.isPlayer ? " ·" : ""}
                  </Text>
                  <Text style={styles.standTime}>
                    {s.totalRaceMs !== null
                      ? fmtRace(s.totalRaceMs)
                      : `DNF · lap ${typeof s.laps === "number" ? s.laps : "—"}`}
                  </Text>
                  <Text style={styles.standBonus}>
                    {s.podiumBonus > 0 ? `+${s.podiumBonus}` : "—"}
                  </Text>
                  <Text style={styles.standBonus}>
                    {s.fastestLapBonus > 0 ? `+${s.fastestLapBonus} FL` : "—"}
                  </Text>
                </View>
              ))}
            </>
          ) : null}

          {recap?.sevenLapBonuses && recap.sevenLapBonuses.length > 0 ? (
            <>
              <Text style={styles.section}>7-lap speed bonuses</Text>
              {recap.sevenLapBonuses.map((b) => (
                <View key={`7-${b.atLap}`} style={styles.statRow}>
                  <Text style={styles.statRowLevel}>L{b.atLap}</Text>
                  <Text style={styles.statRowName}>
                    Avg {b.knots} knots over 7 laps
                  </Text>
                  <Text style={styles.statRowScore}>+{b.knots}</Text>
                </View>
              ))}
            </>
          ) : null}

          {typeof recap?.buoyHits === "number" && recap.buoyHits > 0 ? (
            <View style={styles.penaltyRow}>
              <Text style={styles.penaltyLabel}>BUOY PENALTIES</Text>
              <Text style={styles.penaltyValue}>
                {recap.buoyHits} × −25 = −{recap.buoyHits * 25}
              </Text>
            </View>
          ) : null}

          {typeof recap?.coordLocked === "boolean" ? (
            <View style={styles.coordRow}>
              <Text style={styles.coordLabel}>HOME COURSE</Text>
              <Text
                style={[
                  styles.coordValue,
                  { color: recap.coordLocked ? "#0F766E" : "#B45309" },
                ]}
              >
                {recap.coordLocked ? "LOCKED" : "NOT LOCKED"}
              </Text>
            </View>
          ) : null}

          {typeof recap?.silentOvertakes === "number" && recap.silentOvertakes > 0 ? (
            <View style={styles.coordRow}>
              <Text style={styles.coordLabel}>SILENT PASSES (L10)</Text>
              <Text style={[styles.coordValue, { color: "#0F766E" }]}>
                {recap.silentOvertakes} × +40 = +{recap.silentOvertakes * 40}
              </Text>
            </View>
          ) : null}

          {typeof recap?.hullDamage === "number" && recap.hullDamage > 0 ? (
            <View style={styles.coordRow}>
              <Text style={styles.coordLabel}>HULL DAMAGE (L11)</Text>
              <Text
                style={[
                  styles.coordValue,
                  { color: recap.hullDamage >= 0.5 ? "#B91C1C" : "#B45309" },
                ]}
              >
                {Math.round(recap.hullDamage * 100)}%
              </Text>
            </View>
          ) : null}

          {typeof recap?.fuelBonus === "number" && recap.fuelBonus > 0 ? (
            <View style={styles.coordRow}>
              <Text style={styles.coordLabel}>FUEL BONUS (L12)</Text>
              <Text style={[styles.coordValue, { color: "#0F766E" }]}>
                {typeof recap.fuelRemaining === "number"
                  ? `${Math.round(recap.fuelRemaining * 100)}% left · `
                  : ""}
                +{recap.fuelBonus}
              </Text>
            </View>
          ) : null}

          {(recap?.stats.length ?? 0) > 0 ? (
            <>
              <Text style={styles.section}>Per-level breakdown</Text>
              {recap!.stats.map((s) => (
                <View key={`lv-${s.level}`} style={styles.statRow}>
                  <Text style={styles.statRowLevel}>L{s.level}</Text>
                  <Text style={styles.statRowName}>{s.reached}</Text>
                  <Text style={styles.statRowScore}>
                    {s.score > 0 ? `+${s.score}` : s.score}
                  </Text>
                </View>
              ))}
            </>
          ) : null}
        </ScrollView>

        <View style={styles.footer}>
          <TouchableOpacity
            style={[styles.btn, styles.btnPrimary]}
            onPress={() => { feel("tap"); onReplay(); }}
            testID="hs-replay"
          >
            <Text style={styles.btnPrimaryText}>REPLAY</Text>
          </TouchableOpacity>
          {onExit ? (
            <TouchableOpacity
              style={[styles.btn, styles.btnGhost]}
              onPress={() => { feel("tap"); onExit(); }}
              testID="hs-exit"
            >
              <Text style={styles.btnGhostText}>EXIT</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
    </View>
  );
}

function Stat({
  label,
  value,
  sub,
}: {
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <View style={styles.statBox}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
      {sub ? <Text style={styles.statSub}>{sub}</Text> : null}
    </View>
  );
}

function endingTitle(e: SeaEnding): string {
  switch (e) {
    case "guided-clean":
      return "HERO'S WELCOME";
    case "guided-battered":
      return "LIMPED HOME";
    case "found-clean":
      return "OWN WAY BACK";
    case "found-battered":
      return "SCRAPED HOME";
    case "ran-out":
      return "RAN DRY";
  }
}
function endingBlurb(e: SeaEnding): string {
  switch (e) {
    case "guided-clean":
      return "Coord-lock + clean hull. The dock crew saw you coming an hour out.";
    case "guided-battered":
      return "Coord-lock saved the route. The hull took every tap. You made it.";
    case "found-clean":
      return "No course lock, no damage. Longer route, taken on your terms.";
    case "found-battered":
      return "No course, bent hull, fumes left. Pure bloody-mindedness.";
    case "ran-out":
      return "Fuel gone mid-channel. Coasted in on reputation alone.";
  }
}
function endingTint(e: SeaEnding): string {
  switch (e) {
    case "guided-clean":
      return "#CCFBF1";
    case "guided-battered":
      return "#FEF3C7";
    case "found-clean":
      return "#E0F2FE";
    case "found-battered":
      return "#FED7AA";
    case "ran-out":
      return "#FECACA";
  }
}

const styles = StyleSheet.create({
  backdrop: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(2,6,23,0.72)",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
    zIndex: 90,
  },
  card: {
    width: "100%",
    maxWidth: 520,
    borderRadius: 16,
    backgroundColor: "#F8FAFC",
    borderWidth: 2,
    borderColor: "#0F766E",
    overflow: "hidden",
  },
  scroll: { flexShrink: 1 },
  scrollInner: { padding: 18, gap: 10 },
  title: {
    fontSize: 20,
    fontWeight: "900",
    color: "#0F172A",
    letterSpacing: -0.4,
  },
  reason: {
    fontSize: 12,
    color: "#334155",
    lineHeight: 16,
    marginBottom: 6,
  },
  topRow: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
  statBox: {
    flex: 1,
    minWidth: 92,
    padding: 10,
    borderRadius: 10,
    backgroundColor: "#CCFBF1",
    borderWidth: 1,
    borderColor: "#0F766E",
  },
  statLabel: {
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1.1,
    color: "#0F766E",
  },
  statValue: {
    fontSize: 16,
    fontWeight: "900",
    color: "#0F172A",
    marginTop: 2,
  },
  statSub: {
    fontSize: 10,
    color: "#334155",
    marginTop: 2,
  },
  record: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: "#FBBF24",
    borderRadius: 999,
    alignSelf: "flex-start",
  },
  // ---- Name this run -----
  nameRow: {
    marginTop: 10,
    marginBottom: 2,
    gap: 4,
  },
  nameLabel: {
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.1,
    color: "#475569",
  },
  nameInputWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  nameInput: {
    flex: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 8,
    backgroundColor: "#F8FAFC",
    color: "#0F172A",
    fontSize: 13,
    fontWeight: "600",
  },
  nameSavedPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: "#DCFCE7",
    color: "#166534",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 0.5,
    borderRadius: 6,
    overflow: "hidden",
  },
  recordText: {
    color: "#78350F",
    fontWeight: "900",
    letterSpacing: 1,
    fontSize: 11,
  },
  rank: {
    fontSize: 11,
    color: "#64748B",
    fontWeight: "800",
  },
  section: {
    marginTop: 6,
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1,
    color: "#0F766E",
  },
  statRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#CBD5E1",
  },
  statRowLevel: {
    width: 26,
    fontSize: 11,
    fontWeight: "900",
    color: "#0F766E",
  },
  statRowName: {
    flex: 1,
    fontSize: 11,
    color: "#334155",
    fontWeight: "700",
  },
  statRowScore: {
    fontSize: 11,
    fontWeight: "900",
    color: "#0F172A",
  },
  footer: {
    flexDirection: "row",
    gap: 10,
    padding: 12,
    backgroundColor: "#E2E8F0",
  },
  btn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 44,
  },
  btnPrimary: { backgroundColor: "#0F766E" },
  btnPrimaryText: {
    color: "#F0FDFA",
    fontWeight: "900",
    letterSpacing: 1.3,
    fontSize: 12,
  },
  btnGhost: {
    backgroundColor: "transparent",
    borderWidth: 1.5,
    borderColor: "#0F766E",
  },
  btnGhostText: {
    color: "#0F766E",
    fontWeight: "900",
    letterSpacing: 1.3,
    fontSize: 12,
  },
  standRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 5,
    paddingHorizontal: 6,
    borderRadius: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#CBD5E1",
  },
  standRowPlayer: {
    backgroundColor: "#ECFEFF",
  },
  standRank: {
    width: 20,
    fontSize: 12,
    fontWeight: "900",
    color: "#0F766E",
    textAlign: "center",
  },
  standName: {
    flex: 1,
    fontSize: 11,
    fontWeight: "800",
    color: "#1E293B",
  },
  standNamePlayer: {
    color: "#0F766E",
  },
  standTime: {
    width: 70,
    fontSize: 10,
    fontWeight: "700",
    color: "#334155",
    textAlign: "right",
  },
  standBonus: {
    minWidth: 42,
    fontSize: 10,
    fontWeight: "900",
    color: "#065F46",
    textAlign: "right",
  },
  standHeadRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 6,
    paddingTop: 2,
    opacity: 0.7,
  },
  standHead: {
    fontSize: 8,
    letterSpacing: 1,
    fontWeight: "900",
    color: "#64748B",
    textAlign: "right",
    minWidth: 42,
  },
  penaltyRow: {
    marginTop: 4,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 8,
    borderRadius: 8,
    backgroundColor: "#FEF2F2",
    borderWidth: 1,
    borderColor: "#FCA5A5",
  },
  penaltyLabel: {
    fontSize: 10,
    letterSpacing: 1,
    fontWeight: "900",
    color: "#991B1B",
  },
  penaltyValue: {
    fontSize: 12,
    fontWeight: "900",
    color: "#7F1D1D",
  },
  coordRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: "#F1F5F9",
  },
  coordLabel: {
    fontSize: 10,
    letterSpacing: 1,
    fontWeight: "900",
    color: "#475569",
  },
  coordValue: {
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 0.8,
  },
  endingBanner: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: "#0F172A",
    gap: 4,
  },
  endingTitle: {
    fontSize: 13,
    fontWeight: "900",
    letterSpacing: 1.6,
    color: "#0F172A",
  },
  endingBlurb: {
    fontSize: 11,
    color: "#1E293B",
    lineHeight: 15,
    fontWeight: "600",
  },
});
