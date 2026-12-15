// Pit-stop modal — L12 Championship tire choice.
// -----------------------------------------------------------------
// Opens when the player enters the pit lane during the L12 window
// (laps PIT_WINDOW_OPEN..PIT_WINDOW_CLOSE). Freezes the game loop
// behind the overlay while the player picks a tire (Soft / Medium
// / Hard / Wet). Each tire card shows a swatch, label, tagline and
// a highlight if it matches the current weather.

import { Pressable, StyleSheet, Text, View } from "react-native";
import { TireKind, TIRES, TireSpec } from "./championship";
import { feel } from "@/src/games/salihub/feel";

type Props = {
  wet: boolean;
  currentTire: TireKind;
  onPick: (kind: TireKind) => void;
  onCancel: () => void;
};

const TIRE_ORDER: readonly TireKind[] = ["SOFT", "MEDIUM", "HARD", "WET"];

export default function PitStopModal({
  wet,
  currentTire,
  onPick,
  onCancel,
}: Props) {
  return (
    <View style={styles.overlay} pointerEvents="box-none">
      <View style={styles.card} testID="land-pit-stop-modal">
        <Text style={styles.kicker}>PIT LANE · TIRE CHOICE</Text>
        <Text style={styles.title}>
          Track conditions: {wet ? "WET" : "DRY"}
        </Text>
        <Text style={styles.subtitle}>
          Pick a tire. Harder = slower top speed but lasts the race;
          softer = faster but wears out after a few laps.
        </Text>

        <View style={styles.grid}>
          {TIRE_ORDER.map((k) => {
            const spec: TireSpec = TIRES[k];
            const recommended =
              (wet && k === "WET") || (!wet && k === "MEDIUM");
            const current = k === currentTire;
            return (
              <Pressable
                key={k}
                onPress={() => { feel("select"); onPick(k); }}
                style={({ pressed }) => [
                  styles.tireBtn,
                  recommended ? styles.tireBtnRecommend : null,
                  pressed ? styles.tireBtnPressed : null,
                ]}
                testID={`land-pit-tire-${k.toLowerCase()}`}
              >
                <View style={[styles.tireSwatch, { backgroundColor: spec.color }]}>
                  <View style={styles.tireHub} />
                </View>
                <Text style={styles.tireLabel}>{spec.label}</Text>
                <Text style={styles.tireTagline}>{spec.tagline}</Text>
                {recommended ? (
                  <Text style={styles.tireRecommend}>RECOMMENDED</Text>
                ) : null}
                {current ? (
                  <Text style={styles.tireCurrent}>CURRENT</Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>

        <Pressable
          onPress={() => { feel("tap"); onCancel(); }}
          style={styles.cancelBtn}
          testID="land-pit-stay-out"
        >
          <Text style={styles.cancelText}>STAY OUT · keep {currentTire}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(0,0,0,0.78)",
    justifyContent: "center",
    alignItems: "center",
    padding: 12,
    zIndex: 20,
  },
  card: {
    width: "100%",
    maxWidth: 700,
    backgroundColor: "#0F172A",
    borderRadius: 14,
    borderWidth: 2,
    borderColor: "#F59E0B",
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  kicker: {
    color: "#F59E0B",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.2,
    textAlign: "center",
  },
  title: {
    color: "#F8FAFC",
    fontSize: 16,
    fontWeight: "900",
    textAlign: "center",
    marginTop: 4,
  },
  subtitle: {
    color: "#94A3B8",
    fontSize: 11,
    textAlign: "center",
    marginTop: 4,
    marginBottom: 10,
  },
  grid: {
    flexDirection: "row",
    gap: 8,
  },
  tireBtn: {
    flex: 1,
    backgroundColor: "#1E293B",
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: "#334155",
    alignItems: "center",
    paddingVertical: 10,
    paddingHorizontal: 6,
    minHeight: 110,
  },
  tireBtnRecommend: {
    borderColor: "#22C55E",
    backgroundColor: "#052E16",
  },
  tireBtnPressed: {
    opacity: 0.75,
  },
  tireSwatch: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: "#0F172A",
    alignItems: "center",
    justifyContent: "center",
  },
  tireHub: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: "#0F172A",
  },
  tireLabel: {
    color: "#F8FAFC",
    fontSize: 12,
    fontWeight: "900",
    marginTop: 6,
    letterSpacing: 1,
  },
  tireTagline: {
    color: "#CBD5E1",
    fontSize: 9,
    textAlign: "center",
    marginTop: 2,
  },
  tireRecommend: {
    color: "#22C55E",
    fontSize: 8,
    fontWeight: "900",
    letterSpacing: 0.8,
    marginTop: 4,
  },
  tireCurrent: {
    color: "#F59E0B",
    fontSize: 8,
    fontWeight: "900",
    letterSpacing: 0.8,
    marginTop: 4,
  },
  cancelBtn: {
    marginTop: 10,
    backgroundColor: "#111827",
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#334155",
  },
  cancelText: {
    color: "#CBD5E1",
    textAlign: "center",
    fontWeight: "700",
    fontSize: 11,
    letterSpacing: 0.6,
  },
});
