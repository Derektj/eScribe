// Left-rail selection formatter. Sits pinned to the left edge of the
// editor screen; the "Aa" tab pokes out even when collapsed so the
// user can find it. When expanded, exposes four tools acting on the
// current selection / caret:
//   1. Font family — one of FONT_CATALOG + any custom-uploaded fonts
//   2. Font size   — a preset ladder covering "resume name" → footnote
//   3. Clear size  — reset font-size on the selection
//   4. Import      — drop a Cover or Body template into the document at
//                     a chosen position (Above = prior page, Below =
//                     next page, Same = inline at caret)
//
// Position selection is sticky per rail-open so the user can rapidly
// insert several items in the same direction without re-tapping.
//
// The parent editor screen owns the ref to whichever editor surface
// is mounted (RichEditor on native, WebEditor on web) and passes back
// simple callbacks — this component stays presentational.

import Feather from "@react-native-vector-icons/feather";
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  FadeInLeft,
  FadeInRight,
  FadeOut,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";

import { CoverThumb } from "@/src/components/editor/cover-thumb";
import { WritingToolsSection, type WritingTools } from "@/src/components/editor/writing-tools";
import { PaperArt } from "@/src/components/paper-art";
import { LogoPickerModal } from "@/src/components/editor/logo-picker-modal";
import { FONT_CATALOG } from "@/src/components/editor/editor-constants";
import { AppFlatList } from "@/src/components/app-flat-list";
import { Slider } from "@/src/components/slider";
import { api } from "@/src/lib/api";
import { customiseCoverHtml } from "@/src/lib/cover-customize";
import { listCoverPresets, type CoverPreset } from "@/src/lib/cover-presets";
import { useCustomFonts } from "@/src/lib/custom-fonts";
import { useEntitlements, tierRank } from "@/src/lib/entitlements";
import { loadGoogleFont, isFontLoaded } from "@/src/lib/font-loader";
import type { Tier } from "@/src/lib/iap";
import { FONT_SIZE_STEPS, PAPER_TINT_SWATCHES } from "@/src/lib/selection-formatting";
import { useTheme, spacing } from "@/src/theme";
import { storage } from "@/src/utils/storage";

// Floating "Aa" button geometry. The right gutter keeps it clear of
// the editor's scroll rail when it is docked on the right.
const AA_SIZE = 50;
const AA_MARGIN = 10;
const AA_RIGHT_GUTTER = 38;
const AA_POS_KEY = "editor.aa_position";
// Width kept clear on the right of each Aa menu list for the scroll
// bar: 20px track + 4px edge offset + 6px breathing room.
const SCROLL_LANE = 30;
// Paper tiles in the "Write on paper" picker (page proportions).
const PAPER_TILE_W = 128;
const PAPER_TILE_H = 166;

type ImportPosition = "above" | "below" | "same";

type Props = {
  onApplyFamily: (family: string) => void;
  onApplySize: (px: number) => void;
  onClearSize?: () => void;
  onImportTemplate: (templateId: string, position: ImportPosition) => void;
  onImportHtml?: (html: string, position: ImportPosition) => void;
  onApplyPaperTint?: (color: string | null, strength?: number) => void;
  /** The paper the whole document is written on (null = plain). */
  stationeryId?: string | null;
  /** Writes the whole document on a paper, every page (null = plain). */
  onApplyStationery?: (id: string | null) => void;
  currentFamily?: string;  // highlights the currently applied family
  currentSize?: number;    // highlights the currently applied size
  extraFonts?: string[];   // writer-uploaded fonts (Carpet)
  topInset?: number;       // pushes the rail below any header
  /** The document starts with a cover page. */
  hasCover?: boolean;
  /** Takes the cover page off (the rest stays). */
  onRemoveCover?: () => void;
  /** The tint saved on the document's paper. */
  paperTint?: { color: string; strength: number } | null;
  /** Focus mode, word goal, sprints (Aa > Writing). */
  writing?: WritingTools;
};

type OpenMenu = "family" | "size" | "import" | "monogram" | "tint" | "logo" | null;

const HEX_RE = /^#([0-9A-F]{6})$/i;
function tintName(c: string): string {
  const sw = PAPER_TINT_SWATCHES.find((x) => x.color.toLowerCase() === c.toLowerCase());
  return sw ? sw.label : c.toUpperCase();
}
function isValidHex(v: string): boolean {
  return HEX_RE.test(v.trim());
}

// Route an upsell tap to the full-page /versions screen, pre-highlighting
// the tier that unlocks the tapped item.
function openUpsell(tier: Tier) {
  router.push(`/versions?firstRun=0&highlight=${tier}` as any);
}

