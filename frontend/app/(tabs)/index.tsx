// Drive: the first page writers land on, and where every new document
// starts.
//
// Dec 2026 redesign (calm first page). Top to bottom:
//   • Title row: "Drive", one line on what this page is for, and a "?"
//     button that replays the guided tour.
//   • Sliding switch: Templates | My files | Paper. The monogram papers
//     and your own imported templates get their own space instead of
//     being stacked under the template list.
//   • Templates: a glossy orange "Your next document" card showing the
//     exact mix Start writing will build (template, cover, paper, font,
//     spacing), each piece one tap from where you change it; shortcut
//     tiles that explain themselves (Import, SaliHub, Version, Tour);
//     type chips with counts; tidy cards grouped by type with the slim
//     orange scroll rail.
//   • A dark "Start writing" dock that always says what you'll get.
//   • A five-card guided tour on first visit.
//
// Kept from before: background prefetch of the picked template, cover
// and paper; instant editor open; "Reading your file…" / "Building your
// document…" states; friendly server errors with Try again; save-as-
// template fallback for imports; portrait restore after landscape
// templates.

import Feather from "@react-native-vector-icons/feather";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import { useFocusEffect, useRouter } from "expo-router";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Animated, {
  FadeIn,
  FadeInDown,
  runOnJS,
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppHeader } from "@/src/components/app-header";
import {
  CATEGORY_BAR_H,
  CategoryBar,
  categoryIcon,
} from "@/src/components/drive/category-bar";
import { GoDock, GO_BUBBLE, useGoDockState } from "@/src/components/drive/go-dock";
import {
  NextDocSheet,
  type SheetTemplate,
} from "@/src/components/drive/next-doc-sheet";
import { SaliHubBanner } from "@/src/components/drive/salihub-banner";
import {
  EditorScrollRail,
  type RailHeading,
} from "@/src/components/editor/editor-scroll-rail";
import { api, isServerUnreachable, type DocumentFull } from "@/src/lib/api";
import { useBackground } from "@/src/lib/background";
import { customiseCoverHtml } from "@/src/lib/cover-customize";
import { combineCoverAndBody } from "@/src/lib/cover-frame";
import { DENSITY_LABEL, scaleHtmlByDensity } from "@/src/lib/density-scale";
import { tierRank, tierVersion, useEntitlements } from "@/src/lib/entitlements";
import { TIER_INFO, type Tier } from "@/src/lib/iap";
import { useT } from "@/src/i18n";
import {
  promptRotateForLandscape,
  useRestorePortraitOnFocus,
  withOrientationMarker,
} from "@/src/lib/orientation";
import {
  deleteUserTemplate,
  listUserTemplates,
  pickAndParseImportableFile,
  saveDocAsUserTemplate,
  subscribeUserTemplates,
  type UserTemplate,
} from "@/src/lib/user-templates";
import { useWriterPrefs } from "@/src/lib/writer-prefs";
import { storage } from "@/src/utils/storage";
import * as themeModule from "@/src/theme";
import { useTheme, type ThemeColors } from "@/src/theme";

// ─── Constants ───────────────────────────────────────────────────────────

type Tab = "templates" | "mine" | "paper";
type TemplateItem = Awaited<ReturnType<typeof api.listTemplates>>[number];

// The MEE orange, same as Documents and Fonts.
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
const INK = "#1C1917";
// The app's third colour (teal "lagoon") from the shared theme tokens,
// with the same value as a fallback until every branch has the tokens.
const LAGOON: string =
  (themeModule as { mee?: { lagoon?: string } }).mee?.lagoon ?? "#1F5E5B";
const CARD_BG = "#FFFFFF";
const SIDE = 20;
// Fixed row heights (row + its bottom gap). The rail relies on them.
const SECTION_H = 44;
const TPL_H = 96;
const DOCK_H = 72;
const MAX_W = 760;

const TOUR_KEY = "drive.tour.seen.v1";

// Templates only change when the backend is redeployed, so keep them
// cached instead of re-downloading on every visit or plan change.
const TEMPLATE_STALE_MS = 30 * 60 * 1000;
const templateQuery = (id: string) => ({
  queryKey: ["template", id],
  queryFn: () => api.getTemplate(id),
  staleTime: TEMPLATE_STALE_MS,
});
const isFetchableTemplateId = (id: string | undefined | null) =>
  !!id &&
  id !== "blank" &&
  !id.startsWith("user:") &&
  !id.startsWith("coverart_");

const SHADOW = {
  shadowColor: "#2B1B14",
  shadowOpacity: 0.07,
  shadowRadius: 10,
  shadowOffset: { width: 0, height: 4 },
  elevation: 2,
};

