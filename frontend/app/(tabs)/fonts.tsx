// Step 3 · Fonts & page.
//
// Two calm views behind one sliding switch:
//
//   • Fonts: a glossy "Your default" card, a search box, instant style
//     chips (Serif, Sans, Display, Script, Mono) and one card per font
//     with its name drawn in that font. Tap a card to make it the
//     default, tap the eye (or long-press) for a full specimen sheet.
//     Fonts are grouped by style, and the slim orange rail shows which
//     group you are in while you scrub.
//   • Page & size: text size, page size and template density as large,
//     visual pickers with a live sample.
//
// Speed notes (this page used to feel slow over the dev tunnel):
//   • The font list is fetched once and filtered on the phone, so chips
//     are instant. The old licence chips fired a new request each tap.
//   • Each card asks the server for one preview image instead of three,
//     and fades it in over a placeholder so a card is never blank.
//   • We no longer download every .ttf in the background. The cards
//     never used them and they clogged the tunnel the images need.
//
// Rows have fixed heights so the rail can place its group ticks.

import Feather from "@react-native-vector-icons/feather";
import { useQuery } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useBottomTabBarHeight } from "expo-router/build/react-navigation/bottom-tabs";
import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Animated, {
  FadeIn,
  FadeInDown,
  FadeOut,
  FadeOutDown,
  interpolate,
  interpolateColor,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppHeader } from "@/src/components/app-header";
import { EditorScrollRail, type RailHeading } from "@/src/components/editor/editor-scroll-rail";
import { Paywall } from "@/src/components/paywall";
import { api, type FontItem, type FontLicense, type LicenseDetail } from "@/src/lib/api";
import { useBackground } from "@/src/lib/background";
import {
  DENSITIES,
  DENSITY_DESCRIPTION,
  DENSITY_LABEL,
  DENSITY_SCALE,
  type Density,
} from "@/src/lib/density-scale";
import { tierRank, useEntitlements } from "@/src/lib/entitlements";
import { TIER_INFO, type Tier } from "@/src/lib/iap";
import { FONT_SIZES, PAGE_SIZES, useWriterPrefs, type FontSize, type PageSize } from "@/src/lib/writer-prefs";
import { usesNativeTabs } from "@/src/navigation";
import { useTheme, type ThemeColors } from "@/src/theme";

// ─── Constants ───────────────────────────────────────────────────────────

type Tab = "fonts" | "page";
type CatKey = "all" | "serif" | "sans-serif" | "display" | "handwriting" | "monospace";

// The MEE orange (same as the app-wide scroll bar and the Documents
// page), used here instead of the per-version tint.
const ORANGE = {
  brand: "#EA580C",
  onBrand: "#FFFFFF",
  brandPrimary: "#EA580C",
  onBrandPrimary: "#FFFFFF",
  brandSecondary: "#F97316",
  onBrandSecondary: "#FFFFFF",
  brandTertiary: "#FFEDD5",
  onBrandTertiary: "#9A3412",
};

const CATS: { key: CatKey; label: string; long: string }[] = [
  { key: "all", label: "All", long: "All fonts" },
  { key: "serif", label: "Serif", long: "Serif · books & essays" },
  { key: "sans-serif", label: "Sans", long: "Sans · clean & modern" },
  { key: "display", label: "Display", long: "Display · titles & covers" },
  { key: "handwriting", label: "Script", long: "Script · handwritten" },
  { key: "monospace", label: "Mono", long: "Mono · scripts & code" },
];
const CAT_ORDER: CatKey[] = ["serif", "sans-serif", "display", "handwriting", "monospace"];

// Page shapes in millimetres, for the page-size pickers.
const PAGE_MM: Record<PageSize, [number, number]> = {
  A4: [210, 297],
  Letter: [216, 279],
  Legal: [216, 356],
  A5: [148, 210],
};
const PAGE_NOTE: Record<PageSize, string> = {
  A4: "Most of the world",
  Letter: "US & Canada",
  Legal: "Contracts",
  A5: "Notebooks & zines",
};

// Fixed row heights (row + its bottom gap). The rail relies on them.
const SECTION_H = 44;
const FONT_H = 86;
const SIDE = 20;

// Card previews are drawn by the server on a white card, so keep these
// stable: every change is a new image to fetch.
const CARD_BG = "#FFFFFF";
const INK = "#1C1917";

function tap() {
  if (Platform.OS !== "web") Haptics.selectionAsync().catch(() => {});
}

function previewUri(family: string, text: string, size: number, width: number, height: number, fg: string, bg: string) {
  const base = process.env.EXPO_PUBLIC_BACKEND_URL ?? "";
  const params = new URLSearchParams({
    family,
    text,
    size: String(Math.round(size)),
    width: String(Math.round(width)),
    height: String(Math.round(height)),
    fg,
    bg,
  });
  return `${base}/api/fonts/preview.png?${params.toString()}`;
}

function licenceLabel(code: string) {
  if (code === "APACHE") return "Apache";
  if (code === "UBUNTU") return "Ubuntu";
  if (code === "PUBLIC") return "Public domain";
  return code;
}

function licenceCountsAll(all: FontItem[], code: string) {
  let n = 0;
  for (const f of all) if (f.license === code) n++;
  return n;
}

type Row =
  | { kind: "section"; key: string; cat: CatKey; label: string; count: number }
  | { kind: "font"; key: string; font: FontItem; locked: boolean };

// ─── Screen ──────────────────────────────────────────────────────────────

