// Settings → Preview Gallery (theme-grouped, 4-across, real PNG thumbs)
// -----------------------------------------------------------------------
// Grid layout:
//   7 Cover themes (Book · Report · Thesis · Proposal · Newsletter ·
//   Journal · Pitch Deck) × 7 variants = 49 cells
//   5 Monogram themes × 8 variants = 40 cells
// Each theme section renders 4-across so the writer sees chunky,
// readable thumbs. Row 1 shows variants 1-4, row 2 shows variants 5-7
// (covers) or 5-8 (monograms). Variant 1 is the hand-authored
// original, highlighted with an "ORIGINAL" chip.
//
// Thumbnails are drawn on the phone (TemplateThumb): papers from their
// SVG, covers from their own HTML. The old server PNGs needed Chromium on
// the backend and stayed blank on Windows. Tier blocks only start drawing
// once they scroll near the screen, so the page opens fast.
//
// Tap any slot → full-size preview modal.

import Feather from "@react-native-vector-icons/feather";
import { useQuery } from "@tanstack/react-query";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useCallback, useMemo, useRef, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from "react-native";

import { AppHeader } from "@/src/components/app-header";
import { TemplateThumb } from "@/src/components/template-thumb";
import * as themeModule from "@/src/theme";
import { api } from "@/src/lib/api";
import { useTheme, spacing } from "@/src/theme";

type GalleryItem = Awaited<ReturnType<typeof api.listTemplatesGallery>>[number];

const COLS = 4;
const CELL_GAP = 10;

// Brand orange on every version (derek, 15 Dec).
const MEE_ORANGE: string = (themeModule as any).mee?.orange ?? "#D2642D";
const MEE_TINT: string = (themeModule as any).mee?.orangeTint ?? "#FBE6D8";

const COVER_THEME_ORDER = [
  { key: "book",       label: "Book" },
  { key: "report",     label: "Report" },
  { key: "thesis",     label: "Thesis" },
  { key: "proposal",   label: "Proposal" },
  { key: "newsletter", label: "Newsletter" },
  { key: "journal",    label: "Journal" },
  { key: "pitch",      label: "Pitch Deck" },
] as const;

const MONO_THEME_ORDER = [
  { key: "botanical",  label: "Botanical" },
  { key: "deco",       label: "Deco" },
  { key: "quill",      label: "Quill" },
  { key: "ribbon",     label: "Ribbon" },
  { key: "swoosh",     label: "Swoosh" },
];

const TIER_ORDER = [
  { key: "blueprint", label: "V1 · Blueprint" },
  { key: "author",    label: "V2 · Author" },
  { key: "studio",    label: "V3 · Studio" },
  { key: "carpet",    label: "V4 · Carpet" },
  // V5 (Extant) and V6 (Terra) templates still live on the backend
  // and in /app/memory/plans.md, but they're hidden from the public
  // Preview Gallery until those tiers actually ship. See user
  // request on 2026-10-11.
] as const;

const TIER_LABEL: Record<string, string> = {  // kept for future external use
  blueprint: "BP", author: "AU", studio: "ST", carpet: "CA",
  publisher: "V5", v6: "V6", extant: "V5", terra: "V6",
};
void TIER_LABEL;

function tierColor(colors: ReturnType<typeof useTheme>["colors"], tier: string | null | undefined): string {
  switch (tier) {
    case "blueprint": return colors.brandPrimary;
    case "author":    return "#C9A227";
    case "studio":    return "#8CA86E";
    case "carpet":    return "#5A1F2B";
    case "publisher":
    case "extant":    return "#4C1D95";
    case "v6":
    case "terra":     return "#111827";
    default:          return colors.muted;
  }
}