function tap() {
  if (Platform.OS !== "web") Haptics.selectionAsync().catch(() => {});
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

type Row =
  | { kind: "section"; key: string; label: string; count: number }
  | { kind: "tpl"; key: string; tpl: TemplateItem; letter: string };

// ─── Screen ──────────────────────────────────────────────────────────────

export default function DriveScreen() {
  const { colors: themeColors } = useTheme();
  const colors = useMemo<ThemeColors>(
    () => ({ ...themeColors, ...ORANGE }),
    [themeColors],
  );
  const styles = useMemo(() => stylesFor(colors), [colors]);
  const router = useRouter();
  const qc = useQueryClient();
  const insets = useSafeAreaInsets();
  const { width: screenW, height: screenH } = useWindowDimensions();
  // Sideways phones have ~390pt of height: fold the top into one row and slim the dock.
  const short = screenH < 500;
  const { bg } = useBackground();
  const ent = useEntitlements();
  const prefs = useWriterPrefs();
  const t = useT();

  const [tab, setTab] = useState<Tab>("templates");
  const [cat, setCat] = useState<string>("all");
  const [busy, setBusy] = useState(false);
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [userTemplates, setUserTemplates] = useState<UserTemplate[]>([]);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [tourOpen, setTourOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [pageSize, setPageSize] = useState({ w: 0, h: 0 });
  const goDock = useGoDockState();

  // Landscape templates rotate the phone; put it back upright when the
  // writer returns here.
  useRestorePortraitOnFocus();

  // First visit: show the guided tour once.
  useEffect(() => {
    let alive = true;
    storage.getItem<boolean>(TOUR_KEY, false).then((seen) => {
      if (alive && !seen) setTourOpen(true);
    });
    return () => {
      alive = false;
    };
  }, []);
  const closeTour = useCallback(() => {
    setTourOpen(false);
    void storage.setItem(TOUR_KEY, true);
  }, []);
  const openTour = useCallback(() => {
    tap();
    setTourOpen(true);
  }, []);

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

  // ── Your own templates (device-local) ──
  useEffect(() => {
    let alive = true;
    const refresh = async () => {
      const list = await listUserTemplates();
      if (alive) setUserTemplates(list);
    };
    void refresh();
    const unsub = subscribeUserTemplates(refresh);
    return () => {
      alive = false;
      unsub();
    };
  }, []);
  useFocusEffect(
    useCallback(() => {
      void listUserTemplates().then(setUserTemplates);
    }, []),
  );

  // ── Templates from the server ──
  const {
    data: templates,
    isLoading,
    isError,
    error,
    refetch,
    isRefetching,
  } = useQuery({
    queryKey: ["templates"],
    queryFn: () => api.listTemplates(),
    staleTime: TEMPLATE_STALE_MS,
  });
  const failed = isError && !templates;

  // Download the picked template / cover / paper in the background as
  // soon as they're chosen, so Start writing doesn't wait.
  useEffect(() => {
    for (const id of [
      prefs.templateId,
      prefs.coverOptionId,
      prefs.monogramPaperId,
    ]) {
      if (isFetchableTemplateId(id)) void qc.prefetchQuery(templateQuery(id));
    }
  }, [qc, prefs.templateId, prefs.coverOptionId, prefs.monogramPaperId]);

  const userRank = tierRank(ent.effectiveTier);

  // Templates in this version (covers live on the Covers tab, monogram
  // papers on the Paper switch).
  const available = useMemo(
    () =>
      (templates ?? []).filter((tp) => {
        const k = (tp.type ?? "").toLowerCase();
        return (
          k !== "cover" &&
          k !== "monogram_paper" &&
          tierRank(tp.min_tier as Tier) <= userRank
        );
      }),
    [templates, userRank],
  );
  const parkedCount = useMemo(
    () =>
      (templates ?? []).filter((tp) => {
        const k = (tp.type ?? "").toLowerCase();
        return (
          k !== "cover" &&
          k !== "monogram_paper" &&
          tierRank(tp.min_tier as Tier) > userRank
        );
      }).length,
    [templates, userRank],
  );
  const papers = useMemo(
    () =>
      (templates ?? []).filter(
        (tp) =>
          (tp.type ?? "").toLowerCase() === "monogram_paper" &&
          tierRank(tp.min_tier as Tier) <= userRank,
      ),
    [templates, userRank],
  );

  // a, b, c… letters (Documents › Locked templates continues the same
  // sequence), fixed to the full list so filters don't reshuffle them.
  const letterFor = useMemo(() => {
    const m = new Map<string, string>();
    available.forEach((tp, i) =>
      m.set(tp.id, String.fromCharCode(97 + (i % 26))),
    );
    return m;
  }, [available]);

  const categories = useMemo(() => {
    const order: string[] = [];
    const counts: Record<string, number> = {};
    for (const tp of available) {
      const c = tp.category || "Other";
      if (!(c in counts)) order.push(c);
      counts[c] = (counts[c] ?? 0) + 1;
    }
    return order.map((name) => ({ name, count: counts[name] }));
  }, [available]);

  const { rows, railHeadings } = useMemo(() => {
    const out: Row[] = [];
    const heads: { offset: number; text: string }[] = [];
    let y = 0;
    // The list always holds every group; chips scroll to a group
    // instead of filtering (filtering threw the writer back to the top).
    const groups = categories.map((c) => c.name);
    for (const g of groups) {
      const list = available.filter((tp) => (tp.category || "Other") === g);
      if (!list.length) continue;
      out.push({
        kind: "section",
        key: `s-${g}`,
        label: g,
        count: list.length,
      });
      heads.push({ offset: y, text: g });
      y += SECTION_H;
      for (const tp of list) {
        out.push({
          kind: "tpl",
          key: tp.id,
          tpl: tp,
          letter: letterFor.get(tp.id) ?? "",
        });
        y += TPL_H;
      }
    }
    return { rows: out, railHeadings: heads };
  }, [available, categories, letterFor]);

  const rail = useMemo<RailHeading[]>(
    () =>
      railHeadings.map((h) => ({
        y: headerH + h.offset,
        level: 1,
        text: h.text,
      })),
    [railHeadings, headerH],
  );

  // ── Category bar: scroll to a group, stick on top, follow the reader ──
  const [chipsY, setChipsY] = useState(0);
  const [stuck, setStuck] = useState(false);
  const catItems = useMemo(
    () => [
      { key: "all", label: "All", count: available.length },
      ...categories.map((c) => ({ key: c.name, label: c.name, count: c.count })),
    ],
    [available.length, categories],
  );
  const groupKeys = useMemo(() => railHeadings.map((h) => h.text), [railHeadings]);
  // Where each group heading sits in the list (from its top).
  const groupTops = useMemo(
    () => railHeadings.map((h) => headerH + h.offset),
    [railHeadings, headerH],
  );
  const spyLock = useRef(0);
  const onSpy = useCallback((idx: number) => {
    if (Date.now() < spyLock.current) return;
    setCat(idx < 0 ? "all" : (groupKeys[idx] ?? "all"));
  }, [groupKeys]);
  useAnimatedReaction(
    () => {
      const y = scrollY.value + CATEGORY_BAR_H + 6;
      let idx = -1;
      for (let i = 0; i < groupTops.length; i++) {
        if (groupTops[i] <= y) idx = i;
      }
      return idx;
    },
    (idx, prev) => {
      if (idx !== prev) runOnJS(onSpy)(idx);
    },
    [groupTops, onSpy],
  );
  useAnimatedReaction(
    () => chipsY > 0 && scrollY.value >= chipsY,
    (now, prev) => {
      if (now !== prev) runOnJS(setStuck)(now);
    },
    [chipsY],
  );
  const pickCat = useCallback(
    (key: string) => {
      tap();
      setCat(key);
      // Hold the highlight on the picked chip while the list glides.
      spyLock.current = Date.now() + 650;
      const i = groupKeys.indexOf(key);
      const target =
        key === "all" || i < 0
          ? chipsY
          : (groupTops[i] ?? 0) - CATEGORY_BAR_H;
      listRef.current?.scrollToOffset({
        offset: Math.max(0, target),
        animated: true,
      });
    },
    [groupKeys, groupTops, chipsY, listRef],
  );
  const catBar = (testID: string) => (
    <CategoryBar
      items={catItems}
      active={cat}
      onPick={pickCat}
      colors={colors}
      testID={testID}
    />
  );
  // Room at the end so the last group can still scroll up to the bar.
  const lastGroupH = useMemo(() => {
    const last = categories[categories.length - 1];
    return last ? SECTION_H + last.count * TPL_H : 0;
  }, [categories]);

  // One-time migration: a cover saved as the template moves to the
  // cover slot.
  useEffect(() => {
    if (!templates?.length) return;
    const tpl = templates.find((x) => x.id === prefs.templateId);
    if (tpl && (tpl.type ?? "").toLowerCase() === "cover") {
      if (!prefs.coverOptionId) prefs.setCoverOptionId(tpl.id);
      prefs.setTemplateId("freestyle");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [templates]);

  // ── What Start writing will build ──
  const selectedTpl = (templates ?? []).find((x) => x.id === prefs.templateId);
  const selectedUserTpl = prefs.templateId.startsWith("user:")
    ? userTemplates.find((u) => `user:${u.id}` === prefs.templateId)
    : undefined;
  const coverTpl = (templates ?? []).find((x) => x.id === prefs.coverOptionId);
  const coverName = coverTpl
    ? coverTpl.name
    : prefs.coverOptionId.startsWith("coverart_")
      ? prefs.coverConfig?.overrides?.["[Book Title]"] || "Photo cover"
      : "";
  const paperTpl = papers.find((p) => p.id === prefs.monogramPaperId);
  const templateName =
    selectedTpl?.name ?? selectedUserTpl?.name ?? "Freestyle";
  const templateIcon =
    selectedTpl?.icon ?? (selectedUserTpl ? "file-text" : "edit-3");
  const templateMeta = selectedTpl
    ? `${selectedTpl.category}${selectedTpl.orientation === "landscape" ? " · Landscape" : ""}`
    : selectedUserTpl
      ? `My template · ${selectedUserTpl.wordCount} words`
      : "Blank page";

  // Everything the "next document" sheet can switch to.
  const sheetTemplates = useMemo<SheetTemplate[]>(() => {
    const out: SheetTemplate[] = [];
    if (!available.some((tp) => tp.id === "freestyle")) {
      out.push({
        id: "freestyle",
        name: "Freestyle",
        icon: "edit-3",
        meta: "Blank page",
      });
    }
    for (const u of userTemplates) {
      out.push({
        id: `user:${u.id}`,
        name: u.name,
        icon: "file-text",
        meta: "My template",
      });
    }
    for (const tp of available) {
      out.push({
        id: tp.id,
        name: tp.name,
        icon: tp.icon || "file",
        meta: `${tp.category || "Other"}${tp.orientation === "landscape" ? " · Landscape" : ""}`,
      });
    }
    return out;
  }, [available, userTemplates]);

  // ── Actions ──
  const openVersions = useCallback(() => {
    router.push("/versions?firstRun=0" as any);
  }, [router]);

  // Cover, Paper, Font and Spacing open the exact spot they describe.
  // From the sheet, wait for it to slide away first (iOS drops a
  // navigation that starts while a Modal is still closing).
  const fromSheet = useCallback(
    (fn: () => void) => {
      tap();
      if (!sheetOpen) {
        fn();
        return;
      }
      setSheetOpen(false);
      setTimeout(fn, 420);
    },
    [sheetOpen],
  );
  const openCover = useCallback(
    () =>
      fromSheet(() =>
        router.navigate({
          pathname: "/(tabs)/cover-options",
          params: { focus: "current", k: String(Date.now()) },
        } as any),
      ),
    [fromSheet, router],
  );
  const openFont = useCallback(
    () =>
      fromSheet(() =>
        router.navigate({
          pathname: "/(tabs)/fonts",
          params: { view: "fonts", k: String(Date.now()) },
        } as any),
      ),
    [fromSheet, router],
  );
  const openSpacing = useCallback(
    () =>
      fromSheet(() =>
        router.navigate({
          pathname: "/(tabs)/fonts",
          params: { view: "page", focus: "density", k: String(Date.now()) },
        } as any),
      ),
    [fromSheet, router],
  );
  const openPaper = useCallback(
    () => fromSheet(() => setTab("paper")),
    [fromSheet],
  );
  const openSheet = useCallback(() => {
    tap();
    setSheetOpen(true);
  }, []);

  const pickTemplate = useCallback(
    (id: string) => {
      tap();
      prefs.setTemplateId(id);
    },
    [prefs],
  );

  const openCreatedDoc = useCallback(
    (doc: DocumentFull) => {
      qc.setQueryData(["document", doc.id], doc);
      void qc.invalidateQueries({ queryKey: ["documents"] });
      router.push(`/editor/${doc.id}`);
    },
    [qc, router],
  );

  const createDoc = useMutation({
    mutationFn: async () => {
      let html = "";
      let title = "Untitled document";
      let tplIdUsed: string | null = null;
      let orientationName: string | null = null;
      // Start body, cover and paper downloads together (usually already
      // cached by the prefetch above).
      for (const id of [
        prefs.templateId,
        prefs.coverOptionId,
        prefs.monogramPaperId,
      ]) {
        if (isFetchableTemplateId(id)) void qc.prefetchQuery(templateQuery(id));
      }
      if (prefs.templateId && prefs.templateId !== "blank") {
        if (prefs.templateId.startsWith("user:")) {
          const id = prefs.templateId.slice(5);
          const tpl = userTemplates.find((x) => x.id === id);
          if (tpl) {
            html = tpl.html;
            title = tpl.name;
          }
        } else {
          try {
            const tpl = await qc.fetchQuery(templateQuery(prefs.templateId));
            html = tpl.html;
            title = tpl.name;
            tplIdUsed = tpl.id;
            if (tpl.orientation === "landscape") {
              html = withOrientationMarker(html, "landscape");
              orientationName = tpl.name;
            }
          } catch {
            // Fall through to a blank doc.
          }
        }
      }
      // Cover first (a "coverart_" id is a Cover Art Studio photo cover
      // whose HTML lives in the cover config).
      if (prefs.coverOptionId && prefs.coverOptionId !== tplIdUsed) {
        try {
          if (prefs.coverOptionId.startsWith("coverart_")) {
            const inlineHtml =
              prefs.coverConfig?.overrides?.["__coverart_html__"] ?? "";
            if (inlineHtml) {
              html = inlineHtml + html;
              if (!prefs.templateId || prefs.templateId === "blank") {
                title =
                  prefs.coverConfig.overrides["[Book Title]"] || "Photo cover";
              }
            }
          } else {
            const cover = await qc.fetchQuery(
              templateQuery(prefs.coverOptionId),
            );
            const covered = customiseCoverHtml(cover.html, prefs.coverConfig);
            html = combineCoverAndBody(prefs.coverOptionId, covered, html);
            if (!prefs.templateId || prefs.templateId === "blank")
              title = cover.name;
          }
        } catch {
          // Cover failed: keep the body.
        }
      }
      // Monogram paper sits between the cover and the body.
      if (
        prefs.monogramPaperId &&
        prefs.monogramPaperId !== prefs.coverOptionId &&
        prefs.monogramPaperId !== tplIdUsed
      ) {
        try {
          const mono = await qc.fetchQuery(
            templateQuery(prefs.monogramPaperId),
          );
          if (mono.html && mono.html.trim() !== "") {
            const tamed = mono.html.replace(
              /min-height\s*:\s*100vh/gi,
              "min-height:820px",
            );
            const lastDivider = html.lastIndexOf("</section>");
            if (lastDivider >= 0 && prefs.coverOptionId) {
              const after = lastDivider + "</section>".length;
              html = html.slice(0, after) + tamed + html.slice(after);
            } else {
              html = tamed + html;
            }
          }
        } catch {
          // Paper failed: proceed without it.
        }
      }
      const contentText = html
        ? html
            .replace(/<[^>]+>/g, " ")
            .replace(/\s+/g, " ")
            .trim()
        : "";
      const doc = await api.createDocument({
        title,
        content_html: scaleHtmlByDensity(html, prefs.density),
        content_text: contentText,
        font_family: prefs.fontFamily,
        font_size: prefs.fontSize,
      });
      return { doc, orientationName };
    },
    onSuccess: async ({ doc, orientationName }) => {
      setBusyMsg(null);
      // A cover belongs to the document it was picked for. Clearing it
      // here stops it sneaking onto the top of every later document
      // (a Meeting Agenda opening with a book cover).
      if (prefs.coverOptionId) void prefs.setCoverOptionId("");
      if (orientationName) await promptRotateForLandscape(orientationName);
      openCreatedDoc(doc);
    },
    onError: (e: Error) => {
      setBusyMsg(null);
      Alert.alert(
        isServerUnreachable(e) ? "Server not reachable" : "Could not launch",
        e.message,
        [
          { text: "OK", style: "cancel" },
          { text: "Try again", onPress: () => void launchGo() },
        ],
      );
    },
  });

  const launchGo = async () => {
    if (busy || createDoc.isPending) return;
    if (Platform.OS !== "web")
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setBusy(true);
    setBusyMsg("Building your document…");
    try {
      await createDoc.mutateAsync();
    } catch {
      // onError already told the writer.
    } finally {
      setBusy(false);
    }
  };

  const handleImportFile = useCallback(async () => {
    if (!ent.has("user_templates")) {
      openVersions();
      return;
    }
    const r = await pickAndParseImportableFile({
      allowDocx: ent.has("docx_import"),
      onPicked: () => setBusyMsg("Reading your file…"),
    });
    setBusyMsg(null);
    if (!r.ok) {
      if (r.reason === "cancelled") return;
      if (r.reason === "docx-not-allowed") {
        openVersions();
        return;
      }
      Alert.alert(
        "Couldn't import",
        r.reason === "empty-file"
          ? "That file was empty. Pick one with some text in it."
          : r.reason,
      );
      return;
    }
    const picked = r;
    const parts = [`${r.wordCount} word${r.wordCount === 1 ? "" : "s"}`];
    if (r.imageCount > 0)
      parts.push(`${r.imageCount} image${r.imageCount === 1 ? "" : "s"}`);
    if (r.linkCount > 0)
      parts.push(`${r.linkCount} link${r.linkCount === 1 ? "" : "s"}`);
    const kindLine = r.fromDocx
      ? `Word .docx • ${parts.join(" • ")}`
      : `${r.originalName.split(".").pop()?.toUpperCase() ?? "TEXT"} • ${parts.join(" • ")}`;

    const saveTpl = async () => {
      try {
        const tpl = await saveDocAsUserTemplate({
          name: picked.name,
          description: "Imported from " + picked.originalName,
          html: picked.html,
        });
        prefs.setTemplateId(`user:${tpl.id}`);
        setTab("mine");
        Alert.alert(
          t("home.alerts.savedTitle"),
          t("home.alerts.savedBody", { name: tpl.name }),
        );
      } catch (e: any) {
        Alert.alert(
          t("home.alerts.saveFailedTitle"),
          e?.message ?? t("home.alerts.saveFailedBody"),
        );
      }
    };
    const open = async () => {
      setBusyMsg("Creating your document…");
      try {
        const doc = await api.createDocument({
          title: picked.name,
          content_html: picked.html,
          content_text: picked.text,
          font_family: prefs.fontFamily,
          font_size: prefs.fontSize,
        });
        setBusyMsg(null);
        openCreatedDoc(doc);
      } catch (e: any) {
        setBusyMsg(null);
        Alert.alert(
          isServerUnreachable(e) ? "Server not reachable" : "Couldn't open",
          `${e?.message ?? "Failed to create the document."}\n\nYou can keep it on this phone as a template and open it later.`,
          [
            { text: "Cancel", style: "cancel" },
            {
              text: t("home.alerts.saveAsTemplateBtn"),
              onPress: () => void saveTpl(),
            },
            { text: "Try again", onPress: () => void open() },
          ],
        );
      }
    };
    Alert.alert(
      `Import “${r.name}”`,
      `${kindLine}\n\nWhere should this land?`,
      [
        { text: "Cancel", style: "cancel" },
        { text: "New document", onPress: () => void open() },
        {
          text: t("home.alerts.saveAsTemplateBtn"),
          onPress: () => void saveTpl(),
        },
      ],
    );
  }, [ent, openVersions, openCreatedDoc, prefs, t]);

  // ── My files: select & delete ──
  const toggleSelected = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);
  const exitSelectionMode = useCallback(() => {
    setSelectionMode(false);
    setSelectedIds(new Set());
  }, []);
  const bulkDelete = useCallback(() => {
    const ids = Array.from(selectedIds);
    if (!ids.length) return;
    Alert.alert(
      ids.length === 1
        ? t("home.alerts.deleteTemplatesTitle", { count: ids.length })
        : t("home.alerts.deleteTemplatesTitleMany", { count: ids.length }),
      t("home.alerts.deleteTemplatesBody"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("home.alerts.deleteAll"),
          style: "destructive",
          onPress: async () => {
            for (const id of ids) {
              try {
                await deleteUserTemplate(id);
              } catch {
                // The subscriber refresh reconciles partial failures.
              }
              if (prefs.templateId === `user:${id}`)
                prefs.setTemplateId("freestyle");
            }
            exitSelectionMode();
          },
        },
      ],
    );
  }, [selectedIds, prefs, exitSelectionMode, t]);

  const deleteOne = useCallback(
    (tpl: UserTemplate) => {
      const pid = `user:${tpl.id}`;
      Alert.alert(
        t("home.alerts.deleteTemplateTitle"),
        t("home.alerts.deleteTemplateBody", { name: tpl.name }),
        [
          { text: t("common.cancel"), style: "cancel" },
          {
            text: t("home.alerts.deleteOne"),
            style: "destructive",
            onPress: async () => {
              await deleteUserTemplate(tpl.id);
              if (prefs.templateId === pid) prefs.setTemplateId("freestyle");
            },
          },
        ],
      );
    },
    [prefs, t],
  );

  // ── Rows ──
  const renderItem = useCallback(
    ({ item }: { item: Row }) => {
      if (item.kind === "section") {
        return (
          <View style={styles.section} accessibilityRole="header">
            <View style={styles.sectionIcon}>
              <Feather
                name={categoryIcon(item.label) as any}
                size={13}
                color={colors.brandPrimary}
              />
            </View>
            <Text style={styles.sectionText} numberOfLines={1}>
              {item.label}
            </Text>
            <View style={styles.sectionCountPill}>
              <Text style={styles.sectionCount}>{item.count}</Text>
            </View>
            <View style={styles.sectionLine} />
          </View>
        );
      }
      return (
        <TemplateCard
          tpl={item.tpl}
          letter={item.letter}
          selected={prefs.templateId === item.tpl.id}
          colors={colors}
          onPick={pickTemplate}
        />
      );
    },
    [styles, colors, prefs.templateId, pickTemplate],
  );

  const contentW = Math.min(screenW - insets.left - insets.right, MAX_W);
  const sidePad = { paddingLeft: insets.left, paddingRight: insets.right };
  const tierName = TIER_INFO[ent.effectiveTier].name;
  const dockH = short ? 56 : DOCK_H;
  // Tucked into the play button, the dock no longer covers the list end.
  const bottomPad = goDock.mini ? GO_BUBBLE + 20 : dockH + 24;

  const listHeader = (
    <View
      onLayout={(e: LayoutChangeEvent) =>
        setHeaderH(e.nativeEvent.layout.height)
      }
    >
      <NextDocCard
        colors={colors}
        templateName={templateName}
        templateIcon={templateIcon}
        templateMeta={templateMeta}
        coverName={coverName}
        paperName={paperTpl?.name ?? ""}
        font={`${prefs.fontFamily} · ${prefs.fontSize} pt`}
        density={DENSITY_LABEL[prefs.density]}
        compact={contentW < 360}
        onChange={openSheet}
        onCover={openCover}
        onPaper={openPaper}
        onFont={openFont}
        onSpacing={openSpacing}
      />

      <SaliHubBanner
        accent={LAGOON}
        onPress={() => router.push("/salihub" as any)}
      />

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.shortRow}
        style={{ flexGrow: 0 }}
      >
        <Shortcut
          icon="upload"
          title="Import"
          hint={
            ent.has("docx_import")
              ? "Word, .md, .txt"
              : ent.has("user_templates")
                ? ".md, .txt, .rtf"
                : "Author and up"
          }
          colors={colors}
          onPress={handleImportFile}
          testID="home-import-pill"
        />
        <Shortcut
          icon="layers"
          title="Version"
          hint={`${tierVersion(ent.effectiveTier).replace(/^v/i, "")} ${tierName} · plans`}
          colors={colors}
          onPress={openVersions}
          testID="home-versions-pill"
        />
        <Shortcut
          icon="help-circle"
          title="How it works"
          hint="A quick tour"
          colors={colors}
          onPress={openTour}
          testID="home-tour-pill"
        />
      </ScrollView>

      {categories.length > 1 ? (
        <View
          onLayout={(e: LayoutChangeEvent) =>
            setChipsY(e.nativeEvent.layout.y)
          }
        >
          {catBar("home-category-chips")}
        </View>
      ) : null}
    </View>
  );

  const listFooter =
    parkedCount > 0 ? (
      <Squish
        style={styles.upsell}
        onPress={openVersions}
        testID="home-parked-hint"
      >
        <View style={styles.upsellIcon}>
          <Feather name="unlock" size={16} color={colors.brandPrimary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.upsellTitle}>
            {parkedCount === 1
              ? t("home.parkedCountOne", { count: parkedCount })
              : t("home.parkedCount", { count: parkedCount })}
          </Text>
          <Text style={styles.upsellHint}>
            Higher versions add more. Peek at them under Documents › Locked
            templates.
          </Text>
        </View>
        <Feather name="chevron-right" size={18} color={colors.brandPrimary} />
      </Squish>
    ) : undefined;

  const emptyState = isLoading ? (
    <View style={styles.centered}>
      <ActivityIndicator color={colors.brandPrimary} />
      <Text style={styles.centeredText}>Loading templates…</Text>
    </View>
  ) : failed ? (
    <View style={styles.centered} testID="home-templates-error">
      <Feather name="wifi-off" size={26} color={colors.muted} />
      <Text style={styles.centeredText}>
        {(error as Error)?.message ?? "Couldn't load the templates."}
      </Text>
      <Pressable
        onPress={() => refetch()}
        style={styles.ghostBtn}
        testID="home-templates-retry"
      >
        {isRefetching ? (
          <ActivityIndicator color={colors.brandPrimary} />
        ) : (
          <Text style={styles.ghostBtnText}>Try again</Text>
        )}
      </Pressable>
    </View>
  ) : undefined;

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: bg, paddingTop: insets.top },
      ]}
      onLayout={(e: LayoutChangeEvent) => {
        const { width: w, height: h } = e.nativeEvent.layout;
        setPageSize((p) => (p.w === w && p.h === h ? p : { w, h }));
      }}
    >
      <View style={sidePad}>
        <AppHeader />
      </View>

      <View style={[styles.frame, sidePad]}>
        <View style={[styles.column, { maxWidth: MAX_W }]}>
          {/* ── Fixed top: title + switch ── */}
          {short ? (
            <View style={[styles.top, styles.topShort]}>
              <Text style={styles.pageTitleShort}>Drive</Text>
              <View style={{ flex: 1 }}>
                <Segmented
                  value={tab}
                  onChange={(k) => {
                    tap();
                    setTab(k);
                  }}
                  colors={colors}
                  options={[
                    {
                      key: "templates",
                      label: "Templates",
                      count: available.length || undefined,
                      icon: "grid",
                    },
                    {
                      key: "mine",
                      label: "My files",
                      count: userTemplates.length || undefined,
                      icon: "folder",
                    },
                    {
                      key: "paper",
                      label: "Paper",
                      count: papers.length || undefined,
                      icon: "droplet",
                    },
                  ]}
                />
              </View>
              <Squish
                style={styles.helpBtn}
                onPress={openTour}
                to={0.9}
                testID="home-tour-button"
                accessibilityLabel="Show the guided tour"
              >
                <Feather
                  name="help-circle"
                  size={20}
                  color={colors.brandPrimary}
                />
              </Squish>
            </View>
          ) : (
            <View style={styles.top}>
              <View style={styles.titleRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.eyebrow}>START HERE</Text>
                  <Text style={styles.pageTitle}>Drive</Text>
                </View>
                <Squish
                  style={styles.helpBtn}
                  onPress={openTour}
                  to={0.9}
                  testID="home-tour-button"
                  accessibilityLabel="Show the guided tour"
                >
                  <Feather
                    name="help-circle"
                    size={20}
                    color={colors.brandPrimary}
                  />
                </Squish>
              </View>
              <Text style={styles.lede}>
                Pick a template, make it yours, then tap Start writing.
              </Text>
              <Segmented
                value={tab}
                onChange={(k) => {
                  tap();
                  setTab(k);
                }}
                colors={colors}
                options={[
                  {
                    key: "templates",
                    label: "Templates",
                    count: available.length || undefined,
                    icon: "grid",
                  },
                  {
                    key: "mine",
                    label: "My files",
                    count: userTemplates.length || undefined,
                    icon: "folder",
                  },
                  {
                    key: "paper",
                    label: "Paper",
                    count: papers.length || undefined,
                    icon: "droplet",
                  },
                ]}
              />
            </View>
          )}

          {tab === "templates" ? (
            <Animated.View
              key="templates"
              entering={FadeIn.duration(180)}
              style={{ flex: 1 }}
            >
              <Animated.FlatList
                ref={listRef}
                data={isLoading || failed ? [] : rows}
                keyExtractor={(r) => r.key}
                renderItem={renderItem}
                extraData={prefs.templateId}
                onScroll={onScroll}
                scrollEventThrottle={16}
                showsVerticalScrollIndicator={false}
                initialNumToRender={10}
                maxToRenderPerBatch={8}
                windowSize={9}
                onLayout={(e: LayoutChangeEvent) =>
                  setViewportH(e.nativeEvent.layout.height)
                }
                onContentSizeChange={(_w: number, h: number) => setContentH(h)}
                ListHeaderComponent={
                  isLoading || failed ? undefined : listHeader
                }
                ListEmptyComponent={emptyState}
                ListFooterComponent={listFooter}
                contentContainerStyle={{
                  paddingBottom: Math.max(
                    bottomPad,
                    viewportH - lastGroupH - CATEGORY_BAR_H,
                  ),
                }}
                testID="home-templates-list"
              />
              {stuck && categories.length > 1 && !isLoading && !failed ? (
                <Animated.View
                  entering={FadeIn.duration(140)}
                  style={[styles.stickyBar, { backgroundColor: bg }]}
                >
                  {catBar("home-category-chips-sticky")}
                </Animated.View>
              ) : null}
              <EditorScrollRail
                scrollRef={listRef}
                scrollY={scrollY}
                viewportH={viewportH}
                contentH={contentH}
                headings={rail}
                pageBreaks={[]}
                accent={colors.brandPrimary}
              />
            </Animated.View>
          ) : tab === "mine" ? (
            <Animated.View
              key="mine"
              entering={FadeIn.duration(180)}
              style={{ flex: 1 }}
            >
              <MyFilesPanel
                colors={colors}
                styles={styles}
                templates={userTemplates}
                selectedId={prefs.templateId}
                canImport={ent.has("user_templates")}
                importHint={
                  ent.has("docx_import")
                    ? t("home.importDocx")
                    : t("home.importBasic")
                }
                selectionMode={selectionMode}
                selectedIds={selectedIds}
                onImport={handleImportFile}
                onPick={(id) => pickTemplate(`user:${id}`)}
                onToggle={toggleSelected}
                onLongPress={deleteOne}
                onStartSelect={() => setSelectionMode(true)}
                onExitSelect={exitSelectionMode}
                onBulkDelete={bulkDelete}
                onUpgrade={openVersions}
                bottomPad={bottomPad}
                t={t}
              />
            </Animated.View>
          ) : (
            <Animated.View
              key="paper"
              entering={FadeIn.duration(180)}
              style={{ flex: 1 }}
            >
              <PaperPanel
                colors={colors}
                styles={styles}
                papers={papers}
                pickedId={prefs.monogramPaperId}
                onPick={(id) => {
                  tap();
                  prefs.setMonogramPaperId(
                    prefs.monogramPaperId === id ? "" : id,
                  );
                }}
                hint={t("home.monogramHint")}
                bottomPad={bottomPad}
                pinned={!short}
                tileW={Math.floor((contentW - SIDE * 2 - 20) / 3)}
              />
            </Animated.View>
          )}
        </View>
      </View>

      {/* ── Start writing dock ── */}
      {!isLoading && !failed ? (
        <GoDock
          wrapStyle={[
            styles.dockWrap,
            sidePad,
            short && {
              alignItems: "flex-end",
              paddingRight: insets.right + SIDE + 28,
            },
          ]}
          area={pageSize}
          bounds={{
            top: insets.top + 64,
            bottom: 14,
            left: insets.left + 12,
            right: insets.right + 30,
          }}
          mini={goDock.mini}
          spot={goDock.spot}
          onSave={goDock.save}
          busy={busy || createDoc.isPending}
          onGo={launchGo}
          gradient={[colors.brandSecondary, colors.brandPrimary]}
          label={templateName}
        >
          <View
            style={[
              styles.dock,
              {
                height: dockH,
                width: short
                  ? Math.min(400, contentW - SIDE * 2)
                  : Math.min(contentW, MAX_W) - SIDE * 2,
              },
            ]}
          >
            {contentW >= 420 && !short ? (
              <View style={styles.dockIcon}>
                <Feather name={templateIcon as any} size={18} color="#fff" />
              </View>
            ) : null}
            <View style={styles.dockInfo}>
              <Text style={styles.dockLabel}>NEXT UP</Text>
              <Text style={styles.dockTitle} numberOfLines={1}>
                {templateName}
              </Text>
              {short ? null : (
                <Text style={styles.dockMeta} numberOfLines={1}>
                  {[
                    coverName ? `${coverName} cover` : "No cover",
                    paperTpl
                      ? paperTpl.name.replace(/^Monogram · /, "") + " paper"
                      : null,
                    `${prefs.fontFamily} ${prefs.fontSize} pt`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </Text>
              )}
            </View>
            <Squish
              onPress={launchGo}
              disabled={busy || createDoc.isPending}
              style={[styles.goBtn, short && { height: 42 }]}
              to={0.94}
              testID="home-go-fab"
              accessibilityLabel={`Start writing: opens ${templateName} in the editor`}
            >
              <LinearGradient
                colors={[colors.brandSecondary, colors.brandPrimary]}
                start={{ x: 0, y: 0 }}
                end={{ x: 0, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
              {busy || createDoc.isPending ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <>
                  <Text style={styles.goText}>Start writing</Text>
                  <Feather name="arrow-right" size={17} color="#fff" />
                </>
              )}
            </Squish>
            {/* Grip: hints that the dock can be swiped away. */}
            <View style={styles.dockGrip} pointerEvents="none" />
          </View>
        </GoDock>
      ) : null}

      {busyMsg ? (
        <View style={styles.busyOverlay} testID="home-busy-overlay">
          <Animated.View
            entering={FadeIn.duration(150)}
            style={styles.busyCard}
          >
            <ActivityIndicator color={colors.brandPrimary} />
            <Text style={styles.busyText}>{busyMsg}</Text>
          </Animated.View>
        </View>
      ) : null}

      <NextDocSheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        colors={colors}
        accent={LAGOON}
        templates={sheetTemplates}
        selectedId={prefs.templateId}
        onPickTemplate={(id) => prefs.setTemplateId(id)}
        coverName={coverName}
        paperName={paperTpl ? paperTpl.name.replace(/^Monogram · /, "") : ""}
        onCover={openCover}
        onPaper={openPaper}
        onFont={openFont}
        onStart={() => {
          setSheetOpen(false);
          setTimeout(() => void launchGo(), 420);
        }}
      />

      <DriveTour visible={tourOpen} colors={colors} onClose={closeTour} />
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
  const idx = Math.max(
    0,
    options.findIndex((o) => o.key === value),
  );
  const x = useSharedValue(0);
  const segW = w > 0 ? (w - 8) / options.length : 0;
  useEffect(() => {
    x.value = withSpring(idx * segW, {
      damping: 20,
      stiffness: 240,
      overshootClamping: true,
    });
  }, [idx, segW, x]);
  const pill = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }],
  }));
  return (
    <View
      style={[local.seg, { backgroundColor: colors.surfaceTertiary }]}
      onLayout={(e) => setW(e.nativeEvent.layout.width)}
      testID="home-tab-switch"
    >
      {segW > 0 ? (
        <Animated.View style={[local.segPill, { width: segW }, pill]}>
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
            style={local.segItem}
            testID={`home-tab-${o.key}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
          >
            <Text
              style={[
                local.segText,
                {
                  color: on ? colors.onBrandPrimary : colors.onSurfaceSecondary,
                },
              ]}
              numberOfLines={1}
            >
              {o.label}
            </Text>
            {o.count != null ? (
              <View
                style={[
                  local.segCount,
                  {
                    backgroundColor: on
                      ? "rgba(255,255,255,0.22)"
                      : colors.surface,
                  },
                ]}
              >
                <Text
                  style={[
                    local.segCountText,
                    { color: on ? colors.onBrandPrimary : colors.muted },
                  ]}
                >
                  {o.count}
                </Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/** Glossy orange card: exactly what Start writing will build. */
function NextDocCard({
  colors,
  templateName,
  templateIcon,
  templateMeta,
  coverName,
  paperName,
  font,
  density,
  compact,
  onChange,
  onCover,
  onPaper,
  onFont,
  onSpacing,
}: {
  colors: ThemeColors;
  templateName: string;
  templateIcon: string;
  templateMeta: string;
  coverName: string;
  paperName: string;
  font: string;
  density: string;
  compact: boolean;
  onChange: () => void;
  onCover: () => void;
  onPaper: () => void;
  onFont: () => void;
  onSpacing: () => void;
}) {
  return (
    <Animated.View entering={FadeInDown.duration(380)} style={local.heroWrap}>
      <LinearGradient
        colors={[colors.brandSecondary, colors.brandPrimary, "#C2410C"]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[local.hero, { shadowColor: colors.brandPrimary }]}
      >
        <View style={local.heroOrb} />
        <LinearGradient
          colors={["rgba(255,255,255,0.28)", "rgba(255,255,255,0)"]}
          style={local.heroGloss}
          pointerEvents="none"
        />
        <View style={local.heroTop}>
          <View style={local.heroBadge}>
            <Feather name="star" size={10} color="#fff" />
            <Text style={local.heroBadgeText}>YOUR NEXT DOCUMENT</Text>
          </View>
          <Squish
            style={local.heroChange}
            onPress={onChange}
            to={0.92}
            testID="home-next-doc-change"
            accessibilityLabel="Change template and settings"
          >
            <Feather name="sliders" size={12} color="#fff" />
            <Text style={local.heroChangeText}>Change</Text>
          </Squish>
        </View>

        <Squish
          style={local.paper}
          onPress={onChange}
          to={0.97}
          testID="home-composition-recap"
          accessibilityLabel={`Template: ${templateName}, ${templateMeta}. Change template and settings`}
        >
          <View
            style={[local.paperIcon, { backgroundColor: colors.brandTertiary }]}
          >
            <Feather
              name={templateIcon as any}
              size={20}
              color={colors.brandPrimary}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={local.paperTitle} numberOfLines={1}>
              {templateName}
            </Text>
            <Text style={local.paperMeta} numberOfLines={1}>
              {templateMeta}
            </Text>
          </View>
          <View
            style={[local.paperStep, { backgroundColor: colors.brandTertiary }]}
          >
            <Feather
              name="chevron-right"
              size={15}
              color={colors.brandPrimary}
            />
          </View>
        </Squish>

        <View style={local.heroChips}>
          <HeroChip
            icon="bookmark"
            label="Cover"
            value={coverName || "None"}
            dim={!coverName}
            onPress={onCover}
            testID="home-cover-pill"
          />
          <HeroChip
            icon="droplet"
            label="Paper"
            value={paperName ? paperName.replace(/^Monogram · /, "") : "None"}
            dim={!paperName}
            onPress={onPaper}
          />
          <HeroChip
            icon="type"
            label="Font"
            value={compact ? font.split(" · ")[0] : font}
            onPress={onFont}
          />
          <HeroChip
            icon="align-justify"
            label="Spacing"
            value={density}
            onPress={onSpacing}
          />
        </View>
      </LinearGradient>
    </Animated.View>
  );
}

function HeroChip({
  icon,
  label,
  value,
  dim,
  onPress,
  testID,
}: {
  icon: string;
  label: string;
  value: string;
  dim?: boolean;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <Squish
      style={local.heroChip}
      onPress={onPress}
      to={0.93}
      testID={testID}
      accessibilityLabel={`${label}: ${value}. Tap to change.`}
    >
      <Feather name={icon as any} size={14} color="#fff" />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={local.heroChipLabel}>{label.toUpperCase()}</Text>
        <Text
          style={[local.heroChipValue, dim && { opacity: 0.7 }]}
          numberOfLines={1}
        >
          {value}
        </Text>
      </View>
    </Squish>
  );
}

function Shortcut({
  icon,
  title,
  hint,
  colors,
  dark,
  onPress,
  testID,
}: {
  icon: string;
  title: string;
  hint: string;
  colors: ThemeColors;
  dark?: boolean;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <Squish
      onPress={onPress}
      style={[
        local.short,
        dark
          ? { backgroundColor: INK, borderColor: INK }
          : { backgroundColor: CARD_BG, borderColor: "rgba(0,0,0,0.05)" },
      ]}
      testID={testID}
      accessibilityLabel={`${title}. ${hint}`}
    >
      <View
        style={[
          local.shortIcon,
          {
            backgroundColor: dark
              ? "rgba(255,255,255,0.12)"
              : colors.brandTertiary,
          },
        ]}
      >
        <Feather
          name={icon as any}
          size={16}
          color={dark ? "#FDBA74" : colors.brandPrimary}
        />
      </View>
      <Text
        style={[local.shortTitle, { color: dark ? "#fff" : INK }]}
        numberOfLines={1}
      >
        {title}
      </Text>
      <Text
        style={[
          local.shortHint,
          { color: dark ? "rgba(255,255,255,0.65)" : colors.muted },
        ]}
        numberOfLines={1}
      >
        {hint}
      </Text>
    </Squish>
  );
}

const TemplateCard = memo(function TemplateCard({
  tpl,
  letter,
  selected,
  colors,
  onPick,
}: {
  tpl: TemplateItem;
  letter: string;
  selected: boolean;
  colors: ThemeColors;
  onPick: (id: string) => void;
}) {
  const landscape = tpl.orientation === "landscape";
  return (
    <View style={local.cardSlot}>
      <Squish
        onPress={() => onPick(tpl.id)}
        style={[
          local.card,
          { borderColor: selected ? colors.brandPrimary : "rgba(0,0,0,0.05)" },
          selected && local.cardOn,
        ]}
        testID={`home-template-${tpl.id}`}
        accessibilityLabel={`${tpl.name}. ${tpl.description}${selected ? ". Selected" : ""}`}
      >
        <View
          style={[
            local.cardIcon,
            {
              backgroundColor: selected
                ? colors.brandPrimary
                : colors.brandTertiary,
            },
          ]}
        >
          <Feather
            name={tpl.icon as any}
            size={19}
            color={selected ? "#fff" : colors.brandPrimary}
          />
          <View style={local.letter}>
            <Text style={local.letterText}>{letter}</Text>
          </View>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={local.nameRow}>
            <Text style={local.cardName} numberOfLines={1}>
              {tpl.name}
            </Text>
            {landscape ? (
              <View style={[local.tag, { borderColor: colors.brandPrimary }]}>
                <View
                  style={[local.landMini, { borderColor: colors.brandPrimary }]}
                />
                <Text style={[local.tagText, { color: colors.brandPrimary }]}>
                  WIDE
                </Text>
              </View>
            ) : null}
          </View>
          <Text
            style={[local.cardDesc, { color: colors.muted }]}
            numberOfLines={2}
          >
            {tpl.description}
          </Text>
        </View>
        <View
          style={[
            local.radio,
            {
              borderColor: selected ? colors.brandPrimary : colors.borderStrong,
            },
            selected && { backgroundColor: colors.brandPrimary },
          ]}
        >
          {selected ? <Feather name="check" size={13} color="#fff" /> : null}
        </View>
      </Squish>
    </View>
  );
});

function MyFilesPanel({
  colors,
  styles,
  templates,
  selectedId,
  canImport,
  importHint,
  selectionMode,
  selectedIds,
  onImport,
  onPick,
  onToggle,
  onLongPress,
  onStartSelect,
  onExitSelect,
  onBulkDelete,
  onUpgrade,
  bottomPad,
  t,
}: {
  colors: ThemeColors;
  styles: ReturnType<typeof stylesFor>;
  templates: UserTemplate[];
  selectedId: string;
  canImport: boolean;
  importHint: string;
  selectionMode: boolean;
  selectedIds: Set<string>;
  onImport: () => void;
  onPick: (id: string) => void;
  onToggle: (id: string) => void;
  onLongPress: (tpl: UserTemplate) => void;
  onStartSelect: () => void;
  onExitSelect: () => void;
  onBulkDelete: () => void;
  onUpgrade: () => void;
  bottomPad: number;
  t: ReturnType<typeof useT>;
}) {
  return (
    <ScrollView
      contentContainerStyle={{ paddingBottom: bottomPad }}
      showsVerticalScrollIndicator={false}
      testID="home-user-templates"
    >
      <Squish
        style={styles.importTile}
        onPress={canImport ? onImport : onUpgrade}
        testID="home-import-tile"
      >
        <LinearGradient
          colors={[colors.brandSecondary, colors.brandPrimary]}
          style={styles.importIcon}
        >
          <Feather name="upload" size={18} color="#fff" />
        </LinearGradient>
        <View style={{ flex: 1 }}>
          <Text style={styles.importTitle}>
            {canImport ? "Import a file" : "Import files with Author"}
          </Text>
          <Text style={styles.importHint} numberOfLines={1}>
            {canImport ? importHint : "Bring in Word, Markdown and text files"}
          </Text>
        </View>
        <Feather
          name={canImport ? "plus" : "lock"}
          size={18}
          color={colors.brandPrimary}
        />
      </Squish>

      <View style={styles.section}>
        <Text style={styles.sectionText}>
          {t("home.myTemplatesHead", { count: templates.length })}
        </Text>
        <View style={styles.sectionLine} />
        {selectionMode ? (
          <>
            {selectedIds.size > 0 ? (
              <Pressable
                onPress={onBulkDelete}
                style={styles.dangerPill}
                testID="home-user-templates-bulk-delete"
              >
                <Feather name="trash-2" size={11} color="#fff" />
                <Text style={styles.dangerPillText}>
                  {t("home.deleteCount", { count: selectedIds.size })}
                </Text>
              </Pressable>
            ) : null}
            <Pressable
              onPress={onExitSelect}
              style={styles.linkPill}
              testID="home-user-templates-cancel-select"
            >
              <Text style={styles.linkPillText}>{t("common.done")}</Text>
            </Pressable>
          </>
        ) : templates.length > 0 ? (
          <Pressable
            onPress={onStartSelect}
            style={styles.linkPill}
            testID="home-user-templates-select"
          >
            <Text style={styles.linkPillText}>{t("home.selectBtn")}</Text>
          </Pressable>
        ) : null}
      </View>

      {templates.length === 0 ? (
        <View style={styles.emptyMine}>
          <View style={styles.emptyMineIcon}>
            <Feather name="inbox" size={22} color={colors.brandPrimary} />
          </View>
          <Text style={styles.emptyMineTitle}>Nothing saved yet</Text>
          <Text style={styles.emptyMineText}>
            Import a file above, or in any document open the more menu and tap{" "}
            <Text style={{ fontWeight: "800" }}>
              {t("home.saveAsTemplateWord")}
            </Text>
            . Your templates live on this phone.
          </Text>
        </View>
      ) : (
        templates.map((tpl) => {
          const pid = `user:${tpl.id}`;
          const on = selectedId === pid;
          const checked = selectedIds.has(tpl.id);
          return (
            <View key={tpl.id} style={local.cardSlotFree}>
              <Squish
                onPress={() =>
                  selectionMode ? onToggle(tpl.id) : onPick(tpl.id)
                }
                onLongPress={selectionMode ? undefined : () => onLongPress(tpl)}
                style={[
                  local.card,
                  local.cardFree,
                  {
                    borderColor:
                      on && !selectionMode
                        ? colors.brandPrimary
                        : "rgba(0,0,0,0.05)",
                  },
                  on && !selectionMode && local.cardOn,
                ]}
                testID={`home-user-template-${tpl.id}`}
              >
                {selectionMode ? (
                  <View
                    style={[
                      local.check,
                      {
                        borderColor: checked
                          ? colors.brandPrimary
                          : colors.borderStrong,
                      },
                      checked && { backgroundColor: colors.brandPrimary },
                    ]}
                    testID={`home-user-template-check-${tpl.id}`}
                  >
                    {checked ? (
                      <Feather name="check" size={12} color="#fff" />
                    ) : null}
                  </View>
                ) : (
                  <View
                    style={[
                      local.cardIcon,
                      {
                        backgroundColor: on
                          ? colors.brandPrimary
                          : colors.brandTertiary,
                      },
                    ]}
                  >
                    <Feather
                      name="file-text"
                      size={18}
                      color={on ? "#fff" : colors.brandPrimary}
                    />
                  </View>
                )}
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={local.cardName} numberOfLines={1}>
                    {tpl.name}
                  </Text>
                  <Text
                    style={[local.cardDesc, { color: colors.muted }]}
                    numberOfLines={1}
                  >
                    {tpl.wordCount === 1
                      ? t("home.wordOne", { count: tpl.wordCount })
                      : t("home.wordMany", { count: tpl.wordCount })}
                    {" · "}
                    {tpl.description}
                  </Text>
                </View>
                {selectionMode ? null : (
                  <View
                    style={[
                      local.radio,
                      {
                        borderColor: on
                          ? colors.brandPrimary
                          : colors.borderStrong,
                      },
                      on && { backgroundColor: colors.brandPrimary },
                    ]}
                  >
                    {on ? (
                      <Feather name="check" size={13} color="#fff" />
                    ) : null}
                  </View>
                )}
              </Squish>
            </View>
          );
        })
      )}
      {templates.length > 0 ? (
        <Text style={styles.footNote}>
          {selectionMode ? t("home.selectModeFoot") : t("home.normalModeFoot")}
        </Text>
      ) : null}
    </ScrollView>
  );
}

function PaperPanel({
  colors,
  styles,
  papers,
  pickedId,
  onPick,
  hint,
  bottomPad,
  tileW,
  pinned,
}: {
  pinned: boolean;
  tileW: number;
  colors: ThemeColors;
  styles: ReturnType<typeof stylesFor>;
  papers: TemplateItem[];
  pickedId: string;
  onPick: (id: string) => void;
  hint: string;
  bottomPad: number;
}) {
  const preview = (
    <PaperPreview
      colors={colors}
      paper={papers.find((p) => p.id === pickedId) ?? null}
      onClear={pickedId ? () => onPick(pickedId) : undefined}
    />
  );
  return (
    <View style={{ flex: 1 }}>
      {pinned ? <View style={{ paddingBottom: 8 }}>{preview}</View> : null}
      <ScrollView
        contentContainerStyle={{ paddingBottom: bottomPad }}
        showsVerticalScrollIndicator={false}
        testID="home-monogram-papers"
      >
        {pinned ? null : preview}
        <View style={styles.paperGrid}>
          {papers.map((mp) => {
            const on = pickedId === mp.id;
            return (
              <Squish
                key={mp.id}
                onPress={() => onPick(mp.id)}
                style={[
                  local.paperTile,
                  { width: tileW, height: Math.min(tileW, 96) },
                  {
                    borderColor: on ? colors.brandPrimary : "rgba(0,0,0,0.05)",
                  },
                  on && local.cardOn,
                ]}
                testID={`home-monogram-${mp.id}`}
                accessibilityLabel={`${mp.name}${on ? " (selected)" : ""}`}
              >
                <View
                  style={[
                    local.paperTileIcon,
                    {
                      backgroundColor: on
                        ? colors.brandPrimary
                        : colors.brandTertiary,
                    },
                  ]}
                >
                  <Feather
                    name={(mp.icon as any) ?? "droplet"}
                    size={16}
                    color={on ? "#fff" : colors.brandPrimary}
                  />
                </View>
                <Text style={local.paperTileName} numberOfLines={2}>
                  {mp.name.replace(/^Monogram · /, "")}
                </Text>
                {on ? (
                  <View
                    style={[
                      local.paperTick,
                      { backgroundColor: colors.brandPrimary },
                    ]}
                  >
                    <Feather name="check" size={10} color="#fff" />
                  </View>
                ) : null}
              </Squish>
            );
          })}
        </View>
        <Text style={styles.footNote}>{hint}</Text>
      </ScrollView>
    </View>
  );
}

// react-native-webview has no web build; load it on native only.
let WebViewImpl: any = null;
if (Platform.OS !== "web") {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    WebViewImpl = require("react-native-webview").WebView;
  } catch {
    WebViewImpl = null;
  }
}

const PAGE_W = 816; // letter @ 96dpi, same page size the papers are drawn for
const PAGE_H = 1056;
const PREVIEW_W = 104;
const PREVIEW_H = Math.round((PREVIEW_W * PAGE_H) / PAGE_W);

/** Draws a paper at full page size, scaled down, with grey "text" lines
 *  so it reads as a page you'd write on. */
function paperPageHtml(paperHtml: string) {
  const lines = Array.from({ length: 14 })
    .map(
      (_, i) =>
        `<div style="height:18px;margin:0 0 22px;border-radius:9px;background:rgba(0,0,0,0.13);width:${i % 4 === 3 ? 55 : 92 - (i % 3) * 6}%"></div>`,
    )
    .join("");
  const k = (PREVIEW_W / PAGE_W).toFixed(4);
  // Scale with CSS (not the viewport tag) so the WebView on iOS and the
  // iframe on web draw it the same way.
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no"><style>html,body{margin:0;padding:0;width:${PREVIEW_W}px;height:${PREVIEW_H}px;overflow:hidden;background:#fff}.wrap{position:relative;width:${PAGE_W}px;height:${PAGE_H}px;overflow:hidden;transform:scale(${k});transform-origin:0 0}.wrap>section{min-height:${PAGE_H}px!important;height:${PAGE_H}px;box-sizing:border-box}.lines{position:absolute;left:96px;right:96px;top:150px}.title{height:40px;width:50%;border-radius:12px;background:rgba(0,0,0,0.22);margin-bottom:46px}</style></head><body><div class="wrap">${paperHtml}<div class="lines"><div class="title"></div>${lines}</div></div></body></html>`;
}

function cleanPaperBlurb(d: string | undefined) {
  return (d ?? "")
    .replace(/^Paper motif:\s*/i, "")
    .replace(/\s*Decoration only[^.]*\.?/i, "")
    .trim()
    .replace(/^./, (c) => c.toUpperCase());
}

function PaperPreview({
  colors,
  paper,
  onClear,
}: {
  colors: ThemeColors;
  paper: TemplateItem | null;
  onClear?: () => void;
}) {
  const { data } = useQuery({
    ...templateQuery(paper?.id ?? ""),
    enabled: !!paper && isFetchableTemplateId(paper.id),
  });
  const html = paper && data?.html ? paperPageHtml(data.html) : null;
  const name = paper ? paper.name.replace(/^Monogram · /, "") : "Plain paper";
  const blurb = paper
    ? cleanPaperBlurb(paper.description) ||
      "A decorated background for every page."
    : "No design behind your writing. Tap a paper below to see it here.";

  return (
    <View
      style={[local.ppCard, { borderColor: colors.brandTertiary }]}
      testID="home-paper-preview"
    >
      <View style={local.ppPage}>
        {html && WebViewImpl ? (
          <WebViewImpl
            key={paper?.id}
            originWhitelist={["*"]}
            source={{ html }}
            style={{
              width: PREVIEW_W,
              height: PREVIEW_H,
              backgroundColor: "#fff",
            }}
            scrollEnabled={false}
            pointerEvents="none"
            showsVerticalScrollIndicator={false}
            showsHorizontalScrollIndicator={false}
          />
        ) : html && Platform.OS === "web" ? (
          <iframe
            key={paper?.id}
            srcDoc={html}
            title={name}
            width={PREVIEW_W}
            height={PREVIEW_H}
            style={
              { border: 0, display: "block", pointerEvents: "none" } as any
            }
          />
        ) : paper ? (
          <View style={local.ppLoading}>
            <ActivityIndicator color={colors.brandPrimary} />
          </View>
        ) : (
          <View style={local.ppPlain}>
            {[0, 1, 2, 3, 4, 5, 6].map((i) => (
              <View
                key={i}
                style={[
                  local.ppLine,
                  { width: i === 0 ? "50%" : i % 3 === 2 ? "60%" : "88%" },
                  i === 0 && { height: 5, marginBottom: 8 },
                ]}
              />
            ))}
          </View>
        )}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={[local.ppEyebrow, { color: colors.brandPrimary }]}>
          WHAT IS PAPER?
        </Text>
        <Text style={local.ppBody}>
          The design printed behind your writing, on every page. Your text goes
          on top.
        </Text>
        <View style={[local.ppNow, { backgroundColor: colors.brandTertiary }]}>
          <Text style={[local.ppNowLabel, { color: colors.onBrandTertiary }]}>
            {paper ? "ON YOUR NEXT DOCUMENT" : "RIGHT NOW"}
          </Text>
          <Text style={local.ppName} numberOfLines={1}>
            {name}
          </Text>
          <Text style={local.ppBlurb} numberOfLines={2}>
            {blurb}
          </Text>
        </View>
        {onClear ? (
          <Pressable
            onPress={onClear}
            hitSlop={8}
            style={local.ppClear}
            testID="home-paper-clear"
          >
            <Feather name="x" size={13} color={colors.brandPrimary} />
            <Text style={[local.ppClearText, { color: colors.brandPrimary }]}>
              Use plain paper
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

// ─── Guided tour ─────────────────────────────────────────────────────────

const TOUR: { icon: string; step?: string; title: string; body: string }[] = [
  {
    icon: "navigation",
    title: "Welcome to Drive",
    body: "This is where every new document starts. Three moves: pick a template, make it yours, start writing.",
  },
  {
    icon: "grid",
    step: "1",
    title: "Pick a template",
    body: "Tap any card and it gets an orange tick. Use the chips (Agility & Plans, Business & Office…) to narrow the list. Freestyle is a blank page.",
  },
  {
    icon: "sliders",
    step: "2",
    title: "Make it yours (optional)",
    body: "The orange card shows your mix. Tap Change to swap the template or set text size, spacing and page size. Cover, Paper, Font and Spacing each jump straight to their own spot.",
  },
  {
    icon: "edit-3",
    step: "3",
    title: "Start writing",
    body: "The dark bar at the bottom always says what you'll get. Tap Start writing and it opens in the editor. Swipe the bar away and it shrinks into a play button you can drag anywhere; hold the button to bring the bar back.",
  },
  {
    icon: "compass",
    title: "More to explore",
    body: "Import a Word file, keep your own templates under My files, add decorative Paper, and take a break in SaliHub, our mini games. Tap ? any time to see this again.",
  },
];

function DriveTour({
  visible,
  colors,
  onClose,
}: {
  visible: boolean;
  colors: ThemeColors;
  onClose: () => void;
}) {
  const [i, setI] = useState(0);
  const last = i === TOUR.length - 1;
  const s = TOUR[i];
  const finish = () => {
    onClose();
    // Reset after the card has closed so a replay starts at the start.
    void wait(400).then(() => setI(0));
  };
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      supportedOrientations={["portrait", "landscape"]}
      onRequestClose={finish}
    >
      <View style={local.tourBackdrop}>
        <Animated.View
          key={i}
          entering={FadeInDown.duration(260)}
          style={local.tourCard}
          testID="home-tour"
        >
          <LinearGradient
            colors={[colors.brandSecondary, colors.brandPrimary, "#C2410C"]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={local.tourArt}
          >
            <View style={local.heroOrb} />
            <View style={local.tourArtIcon}>
              <Feather
                name={s.icon as any}
                size={30}
                color={colors.brandPrimary}
              />
            </View>
            {s.step ? (
              <View style={local.tourStep}>
                <Text style={local.tourStepText}>STEP {s.step} OF 3</Text>
              </View>
            ) : null}
          </LinearGradient>
          <View style={local.tourBody}>
            <Text style={local.tourTitle}>{s.title}</Text>
            <Text style={local.tourText}>{s.body}</Text>
            <View style={local.tourDots}>
              {TOUR.map((_, k) => (
                <View
                  key={k}
                  style={[
                    local.tourDot,
                    {
                      backgroundColor:
                        k === i ? colors.brandPrimary : colors.surfaceTertiary,
                      width: k === i ? 22 : 8,
                    },
                  ]}
                />
              ))}
            </View>
            <View style={local.tourBtns}>
              {last ? (
                <View style={{ flex: 1 }} />
              ) : (
                <Pressable
                  onPress={finish}
                  style={local.tourSkip}
                  testID="home-tour-skip"
                >
                  <Text style={[local.tourSkipText, { color: colors.muted }]}>
                    Skip
                  </Text>
                </Pressable>
              )}
              {i > 0 ? (
                <Pressable
                  onPress={() => {
                    tap();
                    setI(i - 1);
                  }}
                  style={[local.tourBack, { borderColor: colors.border }]}
                  accessibilityLabel="Back"
                >
                  <Feather name="arrow-left" size={16} color={INK} />
                </Pressable>
              ) : null}
              <Squish
                onPress={() => {
                  tap();
                  if (last) finish();
                  else setI(i + 1);
                }}
                style={local.tourNext}
                to={0.95}
                testID="home-tour-next"
              >
                <LinearGradient
                  colors={[colors.brandSecondary, colors.brandPrimary]}
                  style={StyleSheet.absoluteFill}
                />
                <Text style={local.tourNextText}>
                  {last ? "Let's go" : "Next"}
                </Text>
                <Feather
                  name={last ? "check" : "arrow-right"}
                  size={16}
                  color="#fff"
                />
              </Squish>
            </View>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────

function stylesFor(colors: ThemeColors) {
  return StyleSheet.create({
    container: { flex: 1 },
    frame: { flex: 1, alignItems: "center" },
    column: { flex: 1, width: "100%" },

    top: { paddingHorizontal: SIDE, paddingTop: 10, paddingBottom: 10, gap: 8 },
    topShort: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingTop: 4,
      paddingBottom: 6,
    },
    pageTitleShort: {
      color: colors.onSurface,
      fontSize: 22,
      fontWeight: "800",
      letterSpacing: -0.6,
    },
    titleRow: { flexDirection: "row", alignItems: "flex-end" },
    eyebrow: {
      color: colors.brandPrimary,
      fontSize: 11,
      fontWeight: "800",
      letterSpacing: 2,
      marginBottom: 2,
    },
    pageTitle: {
      color: colors.onSurface,
      fontSize: 28,
      fontWeight: "800",
      letterSpacing: -0.8,
    },
    lede: {
      color: colors.onSurfaceSecondary,
      fontSize: 14,
      lineHeight: 19,
      marginTop: -2,
      marginBottom: 4,
    },
    helpBtn: {
      width: 40,
      height: 40,
      borderRadius: 20,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.brandTertiary,
    },

    shortRow: {
      paddingHorizontal: SIDE,
      gap: 10,
      paddingTop: 14,
      paddingBottom: 6,
    },


    stickyBar: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      shadowColor: "#2B1B14",
      shadowOpacity: 0.08,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 4 },
      elevation: 3,
      zIndex: 2,
    },
    section: {
      height: SECTION_H,
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingLeft: SIDE + 2,
      paddingRight: SIDE + 14,
      paddingTop: 8,
    },
    sectionIcon: {
      width: 26,
      height: 26,
      borderRadius: 9,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.brandTertiary,
    },
    sectionText: {
      color: colors.onSurface,
      fontSize: 16,
      fontWeight: "800",
      letterSpacing: -0.2,
      flexShrink: 1,
    },
    sectionCountPill: {
      minWidth: 22,
      height: 20,
      borderRadius: 10,
      paddingHorizontal: 6,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surfaceTertiary,
    },
    sectionLine: {
      flex: 1,
      height: StyleSheet.hairlineWidth,
      backgroundColor: colors.borderStrong,
    },
    sectionCount: { color: colors.onSurfaceSecondary, fontSize: 11, fontWeight: "800" },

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
      backgroundColor: colors.brandTertiary,
    },
    upsellIcon: {
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: CARD_BG,
    },
    upsellTitle: { color: colors.onSurface, fontSize: 14, fontWeight: "800" },
    upsellHint: {
      color: colors.onSurfaceSecondary,
      fontSize: 12,
      lineHeight: 16,
      marginTop: 2,
    },

    centered: {
      alignItems: "center",
      justifyContent: "center",
      paddingTop: 80,
      paddingHorizontal: 32,
      gap: 10,
    },
    centeredText: {
      color: colors.muted,
      fontSize: 14,
      textAlign: "center",
      lineHeight: 20,
    },
    ghostBtn: {
      marginTop: 6,
      minWidth: 120,
      height: 40,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 18,
      borderRadius: 20,
      borderWidth: 1.5,
      borderColor: colors.brandPrimary,
    },
    ghostBtnText: {
      color: colors.brandPrimary,
      fontSize: 14,
      fontWeight: "800",
    },

    importTile: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      marginHorizontal: SIDE,
      marginTop: 4,
      padding: 14,
      borderRadius: 18,
      borderWidth: 1.5,
      borderStyle: "dashed",
      borderColor: colors.brandPrimary,
      backgroundColor: colors.brandTertiary,
    },
    importIcon: {
      width: 40,
      height: 40,
      borderRadius: 13,
      alignItems: "center",
      justifyContent: "center",
    },
    importTitle: { color: colors.onSurface, fontSize: 15, fontWeight: "800" },
    importHint: { color: colors.onBrandTertiary, fontSize: 12, marginTop: 2 },
    linkPill: {
      paddingHorizontal: 10,
      height: 26,
      borderRadius: 13,
      justifyContent: "center",
      borderWidth: 1,
      borderColor: colors.brandPrimary,
    },
    linkPillText: {
      color: colors.brandPrimary,
      fontSize: 12,
      fontWeight: "800",
    },
    dangerPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingHorizontal: 10,
      height: 26,
      borderRadius: 13,
      backgroundColor: colors.error,
    },
    dangerPillText: { color: "#fff", fontSize: 12, fontWeight: "800" },
    emptyMine: {
      alignItems: "center",
      paddingHorizontal: 36,
      paddingTop: 24,
      gap: 8,
    },
    emptyMineIcon: {
      width: 52,
      height: 52,
      borderRadius: 26,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.brandTertiary,
    },
    emptyMineTitle: {
      color: colors.onSurface,
      fontSize: 16,
      fontWeight: "800",
    },
    emptyMineText: {
      color: colors.muted,
      fontSize: 13,
      lineHeight: 19,
      textAlign: "center",
    },
    footNote: {
      color: colors.muted,
      fontSize: 12,
      lineHeight: 17,
      paddingHorizontal: SIDE + 4,
      paddingTop: 10,
    },

    paperIntro: {
      flexDirection: "row",
      gap: 10,
      marginHorizontal: SIDE,
      marginTop: 4,
      padding: 14,
      borderRadius: 16,
      backgroundColor: colors.brandTertiary,
    },
    paperIntroText: {
      flex: 1,
      color: colors.onBrandTertiary,
      fontSize: 13,
      lineHeight: 18,
    },
    paperGrid: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 10,
      paddingHorizontal: SIDE,
      paddingTop: 14,
    },

    dockWrap: {
      position: "absolute",
      left: 0,
      right: 0,
      bottom: 8,
      alignItems: "center",
    },
    dock: {
      height: DOCK_H,
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingLeft: 16,
      paddingRight: 8,
      borderRadius: 24,
      backgroundColor: INK,
      shadowColor: "#000",
      shadowOpacity: 0.25,
      shadowRadius: 16,
      shadowOffset: { width: 0, height: 8 },
      elevation: 10,
    },
    dockGrip: {
      position: "absolute",
      top: 5,
      alignSelf: "center",
      left: "50%",
      marginLeft: -14,
      width: 28,
      height: 3,
      borderRadius: 2,
      backgroundColor: "rgba(255,255,255,0.22)",
    },
    dockIcon: {
      width: 44,
      height: 44,
      borderRadius: 14,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: "rgba(255,255,255,0.1)",
    },
    dockInfo: { flex: 1, minWidth: 0 },
    dockLabel: {
      color: "#FDBA74",
      fontSize: 9,
      fontWeight: "800",
      letterSpacing: 1.4,
    },
    dockTitle: { color: "#fff", fontSize: 15, fontWeight: "800", marginTop: 1 },
    dockMeta: { color: "rgba(255,255,255,0.6)", fontSize: 11, marginTop: 1 },
    goBtn: {
      height: 52,
      paddingHorizontal: 14,
      borderRadius: 18,
      overflow: "hidden",
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      minWidth: 0,
    },
    goText: { color: "#fff", fontSize: 15, fontWeight: "800" },

    busyOverlay: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      backgroundColor: "rgba(0,0,0,0.3)",
      alignItems: "center",
      justifyContent: "center",
    },
    busyCard: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingHorizontal: 22,
      paddingVertical: 16,
      borderRadius: 20,
      backgroundColor: CARD_BG,
      ...SHADOW,
    },
    busyText: { color: colors.onSurface, fontSize: 15, fontWeight: "700" },
  });
}

