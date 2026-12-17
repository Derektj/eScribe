// Documents (tab 1): "Your library".
//
// Dec 2026 redesign. What a writer sees, top to bottom:
//   * A compact title row with a live count, a Select button and a big
//     "+" that starts a new document.
//   * Search, front and centre. It glows when focused and searches titles
//     and body text as you type, highlighting the match in each title.
//   * A two-way switch with a sliding pill: "My documents" and "Locked
//     templates" (the higher-tier templates, numbered f, g, h… to match
//     the Home screen).
//   * A glossy "Continue writing" card for the last thing you touched, a
//     daily writing spark, and New / Import tiles.
//   * Documents in date shelves (Today, Yesterday, This week…), or A to Z,
//     or longest first. Documents that share a title (opening the same
//     template several times) stack into one card with an "N copies"
//     pill that unfolds the copies.
//   * A slim brand-coloured rail instead of the chunky app-wide bar.
//     Drag it to scrub; the bubble names the shelf you'll land on.
//
// Every row has a fixed height so the rail can place its shelf ticks
// exactly.

import Feather from "@react-native-vector-icons/feather";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as FileSystem from "expo-file-system/legacy";
import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter } from "expo-router";
import * as Sharing from "expo-sharing";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Animated, {
  FadeIn,
  FadeInDown,
  FadeOut,
  interpolate,
  interpolateColor,
  LinearTransition,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppHeader } from "@/src/components/app-header";
import { EditorScrollRail, type RailHeading } from "@/src/components/editor/editor-scroll-rail";
import { ImportSheet } from "@/src/components/import-sheet";
import { Paywall } from "@/src/components/paywall";
import { RenameDocumentSheet } from "@/src/components/rename-document-sheet";
import { api, DocumentListItem } from "@/src/lib/api";
import { useBackground } from "@/src/lib/background";
import { tierRank, useEntitlements } from "@/src/lib/entitlements";
import { TIER_INFO, type Tier } from "@/src/lib/iap";
import { useRestorePortraitOnFocus } from "@/src/lib/orientation";
import { useTheme, type ThemeColors } from "@/src/theme";

// ─── Constants ───────────────────────────────────────────────────────────

type Tab = "mine" | "locked";
type SortMode = "recent" | "az" | "longest";
type LockedSort = "version" | "category";

const SORT_LABEL: Record<SortMode, string> = {
  recent: "Recent",
  az: "A to Z",
  longest: "Longest",
};
const NEXT_SORT: Record<SortMode, SortMode> = {
  recent: "az",
  az: "longest",
  longest: "recent",
};

const LETTERS = "abcdefghijklmnopqrstuvwxyz";
// The MEE orange (same as the app-wide scroll bar), used on this page
// instead of the per-version tint.
const ORANGE = {
  brand: "#D2642D",
  onBrand: "#FFFFFF",
  brandPrimary: "#D2642D",
  onBrandPrimary: "#FFFFFF",
  brandSecondary: "#E07A45",
  onBrandSecondary: "#FFFFFF",
  brandTertiary: "#FFEDD5",
  onBrandTertiary: "#9A3412",
};
// Fixed row heights (row + its bottom gap). The rail relies on them.
const SECTION_H = 44;
const CARD_H = 100;
const VERSION_H = 60;
const LOCKED_H = 92;
const SIDE = 20;

// One spark per day, so the library always offers a way in.
const SPARKS = [
  "Write the first line of a letter you'll never send.",
  "Describe a room using only sounds.",
  "Start with: “Nobody expected the door to open.”",
  "Pick an object on your desk. Give it a secret.",
  "Write 100 words without the letter e.",
  "Two strangers share an umbrella. What do they not say?",
  "Rewrite yesterday as if it were a fairy tale.",
  "A list of things you'd save from a fire, and why.",
  "Write the review of a meal that changed your life.",
  "Begin in the middle of an argument.",
  "Your character finds a note in a library book.",
  "Describe home to someone who has never had one.",
  "Write a job advert for a dragon.",
  "End a story with the word “anyway”.",
];

// ─── Small helpers ───────────────────────────────────────────────────────

function startOfDay(d: Date) {
  const c = new Date(d);
  c.setHours(0, 0, 0, 0);
  return c.getTime();
}

function relativeTime(iso: string): string {
  const d = new Date(iso);
  const ms = Date.now() - d.getTime();
  if (Number.isNaN(ms)) return "";
  const min = Math.floor(ms / 60000);
  if (min < 1) return "Just now";
  if (min < 60) return `${min} min ago`;
  const today = startOfDay(new Date());
  const day = startOfDay(d);
  const time = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  if (day === today) return `Today, ${time}`;
  if (today - day <= 86400000) return `Yesterday, ${time}`;
  if (today - day < 7 * 86400000) {
    return `${d.toLocaleDateString(undefined, { weekday: "long" })}, ${time}`;
  }
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  });
}

function shelfFor(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Older";
  const today = startOfDay(new Date());
  const day = startOfDay(d);
  if (day >= today) return "Today";
  if (today - day <= 86400000) return "Yesterday";
  if (today - day < 7 * 86400000) return "This week";
  const now = new Date();
  if (d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear()) {
    return "Earlier this month";
  }
  return d.toLocaleDateString(undefined, { month: "long", year: "numeric" });
}