export default function FontsScreen() {
  const { colors: themeColors } = useTheme();
  // This page always wears the app's orange, whatever the version tint.
  const colors = useMemo<ThemeColors>(() => ({ ...themeColors, ...ORANGE }), [themeColors]);
  const styles = useMemo(() => stylesFor(colors), [colors]);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const tabBarHeight = useBottomTabBarHeight() ?? 0;
  const bottomChrome = Math.max(tabBarHeight, usesNativeTabs ? insets.bottom : 0);
  const { bg } = useBackground();
  const ent = useEntitlements();
  const prefs = useWriterPrefs();

  const [tab, setTab] = useState<Tab>("fonts");
  // Drive's Font and Spacing shortcuts land here with ?view=…&focus=…
  // (k changes on every tap so the same link works twice in a row).
  const params = useLocalSearchParams<{ view?: string; focus?: string; k?: string }>();
  useEffect(() => {
    if (params.view === "fonts" || params.view === "page") setTab(params.view);
  }, [params.view, params.k]);
  const [cat, setCat] = useState<CatKey>("all");
  const [licence, setLicence] = useState<"ALL" | FontLicense>("ALL");
  const [showFilter, setShowFilter] = useState(false);
  const [search, setSearch] = useState("");
  // The box updates instantly; the list follows a beat behind.
  const q = useDeferredValue(search).trim().toLowerCase();
  const [previewFont, setPreviewFont] = useState<FontItem | null>(null);
  const [selectedLicense, setSelectedLicense] = useState<LicenseDetail | null>(null);
  const [showPaywall, setShowPaywall] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Rail plumbing.
  const listRef = useAnimatedRef<Animated.FlatList<Row>>();
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });
  const [viewportH, setViewportH] = useState(0);
  const [contentH, setContentH] = useState(0);
  const [headerH, setHeaderH] = useState(0);

  // One request for every font (shared with the editor's font picker);
  // filtering happens on the phone so chips and search are instant.
  const { data: fonts, isLoading, isError, refetch } = useQuery({
    queryKey: ["fonts", undefined],
    queryFn: () => api.listFonts(),
    staleTime: 60 * 60 * 1000,
  });
  const { data: licenses } = useQuery({
    queryKey: ["licenses"],
    queryFn: () => api.listLicenses(),
    staleTime: 60 * 60 * 1000,
  });

  const all = useMemo(() => fonts ?? [], [fonts]);
  const userRank = tierRank(ent.effectiveTier);
  const isLocked = useCallback((f: FontItem) => userRank < tierRank(f.min_tier as Tier), [userRank]);

  const searched = useMemo(() => {
    if (!q) return all;
    return all.filter(
      (f) =>
        f.family.toLowerCase().includes(q) ||
        f.category.toLowerCase().includes(q) ||
        f.description.toLowerCase().includes(q) ||
        f.license.toLowerCase().includes(q) ||
        f.license_name.toLowerCase().includes(q),
    );
  }, [all, q]);

  // Licence counts follow the search, so the filter sheet never offers
  // an empty choice without saying so.
  const licenceCounts = useMemo(() => {
    const m: Record<string, number> = { ALL: searched.length };
    for (const f of searched) m[f.license] = (m[f.license] ?? 0) + 1;
    return m;
  }, [searched]);
  const licenceCodes = useMemo(
    () => Array.from(new Set(all.map((f) => f.license))).sort((a, b) => (licenceCountsAll(all, b) - licenceCountsAll(all, a))),
    [all],
  );

  const matches = useMemo(
    () => (licence === "ALL" ? searched : searched.filter((f) => f.license === licence)),
    [searched, licence],
  );

  const catCounts = useMemo(() => {
    const m: Record<string, number> = { all: matches.length };
    for (const f of matches) m[f.category] = (m[f.category] ?? 0) + 1;
    return m;
  }, [matches]);

  const lockedCount = useMemo(() => all.filter(isLocked).length, [all, isLocked]);

  const { rows, railHeadings } = useMemo(() => {
    const out: Row[] = [];
    const heads: { offset: number; text: string }[] = [];
    let y = 0;
    const groups = cat === "all" ? CAT_ORDER : [cat];
    for (const g of groups) {
      const list = matches
        .filter((f) => f.category === g)
        .sort((a, b) => Number(isLocked(a)) - Number(isLocked(b)) || a.family.localeCompare(b.family));
      if (!list.length) continue;
      const label = CATS.find((c) => c.key === g)?.long ?? g;
      out.push({ kind: "section", key: `s-${g}`, cat: g, label, count: list.length });
      heads.push({ offset: y, text: label });
      y += SECTION_H;
      for (const f of list) {
        out.push({ kind: "font", key: f.family, font: f, locked: isLocked(f) });
        y += FONT_H;
      }
    }
    // Anything with a category we don't know yet still shows up.
    if (cat === "all") {
      const known = new Set<string>(CAT_ORDER);
      const rest = matches.filter((f) => !known.has(f.category));
      if (rest.length) {
        out.push({ kind: "section", key: "s-other", cat: "all", label: "More", count: rest.length });
        heads.push({ offset: y, text: "More" });
        for (const f of rest) out.push({ kind: "font", key: f.family, font: f, locked: isLocked(f) });
      }
    }
    return { rows: out, railHeadings: heads };
  }, [matches, cat, isLocked]);

  const rail = useMemo<RailHeading[]>(
    () => railHeadings.map((h) => ({ y: headerH + h.offset, level: 1, text: h.text })),
    [railHeadings, headerH],
  );

  const licenseMap = useMemo(() => {
    const m = new Map<string, LicenseDetail>();
    (licenses ?? []).forEach((l) => m.set(l.code, l));
    return m;
  }, [licenses]);

  const defaultFont = useMemo(
    () => all.find((f) => f.family === prefs.fontFamily) ?? null,
    [all, prefs.fontFamily],
  );

  // ── Actions ──
  const showToast = useCallback((msg: string) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast(msg);
    toastTimer.current = setTimeout(() => setToast(null), 1900);
  }, []);
  useEffect(() => () => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
  }, []);

  const applyFont = useCallback(
    (f: FontItem) => {
      if (isLocked(f)) {
        setShowPaywall(true);
        return;
      }
      if (Platform.OS !== "web") Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      prefs.setFontFamily(f.family);
      setPreviewFont(null);
      showToast(`${f.family} is your default font`);
    },
    [isLocked, prefs, showToast],
  );

  const openPreview = useCallback(
    (f: FontItem) => {
      if (isLocked(f)) {
        setShowPaywall(true);
        return;
      }
      tap();
      setPreviewFont(f);
    },
    [isLocked],
  );

  const openLicense = useCallback(
    (code: FontLicense) => {
      const d = licenseMap.get(code);
      if (d) {
        tap();
        setSelectedLicense(d);
      }
    },
    [licenseMap],
  );

  const pickCat = useCallback(
    (k: CatKey) => {
      tap();
      setCat(k);
      listRef.current?.scrollToOffset({ offset: 0, animated: false });
    },
    [listRef],
  );

  // ── Rows ──
  const renderItem = useCallback(
    ({ item }: { item: Row }) => {
      if (item.kind === "section") {
        return (
          <View style={styles.section}>
            <Text style={styles.sectionText} numberOfLines={1}>
              {item.label.toUpperCase()}
            </Text>
            <View style={styles.sectionLine} />
            <Text style={styles.sectionCount}>{item.count}</Text>
          </View>
        );
      }
      return (
        <FontCard
          font={item.font}
          locked={item.locked}
          isDefault={item.font.family === prefs.fontFamily}
          colors={colors}
          onPress={applyFont}
          onPreview={openPreview}
          onLicense={openLicense}
        />
      );
    },
    [styles, colors, prefs.fontFamily, applyFont, openPreview, openLicense],
  );

  const searching = q.length > 0;
  const filtered = searching || licence !== "ALL";

  const listHeader = (
    <View onLayout={(e: LayoutChangeEvent) => setHeaderH(e.nativeEvent.layout.height)}>
      {!filtered && cat === "all" ? (
        <DefaultHero
          family={prefs.fontFamily}
          font={defaultFont}
          size={prefs.fontSize}
          page={prefs.pageSize}
          density={prefs.density}
          colors={colors}
          onPreview={() => defaultFont && openPreview(defaultFont)}
          onSetup={() => {
            tap();
            setTab("page");
          }}
        />
      ) : null}
      {filtered ? (
        <Text style={styles.resultLine} numberOfLines={1}>
          {matches.length} {matches.length === 1 ? "font" : "fonts"}
          {searching ? ` matching “${search.trim()}”` : ""}
          {licence !== "ALL" ? ` · ${licence === "APACHE" ? "Apache" : licence === "UBUNTU" ? "Ubuntu" : licence} licence` : ""}
        </Text>
      ) : null}
    </View>
  );

  const listFooter =
    lockedCount > 0 && ent.tier !== "carpet" ? (
      <Squish style={styles.upsell} onPress={() => setShowPaywall(true)} testID="fonts-upsell-footer">
        <View style={styles.upsellIcon}>
          <Feather name="unlock" size={16} color={colors.brandPrimary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.upsellTitle}>
            {lockedCount} more font{lockedCount === 1 ? "" : "s"} in higher versions
          </Text>
          <Text style={styles.upsellHint}>See what Author, Studio and Carpet add.</Text>
        </View>
        <Feather name="chevron-right" size={18} color={colors.brandPrimary} />
      </Squish>
    ) : (
      <Pressable onPress={() => router.push("/licenses")} style={styles.footNote} testID="fonts-licenses-link">
        <Feather name="shield" size={12} color={colors.muted} />
        <Text style={styles.footNoteText}>
          Every font here is free and open source. <Text style={styles.footNoteLink}>See licences</Text>
        </Text>
      </Pressable>
    );

  const emptyState = isLoading ? (
    <View style={styles.centered}>
      <ActivityIndicator color={colors.brandPrimary} />
      <Text style={styles.centeredText}>Loading fonts…</Text>
    </View>
  ) : isError ? (
    <View style={styles.centered}>
      <Feather name="wifi-off" size={26} color={colors.muted} />
      <Text style={styles.centeredText}>Couldn&apos;t load the fonts.</Text>
      <Pressable onPress={() => refetch()} style={styles.ghostBtn}>
        <Text style={styles.ghostBtnText}>Try again</Text>
      </Pressable>
    </View>
  ) : (
    <View style={styles.centered} testID="fonts-empty-search">
      <Feather name="search" size={26} color={colors.muted} />
      <Text style={styles.centeredText}>
        {searching ? `No fonts match “${search.trim()}”` : "No fonts here"}
        {licence !== "ALL" ? ` with the ${licenceLabel(licence)} licence` : ""}.
      </Text>
      <Pressable
        onPress={() => {
          setSearch("");
          setCat("all");
          setLicence("ALL");
        }}
        style={styles.ghostBtn}
      >
        <Text style={styles.ghostBtnText}>Show all fonts</Text>
      </Pressable>
    </View>
  );

  return (
    <View style={[styles.container, { backgroundColor: bg, paddingTop: insets.top }]}>
      <AppHeader />

      {/* ── Fixed top: title + switch ── */}
      <View style={styles.top}>
        <View>
          <Text style={styles.eyebrow}>STEP 3</Text>
          <Text style={styles.pageTitle}>Fonts & page</Text>
        </View>
        <Segmented
          value={tab}
          onChange={(t) => {
            tap();
            setTab(t);
          }}
          colors={colors}
          options={[
            { key: "fonts", label: "Fonts", count: all.length || undefined, icon: "type" },
            { key: "page", label: "Page & size", icon: "file" },
          ]}
        />
      </View>

      {tab === "fonts" ? (
        <Animated.View key="fonts" entering={FadeIn.duration(180)} style={{ flex: 1 }}>
          <View style={styles.tools}>
            <SearchBar
              value={search}
              onChange={setSearch}
              colors={colors}
              filterActive={licence !== "ALL"}
              onFilter={() => {
                tap();
                setShowFilter(true);
              }}
            />
          </View>
          <View style={styles.catWrap}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.catScroll}
              contentContainerStyle={styles.catRow}
              keyboardShouldPersistTaps="handled"
              testID="fonts-category-chips"
            >
              {licence !== "ALL" ? (
                <Animated.View entering={FadeIn.duration(160)}>
                  <Pressable
                    onPress={() => {
                      tap();
                      setLicence("ALL");
                    }}
                    style={styles.activeFilter}
                    testID="fonts-licence-clear"
                    accessibilityLabel={`Licence filter ${licenceLabel(licence)}. Tap to remove.`}
                  >
                    <Feather name="shield" size={12} color={colors.brandPrimary} />
                    <Text style={styles.activeFilterText}>{licenceLabel(licence)}</Text>
                    <Feather name="x" size={13} color={colors.brandPrimary} />
                  </Pressable>
                </Animated.View>
              ) : null}
              {CATS.map((c) => {
                const on = cat === c.key;
                const n = catCounts[c.key] ?? 0;
                const dim = n === 0 && !on;
                return (
                  <Pressable
                    key={c.key}
                    onPress={() => pickCat(c.key)}
                    style={({ pressed }) => [
                      styles.cat,
                      on && styles.catOn,
                      dim && { opacity: 0.45 },
                      pressed && !on && { backgroundColor: colors.surfaceTertiary },
                    ]}
                    testID={`filter-chip-${c.key}`}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: on }}
                  >
                    <Text style={[styles.catText, on && styles.catTextOn]}>{c.label}</Text>
                    <Text style={[styles.catCount, on && styles.catCountOn]}>{n}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>

          <View style={{ flex: 1 }}>
            <Animated.FlatList
              ref={listRef}
              data={isLoading || isError ? [] : rows}
              keyExtractor={(r) => r.key}
              renderItem={renderItem}
              extraData={prefs.fontFamily}
              onScroll={onScroll}
              scrollEventThrottle={16}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              initialNumToRender={9}
              maxToRenderPerBatch={8}
              windowSize={9}
              onLayout={(e: LayoutChangeEvent) => setViewportH(e.nativeEvent.layout.height)}
              onContentSizeChange={(_w: number, h: number) => setContentH(h)}
              ListHeaderComponent={listHeader}
              ListEmptyComponent={emptyState}
              ListFooterComponent={rows.length ? listFooter : undefined}
              contentContainerStyle={[styles.listContent, { paddingBottom: bottomChrome + 40 }]}
              testID="fonts-list"
            />
            <EditorScrollRail
              scrollRef={listRef}
              scrollY={scrollY}
              viewportH={viewportH}
              contentH={contentH}
              headings={rail}
              pageBreaks={[]}
              accent={colors.brandPrimary}
            />
          </View>
        </Animated.View>
      ) : (
        <Animated.View key="page" entering={FadeIn.duration(180)} style={{ flex: 1 }}>
          <PagePanel
            colors={colors}
            bottomPad={bottomChrome + 40}
            focus={params.view === "page" ? params.focus : undefined}
            focusKey={params.k}
          />
        </Animated.View>
      )}

      {toast ? (
        <Animated.View
          entering={FadeInDown.duration(220)}
          exiting={FadeOutDown.duration(200)}
          pointerEvents="none"
          style={[styles.toast, { bottom: bottomChrome + 16 }]}
        >
          <View style={styles.toastIcon}>
            <Feather name="check" size={13} color="#fff" />
          </View>
          <Text style={styles.toastText} numberOfLines={1}>
            {toast}
          </Text>
        </Animated.View>
      ) : null}

      <FontSheet
        font={previewFont}
        isDefault={!!previewFont && previewFont.family === prefs.fontFamily}
        colors={colors}
        onClose={() => setPreviewFont(null)}
        onApply={applyFont}
        onLicense={(code) => {
          setPreviewFont(null);
          // Let the sheet finish closing before the next modal opens (iOS).
          setTimeout(() => openLicense(code), 450);
        }}
      />

      <FilterSheet
        visible={showFilter}
        value={licence}
        codes={licenceCodes}
        counts={licenceCounts}
        names={licenseMap}
        colors={colors}
        onChange={(v) => {
          tap();
          setLicence(v);
          listRef.current?.scrollToOffset({ offset: 0, animated: false });
        }}
        onClose={() => setShowFilter(false)}
        onAbout={(code) => {
          setShowFilter(false);
          setTimeout(() => openLicense(code), 450);
        }}
      />

      <LicenseSheet
        license={selectedLicense}
        colors={colors}
        onClose={() => setSelectedLicense(null)}
        onSeeAll={() => {
          setSelectedLicense(null);
          router.push("/licenses");
        }}
      />

      <Modal visible={showPaywall} transparent animationType="slide" onRequestClose={() => setShowPaywall(false)}>
        <Paywall visible={showPaywall} onClose={() => setShowPaywall(false)} />
      </Modal>
    </View>
  );
}

