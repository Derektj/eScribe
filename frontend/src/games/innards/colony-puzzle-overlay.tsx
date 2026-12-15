// Innards L10 Path B — Forensic Replay quiz overlay.
// -----------------------------------------------------------------
// Rendered on top of <ColonyScene mode="forensic"> when the player
// enters L10 after an L9a Immune Siege. The writer must reconstruct
// what killed them by picking the correct cause from 3 cards.
//
// Flow:
//   Q1 (0..  shiftAt)  — evidence from BEFORE immune shift
//   Immune shift notice (1.4s)
//   Q2 (shiftAt+..end) — evidence set is swapped / hazards flipped
//
// Correct answers award points; wrong answers add a penalty + a
// telemetry mark. After the last question, calls onComplete with
// a summary (correct count, total).

import { useCallback, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { TelemetryRun } from "./telemetry";
import { feel } from "@/src/games/salihub/feel";

export type ForensicResult = {
  correct: number;
  total: number;
};

type Props = {
  telemetry: TelemetryRun | null;
  shifted: boolean; // mirrors colony-scene's immune shift flag
  onAnswer: (correct: boolean) => void;
  onComplete: (result: ForensicResult) => void;
};

type Question = {
  prompt: string;
  options: { id: string; label: string; correct: boolean }[];
};

export default function ColonyPuzzleOverlay({
  telemetry,
  shifted,
  onAnswer,
  onComplete,
}: Props) {
  const questions = useMemo(
    () => buildQuestions(telemetry, shifted),
    // Intentionally exclude `shifted` so the options don't reshuffle
    // at the immune-shift moment — that caused a mis-tap window.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [telemetry],
  );
  const [idx, setIdx] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [result, setResult] = useState<ForensicResult>({ correct: 0, total: 0 });

  const current = questions[Math.min(idx, questions.length - 1)];

  const onPick = useCallback(
    (optId: string) => {
      if (picked !== null) return;
      const opt = current.options.find((o) => o.id === optId);
      if (!opt) return;
      setPicked(optId);
      const nextResult: ForensicResult = {
        correct: result.correct + (opt.correct ? 1 : 0),
        total: result.total + 1,
      };
      setResult(nextResult);
      onAnswer(opt.correct);

      // Advance after a short "reveal" delay. On the last question
      // call onComplete.
      setTimeout(() => {
        if (idx + 1 >= questions.length) {
          onComplete(nextResult);
        } else {
          setIdx((n) => n + 1);
          setPicked(null);
        }
      }, 1200);
    },
    [current, idx, onAnswer, onComplete, picked, questions.length, result],
  );

  if (!current) return null;

  return (
    <View style={styles.overlay} pointerEvents="box-none">
      <View style={styles.card} pointerEvents="auto" testID="innards-forensic-card">
        <Text style={styles.kicker}>
          FORENSIC · Q{idx + 1} / {questions.length}
          {shifted ? " · IMMUNE SHIFT" : ""}
        </Text>
        <Text style={styles.prompt}>{current.prompt}</Text>
        <View style={styles.optionList}>
          {current.options.map((o) => {
            const wasPicked = picked === o.id;
            const show = picked !== null;
            const bg = show
              ? o.correct
                ? "#166534"
                : wasPicked
                ? "#7F1D1D"
                : "#1E293B"
              : "#1E293B";
            return (
              <Pressable
                key={o.id}
                onPress={() => { feel("select"); onPick(o.id); }}
                style={[styles.option, { backgroundColor: bg }]}
                testID={`innards-forensic-opt-${o.id}`}
              >
                <Text style={styles.optionText}>{o.label}</Text>
                {show && o.correct ? <Text style={styles.optionTag}>CORRECT</Text> : null}
                {show && wasPicked && !o.correct ? (
                  <Text style={styles.optionTag}>WRONG</Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}

// ---------------------------------------------------------------- //
// Question synthesis from telemetry                                //
// ---------------------------------------------------------------- //
//
// We build at most 3 questions. If telemetry is missing / sparse,
// we fill with narrative fallbacks tied to the Immune Siege ending.

function buildQuestions(
  telemetry: TelemetryRun | null,
  _shifted: boolean,
): Question[] {
  const qs: Question[] = [];

  // Q1 — what preceded the hull breach?
  const hadAcid = telemetry?.events.some((e) => e.kind === "acidSplash") ?? true;
  qs.push({
    prompt: hadAcid
      ? "The first alarm came from the stomach pool. What eroded the hull?"
      : "The first alarm came moments after the swallow. What rocked the vessel?",
    options: shuffle([
      {
        id: "a",
        label: hadAcid ? "Gastric acid splashback" : "Water surge jostle",
        correct: true,
      },
      { id: "b", label: "Peristaltic contraction", correct: false },
      { id: "c", label: "Static discharge from the pill shell", correct: false },
    ]),
  });

  // Q2 — did the beacon help?
  const beacon = telemetry?.beaconDropped ?? false;
  qs.push({
    prompt: beacon
      ? "The homing beacon pinged throughout — why did recovery fail?"
      : "No beacon was ever dropped — what did that cost?",
    options: shuffle([
      {
        id: "a",
        label: beacon
          ? "Swarm masked the ping with WBC chatter"
          : "No last-known position for rescue",
        correct: true,
      },
      { id: "b", label: "The host swallowed again and re-flushed the esophagus", correct: false },
      { id: "c", label: "Mirror reflection crossed the signal", correct: false },
    ]),
  });

  // Q3 — the fatal shift (immune shift already applied). Different
  // framing because the evidence is now mirrored.
  const siege = telemetry?.l9Branch === "siege";
  qs.push({
    prompt: siege
      ? "After the bloodstream fork, the swarm closed in. What was the trigger?"
      : "At the end, the colony overwhelmed defenses. Where did it originate?",
    options: shuffle([
      {
        id: "a",
        label: siege
          ? "Over-revved L8 breach exposed the pill to the full antibody wave"
          : "Stomach bacteria colony scaled through the pyloric gate",
        correct: true,
      },
      { id: "b", label: "Hull silicone outgassed under heat stress", correct: false },
      { id: "c", label: "Camera flash attracted the macrophages", correct: false },
    ]),
  });

  return qs;
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const styles = StyleSheet.create({
  overlay: {
    position: "absolute",
    left: 12,
    right: 12,
    top: 60,
    bottom: 60,
    alignItems: "center",
    justifyContent: "center",
  },
  card: {
    width: "100%",
    maxWidth: 420,
    backgroundColor: "rgba(15,23,42,0.94)",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#312E81",
    padding: 14,
    gap: 10,
  },
  kicker: {
    color: "#FDE68A",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.6,
  },
  prompt: {
    color: "#F9FAFB",
    fontSize: 14,
    fontWeight: "900",
    lineHeight: 20,
  },
  optionList: { gap: 8 },
  option: {
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    minHeight: 48,
    justifyContent: "center",
  },
  optionText: {
    color: "#E2E8F0",
    fontSize: 12,
    fontWeight: "800",
    lineHeight: 16,
  },
  optionTag: {
    marginTop: 4,
    color: "#FDE68A",
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1.4,
  },
});
