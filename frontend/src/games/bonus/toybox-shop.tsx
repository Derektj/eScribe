// Baby Basha Germ — Toybox Upgrade Shop.
// -----------------------------------------------------------------
// Opens between every cleared level (except the final one). Lets
// the writer spend their running score on four tiered upgrades that
// persist for the rest of the run. State is carried on refs in the
// parent canvas and passed in as the `UpgradeState` prop.
//
// Mechanic recap (owner spec, slightly compressed):
//   • Plush Rattle Weight  — +1 bash damage at each tier
//   • Shockwave Radius     — +10 bash radius at each tier
//   • Bouncy Diaper        — +toddler jump (L2 tier access boost)
//   • Sanitizer Aura       — +combo decay window (keeps combos alive)

import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

export type UpgradeKey =
  | "rattle"
  | "shockwave"
  | "diaper"
  | "aura";

export type UpgradeState = Record<UpgradeKey, number>; // tier 0..3

export const UPGRADES: {
  key: UpgradeKey;
  label: string;
  short: string;
  // Each entry is the cost to go FROM tier i TO tier i+1. Three
  // entries means a full ladder is tier 0 → 1 → 2 → 3.
  costs: readonly [number, number, number];
}[] = [
  {
    key: "rattle",
    label: "Plush Rattle Weight",
    short: "+1 bash damage",
    costs: [500, 1500, 4000],
  },
  {
    key: "shockwave",
    label: "Shockwave Radius",
    short: "wider bash",
    costs: [750, 2000, 5000],
  },
  {
    key: "diaper",
    label: "Bouncy Diaper",
    short: "higher hops",
    costs: [600, 1800, 4500],
  },
  {
    key: "aura",
    label: "Sanitizer Aura",
    short: "longer combo window",
    costs: [1000, 2500, 6000],
  },
];

type Props = {
  visible: boolean;
  score: number;
  levelJustCleared: number;
  upgrades: UpgradeState;
  onBuy: (key: UpgradeKey) => void;   // parent deducts cost + bumps tier
  onContinue: () => void;
};

export default function ToyboxShop({
  visible,
  score,
  levelJustCleared,
  upgrades,
  onBuy,
  onContinue,
}: Props) {
  if (!visible) return null;
  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={onContinue}
      supportedOrientations={["portrait", "landscape", "landscape-left", "landscape-right"]}
      testID="bbg-shop"
    >
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollInner}
            showsVerticalScrollIndicator={false}
          >
            <Text style={styles.kicker}>TOYBOX SHOP</Text>
            <Text style={styles.title}>Cleared L{levelJustCleared}</Text>
            <Text style={styles.sub}>
              Spend your spare score before the next room.
            </Text>
            <View style={styles.scoreRow}>
              <Text style={styles.scoreLabel}>WALLET</Text>
              <Text style={styles.scoreValue}>{score.toLocaleString()} pts</Text>
            </View>

            {UPGRADES.map((u) => {
              const tier = upgrades[u.key];
              const maxed = tier >= u.costs.length;
              const nextCost = maxed ? 0 : u.costs[tier];
              const canAfford = !maxed && score >= nextCost;
              return (
                <View key={u.key} style={styles.row}>
                  <View style={styles.rowMain}>
                    <Text style={styles.rowLabel}>{u.label}</Text>
                    <Text style={styles.rowShort}>{u.short}</Text>
                    <View style={styles.pips}>
                      {[0, 1, 2].map((i) => (
                        <View
                          key={`pip-${i}`}
                          style={[
                            styles.pip,
                            i < tier ? styles.pipFilled : null,
                          ]}
                        />
                      ))}
                    </View>
                  </View>
                  <TouchableOpacity
                    style={[
                      styles.buy,
                      maxed ? styles.buyMax : canAfford ? styles.buyOn : styles.buyOff,
                    ]}
                    disabled={maxed || !canAfford}
                    onPress={() => onBuy(u.key)}
                    testID={`bbg-shop-buy-${u.key}`}
                  >
                    <Text style={styles.buyText}>
                      {maxed ? "MAXED" : `${nextCost}`}
                    </Text>
                  </TouchableOpacity>
                </View>
              );
            })}

            <TouchableOpacity
              style={styles.continue}
              onPress={onContinue}
              testID="bbg-shop-continue"
            >
              <Text style={styles.continueText}>NEXT ROOM →</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(2,6,23,0.9)",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
  },
  card: {
    width: "100%",
    maxWidth: 440,
    // Cap the card height so the inner ScrollView actually scrolls
    // when the shop is taller than the available viewport (e.g.
    // 844×390 landscape where the modal has ~360px of room).
    maxHeight: "92%",
    borderRadius: 18,
    backgroundColor: "#0F172A",
    borderWidth: 2,
    borderColor: "#7C3AED",
    overflow: "hidden",
  },
  // ScrollView wrapper inside the card so title + rows + Next
  // Room button all fit on short viewports without being clipped.
  scroll: {
    flexGrow: 0,
  },
  scrollInner: {
    padding: 16,
    gap: 10,
  },
  kicker: {
    color: "#7C3AED",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 2.2,
  },
  title: {
    color: "#F8FAFC",
    fontSize: 20,
    fontWeight: "900",
    letterSpacing: -0.3,
  },
  sub: {
    color: "#CBD5E1",
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 4,
  },
  scoreRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 8,
    paddingHorizontal: 12,
    backgroundColor: "#1E1B4B",
    borderRadius: 10,
    marginBottom: 2,
  },
  scoreLabel: {
    color: "#C4B5FD",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.6,
  },
  scoreValue: {
    color: "#FDE68A",
    fontSize: 15,
    fontWeight: "900",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(124,58,237,0.25)",
  },
  rowMain: {
    flex: 1,
  },
  rowLabel: {
    color: "#F8FAFC",
    fontSize: 13,
    fontWeight: "900",
  },
  rowShort: {
    color: "#CBD5E1",
    fontSize: 11,
    marginTop: 2,
  },
  pips: {
    flexDirection: "row",
    gap: 5,
    marginTop: 4,
  },
  pip: {
    width: 10,
    height: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#7C3AED",
    backgroundColor: "transparent",
  },
  pipFilled: {
    backgroundColor: "#FBBF24",
    borderColor: "#B45309",
  },
  buy: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    minWidth: 76,
    alignItems: "center",
  },
  buyOn: {
    backgroundColor: "#7C3AED",
  },
  buyOff: {
    backgroundColor: "#334155",
    opacity: 0.6,
  },
  buyMax: {
    backgroundColor: "#065F46",
  },
  buyText: {
    color: "#F0F9FF",
    fontSize: 12,
    fontWeight: "900",
    letterSpacing: 1,
  },
  continue: {
    marginTop: 10,
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 12,
    backgroundColor: "#0EA5E9",
    alignItems: "center",
    minHeight: 48,
    justifyContent: "center",
  },
  continueText: {
    color: "#F0F9FF",
    fontSize: 14,
    fontWeight: "900",
    letterSpacing: 2.4,
  },
});