// ─── Pieces ──────────────────────────────────────────────────────────────

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** Pressable that springs down a touch when pressed. */
function Squish({
  children,
  style,
  onPress,
  onLongPress,
  disabled,
  testID,
  accessibilityLabel,
  to = 0.97,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  onLongPress?: () => void;
  disabled?: boolean;
  testID?: string;
  accessibilityLabel?: string;
  to?: number;
}) {
  const s = useSharedValue(1);
  const a = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  return (
    <AnimatedPressable
      onPress={onPress}
      onLongPress={onLongPress}
      disabled={disabled}
      delayLongPress={320}
      onPressIn={() => {
        s.value = withSpring(to, { damping: 18, stiffness: 420 });
      }}
      onPressOut={() => {
        s.value = withSpring(1, { damping: 14, stiffness: 300 });
      }}
      style={[style, a]}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
    >
      {children}
    </AnimatedPressable>
  );
}

/**
 * A server-drawn line of text in `family`, faded in over a plain-text
 * placeholder so the slot is never empty while the image travels.
 */
const FontLine = memo(function FontLine({
  family,
  text,
  size,
  width,
  height,
  fg = INK,
  bg = CARD_BG,
  placeholderColor,
  placeholderSize,
}: {
  family: string;
  text: string;
  size: number;
  width: number;
  height: number;
  fg?: string;
  bg?: string;
  placeholderColor: string;
  placeholderSize?: number;
}) {
  const uri = useMemo(() => previewUri(family, text, size, width, height, fg, bg), [family, text, size, width, height, fg, bg]);
  // Keyed by the image address so a new font starts from a clean slate.
  return (
    <FontLineImage
      key={uri}
      uri={uri}
      text={text}
      size={size}
      width={width}
      height={height}
      placeholderColor={placeholderColor}
      placeholderSize={placeholderSize}
    />
  );
});

function FontLineImage({
  uri,
  text,
  size,
  width,
  height,
  placeholderColor,
  placeholderSize,
}: {
  uri: string;
  text: string;
  size: number;
  width: number;
  height: number;
  placeholderColor: string;
  placeholderSize?: number;
}) {
  const o = useSharedValue(0);
  const [failed, setFailed] = useState(false);
  const img = useAnimatedStyle(() => ({ opacity: o.value }));
  const ph = useAnimatedStyle(() => ({ opacity: 1 - o.value }));
  return (
    <View style={{ width, height, overflow: "hidden" }}>
      <Animated.Text
        style={[
          fontLineStyles.placeholder,
          { color: failed ? "#57534E" : placeholderColor, fontSize: placeholderSize ?? Math.min(size * 0.72, 22), lineHeight: height },
          failed ? null : ph,
        ]}
        numberOfLines={1}
      >
        {text}
      </Animated.Text>
      {failed ? null : (
        <Animated.Image
          source={{ uri }}
          style={[{ width, height, position: "absolute", left: 0, top: 0 }, img]}
          onLoad={() => {
            o.value = withTiming(1, { duration: 220 });
          }}
          onError={() => setFailed(true)}
          accessibilityIgnoresInvertColors
        />
      )}
    </View>
  );
}

const fontLineStyles = StyleSheet.create({
  // The server pads its text 16px from the left; match it.
  placeholder: { position: "absolute", left: 16, right: 0, top: 0, fontWeight: "600" },
});

