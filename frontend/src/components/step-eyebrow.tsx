// The small "where am I in the journey" line above each section title:
// a numbered disc, "STEP 2 OF 4 · ENVIRONMENT", and four little bars with
// this step's bar filled. The numbers match the badges on the MEE menu and
// the "How MEE works" guide. Drive uses `start` ("START HERE", play disc).
// Colours follow the active version.

import Feather from "@react-native-vector-icons/feather";
import { StyleSheet, Text, View } from "react-native";

import { useAccent } from "@/src/theme";

export const STEP_TOTAL = 4;

export function StepEyebrow({
  step,
  label,
  start,
  compact,
}: {
  step?: number;
  label?: string;
  /** Drive: "Start here" instead of a number. */
  start?: boolean;
  compact?: boolean;
}) {
  const a = useAccent();
  const text = start
    ? "START HERE"
    : `STEP ${step} OF ${STEP_TOTAL}${label ? ` · ${label.toUpperCase()}` : ""}`;
  return (
    <View
      style={[s.row, compact && { marginBottom: 2 }]}
      accessibilityLabel={start ? "Start here" : `Step ${step} of ${STEP_TOTAL}${label ? `, ${label}` : ""}`}
      testID="step-eyebrow"
    >
      <View style={[s.disc, { backgroundColor: a.orange }]}>
        {start ? (
          <Feather name="play" size={10} color="#FFFFFF" style={{ marginLeft: 1 }} />
        ) : (
          <Text style={s.discText}>{step}</Text>
        )}
      </View>
      <Text style={[s.text, { color: a.orangeInk }]} numberOfLines={1}>
        {text}
      </Text>
      {start || compact ? null : (
        <View style={s.bars} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {Array.from({ length: STEP_TOTAL }, (_, k) => (
            <View
              key={k}
              style={[
                s.bar,
                {
                  backgroundColor:
                    k + 1 === step ? a.orange : k + 1 < (step ?? 0) ? a.orangeSoft : a.orangeLine,
                  width: k + 1 === step ? 16 : 8,
                },
              ]}
            />
          ))}
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 7, marginBottom: 4 },
  disc: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  discText: { color: "#FFFFFF", fontSize: 11, fontWeight: "900" },
  text: { fontSize: 11, fontWeight: "800", letterSpacing: 1.6, flexShrink: 1 },
  bars: { flexDirection: "row", gap: 3, alignItems: "center", marginLeft: 2 },
  bar: { height: 4, borderRadius: 2 },
});
