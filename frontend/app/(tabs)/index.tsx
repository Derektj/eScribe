// Home — the landing screen. Simple top-down list of the templates
// available in the user's current version, plus the big Go/Launch
// button that spins up a document with the chosen template + writer
// prefs (font, size, page). Curious users can jump to Documents (tab 1)
// for the full list with All / Recent / Saved / Parked filters.

import Feather from "@react-native-vector-icons/feather";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, StyleSheet, Text, TouchableOpacity, View } from "react-native";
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

// Templates only change when the backend is redeployed, so keep them
// cached instead of re-downloading on every visit / plan change.
const TEMPLATE_STALE_MS = 30 * 60 * 1000;
const templateQuery = (id: string) => ({
  queryKey: ["template", id],
  queryFn: () => api.getTemplate(id),
  staleTime: TEMPLATE_STALE_MS,
});
const isFetchableTemplateId = (id: string | undefined | null) =>
  !!id && id !== "blank" && !id.startsWith("user:") && !id.startsWith("coverart_");

export default function HomeScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const qc = useQueryClient();
  const insets = useSafeAreaInsets();
  const { bg } = useBackground();
  const ent = useEntitlements();
  const prefs = useWriterPrefs();
  const t = useT();
  const [busy, setBusy] = useState(false);
  // "Working on it" overlay text (reading a file, building a doc).
  const [busyMsg, setBusyMsg] = useState<string | null>(null);
  // Landscape templates rotate the phone; put it back upright when the
  // writer returns here.
  useRestorePortraitOnFocus();
  const [userTemplates, setUserTemplates] = useState<UserTemplate[]>([]);
  // Bulk-delete state. `selectionMode` toggles checkbox UI; `selectedIds`
  // tracks which user templates are flagged for deletion. Any time the
  // mode is turned off we clear the set so re-entering starts fresh.
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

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

  const { data: templates, isLoading, isError, refetch: refetchTemplates } = useQuery({
    queryKey: ["templates"],
    queryFn: () => api.listTemplates(),
    staleTime: TEMPLATE_STALE_MS,
  });

  // Download the picked template / cover / motif in the background as
  // soon as they're chosen, so Go opens the editor without waiting.
  useEffect(() => {
    for (const id of [prefs.templateId, prefs.coverOptionId, prefs.monogramPaperId]) {
      if (isFetchableTemplateId(id)) void qc.prefetchQuery(templateQuery(id));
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
      (templates ?? []).filter(
        (t) => {
          const tp = (t.type ?? "").toLowerCase();
          return (
            tp !== "cover" &&
            tp !== "monogram_paper" &&
            tierRank(t.min_tier as Tier) <= tierRank(ent.effectiveTier)
          );
        },
      ),
    [templates, ent.effectiveTier],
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
      (templates ?? []).filter(
        (t) => {
          const tp = (t.type ?? "").toLowerCase();
          return (
            tp !== "cover" &&
            tp !== "monogram_paper" &&
            tierRank(t.min_tier as Tier) > tierRank(ent.effectiveTier)
          );
        },
      ).length,
    [templates, ent.effectiveTier],
  );

  const coverOption = useMemo(
    () => (templates ?? []).find((t) => t.id === prefs.coverOptionId),
    [templates, prefs.coverOptionId],
  );
  const isCoverArt = prefs.coverOptionId?.startsWith("coverart_");
  const coverLabel = coverOption?.name ?? (isCoverArt ? "Photo cover" : "");
  // Hero palette — repaints the Home hero block in the owned tier's
  // accents so writers get an instant visual cue. Blueprint = orange,
  // Author = chocolate, Studio = navy, Carpet = burgundy. Driven by
  // the effective tier (so an active trial shows the trial tier's
  // palette too, which matches the intent of a trial preview).
  const tierPalette = TIER_PALETTES[ent.effectiveTier];

  // June 2026 flow rebuild: the "Start or Home?" chooser modal that
  // used to pop here was removed. Writers now always launch onto the
  // full /start screen and pick Home there — anyone who reaches this
  // Home screen was either sent here by /start's Home pill or is
  // navigating between tabs. No modal, no preview-limit gates.

  // One-time migration: if the persisted templateId points at a cover
  // (older sessions used to allow this), silently promote it to the
  // Cover Option slot and reset the template to freestyle so Home stays
  // consistent with the new tab split.
  useEffect(() => {
    if (!templates?.length) return;
    const tpl = templates.find((t) => t.id === prefs.templateId);
    if (tpl && (tpl.type ?? "").toLowerCase() === "cover") {
      if (!prefs.coverOptionId) prefs.setCoverOptionId(tpl.id);
      prefs.setTemplateId("freestyle");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [templates]);

  // Open the editor on the document we just created. Seeding the cache
  // lets the editor show it instantly instead of downloading it again.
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
      // Start body, cover and motif downloads together (usually already
      // cached by the prefetch above); the fetches below reuse them.
      for (const id of [prefs.templateId, prefs.coverOptionId, prefs.monogramPaperId]) {
        if (isFetchableTemplateId(id)) void qc.prefetchQuery(templateQuery(id));
      }
      if (prefs.templateId && prefs.templateId !== "blank") {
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
        } else {
          try {
            const tpl = await qc.fetchQuery(templateQuery(prefs.templateId));
            html = tpl.html;
            title = tpl.name;
            tplIdUsed = tpl.id;
            // If the template declares a landscape layout, brand the doc
            // HTML with a persistent orientation marker so the editor and
            // future export/print flows can honour it. We remember the
            // template name too so the post-create prompt can be
            // contextual.
            if ((tpl as any).orientation === "landscape") {
              html = withOrientationMarker(html, "landscape");
              orientationName = tpl.name;
            }
          } catch {
            // Fall through to a blank doc.
          }
        }
      }
      // June 2026 flow rebuild: the preview-mode template limit was
      // retired. Every writer reaching Home owns at least Blueprint,
      // so higher-tier templates simply don't appear here — the
      // /versions picker gates purchases upfront instead of after
      // the fact. No preview slot to check, no consumesPreview to
      // record.

      // Prepend the customised Cover Option (if any) so the writer's
      // freshly launched document starts with their picked cover page,
      // followed by the template body (or a blank page for freestyle).
      // A "coverart_" id means it's a photo-driven Cover Art Studio
      // creation — its HTML lives entirely inside coverConfig.overrides
      // under __coverart_html__.
      if (prefs.coverOptionId && prefs.coverOptionId !== tplIdUsed) {
        try {
          if (prefs.coverOptionId.startsWith("coverart_")) {
            const inlineHtml =
              prefs.coverConfig?.overrides?.["__coverart_html__"] ?? "";
            if (inlineHtml) {
              html = inlineHtml + html;
              if (!prefs.templateId || prefs.templateId === "blank") {
                title = prefs.coverConfig.overrides["[Book Title]"] ||
                  "Photo cover";
              }
            }
          } else {
            const cover = await qc.fetchQuery(templateQuery(prefs.coverOptionId));
            const covered = customiseCoverHtml(cover.html, prefs.coverConfig);
            html = combineCoverAndBody(prefs.coverOptionId, covered, html);
            if (!prefs.templateId || prefs.templateId === "blank") {
              title = cover.name;
            }
          }
        } catch {
          // Cover fetch failed — proceed with plain template body.
        }
      }

      // Monogram paper motif (step 5 — new in Dec 2026). Writers pick
      // a decorative motif from the Drive-tab bottom strip; on Go we
      // fetch the motif's HTML and slot it in between the cover and
      // the body. Same `min-height:100vh` taming trick as the cover
      // path so the editor shows the motif without hiding the typing
      // surface behind a viewport-tall wall of empty paper.
      if (
        prefs.monogramPaperId &&
        prefs.monogramPaperId !== prefs.coverOptionId &&
        prefs.monogramPaperId !== tplIdUsed
      ) {
        try {
          const mono = await qc.fetchQuery(templateQuery(prefs.monogramPaperId));
          if (mono.html && mono.html.trim() !== "") {
            const tamedMono = mono.html.replace(
              /min-height\s*:\s*100vh/gi,
              "min-height:820px",
            );
            // Place the motif AFTER the cover (if any) and BEFORE the
            // body. The existing html at this point is either
            //   [coverHtml + body]  (cover picked)
            //   [body]              (no cover)
            // We insert the motif right before the body text so the
            // writer sees: cover → motif → paper to type on.
            const lastDivider = html.lastIndexOf("</section>");
            if (lastDivider >= 0 && prefs.coverOptionId) {
              const after = lastDivider + "</section>".length;
              html = html.slice(0, after) + tamedMono + html.slice(after);
            } else {
              html = tamedMono + html;
            }
          }
        } catch {
          // Monogram fetch failed — proceed without the motif.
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
    const picked = r;
    const parts = [
      `${r.wordCount} word${r.wordCount === 1 ? "" : "s"}`,
    ];
    if (r.imageCount > 0) {
      parts.push(`${r.imageCount} image${r.imageCount === 1 ? "" : "s"}`);
    }
    if (r.linkCount > 0) {
      parts.push(`${r.linkCount} link${r.linkCount === 1 ? "" : "s"}`);
    }
    const kindLine = r.fromDocx
      ? `Word .docx • ${parts.join(" • ")}`
      : `${r.originalName.split(".").pop()?.toUpperCase() ?? "TEXT"} • ${parts.join(" • ")}`;
    Alert.alert(
      `Import “${r.name}”`,
      `${kindLine}\n\nWhere should this land?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "New document",
          onPress: () => {
            const open = async () => {
              setBusyMsg("Creating your document…");
              try {
                const doc = await api.createDocument({
                  title: r.name,
                  content_html: r.html,
                  content_text: r.text,
                  font_family: prefs.fontFamily,
                  font_size: prefs.fontSize,
                });
                setBusyMsg(null);
                openCreatedDoc(doc);
              } catch (e: any) {
                setBusyMsg(null);
                // Don't lose the file: offer to keep it on the phone as a
                // template, which works even when the server is down.
                Alert.alert(
                  isServerUnreachable(e) ? "Server not reachable" : "Couldn't open",
                  `${e?.message ?? "Failed to create the document."}\n\nYou can keep it on this phone as a template and open it later.`,
                  [
                    { text: "Cancel", style: "cancel" },
                    { text: t("home.alerts.saveAsTemplateBtn"), onPress: () => void saveTpl() },
                    { text: "Try again", onPress: () => void open() },
                  ],
                );
              }
            };
            void open();
          },
        },
        {
          text: t("home.alerts.saveAsTemplateBtn"),
          onPress: () => void saveTpl(),
        },
      ],
    );
    async function saveTpl() {
            try {
              const tpl = await saveDocAsUserTemplate({
                name: picked.name,
                description: "Imported from " + picked.originalName,
                html: picked.html,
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
    }
  }, [ent, openVersions, openCreatedDoc, prefs, t]);

  const renderTemplate = ({ item, index }: { item: any; index: number }) => {
    const selected = prefs.templateId === item.id;
    const tier = item.min_tier as Tier;
    // "Owned" = the writer's paid tier is at or above the template's
    // minimum tier. On Carpet every template row is owned; on
    // Blueprint only v1.00 rows. The version chip and a small
    // check-circle mirror this state so ownership is glanceable.
    const owned = tierRank(ent.tier) >= tierRank(tier);
    const letter = String.fromCharCode(97 + index); // a, b, c, d, e, …
    return (
      <TouchableOpacity
        style={[styles.tplRow, selected && styles.tplRowSelected]}
        onPress={() => prefs.setTemplateId(item.id)}
        testID={`home-template-${item.id}`}
      >
        <View style={styles.tplNumWrap}>
          <Text style={styles.tplNum}>{letter}</Text>
        </View>
        <View style={styles.tplIconCol}>
          <View style={styles.tplIcon}>
            <Feather name={item.icon as any} size={18} color={colors.brandPrimary} />
          </View>
          {/* Version + ownership chips sit UNDER the icon so the main
              row text (name, description, LANDSCAPE flag, category)
              has the full horizontal space to the right and the
              LANDSCAPE chip never slides under the orange scrollbar
              on long categories (Daily/Weekly Planner, Project Risk
              Register, Business Case, etc). */}
          <View
            style={[
              styles.tplVersion,
              styles.tplVersionStacked,
              owned && { backgroundColor: colors.success },
            ]}
          >
            <Text
              style={[
                styles.tplVersionText,
                owned && { color: colors.onSuccess },
              ]}
            >
              {tierVersion(tier)}
            </Text>
          </View>
          {owned ? (
            <View
              style={[styles.ownedMini, styles.ownedMiniStacked]}
              testID={`home-template-${item.id}-owned`}
            >
              <Feather
                name="check"
                size={9}
                color={colors.onSuccess}
              />
              <Text style={styles.ownedMiniText}>{t("home.ownedMini")}</Text>
            </View>
          ) : (
            <View style={[styles.lockedMini, styles.ownedMiniStacked]}>
              <Feather name="lock" size={9} color={colors.muted} />
              <Text style={styles.lockedMiniText}>
                {TIER_INFO[tier].name.toUpperCase()}
              </Text>
            </View>
          )}
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.tplName} numberOfLines={1}>
            {item.name}
          </Text>
          <Text style={styles.tplHint} numberOfLines={2}>
            {item.description}
          </Text>
          <View style={styles.tplBadgeRow}>
            {item.orientation === "landscape" ? (
              <View style={styles.landscapeChip}>
                <View style={styles.landscapeMini} />
                <Text style={styles.landscapeChipText}>{t("home.landscape")}</Text>
              </View>
            ) : null}
            <Text style={styles.tplCategory}>{item.category}</Text>
          </View>
        </View>
        {selected ? (
          <View style={styles.tplCheck}>
            <Feather name="check" size={14} color={colors.onBrandPrimary} />
          </View>
        ) : (
          <Feather name="chevron-right" size={18} color={colors.muted} />
        )}
      </TouchableOpacity>
    );
  };

  const selectedTpl = (templates ?? []).find((t) => t.id === prefs.templateId);
  // For the Home recap pill: resolve the chosen cover's display name
  // and the template's display name so writers can see the exact
  // composition that tapping Go will launch. Cover Art Studio photo
  // covers use a custom id that isn't in the templates list, so we
  // fall back to the config's [Book Title] override or a generic
  // "Photo cover" label.
  const selectedCover = (templates ?? []).find(
    (t) => t.id === prefs.coverOptionId,
  );
  const coverDisplayName = selectedCover
    ? selectedCover.name
    : prefs.coverOptionId.startsWith("coverart_")
    ? prefs.coverConfig?.overrides?.["[Book Title]"] || "Photo cover"
    : "";
  const templateDisplayName = selectedTpl
    ? selectedTpl.name
    : !prefs.templateId || prefs.templateId === "blank" || prefs.templateId === "freestyle"
    ? "Freestyle"
    : "";
  const bottomPad = 160 + insets.bottom;

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: bg,
          paddingTop: insets.top,
          // Keep clear of the notch when the phone is on its side.
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      ]}
    >
      <AppHeader />

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.brandPrimary} />
        </View>
      ) : isError && !templates ? (
        <View style={styles.center} testID="home-templates-error">
          <Feather name="wifi-off" size={22} color={colors.muted} />
          <Text style={styles.errorText}>
            Can&apos;t reach the MEE server, so templates didn&apos;t load.
          </Text>
          <TouchableOpacity
            style={styles.footerBtn}
            onPress={() => void refetchTemplates()}
            testID="home-templates-retry"
          >
            <Text style={styles.footerBtnText}>Try again</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <>
          <FlatList
            data={availableTemplates}
            keyExtractor={(t) => t.id}
            renderItem={renderTemplate}
            ItemSeparatorComponent={() => <View style={styles.divider} />}
            contentContainerStyle={{ paddingBottom: bottomPad }}
            ListHeaderComponent={
              <View>
                {/* Hero block reads the effective tier's palette so the
                    eyebrow accent, selection border and the two primary
                    pills (Versions, Cover) visually match the tier you
                    currently own. Writers get an instant visual cue —
                    orange for Blueprint, chocolate for Author, navy for
                    Studio, burgundy for Carpet. */}
                <View
                  style={[
                    styles.hero,
                    {
                      backgroundColor: tierPalette.brandTertiary,
                      borderLeftWidth: 3,
                      borderLeftColor: tierPalette.brandPrimary,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.heroTierBadge,
                      { backgroundColor: tierPalette.brandPrimary },
                    ]}
                  >
                    <Feather
                      name="layers"
                      size={11}
                      color={tierPalette.onBrandPrimary}
                    />
                    <Text
                      style={[
                        styles.heroTierBadgeText,
                        { color: tierPalette.onBrandPrimary },
                      ]}
                    >
                      {`V${tierVersion(ent.effectiveTier).replace(/[Vv]/, "")} · ${TIER_INFO[ent.effectiveTier].name}`}
                    </Text>
                  </View>
                  <Text
                    style={[
                      styles.heroEyebrow,
                      { color: tierPalette.onBrandTertiary },
                    ]}
                  >
                    {t("home.heroEyebrow", { tier: TIER_INFO[ent.effectiveTier].name.toUpperCase() })}
                  </Text>
                  <Text style={styles.heroTitle}>{t("home.heroTitle")}</Text>
                  <Text style={styles.heroSubtitle}>
                    {availableTemplates.length === 1
                      ? t("home.heroSubtitleOne", { count: availableTemplates.length })
                      : t("home.heroSubtitle", { count: availableTemplates.length })}
                  </Text>
                  <View style={styles.heroPillRow}>
                    <TouchableOpacity
                      style={[
                        styles.versionsPill,
                        { backgroundColor: tierPalette.brandPrimary },
                      ]}
                      onPress={openVersions}
                      testID="home-versions-pill"
                      accessibilityLabel="Open the full-page versions picker"
                    >
                      <Feather
                        name="layers"
                        size={12}
                        color={tierPalette.onBrandPrimary}
                      />
                      <Text
                        style={[
                          styles.versionsPillText,
                          { color: tierPalette.onBrandPrimary },
                        ]}
                      >
                        {t("home.versionsPill", { tier: TIER_INFO[ent.effectiveTier].name })}
                      </Text>
                      <Feather
                        name="chevron-right"
                        size={12}
                        color={tierPalette.onBrandPrimary}
                      />
                    </TouchableOpacity>
                    {coverOption || isCoverArt ? (
                      <TouchableOpacity
                        style={[
                          styles.coverPill,
                          { backgroundColor: tierPalette.brandSecondary },
                        ]}
                        onPress={() => router.push("/(tabs)/cover-options" as any)}
                        testID="home-cover-pill"
                      >
                        <Feather
                          name="bookmark"
                          size={12}
                          color={tierPalette.onBrandSecondary}
                        />
                        <Text
                          style={[
                            styles.coverPillText,
                            { color: tierPalette.onBrandSecondary },
                          ]}
                        >
                          {t("home.coverPill", { label: coverLabel })}
                        </Text>
                        <Feather
                          name="edit-2"
                          size={11}
                          color={tierPalette.onBrandSecondary}
                        />
                      </TouchableOpacity>
                    ) : null}
                    {/* SALIHUB pill — pocket of doodle games for the
                        gaps between paragraphs. Opens the carousel
                        screen; the carousel itself handles tier
                        gating per-game. */}
                    <TouchableOpacity
                      style={styles.salihubPill}
                      onPress={() => router.push("/salihub" as any)}
                      testID="home-salihub-pill"
                      accessibilityLabel="Open SALIHUB — the downtime games carousel"
                    >
                      <Feather
                        name="target"
                        size={12}
                        color={colors.onBrandPrimary}
                      />
                      <Text style={styles.salihubPillText}>
                        SALIHUB
                      </Text>
                      <Feather
                        name="chevron-right"
                        size={12}
                        color={colors.onBrandPrimary}
                      />
                    </TouchableOpacity>
                  </View>
                </View>

                {/* Author+: user-saved templates strip. Always shown when
                    the writer is entitled so the "Import file" pill is
                    discoverable — even before they've saved anything. */}
                {ent.has("user_templates") ? (
                  <View
                    style={styles.userTplBlock}
                    testID="home-user-templates"
                  >
                    <View style={styles.userTplHead}>
                      <Feather
                        name="bookmark"
                        size={12}
                        color={colors.brandPrimary}
                      />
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
                              <Feather
                                name="trash-2"
                                size={11}
                                color={colors.onBrandPrimary}
                              />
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
                            <Text style={styles.userTplSelectBtnText}>
                              {t("common.done")}
                            </Text>
                          </TouchableOpacity>
                        </>
                      ) : (
                        <>
                          {userTemplates.length > 0 ? (
                            <TouchableOpacity
                              onPress={() => setSelectionMode(true)}
                              style={styles.userTplSelectBtn}
                              testID="home-user-templates-select"
                              accessibilityLabel="Enter select mode to delete multiple templates"
                            >
                              <Feather
                                name="check-square"
                                size={11}
                                color={colors.brandPrimary}
                              />
                              <Text style={styles.userTplSelectBtnText}>
                                {t("home.selectBtn")}
                              </Text>
                            </TouchableOpacity>
                          ) : null}
                          <TouchableOpacity
                            onPress={handleImportFile}
                            style={styles.userTplImportPill}
                            testID="home-import-pill"
                            accessibilityLabel="Import a file as template or new document"
                          >
                            <Feather
                              name="upload"
                              size={11}
                              color={colors.onBrandPrimary}
                            />
                            <Text style={styles.userTplImportPillText}>
                              {ent.has("docx_import")
                                ? t("home.importDocx")
                                : t("home.importBasic")}
                            </Text>
                          </TouchableOpacity>
                        </>
                      )}
                    </View>
                    {userTemplates.length === 0 ? (
                      <View style={styles.userTplEmpty}>
                        <Feather
                          name="inbox"
                          size={18}
                          color={colors.muted}
                        />
                        <Text style={styles.userTplEmptyText}>
                          {t("home.emptyUserTemplatesPrefix")}
                          <Text style={{ fontWeight: "700" }}>{t("home.importWord")}</Text>
                          {t("home.emptyUserTemplatesMid")}
                          <Text style={{ fontWeight: "700" }}>
                            {t("home.saveAsTemplateWord")}
                          </Text>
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
                              if (selectionMode) {
                                toggleSelected(tpl.id);
                              } else {
                                prefs.setTemplateId(pid);
                              }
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
                                style={[
                                  styles.userTplCheckbox,
                                  checked && styles.userTplCheckboxChecked,
                                ]}
                                testID={`home-user-template-check-${tpl.id}`}
                              >
                                {checked ? (
                                  <Feather
                                    name="check"
                                    size={11}
                                    color={colors.onBrandPrimary}
                                  />
                                ) : null}
                              </View>
                            ) : (
                              <View style={styles.userTplIcon}>
                                <Feather
                                  name="file-text"
                                  size={13}
                                  color={colors.brandPrimary}
                                />
                              </View>
                            )}
                            <View style={{ flex: 1 }}>
                              <Text
                                style={styles.userTplName}
                                numberOfLines={1}
                              >
                                {tpl.name}
                              </Text>
                              <Text
                                style={styles.userTplHint}
                                numberOfLines={1}
                              >
                                {tpl.wordCount === 1
                                  ? t("home.wordOne", { count: tpl.wordCount })
                                  : t("home.wordMany", { count: tpl.wordCount })}
                                {" · "}
                                {tpl.category}
                              </Text>
                            </View>
                            {selectionMode ? null : selected ? (
                              <View style={styles.tplCheck}>
                                <Feather
                                  name="check"
                                  size={12}
                                  color={colors.onBrandPrimary}
                                />
                              </View>
                            ) : (
                              <Feather
                                name="chevron-right"
                                size={16}
                                color={colors.muted}
                              />
                            )}
                          </TouchableOpacity>
                        );
                      })
                    )}
                    {userTemplates.length > 0 ? (
                      <Text style={styles.userTplFoot}>
                        {selectionMode
                          ? t("home.selectModeFoot")
                          : t("home.normalModeFoot")}
                      </Text>
                    ) : null}
                  </View>
                ) : null}
              </View>
            }
            ListFooterComponent={
              <>
                {monogramPapers.length > 0 ? (
                  <View
                    style={styles.monogramBlock}
                    testID="home-monogram-papers"
                  >
                    <View style={styles.monogramHead}>
                      <Feather
                        name="droplet"
                        size={12}
                        color={colors.brandPrimary}
                      />
                      <Text style={styles.monogramHeadText}>
                        {monogramPapers.length === 1
                          ? t("home.monogramHeadOne", { count: monogramPapers.length })
                          : t("home.monogramHead", { count: monogramPapers.length })}
                      </Text>
                    </View>
                    <Text style={styles.monogramHint}>
                      {t("home.monogramHint")}
                    </Text>
                    <View style={styles.monogramGrid}>
                      {monogramPapers.map((mp) => {
                        // Selection state: a chip is "picked" when
                        // its id matches prefs.monogramPaperId. Tap
                        // to pick, tap again to clear.
                        const picked = prefs.monogramPaperId === mp.id;
                        return (
                          <TouchableOpacity
                            key={mp.id}
                            style={[
                              styles.monogramChip,
                              picked && styles.monogramChipPicked,
                            ]}
                            onPress={() =>
                              prefs.setMonogramPaperId(picked ? "" : mp.id)
                            }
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
                              style={[
                                styles.monogramChipName,
                                picked && { color: colors.onBrandPrimary },
                              ]}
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

                {/* Step 5 hint — static textual signpost telling the
                    writer that after picking a cover (step 4) they
                    should look at Go (step 6) below. "Lights up" (full
                    brand colours) once step 4 has been acknowledged,
                    either by picking a cover or by tapping the "No
                    cover option" pill on the Covers tab. */}
                <View
                  style={[
                    styles.step5Hint,
                    !prefs.coverStepDone && styles.step5HintDim,
                  ]}
                  testID="home-step5-hint"
                >
                  <View
                    style={[
                      styles.step5Badge,
                      !prefs.coverStepDone && styles.step5BadgeDim,
                    ]}
                  >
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
                      <>
                        {t("home.step5Pending")}
                      </>
                    )}
                  </Text>
                </View>

                {/* Composition recap — a read-only summary of exactly
                    what tapping Go will build: the cover (customised
                    palette + font) prepended to the template body.
                    Shown dimmed until at least one of the two is
                    picked. The live compact/comfortable/roomy density
                    is included too so writers can see every setting
                    their new doc inherits. */}
                <View style={styles.recapPill} testID="home-composition-recap">
                  <View style={styles.recapHead}>
                    <Feather
                      name="layers"
                      size={11}
                      color={colors.brandPrimary}
                    />
                    <Text style={styles.recapHeadText}>Composition</Text>
                  </View>
                  <View style={styles.recapRow}>
                    <Text style={styles.recapLabel}>Cover</Text>
                    <Text
                      style={[
                        styles.recapValue,
                        !coverDisplayName && styles.recapValueDim,
                      ]}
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
                    <Text style={styles.recapValue}>
                      {prefs.density.charAt(0).toUpperCase() +
                        prefs.density.slice(1)}
                    </Text>
                  </View>
                </View>

                {parkedCount > 0 ? (
                  <View style={styles.footerCard} testID="home-parked-hint">
                    <Feather name="archive" size={16} color={colors.muted} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.footerTitle}>
                        {parkedCount === 1
                          ? t("home.parkedCountOne", { count: parkedCount })
                          : t("home.parkedCount", { count: parkedCount })}
                      </Text>
                      <Text style={styles.footerHint}>
                        {t("home.parkedHint")}
                      </Text>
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
              </>
            }
            testID="home-templates-list"
          />

          <TouchableOpacity
            style={[styles.goFab, { bottom: insets.bottom + spacing.lg + 60 }]}
            onPress={launchGo}
            disabled={busy || createDoc.isPending}
            testID="home-go-fab"
            accessibilityLabel="Go — launch editor with current template and prefs"
          >
            {busy || createDoc.isPending ? (
              <ActivityIndicator color={colors.onBrandPrimary} />
            ) : (
              <>
                <View style={styles.goStepBadge}>
                  <Text style={styles.goStepText}>6</Text>
                </View>
                <Feather name="play" size={16} color={colors.onBrandPrimary} />
                <Text style={styles.goFabText}>
                  {t("home.goButton")}
                  {selectedTpl ? ` · ${selectedTpl.name}` : ""}
                </Text>
              </>
            )}
          </TouchableOpacity>
        </>
      )}

      {busyMsg ? (
        <View style={styles.busyOverlay} testID="home-busy-overlay">
          <View style={styles.busyCard}>
            <ActivityIndicator color={colors.brandPrimary} />
            <Text style={styles.busyText}>{busyMsg}</Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  container: { flex: 1, backgroundColor: colors.surface },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.md, paddingHorizontal: spacing.xl },
  errorText: { color: colors.muted, fontSize: 13, textAlign: "center", lineHeight: 18 },
  busyOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(0,0,0,0.25)",
    alignItems: "center",
    justifyContent: "center",
  },
  busyCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: 8,
    backgroundColor: colors.surface,
    borderLeftWidth: 3,
    borderLeftColor: colors.brandPrimary,
  },
  busyText: { color: colors.onSurface, fontSize: 14, fontWeight: "600" },

  hero: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.xl,
    paddingBottom: spacing.lg,
    // Base radius / overlap: when the tier palette paints this block
    // we want the tint to feel like a card, not a full-bleed stripe.
    borderRadius: 8,
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
  },
  // Little tier chip that sits on the top-left of the hero block —
  // reinforces which tier's palette is active.
  heroTierBadge: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    marginBottom: spacing.sm,
  },
  heroTierBadgeText: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1.6,
    textTransform: "uppercase",
  },
  heroEyebrow: {
    color: colors.brandPrimary,
    fontSize: 11,
    letterSpacing: 2,
    fontWeight: "700",
    marginBottom: 6,
  },
  heroTitle: {
    color: colors.onSurface,
    fontSize: 26,
    fontWeight: "700",
    letterSpacing: -0.5,
  },
  heroSubtitle: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 18,
    marginTop: 4,
  },

  heroPillRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginTop: spacing.md,
  },
  versionsPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: colors.brandPrimary,
  },
  versionsPillText: {
    color: colors.onBrandPrimary,
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.3,
  },
  coverPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: colors.brandPrimary,
  },
  coverPillText: {
    color: colors.onBrandPrimary,
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.3,
  },
  // SALIHUB pill uses a complementary darker accent so it reads as a
  // *sibling* of Versions / Cover but clearly distinct — writers
  // mentally categorise it as "downtime", not "workflow".
  salihubPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: colors.onSurface,
  },
  salihubPillText: {
    color: colors.surface,
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 1.2,
  },

  tplRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.md,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md + 2,
    backgroundColor: colors.surface,
  },
  tplRowSelected: {
    backgroundColor: colors.brandTertiary,
    borderLeftWidth: 3,
    borderLeftColor: colors.brandPrimary,
    paddingLeft: spacing.xl - 3,
  },
  tplNumWrap: {
    width: 20,
    alignItems: "center",
  },
  tplNum: {
    color: colors.muted,
    fontSize: 14,
    fontWeight: "700",
  },
  tplIconCol: {
    // Column that stacks the icon with the version + owned chips
    // directly beneath it, so the right-hand content column (name,
    // description, LANDSCAPE flag, category) has the full remaining
    // width and never slides under the orange scrollbar.
    alignItems: "center",
    gap: 4,
    width: 56,
  },
  tplIcon: {
    width: 36,
    height: 36,
    borderRadius: 4,
    backgroundColor: colors.brandTertiary,
    alignItems: "center",
    justifyContent: "center",
  },
  tplVersionStacked: {
    alignSelf: "stretch",
    alignItems: "center",
  },
  ownedMiniStacked: {
    alignSelf: "stretch",
    justifyContent: "center",
  },
  tplName: {
    color: colors.onSurface,
    fontSize: 15,
    fontWeight: "600",
  },
  tplHint: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 16,
    marginTop: 2,
  },
  tplBadgeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginTop: 4,
  },
  tplVersion: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 3,
    backgroundColor: colors.brandTertiary,
  },
  tplVersionText: {
    color: colors.onBrandTertiary,
    fontSize: 9,
    fontWeight: "700",
    letterSpacing: 0.5,
  },
  tplCategory: {
    color: colors.muted,
    fontSize: 10,
    letterSpacing: 0.5,
    fontWeight: "500",
  },
  landscapeChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 3,
    borderWidth: 1,
    borderColor: colors.brandPrimary,
    backgroundColor: colors.surface,
  },
  ownedMini: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 3,
    backgroundColor: colors.success,
  },
  ownedMiniText: {
    color: colors.onSuccess,
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 0.6,
  },
  lockedMini: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 3,
    borderWidth: 1,
    borderColor: colors.divider,
    backgroundColor: colors.surfaceSecondary,
  },
  lockedMiniText: {
    color: colors.muted,
    fontSize: 9,
    fontWeight: "700",
    letterSpacing: 0.6,
  },
  landscapeMini: {
    width: 12,
    height: 8,
    borderRadius: 1,
    borderWidth: 1,
    borderColor: colors.brandPrimary,
    backgroundColor: "transparent",
  },
  landscapeChipText: {
    color: colors.brandPrimary,
    fontSize: 8,
    letterSpacing: 0.8,
    fontWeight: "800",
  },
  tplCheck: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.brandPrimary,
    alignItems: "center",
    justifyContent: "center",
  },

  userTplBlock: {
    marginHorizontal: spacing.xl,
    marginBottom: spacing.lg,
    padding: spacing.md,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.brandPrimary,
    backgroundColor: colors.brandTertiary,
  },
  userTplHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 8,
  },
  userTplHeadText: {
    color: colors.brandPrimary,
    fontSize: 10,
    letterSpacing: 1.5,
    fontWeight: "800",
  },
  userTplImportPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: colors.brandPrimary,
  },
  userTplImportPillText: {
    color: colors.onBrandPrimary,
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.3,
  },
  userTplSelectBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.brandPrimary,
    marginRight: 6,
  },
  userTplSelectBtnText: {
    color: colors.brandPrimary,
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.3,
  },
  userTplBulkDelete: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: "#dc2626",
    marginRight: 6,
  },
  userTplBulkDeleteText: {
    color: colors.onBrandPrimary,
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.3,
  },
  userTplCheckbox: {
    width: 20,
    height: 20,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
  },
  userTplCheckboxChecked: {
    backgroundColor: colors.brandPrimary,
    borderColor: colors.brandPrimary,
  },
  userTplRowChecked: {
    backgroundColor: colors.brandTertiary,
  },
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
    gap: 10,
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: 6,
  },
  userTplRowSelected: {
    backgroundColor: colors.surface,
  },
  userTplIcon: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  userTplName: {
    color: colors.onSurface,
    fontSize: 14,
    fontWeight: "600",
  },
  userTplHint: {
    color: colors.muted,
    fontSize: 11,
    marginTop: 2,
  },
  userTplFoot: {
    color: colors.muted,
    fontSize: 11,
    fontStyle: "italic",
    marginTop: 6,
    paddingHorizontal: 4,
  },
  divider: {
    height: 0.5,
    backgroundColor: colors.divider,
    marginLeft: spacing.xl + 20 + spacing.md,
  },

  footerCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    marginHorizontal: spacing.xl,
    marginTop: spacing.lg,
    padding: spacing.lg,
    borderRadius: 6,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.brandPrimary,
    backgroundColor: colors.brandTertiary,
  },
  footerTitle: { color: colors.onSurface, fontSize: 14, fontWeight: "700" },
  footerHint: { color: colors.muted, fontSize: 12, marginTop: 2, lineHeight: 17 },
  footerBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 4,
    backgroundColor: colors.brandPrimary,
  },
  footerBtnText: {
    color: colors.onBrandPrimary,
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.4,
  },

  // --- Monogram Paper Motifs section (below the 7 starter templates)
  monogramBlock: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
    padding: spacing.lg,
    borderRadius: 14,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 10,
  },
  monogramHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  monogramHeadText: {
    color: colors.brandPrimary,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.2,
  },
  monogramHint: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 17,
  },
  monogramGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 4,
  },
  monogramChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: colors.brandTertiary,
    borderWidth: 1,
    borderColor: colors.border,
  },
  // Selected monogram motif — brand-primary fill with a check pin.
  // Mirrors the way picked covers are highlighted on the Covers tab
  // so the tactile language stays consistent across steps 4 and 5.
  monogramChipPicked: {
    backgroundColor: colors.brandPrimary,
    borderColor: colors.brandPrimary,
  },
  monogramChipCheck: {
    marginLeft: 2,
  },
  monogramChipIcon: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
  },
  monogramChipName: {
    color: colors.onSurface,
    fontSize: 12,
    fontWeight: "700",
  },

  // --- Step 5 wayfinding pill (just text).
  step5Hint: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    marginBottom: spacing.sm,
    padding: 14,
    borderRadius: 12,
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
    opacity: 0.75,
  },
  step5Badge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.brandPrimary,
  },
  step5BadgeDim: {
    backgroundColor: colors.muted,
  },
  step5BadgeText: {
    color: colors.onBrandPrimary,
    fontSize: 13,
    fontWeight: "800",
  },
  step5Text: {
    flex: 1,
    color: colors.onSurface,
    fontSize: 13,
    lineHeight: 18,
  },

  // --- Composition recap pill (step-5-ish; sits just above the Go FAB).
  recapPill: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.sm,
    marginBottom: spacing.sm,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  recapHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 6,
  },
  recapHeadText: {
    color: colors.brandPrimary,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1.5,
    textTransform: "uppercase",
  },
  recapRow: {
    flexDirection: "row",
    alignItems: "baseline",
    paddingVertical: 2,
    gap: 10,
  },
  recapLabel: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.5,
    textTransform: "uppercase",
    width: 72,
  },
  recapValue: {
    flex: 1,
    color: colors.onSurface,
    fontSize: 13,
    fontWeight: "600",
  },
  recapValueDim: {
    color: colors.muted,
    fontWeight: "500",
    fontStyle: "italic",
  },

  goFab: {
    position: "absolute",
    right: spacing.xl,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md - 2,
    borderRadius: 28,
    backgroundColor: colors.brandPrimary,
    boxShadow: "0 4px 12px rgba(0,0,0,0.2)",
    elevation: 6,
  },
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
    fontWeight: "700",
    lineHeight: 12,
  },
  goFabText: {
    color: colors.onBrandPrimary,
    fontWeight: "700",
    fontSize: 14,
    maxWidth: 220,
  },
}));