const FontCard = memo(function FontCard({
  font,
  locked,
  isDefault,
  colors,
  onPress,
  onPreview,
  onLicense,
}: {
  font: FontItem;
  locked: boolean;
  isDefault: boolean;
  colors: ThemeColors;
  onPress: (f: FontItem) => void;
  onPreview: (f: FontItem) => void;
  onLicense: (code: FontLicense) => void;
}) {
  return (
    <View style={localStyles.cardSlot}>
      <Squish
        onPress={() => onPress(font)}
        onLongPress={() => onPreview(font)}
        style={[
          localStyles.card,
          { borderColor: isDefault ? colors.brandPrimary : "rgba(0,0,0,0.05)" },
          isDefault && localStyles.cardDefault,
          locked && { opacity: 0.6 },
        ]}
        testID={`font-row-${font.family}`}
        accessibilityLabel={`${font.family}, ${font.category}${isDefault ? ", current default" : ""}. Tap to make it the default.`}
      >
        <View style={localStyles.cardBody}>
          <View style={localStyles.nameClip}>
            <FontLine
              family={font.family}
              text={font.family}
              size={27}
              width={300}
              height={42}
              placeholderColor={colors.borderStrong}
            />
          </View>
          <View style={localStyles.metaRow}>
            <Pressable
              onPress={() => onLicense(font.license)}
              hitSlop={8}
              style={[localStyles.licence, { backgroundColor: colors.surfaceTertiary }]}
              testID={`font-license-${font.family}`}
              accessibilityLabel={`Licence ${font.license_name}`}
            >
              <Text style={[localStyles.licenceText, { color: colors.onSurfaceSecondary }]}>{font.license}</Text>
            </Pressable>
            {locked ? (
              <View style={[localStyles.pill, { backgroundColor: colors.brandTertiary }]}>
                <Feather name="lock" size={10} color={colors.onBrandTertiary} />
                <Text style={[localStyles.pillText, { color: colors.onBrandTertiary }]}>
                  {TIER_INFO[font.min_tier as "author" | "studio" | "carpet"]?.name?.toUpperCase() ?? "LOCKED"}
                </Text>
              </View>
            ) : isDefault ? (
              <Animated.View entering={FadeIn.duration(200)} style={[localStyles.pill, { backgroundColor: colors.brandPrimary }]}>
                <Feather name="check" size={10} color="#fff" />
                <Text style={[localStyles.pillText, { color: "#fff" }]}>DEFAULT</Text>
              </Animated.View>
            ) : null}
            <Text style={[localStyles.metaText, { color: colors.muted }]} numberOfLines={1}>
              {font.description}
            </Text>
          </View>
        </View>
        <Pressable
          onPress={() => onPreview(font)}
          hitSlop={8}
          style={({ pressed }) => [
            localStyles.eye,
            { backgroundColor: pressed ? colors.brandTertiary : colors.surfaceSecondary },
          ]}
          testID={`font-preview-open-${font.family}`}
          accessibilityLabel={`Preview ${font.family}`}
        >
          <Feather name="eye" size={17} color={colors.brandPrimary} />
        </Pressable>
      </Squish>
    </View>
  );
});

