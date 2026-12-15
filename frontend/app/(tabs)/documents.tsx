// Documents — the browse view (tab 1). Top chips now let the writer:
//   * New here → jump straight to the Home / template picker
//   * Saved   → your saved documents (default)
//   * Import  → open the import-source sheet (device / drive / email / whatsapp)
//   * View others → higher-tier templates parked behind an upgrade, each
//                   numbered a/b/c… to match the Home landing screen.

import Feather from "@react-native-vector-icons/feather";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as FileSystem from "expo-file-system/legacy";
import { useRouter } from "expo-router";
import { useBottomTabBarHeight } from "expo-router/build/react-navigation/bottom-tabs";
import * as Sharing from "expo-sharing";
import { useCallback, useMemo, useState } from "react";
import { ActivityIndicator, Alert, Modal, Platform, Pressable, RefreshControl, Text, TextInput, TouchableOpacity, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppHeader } from "@/src/components/app-header";
import { ImportSheet } from "@/src/components/import-sheet";
import { Paywall } from "@/src/components/paywall";
import { RenameDocumentSheet } from "@/src/components/rename-document-sheet";
import { api, DocumentListItem } from "@/src/lib/api";
import { useBackground } from "@/src/lib/background";
import { useRestorePortraitOnFocus } from "@/src/lib/orientation";
import { tierRank, useEntitlements } from "@/src/lib/entitlements";
import { TIER_INFO, type Tier } from "@/src/lib/iap";
import { usesNativeTabs } from "@/src/navigation";
import { useT } from "@/src/i18n";
import { makeStyles, spacing, useTheme } from "@/src/theme";
import { AppScrollView as ScrollView } from "@/src/components/app-scroll-view";
import { AppFlatList as FlatList } from "@/src/components/app-flat-list";

type Filter = "new-here" | "saved" | "import" | "view-others";

const FILTERS: { key: Filter; i18nKey: string }[] = [
  { key: "new-here", i18nKey: "documents.filters.newHere" },
  { key: "saved", i18nKey: "documents.filters.saved" },
  { key: "import", i18nKey: "documents.filters.import" },
  { key: "view-others", i18nKey: "documents.filters.viewOthers" },
];

const NUMBERS = "abcdefghijklmnopqrstuvwxyz";

function formatDate(iso: string): string {
  try {
    const d = new Date(iso);
    const now = new Date();
    const same = d.toDateString() === now.toDateString();
    if (same) {
      return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    }
    return d.toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return iso;
  }
}

