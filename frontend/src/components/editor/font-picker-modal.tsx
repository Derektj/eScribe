// Font picker sheet for the editor. Lists the built-in FONT_CATALOG,
// grouped by style, each row rendered in its own typeface so writers
// can see what they are choosing. Hands the chosen family back to the
// parent (which re-injects the Google Fonts CSS into the WebView).

import Feather from "@react-native-vector-icons/feather";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";

import { FONT_CATALOG } from "./editor-constants";
import { EditorSheet } from "./editor-sheet";
import { api } from "@/src/lib/api";
import { isFontLoaded, loadGoogleFont } from "@/src/lib/font-loader";
import { makeStyles, useTheme } from "@/src/theme";

interface Props {
  visible: boolean;
  onClose: () => void;
  currentFamily: string;
  onPick: (family: string) => void;
}

type Group = "All" | "Serif" | "Sans" | "Display" | "Script" | "Mono";

const GROUP_OF: Record<string, Exclude<Group, "All">> = {
  Fraunces: "Serif",
  Merriweather: "Serif",
  "Libre Baskerville": "Serif",
  "EB Garamond": "Serif",
  "Crimson Text": "Serif",
  "Cormorant Garamond": "Serif",
  Bitter: "Serif",
  "Playfair Display": "Display",
  Oswald: "Display",
  "Bebas Neue": "Display",
  "Abril Fatface": "Display",
  Caveat: "Script",
  "Dancing Script": "Script",
  "JetBrains Mono": "Mono",
  "Fira Code": "Mono",
  "Space Mono": "Mono",
};
const groupOf = (family: string) => GROUP_OF[family] ?? "Sans";
const GROUPS: Group[] = ["All", "Serif", "Sans", "Display", "Script", "Mono"];

export function FontPickerModal({ visible, onClose, currentFamily, onPick }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<Group>("All");
  const [, setTick] = useState(0);

  // Same cache key the Fonts tab and the Aa panel use, so this is
  // usually already warm.
  const fontsQuery = useQuery({
    queryKey: ["fonts", undefined],
    queryFn: () => api.listFonts(),
    staleTime: 1000 * 60 * 60,
    enabled: visible,
  });

  // Load each family so rows can render in their own face.
  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    const ttfByFamily = new Map(
      (fontsQuery.data ?? []).map((f) => [f.family, f.ttf] as const),
    );
    (async () => {
      const list = FONT_CATALOG.filter((f) => !isFontLoaded(f.family));
      for (let i = 0; i < list.length; i += 6) {
        if (cancelled) return;
        await Promise.all(
          list
            .slice(i, i + 6)
            .map((f) => loadGoogleFont(f.family, ttfByFamily.get(f.family))),
        );
        if (!cancelled) setTick((t) => t + 1);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [visible, fontsQuery.data]);

  useEffect(() => {
    if (!visible) {
      setQuery("");
      setGroup("All");
    }
  }, [visible]);

  const fonts = useMemo(() => {
    const q = query.trim().toLowerCase();
    return FONT_CATALOG.filter(
      (f) =>
        (group === "All" || groupOf(f.family) === group) &&
        (!q || f.family.toLowerCase().includes(q)),
    );
  }, [query, group]);

  return (
    <EditorSheet
      visible={visible}
      onClose={onClose}
      title="Choose a font"
      subtitle={`Now writing in ${currentFamily}`}
      icon="type"
      testID="editor-font-picker"
      stickyHeader={
        <View style={{ gap: 10 }}>
          <View style={styles.search}>
            <Feather name="search" size={15} color={colors.muted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search fonts"
              placeholderTextColor={colors.muted}
              style={styles.searchInput}
              autoCorrect={false}
              testID="editor-font-search"
            />
            {query ? (
              <Pressable onPress={() => setQuery("")} hitSlop={8}>
                <Feather name="x-circle" size={15} color={colors.muted} />
              </Pressable>
            ) : null}
          </View>
          <View style={styles.groupRow}>
            {GROUPS.map((g) => {
              const active = g === group;
              return (
                <Pressable
                  key={g}
                  onPress={() => setGroup(g)}
                  style={[styles.groupChip, active && styles.groupChipActive]}
                >
                  <Text style={[styles.groupText, active && styles.groupTextActive]}>
                    {g}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      }
    >
      {fonts.length === 0 ? (
        <Text style={styles.empty}>No fonts match “{query}”.</Text>
      ) : null}
      {fonts.map((f, i) => {
        const active = f.family === currentFamily;
        const ready = isFontLoaded(f.family);
        return (
          <Animated.View key={f.family} entering={FadeIn.delay(Math.min(i, 10) * 25)}>
            <Pressable
              onPress={() => onPick(f.family)}
              testID={`editor-font-choice-${f.family}`}
              style={({ pressed }) => [
                styles.row,
                active && styles.rowActive,
                pressed && { transform: [{ scale: 0.985 }] },
              ]}
            >
              <View style={{ flex: 1 }}>
                <Text
                  style={[
                    styles.rowName,
                    ready ? { fontFamily: f.family, fontWeight: "normal" } : null,
                    active && { color: colors.brandPrimary },
                  ]}
                  numberOfLines={1}
                >
                  {f.family}
                </Text>
                <Text
                  style={[styles.rowSample, ready ? { fontFamily: f.family } : null]}
                  numberOfLines={1}
                >
                  The quick brown fox writes a story
                </Text>
              </View>
              <Text style={styles.rowGroup}>{groupOf(f.family)}</Text>
              {active ? (
                <View style={styles.check}>
                  <Feather name="check" size={13} color={colors.onBrandPrimary} />
                </View>
              ) : null}
            </Pressable>
          </Animated.View>
        );
      })}
    </EditorSheet>
  );
}

const useStyles = makeStyles((colors) => ({
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    height: 42,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: colors.surfaceSecondary,
  },
  searchInput: { flex: 1, color: colors.onSurface, fontSize: 15, paddingVertical: 0 },
  groupRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  groupChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: colors.surfaceSecondary,
  },
  groupChipActive: { backgroundColor: colors.onSurface },
  groupText: { color: colors.onSurfaceSecondary, fontSize: 12.5, fontWeight: "600" },
  groupTextActive: { color: colors.surface },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 14,
    marginBottom: 4,
  },
  rowActive: { backgroundColor: colors.brandTertiary },
  rowName: { color: colors.onSurface, fontSize: 19, fontWeight: "600" },
  rowSample: { color: colors.muted, fontSize: 13, marginTop: 2 },
  rowGroup: {
    color: colors.muted,
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },
  check: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.brandPrimary,
    alignItems: "center",
    justifyContent: "center",
  },
  empty: { color: colors.muted, textAlign: "center", paddingVertical: 24 },
}));