const local = StyleSheet.create({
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
  segItem: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingHorizontal: 2,
  },
  segText: { fontSize: 13, fontWeight: "700", flexShrink: 1 },
  segCount: {
    minWidth: 20,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 5,
    alignItems: "center",
    justifyContent: "center",
  },
  segCountText: { fontSize: 11, fontWeight: "800" },

  // Hero
  heroWrap: { marginHorizontal: SIDE, marginRight: SIDE + 10, marginTop: 4 },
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
  heroGloss: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: "50%" as any,
  },
  heroTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 10,
    gap: 8,
  },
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
  heroBadgeText: {
    color: "#fff",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1.2,
  },
  heroChange: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    height: 30,
    paddingHorizontal: 12,
    borderRadius: 15,
    backgroundColor: "rgba(0,0,0,0.18)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.35)",
  },
  heroChangeText: { color: "#fff", fontSize: 12, fontWeight: "800" },
  paper: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: CARD_BG,
    borderRadius: 16,
    padding: 12,
  },
  paperIcon: {
    width: 44,
    height: 44,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  paperTitle: {
    color: INK,
    fontSize: 18,
    fontWeight: "800",
    letterSpacing: -0.3,
  },
  paperMeta: { color: "#78716C", fontSize: 12, marginTop: 2 },
  paperStep: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  heroChips: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: 6,
    marginTop: 10,
  },
  heroChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 11,
    height: 40,
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.18)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.25)",
    width: "49%",
  },
  heroChipLabel: {
    color: "rgba(255,255,255,0.75)",
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 0.8,
  },
  heroChipValue: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "800",
    marginTop: 1,
  },

  // Shortcut tiles
  short: {
    width: 128,
    padding: 12,
    borderRadius: 18,
    borderWidth: 1,
    gap: 2,
    ...SHADOW,
  },
  shortIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 6,
  },
  shortTitle: { fontSize: 14, fontWeight: "800" },
  shortHint: { fontSize: 11 },

  // Template cards
  cardSlot: {
    height: TPL_H,
    paddingHorizontal: SIDE,
    paddingRight: SIDE + 10,
    paddingBottom: 10,
  },
  cardSlotFree: { paddingHorizontal: SIDE, paddingBottom: 10 },
  card: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 12,
    borderRadius: 18,
    borderWidth: 1,
    backgroundColor: CARD_BG,
    ...SHADOW,
  },
  cardFree: { paddingVertical: 12 },
  cardOn: { borderWidth: 2, backgroundColor: "#FFF7ED" },
  cardIcon: {
    width: 44,
    height: 44,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  letter: {
    position: "absolute",
    top: -5,
    left: -5,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 3,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: INK,
    borderWidth: 2,
    borderColor: CARD_BG,
  },
  letterText: { color: "#fff", fontSize: 9, fontWeight: "800", lineHeight: 11 },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  cardName: { color: INK, fontSize: 15, fontWeight: "800", flexShrink: 1 },
  cardDesc: { fontSize: 12.5, lineHeight: 17, marginTop: 2 },
  tag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 6,
    height: 18,
    borderRadius: 9,
    borderWidth: 1,
  },
  tagText: { fontSize: 9, fontWeight: "800", letterSpacing: 0.8 },
  landMini: { width: 11, height: 7, borderRadius: 1.5, borderWidth: 1.2 },
  radio: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  check: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },

  // Paper tiles
  ppCard: {
    flexDirection: "row",
    gap: 14,
    marginHorizontal: SIDE,
    marginTop: 4,
    padding: 12,
    borderRadius: 20,
    borderWidth: 1,
    backgroundColor: CARD_BG,
    ...SHADOW,
  },
  ppPage: {
    width: PREVIEW_W,
    height: PREVIEW_H,
    borderRadius: 6,
    overflow: "hidden",
    backgroundColor: "#fff",
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.08)",
  },
  ppLoading: { flex: 1, alignItems: "center", justifyContent: "center" },
  ppPlain: { flex: 1, paddingHorizontal: 12, paddingTop: 18, gap: 5 },
  ppLine: { height: 3, borderRadius: 2, backgroundColor: "rgba(0,0,0,0.13)" },
  ppEyebrow: { fontSize: 10, fontWeight: "800", letterSpacing: 1.2 },
  ppBody: { color: "#57534E", fontSize: 12.5, lineHeight: 17, marginTop: 3 },
  ppNow: {
    marginTop: 8,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  ppNowLabel: { fontSize: 9, fontWeight: "800", letterSpacing: 1 },
  ppName: { color: INK, fontSize: 15, fontWeight: "800", marginTop: 2 },
  ppBlurb: { color: "#78716C", fontSize: 11.5, lineHeight: 15, marginTop: 1 },
  ppClear: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 8,
    alignSelf: "flex-start",
  },
  ppClearText: { fontSize: 12.5, fontWeight: "800" },
  paperTile: {
    width: 104,
    height: 104,
    padding: 10,
    justifyContent: "space-between",
    borderRadius: 18,
    borderWidth: 1,
    backgroundColor: CARD_BG,
    ...SHADOW,
  },
  paperTileIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  paperTileName: {
    color: INK,
    fontSize: 12.5,
    fontWeight: "800",
    lineHeight: 16,
  },
  paperTick: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },

  // Tour
  tourBackdrop: {
    flex: 1,
    backgroundColor: "rgba(28,25,23,0.55)",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  tourCard: {
    width: "100%",
    maxWidth: 400,
    borderRadius: 28,
    backgroundColor: CARD_BG,
    overflow: "hidden",
    shadowColor: "#000",
    shadowOpacity: 0.3,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    elevation: 16,
  },
  tourArt: {
    height: 130,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  tourArtIcon: {
    width: 66,
    height: 66,
    borderRadius: 33,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: CARD_BG,
  },
  tourStep: {
    position: "absolute",
    top: 14,
    left: 14,
    paddingHorizontal: 10,
    height: 24,
    borderRadius: 12,
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.22)",
  },
  tourStepText: {
    color: "#fff",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.2,
  },
  tourBody: { padding: 22, paddingTop: 18 },
  tourTitle: {
    color: INK,
    fontSize: 22,
    fontWeight: "800",
    letterSpacing: -0.4,
  },
  tourText: {
    color: "#57534E",
    fontSize: 15,
    lineHeight: 22,
    marginTop: 8,
    minHeight: 88,
  },
  tourDots: { flexDirection: "row", gap: 6, marginTop: 16 },
  tourDot: { height: 8, borderRadius: 4 },
  tourBtns: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 18,
  },
  tourSkip: { flex: 1, height: 46, justifyContent: "center" },
  tourSkipText: { fontSize: 15, fontWeight: "700" },
  tourBack: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  tourNext: {
    height: 46,
    paddingHorizontal: 22,
    borderRadius: 23,
    overflow: "hidden",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  tourNextText: { color: "#fff", fontSize: 15, fontWeight: "800" },
});
