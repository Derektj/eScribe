// Cover Options — a skippable step (badge "C") between Fonts (3) and
// Home (H). The eight bundled Cover Options ship with every version
// starting v1.00 as free extras on top of a document. Writers can
// pick one and customise:
//   • Background / accent / text / muted colours (curated palettes)
//   • H1 font family (open-source shortlist)
//   • Orientation (portrait ⇄ landscape)
//   • Every [Placeholder Text] token, live-editable
//
// Whatever they pick is stored on writer-prefs so the Home Go button
// prepends the customised cover to the freshly created document.

import Feather from "@react-native-vector-icons/feather";
import { useQuery } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { useBottomTabBarHeight } from "expo-router/build/react-navigation/bottom-tabs";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import {
  Gesture,
  GestureDetector,
  GestureHandlerRootView,
} from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { openVersions, TierLockButton } from "@/src/components/tier-lock-button";
import { useEntitlements } from "@/src/lib/entitlements";
import {
  EditorScrollRail,
  type RailHeading,
} from "@/src/components/editor/editor-scroll-rail";
import { TIER_INFO, type Tier } from "@/src/lib/iap";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppHeader } from "@/src/components/app-header";
import { CoverArtStudio } from "@/src/components/cover-art-studio";
import {
  CoverColourGrid,
  MoreColoursTile,
} from "@/src/components/cover-colour-grid";
import { FontPreviewImage } from "@/src/components/font-preview-image";
import { api } from "@/src/lib/api";
import { useBackground } from "@/src/lib/background";
import {
  buildCoverPreviewHtml,
  COVER_FONTS,
  COVER_PALETTES,
  customiseCoverHtml,
  extractPlaceholders,
} from "@/src/lib/cover-customize";
import { withEmbeddedFonts } from "@/src/lib/font-embed";
import { coverRepeatsOnEveryPage } from "@/src/lib/cover-frame";
import {
  deleteCoverPreset,
  presetsFor,
  saveCoverPreset,
  type CoverPreset,
} from "@/src/lib/cover-presets";
import { usesNativeTabs } from "@/src/navigation";
import {
  defaultCoverConfig,
  useWriterPrefs,
  type CoverConfig,
  type CoverOrientation,
} from "@/src/lib/writer-prefs";
import { makeStyles, mee, spacing, tierStyles, useTheme } from "@/src/theme";
import { AppScrollView as ScrollView } from "@/src/components/app-scroll-view";
import { StepEyebrow } from "@/src/components/step-eyebrow";

// react-native-webview isn't available on the react-native-web build,
// so we import it lazily and only render it on native. On web we fall
// back to a lightweight styled preview built from the CoverConfig.
let WebViewImpl: any = null;
if (Platform.OS !== "web") {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    WebViewImpl = require("react-native-webview").WebView;
  } catch {
    WebViewImpl = null;
  }
}

type CoverListItem = {
  id: string;
  name: string;
  category: string;
  min_tier: string;
  icon: string;
  description: string;
  type?: string;
  palette?: string | null;
};

// ─── Covers list (redesigned) ────────────────────────────────────────
//
// 34 covers are 8 kinds (Book, Report, Résumé…) each with colour
// styles. Instead of one long list of near-identical rows, each kind is
// one card: a live mini cover on the left, the kind's description, a
// row of colour-style swatches, and "Customise & use". Nothing is
// removed: every cover is still one tap away (swatch → preview →
// Customise opens the same editor as before).

const C_INK = "#1C1917";
const C_MUTED = "#78716C";
const C_CARD = "#FFFFFF";
const C_SHADOW = {
  shadowColor: "#7C2D12",
  shadowOpacity: 0.07,
  shadowRadius: 14,
  shadowOffset: { width: 0, height: 6 },
  elevation: 3,
};

// Palette names the generated cover styles use (backend PALETTES).
const STYLE_SWATCH: Record<string, { bg: string; accent: string }> = {
  "Ink & Fire": { bg: "#111111", accent: "#E63946" },
  "Cobalt & Mustard": { bg: "#1E3A8A", accent: "#FBBF24" },
  "Oxblood & Rose": { bg: "#7F1D1D", accent: "#F472B6" },
  "Emerald & Brass": { bg: "#064E3B", accent: "#D4AF37" },
  "Chalk & Magma": { bg: "#FFFFFF", accent: "#EA580C" },
  "Peacock & Coral": { bg: "#164E63", accent: "#FB7185" },
};
const CLASSIC_SWATCH = { bg: "#FBF6EA", accent: "#3D2817" };

const COVER_W = 940; // covers are drawn 940px wide
const COVER_H = Math.round(COVER_W * 1.414);
const THUMB_W = 108;
const THUMB_H = Math.round(THUMB_W * 1.414);

function coverThumbHtml(html: string) {
  const k = (THUMB_W / COVER_W).toFixed(4);
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no"><style>html,body{margin:0;padding:0;width:${THUMB_W}px;height:${THUMB_H}px;overflow:hidden;background:#fff}.wrap{width:${COVER_W}px;height:${COVER_H}px;overflow:hidden;transform:scale(${k});transform-origin:0 0}.wrap>section,.wrap>.mee-cover{min-height:${COVER_H}px!important;height:${COVER_H}px;box-sizing:border-box}</style></head><body><div class="wrap">${html}</div></body></html>`;
}

type CoverKind = {
  key: string;
  name: string;
  icon: string;
  description: string;
  styles: CoverListItem[]; // classic first, then colour styles
};

function styleLabel(c: CoverListItem) {
  if (c.palette) return c.palette;
  const m = c.description?.match(/·\s*(.+)$/);
  return m && /variant/i.test(c.description) ? m[1] : "Classic";
}

const CoverThumb = memo(function CoverThumb({ id }: { id: string }) {
  const { data } = useQuery({
    queryKey: ["template", id],
    queryFn: () => api.getTemplate(id),
    staleTime: 30 * 60 * 1000,
    enabled: !!id,
  });
  const html = data?.html ? coverThumbHtml(data.html) : null;
  if (!html) {
    return (
      <View style={cs.thumbLoading}>
        <ActivityIndicator accessibilityLabel="Loading" color={mee.orange} />
      </View>
    );
  }
  if (WebViewImpl) {
    return (
      <WebViewImpl
        key={id}
        originWhitelist={["*"]}
        source={{ html }}
        style={{ width: THUMB_W, height: THUMB_H, backgroundColor: "#fff" }}
        scrollEnabled={false}
        pointerEvents="none"
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
      />
    );
  }
  return (
    <iframe
      key={id}
      srcDoc={html}
      title={id}
      width={THUMB_W}
      height={THUMB_H}
      style={{ border: 0, display: "block", pointerEvents: "none" } as any}
    />
  );
});

