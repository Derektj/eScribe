// Innards — Expedition Debrief card.
// -----------------------------------------------------------------
// Mirrors the Land debrief shape so writers get a consistent end-
// of-run moment across every SALIHUB game. For Phase A we focus on
// the two playable levels (L1 plate scene + L2 esophagus) and show
// a soft "Expedition paused" message for the levels still in the
// designer's notebook.

import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { feel, useFeelOnShow } from "@/src/games/salihub/feel";

export type InnardsLocalRank = {
  slot: number | null;
  isNewRecord: boolean;
  previousBest: number | null;
};

export type InnardsRecap = {
  finalScore: number;
  maxLevel: number;
  maxLevelName: string;
  beaconDropped: boolean;
  photosTaken: number;
  totalMs: number;
  rank: InnardsLocalRank | null;
  // The reason the expedition ended — "Expedition paused.", the
  // hero died, etc.
  outcome: "paused" | "fail" | "win";
};

type Props = {
  reason: string | null;
  recap: InnardsRecap | null;
  fallbackLevel: number;
  fallbackLevelName: string;
  fallbackScore: number;
  viewportH: number;
  onReplay: () => void;
  onInstantRematch?: () => void;
  onExit?: () => void;
};

function fmtMs(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "0:00";
  const m = Math.floor(ms / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export default function InnardsGameOverCard({
  reason,
  recap,
  fallbackLevel,
  fallbackLevelName,
  fallbackScore,
  viewportH,
  onReplay,
  onInstantRematch,
  onExit,
}: Props) {
  useFeelOnShow(!!reason, "alert");
  if (!reason) return null;
  const maxH = Math.max(220, Math.floor(viewportH * 0.92));
  const compact = viewportH < 440;
  const rank = recap?.rank ?? null;
  const rematch = onInstantRematch ?? onReplay;
  const outcome = recap?.outcome ?? "paused";

  const accent =
    outcome === "win"
      ? "#15803D"
      : outcome === "fail"
      ? "#B91C1C"
      : "#B45309";

  return (
    <View style={styles.overlay} pointerEvents="box-none">
      <View style={[styles.card, { maxHeight: maxH }]} testID="innards-gameover-card">
        <ScrollView
          contentContainerStyle={[
            styles.cardBody,
            compact ? styles.cardBodyCompact : null,
          ]}
          showsVerticalScrollIndicator={false}
        >
          {compact ? null : (
            <Text style={[styles.cardKicker, { color: accent }]}>EXPEDITION DEBRIEF</Text>
          )}
          <Text style={[styles.cardTitle, compact ? styles.cardTitleCompact : null]}>
            {reason}
          </Text>

          <View style={styles.statRow}>
            <View style={styles.statCell}>
              <Text style={styles.statLabel}>SCORE</Text>
              <Text style={styles.statValue}>
                {(recap?.finalScore ?? fallbackScore).toLocaleString()}
              </Text>
            </View>
            <View style={styles.statCell}>
              <Text style={styles.statLabel}>REACHED</Text>
              <Text style={styles.statValue} numberOfLines={1}>
                L{recap?.maxLevel ?? fallbackLevel} ·{" "}
                {recap?.maxLevelName ?? fallbackLevelName}
              </Text>
            </View>
          </View>

          <View style={styles.statRow}>
            <View style={styles.statCell}>
              <Text style={styles.statLabel}>BEACON</Text>
              <Text style={styles.statValue}>
                {recap?.beaconDropped ? "DROPPED" : "—"}
              </Text>
            </View>
            <View style={styles.statCell}>
              <Text style={styles.statLabel}>PHOTOS</Text>
              <Text style={styles.statValue}>{recap?.photosTaken ?? 0}</Text>
            </View>
            <View style={styles.statCell}>
              <Text style={styles.statLabel}>TIME</Text>
              <Text style={styles.statValue}>{fmtMs(recap?.totalMs ?? 0)}</Text>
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

          {/* Phase C completion note — only shown when the writer
              paused mid-expedition (ran out of time, pressed exit,
              etc.). Victory / failure endings get their own message
              in `reason`. */}
          {outcome === "paused" ? (
            <View style={styles.phaseNote}>
              <Text style={styles.phaseNoteLabel}>EXPEDITION</Text>
              <Text style={styles.phaseNoteBody}>
                Nine levels unlocked: plate → esophagus → stomach →
                pressure hull → bile ledge → flush → boundary stab →
                tsunami crest → immune siege or worm&apos;s grace.
                Push deeper on your next dive.
              </Text>
            </View>
          ) : null}
        </ScrollView>

        {/* Sticky footer — single row keeps all three buttons
            visible on short landscape viewports. */}
        <View style={styles.footer}>
          <TouchableOpacity
            style={[styles.rematchBtn, { backgroundColor: accent }]}
            onPress={() => { feel("tap"); rematch(); }}
            testID="innards-gameover-rematch"
            accessibilityLabel="Instant rematch"
          >
            <Text style={styles.rematchBtnText}>⟳ REMATCH</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.secondaryBtn}
            onPress={() => { feel("tap"); onReplay(); }}
            testID="innards-gameover-replay"
            accessibilityLabel="Replay"
          >
            <Text style={styles.secondaryBtnText}>REPLAY</Text>
          </TouchableOpacity>
          {onExit ? (
            <TouchableOpacity
              style={styles.secondaryBtn}
              onPress={() => { feel("tap"); onExit(); }}
              testID="innards-gameover-exit"
              accessibilityLabel="Exit expedition"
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
  cardTitleCompact: { fontSize: 15, letterSpacing: -0.3 },
  statRow: { flexDirection: "row", gap: 10, marginTop: 4 },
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
    fontSize: 15,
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
    marginTop: 2,
  },
  rankBest: { backgroundColor: "#166534" },
  rankText: {
    color: "#BBF7D0",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 0.6,
  },
  rankMeta: { color: "#CBD5E1", fontSize: 10, fontWeight: "700" },
  phaseNote: {
    marginTop: 4,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: "#1E293B",
    gap: 2,
  },
  phaseNoteLabel: {
    color: "#FDE68A",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.4,
  },
  phaseNoteBody: {
    color: "#E2E8F0",
    fontSize: 11,
    lineHeight: 16,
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
});