export default function PreviewGalleryScreen() {
  const { colors: themeColors } = useTheme();
  const colors = useMemo(
    () => ({ ...themeColors, brandPrimary: MEE_ORANGE, onBrand: "#FFFFFF", brandTertiary: MEE_TINT }),
    [themeColors],
  );
  const styles = makeStyles(colors);
  const { width, height: screenH } = useWindowDimensions();
  // Lazy drawing: a tier block starts drawing once it comes within a
  // screen of the viewport, and stays drawn after that.
  const [scrollY, setScrollY] = useState(0);
  const blockY = useRef<Record<string, { y: number; h: number }>>({});
  const [seen, setSeen] = useState<Record<string, true>>({});
  const markSeen = useCallback(
    (y: number) => {
      const top = y - screenH * 0.5;
      const bottom = y + screenH * 2;
      const add: Record<string, true> = {};
      for (const [k, b] of Object.entries(blockY.current)) {
        if (b.y + b.h >= top && b.y <= bottom) add[k] = true;
      }
      setSeen((prev) => {
        const missing = Object.keys(add).filter((k) => !prev[k]);
        return missing.length ? { ...prev, ...add } : prev;
      });
    },
    [screenH],
  );
  const params = useLocalSearchParams<{ focus?: string; from?: string }>();
  const focus = (params?.focus ?? "").toString().trim().toLowerCase() || null;
  const from = (params?.from ?? "").toString().trim().toLowerCase() || null;
  const [selected, setSelected] = useState<GalleryItem | null>(null);
  // Focus matching: a tier key (blueprint/author/.../terra) filters
  // which tier blocks render; a theme key filters cells within every
  // tier so marketing screenshots can still pick one theme.
  const focusIsTier = focus
    ? TIER_ORDER.some((t) => t.key === focus)
    : false;
  const focusIsMonoTheme = focus
    ? MONO_THEME_ORDER.some((m) => m.key === focus)
    : false;
  const defaultType: "cover" | "monogram_paper" = focusIsMonoTheme
    ? "monogram_paper"
    : "cover";
  const [activeType, setActiveType] = useState<"cover" | "monogram_paper">(defaultType);

  const galleryQuery = useQuery({
    queryKey: ["templates-gallery"],
    queryFn: () => api.listTemplatesGallery(),
    staleTime: 1000 * 60 * 5,
  });

  const data = useMemo(() => galleryQuery.data ?? [], [galleryQuery.data]);

  // Group by TIER (version) so writers see "V1 Blueprint 10 covers"
  // rather than "Book 7 variants". Within each tier the cells are
  // sorted by catalog theme order then variant, matching how the
  // body-template catalog is organised across versions in Settings.
  const grouped = useMemo(() => {
    const themeOrder = activeType === "cover" ? COVER_THEME_ORDER : MONO_THEME_ORDER;
    const tiers = focusIsTier ? TIER_ORDER.filter((t) => t.key === focus) : TIER_ORDER;
    return tiers.map(({ key, label }) => ({
      key,
      label,
      items: data
        .filter((t) => t.type === activeType)
        .filter((t) => (t.min_tier ?? "blueprint") === key)
        // When a theme focus is active, keep only cells of that theme.
        .filter((t) => (focus && !focusIsTier ? t.theme === focus : true))
        .sort((a, b) => {
          const aIdx = a.theme ? themeOrder.findIndex((o) => o.key === a.theme) : 999;
          const bIdx = b.theme ? themeOrder.findIndex((o) => o.key === b.theme) : 999;
          if (aIdx !== bIdx) return aIdx - bIdx;
          return (a.variant ?? 0) - (b.variant ?? 0);
        }),
    }));
  }, [data, activeType, focus, focusIsTier]);

  // Theme-label lookup — the within-cell identifier under the new
  // group-by-tier layout.
  const themeLabelFor = (themeKey: string | null | undefined): string => {
    if (!themeKey) return "Standalone";
    const all = [...COVER_THEME_ORDER, ...MONO_THEME_ORDER];
    const match = all.find((o) => o.key === themeKey);
    return match?.label ?? themeKey;
  };

  // Set of tier keys we actually render in Preview — used to keep
  // top-level totals / escape-chip counts honest (ignoring V5/V6
  // reserved tiers which are hidden from this gallery).
  const visibleTierKeys = useMemo(
    () => new Set(TIER_ORDER.map((t) => t.key as string)),
    [],
  );
  const inVisibleTier = useCallback(
    (t: { min_tier?: string | null }) =>
      visibleTierKeys.has(((t.min_tier ?? "blueprint") as string)),
    [visibleTierKeys],
  );

  const totalCovers = data.filter((t) => t.type === "cover" && inVisibleTier(t)).length;
  const totalMonograms = data.filter((t) => t.type === "monogram_paper" && inVisibleTier(t)).length;
  const totalShipped = data
    .filter((t) => t.type === activeType && inVisibleTier(t) && !t.pending_design).length;
  const totalPending = data
    .filter((t) => t.type === activeType && inVisibleTier(t) && t.pending_design).length;
  // Count visible in the current filter (if any).
  const visibleInActiveType = grouped.reduce((n, g) => n + g.items.length, 0);
  const filterActive = focus !== null;

  // Cell size: 4-across, letter-paper aspect, capped by viewport.
  const sidePad = spacing.md * 2;
  const availW = Math.max(320, width - sidePad);
  const cellW = Math.floor((availW - CELL_GAP * (COLS - 1)) / COLS);
  const cellH = Math.floor(cellW * 1.32);

  const renderCell = (item: GalleryItem, live: boolean) => {
    const shipped = !item.pending_design;
    const themeLabel = themeLabelFor(item.theme);
    return (
      <TouchableOpacity
        key={item.id}
        style={[styles.cell, { width: cellW, height: cellH + 42 }, shipped && styles.cellShipped]}
        onPress={() => setSelected(item)}
        testID={`preview-gallery-cell-${item.id}`}
      >
        <TemplateThumb
          id={item.id}
          width={cellW - (shipped ? 4 : 2)}
          height={cellH}
          live={live}
          spinner={MEE_ORANGE}
        />
        <View style={styles.cellMeta}>
          <View style={styles.cellRow}>
            <Text style={styles.cellTheme} numberOfLines={1}>
              {themeLabel}
            </Text>
            <Text style={styles.cellSlot}>#{item.slot ?? "—"}</Text>
          </View>
          <View style={styles.cellRow}>
            <Text style={styles.cellPalette} numberOfLines={1}>
              {item.variant === 1 ? "ORIGINAL" : `v${item.variant ?? "?"}`}
              {item.palette ? ` · ${item.palette}` : ""}
            </Text>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  // Dynamic title. When the writer is viewing a single tier the
  // header reads "Preview V.1 Gallery" (or V.2, V.3, …) so they
  // always know which version they're inside.
  const TIER_VERSION_NUM: Record<string, string> = {
    blueprint: "1",
    author: "2",
    studio: "3",
    carpet: "4",
    extant: "5",
    terra: "6",
  };
  const headerTitle =
    focus && TIER_VERSION_NUM[focus]
      ? `Preview V.${TIER_VERSION_NUM[focus]} Gallery`
      : "Preview Gallery";
  const headerSubtitle =
    focus && TIER_VERSION_NUM[focus]
      ? `Signature covers and monograms for V.${TIER_VERSION_NUM[focus]}`
      : "Themes × variants · tap any slot for a full preview";

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ headerShown: false }} />
      <AppHeader
        title={headerTitle}
        subtitle={headerSubtitle}
      />

      {/* Dynamic page title — reads "Preview V.1 Gallery" through
          "Preview V.6 Gallery" when the writer is filtered to a tier,
          and just "Preview Gallery" when they're seeing the full
          catalogue. Lives inside the scroll area so the tier switcher
          still pins near the top. */}
      <View style={styles.pageTitleRow}>
        <Text style={styles.pageTitle}>{headerTitle}</Text>
        {headerSubtitle ? (
          <Text style={styles.pageSubtitle}>{headerSubtitle}</Text>
        ) : null}
      </View>

      <View style={styles.switcher}>
        <TouchableOpacity
          style={[styles.switcherTab, activeType === "cover" && styles.switcherTabActive]}
          onPress={() => {
            setActiveType("cover");
            // Any time the writer taps a tab, drop the current focus
            // filter — the tab click doubles as a "show everything in
            // this type" action.
            if (filterActive) {
              router.setParams({ focus: "" } as any);
            }
          }}
          testID="preview-gallery-switch-covers"
        >
          <Feather name="book-open" size={14} color={activeType === "cover" ? colors.onBrand : colors.onSurface} />
          <Text style={[styles.switcherTabLabel, activeType === "cover" && styles.switcherTabLabelActive]}>
            Covers · {totalCovers}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.switcherTab, activeType === "monogram_paper" && styles.switcherTabActive]}
          onPress={() => {
            setActiveType("monogram_paper");
            if (filterActive) {
              router.setParams({ focus: "" } as any);
            }
          }}
          testID="preview-gallery-switch-monograms"
        >
          <Feather name="layers" size={14} color={activeType === "monogram_paper" ? colors.onBrand : colors.onSurface} />
          <Text style={[styles.switcherTabLabel, activeType === "monogram_paper" && styles.switcherTabLabelActive]}>
            Monograms · {totalMonograms}
          </Text>
        </TouchableOpacity>
        <View style={styles.legend}>
          <Text style={styles.legendText}>
            <Text style={{ fontWeight: "900" }}>{totalShipped}</Text> ship · {" "}
            <Text style={{ fontWeight: "900" }}>{totalPending}</Text> pend
          </Text>
        </View>
      </View>

      {/* Clear-filter chip — appears whenever a `?focus=` is active so
          the writer can escape the current tier/theme view and see the
          full catalogue without using the back button. The chip reads
          "Show all 50 covers" or "Show all 40 monograms" depending on
          which tab is active. */}
      {filterActive ? (
        <View style={styles.filterChipRow}>
          <View style={styles.filterInfo}>
            <Feather name="filter" size={12} color={colors.muted} />
            <Text style={styles.filterInfoText}>
              Filtered — {visibleInActiveType} shown
            </Text>
          </View>
          <TouchableOpacity
            style={styles.clearFilterChip}
            onPress={() => router.setParams({ focus: "" } as any)}
            testID="preview-gallery-clear-filter"
          >
            <Feather name="x" size={11} color={colors.onBrand} />
            <Text style={styles.clearFilterChipText}>
              Show all {activeType === "cover" ? totalCovers : totalMonograms}{" "}
              {activeType === "cover" ? "covers" : "monograms"}
            </Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {/* Return-trip pill — shown whenever the writer arrived here from
          a known entry point (Versions marketing bullet, Feature Card
          hero). One tap returns them to where they were without
          back-stack confusion. */}
      {from === "versions" || from === "feature-card" ? (
        <TouchableOpacity
          style={styles.returnPill}
          onPress={() => {
            if (router.canGoBack()) router.back();
            else if (from === "feature-card") router.push("/feature-card" as any);
            else router.push("/versions" as any);
          }}
          testID="preview-gallery-return"
        >
          <Feather name="arrow-left" size={13} color={colors.onBrand} />
          <Text style={styles.returnPillText}>
            {from === "feature-card" ? "Return to Feature Card" : "Return to Versions"}
          </Text>
        </TouchableOpacity>
      ) : null}

      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator
        scrollEventThrottle={120}
        onScroll={(e) => {
          const y = e.nativeEvent.contentOffset.y;
          if (Math.abs(y - scrollY) > 80) {
            setScrollY(y);
            markSeen(y);
          }
        }}
      >
        {grouped.map((g) => {
          const isReserved = g.key === "extant" || g.key === "terra";
          const tintColor = tierColor(colors, g.key);
          return (
            <View
              key={`${activeType}-${g.key}`}
              style={styles.themeBlock}
              onLayout={(e) => {
                const { y, height: h } = e.nativeEvent.layout;
                blockY.current[g.key] = { y, h };
                markSeen(scrollY);
              }}
            >
              <View
                style={[
                  styles.tierHeader,
                  { borderLeftColor: tintColor },
                  isReserved && styles.tierHeaderReserved,
                ]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={[styles.themeTitle, isReserved && styles.tierTitleReserved]}>
                    {g.label}
                  </Text>
                  <Text style={styles.themeCount}>
                    {g.items.length} {activeType === "cover" ? "covers" : "monograms"}
                    {isReserved
                      ? g.key === "terra"
                        ? " · unlocks with V.6 Terra"
                        : " · unlocks with V.5 Extant"
                      : ""}
                  </Text>
                </View>
                {isReserved ? (
                  <View style={styles.reservedPill}>
                    <Text style={styles.reservedPillText}>RESERVED</Text>
                  </View>
                ) : null}
              </View>
              <View style={styles.gridRow}>
                {g.items.map((it) => renderCell(it, !!seen[g.key]))}
              </View>
            </View>
          );
        })}
        <View style={{ height: 48 }} />
      </ScrollView>

      {/* Preview modal */}
      <Modal
        visible={!!selected}
        transparent
        animationType="fade"
        onRequestClose={() => setSelected(null)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setSelected(null)}>
          <Pressable style={styles.modalCard} onPress={() => {}}>
            <View style={styles.modalHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>{selected?.name}</Text>
                <Text style={styles.modalSubtitle}>
                  {selected?.theme ? `Theme: ${selected.theme}` : "Standalone"} ·{" "}
                  Variant {selected?.variant ?? "?"} · {selected?.palette ?? "—"}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setSelected(null)} hitSlop={10}>
                <Feather name="x" size={20} color={colors.onSurface} />
              </TouchableOpacity>
            </View>
            {selected ? (
              <View style={styles.modalThumbWrap}>
                <TemplateThumb
                  key={selected.id}
                  id={selected.id}
                  width={Math.min(300, width - 80)}
                  height={Math.round(Math.min(300, width - 80) * 1.3)}
                  spinner={MEE_ORANGE}
                  style={styles.modalThumb}
                />
              </View>
            ) : null}
            <View style={styles.modalMeta}>
              {selected?.pending_design ? (
                // These items ARE already designated — they live in a
                // reserved tier (V.5 Extant or V.6 Terra). The restriction
                // isn't that they lack a tier assignment; they can't be
                // picked because the version they belong to hasn't shipped
                // yet. State that plainly instead of calling it "pending".
                <Text style={styles.modalPending}>
                  {selected.min_tier === "terra"
                    ? "Reserved for V.6 Terra — unlocks when V.6 ships."
                    : "Reserved for V.5 Extant — unlocks when V.5 ships."}
                </Text>
              ) : (
                <Text style={styles.modalShipped}>
                  Available at {selected?.min_tier?.toUpperCase() ?? "—"}.
                </Text>
              )}
            </View>
            <TouchableOpacity
              style={styles.modalClose}
              onPress={() => {
                setSelected(null);
                router.push("/versions" as any);
              }}
            >
              <Text style={styles.modalCloseText}>Compare App Versions</Text>
              <Feather name="arrow-right" size={14} color={colors.onBrand} />
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

function makeStyles(colors: ReturnType<typeof useTheme>["colors"]) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    pageTitleRow: {
      paddingHorizontal: spacing.md,
      paddingTop: 10,
      paddingBottom: 4,
    },
    pageTitle: {
      color: colors.onSurface,
      fontSize: 20,
      fontWeight: "900",
      letterSpacing: 1,
    },
    pageSubtitle: {
      color: colors.muted,
      fontSize: 11,
      marginTop: 2,
      letterSpacing: 1,
    },
    scroll: { paddingHorizontal: spacing.md, paddingTop: 8, paddingBottom: spacing.lg },
    switcher: {
      flexDirection: "row", alignItems: "center", gap: 6,
      paddingHorizontal: spacing.md, paddingVertical: 8,
      backgroundColor: colors.surface,
      borderBottomWidth: 1, borderBottomColor: colors.border,
    },
    switcherTab: {
      flexDirection: "row", justifyContent: "center", alignItems: "center",
      gap: 6, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10,
      backgroundColor: colors.surfaceSecondary,
      borderWidth: 1, borderColor: colors.border,
    },
    switcherTabActive: { backgroundColor: colors.brandPrimary, borderColor: colors.brandPrimary },
    switcherTabLabel: { color: colors.onSurface, fontWeight: "700", fontSize: 13 },
    switcherTabLabelActive: { color: colors.onBrand },
    legend: { marginLeft: "auto" },
    legendText: { color: colors.muted, fontSize: 11, letterSpacing: 1, textTransform: "uppercase" },
    returnPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      alignSelf: "flex-start",
      marginHorizontal: spacing.md,
      marginBottom: 10,
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 999,
      backgroundColor: colors.brandPrimary,
    },
    returnPillText: {
      color: colors.onBrand,
      fontSize: 11,
      fontWeight: "900",
      letterSpacing: 1,
      textTransform: "uppercase",
    },
    filterChipRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
      flexWrap: "wrap",
      marginHorizontal: spacing.md,
      marginBottom: 10,
      paddingHorizontal: 10,
      paddingVertical: 6,
      backgroundColor: colors.surfaceSecondary,
      borderRadius: 6,
    },
    filterInfo: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    filterInfoText: {
      color: colors.muted,
      fontSize: 11,
      fontWeight: "700",
      letterSpacing: 1,
      textTransform: "uppercase",
    },
    clearFilterChip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 999,
      backgroundColor: colors.brandPrimary,
    },
    clearFilterChipText: {
      color: colors.onBrand,
      fontSize: 10,
      fontWeight: "900",
      letterSpacing: 0.8,
      textTransform: "uppercase",
    },
    themeBlock: { marginBottom: 20 },
    themeHeader: {
      flexDirection: "row", justifyContent: "space-between", alignItems: "baseline",
      marginBottom: 8, paddingHorizontal: 2,
    },
    tierHeader: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingVertical: 8,
      paddingHorizontal: 10,
      marginBottom: 10,
      borderLeftWidth: 4,
      backgroundColor: colors.surfaceSecondary,
      borderRadius: 6,
    },
    tierHeaderReserved: {
      backgroundColor: colors.surface,
      opacity: 0.75,
    },
    tierTitleReserved: {
      color: colors.muted,
    },
    reservedPill: {
      backgroundColor: colors.onSurface,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 4,
    },
    reservedPillText: {
      color: colors.surface,
      fontSize: 9,
      fontWeight: "900",
      letterSpacing: 2,
    },
    themeTitle: { fontSize: 16, fontWeight: "900", color: colors.onSurface, letterSpacing: 1 },
    themeCount: { fontSize: 11, fontWeight: "600", color: colors.muted, letterSpacing: 2, textTransform: "uppercase" },
    gridRow: { flexDirection: "row", flexWrap: "wrap", gap: CELL_GAP },
    cell: {
      backgroundColor: colors.surface, borderRadius: 10,
      borderWidth: 1, borderColor: colors.border, overflow: "hidden",
      opacity: 0.85,
    },
    cellShipped: { opacity: 1, borderColor: colors.brandPrimary, borderWidth: 2 },
    thumb: { backgroundColor: "#FFFFFF" },
    cellMeta: {
      padding: 6, gap: 2,
      backgroundColor: colors.surface,
      borderTopWidth: 1, borderTopColor: colors.border,
    },
    cellRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
    cellVariant: { color: colors.onSurface, fontSize: 10, fontWeight: "900", letterSpacing: 1 },
    cellTheme: { flex: 1, color: colors.onSurface, fontSize: 11, fontWeight: "900", letterSpacing: 0.5, marginRight: 4 },
    cellSlot: { color: colors.muted, fontSize: 10, fontWeight: "700", fontVariant: ["tabular-nums"] },
    cellPalette: { flex: 1, color: colors.muted, fontSize: 9, marginRight: 4 },
    chip: { paddingHorizontal: 5, paddingVertical: 1, borderRadius: 999 },
    chipText: { color: "#FFFFFF", fontSize: 8, fontWeight: "900", letterSpacing: 0.5 },
    chipPending: {
      paddingHorizontal: 5, paddingVertical: 1, borderRadius: 999,
      backgroundColor: colors.surfaceSecondary,
      borderWidth: 1, borderColor: colors.border,
    },
    chipPendingText: { color: colors.muted, fontSize: 10, fontWeight: "900" },
    modalBackdrop: {
      flex: 1, backgroundColor: "rgba(0,0,0,0.6)",
      justifyContent: "center", alignItems: "center", padding: spacing.lg,
    },
    modalCard: { width: "100%", maxWidth: 540, backgroundColor: colors.surface, borderRadius: 12, overflow: "hidden" },
    modalHeader: {
      flexDirection: "row", alignItems: "flex-start", gap: 8,
      padding: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.border,
    },
    modalTitle: { color: colors.onSurface, fontSize: 16, fontWeight: "800" },
    modalSubtitle: { color: colors.muted, fontSize: 12, marginTop: 2 },
    modalThumbWrap: { alignItems: "center", backgroundColor: colors.surfaceSecondary, paddingVertical: spacing.md },
    modalThumb: {
      borderRadius: 6,
      shadowColor: "#000",
      shadowOpacity: 0.15,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 6 },
    },
    modalMeta: { padding: spacing.md },
    modalPending: { color: colors.muted, fontSize: 13, fontStyle: "italic" },
    modalShipped: { color: colors.onSurface, fontSize: 13, fontWeight: "700" },
    modalClose: {
      flexDirection: "row", alignItems: "center", justifyContent: "center",
      gap: 6, padding: 14, backgroundColor: colors.brandPrimary,
    },
    modalCloseText: { color: colors.onBrand, fontWeight: "800", fontSize: 13, letterSpacing: 1, textTransform: "uppercase" },
  });
}