function KindCard({
  kind,
  chosenId,
  onOpen,
}: {
  kind: CoverKind;
  chosenId: string;
  onOpen: (id: string) => void;
}) {
  const chosenHere = kind.styles.find((s) => s.id === chosenId);
  const [shownId, setShownId] = useState(chosenHere?.id ?? kind.styles[0].id);
  // Follow the chosen cover when it changes from the editor.
  const shown = kind.styles.find((s) => s.id === shownId) ?? kind.styles[0];
  const inUse = !!chosenHere;
  const tier = TIER_INFO[(shown.min_tier || "blueprint") as Tier]?.name ?? "";

  return (
    <View
      style={[cs.kind, inUse && cs.kindInUse]}
      testID={`cover-kind-${kind.key}`}
    >
      <Pressable
        onPress={() => onOpen(shown.id)}
        style={({ pressed }) => [cs.thumb, pressed && { opacity: 0.85 }]}
        testID={`cover-option-${shown.id}`}
        accessibilityLabel={`${kind.name}, ${styleLabel(shown)}. Customise`}
      >
        <CoverThumb id={shown.id} />
      </Pressable>

      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={cs.kindTop}>
          <Feather name={kind.icon as any} size={14} color={mee.orange} />
          <Text style={cs.kindName} numberOfLines={1}>
            {kind.name}
          </Text>
          {inUse ? (
            <View style={cs.inUse}>
              <Feather name="check" size={10} color="#fff" />
              <Text style={cs.inUseText}>IN USE</Text>
            </View>
          ) : null}
        </View>
        <Text style={cs.kindDesc} numberOfLines={2}>
          {kind.description}
        </Text>

        <View style={cs.swatchRow}>
          {kind.styles.map((s) => {
            const sw = s.palette
              ? (STYLE_SWATCH[s.palette] ?? CLASSIC_SWATCH)
              : CLASSIC_SWATCH;
            const on = s.id === shown.id;
            const picked = s.id === chosenId;
            return (
              <Pressable
                key={s.id}
                onPress={() => setShownId(s.id)}
                hitSlop={4}
                style={[cs.swatch, on && cs.swatchOn]}
                testID={`cover-style-${s.id}`}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`${kind.name} ${styleLabel(s)}`}
              >
                <View style={[cs.swatchFill, { backgroundColor: sw.bg }]}>
                  <View
                    style={[cs.swatchAccent, { backgroundColor: sw.accent }]}
                  />
                </View>
                {picked ? (
                  <View style={cs.swatchTick}>
                    <Feather name="check" size={8} color="#fff" />
                  </View>
                ) : null}
              </Pressable>
            );
          })}
        </View>
        <Text style={cs.styleName} numberOfLines={1}>
          {styleLabel(shown)}
          <Text style={cs.styleMeta}>
            {"  ·  "}
            {kind.styles.length} {kind.styles.length === 1 ? "style" : "styles"}
            {tier ? `  ·  ${tier}` : ""}
          </Text>
        </Text>

        <Pressable
          onPress={() => onOpen(shown.id)}
          style={({ pressed }) => [
            cs.useBtn,
            shown.id === chosenId && cs.useBtnGhost,
            pressed && { opacity: 0.85 },
          ]}
          testID={`cover-use-${shown.id}`}
        >
          <Feather
            name="sliders"
            size={13}
            color={shown.id === chosenId ? mee.orange : "#fff"}
          />
          <Text
            style={[cs.useText, shown.id === chosenId && { color: mee.orange }]}
          >
            {shown.id === chosenId ? "Edit this cover" : "Customise & use"}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

export default function CoverOptionsScreen() {
  const insets = useSafeAreaInsets();
  const tabBarHeight = useBottomTabBarHeight() ?? 0;
  const bottomChrome = usesNativeTabs ? insets.bottom : 0;
  const { bg } = useBackground();
  const prefs = useWriterPrefs();
  const { width: winW, height: winH } = useWindowDimensions();
  const short = winH < 500;

  const [detailsOpen, setDetailsOpen] = useState(false);
  const [editingId, setEditingId] = useState<string>("");
  const [studioOpen, setStudioOpen] = useState(false);
  const [kindFilter, setKindFilter] = useState<string>("all");

  const { data: templates, isLoading } = useQuery({
    queryKey: ["templates"],
    queryFn: () => api.listTemplates(),
  });

  const covers = useMemo<CoverListItem[]>(
    () =>
      (templates ?? [])
        .filter((t) => (t.type ?? "").toLowerCase() === "cover")
        .map((t) => ({ ...t }) as CoverListItem),
    [templates],
  );

  const kinds = useMemo<CoverKind[]>(() => {
    const map = new Map<string, CoverKind>();
    for (const c of covers) {
      const base = c.name.split(" · ")[0].trim();
      const key = base.toLowerCase().replace(/[^a-z]+/g, "-");
      let k = map.get(key);
      if (!k) {
        k = {
          key,
          name: base,
          icon: c.icon,
          description: c.description,
          styles: [],
        };
        map.set(key, k);
      }
      const isClassic = !/ · v\d+$/i.test(c.name);
      if (isClassic) {
        k.icon = c.icon;
        k.description = c.description;
        k.styles.unshift(c);
      } else {
        k.styles.push(c);
      }
    }
    return [...map.values()];
  }, [covers]);

  const shownKinds =
    kindFilter === "all" ? kinds : kinds.filter((k) => k.key === kindFilter);
  const selectedCover = covers.find((c) => c.id === prefs.coverOptionId);
  const photoCover = !!prefs.coverOptionId?.startsWith("coverart_");
  const hasCover = !!selectedCover || photoCover;

  const openEditor = (id: string) => {
    setEditingId(id);
    setDetailsOpen(true);
  };

  const skip = async () => {
    await prefs.setCoverOptionId("");
    await prefs.setCoverConfig(defaultCoverConfig());
  };

  const contentW = Math.min(winW - insets.left - insets.right, 760);

  // Thin scroll rail (same as Documents / Fonts / Drive), with a tick per kind.
  const listRef = useAnimatedRef<Animated.FlatList<CoverKind>>();
  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });
  const [viewportH, setViewportH] = useState(0);
  const [contentH, setContentH] = useState(0);
  const [headerH, setHeaderH] = useState(0);
  const [cardH, setCardH] = useState<Record<string, number>>({});

  // Drive's Cover shortcut lands here with ?focus=current: open the
  // cover in use straight in its editor, or jump to the styles when
  // there is none yet. k changes per tap so repeat taps work.
  const params = useLocalSearchParams<{ focus?: string; k?: string }>();
  const handledFocus = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (params.focus !== "current" || !params.k || isLoading) return;
    if (handledFocus.current === params.k) return;
    handledFocus.current = params.k;
    setKindFilter("all");
    if (selectedCover) {
      openEditor(selectedCover.id);
    } else if (photoCover) {
      setStudioOpen(true);
    } else if (headerH > 0) {
      listRef.current?.scrollToOffset({ offset: headerH - 8, animated: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.focus, params.k, isLoading, headerH]);
  const railHeadings = useMemo<RailHeading[]>(() => {
    let y = headerH;
    return shownKinds.map((k) => {
      const h = { y, level: 1, text: k.name };
      y += (cardH[k.key] ?? 200) + 12;
      return h;
    });
  }, [shownKinds, cardH, headerH]);

  const header = (
    <View onLayout={(e) => setHeaderH(e.nativeEvent.layout.height)}>
      <View style={cs.hero}>
        <StepEyebrow step={4} label="Optional" />
        <Text style={cs.title}>Covers</Text>
        <Text style={[cs.lede, short && { display: "none" }]}>
          A title page for the front of your next document. Every cover is free
          and you can change its colours, font and text.
        </Text>
      </View>

      {/* Your cover: what's in use, with edit / remove / skip */}
      <View style={cs.current}>
        <LinearGradient
          colors={[mee.orangeLight, mee.orange, mee.orangeDeep]}
          locations={[0, 0.6, 1]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <View style={cs.currentGloss} pointerEvents="none" />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={cs.currentLabel}>YOUR COVER</Text>
          <Text style={cs.currentName} numberOfLines={1}>
            {selectedCover
              ? selectedCover.name
              : photoCover
                ? "Custom photo cover"
                : "No cover"}
          </Text>
          <Text style={cs.currentHint} numberOfLines={1}>
            {hasCover
              ? "Added to the front when you tap Start writing"
              : prefs.coverStepDone
                ? "Step done. Your document starts on page one"
                : "Pick a style below, or carry on without one"}
          </Text>
        </View>
        {selectedCover ? (
          <Pressable
            onPress={() => openEditor(selectedCover.id)}
            style={cs.currentBtn}
            testID="cover-current-edit"
          >
            <Feather name="sliders" size={14} color={mee.orange} />
            <Text style={cs.currentBtnText}>Edit</Text>
          </Pressable>
        ) : null}
        {hasCover ? (
          <Pressable
            onPress={() => {
              skip();
              // Clearing counts as an active choice of "none".
              prefs.setCoverStepDone(true);
            }}
            style={cs.currentBtnGhost}
            testID="cover-option-skip"
            accessibilityLabel="Remove cover"
          >
            <Feather name="x" size={15} color="#fff" />
          </Pressable>
        ) : (
          <Pressable
            onPress={() => prefs.setCoverStepDone(true)}
            disabled={prefs.coverStepDone}
            style={[cs.currentBtn, prefs.coverStepDone && { opacity: 0.9 }]}
            testID="cover-option-nocover-pill"
            accessibilityLabel={
              prefs.coverStepDone
                ? "No cover, step done"
                : "Continue without a cover"
            }
          >
            <Feather
              name={prefs.coverStepDone ? "check-circle" : "skip-forward"}
              size={14}
              color={mee.orange}
            />
            <Text style={cs.currentBtnText}>
              {prefs.coverStepDone ? "Done" : "Skip"}
            </Text>
          </Pressable>
        )}
      </View>

      {/* Cover Art Studio: photo covers */}
      <Pressable
        style={({ pressed }) => [cs.studio, pressed && { opacity: 0.9 }]}
        onPress={() => setStudioOpen(true)}
        testID="cover-option-studio"
      >
        <View style={cs.studioIcon}>
          <Feather name="camera" size={18} color="#fff" />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Text style={cs.studioTitle}>Cover Art Studio</Text>
            <View style={cs.newBadge}>
              <Text style={cs.newBadgeText}>NEW</Text>
            </View>
          </View>
          <Text style={cs.studioHint} numberOfLines={2}>
            Turn any photo into a full-page cover with your title.
          </Text>
        </View>
        <Feather name="arrow-right" size={18} color={mee.orangeGlow} />
      </Pressable>

      {/* Kind filter */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={cs.chipRow}
        style={{ flexGrow: 0 }}
        testID="cover-kind-chips"
      >
        {[
          { key: "all", name: "All", n: covers.length },
          ...kinds.map((k) => ({
            key: k.key,
            name: k.name,
            n: k.styles.length,
          })),
        ].map((c) => {
          const on = kindFilter === c.key;
          return (
            <Pressable
              key={c.key}
              onPress={() => setKindFilter(c.key)}
              style={[cs.chip, on && cs.chipOn]}
              testID={`cover-kind-chip-${c.key}`}
            >
              <Text style={[cs.chipText, on && cs.chipTextOn]}>{c.name}</Text>
              <Text style={[cs.chipCount, on && cs.chipCountOn]}>{c.n}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      <Text style={cs.sectionLabel}>
        TAP A COLOUR TO PREVIEW · {kinds.length} KINDS · {covers.length} COVERS
      </Text>
    </View>
  );

  return (
    <View
      style={[cs.container, { backgroundColor: bg, paddingTop: insets.top }]}
    >
      <AppHeader />

      {isLoading ? (
        <View style={cs.center}>
          <ActivityIndicator accessibilityLabel="Loading" color={mee.orange} />
        </View>
      ) : (
        <View style={{ flex: 1 }}>
          <Animated.FlatList
            ref={listRef}
            onScroll={onScroll}
            scrollEventThrottle={16}
            showsVerticalScrollIndicator={false}
            onLayout={(e) => setViewportH(e.nativeEvent.layout.height)}
            onContentSizeChange={(_w: number, h: number) => setContentH(h)}
            data={shownKinds}
            keyExtractor={(k) => k.key}
            renderItem={({ item }) => (
              <View
                onLayout={(e) => {
                  const h = e.nativeEvent.layout.height;
                  setCardH((m) =>
                    m[item.key] === h ? m : { ...m, [item.key]: h },
                  );
                }}
              >
                <KindCard
                  kind={item}
                  chosenId={prefs.coverOptionId}
                  onOpen={openEditor}
                />
              </View>
            )}
            extraData={prefs.coverOptionId}
            style={{ alignSelf: "center", width: contentW }}
            contentContainerStyle={{
              paddingBottom: 24 + tabBarHeight + bottomChrome,
            }}
            ListHeaderComponent={header}
            ListEmptyComponent={
              <View style={cs.center}>
                <Text style={cs.lede}>
                  No cover options available right now.
                </Text>
              </View>
            }
            testID="cover-options-list"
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
            accent={mee.orange}
          />
        </View>
      )}

      <CoverEditor
        visible={detailsOpen}
        onClose={() => setDetailsOpen(false)}
        coverId={editingId}
        allCovers={covers}
      />

      <CoverArtStudio
        visible={studioOpen}
        onClose={() => setStudioOpen(false)}
      />
    </View>
  );
}

const cs = tierStyles(() => ({
  container: { flex: 1 },
  center: { padding: 40, alignItems: "center", justifyContent: "center" },
  hero: {
    paddingLeft: 20,
    paddingRight: 28,
    paddingTop: 14,
    paddingBottom: 12,
  },
  title: {
    color: C_INK,
    fontSize: 30,
    fontWeight: "800",
    letterSpacing: -0.8,
    marginTop: 2,
  },
  lede: { color: C_MUTED, fontSize: 14, lineHeight: 20, marginTop: 4 },

  current: {
    marginHorizontal: 20,
    borderRadius: 22,
    overflow: "hidden",
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 14,
    paddingLeft: 16,
    paddingRight: 12,
    shadowColor: mee.orange,
    shadowOpacity: 0.3,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  currentGloss: {
    position: "absolute",
    top: -40,
    right: -30,
    width: 150,
    height: 150,
    borderRadius: 75,
    backgroundColor: "rgba(255,255,255,0.12)",
  },
  currentLabel: {
    color: "rgba(255,255,255,0.85)",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1.6,
  },
  currentName: { color: "#fff", fontSize: 19, fontWeight: "900", marginTop: 2 },
  currentHint: { color: "rgba(255,255,255,0.85)", fontSize: 12, marginTop: 2 },
  currentBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    height: 36,
    paddingHorizontal: 12,
    borderRadius: 18,
    backgroundColor: "#fff",
  },
  currentBtnText: { color: mee.orange, fontSize: 13, fontWeight: "800" },
  currentBtnGhost: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.2)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.35)",
  },

  studio: {
    marginHorizontal: 20,
    marginTop: 12,
    borderRadius: 18,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    backgroundColor: C_INK,
  },
  studioIcon: {
    width: 40,
    height: 40,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: mee.orange,
  },
  studioTitle: { color: "#fff", fontSize: 15, fontWeight: "800" },
  studioHint: { color: "rgba(255,255,255,0.65)", fontSize: 12, marginTop: 2 },
  newBadge: {
    backgroundColor: mee.orangeGlow,
    borderRadius: 6,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  newBadgeText: {
    color: C_INK,
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 0.8,
  },

  chipRow: { gap: 8, paddingHorizontal: 20, paddingTop: 16, paddingBottom: 4 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 34,
    paddingHorizontal: 13,
    borderRadius: 17,
    backgroundColor: C_CARD,
    borderWidth: 1,
    borderColor: "rgba(28,25,23,0.08)",
  },
  chipOn: { backgroundColor: C_INK, borderColor: C_INK },
  chipText: { color: C_INK, fontSize: 13, fontWeight: "700" },
  chipTextOn: { color: "#fff" },
  chipCount: { color: C_MUTED, fontSize: 12, fontWeight: "700" },
  chipCountOn: { color: mee.orangeGlow },
  sectionLabel: {
    color: C_MUTED,
    fontSize: 10.5,
    fontWeight: "800",
    letterSpacing: 1.4,
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 8,
  },

  kind: {
    marginHorizontal: 20,
    marginBottom: 12,
    padding: 12,
    gap: 14,
    flexDirection: "row",
    borderRadius: 22,
    backgroundColor: C_CARD,
    borderWidth: 1.5,
    borderColor: "rgba(28,25,23,0.05)",
    ...C_SHADOW,
  },
  kindInUse: { borderColor: mee.orange, backgroundColor: mee.orangeWash },
  thumb: {
    width: THUMB_W,
    height: THUMB_H,
    borderRadius: 8,
    overflow: "hidden",
    backgroundColor: "#F5F5F4",
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.08)",
  },
  thumbLoading: { flex: 1, alignItems: "center", justifyContent: "center" },
  kindTop: { flexDirection: "row", alignItems: "center", gap: 6 },
  kindName: { color: C_INK, fontSize: 17, fontWeight: "800", flexShrink: 1 },
  inUse: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: mee.orange,
    borderRadius: 8,
    paddingHorizontal: 6,
    paddingVertical: 2,
    marginLeft: "auto",
  },
  inUseText: {
    color: "#fff",
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 0.8,
  },
  kindDesc: { color: C_MUTED, fontSize: 12.5, lineHeight: 17, marginTop: 3 },
  swatchRow: { flexDirection: "row", flexWrap: "wrap", gap: 7, marginTop: 10 },
  swatch: {
    width: 28,
    height: 28,
    borderRadius: 14,
    padding: 2,
    borderWidth: 2,
    borderColor: "transparent",
  },
  swatchOn: { borderColor: mee.orange },
  swatchFill: {
    flex: 1,
    borderRadius: 12,
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(0,0,0,0.2)",
    alignItems: "flex-end",
    justifyContent: "flex-end",
  },
  swatchAccent: { width: "50%", height: "50%" },
  swatchTick: {
    position: "absolute",
    right: -4,
    top: -4,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: mee.orange,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: "#fff",
  },
  styleName: { color: C_INK, fontSize: 12.5, fontWeight: "800", marginTop: 8 },
  styleMeta: { color: C_MUTED, fontWeight: "600" },
  useBtn: {
    marginTop: 10,
    height: 36,
    borderRadius: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: mee.orange,
  },
  useBtnGhost: { backgroundColor: mee.orangeTint },
  useText: { color: "#fff", fontSize: 13, fontWeight: "800" },
}));

// ---------------------------------------------------------------------
// Cover editor modal — the customisation panel.
// ---------------------------------------------------------------------

function CoverEditor({
  visible,
  onClose,
  coverId,
  allCovers,
}: {
  visible: boolean;
  onClose: () => void;
  coverId: string;
  allCovers: CoverListItem[];
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const prefs = useWriterPrefs();

  // Swipe down on the header / handle to close, like a native sheet.
  const dragY = useSharedValue(0);
  useEffect(() => {
    if (visible) dragY.value = 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);
  const dragStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: dragY.value }],
  }));
  const pan = Gesture.Pan()
    .activeOffsetY(6)
    .onUpdate((e) => {
      dragY.value = Math.max(0, e.translationY);
    })
    .onEnd((e) => {
      if (dragY.value > 110 || e.velocityY > 900) {
        dragY.value = withTiming(900, { duration: 180 });
        runOnJS(onClose)();
      } else {
        dragY.value = withSpring(0, { damping: 18, stiffness: 220 });
      }
    });

  const { data: full } = useQuery({
    queryKey: ["template", coverId],
    queryFn: () => api.getTemplate(coverId),
    enabled: visible && !!coverId,
  });

  // Load existing config for THIS cover when opening, otherwise start
  // from a fresh default so palettes look sane.
  const [config, setConfig] = useState<CoverConfig>(defaultCoverConfig());
  const [presets, setPresets] = useState<CoverPreset[]>([]);
  const [savingPreset, setSavingPreset] = useState(false);
  const [presetName, setPresetName] = useState("");
  const [gridOpen, setGridOpen] = useState(false);
  // Saving new looks comes with Studio. Ones already saved stay usable.
  const canSavePreset = useEntitlements().has("cover_presets_device");
  const seeVersions = () => {
    onClose();
    // iOS drops a page change made while the sheet is still closing.
    setTimeout(openVersions, 450);
  };

  useEffect(() => {
    if (!visible) return;
    // If the writer already has this cover as their chosen option,
    // seed the editor with their persisted config so they can iterate.
    if (prefs.coverOptionId === coverId) {
      setConfig({ ...defaultCoverConfig(), ...prefs.coverConfig });
    } else {
      setConfig(defaultCoverConfig());
    }
    setSavingPreset(false);
    setPresetName("");
    setGridOpen(false);
  }, [coverId, prefs.coverOptionId, prefs.coverConfig, visible]);

  const reloadPresets = useCallback(async () => {
    if (!coverId) return;
    setPresets(await presetsFor(coverId));
  }, [coverId]);

  useEffect(() => {
    if (visible && coverId) reloadPresets();
  }, [visible, coverId, reloadPresets]);

  const placeholders = useMemo(
    () => (full?.html ? extractPlaceholders(full.html) : []),
    [full?.html],
  );

  const applyPalette = (p: (typeof COVER_PALETTES)[number]) => {
    setConfig((prev) => ({
      ...prev,
      bg: p.bg,
      ink: p.ink,
      accent: p.accent,
      muted: p.muted,
    }));
  };

  const applyOverride = (token: string, value: string) => {
    setConfig((prev) => ({
      ...prev,
      overrides: { ...prev.overrides, [token]: value },
    }));
  };

  const applyFont = (family: string) => {
    setConfig((prev) => ({ ...prev, fontFamily: family }));
  };

  const setOrientation = (o: CoverOrientation) =>
    setConfig((prev) => ({ ...prev, orientation: o }));

  // Reset all customisation back to the cover's original look. Keeps
  // orientation because that is a document-level intent, not a colour
  // tweak — writers rarely intend to lose it.
  const resetConfig = () => {
    const keepOrientation = config.orientation;
    setConfig({ ...defaultCoverConfig(), orientation: keepOrientation });
  };

  // Persist the current config as a named preset for one-tap reuse.
  const commitPreset = async () => {
    if (!canSavePreset) return;
    const trimmed = presetName.trim() || `Preset ${presets.length + 1}`;
    await saveCoverPreset(trimmed, coverId, config);
    setSavingPreset(false);
    setPresetName("");
    reloadPresets();
  };

  const applyPreset = (p: CoverPreset) => {
    setConfig({ ...defaultCoverConfig(), ...p.config });
  };

  const removePreset = async (p: CoverPreset) => {
    const confirmed = await new Promise<boolean>((resolve) => {
      if (Platform.OS === "web") {
        resolve(window.confirm(`Delete preset "${p.name}"?`));
      } else {
        Alert.alert("Delete preset", `Delete "${p.name}"?`, [
          { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
          {
            text: "Delete",
            style: "destructive",
            onPress: () => resolve(true),
          },
        ]);
      }
    });
    if (!confirmed) return;
    await deleteCoverPreset(p.id);
    reloadPresets();
  };

  const save = async () => {
    await prefs.setCoverOptionId(coverId);
    await prefs.setCoverConfig(config);
    onClose();
  };

  const [previewHtml, setPreviewHtml] = useState("");
  useEffect(() => {
    if (!full?.html) {
      setPreviewHtml("");
      return;
    }
    let alive = true;
    void withEmbeddedFonts(buildCoverPreviewHtml(full.html, config)).then((page) => {
      if (alive) setPreviewHtml(page);
    });
    return () => {
      alive = false;
    };
  }, [full?.html, config]);

  const cover = allCovers.find((c) => c.id === coverId);

  // The cover's own colours (its --mee-* block), so the colour grid can
  // show what is in use before the writer has changed anything.
  const baseColours = useMemo(() => {
    const grab = (name: string) =>
      full?.html
        ?.match(new RegExp(`--mee-${name}\\s*:\\s*([^;"']+)`, "i"))?.[1]
        ?.trim() ?? "";
    return {
      bg: grab("bg"),
      ink: grab("ink"),
      accent: grab("accent"),
      muted: grab("muted"),
    };
  }, [full?.html]);

  const hasCustomColours =
    !!(config.bg || config.ink || config.accent) &&
    !COVER_PALETTES.some(
      (p) =>
        p.bg === config.bg &&
        p.ink === config.ink &&
        p.accent === config.accent &&
        p.muted === config.muted,
    );

  const activePaletteKey = COVER_PALETTES.find(
    (p) =>
      p.bg === config.bg &&
      p.ink === config.ink &&
      p.accent === config.accent &&
      p.muted === config.muted,
  )?.key;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <GestureHandlerRootView style={{ flex: 1 }}>
        <Pressable style={styles.editorBackdrop} onPress={onClose}>
          <Animated.View
            style={[{ maxHeight: "94%", width: "100%" }, dragStyle]}
          >
            <Pressable
              style={[
                styles.editorSheet,
                {
                  maxHeight: "100%",
                  paddingBottom: Math.max(insets.bottom, spacing.lg),
                },
              ]}
              onPress={() => {}}
            >
              <GestureDetector gesture={pan}>
                <View testID="cover-editor-grab">
                  <View style={styles.editorHandle} />
                  <View style={styles.editorHead}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.editorEyebrow}>COVER OPTION</Text>
                      <Text style={styles.editorTitle}>
                        {cover?.name ?? "Customise"}
                      </Text>
                    </View>
                    <TouchableOpacity
                      onPress={resetConfig}
                      hitSlop={12}
                      style={styles.headResetBtn}
                      testID="cover-editor-reset"
                    >
                      <Feather
                        name="rotate-ccw"
                        size={13}
                        color={colors.muted}
                      />
                      <Text style={styles.headResetText}>Reset</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={onClose}
                      hitSlop={12}
                      style={{ marginLeft: 12 }}
                    >
                      <Feather name="x" size={22} color={colors.onSurface} />
                    </TouchableOpacity>
                  </View>
                </View>
              </GestureDetector>

              <KeyboardAwareScrollView
                style={{ flexGrow: 1, flexShrink: 1 }}
                contentContainerStyle={{ paddingBottom: spacing.lg }}
                keyboardShouldPersistTaps="handled"
                // Push the focused input ~24pt above the keyboard so the
                // writer can still see the label + a line of breathing room
                // while typing.
                bottomOffset={24}
              >
                {/* Preview */}
                <View style={styles.previewFrame}>
                  {previewHtml && WebViewImpl ? (
                    <WebViewImpl
                      originWhitelist={["*"]}
                      source={{ html: previewHtml }}
                      style={styles.preview}
                      scrollEnabled={false}
                    />
                  ) : previewHtml ? (
                    <WebPreview config={config} coverName={cover?.name ?? ""} />
                  ) : (
                    <View style={styles.previewLoading}>
                      <ActivityIndicator accessibilityLabel="Loading" color={colors.brandPrimary} />
                    </View>
                  )}
                </View>

                {/* Orientation */}
                <Text style={styles.groupLabel}>ORIENTATION</Text>
                {coverRepeatsOnEveryPage(coverId) ? (
                  <View
                    style={styles.repeatBanner}
                    testID="cover-repeat-banner"
                  >
                    <Feather
                      name="layers"
                      size={12}
                      color={colors.brandPrimary}
                    />
                    <Text style={styles.repeatBannerText}>
                      This cover&apos;s palette repeats as a subtle frame on
                      every page — perfect for résumés and cover letters.
                    </Text>
                  </View>
                ) : null}
                <View style={styles.segmentRow}>
                  {(["portrait", "landscape"] as CoverOrientation[]).map(
                    (o) => {
                      const active = config.orientation === o;
                      return (
                        <TouchableOpacity
                          key={o}
                          style={[
                            styles.segment,
                            active && styles.segmentActive,
                          ]}
                          onPress={() => setOrientation(o)}
                          testID={`cover-orient-${o}`}
                        >
                          <Feather
                            name={o === "portrait" ? "smartphone" : "tablet"}
                            size={14}
                            color={
                              active ? colors.onBrandPrimary : colors.onSurface
                            }
                            style={
                              o === "landscape"
                                ? { transform: [{ rotate: "-90deg" }] }
                                : undefined
                            }
                          />
                          <Text
                            style={[
                              styles.segmentText,
                              active && styles.segmentTextActive,
                            ]}
                          >
                            {o === "portrait" ? "Portrait" : "Landscape"}
                          </Text>
                        </TouchableOpacity>
                      );
                    },
                  )}
                </View>

                {/* Palette */}
                <Text style={styles.groupLabel}>PALETTE</Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ paddingHorizontal: spacing.xl }}
                >
                  {/* All colours: first, so it is seen without scrolling. */}
                  <MoreColoursTile
                    open={gridOpen}
                    active={hasCustomColours}
                    onPress={() => setGridOpen((o) => !o)}
                  />
                  {COVER_PALETTES.map((p) => {
                    const active = activePaletteKey === p.key;
                    return (
                      <TouchableOpacity
                        key={p.key}
                        style={[styles.swatch, active && styles.swatchActive]}
                        onPress={() => applyPalette(p)}
                        testID={`cover-palette-${p.key}`}
                      >
                        <View
                          style={[styles.swatchDot, { backgroundColor: p.bg }]}
                        >
                          <View
                            style={[
                              styles.swatchInk,
                              { backgroundColor: p.ink },
                            ]}
                          />
                          <View
                            style={[
                              styles.swatchAccent,
                              { backgroundColor: p.accent },
                            ]}
                          />
                        </View>
                        <Text style={styles.swatchLabel} numberOfLines={1}>
                          {p.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
                {gridOpen ? (
                  <CoverColourGrid
                    colours={{
                      bg: config.bg,
                      ink: config.ink,
                      accent: config.accent,
                      muted: config.muted,
                    }}
                    base={baseColours}
                    onChange={(next) =>
                      setConfig((prev) => ({ ...prev, ...next }))
                    }
                  />
                ) : null}

                {/* Font */}
                <Text style={styles.groupLabel}>COVER FONT</Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ paddingHorizontal: spacing.xl }}
                >
                  {COVER_FONTS.map((f) => {
                    const active = config.fontFamily === f;
                    return (
                      <TouchableOpacity
                        key={f}
                        style={[
                          styles.fontChip,
                          active && styles.fontChipActive,
                        ]}
                        onPress={() => applyFont(f)}
                        testID={`cover-font-${f}`}
                      >
                        {/* Chip label rendered in the actual
                        font so writers can SEE each option — not a
                        bland system-font label. */}
                        <FontPreviewImage
                          family={f}
                          text={f}
                          width={120}
                          height={24}
                          fontSize={16}
                          fg={active ? colors.onBrandPrimary : colors.onSurface}
                          bg={
                            active
                              ? colors.brandPrimary
                              : colors.surfaceSecondary
                          }
                        />
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>

                {/* Text overrides */}
                <Text style={styles.groupLabel}>TEXT</Text>
                <View style={{ paddingHorizontal: spacing.xl }}>
                  {placeholders.map((p) => (
                    <View key={p} style={styles.fieldWrap}>
                      <Text style={styles.fieldLabel} numberOfLines={1}>
                        {p.replace(/^\[/, "").replace(/\]$/, "")}
                      </Text>
                      <TextInput
                        style={styles.field}
                        value={config.overrides[p] ?? ""}
                        onChangeText={(v) => applyOverride(p, v)}
                        placeholder={p}
                        placeholderTextColor={colors.muted}
                        testID={`cover-field-${p}`}
                      />
                    </View>
                  ))}
                  {placeholders.length === 0 ? (
                    <Text style={styles.subtitle}>
                      No editable text fields on this cover.
                    </Text>
                  ) : null}
                </View>

                {/* Presets */}
                <View style={styles.presetHeadRow}>
                  <Text style={styles.groupLabelInline}>PRESETS</Text>
                  {savingPreset || !canSavePreset ? null : (
                    <TouchableOpacity
                      onPress={() => setSavingPreset(true)}
                      style={styles.savePresetBtn}
                      testID="cover-preset-open-save"
                    >
                      <Feather
                        name="save"
                        size={12}
                        color={colors.brandPrimary}
                      />
                      <Text style={styles.savePresetText}>Save current</Text>
                    </TouchableOpacity>
                  )}
                </View>
                {canSavePreset ? null : (
                  <View style={{ paddingHorizontal: spacing.xl, marginBottom: spacing.md }}>
                    <TierLockButton feature="cover_presets_device" onPress={seeVersions} />
                  </View>
                )}
                {savingPreset && canSavePreset ? (
                  <View style={styles.savePresetRow}>
                    <TextInput
                      style={[styles.field, { flex: 1 }]}
                      value={presetName}
                      onChangeText={setPresetName}
                      placeholder="Preset name"
                      placeholderTextColor={colors.muted}
                      autoFocus
                      testID="cover-preset-name"
                      onSubmitEditing={commitPreset}
                      returnKeyType="done"
                    />
                    <TouchableOpacity
                      style={styles.presetSaveBtn}
                      onPress={commitPreset}
                      testID="cover-preset-save"
                    >
                      <Feather
                        name="check"
                        size={14}
                        color={colors.onBrandPrimary}
                      />
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.presetCancelBtn}
                      onPress={() => {
                        setSavingPreset(false);
                        setPresetName("");
                      }}
                      testID="cover-preset-cancel"
                    >
                      <Feather name="x" size={14} color={colors.muted} />
                    </TouchableOpacity>
                  </View>
                ) : null}
                {presets.length > 0 ? (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ paddingHorizontal: spacing.xl }}
                  >
                    {presets.map((p) => (
                      <View key={p.id} style={styles.presetChip}>
                        <TouchableOpacity
                          onPress={() => applyPreset(p)}
                          style={styles.presetChipTapArea}
                          testID={`cover-preset-apply-${p.id}`}
                        >
                          <View
                            style={[
                              styles.presetDot,
                              {
                                backgroundColor:
                                  p.config.bg || colors.surfaceSecondary,
                                borderColor: p.config.accent || colors.border,
                              },
                            ]}
                          />
                          <Text style={styles.presetChipText} numberOfLines={1}>
                            {p.name}
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => removePreset(p)}
                          hitSlop={8}
                          testID={`cover-preset-delete-${p.id}`}
                        >
                          <Feather name="x" size={11} color={colors.muted} />
                        </TouchableOpacity>
                      </View>
                    ))}
                  </ScrollView>
                ) : !savingPreset ? (
                  <Text
                    style={[
                      styles.subtitle,
                      { paddingHorizontal: spacing.xl, marginTop: 4 },
                    ]}
                  >
                    Save your favourite palette+font combos here for one-tap
                    reuse.
                  </Text>
                ) : null}
              </KeyboardAwareScrollView>

              <View style={styles.editorFoot}>
                <TouchableOpacity
                  style={styles.footCancel}
                  onPress={onClose}
                  testID="cover-editor-cancel"
                >
                  <Text style={styles.footCancelText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.footSave}
                  onPress={save}
                  testID="cover-editor-save"
                >
                  <Feather
                    name="check"
                    size={14}
                    color={colors.onBrandPrimary}
                  />
                  <Text style={styles.footSaveText}>Use this cover</Text>
                </TouchableOpacity>
              </View>
            </Pressable>
          </Animated.View>
        </Pressable>
      </GestureHandlerRootView>
    </Modal>
  );
}

// Utility — the freshest customised HTML for a chosen cover option.
// Exposed so the Home tab / editor can consume it. Kept here so the
// tab and its consumers stay in sync.
export function currentCoverBlockHtml(
  html: string,
  config: CoverConfig,
): string {
  return customiseCoverHtml(html, config);
}

// ---------------------------------------------------------------------
// Web preview — lightweight mock built from the config alone so we don't
// depend on WebView on the react-native-web bundle. Enough to see how
// the colour palette, font and orientation feel while iterating.
// ---------------------------------------------------------------------

function WebPreview({
  config,
  coverName,
}: {
  config: CoverConfig;
  coverName: string;
}) {
  const styles = useStyles();
  const bg = config.bg || "#FBF6EA";
  const ink = config.ink || "#1B0F02";
  const accent = config.accent || "#3D2817";
  const muted = config.muted || "#7A4B21";
  const orientation = config.orientation;

  // Pull the first three overrides as the title / subtitle / footer so
  // the mock feels tied to what the writer has typed.
  const values = Object.values(config.overrides ?? {}).filter(Boolean);
  const title = values[0] || coverName || "Cover Title";
  const subtitle = values[1] || "";
  const footer = values[2] || "";
  const fontFamily = config.fontFamily || "serif";

  const cardStyle =
    orientation === "landscape"
      ? { width: "78%" as const, aspectRatio: 1.414 }
      : { width: "55%" as const, aspectRatio: 1 / 1.414 };

  return (
    <View style={[styles.webPreviewWrap]}>
      <View
        style={[
          styles.webPreviewCard,
          cardStyle,
          { backgroundColor: bg, borderColor: accent },
        ]}
      >
        <View style={[styles.webPreviewRule, { backgroundColor: accent }]} />
        {/* Title rendered in the chosen font so the preview
            actually reflects what the writer picked — on every platform.
            The previous Text-based approach only applied fontFamily on
            web, leaving native users with a stuck system font. */}
        <FontPreviewImage
          family={fontFamily}
          text={title}
          width={orientation === "landscape" ? 300 : 220}
          height={56}
          fontSize={28}
          fg={ink}
          bg={bg}
          style={{ marginBottom: 6 }}
        />
        {subtitle ? (
          <FontPreviewImage
            family={fontFamily}
            text={subtitle}
            width={orientation === "landscape" ? 300 : 220}
            height={22}
            fontSize={13}
            fg={muted}
            bg={bg}
          />
        ) : null}
        {footer ? (
          <FontPreviewImage
            family={fontFamily}
            text={footer}
            width={orientation === "landscape" ? 300 : 220}
            height={20}
            fontSize={11}
            fg={muted}
            bg={bg}
            style={{ marginTop: 6 }}
          />
        ) : null}
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------

const useStyles = makeStyles((colors) => ({
  container: { flex: 1, backgroundColor: colors.surface },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.xl,
  },

  hero: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.xl,
    paddingBottom: spacing.md,
  },
  eyebrow: {
    color: colors.brandPrimary,
    fontSize: 11,
    letterSpacing: 2,
    fontWeight: "700",
    marginBottom: 6,
  },
  title: {
    color: colors.onSurface,
    fontSize: 26,
    fontWeight: "700",
    letterSpacing: -0.5,
  },
  subtitle: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 18,
    marginTop: 6,
  },
  actionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginTop: spacing.md,
    flexWrap: "wrap",
  },
  currentPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
  },
  currentPillActive: {
    backgroundColor: colors.success,
    borderColor: colors.success,
  },
  currentPillText: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: "600",
  },
  currentPillTextActive: {
    color: colors.onSuccess,
  },
  skipBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSecondary,
  },
  skipBtnText: {
    color: colors.onSurfaceSecondary,
    fontSize: 12,
    fontWeight: "600",
  },

  studioCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    marginHorizontal: spacing.xl,
    marginTop: spacing.md,
    padding: spacing.md,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.brandPrimary,
    backgroundColor: colors.brandTertiary,
  },
  studioIcon: {
    width: 44,
    height: 44,
    borderRadius: 6,
    backgroundColor: colors.brandPrimary,
    alignItems: "center",
    justifyContent: "center",
  },
  studioTitle: {
    color: colors.onSurface,
    fontSize: 15,
    fontWeight: "700",
  },
  studioHint: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
  },
  studioBadges: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: 6,
    flexWrap: "wrap",
  },
  newBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 3,
    backgroundColor: colors.brandPrimary,
  },
  newBadgeText: {
    color: colors.onBrandPrimary,
    fontSize: 9,
    fontWeight: "700",
    letterSpacing: 0.5,
  },

  card: {
    marginHorizontal: spacing.xl,
    marginTop: spacing.md,
    padding: spacing.md,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  cardSelected: {
    borderColor: colors.brandPrimary,
    backgroundColor: colors.brandTertiary,
  },
  cardMeta: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  cardLetter: {
    width: 22,
    height: 22,
    borderRadius: 4,
    backgroundColor: colors.surfaceSecondary,
    alignItems: "center",
    justifyContent: "center",
  },
  cardLetterText: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: "700",
  },
  cardIcon: {
    width: 34,
    height: 34,
    borderRadius: 4,
    backgroundColor: colors.brandTertiary,
    alignItems: "center",
    justifyContent: "center",
  },
  cardName: {
    color: colors.onSurface,
    fontSize: 15,
    fontWeight: "700",
  },
  cardHint: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
  },
  cardBadges: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: 6,
    flexWrap: "wrap",
  },
  freeBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 3,
    backgroundColor: colors.success,
  },
  freeBadgeText: {
    color: colors.onSuccess,
    fontSize: 9,
    fontWeight: "700",
    letterSpacing: 0.5,
  },
  pickBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 3,
    backgroundColor: colors.brandPrimary,
  },
  pickBadgeText: {
    color: colors.onBrandPrimary,
    fontSize: 9,
    fontWeight: "700",
    letterSpacing: 0.5,
  },

  // Editor modal
  editorBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "flex-end",
  },
  editorHandle: {
    alignSelf: "center",
    width: 40,
    height: 5,
    borderRadius: 3,
    backgroundColor: "rgba(0,0,0,0.18)",
    marginBottom: 10,
  },
  editorSheet: {
    maxHeight: "94%",
    backgroundColor: colors.surface,
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
    paddingTop: spacing.md,
  },
  editorHead: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.md,
    borderBottomWidth: 0.5,
    borderBottomColor: colors.divider,
  },
  headResetBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSecondary,
  },
  headResetText: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.4,
  },
  presetHeadRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.xl,
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
  },
  groupLabelInline: {
    color: colors.muted,
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 2,
  },
  savePresetBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 3,
    backgroundColor: colors.brandTertiary,
  },
  savePresetText: {
    color: colors.brandPrimary,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.4,
  },
  savePresetRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: spacing.xl,
    marginBottom: spacing.sm,
  },
  presetSaveBtn: {
    width: 40,
    height: 42,
    borderRadius: 4,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.brandPrimary,
  },
  presetCancelBtn: {
    width: 40,
    height: 42,
    borderRadius: 4,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSecondary,
  },
  presetChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginRight: spacing.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSecondary,
  },
  presetChipTapArea: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingRight: 4,
  },
  presetDot: {
    width: 14,
    height: 14,
    borderRadius: 3,
    borderWidth: 1,
  },
  presetChipText: {
    color: colors.onSurface,
    fontSize: 12,
    fontWeight: "600",
    maxWidth: 120,
  },
  editorEyebrow: {
    color: colors.brandPrimary,
    fontSize: 10,
    letterSpacing: 2,
    fontWeight: "700",
    marginBottom: 2,
  },
  editorTitle: {
    color: colors.onSurface,
    fontSize: 20,
    fontWeight: "700",
    letterSpacing: -0.3,
  },
  previewFrame: {
    marginHorizontal: spacing.xl,
    marginTop: spacing.md,
    height: 260,
    borderRadius: 6,
    overflow: "hidden",
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
  },
  preview: { flex: 1, backgroundColor: "transparent" },
  previewLoading: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  webPreviewWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.md,
  },
  webPreviewCard: {
    padding: 16,
    borderWidth: 1,
    borderRadius: 4,
    boxShadow: "0 6px 20px rgba(0,0,0,0.18)",
    alignItems: "center",
    justifyContent: "center",
  },
  webPreviewRule: {
    width: 40,
    height: 2,
    marginBottom: 12,
  },
  webPreviewTitle: {
    fontSize: 20,
    fontWeight: "700",
    letterSpacing: -0.4,
    textAlign: "center",
  },
  webPreviewSubtitle: {
    fontSize: 12,
    fontStyle: "italic",
    marginTop: 6,
    textAlign: "center",
  },
  webPreviewFooter: {
    fontSize: 10,
    letterSpacing: 2,
    fontWeight: "700",
    marginTop: 12,
  },
  groupLabel: {
    color: colors.muted,
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 2,
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
    paddingHorizontal: spacing.xl,
  },
  segmentRow: {
    flexDirection: "row",
    gap: spacing.sm,
    paddingHorizontal: spacing.xl,
  },
  repeatBanner: {
    marginHorizontal: spacing.xl,
    marginBottom: spacing.sm,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: colors.surfaceAlt ?? colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  repeatBannerText: {
    flex: 1,
    color: colors.onSurface,
    fontSize: 12,
    lineHeight: 16,
  },
  segment: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSecondary,
  },
  segmentActive: {
    backgroundColor: colors.brandPrimary,
    borderColor: colors.brandPrimary,
  },
  segmentText: {
    color: colors.onSurface,
    fontSize: 13,
    fontWeight: "600",
  },
  segmentTextActive: { color: colors.onBrandPrimary },
  swatch: {
    marginRight: spacing.sm,
    alignItems: "center",
    padding: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    minWidth: 68,
  },
  swatchActive: {
    borderColor: colors.brandPrimary,
    backgroundColor: colors.brandTertiary,
  },
  swatchDot: {
    width: 44,
    height: 44,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 4,
    position: "relative",
    overflow: "hidden",
  },
  swatchInk: {
    position: "absolute",
    left: 4,
    bottom: 4,
    width: 14,
    height: 14,
    borderRadius: 2,
  },
  swatchAccent: {
    position: "absolute",
    right: 4,
    top: 4,
    width: 14,
    height: 14,
    borderRadius: 2,
  },
  swatchLabel: {
    color: colors.onSurface,
    fontSize: 10,
    fontWeight: "600",
    maxWidth: 68,
    textAlign: "center",
  },
  fontChip: {
    marginRight: spacing.sm,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSecondary,
  },
  fontChipActive: {
    borderColor: colors.brandPrimary,
    backgroundColor: colors.brandPrimary,
  },
  fontChipText: {
    color: colors.onSurface,
    fontSize: 13,
    fontWeight: "600",
  },
  fontChipTextActive: { color: colors.onBrandPrimary },
  fieldWrap: { marginTop: 8 },
  fieldLabel: {
    color: colors.muted,
    fontSize: 10,
    letterSpacing: 1.5,
    fontWeight: "700",
    marginBottom: 4,
    textTransform: "uppercase",
  },
  field: {
    height: 42,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 4,
    color: colors.onSurface,
    backgroundColor: colors.surfaceSecondary,
    fontSize: 14,
  },
  editorFoot: {
    flexDirection: "row",
    gap: spacing.sm,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
    borderTopWidth: 0.5,
    borderTopColor: colors.divider,
  },
  footCancel: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 4,
    alignItems: "center",
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSecondary,
  },
  footCancelText: {
    color: colors.onSurfaceSecondary,
    fontSize: 14,
    fontWeight: "700",
  },
  footSave: {
    flex: 2,
    flexDirection: "row",
    gap: 6,
    paddingVertical: 12,
    borderRadius: 4,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.brandPrimary,
  },
  footSaveText: {
    color: colors.onBrandPrimary,
    fontSize: 14,
    fontWeight: "700",
  },
}));