export default function DocumentsScreen() {
  const styles = useStyles();
  // Back from a landscape planner? Put the phone back in portrait.
  useRestorePortraitOnFocus();
  const { colors } = useTheme();
  const router = useRouter();
  const qc = useQueryClient();
  const insets = useSafeAreaInsets();
  const t = useT();
  const tabBarHeight = useBottomTabBarHeight() ?? 0;
  const bottomChrome = usesNativeTabs ? insets.bottom : 0;
  // Auth retired Sep 2026 — documents are always local, keyed only
  // by the writer's device. No user_id, no cloud query scope.
  const ent = useEntitlements();
  const { bg } = useBackground();
  const { width } = useWindowDimensions();
  const twoCol = width >= 720;
  const [filter, setFilter] = useState<Filter>("saved");
  const [showPaywall, setShowPaywall] = useState(false);
  const [showImport, setShowImport] = useState(false);
  // Rename flow — writers tap the pencil on a row to open this sheet.
  // `renameTarget` holds the doc being renamed; null closes the sheet.
  const [renameTarget, setRenameTarget] = useState<DocumentListItem | null>(null);
  const [sortMode, setSortMode] = useState<"version" | "category">("version");
  const [query, setQuery] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  // Explicit "Select" affordance — writers who never discover
  // long-press still need a way into bulk mode. When this flag is on
  // the row chrome shows checkboxes even with zero selections.
  const [explicitSelectMode, setExplicitSelectMode] = useState(false);
  const selectionMode = explicitSelectMode || selectedIds.size > 0;

  const clearSelection = useCallback(() => {
    setSelectedIds(new Set());
    setExplicitSelectMode(false);
  }, []);
  const toggleSelect = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const { data, isRefetching, refetch } = useQuery({
    queryKey: ["documents"],
    queryFn: () => api.listDocuments(),
  });

  const { data: templates } = useQuery({
    queryKey: ["templates"],
    queryFn: () => api.listTemplates(),
  });

  const parkedTemplates = useMemo(() => {
    const list = (templates ?? []).filter(
      (t) => tierRank(t.min_tier as Tier) > tierRank(ent.effectiveTier),
    );
    const sorted = [...list];
    if (sortMode === "version") {
      sorted.sort((a, b) => {
        const ra = tierRank(a.min_tier as Tier);
        const rb = tierRank(b.min_tier as Tier);
        if (ra !== rb) return ra - rb;
        return a.name.localeCompare(b.name);
      });
    } else {
      sorted.sort((a, b) => {
        const ca = (a as any).category ?? "";
        const cb = (b as any).category ?? "";
        if (ca !== cb) return ca.localeCompare(cb);
        return a.name.localeCompare(b.name);
      });
    }
    return sorted;
  }, [templates, ent.effectiveTier, sortMode]);

  // Build a flat list with group headers when sorted by category so we
  // don't need SectionList (keeps letter numbering + row rendering
  // simple).
  type ParkedRow =
    | { kind: "header"; label: string; key: string }
    | { kind: "template"; template: any; index: number };
  const parkedRows = useMemo<ParkedRow[]>(() => {
    if (sortMode !== "category") {
      return parkedTemplates.map((t, index) => ({
        kind: "template" as const,
        template: t,
        index,
      }));
    }
    const rows: ParkedRow[] = [];
    let lastCategory = "";
    let idx = 0;
    for (const t of parkedTemplates) {
      const cat = (t as any).category ?? "Uncategorised";
      if (cat !== lastCategory) {
        rows.push({ kind: "header", label: cat, key: `hdr-${cat}` });
        lastCategory = cat;
      }
      rows.push({ kind: "template", template: t, index: idx });
      idx += 1;
    }
    return rows;
  }, [parkedTemplates, sortMode]);

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.deleteDocument(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["documents"] }),
  });

  const filteredDocs = useMemo(() => {
    const list = data ?? [];
    const q = query.trim().toLowerCase();
    if (!q) return list;
    return list.filter((d) => {
      const t = (d.title ?? "").toLowerCase();
      const p = (d.content_preview ?? "").toLowerCase();
      return t.includes(q) || p.includes(q);
    });
  }, [data, query]);

  const bulkDelete = useCallback(() => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    const noun = ids.length === 1 ? "document" : "documents";
    Alert.alert(
      `Delete ${ids.length} ${noun}?`,
      "This can't be undone from the app.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete all",
          style: "destructive",
          onPress: async () => {
            setBulkBusy(true);
            try {
              // Sequential is safer than Promise.all for the backend
              // — keeps the audit trail readable and avoids hammering.
              for (const id of ids) {
                try {
                  await api.deleteDocument(id);
                } catch {
                  // one failure shouldn't stop the rest
                }
              }
              await qc.invalidateQueries({ queryKey: ["documents"] });
              clearSelection();
            } finally {
              setBulkBusy(false);
            }
          },
        },
      ],
    );
  }, [selectedIds, qc, clearSelection]);

  const bulkShare = useCallback(async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    setBulkBusy(true);
    try {
      // Pull full content for every selected doc, then bundle into a
      // single .txt with clear title dividers. Keeps the share sheet
      // to one file — friendlier on iOS which caps how many attachments
      // most apps will accept in a single share intent.
      const chunks: string[] = [];
      for (const id of ids) {
        try {
          const doc = await api.getDocument(id);
          chunks.push(
            `# ${doc.title || "Untitled"}\n` +
              `_Updated ${doc.updated_at}_\n\n` +
              (doc.content_text || "").trim() +
              "\n\n---\n",
          );
        } catch {
          chunks.push(`# (couldn't load ${id})\n\n---\n`);
        }
      }
      const bundle = chunks.join("\n");

      if (Platform.OS === "web") {
        const blob = new Blob([bundle], { type: "text/plain" });
        const w: any = globalThis as any;
        const url = w.URL.createObjectURL(blob);
        const a = w.document.createElement("a");
        a.href = url;
        a.download = `mee-bundle-${ids.length}-docs.txt`;
        w.document.body.appendChild(a);
        a.click();
        setTimeout(() => {
          w.document.body.removeChild(a);
          w.URL.revokeObjectURL(url);
        }, 500);
        clearSelection();
        return;
      }

      const dir = FileSystem.cacheDirectory ?? FileSystem.documentDirectory;
      if (!dir) return;
      const uri = `${dir}mee-bundle-${ids.length}-docs.txt`;
      await FileSystem.writeAsStringAsync(uri, bundle, {
        encoding: FileSystem.EncodingType.UTF8,
      });
      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(uri, {
          dialogTitle: `Share ${ids.length} drafts`,
          mimeType: "text/plain",
          UTI: "public.plain-text",
        });
      }
      clearSelection();
    } catch (e: any) {
      Alert.alert("Couldn't share", e?.message ?? "Please try again.");
    } finally {
      setBulkBusy(false);
    }
  }, [selectedIds, clearSelection]);

  const confirmDelete = (item: DocumentListItem) => {
    Alert.alert(
      "Delete document",
      `Move "${item.title}" to trash?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => deleteMutation.mutate(item.id),
        },
      ],
      { cancelable: true },
    );
  };

  const onPickFilter = (key: Filter) => {
    if (key === "new-here") {
      router.push("/(tabs)" as any);
      return;
    }
    if (key === "import") {
      setShowImport(true);
      return;
    }
    setFilter(key);
  };

  const listBottomPad = Math.max(tabBarHeight, bottomChrome) + 80;

  const renderDocRow = ({ item }: { item: DocumentListItem }) => {
    const selected = selectedIds.has(item.id);
    return (
      <Pressable
        style={({ pressed }) => [
          styles.row,
          twoCol && styles.rowGrid,
          pressed && styles.rowPressed,
          selected && styles.rowSelected,
        ]}
        onPress={() => {
          if (selectionMode) {
            toggleSelect(item.id);
          } else {
            router.push(`/editor/${item.id}`);
          }
        }}
        onLongPress={() => {
          // Long-press always enters selection mode (or toggles this
          // row's selection if we're already in it).
          toggleSelect(item.id);
        }}
        testID={`document-row-${item.id}`}
      >
        {selectionMode ? (
          <View
            style={[styles.selectDot, selected && styles.selectDotOn]}
            testID={`document-select-${item.id}`}
          >
            {selected ? (
              <Feather name="check" size={12} color={colors.onBrandPrimary} />
            ) : null}
          </View>
        ) : (
          <View style={styles.rowIcon}>
            <Feather name="file-text" size={20} color={colors.brandPrimary} />
          </View>
        )}
        <View style={styles.rowContent}>
          <Text style={styles.rowTitle} numberOfLines={2}>
            {item.title}
          </Text>
          <Text style={styles.rowMeta} numberOfLines={1}>
            {formatDate(item.updated_at)} · {item.word_count} words · {item.font_family}
          </Text>
        </View>
        {selectionMode ? null : (
          <View style={styles.rowActions}>
            <TouchableOpacity
              onPress={() => setRenameTarget(item)}
              hitSlop={12}
              style={styles.rowActionBtn}
              testID={`document-rename-${item.id}`}
              accessibilityLabel="Rename document"
            >
              <Feather name="edit-2" size={16} color={colors.muted} />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => confirmDelete(item)}
              hitSlop={12}
              style={styles.rowActionBtn}
              testID={`document-delete-${item.id}`}
              accessibilityLabel="Delete document"
            >
              <Feather name="trash-2" size={16} color={colors.muted} />
            </TouchableOpacity>
          </View>
        )}
      </Pressable>
    );
  };

  const renderParkedRow = ({ item, index }: { item: any; index: number }) => {
    const tier = item.min_tier as Tier;
    // Home landing screen already labels the first 5 (Basic) templates a-e,
    // so the parked list picks up at "f" to keep the alphabet continuous.
    const letter = NUMBERS[index + 5] ?? `${index + 6}`;
    return (
      <TouchableOpacity
        style={[styles.row, styles.rowParked]}
        onPress={() => setShowPaywall(true)}
        testID={`parked-template-${item.id}`}
      >
        <View style={styles.letterBadge}>
          <Text style={styles.letterBadgeText}>{letter}</Text>
        </View>
        <View style={[styles.rowIcon, { opacity: 0.6 }]}>
          <Feather name={item.icon as any} size={18} color={colors.muted} />
        </View>
        <View style={styles.rowContent}>
          <Text style={[styles.rowTitle, { opacity: 0.75 }]} numberOfLines={2}>
            {item.name}
          </Text>
          <Text style={styles.rowMeta} numberOfLines={2}>
            {item.description}
          </Text>
        </View>
        <View style={styles.parkedChip}>
          <Feather name="lock" size={10} color={colors.onBrandTertiary} />
          <Text style={styles.parkedChipText}>
            {TIER_INFO[tier].name.toUpperCase()}
          </Text>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: bg, paddingTop: insets.top }]}>
      <AppHeader />

      <View style={styles.header}>
        <Text style={styles.pageEyebrow}>DOCUMENTS · TAB 1</Text>
        <Text style={styles.pageTitle}>Your library</Text>
      </View>

      {/* Search bar — only meaningful on the "saved" list. Keeps the
          "view others" (template picker) view uncluttered. */}
      {filter === "saved" && !selectionMode ? (
        <View style={styles.searchWrap}>
          <View style={styles.searchBox}>
            <Feather name="search" size={14} color={colors.muted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search titles and body text…"
              placeholderTextColor={colors.muted}
              style={styles.searchInput}
              autoCorrect={false}
              autoCapitalize="none"
              returnKeyType="search"
              testID="documents-search-input"
            />
            {query.length > 0 ? (
              <TouchableOpacity
                onPress={() => setQuery("")}
                hitSlop={10}
                testID="documents-search-clear"
              >
                <Feather name="x" size={14} color={colors.muted} />
              </TouchableOpacity>
            ) : null}
          </View>
          <TouchableOpacity
            onPress={() => setExplicitSelectMode(true)}
            style={styles.selectPill}
            testID="documents-select-pill"
            accessibilityLabel="Enter select mode to delete multiple documents"
          >
            <Feather
              name="check-square"
              size={12}
              color={colors.brandPrimary}
            />
            <Text style={styles.selectPillText}>Select</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {/* Selection action bar. Replaces the chip row when the writer
          has one or more docs selected. */}
      {selectionMode ? (
        <View style={styles.selectionBar} testID="documents-selection-bar">
          <TouchableOpacity
            onPress={clearSelection}
            hitSlop={12}
            style={styles.selectionCancel}
            testID="documents-selection-cancel"
          >
            <Feather name="x" size={18} color={colors.onSurface} />
          </TouchableOpacity>
          <Text style={styles.selectionCount}>
            {selectedIds.size} selected
          </Text>
          <View style={{ flex: 1 }} />
          <TouchableOpacity
            style={[styles.selectionAction, bulkBusy && { opacity: 0.5 }]}
            onPress={bulkShare}
            disabled={bulkBusy}
            testID="documents-bulk-share"
          >
            <Feather name="share-2" size={14} color={colors.brandPrimary} />
            <Text style={styles.selectionActionText}>Share</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.selectionAction,
              styles.selectionDelete,
              bulkBusy && { opacity: 0.5 },
            ]}
            onPress={bulkDelete}
            disabled={bulkBusy}
            testID="documents-bulk-delete"
          >
            {bulkBusy ? (
              <ActivityIndicator size="small" color={colors.onBrandPrimary} />
            ) : (
              <>
                <Feather name="trash-2" size={14} color={colors.onBrandPrimary} />
                <Text
                  style={[
                    styles.selectionActionText,
                    { color: colors.onBrandPrimary },
                  ]}
                >
                  Delete
                </Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
          testID="documents-filter-chips"
        >
          {FILTERS.map((f) => {
            const active = filter === f.key && f.key !== "new-here" && f.key !== "import";
            const count =
              f.key === "view-others"
                ? parkedTemplates.length
                : f.key === "saved"
                  ? (data ?? []).length
                  : null;
            return (
              <TouchableOpacity
                key={f.key}
                onPress={() => onPickFilter(f.key)}
                style={[styles.chip, active && styles.chipActive]}
                testID={`docs-filter-${f.key}`}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {t(f.i18nKey)}
                  {count !== null ? ` · ${count}` : ""}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}

      {filter === "view-others" ? (
        <FlatList
          data={parkedRows}
          keyExtractor={(r: ParkedRow) =>
            r.kind === "header" ? r.key : (r as any).template.id
          }
          renderItem={({ item }: { item: ParkedRow }) => {
            if (item.kind === "header") {
              return (
                <View style={styles.categoryHeader}>
                  <Text style={styles.categoryHeaderText}>{item.label}</Text>
                </View>
              );
            }
            return renderParkedRow({ item: item.template, index: item.index });
          }}
          ItemSeparatorComponent={() => <View style={styles.divider} />}
          contentContainerStyle={{ paddingBottom: listBottomPad }}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Feather name="award" size={22} color={colors.muted} />
              <Text style={styles.emptyText}>
                Nothing parked — you already own every template.
              </Text>
            </View>
          }
          ListHeaderComponent={
            parkedTemplates.length > 0 ? (
              <View>
                <View style={styles.parkedBanner}>
                  <Feather name="info" size={13} color={colors.brandPrimary} />
                  <Text style={styles.parkedBannerText}>
                    Higher-tier templates waiting for an upgrade. Tap any to
                    see the plan that unlocks it.
                  </Text>
                </View>
                <View style={styles.sortRow} testID="view-others-sort-row">
                  <Text style={styles.sortLabel}>SORT BY</Text>
                  <TouchableOpacity
                    onPress={() => setSortMode("version")}
                    style={[
                      styles.sortChip,
                      sortMode === "version" && styles.sortChipActive,
                    ]}
                    testID="sort-by-version"
                  >
                    <Feather
                      name="layers"
                      size={11}
                      color={
                        sortMode === "version"
                          ? colors.onBrandPrimary
                          : colors.onSurfaceSecondary
                      }
                    />
                    <Text
                      style={[
                        styles.sortChipText,
                        sortMode === "version" && styles.sortChipTextActive,
                      ]}
                    >
                      Version
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => setSortMode("category")}
                    style={[
                      styles.sortChip,
                      sortMode === "category" && styles.sortChipActive,
                    ]}
                    testID="sort-by-category"
                  >
                    <Feather
                      name="folder"
                      size={11}
                      color={
                        sortMode === "category"
                          ? colors.onBrandPrimary
                          : colors.onSurfaceSecondary
                      }
                    />
                    <Text
                      style={[
                        styles.sortChipText,
                        sortMode === "category" && styles.sortChipTextActive,
                      ]}
                    >
                      Category
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : null
          }
          testID="documents-parked-list"
        />
      ) : (
        <FlatList
          data={filteredDocs}
          keyExtractor={(d) => d.id}
          renderItem={renderDocRow}
          key={twoCol ? "grid" : "list"}
          numColumns={twoCol ? 2 : 1}
          columnWrapperStyle={twoCol ? styles.gridRow : undefined}
          ItemSeparatorComponent={
            twoCol ? undefined : () => <View style={styles.divider} />
          }
          contentContainerStyle={{ paddingBottom: listBottomPad }}
          refreshControl={
            <RefreshControl
              refreshing={isRefetching}
              onRefresh={refetch}
              tintColor={colors.brandPrimary}
            />
          }
          ListEmptyComponent={
            query.trim() && (data ?? []).length > 0 ? (
              <View style={styles.emptyBox}>
                <Feather name="search" size={22} color={colors.muted} />
                <Text style={styles.emptyText}>
                  No drafts match &ldquo;{query}&rdquo;. Try a shorter word or clear the search.
                </Text>
                <TouchableOpacity
                  style={styles.emptyBtn}
                  onPress={() => setQuery("")}
                  testID="documents-empty-clear-search"
                >
                  <Feather name="x" size={12} color={colors.onBrandPrimary} />
                  <Text style={styles.emptyBtnText}>Clear search</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={styles.emptyBox}>
                <Feather name="file-text" size={22} color={colors.muted} />
                <Text style={styles.emptyText}>
                  No documents yet — tap &ldquo;New here&rdquo; to start one or &ldquo;Import&rdquo; to bring one in.
                </Text>
                <View style={styles.emptyBtnRow}>
                  <TouchableOpacity
                    style={styles.emptyBtn}
                    onPress={() => router.push("/(tabs)" as any)}
                    testID="documents-go-home"
                  >
                    <Feather name="home" size={12} color={colors.onBrandPrimary} />
                    <Text style={styles.emptyBtnText}>New here</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.emptyBtn, styles.emptyBtnSecondary]}
                    onPress={() => setShowImport(true)}
                    testID="documents-empty-import"
                  >
                    <Feather name="upload" size={12} color={colors.brandPrimary} />
                    <Text
                      style={[
                        styles.emptyBtnText,
                        { color: colors.brandPrimary },
                      ]}
                    >
                      Import
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            )
          }
          testID="documents-list"
        />
      )}

      <Modal
        visible={showPaywall}
        transparent
        animationType="slide"
        onRequestClose={() => setShowPaywall(false)}
      >
        <Paywall visible={showPaywall} onClose={() => setShowPaywall(false)} />
      </Modal>

      <ImportSheet visible={showImport} onClose={() => setShowImport(false)} />

      <RenameDocumentSheet
        visible={!!renameTarget}
        initialTitle={renameTarget?.title ?? ""}
        onClose={() => setRenameTarget(null)}
        onRename={async (newTitle) => {
          if (!renameTarget) return;
          await api.updateDocument(renameTarget.id, { title: newTitle });
          await qc.invalidateQueries({ queryKey: ["documents"] });
        }}
      />
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  container: { flex: 1, backgroundColor: colors.surface },
  header: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm,
  },
  pageEyebrow: {
    color: colors.brandPrimary,
    fontSize: 11,
    letterSpacing: 2,
    fontWeight: "700",
    marginBottom: 4,
  },
  pageTitle: {
    color: colors.onSurface,
    fontSize: 26,
    fontWeight: "700",
    letterSpacing: -0.5,
  },

  chipRow: {
    gap: 6,
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.md,
    alignItems: "center",
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipActive: {
    backgroundColor: colors.brandPrimary,
    borderColor: colors.brandPrimary,
  },
  chipText: {
    color: colors.onSurfaceSecondary,
    fontSize: 11,
    fontWeight: "600",
    letterSpacing: 0.3,
  },
  chipTextActive: { color: colors.onBrandPrimary },

  searchWrap: {
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.sm,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  searchBox: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: Platform.OS === "ios" ? 10 : 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSecondary,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: colors.onSurface,
    padding: 0,
  },
  selectPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: Platform.OS === "ios" ? 10 : 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.brandPrimary,
    backgroundColor: colors.surface,
  },
  selectPillText: {
    color: colors.brandPrimary,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.3,
  },

  selectionBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.sm,
    marginBottom: spacing.sm,
    backgroundColor: colors.brandTertiary,
  },
  selectionCancel: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
  },
  selectionCount: {
    color: colors.onBrandTertiary,
    fontSize: 13,
    fontWeight: "700",
    letterSpacing: 0.3,
    marginLeft: 4,
  },
  selectionAction: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.brandPrimary,
    backgroundColor: colors.surface,
  },
  selectionActionText: {
    color: colors.brandPrimary,
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.3,
  },
  selectionDelete: {
    backgroundColor: "#E53935",
    borderColor: "#E53935",
    minWidth: 84,
    justifyContent: "center",
  },

  selectDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 8,
  },
  selectDotOn: {
    backgroundColor: colors.brandPrimary,
    borderColor: colors.brandPrimary,
  },
  rowSelected: { backgroundColor: colors.brandTertiary },

  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    backgroundColor: colors.surface,
    gap: spacing.md,
  },
  rowGrid: {
    flex: 1,
    minWidth: 0,
    marginHorizontal: 6,
    marginVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSecondary,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.lg,
  },
  rowParked: { backgroundColor: colors.surfaceSecondary },
  gridRow: { justifyContent: "space-between", paddingHorizontal: 0 },
  rowPressed: { backgroundColor: colors.surfaceSecondary },
  rowIcon: {
    width: 36,
    height: 36,
    borderRadius: 4,
    backgroundColor: colors.brandTertiary,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
  },
  letterBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.brandPrimary,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 6,
  },
  letterBadgeText: {
    color: colors.onBrandPrimary,
    fontSize: 12,
    fontWeight: "700",
  },
  rowContent: { flex: 1 },
  rowTitle: {
    color: colors.onSurface,
    fontSize: 15,
    fontWeight: "600",
    marginBottom: 2,
  },
  rowMeta: { color: colors.muted, fontSize: 12 },
  deleteBtn: { padding: 6 },
  rowActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  rowActionBtn: {
    padding: 6,
    borderRadius: 8,
  },
  divider: {
    height: 0.5,
    backgroundColor: colors.divider,
    marginLeft: spacing.xl + 36 + spacing.md,
  },

  parkedBanner: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 6,
    marginHorizontal: spacing.xl,
    marginTop: spacing.sm,
    marginBottom: spacing.md,
    padding: spacing.md,
    borderRadius: 6,
    backgroundColor: colors.brandTertiary,
  },
  parkedBannerText: {
    color: colors.onBrandTertiary,
    fontSize: 12,
    lineHeight: 17,
    flex: 1,
  },

  sortRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.sm,
  },
  sortLabel: {
    color: colors.muted,
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 1.5,
    marginRight: 4,
  },
  sortChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  sortChipActive: {
    backgroundColor: colors.brandPrimary,
    borderColor: colors.brandPrimary,
  },
  sortChipText: {
    color: colors.onSurfaceSecondary,
    fontSize: 11,
    fontWeight: "600",
    letterSpacing: 0.3,
  },
  sortChipTextActive: { color: colors.onBrandPrimary },
  categoryHeader: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm,
    backgroundColor: colors.surface,
  },
  categoryHeaderText: {
    color: colors.brandPrimary,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 2,
    textTransform: "uppercase",
  },
  parkedChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: colors.brandTertiary,
    alignSelf: "center",
  },
  parkedChipText: {
    color: colors.onBrandTertiary,
    fontSize: 9,
    fontWeight: "700",
    letterSpacing: 0.5,
  },

  emptyBox: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.xxl,
    gap: spacing.sm,
  },
  emptyText: { color: colors.muted, fontSize: 13, textAlign: "center" },
  emptyBtnRow: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  emptyBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 4,
    backgroundColor: colors.brandPrimary,
  },
  emptyBtnSecondary: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.brandPrimary,
  },
  emptyBtnText: {
    color: colors.onBrandPrimary,
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.4,
  },
}));
