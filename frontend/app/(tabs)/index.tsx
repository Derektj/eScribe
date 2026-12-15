// Drive — the launch screen. Pick a template from the ones in your
// current version, optionally add a cover / monogram paper / your own
// imported file, then hit Go to open a fresh document in the editor.
//
// Dec 2026 redesign:
//   • Templates are clean cards (icon, name, description, one tidy row
//     of tags) with a category filter, instead of a dense list.
//   • A sticky "Go" dock always shows what you're about to launch.
//   • Rotating the phone gives a two-column layout that respects the
//     notch, and portrait comes back after landscape-only templates.
//   • Import shows a "Reading your file…" state right away and a clear
//     sheet to open as a new document or save as a template.
//   • Launching is faster: the picked template is fetched ahead of
//     time, cover + motif load in parallel, and the editor opens on
//     the document we just created instead of downloading it again.

import Feather from "@react-native-vector-icons/feather";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useFocusEffect, useRouter } from "expo-router";
import { memo, useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppHeader } from "@/src/components/app-header";
import { api, isServerUnreachable, type DocumentFull } from "@/src/lib/api";
import { useBackground } from "@/src/lib/background";
import { customiseCoverHtml } from "@/src/lib/cover-customize";
import { scaleHtmlByDensity } from "@/src/lib/density-scale";
import { combineCoverAndBody } from "@/src/lib/cover-frame";
import { tierRank, tierVersion, useEntitlements } from "@/src/lib/entitlements";
import { TIER_INFO, type Tier } from "@/src/lib/iap";
import { useT } from "@/src/i18n";
import {
  deleteUserTemplate,
  listUserTemplates,
  pickAndParseImportableFile,
  saveDocAsUserTemplate,
  subscribeUserTemplates,
  type PickedDocument,
  type UserTemplate,
} from "@/src/lib/user-templates";
import { useWriterPrefs } from "@/src/lib/writer-prefs";
import {
  promptRotateForLandscape,
  useRestorePortraitOnFocus,
  withOrientationMarker,
} from "@/src/lib/orientation";
import { makeStyles, spacing, TIER_PALETTES, useTheme } from "@/src/theme";
import { AppFlatList as FlatList } from "@/src/components/app-flat-list";

// Templates and their HTML only change when the backend is redeployed,
// so there's no need to re-download them on every visit.
const TEMPLATE_STALE_MS = 30 * 60 * 1000;
const templateQuery = (id: string) => ({
  queryKey: ["template", id],
  queryFn: () => api.getTemplate(id),
  staleTime: TEMPLATE_STALE_MS,
});

type TemplateItem = NonNullable<
  Awaited<ReturnType<typeof api.listTemplates>>
>[number];

type ImportedFile = { ok: true } & PickedDocument;

