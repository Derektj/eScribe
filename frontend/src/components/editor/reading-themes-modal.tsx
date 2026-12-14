// Reading-theme picker. 11 themes total, gated by tier:
//   Basic   — Paper
//   Studio  — +Sepia, Blue, Dark
//   Plus    — +Focus, Yellow, Green, Red
//   Premium — +Indigo, Violet, Black & White
//
// Shown as a grid of mini "pages" painted in each theme so writers
// can see the feel before they tap. Locked themes show the tier chip
// and route to the paywall on tap.

import Feather from "@react-native-vector-icons/feather";
import { Pressable, Text, useWindowDimensions, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";

import {
  READING_THEMES,
  READING_THEME_TIER,
  type ReadingTheme,
} from "./editor-constants";
import { EditorSheet } from "./editor-sheet";
import { TIER_INFO, type Tier } from "@/src/lib/iap";
import { tierMeets } from "@/src/lib/tier";
import { makeStyles, useTheme } from "@/src/theme";

interface Props {
  visible: boolean;
  onClose: () => void;
  current: ReadingTheme;
  onPick: (theme: ReadingTheme) => void;
  // Writer's effective tier — themes above this show a lock.
  effectiveTier: Tier;
  // Called when the writer taps a locked theme so the caller can
  // open the paywall.
  onLockedTap?: () => void;
}

const HINTS: Record<ReadingTheme, string> = {
  paper: "Warm & classic",
  sepia: "Easy on the eyes",
  blue: "Cool, low glare",
  dark: "For late nights",
  focus: "Just you & the page",
  yellow: "Warm parchment",
  green: "Calm & grounded",
  red: "Warm terra",
  indigo: "Deep dusk",
  violet: "Rich orchid",
  mono: "Max contrast",
};

export function ReadingThemesModal({
  visible,
  onClose,
  current,
  onPick,
  effectiveTier,
  onLockedTap,
}: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const themes = Object.keys(READING_THEMES) as ReadingTheme[];
  const cols = width >= 600 ? 4 : 3;
  const gap = 10;
  const cardW = Math.floor((Math.min(width, 720) - 40 - gap * (cols - 1)) / cols);

  return (
    <EditorSheet
      visible={visible}
      onClose={onClose}
      title="Reading theme"
      subtitle="Changes how the page looks while you write. Your document's export is not affected."
      icon="sun"
      testID="editor-theme-picker"
    >
      <View style={[styles.grid, { gap }]}>
        {themes.map((k, i) => {
          const t = READING_THEMES[k];
          const requiredTier = READING_THEME_TIER[k];
          const locked = !tierMeets(effectiveTier, requiredTier);
          const active = current === k;
          return (
            <Animated.View
              key={k}
              entering={FadeInDown.delay(i * 30).springify().damping(18)}
              style={{ width: cardW }}
            >
              <Pressable
                onPress={() => (locked ? onLockedTap?.() : onPick(k))}
                testID={`editor-theme-${k}`}
                style={({ pressed }) => [
                  styles.card,
                  active && { borderColor: colors.brandPrimary, borderWidth: 2 },
                  pressed && { transform: [{ scale: 0.96 }] },
                ]}
              >
                <View style={[styles.page, { backgroundColor: t.bg }]}>
                  <Text style={[styles.pageAa, { color: t.text }]}>Aa</Text>
                  <View style={[styles.line, { backgroundColor: t.text, opacity: 0.55 }]} />
                  <View style={[styles.line, { backgroundColor: t.text, opacity: 0.35, width: "80%" }]} />
                  <View style={[styles.line, { backgroundColor: t.text, opacity: 0.25, width: "55%" }]} />
                  {active ? (
                    <View style={styles.activeBadge}>
                      <Feather name="check" size={11} color={colors.onBrandPrimary} />
                    </View>
                  ) : null}
                  {locked ? (
                    <View style={styles.lockVeil}>
                      <Feather name="lock" size={14} color="#fff" />
                    </View>
                  ) : null}
                </View>
                <Text style={styles.label} numberOfLines={1}>
                  {t.label}
                </Text>
                <Text style={styles.hint} numberOfLines={1}>
                  {locked ? TIER_INFO[requiredTier].name : HINTS[k]}
                </Text>
              </Pressable>
            </Animated.View>
          );
        })}
      </View>
    </EditorSheet>
  );
}

const useStyles = makeStyles((colors) => ({
  grid: { flexDirection: "row", flexWrap: "wrap", paddingTop: 4 },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 6,
    paddingBottom: 9,
    backgroundColor: colors.surface,
  },
  page: {
    height: 78,
    borderRadius: 11,
    padding: 9,
    gap: 5,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.06)",
  },
  pageAa: { fontSize: 17, fontWeight: "700", marginBottom: 2 },
  line: { height: 3, borderRadius: 2, width: "100%" },
  activeBadge: {
    position: "absolute",
    top: 6,
    right: 6,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.brandPrimary,
    alignItems: "center",
    justifyContent: "center",
  },
  lockVeil: {
    position: "absolute",
    top: 6,
    right: 6,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: "rgba(0,0,0,0.45)",
    alignItems: "center",
    justifyContent: "center",
  },
  label: {
    color: colors.onSurface,
    fontSize: 13,
    fontWeight: "700",
    marginTop: 7,
    paddingHorizontal: 3,
  },
  hint: { color: colors.muted, fontSize: 11, marginTop: 1, paddingHorizontal: 3 },
}));