function DefaultHero({
  family,
  font,
  size,
  page,
  density,
  colors,
  onPreview,
  onSetup,
}: {
  family: string;
  font: FontItem | null;
  size: number;
  page: string;
  density: Density;
  colors: ThemeColors;
  onPreview: () => void;
  onSetup: () => void;
}) {
  const { width: screenW } = useWindowDimensions();
  const paperW = Math.min(520, screenW - SIDE * 2 - 28);
  return (
    <Animated.View entering={FadeInDown.duration(380)} style={localStyles.heroWrap}>
      <LinearGradient
        colors={[colors.brandSecondary, colors.brandPrimary, "#C2410C"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[localStyles.hero, { shadowColor: colors.brandPrimary }]}
      >
        <View style={localStyles.heroOrb} />
        <LinearGradient
          colors={["rgba(255,255,255,0.28)", "rgba(255,255,255,0)"]}
          style={localStyles.heroGloss}
          pointerEvents="none"
        />
        <View style={localStyles.heroTop}>
          <View style={localStyles.heroBadge}>
            <Feather name="star" size={10} color="#fff" />
            <Text style={localStyles.heroBadgeText}>YOUR DEFAULTS</Text>
          </View>
          <Text style={localStyles.heroHint}>For new documents</Text>
        </View>

        <Pressable onPress={onPreview} disabled={!font} style={localStyles.paper} testID="fonts-default-card">
          {family ? (
            <FontLine
              family={family}
              text={family}
              size={34}
              width={paperW}
              height={52}
              placeholderColor="#D6D3D1"
              placeholderSize={24}
            />
          ) : (
            <Text style={localStyles.paperEmpty}>Pick a font below</Text>
          )}
          {family ? (
            <FontLine
              family={family}
              text="Your story starts here."
              size={16}
              width={paperW}
              height={26}
              fg="#57534E"
              placeholderColor="#E7E5E4"
              placeholderSize={13}
            />
          ) : null}
        </Pressable>

        <View style={localStyles.heroFoot}>
          <Pressable onPress={onSetup} style={localStyles.heroChips} hitSlop={6} testID="fonts-default-setup">
            <HeroChip icon="type" text={`${size} pt`} />
            <HeroChip icon="file" text={page} />
            <HeroChip icon="align-justify" text={DENSITY_LABEL[density]} />
          </Pressable>
          <Squish onPress={onPreview} disabled={!font} style={localStyles.heroBtn} to={0.9} accessibilityLabel="Preview your default font">
            <Feather name="eye" size={16} color={colors.brandPrimary} />
          </Squish>
        </View>
      </LinearGradient>
    </Animated.View>
  );
}

function HeroChip({ icon, text }: { icon: string; text: string }) {
  return (
    <View style={localStyles.heroChip}>
      <Feather name={icon as any} size={11} color="#fff" />
      <Text style={localStyles.heroChipText} numberOfLines={1}>
        {text}
      </Text>
    </View>
  );
}

function SearchBar({
  value,
  onChange,
  colors,
  filterActive,
  onFilter,
}: {
  value: string;
  onChange: (v: string) => void;
  colors: ThemeColors;
  filterActive: boolean;
  onFilter: () => void;
}) {
  const focus = useSharedValue(0);
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const boxStyle = useAnimatedStyle(() => ({
    borderColor: interpolateColor(focus.value, [0, 1], [colors.border, colors.brandPrimary]),
    shadowOpacity: interpolate(focus.value, [0, 1], [0.05, 0.18]),
  }));
  return (
    <Animated.View style={[localStyles.searchBox, { backgroundColor: "#FFFFFF", shadowColor: colors.brandPrimary }, boxStyle]}>
      <Feather name="search" size={17} color={colors.brandPrimary} />
      <TextInput
        ref={inputRef}
        value={value}
        onChangeText={onChange}
        placeholder="Search fonts by name or feel"
        placeholderTextColor={colors.muted}
        style={[localStyles.searchInput, { color: colors.onSurface }]}
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        onFocus={() => {
          focus.value = withTiming(1, { duration: 180 });
        }}
        onBlur={() => {
          focus.value = withTiming(0, { duration: 220 });
        }}
        testID="fonts-search-input"
      />
      {value.length > 0 ? (
        <Animated.View entering={FadeIn.duration(150)} exiting={FadeOut.duration(120)}>
          <Pressable
            onPress={() => {
              onChange("");
              inputRef.current?.blur();
            }}
            hitSlop={10}
            style={[localStyles.searchClear, { backgroundColor: colors.surfaceTertiary }]}
            testID="fonts-search-clear"
            accessibilityLabel="Clear search"
          >
            <Feather name="x" size={12} color={colors.onSurfaceSecondary} />
          </Pressable>
        </Animated.View>
      ) : null}
      <View style={[localStyles.searchDivider, { backgroundColor: colors.border }]} />
      <Pressable
        onPress={onFilter}
        hitSlop={8}
        style={({ pressed }) => [
          localStyles.filterBtn,
          { backgroundColor: filterActive ? colors.brandPrimary : colors.brandTertiary },
          pressed && { opacity: 0.7 },
        ]}
        testID="fonts-filter-button"
        accessibilityRole="button"
        accessibilityLabel={filterActive ? "Filter by licence, one filter on" : "Filter by licence"}
      >
        <Feather name="sliders" size={15} color={filterActive ? "#fff" : colors.brandPrimary} />
        {filterActive ? <View style={[localStyles.filterDot, { borderColor: "#fff", backgroundColor: "#1C1917" }]} /> : null}
      </Pressable>
    </Animated.View>
  );
}

function FilterSheet({
  visible,
  value,
  codes,
  counts,
  names,
  colors,
  onChange,
  onClose,
  onAbout,
}: {
  visible: boolean;
  value: "ALL" | FontLicense;
  codes: FontLicense[];
  counts: Record<string, number>;
  names: Map<string, LicenseDetail>;
  colors: ThemeColors;
  onChange: (v: "ALL" | FontLicense) => void;
  onClose: () => void;
  onAbout: (code: FontLicense) => void;
}) {
  const insets = useSafeAreaInsets();
  const options: ("ALL" | FontLicense)[] = ["ALL", ...codes];
  const shown = counts[value] ?? 0;
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={localStyles.scrim} onPress={onClose}>
        <Pressable style={[localStyles.sheet, { paddingBottom: insets.bottom + 14 }]} onPress={() => {}} testID="fonts-filter-sheet">
          <View style={[localStyles.grab, { backgroundColor: colors.border }]} />
          <View style={localStyles.sheetHead}>
            <View style={[localStyles.panelIcon, { backgroundColor: colors.brandTertiary }]}>
              <Feather name="sliders" size={15} color={colors.brandPrimary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[localStyles.sheetEyebrow, { color: colors.brandPrimary }]}>FILTER</Text>
              <Text style={[localStyles.sheetTitle, { color: colors.onSurface, fontSize: 19 }]}>Licence</Text>
            </View>
            {value !== "ALL" ? (
              <Pressable onPress={() => onChange("ALL")} hitSlop={10} testID="fonts-filter-reset">
                <Text style={[localStyles.resetText, { color: colors.brandPrimary }]}>Reset</Text>
              </Pressable>
            ) : null}
          </View>
          <Text style={[localStyles.filterIntro, { color: colors.muted }]}>
            Every font here is free to use. Licences only differ in the small print.
          </Text>
          {options.map((o) => {
            const on = o === value;
            const n = counts[o] ?? 0;
            const sub = o === "ALL" ? "Show every font" : names.get(o)?.name ?? "";
            return (
              <Pressable
                key={o}
                onPress={() => onChange(o)}
                style={({ pressed }) => [
                  localStyles.filterRow,
                  { borderColor: on ? colors.brandPrimary : colors.border, backgroundColor: on ? "#FFF7ED" : "#FFFFFF" },
                  pressed && !on && { backgroundColor: colors.surfaceSecondary },
                  n === 0 && !on && { opacity: 0.45 },
                ]}
                testID={`filter-chip-${o}`}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
              >
                <View style={[localStyles.radio, { borderColor: on ? colors.brandPrimary : colors.borderStrong }]}>
                  {on ? <View style={[localStyles.radioDot, { backgroundColor: colors.brandPrimary }]} /> : null}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[localStyles.filterLabel, { color: on ? colors.brandPrimary : colors.onSurface }]}>
                    {o === "ALL" ? "All licences" : licenceLabel(o)}
                  </Text>
                  {sub ? (
                    <Text style={[localStyles.filterSub, { color: colors.muted }]} numberOfLines={1}>
                      {sub}
                    </Text>
                  ) : null}
                </View>
                <Text style={[localStyles.filterCount, { color: on ? colors.brandPrimary : colors.muted }]}>{n}</Text>
                {o !== "ALL" ? (
                  <Pressable
                    onPress={() => onAbout(o)}
                    hitSlop={8}
                    style={localStyles.filterInfo}
                    accessibilityLabel={`About the ${licenceLabel(o)} licence`}
                  >
                    <Feather name="info" size={16} color={colors.muted} />
                  </Pressable>
                ) : (
                  <View style={localStyles.filterInfo} />
                )}
              </Pressable>
            );
          })}
          <Squish onPress={onClose} to={0.96} style={localStyles.applyWrap} testID="fonts-filter-done">
            <LinearGradient
              colors={[colors.brandSecondary, colors.brandPrimary]}
              start={{ x: 0, y: 0 }}
              end={{ x: 0, y: 1 }}
              style={localStyles.applyBtn}
            >
              <Text style={[localStyles.applyText, { color: "#fff" }]}>
                Show {shown} {shown === 1 ? "font" : "fonts"}
              </Text>
            </LinearGradient>
          </Squish>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function Segmented<K extends string>({
  value,
  onChange,
  options,
  colors,
}: {
  value: K;
  onChange: (k: K) => void;
  options: { key: K; label: string; count?: number; icon: string }[];
  colors: ThemeColors;
}) {
  const [w, setW] = useState(0);
  const idx = Math.max(0, options.findIndex((o) => o.key === value));
  const x = useSharedValue(0);
  const segW = w > 0 ? (w - 8) / options.length : 0;
  useEffect(() => {
    x.value = withSpring(idx * segW, { damping: 20, stiffness: 240, overshootClamping: true });
  }, [idx, segW, x]);
  const pill = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return (
    <View
      style={[localStyles.seg, { backgroundColor: colors.surfaceTertiary }]}
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      testID="fonts-tab-switch"
    >
      {segW > 0 ? (
        <Animated.View style={[localStyles.segPill, { width: segW }, pill]}>
          <LinearGradient
            colors={[colors.brandSecondary, colors.brandPrimary]}
            start={{ x: 0, y: 0 }}
            end={{ x: 0, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>
      ) : null}
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable
            key={o.key}
            onPress={() => onChange(o.key)}
            style={localStyles.segItem}
            testID={`fonts-tab-${o.key}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
          >
            <Feather name={o.icon as any} size={13} color={on ? colors.onBrandPrimary : colors.onSurfaceSecondary} />
            <Text style={[localStyles.segText, { color: on ? colors.onBrandPrimary : colors.onSurfaceSecondary }]} numberOfLines={1}>
              {o.label}
            </Text>
            {o.count != null ? (
              <View style={[localStyles.segCount, { backgroundColor: on ? "rgba(255,255,255,0.22)" : colors.surface }]}>
                <Text style={[localStyles.segCountText, { color: on ? colors.onBrandPrimary : colors.muted }]}>{o.count}</Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

// ─── Page & size ─────────────────────────────────────────────────────────

type PageFocus = "size" | "page" | "density";

function PagePanel({
  colors,
  bottomPad,
  focus,
  focusKey,
}: {
  colors: ThemeColors;
  bottomPad: number;
  focus?: string;
  focusKey?: string;
}) {
  const prefs = useWriterPrefs();
  // Scroll to the panel a shortcut asked for and give it a brief glow.
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const panelY = useRef<Partial<Record<PageFocus, number>>>({});
  const [lit, setLit] = useState<PageFocus | null>(null);
  const [laidOut, setLaidOut] = useState(0);
  const onPanel = (k: PageFocus) => (e: { nativeEvent: { layout: { y: number } } }) => {
    panelY.current[k] = e.nativeEvent.layout.y;
    setLaidOut((n) => n + 1);
  };
  const handled = useRef<string | undefined>(undefined);
  useEffect(() => {
    const f = focus as PageFocus | undefined;
    if (!f || !(f in { size: 1, page: 1, density: 1 })) return;
    const y = panelY.current[f];
    if (y == null || handled.current === `${f}:${focusKey}`) return;
    handled.current = `${f}:${focusKey}`;
    scrollRef.current?.scrollTo({ y: Math.max(0, y - 10), animated: true });
    setLit(f);
    const id = setTimeout(() => setLit(null), 1600);
    return () => clearTimeout(id);
  }, [focus, focusKey, laidOut]);
  const glow = (k: PageFocus) =>
    lit === k ? { borderColor: colors.brandPrimary, borderWidth: 2 } : null;
  const sizeIdx = Math.max(0, FONT_SIZES.indexOf(prefs.fontSize));
  const setSize = (n: FontSize) => {
    tap();
    prefs.setFontSize(n);
  };
  const step = (d: number) => {
    const next = FONT_SIZES[Math.min(FONT_SIZES.length - 1, Math.max(0, sizeIdx + d))];
    if (next !== prefs.fontSize) setSize(next);
  };
  const maxMm = 356;
  const { width: screenW } = useWindowDimensions();
  const sampleW = Math.min(700, screenW - SIDE * 2 - 30);

  return (
    <ScrollView
      ref={scrollRef}
      contentContainerStyle={[localStyles.pageScroll, { paddingBottom: bottomPad }]}
      showsVerticalScrollIndicator={false}
    >
      {/* Text size */}
      <View style={[localStyles.panel, glow("size")]} onLayout={onPanel("size")}>
        <PanelHead icon="type" title="Text size" hint="Body text in new documents" colors={colors} />
        {/* Drawn in the writer's default font, at the chosen size. */}
        <View style={localStyles.sample}>
          {prefs.fontFamily ? (
            <FontLine
              family={prefs.fontFamily}
              text="Your story starts here."
              size={Math.round(prefs.fontSize * 1.33)}
              width={sampleW}
              height={64}
              placeholderColor={colors.borderStrong}
              placeholderSize={prefs.fontSize}
            />
          ) : (
            <Text style={{ color: colors.onSurface, fontSize: prefs.fontSize, paddingLeft: 16 }} numberOfLines={1}>
              Your story starts here.
            </Text>
          )}
        </View>
        <View style={localStyles.stepRow}>
          <StepBtn icon="minus" disabled={sizeIdx === 0} onPress={() => step(-1)} colors={colors} label="Smaller" />
          <View style={localStyles.stepValue}>
            <Text style={[localStyles.stepNum, { color: colors.onSurface }]}>{prefs.fontSize}</Text>
            <Text style={[localStyles.stepUnit, { color: colors.muted }]}>pt</Text>
          </View>
          <StepBtn
            icon="plus"
            disabled={sizeIdx === FONT_SIZES.length - 1}
            onPress={() => step(1)}
            colors={colors}
            label="Bigger"
          />
        </View>
        <View style={localStyles.bars} testID="fonts-size-chips">
          {FONT_SIZES.map((n, i) => {
            const on = n === prefs.fontSize;
            const h = 10 + (i / (FONT_SIZES.length - 1)) * 30;
            return (
              <Pressable
                key={n}
                onPress={() => setSize(n as FontSize)}
                style={localStyles.barHit}
                hitSlop={{ top: 8, bottom: 8 }}
                testID={`size-chip-${n}`}
                accessibilityLabel={`${n} point`}
                accessibilityState={{ selected: on }}
              >
                <View
                  style={[
                    localStyles.bar,
                    { height: h, backgroundColor: on ? colors.brandPrimary : i < sizeIdx ? "#FDBA74" : colors.surfaceTertiary },
                  ]}
                />
                <Text style={[localStyles.barLabel, { color: on ? colors.brandPrimary : colors.muted }, on && { fontWeight: "800" }]}>
                  {n}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Page size */}
      <View style={[localStyles.panel, glow("page")]} onLayout={onPanel("page")}>
        <PanelHead icon="file" title="Page size" hint={PAGE_NOTE[prefs.pageSize]} colors={colors} />
        <View style={localStyles.pages} testID="fonts-page-chips">
          {PAGE_SIZES.map((p) => {
            const on = prefs.pageSize === p;
            const [w, h] = PAGE_MM[p];
            const scale = 66 / maxMm;
            return (
              <Squish
                key={p}
                onPress={() => {
                  tap();
                  prefs.setPageSize(p as PageSize);
                }}
                style={[
                  localStyles.pageTile,
                  { borderColor: on ? colors.brandPrimary : colors.border, backgroundColor: on ? "#FFF7ED" : "#FFFFFF" },
                ]}
                testID={`page-chip-${p}`}
                accessibilityLabel={`${p}, ${w} by ${h} millimetres`}
              >
                <View style={localStyles.pageStage}>
                  <View
                    style={[
                      localStyles.pageShape,
                      {
                        width: w * scale,
                        height: h * scale,
                        borderColor: on ? colors.brandPrimary : colors.borderStrong,
                        backgroundColor: on ? "#FFFFFF" : colors.surfaceSecondary,
                      },
                    ]}
                  >
                    {[0.7, 0.9, 0.8, 0.5].map((f, i) => (
                      <View
                        key={i}
                        style={[
                          localStyles.pageLine,
                          { width: `${f * 100}%` as any, backgroundColor: on ? "#FDBA74" : colors.border },
                        ]}
                      />
                    ))}
                  </View>
                </View>
                <Text style={[localStyles.tileTitle, { color: on ? colors.brandPrimary : colors.onSurface }]}>{p}</Text>
                <Text style={[localStyles.tileSub, { color: colors.muted }]}>
                  {w}×{h}
                </Text>
              </Squish>
            );
          })}
        </View>
      </View>

      {/* Density */}
      <View style={[localStyles.panel, glow("density")]} onLayout={onPanel("density")} testID="fonts-density-panel">
        <PanelHead icon="align-justify" title="Template density" hint={DENSITY_DESCRIPTION[prefs.density]} colors={colors} />
        <View style={localStyles.pages}>
          {DENSITIES.map((d) => {
            const on = prefs.density === d;
            const s = DENSITY_SCALE[d];
            return (
              <Squish
                key={d}
                onPress={() => {
                  tap();
                  prefs.setDensity(d);
                }}
                style={[
                  localStyles.pageTile,
                  { borderColor: on ? colors.brandPrimary : colors.border, backgroundColor: on ? "#FFF7ED" : "#FFFFFF" },
                ]}
                testID={`density-chip-${d}`}
              >
                <View style={[localStyles.densityStage, { gap: 3 + (s - 0.9) * 40 }]}>
                  {[1, 0.75, 0.9].map((f, i) => (
                    <View
                      key={i}
                      style={{
                        width: `${f * 100}%` as any,
                        height: (i === 0 ? 7 : 4) * s,
                        borderRadius: 2,
                        backgroundColor: on ? (i === 0 ? colors.brandPrimary : "#FDBA74") : colors.borderStrong,
                      }}
                    />
                  ))}
                </View>
                <Text style={[localStyles.tileTitle, { color: on ? colors.brandPrimary : colors.onSurface }]}>
                  {DENSITY_LABEL[d]}
                </Text>
                <Text style={[localStyles.tileSub, { color: colors.muted }]}>×{s.toFixed(1)}</Text>
              </Squish>
            );
          })}
        </View>
      </View>

      <View style={localStyles.pageNote}>
        <Feather name="info" size={13} color={colors.muted} />
        <Text style={[localStyles.pageNoteText, { color: colors.muted }]}>
          These are the starting settings for new documents. Saved automatically.
        </Text>
      </View>
    </ScrollView>
  );
}

function PanelHead({ icon, title, hint, colors }: { icon: string; title: string; hint: string; colors: ThemeColors }) {
  return (
    <View style={localStyles.panelHead}>
      <View style={[localStyles.panelIcon, { backgroundColor: colors.brandTertiary }]}>
        <Feather name={icon as any} size={15} color={colors.brandPrimary} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[localStyles.panelTitle, { color: colors.onSurface }]}>{title}</Text>
        <Text style={[localStyles.panelHint, { color: colors.muted }]} numberOfLines={1}>
          {hint}
        </Text>
      </View>
    </View>
  );
}

function StepBtn({
  icon,
  onPress,
  disabled,
  colors,
  label,
}: {
  icon: string;
  onPress: () => void;
  disabled: boolean;
  colors: ThemeColors;
  label: string;
}) {
  return (
    <Squish
      onPress={onPress}
      disabled={disabled}
      to={0.88}
      style={[localStyles.stepBtn, { backgroundColor: colors.brandTertiary }, disabled && { opacity: 0.4 }]}
      accessibilityLabel={label}
    >
      <Feather name={icon as any} size={18} color={colors.brandPrimary} />
    </Squish>
  );
}

// ─── Sheets ──────────────────────────────────────────────────────────────

function FontSheet({
  font,
  isDefault,
  colors,
  onClose,
  onApply,
  onLicense,
}: {
  font: FontItem | null;
  isDefault: boolean;
  colors: ThemeColors;
  onClose: () => void;
  onApply: (f: FontItem) => void;
  onLicense: (code: FontLicense) => void;
}) {
  const insets = useSafeAreaInsets();
  const { width: screenW, height: screenH } = useWindowDimensions();
  const w = Math.min(520, screenW - 48);
  // Keep the last font while the sheet slides away.
  const [shown, setShown] = useState<FontItem | null>(font);
  if (font && font !== shown) setShown(font);
  const f = font ?? shown;
  const ph = colors.surfaceTertiary;
  return (
    <Modal visible={!!font} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={localStyles.scrim} onPress={onClose}>
        <Pressable
          style={[localStyles.sheet, { paddingBottom: insets.bottom + 14, maxHeight: screenH * 0.86 }]}
          onPress={() => {}}
          testID="font-preview-card"
        >
          <View style={[localStyles.grab, { backgroundColor: colors.border }]} />
          {f ? (
            <>
              <View style={localStyles.sheetHead}>
                <View style={{ flex: 1 }}>
                  <Text style={[localStyles.sheetEyebrow, { color: colors.brandPrimary }]}>
                    {f.category.toUpperCase()}
                  </Text>
                  <Text style={[localStyles.sheetTitle, { color: colors.onSurface }]} numberOfLines={1}>
                    {f.family}
                  </Text>
                </View>
                <Pressable
                  onPress={onClose}
                  hitSlop={12}
                  style={[localStyles.sheetClose, { backgroundColor: colors.surfaceSecondary }]}
                  testID="font-preview-close"
                  accessibilityLabel="Close"
                >
                  <Feather name="x" size={18} color={colors.onSurface} />
                </Pressable>
              </View>

              <ScrollView style={{ flexGrow: 0 }} showsVerticalScrollIndicator={false}>
                <View style={localStyles.specimen}>
                  <FontLine family={f.family} text="Aa Gg" size={84} width={w} height={108} placeholderColor={ph} placeholderSize={40} />
                  <FontLine
                    family={f.family}
                    text="ABCDEFGHIJKLMNOPQRSTUVWXYZ"
                    size={19}
                    width={w}
                    height={30}
                    fg="#57534E"
                    placeholderColor={ph}
                    placeholderSize={13}
                  />
                  <FontLine
                    family={f.family}
                    text="abcdefghijklmnopqrstuvwxyz"
                    size={21}
                    width={w}
                    height={32}
                    fg="#57534E"
                    placeholderColor={ph}
                    placeholderSize={13}
                  />
                  <FontLine
                    family={f.family}
                    text={`0123456789 & !? .,;:'"`}
                    size={19}
                    width={w}
                    height={30}
                    fg="#57534E"
                    placeholderColor={ph}
                    placeholderSize={13}
                  />
                  <View style={[localStyles.specimenRule, { backgroundColor: colors.border }]} />
                  <FontLine
                    family={f.family}
                    text="A well-chosen typeface tells the story"
                    size={19}
                    width={w}
                    height={30}
                    placeholderColor={ph}
                    placeholderSize={13}
                  />
                  <FontLine
                    family={f.family}
                    text="before the reader reads a single line."
                    size={19}
                    width={w}
                    height={30}
                    placeholderColor={ph}
                    placeholderSize={13}
                  />
                </View>

                <Text style={[localStyles.sheetDesc, { color: colors.onSurfaceSecondary }]}>{f.description}</Text>
                <Pressable onPress={() => onLicense(f.license)} style={localStyles.sheetLicence} hitSlop={6}>
                  <Feather name="shield" size={13} color={colors.muted} />
                  <Text style={[localStyles.sheetLicenceText, { color: colors.muted }]}>
                    Free to use · {f.license_name}
                  </Text>
                  <Feather name="chevron-right" size={13} color={colors.muted} />
                </Pressable>
              </ScrollView>

              <Squish
                onPress={() => (isDefault ? onClose() : onApply(f))}
                to={0.96}
                style={localStyles.applyWrap}
                testID="font-preview-apply"
              >
                <LinearGradient
                  colors={isDefault ? [colors.surfaceTertiary, colors.surfaceTertiary] : [colors.brandSecondary, colors.brandPrimary]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 0, y: 1 }}
                  style={localStyles.applyBtn}
                >
                  <Feather name="check" size={16} color={isDefault ? colors.onSurfaceSecondary : "#fff"} />
                  <Text style={[localStyles.applyText, { color: isDefault ? colors.onSurfaceSecondary : "#fff" }]}>
                    {isDefault ? "This is your default" : "Use as default font"}
                  </Text>
                </LinearGradient>
              </Squish>
            </>
          ) : null}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function LicenseSheet({
  license,
  colors,
  onClose,
  onSeeAll,
}: {
  license: LicenseDetail | null;
  colors: ThemeColors;
  onClose: () => void;
  onSeeAll: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [shown, setShown] = useState<LicenseDetail | null>(license);
  if (license && license !== shown) setShown(license);
  const l = license ?? shown;
  return (
    <Modal visible={!!license} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={localStyles.scrim} onPress={onClose}>
        <Pressable style={[localStyles.sheet, { paddingBottom: insets.bottom + 14 }]} onPress={() => {}} testID="license-modal">
          <View style={[localStyles.grab, { backgroundColor: colors.border }]} />
          {l ? (
            <>
              <View style={localStyles.sheetHead}>
                <View style={[localStyles.panelIcon, { backgroundColor: colors.brandTertiary }]}>
                  <Feather name="shield" size={15} color={colors.brandPrimary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[localStyles.sheetEyebrow, { color: colors.brandPrimary }]}>LICENCE</Text>
                  <Text style={[localStyles.sheetTitle, { color: colors.onSurface, fontSize: 19 }]}>{l.name}</Text>
                </View>
                <Pressable
                  onPress={onClose}
                  hitSlop={12}
                  style={[localStyles.sheetClose, { backgroundColor: colors.surfaceSecondary }]}
                  accessibilityLabel="Close"
                >
                  <Feather name="x" size={18} color={colors.onSurface} />
                </Pressable>
              </View>
              <Text style={[localStyles.sheetDesc, { color: colors.onSurfaceSecondary, fontSize: 14.5, lineHeight: 21 }]}>
                {l.description}
              </Text>
              <View style={localStyles.licActions}>
                <Pressable
                  onPress={() => Linking.openURL(l.url)}
                  style={[localStyles.licBtn, { borderColor: colors.brandPrimary }]}
                  testID="license-link"
                >
                  <Feather name="external-link" size={14} color={colors.brandPrimary} />
                  <Text style={[localStyles.licBtnText, { color: colors.brandPrimary }]}>Read full licence</Text>
                </Pressable>
                <Pressable
                  onPress={onSeeAll}
                  style={[localStyles.licBtn, { borderColor: colors.border }]}
                  testID="license-see-all"
                >
                  <Feather name="list" size={14} color={colors.onSurfaceSecondary} />
                  <Text style={[localStyles.licBtnText, { color: colors.onSurfaceSecondary }]}>All licences</Text>
                </Pressable>
              </View>
            </>
          ) : null}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────

const stylesFor = (colors: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.surface },
    top: { paddingHorizontal: SIDE, paddingTop: 10, paddingBottom: 6, gap: 12 },
    eyebrow: { color: colors.brandPrimary, fontSize: 11, fontWeight: "800", letterSpacing: 2, marginBottom: 2 },
    pageTitle: { color: colors.onSurface, fontSize: 28, fontWeight: "800", letterSpacing: -0.8 },

    tools: { paddingHorizontal: SIDE, paddingTop: 6 },
    catWrap: { height: 52, justifyContent: "center" },
    catScroll: { flexGrow: 0 },
    catRow: { paddingHorizontal: SIDE, gap: 8, alignItems: "center" },
    cat: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      height: 34,
      paddingHorizontal: 13,
      borderRadius: 17,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: "#FFFFFF",
    },
    catOn: { backgroundColor: colors.brandPrimary, borderColor: colors.brandPrimary },
    activeFilter: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      height: 34,
      paddingHorizontal: 11,
      borderRadius: 17,
      borderWidth: 1.5,
      borderColor: colors.brandPrimary,
      backgroundColor: "#FFF7ED",
    },
    activeFilterText: { color: colors.brandPrimary, fontSize: 13.5, fontWeight: "800" },
    catText: { color: colors.onSurfaceSecondary, fontSize: 13.5, fontWeight: "700" },
    catTextOn: { color: "#fff" },
    catCount: { color: colors.muted, fontSize: 11.5, fontWeight: "700" },
    catCountOn: { color: "rgba(255,255,255,0.8)" },

    listContent: { width: "100%", maxWidth: 760, alignSelf: "center" },
    resultLine: { color: colors.muted, fontSize: 13, fontWeight: "600", paddingHorizontal: SIDE, paddingTop: 4, paddingBottom: 2 },

    section: {
      height: SECTION_H,
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingLeft: SIDE + 2,
      paddingRight: SIDE + 14,
      paddingTop: 8,
    },
    sectionText: { color: colors.onSurfaceSecondary, fontSize: 11, fontWeight: "800", letterSpacing: 1.4, flexShrink: 1 },
    sectionLine: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: colors.borderStrong },
    sectionCount: { color: colors.muted, fontSize: 11, fontWeight: "800" },

    upsell: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      marginHorizontal: SIDE,
      marginRight: SIDE + 10,
      marginTop: 8,
      padding: 14,
      borderRadius: 18,
      borderWidth: 1,
      borderStyle: "dashed",
      borderColor: colors.brandPrimary,
      backgroundColor: "#FFF7ED",
    },
    upsellIcon: {
      width: 34,
      height: 34,
      borderRadius: 17,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.brandTertiary,
    },
    upsellTitle: { color: colors.onSurface, fontSize: 14, fontWeight: "800" },
    upsellHint: { color: colors.muted, fontSize: 12, marginTop: 2 },
    footNote: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingTop: 14, paddingHorizontal: SIDE },
    footNoteText: { color: colors.muted, fontSize: 12 },
    footNoteLink: { color: colors.brandPrimary, fontWeight: "700" },

    centered: { alignItems: "center", justifyContent: "center", paddingTop: 60, gap: 10, paddingHorizontal: 36 },
    centeredText: { color: colors.muted, fontSize: 14, textAlign: "center" },
    ghostBtn: {
      marginTop: 4,
      paddingHorizontal: 16,
      height: 38,
      borderRadius: 19,
      justifyContent: "center",
      backgroundColor: colors.brandTertiary,
    },
    ghostBtnText: { color: colors.onBrandTertiary, fontSize: 14, fontWeight: "800" },

    toast: {
      position: "absolute",
      alignSelf: "center",
      maxWidth: "86%",
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingLeft: 8,
      paddingRight: 16,
      height: 40,
      borderRadius: 20,
      backgroundColor: "#1C1917",
      shadowColor: "#000",
      shadowOpacity: 0.25,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 6 },
      elevation: 8,
    },
    toastIcon: {
      width: 24,
      height: 24,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.brandPrimary,
    },
    toastText: { color: "#fff", fontSize: 13.5, fontWeight: "700", flexShrink: 1 },
  });