const SHEET_CLOSE_MS = 350;
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export default function HomeScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const qc = useQueryClient();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const { bg } = useBackground();
  const ent = useEntitlements();
  const prefs = useWriterPrefs();
  const t = useT();
  const [busy, setBusy] = useState(false);
  // Full-screen "working on it" overlay text. null = hidden.
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  const [imported, setImported] = useState<ImportedFile | null>(null);
  const [category, setCategory] = useState<string>("all");
  const [userTemplates, setUserTemplates] = useState<UserTemplate[]>([]);
  // Bulk-delete state. `selectionMode` toggles checkbox UI; `selectedIds`
  // tracks which user templates are flagged for deletion. Any time the
  // mode is turned off we clear the set so re-entering starts fresh.
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Landscape-only templates rotate the phone; bring portrait back as
  // soon as the writer returns here.
  useRestorePortraitOnFocus();

  const isLandscape = width > height;
  // Two columns once there's room (landscape phones, tablets).
  const numColumns = width >= 700 ? 2 : 1;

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

  const bulkDeleteUserTemplates = useCallback(() => {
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
            // Delete sequentially — AsyncStorage write-after-write is
            // cheap and keeps the subscriber emitter firing cleanly.
            for (const id of ids) {
              try {
                await deleteUserTemplate(id);
              } catch {
                // Swallow — the subscriber refresh below will reconcile
                // any partially-failed state.
              }
              // If the currently-selected template was deleted, drop
              // it back to freestyle so the Go button doesn't spin
              // forever on a dead reference.
              if (prefs.templateId === `user:${id}`) {
                prefs.setTemplateId("freestyle");
              }
            }
            exitSelectionMode();
          },
        },
      ],
    );
  }, [selectedIds, prefs, exitSelectionMode, t]);

  // Open the full-page /versions picker any time the writer wants to
  // compare tiers or upgrade — from the header pill, the parked-tier
  // hint below the list, or the import-file gate above.
  const openVersions = useCallback(() => {
    router.push("/versions?firstRun=0" as any);
  }, [router]);

  // Watch the local user-templates store so a fresh save on the
  // editor screen immediately shows up in the "My Templates" strip.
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
      // Also refresh on tab focus in case a save happened via a
      // path that didn't route through the subscribe emitter (e.g.,
      // a future cloud-sync merge).
      void listUserTemplates().then(setUserTemplates);
    }, []),
  );

  const {
    data: templates,
    isLoading,
    isError,
    error: templatesError,
    refetch: refetchTemplates,
    isRefetching,
  } = useQuery({
    queryKey: ["templates"],
    queryFn: () => api.listTemplates(),
    staleTime: TEMPLATE_STALE_MS,
  });

  // Fetch the picked template / cover / motif in the background as soon
  // as they're chosen, so tapping Go doesn't wait on the network.
  useEffect(() => {
    const ids = [prefs.templateId, prefs.coverOptionId, prefs.monogramPaperId];
    for (const id of ids) {
      if (
        id &&
        id !== "blank" &&
        !id.startsWith("user:") &&
        !id.startsWith("coverart_")
      ) {
        void qc.prefetchQuery(templateQuery(id));
      }
    }
  }, [qc, prefs.templateId, prefs.coverOptionId, prefs.monogramPaperId]);

  // Show ONLY the templates available at the user's current tier.
  // Covers now live in the dedicated Cover Options tab (badge "C") so
  // they don't clutter this list — writers still stack a cover on top
  // of the picked template through that tab. Monogram papers are
  // their own thing (see `monogramPapers` below) and shown in a
  // separate section at the bottom of the list.
  const availableTemplates = useMemo(
    () =>
      (templates ?? []).filter((t) => {
        const tp = (t.type ?? "").toLowerCase();
        return (
          tp !== "cover" &&
          tp !== "monogram_paper" &&
          tierRank(t.min_tier as Tier) <= tierRank(ent.effectiveTier)
        );
      }),
    [templates, ent.effectiveTier],
  );

  // Stable a, b, c… letters, based on the full list so they don't
  // shuffle when a category filter is applied.
  const letterFor = useMemo(() => {
    const m = new Map<string, string>();
    availableTemplates.forEach((tpl, i) => {
      m.set(tpl.id, String.fromCharCode(97 + (i % 26)));
    });
    return m;
  }, [availableTemplates]);

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const tpl of availableTemplates) {
      const c = tpl.category || "Other";
      counts.set(c, (counts.get(c) ?? 0) + 1);
    }
    return Array.from(counts.entries()).map(([name, count]) => ({ name, count }));
  }, [availableTemplates]);

  // A filter that no longer exists (e.g. after switching to a lower
  // version) quietly falls back to "All".
  const activeCategory = categories.some((c) => c.name === category)
    ? category
    : "all";

  const visibleTemplates = useMemo(
    () =>
      activeCategory === "all"
        ? availableTemplates
        : availableTemplates.filter((tpl) => (tpl.category || "Other") === activeCategory),
    [availableTemplates, activeCategory],
  );

  // Monogram paper motifs (new in Feb 2026). These are decoration-only
  // layers writers can stack UNDER any template via the editor's
  // "Monogram Paper" rail. Listed here so writers see what's included
  // in their tier at a glance.
  const monogramPapers = useMemo(
    () =>
      (templates ?? []).filter(
        (t) =>
          (t.type ?? "").toLowerCase() === "monogram_paper" &&
          tierRank(t.min_tier as Tier) <= tierRank(ent.effectiveTier),
      ),
    [templates, ent.effectiveTier],
  );

  const parkedCount = useMemo(
    () =>
      (templates ?? []).filter((t) => {
        const tp = (t.type ?? "").toLowerCase();
        return (
          tp !== "cover" &&
          tp !== "monogram_paper" &&
          tierRank(t.min_tier as Tier) > tierRank(ent.effectiveTier)
        );
      }).length,
    [templates, ent.effectiveTier],
  );

  const coverOption = useMemo(
    () => (templates ?? []).find((t) => t.id === prefs.coverOptionId),
    [templates, prefs.coverOptionId],
  );
  const isCoverArt = prefs.coverOptionId?.startsWith("coverart_");
  const coverLabel = coverOption?.name ?? (isCoverArt ? "Photo cover" : "");
  // Hero palette — repaints the Drive hero in the owned tier's accents
  // so writers get an instant visual cue. Blueprint = orange, Author =
  // chocolate, Studio = navy, Carpet = burgundy. Driven by the
  // effective tier (so an active trial shows the trial tier's palette
  // too, which matches the intent of a trial preview).
  const tierPalette = TIER_PALETTES[ent.effectiveTier];

  // One-time migration: if the persisted templateId points at a cover
  // (older sessions used to allow this), silently promote it to the
  // Cover Option slot and reset the template to freestyle so Drive
  // stays consistent with the tab split.
  useEffect(() => {
    if (!templates?.length) return;
    const tpl = templates.find((t) => t.id === prefs.templateId);
    if (tpl && (tpl.type ?? "").toLowerCase() === "cover") {
      if (!prefs.coverOptionId) prefs.setCoverOptionId(tpl.id);
      prefs.setTemplateId("freestyle");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [templates]);

  // Open the editor on a document we just created. Seeding the cache
  // means the editor shows it instantly instead of downloading the
  // same document straight back from the server.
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
      // When set, we'll auto-prompt the writer to rotate after the doc is
      // created and the editor opens. Only set for landscape templates.
      let orientationName: string | null = null;

      const wantsBody = !!prefs.templateId && prefs.templateId !== "blank";
      const wantsCover = !!prefs.coverOptionId;
      const wantsMono =
        !!prefs.monogramPaperId && prefs.monogramPaperId !== prefs.coverOptionId;

      // Fetch body, cover and motif side by side (usually instant,
      // thanks to the prefetch above) instead of one after another.
      const safeFetch = (id: string) =>
        qc.fetchQuery(templateQuery(id)).catch(() => null);
      const [bodyTpl, coverTpl, monoTpl] = await Promise.all([
        wantsBody && !prefs.templateId.startsWith("user:")
          ? safeFetch(prefs.templateId)
          : Promise.resolve(null),
        wantsCover && !prefs.coverOptionId.startsWith("coverart_")
          ? safeFetch(prefs.coverOptionId)
          : Promise.resolve(null),
        wantsMono ? safeFetch(prefs.monogramPaperId) : Promise.resolve(null),
      ]);

      if (wantsBody) {
        // User templates are device-local and prefixed with "user:"
        // in the writer-prefs store. Everything else is a backend
        // template pulled by id.
        if (prefs.templateId.startsWith("user:")) {
          const id = prefs.templateId.slice(5);
          const tpl = userTemplates.find((t) => t.id === id);
          if (tpl) {
            html = tpl.html;
            title = tpl.name;
          }
        } else if (bodyTpl) {
          html = bodyTpl.html;
          title = bodyTpl.name;
          tplIdUsed = bodyTpl.id;
          // If the template declares a landscape layout, brand the doc
          // HTML with a persistent orientation marker so the editor and
          // future export/print flows can honour it. We remember the
          // template name too so the post-create prompt can be
          // contextual.
          if (bodyTpl.orientation === "landscape") {
            html = withOrientationMarker(html, "landscape");
            orientationName = bodyTpl.name;
          }
        }
        // A failed fetch falls through to a blank doc.
      }

      // Prepend the customised Cover Option (if any) so the writer's
      // freshly launched document starts with their picked cover page,
      // followed by the template body (or a blank page for freestyle).
      // A "coverart_" id means it's a photo-driven Cover Art Studio
      // creation — its HTML lives entirely inside coverConfig.overrides
      // under __coverart_html__.
      if (wantsCover && prefs.coverOptionId !== tplIdUsed) {
        try {
          if (prefs.coverOptionId.startsWith("coverart_")) {
            const inlineHtml =
              prefs.coverConfig?.overrides?.["__coverart_html__"] ?? "";
            if (inlineHtml) {
              html = inlineHtml + html;
              if (!wantsBody) {
                title =
                  prefs.coverConfig.overrides["[Book Title]"] || "Photo cover";
              }
            }
          } else if (coverTpl) {
            const covered = customiseCoverHtml(coverTpl.html, prefs.coverConfig);
            html = combineCoverAndBody(prefs.coverOptionId, covered, html);
            if (!wantsBody) title = coverTpl.name;
          }
        } catch {
          // Cover assembly failed — proceed with plain template body.
        }
      }

      // Monogram paper motif. Slot it in between the cover and the
      // body. Same `min-height:100vh` taming trick as the cover path so
      // the editor shows the motif without hiding the typing surface
      // behind a viewport-tall wall of empty paper.
      if (
        wantsMono &&
        monoTpl &&
        prefs.monogramPaperId !== tplIdUsed &&
        monoTpl.html &&
        monoTpl.html.trim() !== ""
      ) {
        const tamedMono = monoTpl.html.replace(
          /min-height\s*:\s*100vh/gi,
          "min-height:820px",
        );
        // Place the motif AFTER the cover (if any) and BEFORE the body:
        // cover → motif → paper to type on.
        const lastDivider = html.lastIndexOf("</section>");
        if (lastDivider >= 0 && prefs.coverOptionId) {
          const after = lastDivider + "</section>".length;
          html = html.slice(0, after) + tamedMono + html.slice(after);
        } else {
          html = tamedMono + html;
        }
      }

      const contentText = html
        ? html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()
        : "";
      // Apply the writer's density scale (Compact / Comfortable / Roomy)
      // uniformly across every font-size in the template HTML so the
      // designer-set hierarchy is preserved while the whole ramp
      // stretches or shrinks.
      const scaledHtml = scaleHtmlByDensity(html, prefs.density);
      const doc = await api.createDocument({
        title,
        content_html: scaledHtml,
        content_text: contentText,
        font_family: prefs.fontFamily,
        font_size: prefs.fontSize,
      });
      return { doc, orientationName };
    },
    onSuccess: async ({ doc, orientationName }) => {
      setBusyMsg(null);
      // For landscape templates, prompt once BEFORE navigating so the
      // editor screen opens in the writer's chosen orientation.
      if (orientationName) {
        await promptRotateForLandscape(orientationName);
      }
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
    const allowDocx = ent.has("docx_import");
    const r = await pickAndParseImportableFile({
      allowDocx,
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
    setImported(r);
  }, [ent, openVersions]);

  const saveImportAsTemplate = useCallback(
    async (file: ImportedFile) => {
      try {
        const tpl = await saveDocAsUserTemplate({
          name: file.name,
          description: "Imported from " + file.originalName,
          html: file.html,
        });
        // Select it right away so Go launches it.
        prefs.setTemplateId(`user:${tpl.id}`);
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
    },
    [prefs, t],
  );

  const openImportAsDocument = useCallback(
    async (file: ImportedFile) => {
      setBusyMsg("Creating your document…");
      try {
        const doc = await api.createDocument({
          title: file.name,
          content_html: file.html,
          content_text: file.text,
          font_family: prefs.fontFamily,
          font_size: prefs.fontSize,
        });
        setBusyMsg(null);
        openCreatedDoc(doc);
      } catch (e: any) {
        setBusyMsg(null);
        // Don't lose the writer's file: offer to keep it on the device
        // as a template, which works even when the server is down.
        Alert.alert(
          isServerUnreachable(e) ? "Server not reachable" : "Couldn't open",
          `${e?.message ?? "Failed to create the document."}\n\nYou can keep the file on this phone as a template and open it later.`,
          [
            { text: "Cancel", style: "cancel" },
            {
              text: t("home.alerts.saveAsTemplateBtn"),
              onPress: () => void saveImportAsTemplate(file),
            },
            { text: "Try again", onPress: () => void openImportAsDocument(file) },
          ],
        );
      }
    },
    [openCreatedDoc, prefs.fontFamily, prefs.fontSize, saveImportAsTemplate, t],
  );

  const selectedTpl = (templates ?? []).find((t) => t.id === prefs.templateId);
  const selectedUserTpl = prefs.templateId.startsWith("user:")
    ? userTemplates.find((u) => `user:${u.id}` === prefs.templateId)
    : undefined;
  // For the recap + Go dock: resolve the chosen cover's display name
  // and the template's display name so writers can see the exact
  // composition that tapping Go will launch. Cover Art Studio photo
  // covers use a custom id that isn't in the templates list, so we
  // fall back to the config's [Book Title] override or a generic
  // "Photo cover" label.
  const selectedCover = coverOption;
  const coverDisplayName = selectedCover
    ? selectedCover.name
    : prefs.coverOptionId.startsWith("coverart_")
    ? prefs.coverConfig?.overrides?.["[Book Title]"] || "Photo cover"
    : "";
  const templateDisplayName = selectedTpl
    ? selectedTpl.name
    : selectedUserTpl
    ? selectedUserTpl.name
    : !prefs.templateId || prefs.templateId === "blank" || prefs.templateId === "freestyle"
    ? "Freestyle"
    : "";
  const densityLabel =
    prefs.density.charAt(0).toUpperCase() + prefs.density.slice(1);

  const sidePad = {
    paddingLeft: insets.left,
    paddingRight: insets.right,
  };
  const DOCK_SPACE = 104;
  const DOCK_SPACE_COMPACT = 72;
  // Phones on their side have very little height: tighten the hero
  // and slim the Go dock so the templates stay visible.
  const compact = isLandscape && height < 560;

  const renderTemplate = ({ item }: { item: TemplateItem }) => (
    <TemplateCard
      item={item}
      letter={letterFor.get(item.id) ?? ""}
      selected={prefs.templateId === item.id}
      owned={tierRank(ent.tier) >= tierRank(item.min_tier as Tier)}
      inGrid={numColumns > 1}
      onPick={prefs.setTemplateId}
      ownedLabel={t("home.ownedMini")}
      landscapeLabel={t("home.landscape")}
    />
  );

  const header = (
    <View>
      {/* Hero — painted in the active version's colours (orange for
          Blueprint, chocolate for Author, navy for Studio, burgundy
          for Carpet) so writers always know which version they're in. */}
      <View
        style={[
          styles.hero,
          compact && styles.heroCompact,
          { backgroundColor: tierPalette.brandPrimary },
        ]}
      >
        <View style={styles.heroTopRow}>
          <View style={styles.heroTierBadge}>
            <Feather name="layers" size={11} color={tierPalette.brandPrimary} />
            <Text style={[styles.heroTierBadgeText, { color: tierPalette.brandPrimary }]}>
              {`V${tierVersion(ent.effectiveTier).replace(/[Vv]/, "")} · ${TIER_INFO[ent.effectiveTier].name}`}
            </Text>
          </View>
          <Text style={styles.heroEyebrow} numberOfLines={2}>
            {t("home.heroEyebrow", { tier: TIER_INFO[ent.effectiveTier].name.toUpperCase() })}
          </Text>
        </View>
        <Text style={[styles.heroTitle, compact && styles.heroTitleCompact]}>
          {t("home.heroTitle")}
        </Text>
        <Text style={styles.heroSubtitle}>
          {availableTemplates.length === 1
            ? t("home.heroSubtitleOne", { count: availableTemplates.length })
            : t("home.heroSubtitle", { count: availableTemplates.length })}
        </Text>

        <View style={[styles.heroPillRow, compact && styles.heroPillRowCompact]}>
          <TouchableOpacity
            style={styles.heroPillLight}
            onPress={openVersions}
            testID="home-versions-pill"
            accessibilityLabel="Open the full-page versions picker"
          >
            <Feather name="layers" size={13} color={tierPalette.brandPrimary} />
            <Text style={[styles.heroPillLightText, { color: tierPalette.brandPrimary }]}>
              {t("home.versionsPill", { tier: TIER_INFO[ent.effectiveTier].name })}
            </Text>
            <Feather name="chevron-right" size={13} color={tierPalette.brandPrimary} />
          </TouchableOpacity>
          {coverOption || isCoverArt ? (
            <TouchableOpacity
              style={styles.heroPillGhost}
              onPress={() => router.push("/(tabs)/cover-options" as any)}
              testID="home-cover-pill"
            >
              <Feather name="bookmark" size={13} color="#FFFFFF" />
              <Text style={styles.heroPillGhostText} numberOfLines={1}>
                {t("home.coverPill", { label: coverLabel })}
              </Text>
              <Feather name="edit-2" size={12} color="#FFFFFF" />
            </TouchableOpacity>
          ) : null}
          {/* SALIHUB pill — pocket of doodle games for the gaps between
              paragraphs. Opens the carousel screen; the carousel itself
              handles tier gating per-game. */}
          <TouchableOpacity
            style={styles.salihubPill}
            onPress={() => router.push("/salihub" as any)}
            testID="home-salihub-pill"
            accessibilityLabel="Open SALIHUB — the downtime games carousel"
          >
            <Feather name="target" size={13} color="#FFFFFF" />
            <Text style={styles.salihubPillText}>SALIHUB</Text>
            <Feather name="chevron-right" size={13} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
      </View>

      {/* Author+: import + user-saved templates. Always shown when the
          writer is entitled so Import is discoverable — even before
          they've saved anything. */}
      {ent.has("user_templates") ? (
        <View style={styles.userTplBlock} testID="home-user-templates">
          <TouchableOpacity
            onPress={handleImportFile}
            style={styles.importTile}
            testID="home-import-pill"
            accessibilityLabel="Import a file as template or new document"
            activeOpacity={0.85}
          >
            <View style={styles.importIcon}>
              <Feather name="upload" size={18} color={colors.onBrandPrimary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.importTitle}>Import a file</Text>
              <Text style={styles.importHint} numberOfLines={1}>
                {ent.has("docx_import") ? t("home.importDocx") : t("home.importBasic")}
              </Text>
            </View>
            <Feather name="plus-circle" size={20} color={colors.brandPrimary} />
          </TouchableOpacity>

          <View style={styles.userTplHead}>
            <Feather name="bookmark" size={12} color={colors.brandPrimary} />
            <Text style={styles.userTplHeadText}>
              {t("home.myTemplatesHead", { count: userTemplates.length })}
            </Text>
            <View style={{ flex: 1 }} />
            {selectionMode ? (
              <>
                {selectedIds.size > 0 ? (
                  <TouchableOpacity
                    onPress={bulkDeleteUserTemplates}
                    style={styles.userTplBulkDelete}
                    testID="home-user-templates-bulk-delete"
                    accessibilityLabel={`Delete ${selectedIds.size} selected`}
                  >
                    <Feather name="trash-2" size={11} color={colors.onBrandPrimary} />
                    <Text style={styles.userTplBulkDeleteText}>
                      {t("home.deleteCount", { count: selectedIds.size })}
                    </Text>
                  </TouchableOpacity>
                ) : null}
                <TouchableOpacity
                  onPress={exitSelectionMode}
                  style={styles.userTplSelectBtn}
                  testID="home-user-templates-cancel-select"
                >
                  <Text style={styles.userTplSelectBtnText}>{t("common.done")}</Text>
                </TouchableOpacity>
              </>
            ) : userTemplates.length > 0 ? (
              <TouchableOpacity
                onPress={() => setSelectionMode(true)}
                style={styles.userTplSelectBtn}
                testID="home-user-templates-select"
                accessibilityLabel="Enter select mode to delete multiple templates"
              >
                <Feather name="check-square" size={11} color={colors.brandPrimary} />
                <Text style={styles.userTplSelectBtnText}>{t("home.selectBtn")}</Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {userTemplates.length === 0 ? (
            <View style={styles.userTplEmpty}>
              <Feather name="inbox" size={18} color={colors.muted} />
              <Text style={styles.userTplEmptyText}>
                {t("home.emptyUserTemplatesPrefix")}
                <Text style={{ fontWeight: "700" }}>{t("home.importWord")}</Text>
                {t("home.emptyUserTemplatesMid")}
                <Text style={{ fontWeight: "700" }}>{t("home.saveAsTemplateWord")}</Text>
                {t("home.emptyUserTemplatesSuffix")}
              </Text>
            </View>
          ) : (
            userTemplates.slice(0, 6).map((tpl) => {
              const pid = `user:${tpl.id}`;
              const selected = prefs.templateId === pid;
              const checked = selectedIds.has(tpl.id);
              return (
                <TouchableOpacity
                  key={tpl.id}
                  style={[
                    styles.userTplRow,
                    selected && !selectionMode && styles.userTplRowSelected,
                    selectionMode && checked && styles.userTplRowChecked,
                  ]}
                  onPress={() => {
                    if (selectionMode) toggleSelected(tpl.id);
                    else prefs.setTemplateId(pid);
                  }}
                  onLongPress={() => {
                    if (selectionMode) return;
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
                            if (prefs.templateId === pid) {
                              prefs.setTemplateId("freestyle");
                            }
                          },
                        },
                      ],
                    );
                  }}
                  testID={`home-user-template-${tpl.id}`}
                >
                  {selectionMode ? (
                    <View
                      style={[styles.userTplCheckbox, checked && styles.userTplCheckboxChecked]}
                      testID={`home-user-template-check-${tpl.id}`}
                    >
                      {checked ? (
                        <Feather name="check" size={11} color={colors.onBrandPrimary} />
                      ) : null}
                    </View>
                  ) : (
                    <View style={styles.userTplIcon}>
                      <Feather name="file-text" size={14} color={colors.brandPrimary} />
                    </View>
                  )}
                  <View style={{ flex: 1 }}>
                    <Text style={styles.userTplName} numberOfLines={1}>
                      {tpl.name}
                    </Text>
                    <Text style={styles.userTplHint} numberOfLines={1}>
                      {tpl.wordCount === 1
                        ? t("home.wordOne", { count: tpl.wordCount })
                        : t("home.wordMany", { count: tpl.wordCount })}
                      {" · "}
                      {tpl.category}
                    </Text>
                  </View>
                  {selectionMode ? null : (
                    <View style={[styles.radio, selected && styles.radioOn]}>
                      {selected ? (
                        <Feather name="check" size={12} color={colors.onBrandPrimary} />
                      ) : null}
                    </View>
                  )}
                </TouchableOpacity>
              );
            })
          )}
          {userTemplates.length > 0 ? (
            <Text style={styles.userTplFoot}>
              {selectionMode ? t("home.selectModeFoot") : t("home.normalModeFoot")}
            </Text>
          ) : null}
        </View>
      ) : null}

      {/* Section title + category filter */}
      <View style={styles.sectionHead}>
        <Text style={styles.sectionTitle}>Templates</Text>
        <Text style={styles.sectionCount}>
          {visibleTemplates.length} of {availableTemplates.length}
        </Text>
      </View>
      {categories.length > 1 ? (
        <FlatList
          horizontal
          data={[{ name: "all", count: availableTemplates.length }, ...categories]}
          keyExtractor={(c) => c.name}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.catRow}
          renderItem={({ item: c }) => {
            const active = activeCategory === c.name;
            return (
              <TouchableOpacity
                onPress={() => setCategory(c.name)}
                style={[styles.catChip, active && styles.catChipActive]}
                testID={`home-category-${c.name}`}
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.catChipText, active && styles.catChipTextActive]}>
                  {c.name === "all" ? "All" : c.name}
                </Text>
                <View style={[styles.catCount, active && styles.catCountActive]}>
                  <Text style={[styles.catCountText, active && styles.catCountTextActive]}>
                    {c.count}
                  </Text>
                </View>
              </TouchableOpacity>
            );
          }}
        />
      ) : null}
    </View>
  );

  const footer = (
    <View style={numColumns > 1 ? styles.footerGrid : undefined}>
      {monogramPapers.length > 0 ? (
        <View style={styles.monogramBlock} testID="home-monogram-papers">
          <View style={styles.monogramHead}>
            <Feather name="droplet" size={12} color={colors.brandPrimary} />
            <Text style={styles.monogramHeadText}>
              {monogramPapers.length === 1
                ? t("home.monogramHeadOne", { count: monogramPapers.length })
                : t("home.monogramHead", { count: monogramPapers.length })}
            </Text>
          </View>
          <Text style={styles.monogramHint}>{t("home.monogramHint")}</Text>
          <View style={styles.monogramGrid}>
            {monogramPapers.map((mp) => {
              // A chip is "picked" when its id matches
              // prefs.monogramPaperId. Tap to pick, tap again to clear.
              const picked = prefs.monogramPaperId === mp.id;
              return (
                <TouchableOpacity
                  key={mp.id}
                  style={[styles.monogramChip, picked && styles.monogramChipPicked]}
                  onPress={() => prefs.setMonogramPaperId(picked ? "" : mp.id)}
                  testID={`home-monogram-${mp.id}`}
                  accessibilityRole="button"
                  accessibilityState={{ selected: picked }}
                  accessibilityLabel={`${mp.name}${picked ? " (selected)" : ""}`}
                >
                  <View style={styles.monogramChipIcon}>
                    <Feather
                      name={(mp.icon as any) ?? "droplet"}
                      size={14}
                      color={colors.brandPrimary}
                    />
                  </View>
                  <Text
                    style={[styles.monogramChipName, picked && { color: colors.onBrandPrimary }]}
                    numberOfLines={1}
                  >
                    {mp.name}
                  </Text>
                  {picked ? (
                    <Feather
                      name="check"
                      size={12}
                      color={colors.onBrandPrimary}
                      style={styles.monogramChipCheck}
                    />
                  ) : null}
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      ) : null}

      <View style={numColumns > 1 ? styles.footerCol : undefined}>
        {/* Step 5 hint — tells the writer that after picking a cover
            (step 4) the next move is Go (step 6). "Lights up" once
            step 4 has been acknowledged, either by picking a cover or
            by tapping "No cover option" on the Covers tab. */}
        <View
          style={[styles.step5Hint, !prefs.coverStepDone && styles.step5HintDim]}
          testID="home-step5-hint"
        >
          <View style={[styles.step5Badge, !prefs.coverStepDone && styles.step5BadgeDim]}>
            <Text style={styles.step5BadgeText}>5</Text>
          </View>
          <Text style={styles.step5Text}>
            {prefs.coverStepDone ? (
              <>
                {t("home.step5Done")}
                <Text style={{ fontWeight: "800" }}>{t("home.step5Go")}</Text>
                {t("home.step5DoneSuffix")}
              </>
            ) : (
              <>{t("home.step5Pending")}</>
            )}
          </Text>
        </View>

        {/* Composition recap — exactly what tapping Go will build. */}
        <View style={styles.recapPill} testID="home-composition-recap">
          <View style={styles.recapHead}>
            <Feather name="layers" size={11} color={colors.brandPrimary} />
            <Text style={styles.recapHeadText}>Composition</Text>
          </View>
          <View style={styles.recapRow}>
            <Text style={styles.recapLabel}>Cover</Text>
            <Text
              style={[styles.recapValue, !coverDisplayName && styles.recapValueDim]}
              numberOfLines={1}
            >
              {coverDisplayName || "None — plain first page"}
            </Text>
          </View>
          <View style={styles.recapRow}>
            <Text style={styles.recapLabel}>Template</Text>
            <Text
              style={[
                styles.recapValue,
                templateDisplayName === "Freestyle" && styles.recapValueDim,
              ]}
              numberOfLines={1}
            >
              {templateDisplayName || "Freestyle"}
            </Text>
          </View>
          <View style={styles.recapRow}>
            <Text style={styles.recapLabel}>Density</Text>
            <Text style={styles.recapValue}>{densityLabel}</Text>
          </View>
        </View>

        {parkedCount > 0 ? (
          <View style={styles.footerCard} testID="home-parked-hint">
            <Feather name="archive" size={16} color={colors.brandPrimary} />
            <View style={{ flex: 1 }}>
              <Text style={styles.footerTitle}>
                {parkedCount === 1
                  ? t("home.parkedCountOne", { count: parkedCount })
                  : t("home.parkedCount", { count: parkedCount })}
              </Text>
              <Text style={styles.footerHint}>{t("home.parkedHint")}</Text>
            </View>
            <TouchableOpacity
              style={styles.footerBtn}
              onPress={openVersions}
              testID="home-parked-upgrade"
            >
              <Text style={styles.footerBtnText}>{t("home.seeVersions")}</Text>
            </TouchableOpacity>
          </View>
        ) : null}
      </View>
    </View>
  );

  return (
    <View style={[styles.container, { backgroundColor: bg, paddingTop: insets.top }]}>
      <View style={sidePad}>
        <AppHeader />
      </View>

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.brandPrimary} size="large" />
          <Text style={styles.centerText}>Loading templates…</Text>
        </View>
      ) : isError && !templates ? (
        <View style={styles.center} testID="home-templates-error">
          <View style={styles.errorIcon}>
            <Feather name="wifi-off" size={26} color={colors.brandPrimary} />
          </View>
          <Text style={styles.errorTitle}>Templates didn&apos;t load</Text>
          <Text style={styles.errorBody}>
            {(templatesError as Error)?.message ?? "Something went wrong."}
          </Text>
          <TouchableOpacity
            style={styles.errorBtn}
            onPress={() => void refetchTemplates()}
            disabled={isRefetching}
            testID="home-templates-retry"
          >
            {isRefetching ? (
              <ActivityIndicator color={colors.onBrandPrimary} />
            ) : (
              <>
                <Feather name="refresh-cw" size={14} color={colors.onBrandPrimary} />
                <Text style={styles.errorBtnText}>Try again</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      ) : (
        <>
          <FlatList
            key={`cols-${numColumns}`}
            data={visibleTemplates}
            keyExtractor={(t) => t.id}
            renderItem={renderTemplate}
            numColumns={numColumns}
            columnWrapperStyle={numColumns > 1 ? styles.gridRow : undefined}
            style={sidePad}
            // Right gutter keeps every block clear of the always-visible
            // scrollbar on the right edge.
            contentContainerStyle={{
              paddingBottom: (compact ? DOCK_SPACE_COMPACT : DOCK_SPACE) + spacing.xl,
              paddingRight: 10,
            }}
            extraData={`${prefs.templateId}-${ent.tier}-${numColumns}`}
            ListHeaderComponent={header}
            ListFooterComponent={footer}
            ListEmptyComponent={
              <View style={styles.emptyList}>
                <Text style={styles.emptyListText}>No templates in this category.</Text>
              </View>
            }
            testID="home-templates-list"
          />

          {/* Go dock — always visible, always says what you'll get. */}
          <View
            style={[
              styles.dock,
              numColumns > 1
                ? { right: spacing.lg + insets.right, width: 460 }
                : {
                    left: spacing.md + insets.left,
                    right: spacing.md + insets.right,
                  },
            ]}
            pointerEvents="box-none"
          >
            <View style={styles.dockInfo}>
              <Text style={styles.dockLabel}>READY TO LAUNCH</Text>
              <Text style={styles.dockTitle} numberOfLines={1}>
                {templateDisplayName || "Freestyle"}
              </Text>
              {compact ? null : (
              <Text style={styles.dockMeta} numberOfLines={1}>
                {(coverDisplayName ? `Cover: ${coverDisplayName}` : "No cover") +
                  ` · ${densityLabel}`}
              </Text>
              )}
            </View>
            <TouchableOpacity
              style={[styles.goBtn, compact && styles.goBtnCompact]}
              onPress={launchGo}
              disabled={busy || createDoc.isPending}
              testID="home-go-fab"
              accessibilityLabel="Go — launch editor with current template and prefs"
              activeOpacity={0.85}
            >
              {busy || createDoc.isPending ? (
                <ActivityIndicator color={colors.onBrandPrimary} />
              ) : (
                <>
                  <View style={styles.goStepBadge}>
                    <Text style={styles.goStepText}>6</Text>
                  </View>
                  <Text style={styles.goBtnText}>{t("home.goButton")}</Text>
                  <Feather name="arrow-right" size={18} color={colors.onBrandPrimary} />
                </>
              )}
            </TouchableOpacity>
          </View>
        </>
      )}

      {/* Import result sheet */}
      <Modal
        visible={!!imported}
        transparent
        animationType="slide"
        supportedOrientations={["portrait", "landscape"]}
        onRequestClose={() => setImported(null)}
      >
        <Pressable style={styles.sheetBackdrop} onPress={() => setImported(null)}>
          <Pressable
            style={[
              styles.sheet,
              { paddingBottom: insets.bottom + spacing.lg },
              numColumns > 1 && styles.sheetWide,
            ]}
            onPress={() => {}}
            testID="home-import-sheet"
          >
            <View style={styles.sheetGrip} />
            {imported ? (
              <>
                <View style={styles.sheetFileRow}>
                  <View style={styles.sheetFileIcon}>
                    <Feather name="file-text" size={22} color={colors.brandPrimary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.sheetTitle} numberOfLines={2}>
                      {imported.name}
                    </Text>
                    <Text style={styles.sheetMeta} numberOfLines={1}>
                      {importSummary(imported)}
                    </Text>
                  </View>
                </View>
                <Text style={styles.sheetQuestion}>What would you like to do with it?</Text>
                <TouchableOpacity
                  style={styles.sheetPrimary}
                  onPress={async () => {
                    const f = imported;
                    setImported(null);
                    // iOS won't present anything new while this sheet is
                    // still sliding away, so let it close first.
                    await wait(SHEET_CLOSE_MS);
                    void openImportAsDocument(f);
                  }}
                  testID="home-import-new-doc"
                  activeOpacity={0.85}
                >
                  <Feather name="edit-3" size={18} color={colors.onBrandPrimary} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.sheetPrimaryText}>Open as a new document</Text>
                    <Text style={styles.sheetPrimaryHint}>Start editing it right now</Text>
                  </View>
                  <Feather name="arrow-right" size={18} color={colors.onBrandPrimary} />
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.sheetSecondary}
                  onPress={async () => {
                    const f = imported;
                    setImported(null);
                    await wait(SHEET_CLOSE_MS);
                    void saveImportAsTemplate(f);
                  }}
                  testID="home-import-save-template"
                  activeOpacity={0.85}
                >
                  <Feather name="bookmark" size={18} color={colors.brandPrimary} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.sheetSecondaryText}>
                      {t("home.alerts.saveAsTemplateBtn")}
                    </Text>
                    <Text style={styles.sheetSecondaryHint}>
                      Reuse it any time from My Templates
                    </Text>
                  </View>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.sheetCancel}
                  onPress={() => setImported(null)}
                  testID="home-import-cancel"
                >
                  <Text style={styles.sheetCancelText}>{t("common.cancel")}</Text>
                </TouchableOpacity>
              </>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>

      {/* Busy overlay — instant feedback while files are read or a
          document is being built. */}
      {busyMsg ? (
        <View style={styles.busyOverlay} testID="home-busy-overlay">
          <View style={styles.busyCard}>
            <ActivityIndicator color={colors.brandPrimary} size="large" />
            <Text style={styles.busyText}>{busyMsg}</Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}

function importSummary(r: ImportedFile): string {
  const parts = [`${r.wordCount} word${r.wordCount === 1 ? "" : "s"}`];
  if (r.imageCount > 0) parts.push(`${r.imageCount} image${r.imageCount === 1 ? "" : "s"}`);
  if (r.linkCount > 0) parts.push(`${r.linkCount} link${r.linkCount === 1 ? "" : "s"}`);
  const kind = r.fromDocx
    ? "Word .docx"
    : r.originalName.split(".").pop()?.toUpperCase() ?? "TEXT";
  return `${kind} · ${parts.join(" · ")}`;
}

// One template card. Memoised so tapping a template only repaints the
// two cards whose selection changed, not the whole list.
const TemplateCard = memo(function TemplateCard({
  item,
  letter,
  selected,
  owned,
  inGrid,
  onPick,
  ownedLabel,
  landscapeLabel,
}: {
  item: TemplateItem;
  letter: string;
  selected: boolean;
  owned: boolean;
  inGrid: boolean;
  onPick: (id: string) => void;
  ownedLabel: string;
  landscapeLabel: string;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const tier = item.min_tier as Tier;
  return (
    <TouchableOpacity
      style={[styles.card, inGrid && styles.cardGrid, selected && styles.cardSelected]}
      onPress={() => onPick(item.id)}
      testID={`home-template-${item.id}`}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={`${item.name}. ${item.description}`}
      activeOpacity={0.8}
    >
      <View style={[styles.cardIcon, selected && styles.cardIconSelected]}>
        <Feather
          name={item.icon as any}
          size={20}
          color={selected ? colors.onBrandPrimary : colors.brandPrimary}
        />
        <View style={styles.cardLetter}>
          <Text style={styles.cardLetterText}>{letter}</Text>
        </View>
      </View>
      <View style={styles.cardBody}>
        <Text style={styles.cardName} numberOfLines={2}>
          {item.name}
        </Text>
        <Text style={styles.cardDesc} numberOfLines={2}>
          {item.description}
        </Text>
        <View style={styles.tagRow}>
          <View style={styles.tag}>
            <Text style={styles.tagText} numberOfLines={1}>
              {item.category}
            </Text>
          </View>
          {owned ? (
            <View
              style={[styles.tag, styles.tagOwned]}
              testID={`home-template-${item.id}-owned`}
            >
              <Feather name="check" size={10} color={colors.onSuccess} />
              <Text style={[styles.tagText, styles.tagOwnedText]}>
                {tierVersion(tier)} · {ownedLabel}
              </Text>
            </View>
          ) : (
            <View style={[styles.tag, styles.tagLocked]}>
              <Feather name="lock" size={10} color={colors.muted} />
              <Text style={styles.tagText}>
                {tierVersion(tier)} · {TIER_INFO[tier].name.toUpperCase()}
              </Text>
            </View>
          )}
          {item.orientation === "landscape" ? (
            <View style={[styles.tag, styles.tagLandscape]}>
              <View style={styles.landscapeMini} />
              <Text style={[styles.tagText, styles.tagLandscapeText]}>{landscapeLabel}</Text>
            </View>
          ) : null}
        </View>
      </View>
      <View style={[styles.radio, selected && styles.radioOn]}>
        {selected ? <Feather name="check" size={13} color={colors.onBrandPrimary} /> : null}
      </View>
    </TouchableOpacity>
  );
});

const useStyles = makeStyles((colors) => ({
  container: { flex: 1, backgroundColor: colors.surface },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.xl,
    gap: spacing.sm,
  },
  centerText: { color: colors.muted, fontSize: 13, marginTop: spacing.sm },

  errorIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.brandTertiary,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.sm,
  },
  errorTitle: { color: colors.onSurface, fontSize: 18, fontWeight: "800" },
  errorBody: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 19,
    textAlign: "center",
    maxWidth: 420,
  },
  errorBtn: {
    marginTop: spacing.md,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderRadius: 999,
    backgroundColor: colors.brandPrimary,
    minWidth: 140,
    justifyContent: "center",
  },
  errorBtnText: { color: colors.onBrandPrimary, fontSize: 14, fontWeight: "800" },

  // ---- Hero
  hero: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.sm,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.lg,
    paddingBottom: spacing.lg,
    borderRadius: 20,
  },
  heroCompact: {
    paddingTop: spacing.md,
    paddingBottom: spacing.md,
  },
  heroTitleCompact: { fontSize: 22, lineHeight: 27 },
  heroPillRowCompact: { marginTop: spacing.md },
  heroTopRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: spacing.sm,
    rowGap: 6,
    marginBottom: spacing.md,
  },
  heroTierBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: "#FFFFFF",
  },
  heroTierBadgeText: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1.4,
    textTransform: "uppercase",
  },
  heroEyebrow: {
    flexShrink: 1,
    color: "rgba(255,255,255,0.8)",
    fontSize: 10,
    letterSpacing: 1.6,
    fontWeight: "700",
  },
  heroTitle: {
    color: "#FFFFFF",
    fontSize: 28,
    lineHeight: 33,
    fontWeight: "800",
    letterSpacing: -0.6,
  },
  heroSubtitle: {
    color: "rgba(255,255,255,0.88)",
    fontSize: 14,
    lineHeight: 20,
    marginTop: 6,
  },
  heroPillRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: spacing.lg,
  },
  heroPillLight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: "#FFFFFF",
  },
  heroPillLightText: { fontSize: 13, fontWeight: "800" },
  heroPillGhost: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.18)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.45)",
    maxWidth: 240,
  },
  heroPillGhostText: { color: "#FFFFFF", fontSize: 13, fontWeight: "700", flexShrink: 1 },
  // SALIHUB pill uses a dark accent so it reads as a sibling of
  // Versions / Cover but clearly "downtime", not "workflow".
  salihubPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: "rgba(0,0,0,0.35)",
  },
  salihubPillText: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "800",
    letterSpacing: 1.2,
  },

  // ---- Import + My templates
  userTplBlock: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.lg,
    padding: spacing.md,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    gap: 4,
  },
  importTile: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: 14,
    backgroundColor: colors.brandTertiary,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.brandPrimary,
  },
  importIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.brandPrimary,
    alignItems: "center",
    justifyContent: "center",
  },
  importTitle: { color: colors.onSurface, fontSize: 15, fontWeight: "800" },
  importHint: { color: colors.onBrandTertiary, fontSize: 12, marginTop: 2 },
  userTplHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: spacing.md,
    marginBottom: 4,
    paddingHorizontal: 4,
  },
  userTplHeadText: {
    color: colors.brandPrimary,
    fontSize: 11,
    letterSpacing: 1.4,
    fontWeight: "800",
  },
  userTplSelectBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.brandPrimary,
  },
  userTplSelectBtnText: {
    color: colors.brandPrimary,
    fontSize: 11,
    fontWeight: "700",
  },
  userTplBulkDelete: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: colors.error,
    marginRight: 6,
  },
  userTplBulkDeleteText: {
    color: colors.onError,
    fontSize: 11,
    fontWeight: "700",
  },
  userTplCheckbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
  },
  userTplCheckboxChecked: {
    backgroundColor: colors.brandPrimary,
    borderColor: colors.brandPrimary,
  },
  userTplRowChecked: { backgroundColor: colors.brandTertiary },
  userTplEmpty: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 6,
  },
  userTplEmptyText: {
    flex: 1,
    color: colors.muted,
    fontSize: 12,
    lineHeight: 17,
  },
  userTplRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 12,
  },
  userTplRowSelected: { backgroundColor: colors.brandTertiary },
  userTplIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: colors.surfaceSecondary,
    alignItems: "center",
    justifyContent: "center",
  },
  userTplName: { color: colors.onSurface, fontSize: 14, fontWeight: "700" },
  userTplHint: { color: colors.muted, fontSize: 12, marginTop: 2 },
  userTplFoot: {
    color: colors.muted,
    fontSize: 11,
    lineHeight: 15,
    marginTop: 4,
    paddingHorizontal: 6,
  },

  // ---- Section head + category chips
  sectionHead: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    marginHorizontal: spacing.lg + 4,
    marginTop: spacing.xl,
    marginBottom: spacing.sm,
  },
  sectionTitle: {
    color: colors.onSurface,
    fontSize: 20,
    fontWeight: "800",
    letterSpacing: -0.3,
  },
  sectionCount: { color: colors.muted, fontSize: 12, fontWeight: "600" },
  catRow: {
    paddingHorizontal: spacing.lg,
    gap: 8,
    paddingBottom: spacing.md,
  },
  catChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingLeft: 14,
    paddingRight: 6,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  catChipActive: {
    backgroundColor: colors.onSurface,
    borderColor: colors.onSurface,
  },
  catChipText: { color: colors.onSurfaceSecondary, fontSize: 13, fontWeight: "700" },
  catChipTextActive: { color: colors.surface },
  catCount: {
    minWidth: 22,
    paddingHorizontal: 6,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.surfaceTertiary,
    alignItems: "center",
    justifyContent: "center",
  },
  catCountActive: { backgroundColor: "rgba(255,255,255,0.22)" },
  catCountText: { color: colors.onSurfaceTertiary, fontSize: 11, fontWeight: "800" },
  catCountTextActive: { color: colors.surface },

  // ---- Template cards
  gridRow: {
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
  },
  card: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.md,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.md,
    padding: spacing.md + 2,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  cardGrid: {
    flex: 1,
    marginHorizontal: 0,
  },
  cardSelected: {
    borderColor: colors.brandPrimary,
    backgroundColor: colors.brandTertiary,
  },
  cardIcon: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: colors.brandTertiary,
    alignItems: "center",
    justifyContent: "center",
  },
  cardIconSelected: { backgroundColor: colors.brandPrimary },
  cardLetter: {
    position: "absolute",
    top: -6,
    left: -6,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 4,
    backgroundColor: colors.onSurface,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: colors.surface,
  },
  cardLetterText: {
    color: colors.surface,
    fontSize: 10,
    fontWeight: "800",
    lineHeight: 12,
  },
  cardBody: { flex: 1, minWidth: 0 },
  cardName: {
    color: colors.onSurface,
    fontSize: 16,
    lineHeight: 21,
    fontWeight: "800",
  },
  cardDesc: {
    color: colors.onSurfaceSecondary,
    fontSize: 13,
    lineHeight: 18,
    marginTop: 3,
  },
  tagRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 10,
  },
  tag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: colors.surfaceSecondary,
    maxWidth: "100%",
  },
  tagText: {
    color: colors.onSurfaceTertiary,
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.4,
  },
  tagOwned: { backgroundColor: colors.success },
  tagOwnedText: { color: colors.onSuccess },
  tagLocked: {
    borderWidth: 1,
    borderColor: colors.border,
  },
  tagLandscape: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.brandPrimary,
  },
  tagLandscapeText: { color: colors.brandPrimary },
  landscapeMini: {
    width: 12,
    height: 8,
    borderRadius: 1.5,
    borderWidth: 1.2,
    borderColor: colors.brandPrimary,
  },
  radio: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: colors.borderStrong,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 2,
  },
  radioOn: {
    backgroundColor: colors.brandPrimary,
    borderColor: colors.brandPrimary,
  },
  emptyList: { padding: spacing.xl, alignItems: "center" },
  emptyListText: { color: colors.muted, fontSize: 13 },

  // ---- Footer blocks
  footerGrid: {
    flexDirection: "row",
    alignItems: "flex-start",
  },
  footerCol: { flex: 1 },
  footerCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    padding: spacing.lg,
    borderRadius: 16,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.brandPrimary,
    backgroundColor: colors.brandTertiary,
  },
  footerTitle: { color: colors.onSurface, fontSize: 14, fontWeight: "800" },
  footerHint: { color: colors.onSurfaceSecondary, fontSize: 12, marginTop: 2, lineHeight: 17 },
  footerBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: colors.brandPrimary,
  },
  footerBtnText: {
    color: colors.onBrandPrimary,
    fontSize: 12,
    fontWeight: "800",
  },

  monogramBlock: {
    flex: 1,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    padding: spacing.lg,
    borderRadius: 16,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 10,
  },
  monogramHead: { flexDirection: "row", alignItems: "center", gap: 6 },
  monogramHeadText: {
    color: colors.brandPrimary,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.2,
  },
  monogramHint: { color: colors.muted, fontSize: 12, lineHeight: 17 },
  monogramGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  monogramChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: colors.brandTertiary,
    borderWidth: 1,
    borderColor: colors.border,
  },
  // Selected motif — brand fill with a check pin, matching how picked
  // covers are highlighted on the Covers tab.
  monogramChipPicked: {
    backgroundColor: colors.brandPrimary,
    borderColor: colors.brandPrimary,
  },
  monogramChipCheck: { marginLeft: 2 },
  monogramChipIcon: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
  },
  monogramChipName: { color: colors.onSurface, fontSize: 12, fontWeight: "700" },

  step5Hint: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    padding: 14,
    borderRadius: 16,
    backgroundColor: colors.brandTertiary,
    borderWidth: 1,
    borderColor: colors.brandPrimary,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  step5HintDim: {
    backgroundColor: colors.surfaceSecondary,
    borderColor: colors.border,
    opacity: 0.8,
  },
  step5Badge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.brandPrimary,
  },
  step5BadgeDim: { backgroundColor: colors.muted },
  step5BadgeText: { color: colors.onBrandPrimary, fontSize: 13, fontWeight: "800" },
  step5Text: { flex: 1, color: colors.onSurface, fontSize: 13, lineHeight: 18 },

  recapPill: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 16,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  recapHead: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 6 },
  recapHeadText: {
    color: colors.brandPrimary,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1.5,
    textTransform: "uppercase",
  },
  recapRow: { flexDirection: "row", alignItems: "baseline", paddingVertical: 3, gap: 10 },
  recapLabel: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.5,
    textTransform: "uppercase",
    width: 76,
  },
  recapValue: { flex: 1, color: colors.onSurface, fontSize: 13, fontWeight: "700" },
  recapValueDim: { color: colors.muted, fontWeight: "500", fontStyle: "italic" },

  // ---- Go dock
  dock: {
    position: "absolute",
    bottom: spacing.sm,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingLeft: spacing.lg,
    paddingRight: 8,
    paddingVertical: 8,
    borderRadius: 22,
    backgroundColor: colors.surfaceInverse,
    boxShadow: "0 8px 24px rgba(0,0,0,0.22)",
    elevation: 10,
  },
  dockInfo: { flex: 1, minWidth: 0 },
  dockLabel: {
    color: "rgba(255,255,255,0.6)",
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 1.4,
  },
  dockTitle: {
    color: colors.onSurfaceInverse,
    fontSize: 15,
    fontWeight: "800",
    marginTop: 1,
  },
  dockMeta: { color: "rgba(255,255,255,0.65)", fontSize: 11, marginTop: 1 },
  goBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: spacing.lg,
    height: 52,
    minWidth: 112,
    justifyContent: "center",
    borderRadius: 16,
    backgroundColor: colors.brandPrimary,
  },
  goBtnCompact: { height: 42 },
  goStepBadge: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: "rgba(255,255,255,0.25)",
    alignItems: "center",
    justifyContent: "center",
  },
  goStepText: {
    color: colors.onBrandPrimary,
    fontSize: 10,
    fontWeight: "800",
    lineHeight: 12,
  },
  goBtnText: { color: colors.onBrandPrimary, fontWeight: "800", fontSize: 17 },

  // ---- Import sheet
  sheetBackdrop: {
    flex: 1,
    justifyContent: "flex-end",
    alignItems: "center",
    backgroundColor: "rgba(0,0,0,0.45)",
  },
  sheet: {
    alignSelf: "stretch",
    backgroundColor: colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.sm,
    gap: spacing.md,
  },
  sheetWide: { alignSelf: "center", width: 520 },
  sheetGrip: {
    alignSelf: "center",
    width: 40,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.borderStrong,
    marginBottom: spacing.sm,
  },
  sheetFileRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  sheetFileIcon: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: colors.brandTertiary,
    alignItems: "center",
    justifyContent: "center",
  },
  sheetTitle: { color: colors.onSurface, fontSize: 18, fontWeight: "800" },
  sheetMeta: { color: colors.muted, fontSize: 12, marginTop: 2 },
  sheetQuestion: {
    color: colors.onSurfaceSecondary,
    fontSize: 14,
    fontWeight: "600",
    marginTop: spacing.xs,
  },
  sheetPrimary: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: 16,
    backgroundColor: colors.brandPrimary,
  },
  sheetPrimaryText: { color: colors.onBrandPrimary, fontSize: 16, fontWeight: "800" },
  sheetPrimaryHint: { color: "rgba(255,255,255,0.8)", fontSize: 12, marginTop: 2 },
  sheetSecondary: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: colors.brandPrimary,
    backgroundColor: colors.brandTertiary,
  },
  sheetSecondaryText: { color: colors.onSurface, fontSize: 16, fontWeight: "800" },
  sheetSecondaryHint: { color: colors.onSurfaceSecondary, fontSize: 12, marginTop: 2 },
  sheetCancel: { alignItems: "center", paddingVertical: spacing.md },
  sheetCancelText: { color: colors.muted, fontSize: 15, fontWeight: "700" },

  // ---- Busy overlay
  busyOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(0,0,0,0.35)",
    alignItems: "center",
    justifyContent: "center",
  },
  busyCard: {
    paddingHorizontal: spacing.xxl,
    paddingVertical: spacing.xl,
    borderRadius: 20,
    backgroundColor: colors.surface,
    alignItems: "center",
    gap: spacing.md,
    minWidth: 220,
    boxShadow: "0 8px 24px rgba(0,0,0,0.2)",
    elevation: 12,
  },
  busyText: { color: colors.onSurface, fontSize: 15, fontWeight: "700" },
}));
