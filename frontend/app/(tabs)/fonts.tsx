// Font Library — browse all bundled free/open-source fonts. Filter by
// license using the sticky chip row at the top. Each row previews the font
// name rendered *in* that font by loading the .ttf on the fly via
// expo-font. Tapping a row sets that font as the app default for new
// documents (persisted in local storage).

import Feather from "@react-native-vector-icons/feather";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Linking, Modal, Pressable, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useBottomTabBarHeight } from "expo-router/build/react-navigation/bottom-tabs";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppHeader } from "@/src/components/app-header";
import { FontPreviewImage } from "@/src/components/font-preview-image";
import { Paywall } from "@/src/components/paywall";
import { api, FontItem, FontLicense, LicenseDetail } from "@/src/lib/api";
import { useBackground } from "@/src/lib/background";
import { useEntitlements, tierRank } from "@/src/lib/entitlements";
import { TIER_INFO, type Tier } from "@/src/lib/iap";
import { loadGoogleFont } from "@/src/lib/font-loader";
import { FONT_SIZES, PAGE_SIZES, useWriterPrefs, type FontSize, type PageSize } from "@/src/lib/writer-prefs";
import {
  DENSITIES,
  DENSITY_DESCRIPTION,
  DENSITY_LABEL,
  DENSITY_SCALE,
} from "@/src/lib/density-scale";
import { usesNativeTabs } from "@/src/navigation";
import { makeStyles, spacing, useTheme } from "@/src/theme";
import { AppScrollView as ScrollView } from "@/src/components/app-scroll-view";
import { AppFlatList as FlatList } from "@/src/components/app-flat-list";

type FilterKey = "ALL" | FontLicense;

const FILTERS: { key: FilterKey; label: string }[] = [
  { key: "ALL", label: "All" },
  { key: "OFL", label: "OFL" },
  { key: "APACHE", label: "Apache" },
  { key: "UBUNTU", label: "Ubuntu" },
  { key: "MIT", label: "MIT" },
  { key: "PUBLIC", label: "Public" },
];

