// High Seas — Rules card.
// -----------------------------------------------------------------
// Shown once per run, after the throttle-floor briefing, before
// the first horn. Lays out the podium + fastest-lap + buoy penalty
// + 7-lap speed-average scoring in plain English so the writer
// knows what matters before the first throttle push.

import { Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { feel } from "@/src/games/salihub/feel";
import { useEntranceActive } from "@/src/games/salihub/transition/entrance";

type Props = {
  onReady: () => void;
};

export default function RulesCard({ onReady }: Props) {
  // Wait for the SaliHub Play scene and countdown to finish.
  const entering = useEntranceActive();
  if (entering) return null;
  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={onReady}
      supportedOrientations={["portrait", "landscape", "landscape-left", "landscape-right"]}
    >
      <View style={styles.backdrop} pointerEvents="auto" testID="hs-rules">
      <View style={styles.card}>
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollInner}
          showsVerticalScrollIndicator={false}
        >
          <Text style={styles.kicker}>RACE RULES</Text>
          <Text style={styles.title}>Twenty-one laps. Three ways to score. Home leg follows.</Text>

          <View style={styles.block}>
            <Text style={styles.blockHead}>PODIUM</Text>
            <Rule bullet="1st" text="30 points for the race winner." />
            <Rule bullet="2nd" text="20 points for second place." />
            <Rule bullet="3rd" text="10 points for third place." />
          </View>

          <View style={styles.block}>
            <Text style={styles.blockHead}>LAP SPEED</Text>
            <Rule
              bullet="+30"
              text="Fastest lap of the race. May be the same driver as the winner."
            />
            <Rule bullet="+20" text="Second-fastest lap of the race." />
            <Rule
              bullet="+pts"
              text="Every 7 laps your average knots over those laps add as raw points."
            />
          </View>

          <View style={styles.block}>
            <Text style={styles.blockHead}>PENALTIES</Text>
            <Rule bullet="−25" text="Each marker buoy you clip." />
          </View>

          <View style={styles.block}>
            <Text style={styles.blockHead}>HOME LEG</Text>
            <Rule
              bullet="L10"
              text="Blind Water — no mirrors, sonar only. Silent passes (throttle under 60%) pay +40."
            />
            <Rule
              bullet="L11"
              text="The Grudge — three-lap duel. Hits accumulate as hull damage."
            />
            <Rule
              bullet="L12"
              text="Long Way Back — fuel is the clock. Course-lock gives a straight route."
            />
          </View>

          <View style={styles.block}>
            <Text style={styles.blockHead}>ON THE DASH</Text>
            <Rule
              bullet="KTS"
              text="Speed gauge reads live knots — left of the wheel."
            />
            <Rule
              bullet="SNR"
              text="Sonar ring top-right shows Ming, Singh, King — direction only on L10."
            />
          </View>
        </ScrollView>

        <TouchableOpacity
          style={styles.cta}
          onPress={() => { feel("commit"); onReady(); }}
          testID="hs-rules-ok"
          accessibilityRole="button"
        >
          <Text style={styles.ctaText}>START THE RACE</Text>
        </TouchableOpacity>
      </View>
      </View>
    </Modal>
  );
}

function Rule({ bullet, text }: { bullet: string; text: string }) {
  return (
    <View style={styles.rule}>
      <View style={styles.bullet}>
        <Text style={styles.bulletText}>{bullet}</Text>
      </View>
      <Text style={styles.ruleText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(2,6,23,0.82)",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
    zIndex: 95,
  },
  card: {
    width: "100%",
    maxWidth: 420,
    maxHeight: "86%",
    borderRadius: 16,
    backgroundColor: "#F8FAFC",
    borderWidth: 2,
    borderColor: "#0F766E",
    overflow: "hidden",
  },
  scroll: { flexShrink: 1 },
  scrollInner: { padding: 18, gap: 10 },
  kicker: {
    fontSize: 10,
    letterSpacing: 2,
    fontWeight: "900",
    color: "#0F766E",
  },
  title: {
    fontSize: 18,
    fontWeight: "900",
    color: "#0F172A",
    letterSpacing: -0.3,
    marginBottom: 2,
  },
  block: {
    gap: 6,
    paddingVertical: 4,
  },
  blockHead: {
    fontSize: 10,
    letterSpacing: 1.6,
    fontWeight: "900",
    color: "#0E7490",
  },
  rule: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  bullet: {
    minWidth: 44,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: "#CCFBF1",
    borderWidth: 1,
    borderColor: "#0F766E",
    alignItems: "center",
  },
  bulletText: {
    fontSize: 11,
    fontWeight: "900",
    color: "#0F766E",
    letterSpacing: 0.4,
  },
  ruleText: {
    flex: 1,
    fontSize: 12,
    color: "#1E293B",
    lineHeight: 16,
  },
  cta: {
    marginTop: 0,
    marginHorizontal: 14,
    marginBottom: 14,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: "#0F766E",
    alignItems: "center",
  },
  ctaText: {
    color: "#F8FAFC",
    fontWeight: "900",
    letterSpacing: 1.4,
    fontSize: 13,
  },
  hint: {
    fontSize: 10,
    color: "#64748B",
    textAlign: "center",
    marginTop: 2,
  },
});
