// High Seas — L2 coord-lock prompt.
// -----------------------------------------------------------------
// When Level 2 opens the player is given FIVE SECONDS to tap LOCK
// HOME COURSE. If they do, we write `coordLocked = true` to
// telemetry — this becomes the asset Level 12 ("The Long Way Back")
// reads back as the branch key between a guided crossing and a
// harsher manual search.
//
// If the writer lets the window close it is NOT a fail state. The
// race continues exactly as before. The missed lock just means
// L12 will play the longer, lonelier variant down the line.

import { useEffect, useRef, useState } from "react";
import {
  Animated,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { feel } from "@/src/games/salihub/feel";

type Props = {
  // How long the writer has to decide. Default 5s.
  seconds?: number;
  // Fired when the writer taps LOCK.
  onLock: () => void;
  // Fired when the window closes with no tap.
  onExpire: () => void;
};

export default function CoordLockPrompt({
  seconds = 5,
  onLock,
  onExpire,
}: Props) {
  const startRef = useRef<number>(
    typeof performance !== "undefined" ? performance.now() : Date.now(),
  );
  const [remaining, setRemaining] = useState<number>(seconds);
  const resolvedRef = useRef(false);
  const bar = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    Animated.timing(bar, {
      toValue: 0,
      duration: seconds * 1000,
      useNativeDriver: false,
    }).start();
    const tick = setInterval(() => {
      if (resolvedRef.current) return;
      const now =
        typeof performance !== "undefined" ? performance.now() : Date.now();
      const left = Math.max(0, seconds - (now - startRef.current) / 1000);
      setRemaining(left);
      if (left <= 0) {
        resolvedRef.current = true;
        clearInterval(tick);
        onExpire();
      }
    }, 100);
    return () => clearInterval(tick);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleLock = () => {
    if (resolvedRef.current) return;
    resolvedRef.current = true;
    onLock();
  };

  const widthStr = bar.interpolate({
    inputRange: [0, 1],
    outputRange: ["0%", "100%"],
  });

  return (
    <View style={styles.wrap} pointerEvents="box-none">
      <View style={styles.card}>
        <Text style={styles.kicker}>NAV · HOME COURSE</Text>
        <Text style={styles.title}>Lock the coordinates?</Text>
        <Text style={styles.body}>
          The marina link is open for a few seconds. Lock now and the
          autopilot can plot the way home later. Skip and you&apos;ll find
          your own way back.
        </Text>

        <View style={styles.barTrack}>
          <Animated.View style={[styles.barFill, { width: widthStr }]} />
        </View>
        <Text style={styles.timer}>{remaining.toFixed(1)}s</Text>

        <TouchableOpacity
          style={styles.cta}
          onPress={() => { feel("commit"); handleLock(); }}
          testID="hs-coord-lock"
          accessibilityRole="button"
        >
          <Text style={styles.ctaText}>LOCK HOME COURSE</Text>
        </TouchableOpacity>
        <Text style={styles.hint}>
          Not a fail. Skipping just means a harder route home.
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "flex-start",
    paddingTop: 80,
    zIndex: 60,
  },
  card: {
    width: "88%",
    maxWidth: 360,
    padding: 14,
    borderRadius: 14,
    backgroundColor: "rgba(15,23,42,0.94)",
    borderWidth: 2,
    borderColor: "#FBBF24",
    gap: 6,
  },
  kicker: {
    color: "#FBBF24",
    fontSize: 10,
    letterSpacing: 2,
    fontWeight: "900",
  },
  title: {
    color: "#F8FAFC",
    fontSize: 17,
    fontWeight: "900",
    letterSpacing: -0.3,
  },
  body: {
    color: "#CBD5E1",
    fontSize: 12,
    lineHeight: 16,
  },
  barTrack: {
    marginTop: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: "rgba(255,255,255,0.1)",
    overflow: "hidden",
  },
  barFill: {
    height: "100%",
    backgroundColor: "#FBBF24",
  },
  timer: {
    color: "#FBBF24",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1,
    textAlign: "right",
  },
  cta: {
    marginTop: 4,
    paddingVertical: 11,
    borderRadius: 10,
    backgroundColor: "#0F766E",
    alignItems: "center",
  },
  ctaText: {
    color: "#F8FAFC",
    fontWeight: "900",
    letterSpacing: 1.4,
    fontSize: 12,
  },
  hint: {
    color: "#94A3B8",
    fontSize: 10,
    textAlign: "center",
    marginTop: 4,
  },
});