export default function FontsScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const tabBarHeight = useBottomTabBarHeight() ?? 0;
  const bottomChrome = usesNativeTabs ? insets.bottom : 0;
  const { bg } = useBackground();
  const ent = useEntitlements();
  const prefs = useWriterPrefs();

  const [filter, setFilter] = useState<FilterKey>("ALL");
  const [search, setSearch] = useState<string>("");
  // The search box updates instantly; the heavy list filter + re-render
  // follows a beat behind, so typing never stutters.
  const deferredSearch = useDeferredValue(search);
  const [selectedLicense, setSelectedLicense] = useState<LicenseDetail | null>(null);
  const [showPaywall, setShowPaywall] = useState(false);
  const [loadedTick, setLoadedTick] = useState(0);
  // Floating preview modal: font currently being previewed (large sample).
  const [previewFont, setPreviewFont] = useState<FontItem | null>(null);

  const { data: fonts, isLoading } = useQuery({
    queryKey: ["fonts", filter],
    queryFn: () => api.listFonts(filter === "ALL" ? undefined : filter),
  });

  // Client-side search across name, category, description and license name.
  const displayedFonts = useMemo(() => {
    if (!fonts) return { unlocked: [] as FontItem[], locked: [] as FontItem[], all: [] as FontItem[] };
    const q = deferredSearch.trim().toLowerCase();
    const base = q
      ? fonts.filter(
          (f) =>
            f.family.toLowerCase().includes(q) ||
            f.category.toLowerCase().includes(q) ||
            f.description.toLowerCase().includes(q) ||
            f.license.toLowerCase().includes(q) ||
            f.license_name.toLowerCase().includes(q),
        )
      : fonts;
    // Split into unlocked (at user's tier) then locked (upsell).
    const unlocked = base.filter(
      (f) => tierRank(ent.effectiveTier) >= tierRank(f.min_tier as Tier),
    );
    const locked = base.filter(
      (f) => tierRank(ent.effectiveTier) < tierRank(f.min_tier as Tier),
    );
    return { unlocked, locked, all: [...unlocked, ...locked] };
  }, [fonts, deferredSearch, ent.effectiveTier]);

  const { data: licenses } = useQuery({
    queryKey: ["licenses"],
    queryFn: () => api.listLicenses(),
  });

  // Progressively load the .ttf for each font as we scroll into view.
  useEffect(() => {
    if (!fonts) return;
    let cancelled = false;
    (async () => {
      // Load 5 at a time to avoid slamming the network.
      const chunkSize = 5;
      for (let i = 0; i < fonts.length; i += chunkSize) {
        if (cancelled) return;
        const chunk = fonts.slice(i, i + chunkSize);
        await Promise.all(chunk.map((f) => loadGoogleFont(f.family, f.ttf)));
      }
      // Rows draw server-rendered previews, so one repaint at the end is
      // enough. Bumping after every chunk re-rendered the whole screen
      // ~20 times and made the size chips and search box feel laggy.
      if (!cancelled) setLoadedTick((t) => t + 1);
    })();
    return () => {
      cancelled = true;
    };
  }, [fonts]);

  const filteredCount = displayedFonts.all.length;

  const setAsDefault = async (family: string) => {
    await prefs.setFontFamily(family);
    setPreviewFont(null);
  };

  const licenseMap = useMemo(() => {
    const m = new Map<string, LicenseDetail>();
    (licenses ?? []).forEach((l) => m.set(l.code, l));
    return m;
  }, [licenses]);

  const openLicense = (code: FontLicense) => {
    const detail = licenseMap.get(code);
    if (detail) setSelectedLicense(detail);
  };

  const renderFontRow = ({ item }: { item: FontItem }) => {
    const isDefault = prefs.fontFamily === item.family;
    const locked = tierRank(ent.effectiveTier) < tierRank(item.min_tier as any);
    return (
      <Pressable
        style={({ pressed }) => [
          styles.fontRow,
          pressed && styles.fontRowPressed,
        ]}
        onPress={() => {
          if (locked) {
            setShowPaywall(true);
            return;
          }
          // Single tap = apply as default.
          setAsDefault(item.family);
        }}
        onLongPress={() => {
          if (locked) {
            setShowPaywall(true);
            return;
          }
          // Long-press = open the floating preview card.
          setPreviewFont(item);
        }}
        delayLongPress={300}
        testID={`font-row-${item.family}`}
      >
        <View style={styles.fontRowMain}>
          {/* Family name + glyph showcase, rendered by the backend
              with the real TTF. This is pixel-perfect on every build
              and sidesteps Expo Go's runtime font quirks entirely. */}
          <FontPreviewImage
            family={item.family}
            text={item.family}
            width={320}
            height={52}
            fontSize={36}
            fg={locked ? colors.muted : colors.onSurface}
            style={locked ? { opacity: 0.55 } : undefined}
          />
          <FontPreviewImage
            family={item.family}
            text="Aa Gg Qq Rr &"
            width={300}
            height={48}
            fontSize={34}
            fg={locked ? colors.muted : colors.onSurface}
            style={locked ? { opacity: 0.55, marginTop: 2 } : { marginTop: 2 }}
          />
          <FontPreviewImage
            family={item.family}
            text="The quick brown fox jumps over the lazy dog"
            width={340}
            height={28}
            fontSize={18}
            fg={locked ? colors.muted : colors.onSurfaceSecondary}
            style={locked ? { opacity: 0.55, marginTop: 4 } : { marginTop: 4 }}
          />
          <Text style={styles.fontDescription} numberOfLines={2}>
            {item.description}
          </Text>
          <View style={styles.fontMeta}>
            <View style={styles.categoryDot} />
            <Text style={styles.fontMetaText}>{item.category}</Text>
          </View>
        </View>
        <View style={styles.fontRowSide}>
          <TouchableOpacity
            onPress={() => openLicense(item.license)}
            style={styles.licenseBadge}
            testID={`font-license-${item.family}`}
          >
            <Text style={styles.licenseBadgeText}>{item.license}</Text>
          </TouchableOpacity>
          {locked ? (
            <View style={styles.tierLockChip}>
              <Feather name="lock" size={10} color={colors.onBrandTertiary} />
              <Text style={styles.tierLockChipText}>
                {TIER_INFO[item.min_tier as "author" | "studio" | "carpet"].name.toUpperCase()}
              </Text>
            </View>
          ) : isDefault ? (
            <View style={styles.defaultBadge}>
              <Feather name="check" size={11} color={colors.onSuccess} />
              <Text style={styles.defaultBadgeText}>Default</Text>
            </View>
          ) : null}
        </View>
      </Pressable>
    );
  };

  const listBottomPad = Math.max(tabBarHeight, bottomChrome) + spacing.xxl;

  return (
    <View style={[styles.container, { backgroundColor: bg, paddingTop: insets.top }]}>
      <AppHeader />
      <View style={styles.header}>
        <Text style={styles.eyebrow}>STEP 3 · FONTS</Text>
        <Text style={styles.title}>Fonts, size & page</Text>
        <Text style={styles.subtitle}>
          Tap a font to apply it as the default. Long-press a font to open a
          floating preview card with a full sample.
        </Text>
      </View>

      {/* Font size chip row */}
      <Text style={styles.miniLabel}>DEFAULT FONT SIZE</Text>
      <View style={{ height: 40 }}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.miniChipRow}
          testID="fonts-size-chips"
        >
          {FONT_SIZES.map((n) => {
            const active = prefs.fontSize === n;
            return (
              <TouchableOpacity
                key={n}
                onPress={() => prefs.setFontSize(n as FontSize)}
                style={[styles.chip, active && styles.chipActive]}
                testID={`size-chip-${n}`}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{n} pt</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Page size chip row */}
      <Text style={styles.miniLabel}>DEFAULT PAGE SIZE</Text>
      <View style={{ height: 40 }}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.miniChipRow}
          testID="fonts-page-chips"
        >
          {PAGE_SIZES.map((p) => {
            const active = prefs.pageSize === p;
            return (
              <TouchableOpacity
                key={p}
                onPress={() => prefs.setPageSize(p as PageSize)}
                style={[styles.chip, active && styles.chipActive]}
                testID={`page-chip-${p}`}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{p}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Template density — scales every font-size in a chosen
          template up/down while preserving the designer's hierarchy. */}
      <View style={styles.densityHead}>
        <Text style={styles.miniLabel}>TEMPLATE DENSITY</Text>
        <Text style={styles.densityHint} numberOfLines={1}>
          {DENSITY_DESCRIPTION[prefs.density]}
        </Text>
      </View>
      <View style={styles.densityRow}>
        {DENSITIES.map((d) => {
          const active = prefs.density === d;
          return (
            <TouchableOpacity
              key={d}
              onPress={() => prefs.setDensity(d)}
              style={[styles.densityChip, active && styles.densityChipActive]}
              testID={`density-chip-${d}`}
              activeOpacity={0.85}
            >
              <Text
                style={[
                  styles.densityChipText,
                  active && styles.densityChipTextActive,
                ]}
              >
                {DENSITY_LABEL[d]}
              </Text>
              <Text
                style={[
                  styles.densityChipMultiplier,
                  active && styles.densityChipMultiplierActive,
                ]}
              >
                ×{DENSITY_SCALE[d].toFixed(1)}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <Text style={styles.miniLabel}>DEFAULT FONT</Text>

      <View style={styles.searchWrap}>
        <Feather name="search" size={16} color={colors.muted} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search by name, category or license…"
          placeholderTextColor={colors.muted}
          style={styles.searchInput}
          returnKeyType="search"
          autoCorrect={false}
          autoCapitalize="none"
          testID="fonts-search-input"
        />
        {search.length > 0 ? (
          <TouchableOpacity onPress={() => setSearch("")} hitSlop={10} testID="fonts-search-clear">
            <Feather name="x" size={16} color={colors.muted} />
          </TouchableOpacity>
        ) : null}
      </View>

      <View style={styles.chipRowWrap}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
          testID="fonts-license-filter"
        >
          {FILTERS.map((f) => {
            const active = filter === f.key;
            return (
              <TouchableOpacity
                key={f.key}
                onPress={() => setFilter(f.key)}
                style={[styles.chip, active && styles.chipActive]}
                testID={`filter-chip-${f.key}`}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{f.label}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
        <Text style={styles.countText}>
          {displayedFonts.unlocked.length}/{filteredCount} unlocked
        </Text>
      </View>

      {isLoading ? (
        <View style={styles.centered}>
          <ActivityIndicator color={colors.brandPrimary} />
        </View>
      ) : filteredCount === 0 ? (
        <View style={styles.centered} testID="fonts-empty-search">
          <Feather name="search" size={28} color={colors.muted} />
          <Text style={styles.emptyText}>No fonts match “{search}”.</Text>
        </View>
      ) : (
        <FlatList
          data={displayedFonts.all}
          keyExtractor={(f) => f.family}
          renderItem={renderFontRow}
          ItemSeparatorComponent={() => <View style={styles.divider} />}
          contentContainerStyle={{ paddingBottom: listBottomPad }}
          extraData={`${prefs.fontFamily}-${loadedTick}-${previewFont?.family ?? ""}`}
          keyboardShouldPersistTaps="handled"
          ListFooterComponent={
            displayedFonts.locked.length > 0 && ent.tier !== "carpet" ? (
              <TouchableOpacity
                style={styles.upsellFooter}
                onPress={() => setShowPaywall(true)}
                testID="fonts-upsell-footer"
              >
                <Feather name="unlock" size={18} color={colors.brandPrimary} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.upsellFooterTitle}>
                    {displayedFonts.locked.length} more font
                    {displayedFonts.locked.length === 1 ? "" : "s"} in higher tiers
                  </Text>
                  <Text style={styles.upsellFooterHint}>
                    See what you unlock in Author, Studio &amp; Carpet.
                  </Text>
                </View>
                <Feather name="chevron-right" size={18} color={colors.brandPrimary} />
              </TouchableOpacity>
            ) : null
          }
          testID="fonts-list"
        />
      )}

      {/* Floating font preview card (long-press to open) */}
      <Modal
        visible={!!previewFont}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewFont(null)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setPreviewFont(null)}
        >
          <Pressable
            style={styles.previewCard}
            onPress={() => {}}
            testID="font-preview-card"
          >
            {previewFont ? (
              <>
                <View style={styles.modalHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.modalEyebrow}>FONT PREVIEW</Text>
                    <Text style={styles.previewFamilyLabel} numberOfLines={1}>
                      {previewFont.family}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => setPreviewFont(null)}
                    hitSlop={12}
                    testID="font-preview-close"
                  >
                    <Feather name="x" size={20} color={colors.onSurface} />
                  </TouchableOpacity>
                </View>

                <ScrollView
                  style={styles.previewScroll}
                  contentContainerStyle={{ paddingBottom: spacing.md }}
                >
                  {/* Server-rendered previews — these always render
                      pixel-perfect regardless of platform build. */}
                  <FontPreviewImage
                    family={previewFont.family}
                    text="Aa"
                    width={240}
                    height={110}
                    fontSize={92}
                    fg={colors.onSurface}
                    style={{ marginBottom: spacing.sm }}
                  />
                  <FontPreviewImage
                    family={previewFont.family}
                    text="ABCDEFGHIJKLMNOPQRSTUVWXYZ"
                    width={420}
                    height={32}
                    fontSize={20}
                    fg={colors.onSurfaceSecondary}
                  />
                  <FontPreviewImage
                    family={previewFont.family}
                    text="abcdefghijklmnopqrstuvwxyz"
                    width={420}
                    height={32}
                    fontSize={22}
                    fg={colors.onSurfaceSecondary}
                    style={{ marginTop: 2 }}
                  />
                  <FontPreviewImage
                    family={previewFont.family}
                    text={`0123456789 & !? .,;:'"—`}
                    width={420}
                    height={30}
                    fontSize={20}
                    fg={colors.onSurfaceSecondary}
                    style={{ marginTop: 2, marginBottom: spacing.md }}
                  />
                  <FontPreviewImage
                    family={previewFont.family}
                    text="The quick brown fox jumps over the lazy dog."
                    width={420}
                    height={36}
                    fontSize={22}
                    fg={colors.onSurface}
                    style={{ marginBottom: spacing.md }}
                  />
                  <FontPreviewImage
                    family={previewFont.family}
                    text="A well-chosen typeface tells the story"
                    width={420}
                    height={28}
                    fontSize={17}
                    fg={colors.onSurfaceSecondary}
                  />
                  <FontPreviewImage
                    family={previewFont.family}
                    text="before the reader has read a single line."
                    width={420}
                    height={28}
                    fontSize={17}
                    fg={colors.onSurfaceSecondary}
                    style={{ marginTop: 2, marginBottom: spacing.lg }}
                  />

                  <View style={styles.previewMeta}>
                    <View style={styles.licenseBadge}>
                      <Text style={styles.licenseBadgeText}>
                        {previewFont.license}
                      </Text>
                    </View>
                    <Text style={styles.previewMetaText}>
                      {previewFont.category}
                    </Text>
                  </View>
                  <Text style={styles.previewDescription}>
                    {previewFont.description}
                  </Text>
                </ScrollView>

                <View style={styles.previewActions}>
                  <TouchableOpacity
                    onPress={() => setPreviewFont(null)}
                    style={[styles.previewBtn, styles.previewBtnSecondary]}
                    testID="font-preview-cancel"
                  >
                    <Text style={styles.previewBtnSecondaryText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => setAsDefault(previewFont.family)}
                    style={[styles.previewBtn, styles.previewBtnPrimary]}
                    testID="font-preview-apply"
                  >
                    <Feather
                      name="check"
                      size={14}
                      color={colors.onBrandPrimary}
                    />
                    <Text style={styles.previewBtnPrimaryText}>
                      Set as default
                    </Text>
                  </TouchableOpacity>
                </View>
              </>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>

      {/* License detail modal */}
      <Modal
        visible={!!selectedLicense}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedLicense(null)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setSelectedLicense(null)}>
          <Pressable style={styles.modalCard} onPress={() => {}} testID="license-modal">
            {selectedLicense ? (
              <>
                <View style={styles.modalHeader}>
                  <Text style={styles.modalEyebrow}>LICENSE</Text>
                  <TouchableOpacity onPress={() => setSelectedLicense(null)} hitSlop={12}>
                    <Feather name="x" size={20} color={colors.onSurface} />
                  </TouchableOpacity>
                </View>
                <Text style={styles.modalTitle}>{selectedLicense.name}</Text>
                <Text style={styles.modalDescription}>{selectedLicense.description}</Text>
                <View style={styles.modalActions}>
                  <TouchableOpacity
                    onPress={() => Linking.openURL(selectedLicense.url)}
                    style={styles.modalLink}
                    testID="license-link"
                  >
                    <Feather name="external-link" size={14} color={colors.brandPrimary} />
                    <Text style={styles.modalLinkText}>Read full license</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => {
                      setSelectedLicense(null);
                      router.push("/licenses");
                    }}
                    style={styles.modalLink}
                    testID="license-see-all"
                  >
                    <Feather name="list" size={14} color={colors.brandPrimary} />
                    <Text style={styles.modalLinkText}>See all licenses</Text>
                  </TouchableOpacity>
                </View>
              </>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>

      <Modal
        visible={showPaywall}
        transparent
        animationType="slide"
        onRequestClose={() => setShowPaywall(false)}
      >
        <Paywall visible={showPaywall} onClose={() => setShowPaywall(false)} />
      </Modal>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  container: { flex: 1, backgroundColor: colors.surface },
  header: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.xl,
    paddingBottom: spacing.md,
  },
  eyebrow: {
    color: colors.brandPrimary,
    fontSize: 11,
    letterSpacing: 2,
    fontWeight: "600",
    marginBottom: 6,
  },
  title: {
    color: colors.onSurface,
    fontSize: 30,
    fontWeight: "700",
    letterSpacing: -0.5,
  },
  subtitle: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 8,
  },

  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginHorizontal: spacing.xl,
    marginTop: spacing.md,
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.md,
    height: 42,
    borderRadius: 4,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  searchInput: {
    flex: 1,
    color: colors.onSurface,
    fontSize: 14,
    paddingVertical: 0,
  },
  emptyText: { color: colors.muted, fontSize: 13, marginTop: spacing.sm },

  miniLabel: {
    color: colors.muted,
    fontSize: 10,
    letterSpacing: 1.5,
    fontWeight: "700",
    paddingHorizontal: spacing.xl,
    marginTop: spacing.md,
    marginBottom: 6,
  },
  miniChipRow: {
    gap: spacing.sm,
    paddingHorizontal: spacing.xl,
    alignItems: "center",
  },

  // Template density segment — three equal-width chips that fill the
  // row width so Compact / Comfortable / Roomy feel balanced.
  densityHead: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    paddingHorizontal: spacing.xl,
    marginTop: spacing.md,
    marginBottom: 6,
    gap: spacing.sm,
  },
  densityHint: {
    color: colors.muted,
    fontSize: 11,
    fontStyle: "italic",
    flexShrink: 1,
    textAlign: "right",
  },
  densityRow: {
    flexDirection: "row",
    paddingHorizontal: spacing.xl,
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  densityChip: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: spacing.md,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface,
    alignItems: "center",
    gap: 2,
  },
  densityChipActive: {
    backgroundColor: colors.brandPrimary,
    borderColor: colors.brandPrimary,
  },
  densityChipText: {
    color: colors.onSurface,
    fontSize: 13,
    fontWeight: "700",
    letterSpacing: 0.2,
  },
  densityChipTextActive: {
    color: colors.onBrandPrimary,
  },
  densityChipMultiplier: {
    color: colors.muted,
    fontSize: 10,
    fontWeight: "600",
    letterSpacing: 1,
  },
  densityChipMultiplierActive: {
    color: colors.onBrandPrimary,
    opacity: 0.85,
  },

  upsellFooter: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    marginHorizontal: spacing.xl,
    marginTop: spacing.lg,
    padding: spacing.lg,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.brandPrimary,
    borderRadius: 6,
    backgroundColor: colors.brandTertiary,
  },
  upsellFooterTitle: { color: colors.onSurface, fontSize: 14, fontWeight: "700" },
  upsellFooterHint: { color: colors.muted, fontSize: 12, marginTop: 2 },

  chipRowWrap: {
    height: 56,
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.divider,
    backgroundColor: colors.surface,
  },
  chipRow: {
    gap: spacing.sm,
    paddingHorizontal: spacing.xl,
    alignItems: "center",
  },
  chip: {
    height: 36,
    flexShrink: 0,
    paddingHorizontal: spacing.lg,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
  },
  chipActive: {
    backgroundColor: colors.brandPrimary,
    borderColor: colors.brandPrimary,
  },
  chipText: { color: colors.onSurfaceSecondary, fontSize: 13, fontWeight: "500" },
  chipTextActive: { color: colors.onBrandPrimary },
  countText: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: "500",
    paddingHorizontal: spacing.lg,
  },

  fontRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.lg,
    gap: spacing.md,
    backgroundColor: colors.surface,
  },
  fontRowPressed: { backgroundColor: colors.surfaceSecondary },
  fontRowPreviewing: {
    backgroundColor: colors.brandTertiary,
    borderLeftWidth: 3,
    borderLeftColor: colors.brandPrimary,
  },
  fontRowMain: { flex: 1 },
  fontRowSide: { alignItems: "flex-end", gap: 8 },
  fontName: {
    color: colors.onSurface,
    fontSize: 28,
    lineHeight: 36,
    marginBottom: 2,
  },
  fontGlyphs: {
    color: colors.onSurface,
    fontSize: 32,
    lineHeight: 40,
    letterSpacing: 1,
    marginBottom: 4,
  },
  fontSample: {
    color: colors.onSurfaceSecondary,
    fontSize: 16,
    lineHeight: 22,
    marginBottom: 6,
  },
  fontDescription: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 6,
  },
  fontMeta: { flexDirection: "row", alignItems: "center", gap: 6 },
  categoryDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.brandPrimary,
  },
  fontMetaText: {
    color: colors.onSurfaceTertiary,
    fontSize: 11,
    textTransform: "uppercase",
    letterSpacing: 1,
    fontWeight: "500",
  },
  licenseBadge: {
    paddingHorizontal: spacing.md,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: colors.brandTertiary,
  },
  licenseBadgeText: {
    color: colors.onBrandTertiary,
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.5,
  },
  defaultBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: colors.success,
  },
  defaultBadgeText: { color: colors.onSuccess, fontSize: 10, fontWeight: "600" },
  tierLockChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: colors.brandTertiary,
  },
  tierLockChipText: {
    color: colors.onBrandTertiary,
    fontSize: 9,
    fontWeight: "700",
    letterSpacing: 0.5,
  },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.divider, marginLeft: spacing.xl },

  centered: { flex: 1, alignItems: "center", justifyContent: "center" },

  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.4)",
    justifyContent: "center",
    alignItems: "center",
    padding: spacing.xl,
  },
  modalCard: {
    backgroundColor: colors.surface,
    borderRadius: 8,
    padding: spacing.xl,
    width: "100%",
    maxWidth: 400,
    gap: spacing.md,
  },
  modalHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  modalEyebrow: {
    color: colors.brandPrimary,
    fontSize: 10,
    letterSpacing: 2,
    fontWeight: "700",
  },
  modalTitle: { color: colors.onSurface, fontSize: 20, fontWeight: "700" },
  modalDescription: { color: colors.onSurfaceSecondary, fontSize: 14, lineHeight: 21 },
  modalActions: { flexDirection: "row", gap: spacing.lg, marginTop: spacing.sm, flexWrap: "wrap" },
  modalLink: { flexDirection: "row", alignItems: "center", gap: 6 },
  modalLinkText: { color: colors.brandPrimary, fontSize: 14, fontWeight: "500" },

  // Floating font preview card
  previewCard: {
    backgroundColor: colors.surface,
    borderRadius: 10,
    padding: spacing.xl,
    width: "100%",
    maxWidth: 460,
    maxHeight: "82%",
    gap: spacing.md,
  },
  previewFamilyLabel: {
    color: colors.onSurface,
    fontSize: 20,
    fontWeight: "700",
    letterSpacing: -0.3,
    marginTop: 2,
  },
  previewScroll: {
    flexGrow: 0,
  },
  previewHeadline: {
    color: colors.onSurface,
    fontSize: 84,
    lineHeight: 96,
    marginBottom: spacing.sm,
  },
  previewAlphabet: {
    color: colors.onSurfaceSecondary,
    fontSize: 16,
    lineHeight: 26,
    marginBottom: spacing.md,
  },
  previewPangram: {
    color: colors.onSurface,
    fontSize: 22,
    lineHeight: 30,
    marginBottom: spacing.md,
    fontWeight: "500",
  },
  previewParagraph: {
    color: colors.onSurfaceSecondary,
    fontSize: 15,
    lineHeight: 22,
    marginBottom: spacing.lg,
  },
  previewMeta: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginBottom: 6,
  },
  previewMetaText: {
    color: colors.muted,
    fontSize: 11,
    textTransform: "uppercase",
    letterSpacing: 1,
    fontWeight: "600",
  },
  previewDescription: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 17,
  },
  previewLoading: {
    alignItems: "center",
    gap: spacing.sm,
    padding: spacing.xl,
  },
  previewLoadingText: {
    color: colors.muted,
    fontSize: 12,
  },
  previewActions: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  previewBtn: {
    flex: 1,
    height: 44,
    borderRadius: 6,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  previewBtnPrimary: {
    backgroundColor: colors.brandPrimary,
  },
  previewBtnPrimaryText: {
    color: colors.onBrandPrimary,
    fontSize: 14,
    fontWeight: "700",
  },
  previewBtnSecondary: {
    backgroundColor: colors.surfaceSecondary,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  previewBtnSecondaryText: {
    color: colors.onSurfaceSecondary,
    fontSize: 14,
    fontWeight: "600",
  },
}));