function compactNumber(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}m`;
  if (n >= 10_000) return `${Math.round(n / 1000)}k`;
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  return String(n);
}

function greeting(): string {
  const h = new Date().getHours();
  if (h < 5) return "Burning the midnight oil";
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

function initialOf(title: string): string {
  const m = (title || "").match(/[A-Za-z0-9À-ɏ]/);
  return m ? m[0].toUpperCase() : "#";
}

function snippetOf(doc: DocumentListItem, query: string): string {
  const text = (doc.content_preview || "").replace(/\s+/g, " ").trim();
  if (!text) return "Empty page, waiting for its first word";
  const q = query.trim().toLowerCase();
  if (q) {
    const at = text.toLowerCase().indexOf(q);
    // Show the bit of body text that matched, not just the opening.
    if (at > 30) return `…${text.slice(at - 20)}`;
  }
  return text;
}

function tap() {
  if (Platform.OS !== "web") Haptics.selectionAsync().catch(() => {});
}

// ─── Rows ────────────────────────────────────────────────────────────────

type Row =
  | { kind: "section"; key: string; label: string; count: number }
  | {
      kind: "doc";
      key: string;
      doc: DocumentListItem;
      copies: DocumentListItem[]; // older docs with the same title
      groupKey: string;
    }
  | { kind: "version"; key: string; doc: DocumentListItem; last: boolean }
  | { kind: "locked"; key: string; template: any; letter: string };

function rowHeight(r: Row) {
  switch (r.kind) {
    case "section":
      return SECTION_H;
    case "doc":
      return CARD_H;
    case "version":
      return VERSION_H;
    case "locked":
      return LOCKED_H;
  }
}

// ─── Screen ──────────────────────────────────────────────────────────────

export default function DocumentsScreen() {
  useRestorePortraitOnFocus();
  const { width: winW, height: winH } = useWindowDimensions();
  // Short landscape phone: header scrolls with the list.
  const compact = winW > winH && winH < 520;
  const { colors: themeColors } = useTheme();
  // This page always wears the app's orange, whatever the version tint.
  const colors = useMemo<ThemeColors>(() => ({ ...themeColors, ...ORANGE }), [themeColors]);
  const styles = useMemo(() => stylesFor(colors), [colors]);
  const router = useRouter();
  const qc = useQueryClient();
  const insets = useSafeAreaInsets();
  const ent = useEntitlements();
  const { bg } = useBackground();

  const [tab, setTab] = useState<Tab>("mine");
  const [sortMode, setSortMode] = useState<SortMode>("recent");
  const [lockedSort, setLockedSort] = useState<LockedSort>("version");
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [showPaywall, setShowPaywall] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [renameTarget, setRenameTarget] = useState<DocumentListItem | null>(null);
  const [menuTarget, setMenuTarget] = useState<DocumentListItem | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [explicitSelectMode, setExplicitSelectMode] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const selectionMode = explicitSelectMode || selectedIds.size > 0;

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

  const { data, isLoading, isRefetching, refetch } = useQuery({
    queryKey: ["documents"],
    queryFn: () => api.listDocuments(),
  });
  const { data: templates } = useQuery({
    queryKey: ["templates"],
    queryFn: () => api.listTemplates(),
  });

  const docs = useMemo(() => data ?? [], [data]);
  const totalWords = useMemo(
    () => docs.reduce((s, d) => s + (d.word_count || 0), 0),
    [docs],
  );
  const latest = useMemo(() => {
    let best: DocumentListItem | null = null;
    for (const d of docs) if (!best || d.updated_at > best.updated_at) best = d;
    return best;
  }, [docs]);
  const editedToday = useMemo(() => {
    const today = startOfDay(new Date());
    return docs.filter((d) => new Date(d.updated_at).getTime() >= today).length;
  }, [docs]);

  const parkedTemplates = useMemo(() => {
    const list = (templates ?? []).filter(
      (t) => tierRank(t.min_tier as Tier) > tierRank(ent.effectiveTier),
    );
    return [...list].sort((a: any, b: any) => {
      if (lockedSort === "version") {
        const d = tierRank(a.min_tier as Tier) - tierRank(b.min_tier as Tier);
        if (d) return d;
      } else {
        const ca = a.category ?? "";
        const cb = b.category ?? "";
        if (ca !== cb) return ca.localeCompare(cb);
      }
      return a.name.localeCompare(b.name);
    });
  }, [templates, ent.effectiveTier, lockedSort]);

  const filteredDocs = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return docs;
    return docs.filter(
      (d) =>
        (d.title ?? "").toLowerCase().includes(q) ||
        (d.content_preview ?? "").toLowerCase().includes(q),
    );
  }, [docs, query]);

  const searching = query.trim().length > 0;

  // ── Build the flat row list (+ rail headings) ──
  const { rows, headings } = useMemo(() => {
    const out: Row[] = [];
    const heads: { offset: number; text: string }[] = [];
    let offset = 0;
    const push = (r: Row) => {
      if (r.kind === "section") heads.push({ offset, text: r.label });
      out.push(r);
      offset += rowHeight(r);
    };

    if (tab === "locked") {
      let lastCat = "";
      parkedTemplates.forEach((t: any, i) => {
        if (lockedSort === "category") {
          const cat = t.category ?? "Uncategorised";
          if (cat !== lastCat) {
            const count = parkedTemplates.filter(
              (x: any) => (x.category ?? "Uncategorised") === cat,
            ).length;
            push({ kind: "section", key: `cat-${cat}`, label: cat, count });
            lastCat = cat;
          }
        }
        // Home already labels the first five templates a–e.
        push({
          kind: "locked",
          key: `tpl-${t.id}`,
          template: t,
          letter: LETTERS[i + 5] ?? String(i + 6),
        });
      });
      return { rows: out, headings: heads };
    }

    // Stack documents that share a title. In select mode every document
    // stands on its own so each can be ticked.
    type Group = { key: string; docs: DocumentListItem[] };
    const groups: Group[] = [];
    if (selectionMode) {
      for (const d of filteredDocs) groups.push({ key: d.id, docs: [d] });
    } else {
      const byTitle = new Map<string, Group>();
      for (const d of filteredDocs) {
        const k = (d.title || "Untitled").trim().toLowerCase();
        let g = byTitle.get(k);
        if (!g) {
          g = { key: `g-${k}`, docs: [] };
          byTitle.set(k, g);
          groups.push(g);
        }
        g.docs.push(d);
      }
      for (const g of groups) g.docs.sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1));
    }

    if (sortMode === "recent") {
      groups.sort((a, b) => (a.docs[0].updated_at < b.docs[0].updated_at ? 1 : -1));
    } else if (sortMode === "az") {
      groups.sort((a, b) =>
        (a.docs[0].title || "").localeCompare(b.docs[0].title || "", undefined, {
          sensitivity: "base",
          numeric: true,
        }),
      );
    } else {
      groups.sort((a, b) => (b.docs[0].word_count || 0) - (a.docs[0].word_count || 0));
    }

    const shelfOf = (g: Group) =>
      sortMode === "recent"
        ? shelfFor(g.docs[0].updated_at)
        : sortMode === "az"
          ? initialOf(g.docs[0].title)
          : "";
    const counts = new Map<string, number>();
    for (const g of groups) {
      const s = shelfOf(g);
      counts.set(s, (counts.get(s) ?? 0) + g.docs.length);
    }

    let lastShelf: string | null = null;
    for (const g of groups) {
      const shelf = shelfOf(g);
      if (shelf && shelf !== lastShelf) {
        push({ kind: "section", key: `s-${shelf}`, label: shelf, count: counts.get(shelf) ?? 0 });
      }
      lastShelf = shelf;
      const [head, ...rest] = g.docs;
      push({ kind: "doc", key: head.id, doc: head, copies: rest, groupKey: g.key });
      if (rest.length && expanded.has(g.key)) {
        rest.forEach((d, i) =>
          push({ kind: "version", key: `v-${d.id}`, doc: d, last: i === rest.length - 1 }),
        );
      }
    }
    return { rows: out, headings: heads };
  }, [tab, parkedTemplates, lockedSort, filteredDocs, selectionMode, sortMode, expanded]);

  const railHeadings = useMemo<RailHeading[]>(
    () => headings.map((h) => ({ y: headerH + h.offset, level: 1, text: h.text })),
    [headings, headerH],
  );

  // ── Actions ──
  const openDoc = useCallback(
    (id: string) => {
      tap();
      router.push(`/editor/${id}`);
    },
    [router],
  );
  const goNew = useCallback(() => {
    tap();
    router.push("/(tabs)" as any);
  }, [router]);

  const toggleSelect = useCallback((id: string) => {
    tap();
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);
  const clearSelection = useCallback(() => {
    setSelectedIds(new Set());
    setExplicitSelectMode(false);
  }, []);
  const allSelected = filteredDocs.length > 0 && selectedIds.size === filteredDocs.length;
  const selectAll = useCallback(() => {
    tap();
    setSelectedIds(allSelected ? new Set() : new Set(filteredDocs.map((d) => d.id)));
  }, [allSelected, filteredDocs]);

  const toggleExpand = useCallback((key: string) => {
    tap();
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.deleteDocument(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["documents"] }),
  });
  const duplicateMutation = useMutation({
    mutationFn: (doc: DocumentListItem) =>
      api.duplicateDocument(doc.id, `${doc.title || "Untitled"} (copy)`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["documents"] }),
  });

  const shareDocs = useCallback(async (ids: string[]) => {
    if (ids.length === 0) return;
    // One .txt with clear title dividers: iOS apps often refuse many
    // attachments in a single share.
    const chunks: string[] = [];
    for (const id of ids) {
      try {
        const doc = await api.getDocument(id);
        chunks.push(
          `# ${doc.title || "Untitled"}\n_Updated ${doc.updated_at}_\n\n` +
            (doc.content_text || "").trim() +
            "\n\n---\n",
        );
      } catch {
        chunks.push(`# (couldn't load ${id})\n\n---\n`);
      }
    }
    const bundle = chunks.join("\n");
    const name = ids.length === 1 ? "mee-document.txt" : `mee-bundle-${ids.length}-docs.txt`;

    if (Platform.OS === "web") {
      const w: any = globalThis as any;
      const url = w.URL.createObjectURL(new Blob([bundle], { type: "text/plain" }));
      const a = w.document.createElement("a");
      a.href = url;
      a.download = name;
      w.document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        w.document.body.removeChild(a);
        w.URL.revokeObjectURL(url);
      }, 500);
      return;
    }
    const dir = FileSystem.cacheDirectory ?? FileSystem.documentDirectory;
    if (!dir) return;
    const uri = `${dir}${name}`;
    await FileSystem.writeAsStringAsync(uri, bundle, { encoding: FileSystem.EncodingType.UTF8 });
    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(uri, {
        dialogTitle: ids.length === 1 ? "Share document" : `Share ${ids.length} documents`,
        mimeType: "text/plain",
        UTI: "public.plain-text",
      });
    }
  }, []);

  const bulkShare = useCallback(async () => {
    setBulkBusy(true);
    try {
      await shareDocs(Array.from(selectedIds));
      clearSelection();
    } catch (e: any) {
      Alert.alert("Couldn't share", e?.message ?? "Please try again.");
    } finally {
      setBulkBusy(false);
    }
  }, [selectedIds, shareDocs, clearSelection]);

  const bulkDelete = useCallback(() => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    const run = async () => {
      setBulkBusy(true);
      try {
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
    };
    const noun = ids.length === 1 ? "document" : "documents";
    if (Platform.OS === "web") {
      if ((globalThis as any).confirm?.(`Delete ${ids.length} ${noun}?`)) run();
      return;
    }
    Alert.alert(`Delete ${ids.length} ${noun}?`, "This can't be undone from the app.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: run },
    ]);
  }, [selectedIds, qc, clearSelection]);

  // iOS refuses a new sheet or share panel while a Modal is still
  // closing, so wait for the menu to finish sliding away.
  const afterMenu = useCallback((fn: () => void) => {
    setMenuTarget(null);
    setTimeout(fn, Platform.OS === "ios" ? 450 : 50);
  }, []);

  // ── Header pieces ──
  const cycleSort = () => {
    tap();
    setSortMode((s) => NEXT_SORT[s]);
  };

  const listHeader = (
    <View onLayout={(e) => setHeaderH(e.nativeEvent.layout.height)}>
      {tab === "mine" && !searching && !selectionMode ? (
        <>
          {latest ? (
            <ContinueCard doc={latest} colors={colors} onOpen={() => openDoc(latest.id)} />
          ) : null}
          <View style={styles.quickRow}>
            <QuickTile
              icon="plus"
              title="New document"
              caption="Pick a template"
              onPress={goNew}
              colors={colors}
              filled
              testID="documents-quick-new"
            />
            <QuickTile
              icon="download"
              title="Import"
              caption="Word, PDF or text"
              onPress={() => {
                tap();
                setShowImport(true);
              }}
              colors={colors}
              testID="documents-quick-import"
            />
          </View>
          <SparkCard colors={colors} onPress={goNew} />
        </>
      ) : null}

      {tab === "mine" ? (
        <View style={styles.listBar}>
          <Text style={styles.listBarTitle} numberOfLines={1}>
            {searching
              ? `${filteredDocs.length} ${filteredDocs.length === 1 ? "match" : "matches"} for “${query.trim()}”`
              : selectionMode
                ? "Tap documents to select them"
                : "All documents"}
          </Text>
          {!selectionMode ? (
            <Pressable
              onPress={cycleSort}
              style={({ pressed }) => [styles.sortBtn, pressed && { opacity: 0.6 }]}
              testID="documents-sort"
              accessibilityLabel={`Sort: ${SORT_LABEL[sortMode]}. Tap to change.`}
            >
              <Feather
                name={sortMode === "recent" ? "clock" : sortMode === "az" ? "type" : "bar-chart-2"}
                size={12}
                color={colors.brandPrimary}
              />
              <Text style={styles.sortBtnText}>{SORT_LABEL[sortMode]}</Text>
              <Feather name="repeat" size={11} color={colors.muted} />
            </Pressable>
          ) : null}
        </View>
      ) : parkedTemplates.length > 0 ? (
        <View>
          <View style={styles.lockedBanner}>
            <View style={styles.lockedBannerIcon}>
              <Feather name="unlock" size={14} color={colors.onBrandPrimary} />
            </View>
            <Text style={styles.lockedBannerText}>
              These templates come with a higher version. Tap any one to see the plan that unlocks it.
            </Text>
          </View>
          <View style={styles.listBar}>
            <Text style={styles.listBarTitle}>Sort by</Text>
            <View style={{ flexDirection: "row", gap: 6 }}>
              {(["version", "category"] as const).map((k) => (
                <Pressable
                  key={k}
                  onPress={() => {
                    tap();
                    setLockedSort(k);
                  }}
                  style={[styles.sortBtn, lockedSort === k && styles.sortBtnActive]}
                  testID={`sort-by-${k}`}
                >
                  <Feather
                    name={k === "version" ? "layers" : "folder"}
                    size={12}
                    color={lockedSort === k ? colors.onBrandPrimary : colors.brandPrimary}
                  />
                  <Text style={[styles.sortBtnText, lockedSort === k && { color: colors.onBrandPrimary }]}>
                    {k === "version" ? "Version" : "Category"}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
          <View style={{ height: 10 }} />
        </View>
      ) : null}
    </View>
  );

  const emptyState =
    tab === "locked" ? (
      <EmptyState
        icon="award"
        title="Nothing locked"
        body="You already own every template. Enjoy the whole shelf."
        colors={colors}
      />
    ) : isLoading ? (
      <View style={{ paddingTop: 48, alignItems: "center" }}>
        <ActivityIndicator accessibilityLabel="Loading" color={colors.brandPrimary} />
      </View>
    ) : searching && docs.length > 0 ? (
      <EmptyState
        icon="search"
        title="No matches"
        body={`Nothing has “${query.trim()}” in its title or text. Try a shorter word.`}
        colors={colors}
        primary={{ label: "Clear search", icon: "x", onPress: () => setQuery("") }}
      />
    ) : (
      <EmptyState
        icon="feather"
        title="Your shelf is waiting"
        body="Start a document from a template, or bring in one you already have."
        colors={colors}
        primary={{ label: "New document", icon: "plus", onPress: goNew }}
        secondary={{ label: "Import", icon: "download", onPress: () => setShowImport(true) }}
      />
    );

  const renderItem = ({ item, index }: { item: Row; index: number }) => {
    const entering =
      index < 14 ? FadeInDown.duration(380).delay(Math.min(index, 10) * 40) : undefined;
    switch (item.kind) {
      case "section":
        return (
          <Animated.View entering={entering} style={styles.section}>
            <View style={styles.sectionDot} />
            <Text style={styles.sectionText} numberOfLines={1}>
              {item.label}
            </Text>
            <View style={styles.sectionLine} />
            <Text style={styles.sectionCount}>{item.count}</Text>
          </Animated.View>
        );
      case "doc":
        return (
          <Animated.View entering={entering}>
            <DocCard
              doc={item.doc}
              copies={item.copies.length}
              expanded={expanded.has(item.groupKey)}
              query={query}
              colors={colors}
              selectionMode={selectionMode}
              selected={selectedIds.has(item.doc.id)}
              onPress={() => (selectionMode ? toggleSelect(item.doc.id) : openDoc(item.doc.id))}
              onLongPress={() => {
                if (Platform.OS !== "web") Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                toggleSelect(item.doc.id);
              }}
              onMore={() => {
                tap();
                setMenuTarget(item.doc);
              }}
              onToggleCopies={() => toggleExpand(item.groupKey)}
            />
          </Animated.View>
        );
      case "version":
        return (
          <Animated.View entering={FadeInDown.duration(260)} exiting={FadeOut.duration(150)}>
            <VersionRow
              doc={item.doc}
              last={item.last}
              colors={colors}
              onPress={() => openDoc(item.doc.id)}
              onMore={() => {
                tap();
                setMenuTarget(item.doc);
              }}
            />
          </Animated.View>
        );
      case "locked":
        return (
          <Animated.View entering={entering}>
            <LockedCard
              template={item.template}
              letter={item.letter}
              colors={colors}
              onPress={() => {
                tap();
                setShowPaywall(true);
              }}
            />
          </Animated.View>
        );
    }
  };

  const topBlock = (
      <View style={styles.top}>
        {selectionMode ? (
          <Animated.View entering={FadeIn.duration(180)} style={styles.selectionBar} testID="documents-selection-bar">
            <Pressable onPress={clearSelection} hitSlop={10} style={styles.selectionClose} testID="documents-selection-cancel">
              <Feather name="x" size={18} color={colors.onSurface} />
            </Pressable>
            <View style={{ flex: 1 }}>
              <Text style={styles.selectionCount}>{selectedIds.size} selected</Text>
              <Pressable onPress={selectAll} hitSlop={6} testID="documents-select-all">
                <Text style={styles.selectAllText}>{allSelected ? "Select none" : "Select all"}</Text>
              </Pressable>
            </View>
            <Pressable
              style={[styles.selAction, (bulkBusy || !selectedIds.size) && { opacity: 0.45 }]}
              onPress={bulkShare}
              disabled={bulkBusy || !selectedIds.size}
              testID="documents-bulk-share"
            >
              <Feather name="share" size={14} color={colors.brandPrimary} />
              <Text style={styles.selActionText}>Share</Text>
            </Pressable>
            <Pressable
              style={[styles.selAction, styles.selDelete, (bulkBusy || !selectedIds.size) && { opacity: 0.45 }]}
              onPress={bulkDelete}
              disabled={bulkBusy || !selectedIds.size}
              testID="documents-bulk-delete"
            >
              {bulkBusy ? (
                <ActivityIndicator accessibilityLabel="Loading" size="small" color="#fff" />
              ) : (
                <>
                  <Feather name="trash-2" size={14} color="#fff" />
                  <Text style={[styles.selActionText, { color: "#fff" }]}>Delete</Text>
                </>
              )}
            </Pressable>
          </Animated.View>
        ) : (
          <>
            <View style={styles.titleRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.pageTitle}>Your library</Text>
                <Text style={styles.pageSub} numberOfLines={1}>
                  {docs.length} {docs.length === 1 ? "document" : "documents"} · {compactNumber(totalWords)} words
                  {editedToday ? ` · ${editedToday} today` : ""}
                </Text>
              </View>
              {tab === "mine" && docs.length > 0 ? (
                <Pressable
                  onPress={() => {
                    tap();
                    setExplicitSelectMode(true);
                  }}
                  style={({ pressed }) => [styles.iconBtn, pressed && { opacity: 0.6 }]}
                  testID="documents-select-pill"
                  accessibilityLabel="Select documents to share or delete"
                >
                  <Feather name="check-circle" size={18} color={colors.onSurfaceSecondary} />
                </Pressable>
              ) : null}
              <NewButton colors={colors} onPress={goNew} />
            </View>
            <SearchBar
              value={query}
              onChange={setQuery}
              colors={colors}
              placeholder={
                tab === "locked"
                  ? "Search is for your documents"
                  : `Search ${docs.length || ""} documents and their text`
              }
              onFocus={() => tab === "locked" && setTab("mine")}
            />
          </>
        )}
        <Segmented
          value={tab}
          onChange={(t) => {
            tap();
            setTab(t);
          }}
          colors={colors}
          options={[
            { key: "mine", label: "My documents", count: docs.length, icon: "file-text" },
            { key: "locked", label: "Locked templates", count: parkedTemplates.length, icon: "lock" },
          ]}
        />
      </View>
  );

  return (
    <View style={[styles.container, { backgroundColor: bg, paddingTop: insets.top }]}>
      <AppHeader />

      {/* ── Top: title, search, switch. Fixed on tall screens; on short
           landscape phones it scrolls away with the list so the documents
           get the whole height. ── */}
      {compact ? null : topBlock}

      {/* ── List + slim rail ── */}
      <View style={styles.listWrap}>
        <Animated.FlatList
          ref={listRef}
          data={rows}
          keyExtractor={(r) => r.key}
          renderItem={renderItem}
          itemLayoutAnimation={LinearTransition.springify().damping(22).stiffness(220)}
          onScroll={onScroll}
          scrollEventThrottle={16}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          onLayout={(e: LayoutChangeEvent) => setViewportH(e.nativeEvent.layout.height)}
          onContentSizeChange={(_w: number, h: number) => setContentH(h)}
          ListHeaderComponent={
            compact ? (
              <>
                {topBlock}
                {listHeader}
              </>
            ) : (
              listHeader
            )
          }
          ListEmptyComponent={emptyState}
          contentContainerStyle={styles.listContent}
          style={styles.list}
          refreshControl={
            <RefreshControl refreshing={isRefetching} onRefresh={() => {
              refetch();
            }} tintColor={colors.brandPrimary} />
          }
          testID={tab === "locked" ? "documents-parked-list" : "documents-list"}
        />
        <EditorScrollRail
          scrollRef={listRef}
          showTicks={false}
          alwaysVisible
          scrollY={scrollY}
          viewportH={viewportH}
          contentH={contentH}
          headings={railHeadings}
          pageBreaks={[]}
          accent={colors.brandPrimary}
        />
      </View>

      <DocMenu
        doc={menuTarget}
        colors={colors}
        onClose={() => setMenuTarget(null)}
        onOpen={(d) => afterMenu(() => openDoc(d.id))}
        onRename={(d) => afterMenu(() => setRenameTarget(d))}
        onDuplicate={(d) => {
          setMenuTarget(null);
          duplicateMutation.mutate(d);
        }}
        onShare={(d) =>
          afterMenu(() => {
            shareDocs([d.id]).catch((e: any) =>
              Alert.alert("Couldn't share", e?.message ?? "Please try again."),
            );
          })
        }
        onDelete={(d) => {
          setMenuTarget(null);
          deleteMutation.mutate(d.id);
        }}
      />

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

// ─── Pieces ──────────────────────────────────────────────────────────────

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** Pressable that springs down a touch when pressed. */
function Squish({
  children,
  style,
  onPress,
  onLongPress,
  testID,
  accessibilityLabel,
  to = 0.97,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  onLongPress?: () => void;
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
      delayLongPress={350}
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

function NewButton({ colors, onPress }: { colors: ThemeColors; onPress: () => void }) {
  return (
    <Squish onPress={onPress} to={0.9} testID="documents-new" accessibilityLabel="New document">
      <LinearGradient
        colors={[colors.brandSecondary, colors.brandPrimary]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[localStyles.newBtn, { shadowColor: colors.brandPrimary }]}
      >
        <LinearGradient
          colors={["rgba(255,255,255,0.45)", "rgba(255,255,255,0)"]}
          style={localStyles.newBtnGloss}
        />
        <Feather name="plus" size={22} color={colors.onBrandPrimary} />
      </LinearGradient>
    </Squish>
  );
}

function SearchBar({
  value,
  onChange,
  colors,
  placeholder,
  onFocus,
}: {
  value: string;
  onChange: (v: string) => void;
  colors: ThemeColors;
  placeholder: string;
  onFocus?: () => void;
}) {
  const focus = useSharedValue(0);
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const boxStyle = useAnimatedStyle(() => ({
    borderColor: interpolateColor(focus.value, [0, 1], [colors.border, colors.brandPrimary]),
    shadowOpacity: interpolate(focus.value, [0, 1], [0.05, 0.18]),
    transform: [{ scale: interpolate(focus.value, [0, 1], [1, 1.01]) }],
  }));
  return (
    <Animated.View
      style={[localStyles.searchBox, { backgroundColor: "#FFFFFF", shadowColor: colors.brandPrimary }, boxStyle]}
    >
      <Feather name="search" size={17} color={colors.brandPrimary} />
      <TextInput
        ref={inputRef}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        style={[localStyles.searchInput, { color: colors.onSurface }]}
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        clearButtonMode="never"
        onFocus={() => {
          focus.value = withTiming(1, { duration: 180 });
          onFocus?.();
        }}
        onBlur={() => {
          focus.value = withTiming(0, { duration: 220 });
        }}
        testID="documents-search-input"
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
            testID="documents-search-clear"
            accessibilityLabel="Clear search"
          >
            <Feather name="x" size={12} color={colors.onSurfaceSecondary} />
          </Pressable>
        </Animated.View>
      ) : null}
    </Animated.View>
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
  options: { key: K; label: string; count: number; icon: string }[];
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
      testID="documents-filter-chips"
      accessibilityRole="tablist"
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
            testID={`docs-filter-${o.key === "mine" ? "saved" : "view-others"}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
          >
            <Feather name={o.icon as any} size={13} color={on ? colors.onBrandPrimary : colors.onSurfaceSecondary} />
            <Text
              style={[localStyles.segText, { color: on ? colors.onBrandPrimary : colors.onSurfaceSecondary }]}
              numberOfLines={1}
            >
              {o.label}
            </Text>
            <View
              style={[
                localStyles.segCount,
                { backgroundColor: on ? "rgba(255,255,255,0.22)" : colors.surface },
              ]}
            >
              <Text style={[localStyles.segCountText, { color: on ? colors.onBrandPrimary : colors.muted }]}>
                {o.count}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

function ContinueCard({
  doc,
  colors,
  onOpen,
}: {
  doc: DocumentListItem;
  colors: ThemeColors;
  onOpen: () => void;
}) {
  // Slow drifting glow behind the card's corner, so the page feels alive.
  const drift = useSharedValue(0);
  useEffect(() => {
    drift.value = withRepeat(withTiming(1, { duration: 4200 }), -1, true);
  }, [drift]);
  const orb = useAnimatedStyle(() => ({
    transform: [
      { translateX: interpolate(drift.value, [0, 1], [0, -24]) },
      { translateY: interpolate(drift.value, [0, 1], [0, 14]) },
      { scale: interpolate(drift.value, [0, 1], [1, 1.15]) },
    ],
  }));
  return (
    <Animated.View entering={FadeInDown.duration(420)}>
      <Squish onPress={onOpen} style={localStyles.heroWrap} testID="documents-continue" accessibilityLabel={`Continue writing ${doc.title}`}>
        <LinearGradient
          colors={[colors.brandSecondary, colors.brandPrimary, colors.onBrandTertiary]}
          locations={[0, 0.55, 1]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[localStyles.hero, { shadowColor: colors.brandPrimary }]}
        >
          <Animated.View style={[localStyles.heroOrb, orb]} />
          <View style={localStyles.heroOrbSmall} />
          <LinearGradient
            colors={["rgba(255,255,255,0.32)", "rgba(255,255,255,0.04)", "rgba(255,255,255,0)"]}
            locations={[0, 0.5, 1]}
            style={localStyles.heroGloss}
          />
          <View style={localStyles.heroTop}>
            <View style={localStyles.heroBadge}>
              <Feather name="edit-3" size={11} color="#fff" />
              <Text style={localStyles.heroBadgeText}>CONTINUE WRITING</Text>
            </View>
            <Text style={localStyles.heroGreeting}>{greeting()}</Text>
          </View>
          <Text style={localStyles.heroTitle} numberOfLines={1}>
            {doc.title || "Untitled"}
          </Text>
          <Text style={localStyles.heroSnippet} numberOfLines={1}>
            {snippetOf(doc, "")}
          </Text>
          <View style={localStyles.heroFoot}>
            <Text style={localStyles.heroMeta} numberOfLines={1}>
              {relativeTime(doc.updated_at)} · {doc.word_count} words
            </Text>
            <View style={localStyles.heroBtn}>
              <Text style={[localStyles.heroBtnText, { color: colors.brandPrimary }]}>Open</Text>
              <Feather name="arrow-right" size={14} color={colors.brandPrimary} />
            </View>
          </View>
        </LinearGradient>
      </Squish>
    </Animated.View>
  );
}

function QuickTile({
  icon,
  title,
  caption,
  onPress,
  colors,
  filled,
  testID,
}: {
  icon: string;
  title: string;
  caption: string;
  onPress: () => void;
  colors: ThemeColors;
  filled?: boolean;
  testID?: string;
}) {
  return (
    <Squish onPress={onPress} style={{ flex: 1 }} testID={testID}>
      <View style={[localStyles.tile, { borderColor: colors.border }]}>
        <View
          style={[
            localStyles.tileIcon,
            { backgroundColor: filled ? colors.brandPrimary : colors.brandTertiary },
          ]}
        >
          <Feather name={icon as any} size={16} color={filled ? colors.onBrandPrimary : colors.brandPrimary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[localStyles.tileTitle, { color: colors.onSurface }]} numberOfLines={1}>
            {title}
          </Text>
          <Text style={[localStyles.tileCaption, { color: colors.muted }]} numberOfLines={1}>
            {caption}
          </Text>
        </View>
      </View>
    </Squish>
  );
}

function SparkCard({ colors, onPress }: { colors: ThemeColors; onPress: () => void }) {
  const [i, setI] = useState(() => Math.floor(Date.now() / 86400000) % SPARKS.length);
  const twinkle = useSharedValue(0);
  useEffect(() => {
    twinkle.value = withRepeat(
      withSequence(withTiming(1, { duration: 900 }), withTiming(0, { duration: 900 })),
      -1,
    );
  }, [twinkle]);
  const star = useAnimatedStyle(() => ({
    opacity: 0.6 + twinkle.value * 0.4,
    transform: [{ rotate: `${twinkle.value * 20}deg` }, { scale: 0.9 + twinkle.value * 0.2 }],
  }));
  return (
    <View style={[localStyles.spark, { borderColor: colors.brandTertiary, backgroundColor: "#FFFFFF" }]}>
      <Animated.View style={[localStyles.sparkIcon, { backgroundColor: colors.brandTertiary }, star]}>
        <Feather name="star" size={14} color={colors.brandPrimary} />
      </Animated.View>
      <Pressable style={{ flex: 1 }} onPress={onPress} testID="documents-spark">
        <Text style={[localStyles.sparkLabel, { color: colors.brandPrimary }]}>TODAY&apos;S SPARK</Text>
        <Animated.Text
          key={i}
          entering={FadeIn.duration(300)}
          style={[localStyles.sparkText, { color: colors.onSurface }]}
          numberOfLines={2}
        >
          {SPARKS[i]}
        </Animated.Text>
      </Pressable>
      <Pressable
        onPress={() => {
          tap();
          setI((v) => (v + 1) % SPARKS.length);
        }}
        hitSlop={10}
        style={localStyles.sparkShuffle}
        accessibilityLabel="Another idea"
        testID="documents-spark-shuffle"
      >
        <Feather name="shuffle" size={14} color={colors.muted} />
      </Pressable>
    </View>
  );
}

function Highlight({
  text,
  query,
  style,
  markColor,
}: {
  text: string;
  query: string;
  style: any;
  markColor: string;
}) {
  const q = query.trim();
  if (!q) return <Text style={style} numberOfLines={1}>{text}</Text>;
  const at = text.toLowerCase().indexOf(q.toLowerCase());
  if (at < 0) return <Text style={style} numberOfLines={1}>{text}</Text>;
  return (
    <Text style={style} numberOfLines={1}>
      {text.slice(0, at)}
      <Text style={{ backgroundColor: markColor }}>{text.slice(at, at + q.length)}</Text>
      {text.slice(at + q.length)}
    </Text>
  );
}

const DocCard = memo(function DocCard({
  doc,
  copies,
  expanded,
  query,
  colors,
  selectionMode,
  selected,
  onPress,
  onLongPress,
  onMore,
  onToggleCopies,
}: {
  doc: DocumentListItem;
  copies: number;
  expanded: boolean;
  query: string;
  colors: ThemeColors;
  selectionMode: boolean;
  selected: boolean;
  onPress: () => void;
  onLongPress: () => void;
  onMore: () => void;
  onToggleCopies: () => void;
}) {
  const rot = useSharedValue(expanded ? 1 : 0);
  useEffect(() => {
    rot.value = withSpring(expanded ? 1 : 0, { damping: 16, stiffness: 220 });
  }, [expanded, rot]);
  const chevron = useAnimatedStyle(() => ({ transform: [{ rotate: `${rot.value * 180}deg` }] }));
  const stacked = copies > 0 && !expanded;

  return (
    <View style={localStyles.cardSlot}>
      {stacked ? (
        <>
          <View style={[localStyles.stack2, { borderColor: colors.border }]} />
          <View style={[localStyles.stack1, { borderColor: colors.border }]} />
        </>
      ) : null}
      <Squish
        onPress={onPress}
        onLongPress={onLongPress}
        style={[
          localStyles.card,
          { borderColor: selected ? colors.brandPrimary : "rgba(0,0,0,0.05)" },
          selected && { backgroundColor: colors.brandTertiary },
        ]}
        testID={`document-row-${doc.id}`}
        accessibilityLabel={`${doc.title}, ${relativeTime(doc.updated_at)}`}
      >
        {selectionMode ? (
          <View
            style={[
              localStyles.check,
              { borderColor: selected ? colors.brandPrimary : colors.borderStrong },
              selected && { backgroundColor: colors.brandPrimary },
            ]}
            testID={`document-select-${doc.id}`}
          >
            {selected ? <Feather name="check" size={16} color={colors.onBrandPrimary} /> : null}
          </View>
        ) : (
          <LinearGradient
            colors={[colors.brandTertiary, "#FFFFFF"]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[localStyles.monogram, { borderColor: colors.brandTertiary }]}
          >
            <Text style={[localStyles.monogramText, { color: colors.brandPrimary }]}>
              {initialOf(doc.title)}
            </Text>
            <View style={[localStyles.monogramFold, { backgroundColor: colors.brandTertiary }]} />
          </LinearGradient>
        )}

        <View style={localStyles.cardBody}>
          <Highlight
            text={doc.title || "Untitled"}
            query={query}
            style={[localStyles.cardTitle, { color: colors.onSurface }]}
            markColor={colors.brandTertiary}
          />
          <Text style={[localStyles.cardSnippet, { color: colors.onSurfaceTertiary }]} numberOfLines={1}>
            {snippetOf(doc, query)}
          </Text>
          <View style={localStyles.metaRow}>
            <Feather name="clock" size={11} color={colors.muted} />
            <Text style={[localStyles.metaText, { color: colors.muted }]} numberOfLines={1}>
              {relativeTime(doc.updated_at)}
            </Text>
            <View style={[localStyles.metaDot, { backgroundColor: colors.borderStrong }]} />
            <Text style={[localStyles.metaText, { color: colors.muted }]} numberOfLines={1}>
              {doc.word_count} words
            </Text>
            {copies > 0 && !selectionMode ? (
              <Pressable
                onPress={onToggleCopies}
                hitSlop={8}
                style={[localStyles.copiesPill, { backgroundColor: colors.brandTertiary }]}
                testID={`document-copies-${doc.id}`}
                accessibilityLabel={`${copies} more with this title. Tap to ${expanded ? "hide" : "show"}.`}
              >
                <Feather name="layers" size={10} color={colors.onBrandTertiary} />
                <Text style={[localStyles.copiesText, { color: colors.onBrandTertiary }]}>
                  +{copies} {copies === 1 ? "copy" : "copies"}
                </Text>
                <Animated.View style={chevron}>
                  <Feather name="chevron-down" size={11} color={colors.onBrandTertiary} />
                </Animated.View>
              </Pressable>
            ) : null}
          </View>
        </View>

        {selectionMode ? null : (
          <Pressable
            onPress={onMore}
            hitSlop={10}
            style={({ pressed }) => [localStyles.moreBtn, pressed && { backgroundColor: colors.surfaceTertiary }]}
            testID={`document-more-${doc.id}`}
            accessibilityLabel="More actions"
          >
            <Feather name="more-horizontal" size={18} color={colors.muted} />
          </Pressable>
        )}
      </Squish>
    </View>
  );
});

function VersionRow({
  doc,
  last,
  colors,
  onPress,
  onMore,
}: {
  doc: DocumentListItem;
  last: boolean;
  colors: ThemeColors;
  onPress: () => void;
  onMore: () => void;
}) {
  return (
    <View style={localStyles.versionSlot}>
      <View style={[localStyles.versionLine, { backgroundColor: colors.brandTertiary }, last && { bottom: VERSION_H / 2 }]} />
      <View style={[localStyles.versionDot, { backgroundColor: colors.brandPrimary }]} />
      <Squish onPress={onPress} style={[localStyles.version, { borderColor: colors.border }]} testID={`document-row-${doc.id}`}>
        <View style={{ flex: 1 }}>
          <Text style={[localStyles.versionTime, { color: colors.onSurface }]} numberOfLines={1}>
            {relativeTime(doc.updated_at)} · {doc.word_count} words
          </Text>
          <Text style={[localStyles.versionSnippet, { color: colors.muted }]} numberOfLines={1}>
            {snippetOf(doc, "")}
          </Text>
        </View>
        <Pressable onPress={onMore} hitSlop={10} style={localStyles.moreBtn} testID={`document-more-${doc.id}`}>
          <Feather name="more-horizontal" size={16} color={colors.muted} />
        </Pressable>
      </Squish>
    </View>
  );
}

function LockedCard({
  template,
  letter,
  colors,
  onPress,
}: {
  template: any;
  letter: string;
  colors: ThemeColors;
  onPress: () => void;
}) {
  const tier = template.min_tier as Tier;
  return (
    <View style={localStyles.lockedSlot}>
      <Squish onPress={onPress} style={[localStyles.card, localStyles.lockedCard]} testID={`parked-template-${template.id}`}>
        <View style={[localStyles.letter, { backgroundColor: colors.brandPrimary }]}>
          <Text style={localStyles.letterText}>{letter}</Text>
        </View>
        <View style={[localStyles.lockedIcon, { backgroundColor: colors.surfaceSecondary }]}>
          <Feather name={(template.icon as any) || "file"} size={18} color={colors.muted} />
        </View>
        <View style={localStyles.cardBody}>
          <Text style={[localStyles.cardTitle, { color: colors.onSurface }]} numberOfLines={1}>
            {template.name}
          </Text>
          <Text style={[localStyles.cardSnippet, { color: colors.muted }]} numberOfLines={2}>
            {template.description}
          </Text>
        </View>
        <View style={[localStyles.tierChip, { backgroundColor: colors.brandTertiary }]}>
          <Feather name="lock" size={10} color={colors.onBrandTertiary} />
          <Text style={[localStyles.tierChipText, { color: colors.onBrandTertiary }]}>
            {(TIER_INFO[tier]?.name ?? String(tier)).toUpperCase()}
          </Text>
        </View>
      </Squish>
    </View>
  );
}

function EmptyState({
  icon,
  title,
  body,
  colors,
  primary,
  secondary,
}: {
  icon: string;
  title: string;
  body: string;
  colors: ThemeColors;
  primary?: { label: string; icon: string; onPress: () => void };
  secondary?: { label: string; icon: string; onPress: () => void };
}) {
  return (
    <Animated.View entering={FadeInDown.duration(400)} style={localStyles.empty}>
      <LinearGradient
        colors={[colors.brandTertiary, "#FFFFFF"]}
        style={localStyles.emptyIcon}
      >
        <Feather name={icon as any} size={28} color={colors.brandPrimary} />
      </LinearGradient>
      <Text style={[localStyles.emptyTitle, { color: colors.onSurface }]}>{title}</Text>
      <Text style={[localStyles.emptyBody, { color: colors.muted }]}>{body}</Text>
      <View style={{ flexDirection: "row", gap: 10, marginTop: 6 }}>
        {primary ? (
          <Squish onPress={primary.onPress} style={[localStyles.emptyBtn, { backgroundColor: colors.brandPrimary }]}>
            <Feather name={primary.icon as any} size={14} color={colors.onBrandPrimary} />
            <Text style={[localStyles.emptyBtnText, { color: colors.onBrandPrimary }]}>{primary.label}</Text>
          </Squish>
        ) : null}
        {secondary ? (
          <Squish
            onPress={secondary.onPress}
            style={[localStyles.emptyBtn, { borderWidth: 1, borderColor: colors.brandPrimary, backgroundColor: "#fff" }]}
          >
            <Feather name={secondary.icon as any} size={14} color={colors.brandPrimary} />
            <Text style={[localStyles.emptyBtnText, { color: colors.brandPrimary }]}>{secondary.label}</Text>
          </Squish>
        ) : null}
      </View>
    </Animated.View>
  );
}

/** Bottom sheet of actions for one document. Delete asks twice, inline. */
function DocMenu({
  doc,
  colors,
  onClose,
  onOpen,
  onRename,
  onDuplicate,
  onShare,
  onDelete,
}: {
  doc: DocumentListItem | null;
  colors: ThemeColors;
  onClose: () => void;
  onOpen: (d: DocumentListItem) => void;
  onRename: (d: DocumentListItem) => void;
  onDuplicate: (d: DocumentListItem) => void;
  onShare: (d: DocumentListItem) => void;
  onDelete: (d: DocumentListItem) => void;
}) {
  const insets = useSafeAreaInsets();
  const [armed, setArmed] = useState(false);
  // Keep the last doc on screen while the sheet slides away.
  const [shown, setShown] = useState<DocumentListItem | null>(doc);
  useEffect(() => {
    if (doc) setShown(doc);
    setArmed(false);
  }, [doc]);
  const d = doc ?? shown;

  const items: { icon: string; label: string; run: () => void; danger?: boolean }[] = d
    ? [
        { icon: "edit-3", label: "Open and write", run: () => onOpen(d) },
        { icon: "type", label: "Rename", run: () => onRename(d) },
        { icon: "copy", label: "Make a copy", run: () => onDuplicate(d) },
        { icon: "share", label: "Share as text", run: () => onShare(d) },
      ]
    : [];

  return (
    <Modal visible={!!doc} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={localStyles.menuScrim} onPress={onClose} testID="documents-menu-scrim">
        {d ? (
          <Animated.View
            entering={FadeInDown.springify().damping(18)}
            style={[localStyles.menu, { paddingBottom: 14 + insets.bottom }]}
          >
            <Pressable>
              <View style={[localStyles.menuGrab, { backgroundColor: colors.borderStrong }]} />
              <View style={localStyles.menuHead}>
                <View style={[localStyles.monogram, { backgroundColor: colors.brandTertiary, borderColor: colors.brandTertiary }]}>
                  <Text style={[localStyles.monogramText, { color: colors.brandPrimary }]}>{initialOf(d.title)}</Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[localStyles.menuTitle, { color: colors.onSurface }]} numberOfLines={2}>
                    {d.title || "Untitled"}
                  </Text>
                  <Text style={[localStyles.metaText, { color: colors.muted }]}>
                    {relativeTime(d.updated_at)} · {d.word_count} words · {d.font_family}
                  </Text>
                </View>
              </View>
              {items.map((it) => (
                <Pressable
                  key={it.label}
                  onPress={it.run}
                  style={({ pressed }) => [localStyles.menuItem, pressed && { backgroundColor: colors.surfaceSecondary }]}
                  testID={`documents-menu-${it.icon}`}
                >
                  <View style={[localStyles.menuIcon, { backgroundColor: colors.brandTertiary }]}>
                    <Feather name={it.icon as any} size={16} color={colors.brandPrimary} />
                  </View>
                  <Text style={[localStyles.menuText, { color: colors.onSurface }]}>{it.label}</Text>
                </Pressable>
              ))}
              <Pressable
                onPress={() => {
                  if (armed) onDelete(d);
                  else {
                    if (Platform.OS !== "web") Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
                    setArmed(true);
                  }
                }}
                style={({ pressed }) => [
                  localStyles.menuItem,
                  armed && { backgroundColor: "#FDECEA" },
                  pressed && { opacity: 0.7 },
                ]}
                testID={`document-delete-${d.id}`}
              >
                <View style={[localStyles.menuIcon, { backgroundColor: armed ? "#E53935" : "#FDECEA" }]}>
                  <Feather name="trash-2" size={16} color={armed ? "#fff" : "#C62828"} />
                </View>
                <Text style={[localStyles.menuText, { color: "#C62828" }]}>
                  {armed ? "Tap again to delete for good" : "Delete"}
                </Text>
              </Pressable>
            </Pressable>
          </Animated.View>
        ) : null}
      </Pressable>
    </Modal>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────

const stylesFor = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  top: { paddingHorizontal: SIDE, paddingTop: 10, paddingBottom: 8, gap: 12 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  pageTitle: { color: colors.onSurface, fontSize: 28, fontWeight: "800", letterSpacing: -0.8 },
  pageSub: { color: colors.muted, fontSize: 13, fontWeight: "500", marginTop: 1 },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
  },

  selectionBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: 18,
    backgroundColor: colors.brandTertiary,
  },
  selectionClose: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
  },
  selectionCount: { color: colors.onBrandTertiary, fontSize: 15, fontWeight: "800" },
  selectAllText: { color: colors.brandPrimary, fontSize: 12, fontWeight: "700", marginTop: 1 },
  selAction: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.brandPrimary,
  },
  selDelete: { backgroundColor: "#E53935", borderColor: "#E53935", minWidth: 84, justifyContent: "center" },
  selActionText: { color: colors.brandPrimary, fontSize: 13, fontWeight: "700" },

  listWrap: { flex: 1 },
  list: { flex: 1 },
  listContent: { paddingBottom: 40, width: "100%", maxWidth: 760, alignSelf: "center" },

  quickRow: { flexDirection: "row", gap: 10, paddingHorizontal: SIDE, marginTop: 12 },

  listBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingHorizontal: SIDE,
    paddingTop: 18,
    paddingBottom: 2,
  },
  listBarTitle: { flex: 1, color: colors.onSurface, fontSize: 17, fontWeight: "800", letterSpacing: -0.3 },
  sortBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 11,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  sortBtnActive: { backgroundColor: colors.brandPrimary, borderColor: colors.brandPrimary },
  sortBtnText: { color: colors.brandPrimary, fontSize: 12, fontWeight: "700" },

  section: {
    height: SECTION_H,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: SIDE,
    paddingTop: 10,
  },
  sectionDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.brandPrimary },
  sectionText: {
    color: colors.brandPrimary,
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 1.4,
    textTransform: "uppercase",
    maxWidth: "60%",
  },
  sectionLine: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  sectionCount: { color: colors.muted, fontSize: 12, fontWeight: "700", marginRight: 14 },

  lockedBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginHorizontal: SIDE,
    marginTop: 8,
    padding: 12,
    borderRadius: 16,
    backgroundColor: colors.brandTertiary,
  },
  lockedBannerIcon: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.brandPrimary,
    alignItems: "center",
    justifyContent: "center",
  },
  lockedBannerText: { flex: 1, color: colors.onBrandTertiary, fontSize: 13, lineHeight: 18 },
});


const SHADOW = {
  shadowColor: "#2B1B14",
  shadowOpacity: 0.07,
  shadowRadius: 10,
  shadowOffset: { width: 0, height: 4 },
  elevation: 2,
};

const localStyles = StyleSheet.create({
  newBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 6,
  },
  newBtnGloss: { position: "absolute", top: 0, left: 0, right: 0, height: 24 },

  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    height: 50,
    paddingHorizontal: 16,
    borderRadius: 25,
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

  heroWrap: { marginHorizontal: SIDE, marginTop: 6 },
  hero: {
    borderRadius: 24,
    padding: 16,
    overflow: "hidden",
    shadowOpacity: 0.35,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 8,
  },
  heroOrb: {
    position: "absolute",
    right: -50,
    top: -60,
    width: 190,
    height: 190,
    borderRadius: 95,
    backgroundColor: "rgba(255,255,255,0.14)",
  },
  heroOrbSmall: {
    position: "absolute",
    right: 60,
    bottom: -40,
    width: 90,
    height: 90,
    borderRadius: 45,
    backgroundColor: "rgba(255,255,255,0.08)",
  },
  heroGloss: { position: "absolute", top: 0, left: 0, right: 0, height: "55%" as any },
  heroTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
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
  heroGreeting: { color: "rgba(255,255,255,0.85)", fontSize: 12, fontWeight: "600" },
  heroTitle: { color: "#fff", fontSize: 21, fontWeight: "800", letterSpacing: -0.4, lineHeight: 26 },
  heroSnippet: { color: "rgba(255,255,255,0.82)", fontSize: 13, lineHeight: 18, marginTop: 3 },
  heroFoot: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 10, gap: 10 },
  heroMeta: { flex: 1, color: "rgba(255,255,255,0.85)", fontSize: 12, fontWeight: "600" },
  heroBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 16,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#fff",
  },
  heroBtnText: { fontSize: 14, fontWeight: "800" },

  tile: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: 18,
    borderWidth: 1,
    backgroundColor: "#FFFFFF",
    ...SHADOW,
  },
  tileIcon: { width: 32, height: 32, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  tileTitle: { fontSize: 13.5, fontWeight: "800" },
  tileCaption: { fontSize: 11, marginTop: 1 },

  spark: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginHorizontal: SIDE,
    marginTop: 10,
    padding: 12,
    borderRadius: 18,
    borderWidth: 1,
    borderStyle: "dashed",
  },
  sparkIcon: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  sparkLabel: { fontSize: 10, fontWeight: "800", letterSpacing: 1.3 },
  sparkText: { fontSize: 13, lineHeight: 18, marginTop: 2, fontStyle: "italic" },
  sparkShuffle: { padding: 6 },

  cardSlot: { height: CARD_H, paddingHorizontal: SIDE, paddingRight: SIDE + 10, paddingBottom: 10 },
  stack1: {
    position: "absolute",
    left: SIDE + 8,
    right: SIDE + 18,
    top: 6,
    bottom: 6,
    borderRadius: 18,
    borderWidth: 1,
    backgroundColor: "#FBFAF6",
  },
  stack2: {
    position: "absolute",
    left: SIDE + 16,
    right: SIDE + 26,
    top: 6,
    bottom: 2,
    borderRadius: 18,
    borderWidth: 1,
    backgroundColor: "#F6F4EE",
  },
  card: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 12,
    borderRadius: 18,
    borderWidth: 1,
    backgroundColor: "#FFFFFF",
    ...SHADOW,
  },
  monogram: {
    width: 46,
    height: 54,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  monogramText: { fontSize: 22, fontWeight: "800", fontFamily: Platform.select({ ios: "Georgia", default: "serif" }) },
  monogramFold: { position: "absolute", right: 0, top: 0, width: 12, height: 12, borderBottomLeftRadius: 6 },
  check: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
    marginHorizontal: 9,
  },
  cardBody: { flex: 1, minWidth: 0 },
  cardTitle: { fontSize: 15.5, fontWeight: "700", letterSpacing: -0.2 },
  cardSnippet: { fontSize: 13, marginTop: 2 },
  metaRow: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 6 },
  metaText: { fontSize: 11.5, fontWeight: "600", flexShrink: 0 },
  metaDot: { width: 3, height: 3, borderRadius: 1.5 },
  copiesPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 7,
    height: 20,
    borderRadius: 10,
    marginLeft: 4,
  },
  copiesText: { fontSize: 10.5, fontWeight: "800" },
  moreBtn: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },

  versionSlot: { height: VERSION_H, paddingLeft: SIDE + 34, paddingRight: SIDE + 10, paddingBottom: 8 },
  versionLine: { position: "absolute", left: SIDE + 22, top: -10, bottom: 0, width: 2, borderRadius: 1 },
  versionDot: { position: "absolute", left: SIDE + 19, top: (VERSION_H - 8) / 2 - 4, width: 8, height: 8, borderRadius: 4 },
  version: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingLeft: 12,
    paddingRight: 4,
    borderRadius: 14,
    borderWidth: 1,
    backgroundColor: "#FFFFFF",
  },
  versionTime: { fontSize: 13, fontWeight: "700" },
  versionSnippet: { fontSize: 12, marginTop: 1 },

  lockedSlot: { height: LOCKED_H, paddingHorizontal: SIDE, paddingRight: SIDE + 10, paddingBottom: 10 },
  lockedCard: { backgroundColor: "#FBFAF6", borderColor: "rgba(0,0,0,0.06)" },
  letter: { width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  letterText: { color: "#fff", fontSize: 12, fontWeight: "800" },
  lockedIcon: { width: 40, height: 40, borderRadius: 12, alignItems: "center", justifyContent: "center", opacity: 0.8 },
  tierChip: { flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: 7, paddingVertical: 4, borderRadius: 999 },
  tierChipText: { fontSize: 9.5, fontWeight: "800", letterSpacing: 0.5 },

  empty: { alignItems: "center", paddingHorizontal: 36, paddingTop: 48, gap: 8 },
  emptyIcon: { width: 72, height: 72, borderRadius: 36, alignItems: "center", justifyContent: "center", marginBottom: 6 },
  emptyTitle: { fontSize: 19, fontWeight: "800", letterSpacing: -0.3 },
  emptyBody: { fontSize: 14, lineHeight: 20, textAlign: "center" },
  emptyBtn: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 16, height: 42, borderRadius: 21 },
  emptyBtnText: { fontSize: 14, fontWeight: "800" },

  menuScrim: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(20,14,10,0.38)" },
  menu: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 14,
    paddingTop: 8,
    width: "100%",
    maxWidth: 560,
    alignSelf: "center",
  },
  menuGrab: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, marginBottom: 12 },
  menuHead: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 6, paddingBottom: 12 },
  menuTitle: { fontSize: 16, fontWeight: "800", marginBottom: 2 },
  menuItem: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 8, height: 54, borderRadius: 14 },
  menuIcon: { width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center" },
  menuText: { fontSize: 15.5, fontWeight: "600" },
});