export function SelectionFormatter({
  onApplyFamily,
  onApplySize,
  onClearSize,
  onImportTemplate,
  onImportHtml,
  onApplyPaperTint,
  stationeryId = null,
  onApplyStationery,
  currentFamily,
  currentSize,
  extraFonts = [],
  topInset = 0,
  hasCover = false,
  onRemoveCover,
  paperTint = null,
  writing,
}: Props) {
  const { colors } = useTheme();
  const styles = makeStyles(colors);
  const ent = useEntitlements();
  const effectiveTier = ent.effectiveTier;
  const customFontsHook = useCustomFonts();
  const [expanded, setExpanded] = useState(false);
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  // Live preview state for the Paper Tint picker. `tintColor` is the
  // last swatch / hex the writer picked; it survives the picker being
  // reopened. `tintStrength` is 0.05–1 (clamped by the slider). The
  // text input holds the custom-hex buffer the writer is typing.
  const [tintColor, setTintColor] = useState<string | null>(paperTint?.color ?? null);
  const [tintStrength, setTintStrength] = useState<number>(paperTint?.strength ?? 0.45);
  // Follow the document's saved tint (it loads after the editor mounts).
  useEffect(() => {
    setTintColor(paperTint?.color ?? null);
    if (paperTint) setTintStrength(paperTint.strength);
  }, [paperTint?.color, paperTint?.strength]);
  // Covers (from "Cover page") or document bodies (from "Add a page").
  const [importKind, setImportKind] = useState<"cover" | "body">("cover");
  const [customHex, setCustomHex] = useState<string>("");
  // Generic Import rail defaults to "above" now that paper-use lives
  // on the dedicated Monogram Paper rail (which has its own position
  // chips with before/after/under). Keeping "same" ("Under") around
  // for generic covers was proving fragile.
  const [importPos, setImportPos] = useState<ImportPosition>("above");
  // Monogram Paper picker has its own position state so the writer
  // can place a motif as a new page (before/after) *or* stack it as
  // paper (under) without affecting the generic Import rail's chip
  // state. "Under" is the sensible default — the Monogram tab's
  // primary use is as paper.
  const [monogramPos, setMonogramPos] = useState<ImportPosition>("same");
  // Font preview loading tick — bumped each time `loadGoogleFont`
  // resolves another family so the font-row rerenders in-face.
  const [fontTick, setFontTick] = useState<number>(0);
  const [uploadingFont, setUploadingFont] = useState(false);

  // ---- Floating, draggable "Aa" button -------------------------
  // The old tab was glued to the left edge (and needed a double-tap
  // so it wouldn't eat text-selection drags). It is now a floating
  // bubble the writer can drag anywhere; on release it glides to the
  // nearest side and the spot is remembered between sessions.
  const [area, setArea] = useState({ w: 0, h: 0 });
  const [side, setSide] = useState<"left" | "right">("left");
  const [panelTop, setPanelTop] = useState(0);
  const posX = useSharedValue(AA_MARGIN);
  const posY = useSharedValue(topInset + 16);
  const lifted = useSharedValue(0);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const savedPosRef = useRef<{ side: "left" | "right"; yFrac: number } | null>(null);
  const placedRef = useRef(false);

  const sideX = useCallback(
    (s: "left" | "right", w: number) =>
      s === "left" ? AA_MARGIN : Math.max(AA_MARGIN, w - AA_SIZE - AA_RIGHT_GUTTER),
    [],
  );

  // Restore the remembered spot once we know the editor area size.
  useEffect(() => {
    (async () => {
      try {
        const raw = await storage.getItem<string>(AA_POS_KEY, "");
        if (raw) savedPosRef.current = JSON.parse(raw);
      } catch {}
      placedRef.current = false;
      setArea((a) => ({ ...a }));
    })();
  }, []);
  useEffect(() => {
    if (!area.w || !area.h || placedRef.current) return;
    placedRef.current = true;
    const saved = savedPosRef.current;
    const s = saved?.side ?? "left";
    setSide(s);
    posX.value = sideX(s, area.w);
    const maxY = Math.max(0, area.h - AA_SIZE - 8);
    posY.value = saved ? Math.min(maxY, Math.max(0, saved.yFrac * maxY)) : Math.min(maxY, topInset + 16);
  }, [area, posX, posY, sideX, topInset]);

  const persistPos = useCallback(
    (s: "left" | "right", y: number) => {
      setSide(s);
      const maxY = Math.max(1, area.h - AA_SIZE - 8);
      storage
        .setItem(AA_POS_KEY, JSON.stringify({ side: s, yFrac: Math.max(0, Math.min(1, y / maxY)) }))
        .catch(() => {});
    },
    [area.h],
  );

  const openPanel = useCallback(
    (y: number) => {
      const panelH = Math.min(560, area.h - 8);
      setPanelTop(Math.max(4, Math.min(y, Math.max(4, area.h - panelH))));
      setExpanded(true);
    },
    [area.h],
  );

  const aaGesture = useMemo(() => {
    const w = area.w;
    const h = area.h;
    const pan = Gesture.Pan()
      .minDistance(6)
      .onStart(() => {
        startX.value = posX.value;
        startY.value = posY.value;
        lifted.value = withSpring(1, { damping: 14, stiffness: 240 });
      })
      .onUpdate((e) => {
        posX.value = Math.max(0, Math.min(w - AA_SIZE, startX.value + e.translationX));
        posY.value = Math.max(0, Math.min(h - AA_SIZE - 8, startY.value + e.translationY));
      })
      .onEnd(() => {
        const toLeft = posX.value + AA_SIZE / 2 < w / 2;
        const targetX = toLeft ? AA_MARGIN : Math.max(AA_MARGIN, w - AA_SIZE - AA_RIGHT_GUTTER);
        posX.value = withSpring(targetX, { damping: 16, stiffness: 180 });
        runOnJS(persistPos)(toLeft ? "left" : "right", posY.value);
      })
      .onFinalize(() => {
        lifted.value = withTiming(0, { duration: 220 });
      });
    const tap = Gesture.Tap()
      .maxDuration(400)
      .onEnd((_e, ok) => {
        if (ok) runOnJS(openPanel)(posY.value);
      });
    return Gesture.Race(pan, tap);
  }, [area.w, area.h, posX, posY, startX, startY, lifted, persistPos, openPanel]);

  const aaStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: posX.value },
      { translateY: posY.value },
      { scale: 1 + lifted.value * 0.12 },
    ],
    shadowOpacity: 0.25 + lifted.value * 0.2,
    shadowRadius: 10 + lifted.value * 10,
  }));

  const closeMenu = useCallback(() => setOpenMenu(null), []);

  // A− / A+ next to the size: one step along FONT_SIZE_STEPS.
  const stepSize = useCallback(
    (dir: 1 | -1) => {
      const cur = currentSize ?? 16;
      let i = FONT_SIZE_STEPS.findIndex((v) => v >= cur);
      if (i < 0) i = FONT_SIZE_STEPS.length - 1;
      if (dir < 0 && FONT_SIZE_STEPS[i] >= cur) i -= 1;
      else if (dir > 0 && FONT_SIZE_STEPS[i] <= cur) i += 1;
      const next = FONT_SIZE_STEPS[Math.max(0, Math.min(FONT_SIZE_STEPS.length - 1, i))];
      if (next !== cur) onApplySize(next);
    },
    [currentSize, onApplySize],
  );

  const confirmRemoveCover = useCallback(() => {
    if (!onRemoveCover) return;
    Alert.alert(
      "Remove the cover page?",
      "The rest of your document stays as it is. You can undo with the undo button.",
      [
        { text: "Keep it", style: "cancel" },
        {
          text: "Remove",
          style: "destructive",
          onPress: () => {
            closeMenu();
            onRemoveCover();
          },
        },
      ],
    );
  }, [onRemoveCover, closeMenu]);

  // Backend font list — the authoritative source of each family's
  // `min_tier`. Fetched once per app session and shared with the
  // Fonts tab via React Query cache (same key).
  const backendFontsQuery = useQuery({
    queryKey: ["fonts", undefined],
    queryFn: () => api.listFonts(),
    staleTime: 1000 * 60 * 60,
    enabled: expanded,
  });

  // Map family → min_tier for FAST lookup — kept for parity with
  // any downstream feature that may want to render a row's tier
  // without re-walking `families`.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const fontTierMap = useMemo(() => {
    const map = new Map<string, Tier>();
    (backendFontsQuery.data ?? []).forEach((f) => {
      map.set(f.family, (f.min_tier as Tier) ?? "blueprint");
    });
    return map;
  }, [backendFontsQuery.data]);

  // Hydrate the picker: writer-uploaded fonts (always available) +
  // the full backend font catalog (74 fonts across 4 tiers), each
  // carrying its `min_tier` so the row-level tier gate below has
  // concrete data to work with. Falls back to the static FONT_CATALOG
  // (Blueprint-only, 29 fonts) while the backend query is in flight
  // or if it errors, so the picker is never empty.
  const families = useMemo(() => {
    const out: { family: string; minTier: Tier; isCustom: boolean }[] = [];
    const seen = new Set<string>();
    extraFonts.forEach((family) => {
      if (seen.has(family)) return;
      seen.add(family);
      out.push({ family, minTier: "blueprint", isCustom: true });
    });
    const backend = backendFontsQuery.data ?? [];
    if (backend.length > 0) {
      backend.forEach((f) => {
        if (seen.has(f.family)) return;
        seen.add(f.family);
        out.push({
          family: f.family,
          minTier: (f.min_tier as Tier) ?? "blueprint",
          isCustom: false,
        });
      });
    } else {
      // Pre-fetch fallback — surface the baked-in catalog so the writer
      // still has something to pick before `/api/fonts` resolves.
      FONT_CATALOG.forEach(({ family }) => {
        if (seen.has(family)) return;
        seen.add(family);
        out.push({ family, minTier: "blueprint", isCustom: false });
      });
    }
    return out;
  }, [extraFonts, backendFontsQuery.data]);

  // Preload every family on first panel-expand so each row renders
  // in its own typeface. Chunked to avoid slamming the font engine
  // with 70+ downloads at once. Pulls each family's authoritative
  // `.ttf` URL from the backend-fetched font catalog; FONT_CATALOG
  // fallbacks go through CSS link injection on web.
  useEffect(() => {
    if (!expanded) return;
    let cancelled = false;
    (async () => {
      const backend = backendFontsQuery.data ?? [];
      // Only preload bundled fonts here — custom (writer-uploaded)
      // fonts are already registered by `useCustomFonts`.
      const items = backend.length
        ? backend.map((f) => ({ family: f.family, ttf: f.ttf }))
        : FONT_CATALOG.map((f) => ({
            family: f.family,
            ttf: `https://fonts.gstatic.com/s/${f.family
              .toLowerCase()
              .replace(/\s+/g, "")}/v1/font.ttf`,
          }));
      const chunkSize = 6;
      for (let i = 0; i < items.length; i += chunkSize) {
        if (cancelled) return;
        const chunk = items.slice(i, i + chunkSize);
        await Promise.all(chunk.map((e) => loadGoogleFont(e.family, e.ttf)));
        if (!cancelled) setFontTick((t) => t + 1);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [expanded, backendFontsQuery.data]);

  // Handles the "+ Upload a .ttf / .otf" row in the Font modal. Gated
  // behind the Carpet tier via `custom_font_upload`. Writers at lower
  // tiers see the row with a lock badge; tapping it routes to the
  // paywall highlighting Carpet.
  const handleUploadCustomFont = useCallback(async () => {
    if (!ent.has("custom_font_upload")) {
      closeMenu();
      openUpsell("carpet");
      return;
    }
    try {
      setUploadingFont(true);
      const added = await customFontsHook.pick();
      if (added) {
        // Immediately apply the freshly uploaded font to the surface.
        onApplyFamily(added.family);
      }
    } catch (e: any) {
      Alert.alert(
        "Couldn't add that font",
        e?.message ?? "The file may not be a valid .ttf or .otf.",
      );
    } finally {
      setUploadingFont(false);
    }
  }, [ent, customFontsHook, onApplyFamily, closeMenu]);

  // Confirmation delete for a writer-uploaded font. Removes from
  // storage and the font registry; if the writer had this family
  // applied, nothing stops them from re-picking a bundled font.
  const handleRemoveCustomFont = useCallback(
    (family: string) => {
      Alert.alert(
        `Remove "${family}"?`,
        "This deletes the uploaded font from this device. Documents using it will fall back to the default font.",
        [
          { text: "Cancel", style: "cancel" },
          {
            text: "Remove",
            style: "destructive",
            onPress: async () => {
              try {
                await customFontsHook.remove(family);
              } catch { /* swallowed — remove is best-effort */ }
            },
          },
        ],
      );
    },
    [customFontsHook],
  );

  // Full-HTML template list — used by the Import grid for live thumbnails.
  // Cached for an hour; fetched lazily the first time the user opens
  // the Import menu.
  // Fetch as soon as the Aa panel is expanded so the Monogram Paper
  // rail can decide whether to render itself (gated by
  // `monogramPapers.length > 0`) *before* the writer taps Import.
  // Previously this was `openMenu === "import"`, which meant the
  // dedicated Monogram Paper entry was invisible on first expand.
  const templatesQuery = useQuery({
    queryKey: ["templates-full"],
    queryFn: () => api.listTemplatesFull(),
    staleTime: 1000 * 60 * 60,
    enabled: expanded,
  });
  const templates = useMemo(() => templatesQuery.data ?? [], [templatesQuery.data]);
  const covers = useMemo(() => templates.filter((t) => t.type === "cover"), [templates]);
  const bodies = useMemo(
    () =>
      templates.filter(
        (t) => t.type !== "cover" && t.type !== "monogram_paper",
      ),
    [templates],
  );
  // Monogram Paper motifs — decoration-only, no body text. Shown in a
  // dedicated picker (not the generic Import rail) with position
  // before / after / under.
  const monogramPapers = useMemo(
    () => templates.filter((t) => t.type === "monogram_paper"),
    [templates],
  );

  // User's saved Cover Studio presets. Re-reads AsyncStorage every time
  // the menu opens so brand-new presets show up immediately.
  const presetsQuery = useQuery({
    queryKey: ["cover-presets"],
    queryFn: () => listCoverPresets(),
    enabled: openMenu === "import",
    staleTime: 0,
  });
  // Build the "rendered HTML" for each preset once we have both the
  // preset list and the full template catalog.
  const presetsRaw = presetsQuery.data;
  const templatesRaw = templatesQuery.data;
  const presetsWithHtml = useMemo(() => {
    const ps = presetsRaw ?? [];
    const ts = templatesRaw ?? [];
    if (!ps.length || !ts.length) return [] as {
      preset: CoverPreset;
      renderedHtml: string;
      coverName: string;
    }[];
    const byId = new Map(ts.map((t) => [t.id, t]));
    return ps
      .map((p) => {
        const base = byId.get(p.coverId);
        if (!base) return null;
        return {
          preset: p,
          renderedHtml: customiseCoverHtml(base.html, p.config),
          coverName: base.name,
        };
      })
      .filter(Boolean) as {
        preset: CoverPreset;
        renderedHtml: string;
        coverName: string;
      }[];
  }, [presetsRaw, templatesRaw]);

  const handlePickTemplate = useCallback(
    (id: string) => {
      // We already have each template's full HTML cached in
      // `templatesQuery` (via /api/templates-full), so we can insert
      // directly instead of making a second /api/templates/{id} call.
      // The direct call was 404-ing in some environments and is an
      // unnecessary round-trip either way.
      const tpl = templates.find((t) => t.id === id);
      if (!tpl) return;
      const tplTier = (tpl.min_tier as Tier) ?? "blueprint";
      if (tierRank(effectiveTier) < tierRank(tplTier)) {
        closeMenu();
        openUpsell(tplTier);
        return;
      }
      if (tpl.html && onImportHtml) {
        onImportHtml(tpl.html, importPos);
      } else {
        onImportTemplate(id, importPos);
      }
      closeMenu();
    },
    [templates, onImportHtml, onImportTemplate, importPos, closeMenu, effectiveTier],
  );

  // The import grid as rows of two (headers get a row of their own, so
  // a heading never leaves a blank tile beside it).
  const [gridW, setGridW] = useState(0);
  const cardW = Math.max(110, Math.floor((gridW - 12 - SCROLL_LANE - 12) / 2));
  const thumbW = cardW - 16;
  const thumbH = Math.round(thumbW * 1.294);
  const importRows = useMemo(() => {
    const out: any[] = [];
    const add = (header: string, list: any[]) => {
      if (!list.length) return;
      out.push({ key: `h-${header}`, header });
      for (let i = 0; i < list.length; i += 2) {
        out.push({ key: `${header}-${i}`, items: list.slice(i, i + 2) });
      }
    };
    if (importKind === "cover") {
      add(
        "My presets",
        presetsWithHtml.map((p) => ({ _preset: p, id: p.preset.id })),
      );
      add("Covers", covers);
    } else {
      add("Templates", bodies.filter((b) => !!b.html));
    }
    return out;
  }, [importKind, presetsWithHtml, covers, bodies]);

  const handlePickPreset = useCallback(
    (renderedHtml: string) => {
      onImportHtml?.(renderedHtml, importPos);
      closeMenu();
    },
    [onImportHtml, importPos, closeMenu],
  );

  return (
    <>
      <View
        pointerEvents="box-none"
        style={StyleSheet.absoluteFill}
        onLayout={(e) =>
          setArea({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })
        }
        testID="selection-formatter-rail"
      >
        {expanded ? (
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setExpanded(false)}
            accessibilityLabel="Close text tools"
          />
        ) : null}
        {expanded ? (
          <Animated.View
            entering={(side === "left" ? FadeInLeft : FadeInRight).springify().damping(18)}
            exiting={FadeOut.duration(140)}
            style={[
              styles.panel,
              { position: "absolute", top: panelTop, maxHeight: Math.max(240, area.h - panelTop - 8) },
              side === "left" ? { left: AA_MARGIN } : { right: AA_RIGHT_GUTTER },
            ]}
          >
            <View style={styles.panelHeader}>
              <View style={styles.panelBadge}>
                <Text style={styles.panelBadgeText}>Aa</Text>
              </View>
              <Text style={styles.panelTitle}>Text & page</Text>
              <TouchableOpacity
                onPress={() => setExpanded(false)}
                hitSlop={10}
                testID="selection-formatter-collapse"
                style={styles.panelClose}
              >
                <Feather name="x" size={15} color={colors.onSurface} />
              </TouchableOpacity>
            </View>
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ paddingBottom: 4 }}
              keyboardShouldPersistTaps="handled"
            >
              {/* ── Text ── */}
              <Text style={styles.groupLabel}>Text</Text>
              <TouchableOpacity
                style={styles.dropdownRow}
                onPress={() => setOpenMenu("family")}
                testID="selection-formatter-family-open"
              >
                <View style={styles.dropdownLabelWrap}>
                  <Text style={styles.dropdownLabel}>Font</Text>
                  <Text
                    style={[
                      styles.dropdownValue,
                      currentFamily ? { fontFamily: currentFamily } : undefined,
                    ]}
                    numberOfLines={1}
                  >
                    {currentFamily || "Choose…"}
                  </Text>
                </View>
                <Feather name="chevron-down" size={16} color={colors.muted} />
              </TouchableOpacity>

              <View style={styles.sizeStepRow}>
                <TouchableOpacity
                  style={styles.stepBtn}
                  onPress={() => stepSize(-1)}
                  accessibilityLabel="Smaller text"
                  testID="selection-formatter-size-down"
                >
                  <Text style={styles.stepBtnSmall}>A</Text>
                  <Feather name="minus" size={11} color={colors.brandPrimary} />
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.stepValue}
                  onPress={() => setOpenMenu("size")}
                  testID="selection-formatter-size-open"
                >
                  <Text style={styles.dropdownLabel}>Size</Text>
                  <Text style={styles.dropdownValue}>
                    {currentSize ? `${currentSize} px` : "Choose…"}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.stepBtn}
                  onPress={() => stepSize(1)}
                  accessibilityLabel="Bigger text"
                  testID="selection-formatter-size-up"
                >
                  <Text style={styles.stepBtnBig}>A</Text>
                  <Feather name="plus" size={11} color={colors.brandPrimary} />
                </TouchableOpacity>
              </View>
              {onClearSize ? (
                <TouchableOpacity
                  style={styles.clearBtn}
                  onPress={onClearSize}
                  testID="selection-formatter-clear-size"
                >
                  <Feather name="rotate-ccw" size={13} color={colors.brandPrimary} />
                  <Text style={styles.clearBtnText}>Reset size of selected words</Text>
                </TouchableOpacity>
              ) : null}

              {/* ── Page ── */}
              <Text style={styles.groupLabel}>Page</Text>
              <TouchableOpacity
                style={styles.dropdownRow}
                onPress={() => {
                  setImportKind("cover");
                  setOpenMenu("import");
                }}
                testID="selection-formatter-cover-open"
              >
                <View style={styles.dropdownLabelWrap}>
                  <Text style={styles.dropdownLabel}>Cover page</Text>
                  <Text style={styles.dropdownValue} numberOfLines={1}>
                    {hasCover ? "On · change it" : "Add a cover"}
                  </Text>
                </View>
                <Feather name="book" size={14} color={colors.muted} />
              </TouchableOpacity>
              {hasCover && onRemoveCover ? (
                <TouchableOpacity
                  style={styles.clearBtn}
                  onPress={() => confirmRemoveCover()}
                  testID="selection-formatter-cover-remove"
                >
                  <Feather name="trash-2" size={13} color={colors.brandPrimary} />
                  <Text style={styles.clearBtnText}>Remove cover page</Text>
                </TouchableOpacity>
              ) : null}

              {monogramPapers.length > 0 ? (
                <TouchableOpacity
                  style={styles.dropdownRow}
                  onPress={() => setOpenMenu("monogram")}
                  testID="selection-formatter-monogram-open"
                >
                  <View style={styles.dropdownLabelWrap}>
                    <Text style={styles.dropdownLabel}>Paper</Text>
                    <Text style={styles.dropdownValue} numberOfLines={1}>
                      {onApplyStationery
                        ? stationeryId
                          ? `${(monogramPapers.find((m) => m.id === stationeryId)?.name ?? "Designed paper").replace(/^Monogram · /, "")}`
                          : "Plain"
                        : `${monogramPapers.length} designs`}
                    </Text>
                  </View>
                  <Feather name="layers" size={14} color={colors.muted} />
                </TouchableOpacity>
              ) : null}

              {onApplyPaperTint ? (
                <TouchableOpacity
                  style={styles.dropdownRow}
                  onPress={() => setOpenMenu("tint")}
                  testID="selection-formatter-tint-open"
                >
                  <View style={styles.dropdownLabelWrap}>
                    <Text style={styles.dropdownLabel}>Paper tint</Text>
                    <Text style={styles.dropdownValue} numberOfLines={1}>
                      {!stationeryId && onApplyStationery
                        ? "Pick a paper first"
                        : tintColor
                          ? `${tintName(tintColor)} · ${Math.round(tintStrength * 100)}%`
                          : "None"}
                    </Text>
                  </View>
                  {tintColor ? (
                    <View style={[styles.tintDot, { backgroundColor: tintColor }]} />
                  ) : (
                    <Feather name="droplet" size={14} color={colors.muted} />
                  )}
                </TouchableOpacity>
              ) : null}

              {onImportHtml ? (
                <TouchableOpacity
                  style={styles.dropdownRow}
                  onPress={() => setOpenMenu("logo")}
                  testID="selection-formatter-logo-open"
                >
                  <View style={styles.dropdownLabelWrap}>
                    <Text style={styles.dropdownLabel}>Logo</Text>
                    <Text style={styles.dropdownValue} numberOfLines={1}>
                      Add an image
                    </Text>
                  </View>
                  <Feather name="image" size={14} color={colors.muted} />
                </TouchableOpacity>
              ) : null}

              <TouchableOpacity
                style={styles.dropdownRow}
                onPress={() => {
                  setImportKind("body");
                  setOpenMenu("import");
                }}
                testID="selection-formatter-import-open"
              >
                <View style={styles.dropdownLabelWrap}>
                  <Text style={styles.dropdownLabel}>Add a page</Text>
                  <Text style={styles.dropdownValue} numberOfLines={1}>
                    From a template
                  </Text>
                </View>
                <Feather name="file-plus" size={14} color={colors.muted} />
              </TouchableOpacity>

              {/* ── Writing ── */}
              {writing ? (
                <>
                  <Text style={styles.groupLabel}>Writing</Text>
                  <WritingToolsSection tools={writing} />
                </>
              ) : null}
            </ScrollView>
          </Animated.View>
        ) : area.w > 0 ? (
          <GestureDetector gesture={aaGesture}>
            <Animated.View
              style={[styles.aaBtn, aaStyle]}
              testID="selection-formatter-open"
              accessibilityRole="button"
              accessibilityLabel="Text style tools. Tap to open, drag to move."
            >
              <Text style={styles.tabText}>Aa</Text>
              <View style={styles.aaGrip}>
                <View style={styles.aaGripDot} />
                <View style={styles.aaGripDot} />
                <View style={styles.aaGripDot} />
              </View>
            </Animated.View>
          </GestureDetector>
        ) : null}
      </View>

      {/* Font family menu */}
      <Modal
        visible={openMenu === "family"}
        transparent
        animationType="fade"
        onRequestClose={closeMenu}
      >
        <Pressable style={styles.menuBackdrop} onPress={closeMenu}>
          <Pressable style={styles.menuCard} onPress={() => {}}>
            <View style={styles.menuHeader}>
              <Text style={styles.menuTitle}>Font for selection</Text>
              <TouchableOpacity onPress={closeMenu} hitSlop={10}>
                <Feather name="x" size={18} color={colors.onSurface} />
              </TouchableOpacity>
            </View>

            {/* Carpet-tier custom-font upload action. Writers below
                Carpet see the same row with a lock badge; tapping it
                routes to the paywall highlighting Carpet. */}
            <TouchableOpacity
              style={styles.uploadRow}
              onPress={handleUploadCustomFont}
              disabled={uploadingFont}
              testID="selection-formatter-upload-font"
            >
              <View style={styles.uploadIcon}>
                {uploadingFont ? (
                  <ActivityIndicator size="small" color={colors.brandPrimary} />
                ) : (
                  <Feather
                    name={ent.has("custom_font_upload") ? "upload" : "lock"}
                    size={14}
                    color={colors.brandPrimary}
                  />
                )}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.uploadTitle}>
                  Upload a .ttf / .otf
                </Text>
                <Text style={styles.uploadHint} numberOfLines={1}>
                  {ent.has("custom_font_upload")
                    ? "Bring your own licensed font (stays on device)"
                    : "Carpet unlocks custom-font upload"}
                </Text>
              </View>
              {!ent.has("custom_font_upload") ? (
                <View style={styles.lockChip}>
                  <Text style={styles.lockChipText}>CARPET</Text>
                </View>
              ) : null}
            </TouchableOpacity>

            <AppFlatList
              data={families}
              keyExtractor={(item) => item.family}
              extraData={`${currentFamily}-${fontTick}-${extraFonts.length}`}
              style={{ maxHeight: 460 }}
              // Reserve a lane for the scroll bar so it never sits on
              // top of the row text.
              contentContainerStyle={{ paddingRight: SCROLL_LANE }}
              renderItem={({ item }) => {
                const locked =
                  tierRank(effectiveTier) < tierRank(item.minTier);
                const isCurrent = currentFamily === item.family;
                const previewLoaded =
                  item.isCustom || isFontLoaded(item.family);
                return (
                  <TouchableOpacity
                    style={[
                      styles.menuRow,
                      isCurrent && styles.menuRowActive,
                    ]}
                    onPress={() => {
                      if (locked) {
                        closeMenu();
                        openUpsell(item.minTier);
                        return;
                      }
                      onApplyFamily(item.family);
                      closeMenu();
                    }}
                    onLongPress={() => {
                      if (item.isCustom) {
                        handleRemoveCustomFont(item.family);
                      }
                    }}
                    testID={`selection-formatter-family-${item.family}`}
                  >
                    <Text
                      style={[
                        styles.menuRowText,
                        previewLoaded && !locked
                          ? { fontFamily: item.family }
                          : undefined,
                        locked && { opacity: 0.5 },
                      ]}
                      numberOfLines={1}
                    >
                      {item.family}
                    </Text>
                    <View style={styles.menuRowSide}>
                      {item.isCustom ? (
                        <View style={styles.customChip}>
                          <Feather
                            name="user"
                            size={9}
                            color={colors.onBrandTertiary}
                          />
                          <Text style={styles.customChipText}>YOURS</Text>
                        </View>
                      ) : null}
                      {locked ? (
                        <View style={styles.lockChip}>
                          <Feather name="lock" size={9} color={colors.onBrandTertiary} />
                          <Text style={styles.lockChipText}>
                            {item.minTier.toUpperCase()}
                          </Text>
                        </View>
                      ) : isCurrent ? (
                        <Feather
                          name="check"
                          size={14}
                          color={colors.brandPrimary}
                        />
                      ) : null}
                    </View>
                  </TouchableOpacity>
                );
              }}
            />
          </Pressable>
        </Pressable>
      </Modal>

      {/* Font size menu */}
      <Modal
        visible={openMenu === "size"}
        transparent
        animationType="fade"
        onRequestClose={closeMenu}
      >
        <Pressable style={styles.menuBackdrop} onPress={closeMenu}>
          <Pressable style={styles.menuCard} onPress={() => {}}>
            <View style={styles.menuHeader}>
              <Text style={styles.menuTitle}>Size for selection</Text>
              <TouchableOpacity onPress={closeMenu} hitSlop={10}>
                <Feather name="x" size={18} color={colors.onSurface} />
              </TouchableOpacity>
            </View>
            <AppFlatList
              data={FONT_SIZE_STEPS}
              keyExtractor={(item) => String(item)}
              extraData={currentSize}
              style={{ maxHeight: 460 }}
              // Reserve a lane for the scroll bar so it never sits on
              // top of the row text.
              contentContainerStyle={{ paddingRight: SCROLL_LANE }}
              renderItem={({ item }) => {
                const isCurrent = currentSize === item;
                return (
                  <TouchableOpacity
                    style={[
                      styles.sizeRow,
                      isCurrent && styles.menuRowActive,
                    ]}
                    onPress={() => {
                      onApplySize(item);
                      closeMenu();
                    }}
                    testID={`selection-formatter-size-${item}`}
                  >
                    <Text
                      style={[
                        styles.sizePreview,
                        {
                          // Clamp preview so super-large sizes don't blow
                          // the modal, but keep the visual proportion.
                          fontSize: Math.min(item, 44),
                          color: colors.onSurface,
                        },
                      ]}
                      numberOfLines={1}
                    >
                      Aa
                    </Text>
                    <Text style={styles.sizeLabel}>{item} px</Text>
                    {isCurrent ? (
                      <Feather
                        name="check"
                        size={14}
                        color={colors.brandPrimary}
                        style={{ marginLeft: 8 }}
                      />
                    ) : null}
                  </TouchableOpacity>
                );
              }}
            />
          </Pressable>
        </Pressable>
      </Modal>

      {/* Import template menu — compact grid of covers + bodies */}
      <Modal
        visible={openMenu === "import"}
        transparent
        animationType="fade"
        onRequestClose={closeMenu}
      >
        <Pressable style={styles.menuBackdrop} onPress={closeMenu}>
          <Pressable style={[styles.menuCard, styles.importCard]} onPress={() => {}}>
            <View style={styles.menuHeader}>
              <Text style={styles.menuTitle}>
                {importKind === "cover" ? "Cover page" : "Add a page"}
              </Text>
              <TouchableOpacity onPress={closeMenu} hitSlop={10}>
                <Feather name="x" size={18} color={colors.onSurface} />
              </TouchableOpacity>
            </View>

            {importKind === "cover" ? (
              <View style={styles.importIntro}>
                <Text style={styles.importIntroText}>
                  The cover becomes page 1 and fills it, the same as a cover
                  picked on the Covers tab. Picking another one swaps it.
                </Text>
                {hasCover && onRemoveCover ? (
                  <TouchableOpacity
                    style={styles.stPlain}
                    onPress={confirmRemoveCover}
                    testID="selection-formatter-import-remove-cover"
                  >
                    <Feather name="trash-2" size={13} color={colors.brandPrimary} />
                    <Text style={styles.stPlainText}>Remove cover page</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : (
              <>
                <Text style={styles.importIntroLabel}>Where should the new page go?</Text>
                <View style={styles.posRow}>
                  {(
                    [
                      { k: "above", label: "Before", hint: "the paragraph you are in" },
                      { k: "below", label: "After", hint: "the paragraph you are in" },
                    ] as const
                  ).map((p) => {
                    const active = importPos === p.k;
                    return (
                      <TouchableOpacity
                        key={p.k}
                        onPress={() => setImportPos(p.k as ImportPosition)}
                        style={[styles.posChip, active && styles.posChipActive]}
                        testID={`selection-formatter-import-pos-${p.k}`}
                      >
                        <Text style={[styles.posChipLabel, active && styles.posChipLabelActive]}>
                          {p.label}
                        </Text>
                        <Text style={[styles.posChipHint, active && styles.posChipHintActive]}>
                          {p.hint}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </>
            )}

            {templatesQuery.isLoading ? (
              <View style={styles.loading}>
                <ActivityIndicator size="small" color={colors.brandPrimary} />
              </View>
            ) : (
              <AppFlatList
                data={importRows}
                keyExtractor={(row: any) => row.key}
                style={{ maxHeight: 470 }}
                contentContainerStyle={{ padding: 12, paddingRight: SCROLL_LANE, gap: 12 }}
                onLayout={(e: any) => setGridW(e.nativeEvent.layout.width)}
                renderItem={({ item: row }: { item: any }) => {
                  if (row.header) {
                    return (
                      <View style={styles.gridHeader}>
                        <Text style={styles.gridHeaderText}>{row.header}</Text>
                      </View>
                    );
                  }
                  return (
                    <View style={{ flexDirection: "row", gap: 12 }}>
                      {row.items.map((item: any) => {
                        if (item._preset) {
                          const { preset, renderedHtml, coverName } = item._preset;
                          return (
                            <TouchableOpacity
                              key={preset.id}
                              style={[styles.gridCard, { width: cardW }]}
                              onPress={() => handlePickPreset(renderedHtml)}
                              testID={`selection-formatter-import-preset-${preset.id}`}
                            >
                              <CoverThumb html={renderedHtml} width={thumbW} height={thumbH} />
                              <Text style={styles.gridTitle} numberOfLines={1}>
                                {preset.name}
                              </Text>
                              <Text style={styles.gridTier} numberOfLines={1}>
                                Preset · {coverName}
                              </Text>
                            </TouchableOpacity>
                          );
                        }
                        const tplTier = (item.min_tier as Tier) ?? "blueprint";
                        const locked = tierRank(effectiveTier) < tierRank(tplTier);
                        return (
                          <TouchableOpacity
                            key={item.id}
                            style={[styles.gridCard, { width: cardW }, locked && { opacity: 0.6 }]}
                            onPress={() => handlePickTemplate(item.id)}
                            testID={`selection-formatter-import-${item.id}`}
                          >
                            {item.html ? (
                              <CoverThumb
                                html={item.html}
                                width={thumbW}
                                height={thumbH}
                                sourceWidth={item.type === "cover" ? 940 : 760}
                              />
                            ) : (
                              <View style={[styles.gridIcon, { width: thumbW, height: thumbH }]}>
                                <Feather
                                  name={item.type === "cover" ? "image" : "file-text"}
                                  size={22}
                                  color={colors.brandPrimary}
                                />
                              </View>
                            )}
                            <Text style={styles.gridTitle} numberOfLines={1}>
                              {item.name}
                            </Text>
                            {locked ? (
                              <View style={styles.gridLockBadge}>
                                <Feather name="lock" size={9} color={colors.onBrandTertiary} />
                                <Text style={styles.gridLockBadgeText}>{tplTier.toUpperCase()}</Text>
                              </View>
                            ) : (
                              <Text style={styles.gridTier} numberOfLines={1}>
                                {item.type === "cover" ? item.min_tier : item.category ?? item.min_tier}
                              </Text>
                            )}
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  );
                }}
              />
            )}
          </Pressable>
        </Pressable>
      </Modal>

      {/* Monogram Paper picker — decoration-only motifs layered as
          paper (under), prior page (above), or next page (below).
          "Under" lives here because stacking a motif as paper is
          reliable thanks to text-stripped source HTML; the generic
          Import rail intentionally omits that chip. */}
      <Modal
        visible={openMenu === "monogram"}
        transparent
        animationType="fade"
        onRequestClose={closeMenu}
      >
        <Pressable style={styles.menuBackdrop} onPress={closeMenu}>
          <Pressable
            style={[styles.menuCard, styles.importCard]}
            onPress={() => {}}
          >
            <View style={styles.menuHeader}>
              <Text style={styles.menuTitle}>
                {onApplyStationery ? "Write on paper" : "Monogram Paper"}
              </Text>
              <TouchableOpacity onPress={closeMenu} hitSlop={10}>
                <Feather name="x" size={18} color={colors.onSurface} />
              </TouchableOpacity>
            </View>

            {onApplyStationery ? (
              <View style={styles.stHead}>
                <Text style={styles.stHint}>
                  The design frames every page, new pages too, and stays in
                  the saved and exported document.
                </Text>
                {stationeryId ? (
                  <TouchableOpacity
                    style={styles.stPlain}
                    onPress={() => {
                      onApplyStationery(null);
                      closeMenu();
                    }}
                    testID="selection-formatter-paper-plain"
                  >
                    <Feather name="file" size={13} color={colors.brandPrimary} />
                    <Text style={styles.stPlainText}>Back to plain paper</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : (
            <View style={styles.posRow}>
              {(
                [
                  { k: "above", label: "Before", hint: "Prior page" },
                  { k: "below", label: "After", hint: "Next page" },
                  { k: "same", label: "Under", hint: "As paper" },
                ] as const
              ).map((p) => {
                const active = monogramPos === p.k;
                return (
                  <TouchableOpacity
                    key={p.k}
                    onPress={() => setMonogramPos(p.k as ImportPosition)}
                    style={[
                      styles.posChip,
                      active && styles.posChipActive,
                    ]}
                    testID={`selection-formatter-monogram-pos-${p.k}`}
                  >
                    <Text
                      style={[
                        styles.posChipLabel,
                        active && styles.posChipLabelActive,
                      ]}
                    >
                      {p.label}
                    </Text>
                    <Text
                      style={[
                        styles.posChipHint,
                        active && styles.posChipHintActive,
                      ]}
                    >
                      {p.hint}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            )}

            <AppFlatList
              data={monogramPapers}
              keyExtractor={(item) => item.id}
              style={{ maxHeight: 460 }}
              numColumns={2}
              columnWrapperStyle={{ gap: 10 }}
              contentContainerStyle={{ padding: 12, paddingRight: SCROLL_LANE, gap: 10 }}
              renderItem={({ item }) => {
                const tpl = (item.min_tier as Tier) ?? "blueprint";
                const locked = tierRank(effectiveTier) < tierRank(tpl);
                return (
                  <TouchableOpacity
                    style={[styles.importTile, locked && { opacity: 0.6 }]}
                    onPress={() => {
                      if (locked) {
                        closeMenu();
                        openUpsell(tpl);
                        return;
                      }
                      if (onApplyStationery) {
                        onApplyStationery(item.id);
                      } else if (item.html && onImportHtml) {
                        onImportHtml(item.html, monogramPos);
                      } else {
                        onImportTemplate(item.id, monogramPos);
                      }
                      closeMenu();
                    }}
                    testID={`selection-formatter-monogram-${item.id}`}
                  >
                    <View
                      style={[
                        styles.importThumb,
                        stationeryId === item.id && styles.stOn,
                      ]}
                    >
                      {onApplyStationery ? (
                        <PaperArt id={item.id} width={PAPER_TILE_W} height={PAPER_TILE_H} />
                      ) : (
                        <CoverThumb html={item.html ?? ""} />
                      )}
                    </View>
                    <Text style={styles.importTileName} numberOfLines={1}>
                      {item.name}
                    </Text>
                    {locked ? (
                      <View style={styles.gridLockBadge}>
                        <Feather
                          name="lock"
                          size={9}
                          color={colors.onBrandTertiary}
                        />
                        <Text style={styles.gridLockBadgeText}>
                          {tpl.toUpperCase()}
                        </Text>
                      </View>
                    ) : null}
                  </TouchableOpacity>
                );
              }}
            />
          </Pressable>
        </Pressable>
      </Modal>

      {/* Paper tint picker — tints the `.mee-paper-bg` watermark to a
          brand colour so writers can brand their resume paper. */}
      <Modal
        visible={openMenu === "tint"}
        transparent
        animationType="fade"
        onRequestClose={closeMenu}
      >
        <Pressable style={styles.menuBackdrop} onPress={closeMenu}>
          <Pressable style={[styles.menuCard, { maxHeight: "88%" }]} onPress={() => {}}>
            <View style={styles.menuHeader}>
              <Text style={styles.menuTitle}>Paper tint</Text>
              <TouchableOpacity onPress={closeMenu} hitSlop={10}>
                <Feather name="x" size={18} color={colors.onSurface} />
              </TouchableOpacity>
            </View>
            <ScrollView style={{ flexShrink: 1 }} keyboardShouldPersistTaps="handled">
            <View style={styles.tintHint}>
              <Text style={styles.tintHintText}>
                Washes your paper with a colour on every page, and it stays
                in the saved and exported document. Your text keeps its own
                colour.
              </Text>
              {onApplyStationery && !stationeryId ? (
                <TouchableOpacity
                  style={[styles.stPlain, { marginTop: 10 }]}
                  onPress={() => setOpenMenu("monogram")}
                  testID="selection-formatter-tint-pick-paper"
                >
                  <Feather name="layers" size={13} color={colors.brandPrimary} />
                  <Text style={styles.stPlainText}>Pick a paper to tint</Text>
                </TouchableOpacity>
              ) : null}
            </View>
            <View style={styles.tintGrid}>
              <TouchableOpacity
                style={styles.tintClear}
                onPress={() => {
                  setTintColor(null);
                  onApplyPaperTint?.(null);
                }}
                testID="selection-formatter-tint-clear"
              >
                <View style={styles.tintClearSwatch}>
                  <Feather name="x" size={14} color={colors.onSurface} />
                </View>
                <Text style={styles.tintClearLabel}>No tint</Text>
              </TouchableOpacity>
              {PAPER_TINT_SWATCHES.map((sw) => {
                const active = !!tintColor && tintColor.toLowerCase() === sw.color.toLowerCase();
                return (
                  <TouchableOpacity
                    key={sw.key}
                    style={[
                      styles.tintItem,
                      active && styles.tintItemActive,
                    ]}
                    onPress={() => {
                      setTintColor(sw.color);
                      onApplyPaperTint?.(sw.color, tintStrength);
                    }}
                    testID={`selection-formatter-tint-${sw.key}`}
                  >
                    <View
                      style={[
                        styles.tintSwatch,
                        { backgroundColor: sw.color },
                      ]}
                    />
                    <Text style={styles.tintLabel} numberOfLines={1}>
                      {sw.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* --- Strength slider: subtle → bold. */}
            <View style={styles.tintSection}>
              <View style={styles.tintSectionHeader}>
                <Text style={styles.tintSectionLabel}>Strength</Text>
                <Text style={styles.tintSectionValue}>
                  {Math.round(tintStrength * 100)}%
                </Text>
              </View>
              <Slider
                value={Math.round(tintStrength * 100)}
                min={5}
                max={100}
                step={1}
                fillColor={tintColor || colors.brandPrimary}
                thumbColor={tintColor || colors.brandPrimary}
                trackColor={colors.border}
                onChange={(v) => {
                  if (!Number.isFinite(v)) return;
                  setTintStrength(v / 100);
                }}
                onComplete={(v) => {
                  if (!Number.isFinite(v)) return;
                  const next = Math.max(0.05, Math.min(1, v / 100));
                  setTintStrength(next);
                  if (tintColor) onApplyPaperTint?.(tintColor, next);
                }}
                testID="selection-formatter-tint-strength"
              />
              <Text style={styles.tintScaleHint}>
                <Text style={{ fontWeight: "700" }}>Subtle</Text>
                <Text> · gentle brand hint</Text>
                <Text style={{ fontWeight: "700" }}>  →  Bold</Text>
                <Text> · heavy wash for pitch pages</Text>
              </Text>
            </View>

            {/* --- Custom hex: match a client logo exactly. */}
            <View style={styles.tintSection}>
              <Text style={styles.tintSectionLabel}>Custom colour</Text>
              <View style={styles.tintHexRow}>
                <View
                  style={[
                    styles.tintHexSwatch,
                    {
                      backgroundColor: isValidHex(customHex)
                        ? customHex
                        : colors.surfaceSecondary,
                    },
                  ]}
                />
                <TextInput
                  value={customHex}
                  onChangeText={(t) => {
                    // Normalise: always start with '#', uppercase.
                    let next = t.toUpperCase().replace(/[^#0-9A-F]/g, "");
                    if (next && !next.startsWith("#")) next = `#${next}`;
                    if (next.length > 7) next = next.slice(0, 7);
                    setCustomHex(next);
                  }}
                  // Apply inline on return / blur — the writer never
                  // has to find and tap a separate Apply button, and
                  // "nothing happens on swatch tap" confusion goes
                  // away because every valid input applies instantly.
                  onSubmitEditing={() => {
                    if (!isValidHex(customHex)) return;
                    setTintColor(customHex);
                    onApplyPaperTint?.(customHex, tintStrength);
                  }}
                  onBlur={() => {
                    if (!isValidHex(customHex)) return;
                    setTintColor(customHex);
                    onApplyPaperTint?.(customHex, tintStrength);
                  }}
                  returnKeyType="done"
                  placeholder="#RRGGBB"
                  placeholderTextColor={colors.muted}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  style={styles.tintHexInput}
                  maxLength={7}
                  testID="selection-formatter-tint-hex-input"
                />
              </View>
              <Text style={styles.tintScaleHint}>
                Type a 6-digit colour code, like #4F46E5, and tap return.
              </Text>

            </View>
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Logo picker — pick an image, position, size, optional save as
          brand kit default. Inserts the generated HTML snippet via the
          existing onImportHtml plumbing so the logo lands on the
          current page / cover. */}
      <LogoPickerModal
        visible={openMenu === "logo"}
        onClose={closeMenu}
        onInsert={(html) => {
          if (onImportHtml) onImportHtml(html, "same");
          closeMenu();
        }}
      />
    </>
  );
}

function makeStyles(colors: ReturnType<typeof useTheme>["colors"]) {
  return StyleSheet.create({
    rail: {
      position: "absolute",
      left: 0,
      zIndex: 20,
    },
    aaBtn: {
      position: "absolute",
      top: 0,
      left: 0,
      width: AA_SIZE,
      height: AA_SIZE,
      borderRadius: AA_SIZE / 2,
      backgroundColor: colors.brandPrimary,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 2,
      borderColor: "rgba(255,255,255,0.55)",
      shadowColor: colors.brandPrimary,
      shadowOffset: { width: 0, height: 6 },
      elevation: 8,
      zIndex: 20,
    },
    aaGrip: {
      position: "absolute",
      bottom: 6,
      flexDirection: "row",
      gap: 2,
    },
    aaGripDot: {
      width: 3,
      height: 3,
      borderRadius: 2,
      backgroundColor: "rgba(255,255,255,0.6)",
    },
    panelClose: {
      width: 26,
      height: 26,
      borderRadius: 13,
      backgroundColor: colors.surfaceSecondary,
      alignItems: "center",
      justifyContent: "center",
    },
    tab: {
      backgroundColor: colors.brandPrimary,
      paddingVertical: 10,
      paddingHorizontal: 8,
      borderTopRightRadius: 12,
      borderBottomRightRadius: 12,
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      shadowColor: "#000",
      shadowOpacity: 0.15,
      shadowRadius: 6,
      shadowOffset: { width: 1, height: 2 },
      elevation: 3,
    },
    tabText: {
      color: colors.onBrandPrimary,
      fontWeight: "800",
      fontSize: 16,
      letterSpacing: 0.2,
      marginTop: -3,
    },
    tabHint: {
      position: "absolute",
      left: "100%",
      marginLeft: 6,
      top: "50%",
      marginTop: -11,
      backgroundColor: colors.brandPrimary,
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 999,
      shadowColor: "#000",
      shadowOpacity: 0.18,
      shadowRadius: 4,
      shadowOffset: { width: 0, height: 1 },
      elevation: 2,
    },
    tabHintText: {
      color: colors.onBrandPrimary,
      fontSize: 10,
      fontWeight: "800",
      letterSpacing: 0.4,
    },
    panel: {
      backgroundColor: colors.surface,
      borderRadius: 22,
      paddingVertical: 12,
      paddingHorizontal: 12,
      width: 244,
      borderWidth: 1,
      borderColor: colors.border,
      shadowColor: "#2B1A10",
      shadowOpacity: 0.18,
      shadowRadius: 20,
      shadowOffset: { width: 0, height: 8 },
      elevation: 10,
      zIndex: 25,
    },
    panelHeader: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      marginBottom: 6,
    },
    panelBadge: {
      width: 28,
      height: 28,
      borderRadius: 14,
      backgroundColor: colors.brandPrimary,
      alignItems: "center",
      justifyContent: "center",
    },
    panelBadgeText: { color: colors.onBrandPrimary, fontWeight: "800", fontSize: 12 },
    groupLabel: {
      color: colors.muted,
      fontSize: 10.5,
      fontWeight: "800",
      letterSpacing: 1,
      textTransform: "uppercase",
      marginTop: 8,
      marginBottom: 6,
      marginLeft: 2,
    },
    sizeStepRow: { flexDirection: "row", alignItems: "stretch", gap: 6, marginBottom: 6 },
    stepBtn: {
      width: 48,
      minHeight: 48,
      borderRadius: 12,
      backgroundColor: colors.brandTertiary,
      alignItems: "center",
      justifyContent: "center",
      flexDirection: "row",
      gap: 1,
    },
    stepBtnSmall: { color: colors.onBrandTertiary, fontSize: 12, fontWeight: "800" },
    stepBtnBig: { color: colors.onBrandTertiary, fontSize: 17, fontWeight: "800" },
    stepValue: {
      flex: 1,
      borderRadius: 12,
      backgroundColor: colors.surfaceSecondary,
      paddingHorizontal: 10,
      justifyContent: "center",
    },
    tintDot: {
      width: 18,
      height: 18,
      borderRadius: 9,
      borderWidth: 2,
      borderColor: "#FFFFFF",
      shadowColor: "#000",
      shadowOpacity: 0.15,
      shadowRadius: 2,
      shadowOffset: { width: 0, height: 1 },
    },
    importIntro: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 2, gap: 10 },
    importIntroText: { fontSize: 12.5, lineHeight: 18, color: colors.muted },
    importIntroLabel: {
      fontSize: 11,
      fontWeight: "700",
      color: colors.muted,
      letterSpacing: 0.4,
      paddingHorizontal: 14,
      paddingTop: 12,
    },
    panelTitle: {
      flex: 1,
      color: colors.onSurface,
      fontWeight: "700",
      fontSize: 12,
      letterSpacing: 0.4,
      textTransform: "uppercase",
    },
    hint: {
      color: colors.muted,
      fontSize: 11,
      lineHeight: 15,
      marginBottom: 10,
    },
    dropdownRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      minHeight: 48,
      paddingVertical: 8,
      paddingHorizontal: 12,
      borderRadius: 12,
      backgroundColor: colors.surfaceSecondary,
      borderWidth: 0,
      borderColor: colors.border,
      marginBottom: 6,
    },
    importRow: {
      backgroundColor: colors.surfaceSecondary,
      borderColor: colors.brandPrimary,
    },
    dropdownLabelWrap: { flex: 1, marginRight: 6 },
    dropdownLabel: {
      color: colors.muted,
      fontSize: 10,
      fontWeight: "600",
      letterSpacing: 0.3,
      textTransform: "uppercase",
    },
    dropdownValue: { color: colors.onSurface, fontSize: 13, fontWeight: "600" },
    clearBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingVertical: 6,
      paddingHorizontal: 4,
    },
    clearBtnText: {
      color: colors.brandPrimary,
      fontWeight: "600",
      fontSize: 12,
    },
    menuBackdrop: {
      flex: 1,
      backgroundColor: "rgba(0,0,0,0.35)",
      justifyContent: "center",
      alignItems: "center",
      padding: 24,
    },
    menuCard: {
      width: "100%",
      maxWidth: 360,
      backgroundColor: colors.surface,
      borderRadius: 22,
      borderWidth: 1,
      borderColor: colors.border,
      overflow: "hidden",
    },
    importCard: { maxWidth: 420 },
    menuHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    menuTitle: { color: colors.onSurface, fontSize: 15, fontWeight: "700" },
    menuRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    menuRowActive: {
      backgroundColor: colors.brandTertiary,
    },
    menuRowSide: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    menuRowText: { flex: 1, color: colors.onSurface, fontSize: 14 },
    uploadRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
      backgroundColor: colors.surfaceSecondary,
    },
    uploadIcon: {
      width: 28,
      height: 28,
      borderRadius: 6,
      backgroundColor: colors.brandTertiary,
      alignItems: "center",
      justifyContent: "center",
    },
    uploadTitle: {
      color: colors.onSurface,
      fontSize: 13,
      fontWeight: "700",
    },
    uploadHint: {
      color: colors.muted,
      fontSize: 11,
      marginTop: 2,
    },
    lockChip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 3,
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 999,
      backgroundColor: colors.brandTertiary,
    },
    lockChipText: {
      color: colors.onBrandTertiary,
      fontSize: 9,
      fontWeight: "800",
      letterSpacing: 0.5,
    },
    customChip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 3,
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 999,
      backgroundColor: colors.brandTertiary,
    },
    customChipText: {
      color: colors.onBrandTertiary,
      fontSize: 9,
      fontWeight: "800",
      letterSpacing: 0.5,
    },
    importTile: { flex: 1, maxWidth: "50%" },
    importThumb: {
      borderRadius: 10,
      overflow: "hidden",
      borderWidth: 2,
      borderColor: "transparent",
      alignItems: "center",
    },
    importTileName: {
      marginTop: 6,
      fontSize: 12,
      fontWeight: "700",
      color: colors.onSurface,
    },
    stOn: { borderColor: colors.brandPrimary },
    stHead: { paddingHorizontal: 14, paddingTop: 2, gap: 10 },
    stHint: { fontSize: 12.5, lineHeight: 18, color: colors.muted },
    stPlain: {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "flex-start",
      gap: 6,
      paddingHorizontal: 12,
      minHeight: 36,
      borderRadius: 999,
      backgroundColor: colors.brandPrimary + "1F",
    },
    stPlainText: { fontSize: 12.5, fontWeight: "700", color: colors.brandPrimary },
    gridLockBadge: {
      flexDirection: "row",
      alignItems: "center",
      gap: 3,
      alignSelf: "flex-start",
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 999,
      backgroundColor: colors.brandTertiary,
      marginTop: 4,
    },
    gridLockBadgeText: {
      color: colors.onBrandTertiary,
      fontSize: 9,
      fontWeight: "800",
      letterSpacing: 0.5,
    },
    sizeRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 16,
      paddingVertical: 10,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
      gap: 12,
    },
    sizePreview: {
      flex: 1,
      fontWeight: "500",
    },
    sizeLabel: {
      color: colors.muted,
      fontSize: 12,
      fontWeight: "700",
      letterSpacing: 0.4,
      minWidth: 54,
      textAlign: "right",
    },

    // --- Import grid ---
    posRow: {
      flexDirection: "row",
      gap: 6,
      paddingHorizontal: 12,
      paddingTop: 10,
      paddingBottom: 4,
    },
    posChip: {
      flex: 1,
      paddingVertical: 8,
      paddingHorizontal: 6,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      alignItems: "center",
    },
    posChipActive: {
      backgroundColor: colors.brandPrimary,
      borderColor: colors.brandPrimary,
    },
    posChipLabel: {
      color: colors.onSurface,
      fontSize: 13,
      fontWeight: "700",
    },
    posChipLabelActive: { color: colors.onBrandPrimary },
    posChipHint: {
      color: colors.muted,
      fontSize: 10,
      marginTop: 2,
    },
    posChipHintActive: { color: colors.onBrandPrimary, opacity: 0.85 },
    gridHeader: {
      width: "100%",
      paddingTop: 4,
      paddingBottom: 2,
    },
    gridHeaderText: {
      color: colors.muted,
      fontSize: 10,
      fontWeight: "700",
      letterSpacing: 0.5,
      textTransform: "uppercase",
    },
    gridCard: {
      backgroundColor: colors.surfaceSecondary,
      borderRadius: 14,
      padding: 8,
      borderWidth: 1,
      borderColor: colors.border,
      gap: 6,
    },
    gridIcon: {
      borderRadius: 8,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surface,
      marginBottom: 6,
    },
    gridTitle: {
      color: colors.onSurface,
      fontSize: 12,
      fontWeight: "600",
      lineHeight: 15,
    },
    gridTier: {
      color: colors.muted,
      fontSize: 9,
      fontWeight: "700",
      letterSpacing: 0.6,
      textTransform: "uppercase",
      marginTop: 4,
    },
    loading: { paddingVertical: 32, alignItems: "center" },

    // --- Paper tint picker ---
    tintHint: {
      paddingHorizontal: 16,
      paddingTop: 10,
      paddingBottom: 4,
    },
    tintHintText: {
      color: colors.muted,
      fontSize: 12,
      lineHeight: 16,
    },
    tintGrid: {
      flexDirection: "row",
      flexWrap: "wrap",
      padding: 12,
      gap: 10,
    },
    tintClear: {
      width: "30%",
      alignItems: "center",
      gap: 6,
      paddingVertical: 8,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceSecondary,
    },
    tintClearSwatch: {
      width: 38,
      height: 38,
      borderRadius: 19,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      alignItems: "center",
      justifyContent: "center",
    },
    tintClearLabel: {
      color: colors.onSurface,
      fontSize: 11,
      fontWeight: "700",
    },
    tintItem: {
      width: "30%",
      alignItems: "center",
      gap: 6,
      paddingVertical: 8,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceSecondary,
    },
    tintSwatch: {
      width: 38,
      height: 38,
      borderRadius: 19,
      borderWidth: 2,
      borderColor: "rgba(255,255,255,0.6)",
    },
    tintLabel: {
      color: colors.onSurface,
      fontSize: 11,
      fontWeight: "600",
    },
    tintItemActive: {
      borderColor: colors.brandPrimary,
      borderWidth: 2,
    },
    tintSection: {
      paddingHorizontal: 16,
      paddingVertical: 10,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: colors.border,
      marginTop: 4,
      gap: 6,
    },
    tintSectionHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    tintSectionLabel: {
      color: colors.onSurface,
      fontSize: 12,
      fontWeight: "800",
      letterSpacing: 0.4,
    },
    tintSectionValue: {
      color: colors.brandPrimary,
      fontSize: 12,
      fontWeight: "700",
    },
    tintScaleHint: {
      color: colors.muted,
      fontSize: 10,
      lineHeight: 14,
    },
    tintHexRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    tintHexSwatch: {
      width: 28,
      height: 28,
      borderRadius: 6,
      borderWidth: 1,
      borderColor: colors.border,
    },
    tintHexInput: {
      flex: 1,
      paddingHorizontal: 10,
      paddingVertical: 8,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 8,
      color: colors.onSurface,
      fontFamily: "Menlo",
      fontSize: 13,
      backgroundColor: colors.surfaceSecondary,
    },
    tintHexApply: {
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 8,
      backgroundColor: colors.brandPrimary,
    },
    tintHexApplyDisabled: {
      opacity: 0.4,
    },
    tintHexApplyText: {
      color: colors.onBrandPrimary,
      fontSize: 12,
      fontWeight: "800",
    },
    tintNoPaperHint: {
      marginTop: 8,
      padding: 10,
      borderRadius: 8,
      backgroundColor: colors.brandTertiary,
      borderWidth: 1,
      borderColor: colors.brandPrimary,
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 8,
    },
    tintNoPaperHintText: {
      flex: 1,
      color: colors.onSurface,
      fontSize: 11,
      lineHeight: 15,
      fontWeight: "600",
    },
  });
}
