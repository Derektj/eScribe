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
import { useBottomTabBarHeight } from "expo-router/build/react-navigation/bottom-tabs";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, Modal, Platform, Pressable, Text, TextInput, TouchableOpacity, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppHeader } from "@/src/components/app-header";
import { CoverArtStudio } from "@/src/components/cover-art-studio";
import { CoverColourGrid, MoreColoursTile } from "@/src/components/cover-colour-grid";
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
import { makeStyles, spacing, useTheme } from "@/src/theme";
import { AppScrollView as ScrollView } from "@/src/components/app-scroll-view";
import { AppFlatList as FlatList } from "@/src/components/app-flat-list";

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
};

export default function CoverOptionsScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const tabBarHeight = useBottomTabBarHeight() ?? 0;
  const bottomChrome = usesNativeTabs ? insets.bottom : 0;
  const { bg } = useBackground();
  const prefs = useWriterPrefs();

  const [detailsOpen, setDetailsOpen] = useState(false);
  const [editingId, setEditingId] = useState<string>("");
  const [studioOpen, setStudioOpen] = useState(false);

  const { data: templates, isLoading } = useQuery({
    queryKey: ["templates"],
    queryFn: () => api.listTemplates(),
  });

  const covers = useMemo<CoverListItem[]>(
    () =>
      (templates ?? [])
        .filter((t) => (t.type ?? "").toLowerCase() === "cover")
        .map((t) => ({ ...t })),
    [templates],
  );

  const selectedCover = covers.find((c) => c.id === prefs.coverOptionId);

  const openEditor = (id: string) => {
    setEditingId(id);
    setDetailsOpen(true);
  };

  const skip = async () => {
    await prefs.setCoverOptionId("");
    await prefs.setCoverConfig(defaultCoverConfig());
  };

  const renderCard = ({ item, index }: { item: CoverListItem; index: number }) => {
    const selected = prefs.coverOptionId === item.id;
    const letter = String.fromCharCode(65 + index); // A, B, C…
    return (
      <TouchableOpacity
        style={[styles.card, selected && styles.cardSelected]}
        onPress={() => openEditor(item.id)}
        testID={`cover-option-${item.id}`}
      >
        <View style={styles.cardMeta}>
          <View style={styles.cardLetter}>
            <Text style={styles.cardLetterText}>{letter}</Text>
          </View>
          <View style={styles.cardIcon}>
            <Feather
              name={item.icon as any}
              size={16}
              color={colors.brandPrimary}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.cardName} numberOfLines={1}>
              {item.name}
            </Text>
            <Text style={styles.cardHint} numberOfLines={2}>
              {item.description}
            </Text>
            <View style={styles.cardBadges}>
              <View style={styles.freeBadge}>
                <Text style={styles.freeBadgeText}>v1.00 · Blueprint</Text>
              </View>
              {selected ? (
                <View style={styles.pickBadge}>
                  <Feather
                    name="check"
                    size={10}
                    color={colors.onBrandPrimary}
                  />
                  <Text style={styles.pickBadgeText}>Chosen</Text>
                </View>
              ) : null}
            </View>
          </View>
          <Feather
            name="sliders"
            size={18}
            color={selected ? colors.brandPrimary : colors.muted}
          />
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: bg, paddingTop: insets.top },
      ]}
    >
      <AppHeader />

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.brandPrimary} />
        </View>
      ) : (
        <FlatList
          data={covers}
          keyExtractor={(t) => t.id}
          renderItem={renderCard}
          contentContainerStyle={{
            paddingBottom: 24 + tabBarHeight + bottomChrome,
          }}
          ListHeaderComponent={
            <View>
              <View style={styles.hero}>
                <Text style={styles.eyebrow}>STEP 4 · SKIPPABLE</Text>
                <Text style={styles.title}>Pick a Cover Option</Text>
                <Text style={styles.subtitle}>
                  Eight optional cover pages you can slap on any document.
                  Bundled from v1.00 forever — colours, fonts, text and
                  orientation all customisable. Skip if you don&apos;t need one.
                </Text>
                <View style={styles.actionRow}>
                  <TouchableOpacity
                    style={[
                      styles.currentPill,
                      (selectedCover || prefs.coverStepDone) &&
                        styles.currentPillActive,
                    ]}
                    onPress={() => {
                      // Writer taps the pill to acknowledge "No
                      // cover option" — step 4 is done, Home step 5
                      // can light up. We don't change the picked
                      // cover id (still ""), only the done flag.
                      if (!selectedCover) {
                        prefs.setCoverStepDone(true);
                      }
                    }}
                    disabled={!!selectedCover}
                    testID="cover-option-nocover-pill"
                    accessibilityLabel={
                      selectedCover
                        ? `Current cover ${selectedCover.name}`
                        : "No cover option — tap to acknowledge and advance"
                    }
                  >
                    <Feather
                      name={
                        selectedCover || prefs.coverStepDone
                          ? "check-circle"
                          : "circle"
                      }
                      size={13}
                      color={
                        selectedCover || prefs.coverStepDone
                          ? colors.onSuccess
                          : colors.muted
                      }
                    />
                    <Text
                      style={[
                        styles.currentPillText,
                        (selectedCover || prefs.coverStepDone) &&
                          styles.currentPillTextActive,
                      ]}
                    >
                      {selectedCover
                        ? `Using · ${selectedCover.name}`
                        : prefs.coverOptionId?.startsWith("coverart_")
                          ? "Using · Custom photo cover"
                          : prefs.coverStepDone
                            ? "No cover — step 4 done · Home ⑤ ready"
                            : "No cover option · tap to skip"}
                    </Text>
                  </TouchableOpacity>
                  {prefs.coverOptionId ? (
                    <TouchableOpacity
                      style={styles.skipBtn}
                      onPress={() => {
                        skip();
                        // Clearing a cover still counts as
                        // acknowledging step 4 — the writer made an
                        // active choice to "none".
                        prefs.setCoverStepDone(true);
                      }}
                      testID="cover-option-skip"
                    >
                      <Text style={styles.skipBtnText}>Skip / Clear</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              </View>

              {/* Cover Art Studio entry — a photo-driven cover option
                  that flows through this same tab like the 8 bundled. */}
              <TouchableOpacity
                style={styles.studioCard}
                onPress={() => setStudioOpen(true)}
                testID="cover-option-studio"
              >
                <View style={styles.studioIcon}>
                  <Feather name="camera" size={22} color={colors.onBrandPrimary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.studioTitle}>Cover Art Studio</Text>
                  <Text style={styles.studioHint}>
                    Turn any photo into a full-page cover with title, subtitle
                    and typography.
                  </Text>
                  <View style={styles.studioBadges}>
                    <View style={styles.newBadge}>
                      <Text style={styles.newBadgeText}>NEW</Text>
                    </View>
                    <View style={styles.freeBadge}>
                      <Text style={styles.freeBadgeText}>v1.00 · Blueprint</Text>
                    </View>
                  </View>
                </View>
                <Feather name="arrow-right" size={18} color={colors.brandPrimary} />
              </TouchableOpacity>
            </View>
          }
          ListEmptyComponent={
            <View style={styles.center}>
              <Text style={styles.subtitle}>
                No cover options available right now.
              </Text>
            </View>
          }
          testID="cover-options-list"
        />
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

  const previewHtml = useMemo(() => {
    if (!full?.html) return "";
    return buildCoverPreviewHtml(full.html, config);
  }, [full?.html, config]);

  const cover = allCovers.find((c) => c.id === coverId);

  // The cover's own colours (its --mee-* block), so the colour grid can
  // show what is in use before the writer has changed anything.
  const baseColours = useMemo(() => {
    const grab = (name: string) =>
      full?.html?.match(new RegExp(`--mee-${name}\\s*:\\s*([^;"']+)`, "i"))?.[1]?.trim() ?? "";
    return { bg: grab("bg"), ink: grab("ink"), accent: grab("accent"), muted: grab("muted") };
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
      <Pressable style={styles.editorBackdrop} onPress={onClose}>
        <Pressable
          style={[
            styles.editorSheet,
            { paddingBottom: Math.max(insets.bottom, spacing.lg) },
          ]}
          onPress={() => {}}
        >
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
              <Feather name="rotate-ccw" size={13} color={colors.muted} />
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
                  <ActivityIndicator color={colors.brandPrimary} />
                </View>
              )}
            </View>

            {/* Orientation */}
            <Text style={styles.groupLabel}>ORIENTATION</Text>
            {coverRepeatsOnEveryPage(coverId) ? (
              <View style={styles.repeatBanner} testID="cover-repeat-banner">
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
              {(["portrait", "landscape"] as CoverOrientation[]).map((o) => {
                const active = config.orientation === o;
                return (
                  <TouchableOpacity
                    key={o}
                    style={[styles.segment, active && styles.segmentActive]}
                    onPress={() => setOrientation(o)}
                    testID={`cover-orient-${o}`}
                  >
                    <Feather
                      name={o === "portrait" ? "smartphone" : "tablet"}
                      size={14}
                      color={
                        active ? colors.onBrandPrimary : colors.onSurface
                      }
                      style={o === "landscape" ? { transform: [{ rotate: "-90deg" }] } : undefined}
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
              })}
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
                    <View style={[styles.swatchDot, { backgroundColor: p.bg }]}>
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
                onChange={(next) => setConfig((prev) => ({ ...prev, ...next }))}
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
                    style={[styles.fontChip, active && styles.fontChipActive]}
                    onPress={() => applyFont(f)}
                    testID={`cover-font-${f}`}
                  >
                    {/* Chip label rendered server-side in the actual
                        font so writers can SEE each option — not a
                        bland system-font label. */}
                    <FontPreviewImage
                      family={f}
                      text={f}
                      width={120}
                      height={24}
                      fontSize={16}
                      fg={active ? colors.onBrandPrimary : colors.onSurface}
                      bg={active ? colors.brandPrimary : colors.surfaceSecondary}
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
              {savingPreset ? null : (
                <TouchableOpacity
                  onPress={() => setSavingPreset(true)}
                  style={styles.savePresetBtn}
                  testID="cover-preset-open-save"
                >
                  <Feather name="studio" size={12} color={colors.brandPrimary} />
                  <Text style={styles.savePresetText}>Save current</Text>
                </TouchableOpacity>
              )}
            </View>
            {savingPreset ? (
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
                  <Feather name="check" size={14} color={colors.onBrandPrimary} />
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
                            borderColor:
                              p.config.accent || colors.border,
                          },
                        ]}
                      />
                      <Text
                        style={styles.presetChipText}
                        numberOfLines={1}
                      >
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
                Save your favourite palette+font combos here for one-tap reuse.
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
              <Feather name="check" size={14} color={colors.onBrandPrimary} />
              <Text style={styles.footSaveText}>Use this cover</Text>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Pressable>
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

  const cardStyle = orientation === "landscape"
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
        {/* Title rendered server-side in the chosen font so the preview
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
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: spacing.xl },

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
