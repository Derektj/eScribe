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
import { BlurView } from "expo-blur";
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";

import {
  F,
  Glass,
  K,
  KitProvider,
  PrimaryButton,
  THEMES,
  useKitFonts,
  useKitTheme,
  type KitTheme,
} from "@/src/games/salihub/console-kit/kit";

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
  // Each game's console accent; the old per-game accent prop is kept
  // for callers but the SaliHub kit theme wins.
  void accent;
  const theme = (THEMES as Record<string, KitTheme>)[slug] ?? THEMES.underwater;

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
      <KitProvider theme={theme}>
        <Brief maxCardH={maxCardH} vehicle={vehicle} cta={cta} slug={slug} onGo={dismiss} />
      </KitProvider>
    </Modal>
  );
}

// The SaliHub glass card (same look as every game's pause menu).
function Brief({
  maxCardH,
  vehicle,
  cta,
  slug,
  onGo,
}: {
  maxCardH: number;
  vehicle: string;
  cta: string;
  slug: string;
  onGo: () => void;
}) {
  const ff = useKitFonts();
  const th = useKitTheme();
  return (
    <View style={[styles.backdrop, { backgroundColor: th.scrim }]}>
      <BlurView intensity={30} tint="dark" style={StyleSheet.absoluteFill} />
      <Glass style={[styles.card, { maxHeight: maxCardH }]} radius={26}>
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollInner}
          showsVerticalScrollIndicator={false}
        >
          <Text allowFontScaling={false} style={[styles.kicker, ff(F.bold)]}>
            BEFORE YOU {cta}
          </Text>
          <Text allowFontScaling={false} style={[styles.title, ff(F.bold)]}>
            Throttle has a floor.
          </Text>
          <Text allowFontScaling={false} style={[styles.body, ff(F.med)]}>
            The {vehicle} is always moving. Releasing the throttle only drops
            you to the{" "}
            <Text style={[styles.strong, ff(F.bold)]}>
              current level&apos;s minimum
            </Text>
            , never zero.
          </Text>
          <View style={styles.rule} />
          <Text allowFontScaling={false} style={[styles.body, ff(F.med)]}>
            Each level raises that floor. Later stages feel{" "}
            <Text style={[styles.strong, ff(F.bold)]}>heavier</Text> even
            before the hazards hit, so lean on the throttle when you need to
            punch through.
          </Text>
        </ScrollView>
        <PrimaryButton
          text={cta.charAt(0) + cta.slice(1).toLowerCase()}
          onPress={onGo}
          ff={ff}
          testID={`throttle-brief-cta-${slug}`}
          style={{ marginTop: 6 }}
        />
        <Text allowFontScaling={false} style={[styles.footnote, ff(F.med)]}>
          Shown once per device.
        </Text>
      </Glass>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
  },
  card: {
    width: "100%",
    maxWidth: 420,
    padding: 22,
  },
  scroll: { flexShrink: 1 },
  scrollInner: { gap: 10, paddingBottom: 12 },
  kicker: { color: K.amber, fontSize: 10.5, letterSpacing: 2.2 },
  title: { color: K.ink, fontSize: 20 },
  body: { color: "rgba(242,255,253,0.86)", fontSize: 13.5, lineHeight: 19 },
  strong: { color: K.amber },
  rule: { height: 1, marginVertical: 2, backgroundColor: K.edge },
  footnote: {
    color: K.mute,
    fontSize: 10.5,
    letterSpacing: 0.4,
    textAlign: "center",
    marginTop: 8,
  },
});