const SHADOW = {
  shadowColor: "#2B1B14",
  shadowOpacity: 0.07,
  shadowRadius: 10,
  shadowOffset: { width: 0, height: 4 },
  elevation: 2,
};

const localStyles = StyleSheet.create({
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    height: 48,
    paddingHorizontal: 16,
    borderRadius: 24,
    borderWidth: 1.5,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  searchInput: {
    flex: 1,
    fontSize: 16,
    padding: 0,
    height: "100%" as any,
    ...(Platform.OS === "web" ? ({ outlineStyle: "none" } as any) : null),
  },
  searchClear: { width: 22, height: 22, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  searchDivider: { width: 1, height: 22, marginLeft: 2 },
  filterBtn: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", marginRight: -8 },
  filterDot: { position: "absolute", top: 3, right: 3, width: 9, height: 9, borderRadius: 4.5, borderWidth: 1.5 },
  resetText: { fontSize: 14, fontWeight: "800" },
  filterIntro: { fontSize: 13, lineHeight: 18, marginBottom: 12 },
  filterRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingLeft: 14,
    paddingRight: 6,
    height: 60,
    borderRadius: 16,
    borderWidth: 1.5,
    marginBottom: 8,
  },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
  filterLabel: { fontSize: 15, fontWeight: "800" },
  filterSub: { fontSize: 12, marginTop: 1 },
  filterCount: { fontSize: 14, fontWeight: "800" },
  filterInfo: { width: 34, height: 34, alignItems: "center", justifyContent: "center" },

  seg: { flexDirection: "row", height: 42, borderRadius: 21, padding: 4 },
  segPill: {
    position: "absolute",
    top: 4,
    left: 4,
    bottom: 4,
    borderRadius: 17,
    overflow: "hidden",
    shadowColor: "#000",
    shadowOpacity: 0.15,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  segItem: { flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingHorizontal: 4 },
  segText: { fontSize: 13, fontWeight: "700", flexShrink: 1 },
  segCount: { minWidth: 22, height: 18, borderRadius: 9, paddingHorizontal: 6, alignItems: "center", justifyContent: "center" },
  segCountText: { fontSize: 11, fontWeight: "800" },

  // Hero
  heroWrap: { marginHorizontal: SIDE, marginRight: SIDE + 10, marginTop: 4, marginBottom: 4 },
  hero: {
    borderRadius: 24,
    padding: 14,
    overflow: "hidden",
    shadowOpacity: 0.3,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  heroOrb: {
    position: "absolute",
    right: -50,
    top: -60,
    width: 180,
    height: 180,
    borderRadius: 90,
    backgroundColor: "rgba(255,255,255,0.13)",
  },
  heroGloss: { position: "absolute", top: 0, left: 0, right: 0, height: "50%" as any },
  heroTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 },
  heroBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.2)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.3)",
  },
  heroBadgeText: { color: "#fff", fontSize: 10, fontWeight: "800", letterSpacing: 1.2 },
  heroHint: { color: "rgba(255,255,255,0.85)", fontSize: 12, fontWeight: "600" },
  paper: {
    backgroundColor: CARD_BG,
    borderRadius: 16,
    paddingVertical: 6,
    overflow: "hidden",
  },
  paperEmpty: { color: "#A8A29E", fontSize: 16, fontWeight: "600", padding: 16 },
  heroFoot: { flexDirection: "row", alignItems: "center", marginTop: 12, gap: 8 },
  heroChips: { flex: 1, flexDirection: "row", gap: 6, overflow: "hidden" },
  heroChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    height: 26,
    borderRadius: 13,
    backgroundColor: "rgba(255,255,255,0.18)",
  },
  heroChipText: { color: "#fff", fontSize: 12, fontWeight: "700" },
  heroBtn: {
    alignItems: "center",
    justifyContent: "center",
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#fff",
  },

  // Font cards
  cardSlot: { height: FONT_H, paddingHorizontal: SIDE, paddingRight: SIDE + 10, paddingBottom: 10 },
  card: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingLeft: 4,
    paddingRight: 10,
    borderRadius: 18,
    borderWidth: 1,
    backgroundColor: CARD_BG,
    ...SHADOW,
  },
  cardDefault: { borderWidth: 1.5, shadowColor: "#EA580C", shadowOpacity: 0.18 },
  cardBody: { flex: 1, minWidth: 0, justifyContent: "center" },
  nameClip: { height: 42, overflow: "hidden" },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 6, paddingLeft: 16, marginTop: 1 },
  metaText: { fontSize: 12, flexShrink: 1, marginTop: 3 },
  licence: { paddingHorizontal: 7, height: 18, borderRadius: 9, justifyContent: "center", marginTop: 3 },
  licenceText: { fontSize: 9.5, fontWeight: "800", letterSpacing: 0.5 },
  pill: { flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: 7, height: 18, borderRadius: 9, marginTop: 3 },
  pillText: { fontSize: 9.5, fontWeight: "800", letterSpacing: 0.5 },
  eye: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },

  // Page & size
  pageScroll: { paddingHorizontal: SIDE, paddingTop: 10, gap: 14, width: "100%", maxWidth: 760, alignSelf: "center" },
  panel: {
    padding: 14,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.05)",
    backgroundColor: "#FFFFFF",
    gap: 12,
    ...SHADOW,
  },
  panelHead: { flexDirection: "row", alignItems: "center", gap: 10 },
  panelIcon: { width: 32, height: 32, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  panelTitle: { fontSize: 15.5, fontWeight: "800" },
  panelHint: { fontSize: 12, marginTop: 1 },
  sample: {
    height: 84,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.06)",
    backgroundColor: CARD_BG,
    justifyContent: "center",
    overflow: "hidden",
  },
  stepRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 22 },
  stepBtn: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  stepValue: { flexDirection: "row", alignItems: "baseline", gap: 3, minWidth: 70, justifyContent: "center" },
  stepNum: { fontSize: 34, fontWeight: "800", letterSpacing: -1 },
  stepUnit: { fontSize: 14, fontWeight: "700" },
  bars: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", height: 62 },
  barHit: { flex: 1, alignItems: "center", justifyContent: "flex-end", gap: 5 },
  bar: { width: 10, borderRadius: 5 },
  barLabel: { fontSize: 10, fontWeight: "600" },
  pages: { flexDirection: "row", gap: 8 },
  pageTile: { flex: 1, alignItems: "center", paddingVertical: 10, borderRadius: 16, borderWidth: 1.5 },
  pageStage: { height: 72, justifyContent: "flex-end", alignItems: "center", marginBottom: 6 },
  pageShape: { borderWidth: 1.5, borderRadius: 4, paddingTop: 7, paddingHorizontal: 5, gap: 4 },
  pageLine: { height: 2.5, borderRadius: 1.25 },
  densityStage: { width: "62%" as any, height: 52, justifyContent: "center", marginBottom: 6 },
  tileTitle: { fontSize: 13.5, fontWeight: "800" },
  tileSub: { fontSize: 10.5, fontWeight: "600", marginTop: 1 },
  pageNote: { flexDirection: "row", alignItems: "center", gap: 6, justifyContent: "center", paddingHorizontal: 10 },
  pageNoteText: { fontSize: 12, textAlign: "center", flexShrink: 1 },

  // Sheets
  scrim: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(20,14,10,0.38)" },
  sheet: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 18,
    paddingTop: 8,
    width: "100%",
    maxWidth: 560,
    alignSelf: "center",
  },
  grab: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, marginBottom: 12 },
  sheetHead: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 8 },
  sheetEyebrow: { fontSize: 10, fontWeight: "800", letterSpacing: 1.6 },
  sheetTitle: { fontSize: 22, fontWeight: "800", letterSpacing: -0.4, marginTop: 1 },
  sheetClose: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  specimen: { marginLeft: -12, paddingVertical: 4 },
  specimenRule: { height: StyleSheet.hairlineWidth, marginVertical: 10, marginLeft: 12 },
  sheetDesc: { fontSize: 13.5, lineHeight: 19, marginTop: 8 },
  sheetLicence: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 10, paddingVertical: 4 },
  sheetLicenceText: { fontSize: 12.5, fontWeight: "600" },
  applyWrap: { marginTop: 14 },
  applyBtn: {
    height: 52,
    borderRadius: 26,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  applyText: { fontSize: 15.5, fontWeight: "800" },
  licActions: { flexDirection: "row", gap: 10, marginTop: 16, flexWrap: "wrap" },
  licBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    height: 40,
    borderRadius: 20,
    borderWidth: 1.5,
  },
  licBtnText: { fontSize: 13.5, fontWeight: "700" },
});
