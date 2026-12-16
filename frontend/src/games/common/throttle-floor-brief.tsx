// Common — Throttle Floor pre-flight brief.
// -----------------------------------------------------------------
// One-shot modal shown the first time a writer launches ANY SALIHUB
// doodle. All six games share the same MGC "throttle floor" rule:
// the vehicle is always moving, releasing the throttle only drops
// you to the current level's minimum, never zero. Each game gets
// its own vehicle noun + accent colour so the copy reads naturally.
//
// Uses a native <Modal> so the overlay escapes the MGC play surface
// stacking context (which otherwise clips absolutely-positioned
// children on web). Dismissal persists per-slug in AsyncStorage so
// each game teaches itself once.

import { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";

import { useEntranceActive } from "@/src/games/salihub/transition/entrance";

const STORAGE_PREFIX = "mee.brief.throttle-floor.v1.";

type Props = {
  // Game slug (used for the persistence key and the game-specific
  // vehicle noun fallback).
  slug: string;
  // Accent colour for the card border + launch button.
  accent: string;
  // Vehicle noun — "sub", "jet", "racecar", etc. Falls back to
  // "vessel" if omitted.
  vehicle?: string;
  // Verb for the launch button — "DIVE", "LAUNCH", "GO", etc.
  // Defaults to "LAUNCH".
  cta?: string;
  // Fires once the brief is dismissed or confirmed already-seen.
  onReady: () => void;
};

export default function ThrottleFloorBrief({
  slug,
  accent,
  vehicle = "vessel",
  cta = "LAUNCH",
  onReady,
}: Props) {
  // null = still loading storage, false = render overlay, true = hidden
  const [hidden, setHidden] = useState<boolean | null>(null);
  const { height: winH } = useWindowDimensions();
  // Wait for the SaliHub Play doors to open before appearing.
  const entering = useEntranceActive();

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const v = await AsyncStorage.getItem(STORAGE_PREFIX + slug);
        if (!alive) return;
        if (v === "1") {
          setHidden(true);
          onReady();
        } else {
          setHidden(false);
        }
      } catch {
        if (!alive) return;
        // Storage unavailable — show the brief but don't persist.
        setHidden(false);
      }
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);

  if (hidden !== false || entering) return null;

  const dismiss = async () => {
    setHidden(true);
    try {
      await AsyncStorage.setItem(STORAGE_PREFIX + slug, "1");
    } catch {
      // ignore — session-only dismissal is fine
    }
    onReady();
  };

  // Keep the card height snug on short screens. 86% of the window
  // leaves a gap top/bottom, and the ScrollView lets long copy stay
  // reachable on tiny devices.
  const maxCardH = Math.min(winH * 0.86, 480);

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={dismiss}
      // Shown in landscape: iOS closes the app if a Modal can't take
      // the current orientation.
      supportedOrientations={["portrait", "landscape", "landscape-left", "landscape-right"]}
      testID={`throttle-brief-${slug}`}
    >
      <View style={styles.backdrop}>
        <View
          style={[
            styles.card,
            { borderColor: accent, maxHeight: maxCardH },
          ]}
        >
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollInner}
            showsVerticalScrollIndicator={false}
          >
            <Text style={[styles.kicker, { color: accent }]}>
              BEFORE YOU {cta}
            </Text>
            <Text style={styles.title}>Throttle has a floor.</Text>
            <Text style={styles.body}>
              The {vehicle} is always moving. Releasing the throttle only
              drops you to the{" "}
              <Text style={styles.strong}>current level&apos;s minimum</Text>,
              never zero.
            </Text>
            <View
              style={[styles.rule, { backgroundColor: accent, opacity: 0.3 }]}
            />
            <Text style={styles.body}>
              Each level raises that floor. Later stages feel{" "}
              <Text style={styles.strong}>heavier</Text> even before the
              hazards hit — lean on the throttle when you need to punch
              through.
            </Text>
          </ScrollView>
          <TouchableOpacity
            style={[styles.cta, { backgroundColor: accent }]}
            onPress={dismiss}
            testID={`throttle-brief-cta-${slug}`}
            accessibilityLabel={cta}
          >
            <Text style={styles.ctaText}>{cta}</Text>
          </TouchableOpacity>
          <Text style={styles.footnote}>Shown once per device.</Text>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(2,6,23,0.88)",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
  },
  card: {
    width: "100%",
    maxWidth: 420,
    borderRadius: 18,
    backgroundColor: "#0F172A",
    borderWidth: 2,
    overflow: "hidden",
    padding: 18,
  },
  scroll: { flexShrink: 1 },
  scrollInner: { gap: 10, paddingBottom: 12 },
  kicker: {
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
  body: {
    color: "#CBD5E1",
    fontSize: 13,
    lineHeight: 19,
  },
  strong: {
    color: "#FDE68A",
    fontWeight: "900",
  },
  rule: {
    height: 1,
    marginVertical: 2,
  },
  cta: {
    marginTop: 6,
    paddingVertical: 13,
    paddingHorizontal: 20,
    borderRadius: 12,
    alignItems: "center",
    minHeight: 46,
    justifyContent: "center",
  },
  ctaText: {
    color: "#F0F9FF",
    fontSize: 14,
    fontWeight: "900",
    letterSpacing: 2.4,
  },
  footnote: {
    color: "#64748B",
    fontSize: 10,
    letterSpacing: 0.4,
    textAlign: "center",
    marginTop: 6,
  },
});
