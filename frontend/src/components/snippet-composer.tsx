// Snippet composer — turns a passage into a shareable image card.
// Uses react-native-view-shot to capture a styled preview View as a PNG,
// then shares it via expo-sharing. Works on native; on web the composer
// still renders (design preview) but capture requires a native runtime.

import Feather from "@react-native-vector-icons/feather";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import { useEffect, useRef, useState } from "react";
import { Alert, Platform, Pressable, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { captureRef } from "react-native-view-shot";

import { openVersions, TierLockButton } from "@/src/components/tier-lock-button";
import { useEntitlements } from "@/src/lib/entitlements";
import { storage } from "@/src/utils/storage";
import { makeStyles, spacing, useTheme } from "@/src/theme";
import { AppScrollView as ScrollView } from "@/src/components/app-scroll-view";

const CARD_STYLES = [
  {
    key: "paper",
    label: "Paper",
    bg: "#FDFCF8",
    accent: "#A44D33",
    text: "#1C1C1A",
    muted: "#4D4B46",
  },
  {
    key: "ink",
    label: "Ink",
    bg: "#1C1C1A",
    accent: "#EFE0D9",
    text: "#FDFCF8",
    muted: "#C9C7BE",
  },
  {
    key: "sepia",
    label: "Sepia",
    bg: "#F5EBD9",
    accent: "#A44D33",
    text: "#3D2817",
    muted: "#7A6448",
  },
  {
    key: "sunset",
    label: "Sunset",
    bg: "#EFE0D9",
    accent: "#A44D33",
    text: "#5B2A17",
    muted: "#8A5643",
  },
] as const;

type CardStyle = (typeof CARD_STYLES)[number];

type Preset = {
  id: string;
  name: string;
  style_key: string;
  font_family: string;
};

const MAX_LEN = 320;
const PRESETS_KEY = "snippet.presets";

export function SnippetComposer({
  visible,
  initialText,
  fontFamily,
  onClose,
}: {
  visible: boolean;
  initialText: string;
  fontFamily: string;
  onClose: () => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  // The composer is free; saving looks in it comes with Studio.
  const canSavePreset = useEntitlements().has("snippet_presets");
  const [text, setText] = useState(() => (initialText || "").slice(0, MAX_LEN));
  const [author, setAuthor] = useState("");
  const [styleIdx, setStyleIdx] = useState(0);
  const [activeFont, setActiveFont] = useState<string>(fontFamily);
  const [sharing, setSharing] = useState(false);
  const [presets, setPresets] = useState<Preset[]>([]);
  const [showSaveName, setShowSaveName] = useState(false);
  const [presetName, setPresetName] = useState("");
  const cardRef = useRef<View>(null);

  const style: CardStyle = CARD_STYLES[styleIdx];

  // Load saved presets on mount / when visible flips true.
  useEffect(() => {
    if (!visible) return;
    (async () => {
      const raw = await storage.getItem<string>(PRESETS_KEY, "[]");
      try {
        const parsed = JSON.parse(raw ?? "[]") as Preset[];
        setPresets(Array.isArray(parsed) ? parsed : []);
      } catch {
        setPresets([]);
      }
    })();
    setActiveFont(fontFamily);
  }, [visible, fontFamily]);

  const applyPreset = (p: Preset) => {
    const idx = CARD_STYLES.findIndex((c) => c.key === p.style_key);
    if (idx >= 0) setStyleIdx(idx);
    setActiveFont(p.font_family);
  };

  const savePreset = async (name: string) => {
    if (!canSavePreset) return;
    const preset: Preset = {
      id: `p_${Date.now()}`,
      name: (name || CARD_STYLES[styleIdx].label).slice(0, 24),
      style_key: CARD_STYLES[styleIdx].key,
      font_family: activeFont,
    };
    const next = [preset, ...presets].slice(0, 8); // cap at 8
    setPresets(next);
    await storage.setItem(PRESETS_KEY, JSON.stringify(next));
    setShowSaveName(false);
    setPresetName("");
  };

  const removePreset = async (id: string) => {
    const next = presets.filter((p) => p.id !== id);
    setPresets(next);
    await storage.setItem(PRESETS_KEY, JSON.stringify(next));
  };

  const share = async () => {
    if (!text.trim()) {
      Alert.alert("Snippet is empty", "Add some text before sharing.");
      return;
    }
    if (Platform.OS === "web") {
      Alert.alert(
        "Native only",
        "Image capture works on iOS and Android. Open the app in Expo Go or a device build to share as an image.",
      );
      return;
    }
    setSharing(true);
    try {
      // Proven app-wide export pattern (same as eula.tsx / documents.tsx /
      // cover-presets-backup.ts / feature-card.tsx):
      //   1. Produce payload                   — ViewShot captureRef base64
      //   2. writeAsStringAsync to cacheDirectory — scoped PNG
      //   3. Sharing.shareAsync(scopedUri, {…})   — single OS share sheet
      //
      // We never copy from the ViewShot sandbox URI directly — Expo Go
      // Android rejects reads/copies/shares of paths outside the
      // current experience's scoped cache, which previously caused the
      // "Not allowed to read the file" error.
      const b64raw = await captureRef(cardRef, {
        format: "png",
        quality: 1,
        result: "base64",
      });
      // Belt-and-braces: strip any `data:…;base64,` prefix and
      // whitespace, pad to a multiple of 4.
      let b64 = b64raw.replace(/^data:[^;]+;base64,/i, "").replace(/\s+/g, "");
      const mod = b64.length % 4;
      if (mod === 2) b64 += "==";
      else if (mod === 3) b64 += "=";
      else if (mod === 1) b64 = b64.slice(0, -1);

      const dir = FileSystem.cacheDirectory ?? FileSystem.documentDirectory ?? "";
      const nice = `${dir}freetype-snippet-${Date.now()}.png`;
      try { await FileSystem.deleteAsync(nice, { idempotent: true }); } catch {}
      await FileSystem.writeAsStringAsync(nice, b64, {
        encoding: FileSystem.EncodingType.Base64,
      });
      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(nice, {
          mimeType: "image/png",
          dialogTitle: "Share snippet",
          UTI: "public.png",
        });
      }
    } catch (e) {
      Alert.alert("Could not create image", e instanceof Error ? e.message : "Please try again.");
    } finally {
      setSharing(false);
    }
  };

  if (!visible) return null;

  return (
    <Pressable style={styles.backdrop} onPress={onClose}>
      <Pressable style={styles.sheet} onPress={() => {}} testID="snippet-composer">
        <View style={styles.header}>
          <Text style={styles.title}>Share Snippet</Text>
          <TouchableOpacity onPress={onClose} hitSlop={12}>
            <Feather name="x" size={20} color={colors.onSurface} />
          </TouchableOpacity>
        </View>

        <ScrollView keyboardShouldPersistTaps="handled">
          <Text style={styles.helper}>
            Compose a beautifully typeset image card that anyone can share.
          </Text>

          {/* Preview card (this View is captured) */}
          <View style={styles.previewWrap}>
            <View
              ref={cardRef}
              collapsable={false}
              style={[styles.card, { backgroundColor: style.bg }]}
              testID="snippet-preview"
            >
              <View style={[styles.cardAccent, { backgroundColor: style.accent }]} />
              <Text
                style={[
                  styles.cardQuote,
                  { color: style.text, fontFamily: activeFont },
                ]}
              >
                “{text.trim() || "Your passage will appear here."}”
              </Text>
              <View style={styles.cardFooter}>
                <View style={[styles.cardFooterRule, { backgroundColor: style.muted }]} />
                {author.trim() ? (
                  <Text style={[styles.cardAuthor, { color: style.muted }]}>— {author.trim()}</Text>
                ) : null}
                <Text style={[styles.cardBrand, { color: style.accent }]}>FreeType</Text>
              </View>
            </View>
          </View>

          <Text style={styles.fieldLabel}>PASSAGE ({text.length}/{MAX_LEN})</Text>
          <TextInput
            value={text}
            onChangeText={(t) => setText(t.slice(0, MAX_LEN))}
            multiline
            placeholder="Type or paste a short passage…"
            placeholderTextColor={colors.muted}
            style={styles.textInput}
            textAlignVertical="top"
            testID="snippet-text-input"
          />

          <Text style={styles.fieldLabel}>ATTRIBUTION (optional)</Text>
          <TextInput
            value={author}
            onChangeText={(t) => setAuthor(t.slice(0, 40))}
            placeholder="e.g. Your name"
            placeholderTextColor={colors.muted}
            style={styles.textInputSingle}
            testID="snippet-author-input"
          />

          <Text style={styles.fieldLabel}>STYLE</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.styleRow}
          >
            {CARD_STYLES.map((s, i) => {
              const active = i === styleIdx;
              return (
                <TouchableOpacity
                  key={s.key}
                  onPress={() => setStyleIdx(i)}
                  style={[styles.styleChip, active && styles.styleChipActive]}
                  testID={`snippet-style-${s.key}`}
                >
                  <View style={[styles.styleSwatch, { backgroundColor: s.bg }]}>
                    <View style={[styles.styleSwatchAccent, { backgroundColor: s.accent }]} />
                  </View>
                  <Text style={[styles.styleLabel, active && styles.styleLabelActive]}>{s.label}</Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <View style={styles.presetsHeader}>
            <Text style={styles.fieldLabel}>PRESETS</Text>
            {canSavePreset ? (
            <TouchableOpacity
              onPress={() => {
                setPresetName(CARD_STYLES[styleIdx].label);
                setShowSaveName(true);
              }}
              testID="snippet-save-preset"
              style={styles.savePresetBtn}
            >
              <Feather name="bookmark" size={12} color={colors.brandPrimary} />
              <Text style={styles.savePresetText}>Save current</Text>
            </TouchableOpacity>
            ) : null}
          </View>

          {canSavePreset ? null : (
            <TierLockButton
              feature="snippet_presets"
              onPress={() => {
                onClose();
                // iOS drops a page change made while the sheet is closing.
                setTimeout(openVersions, 450);
              }}
            />
          )}

          {showSaveName && canSavePreset ? (
            <View style={styles.saveNameRow}>
              <TextInput
                value={presetName}
                onChangeText={(t) => setPresetName(t.slice(0, 24))}
                placeholder="Preset name"
                placeholderTextColor={colors.muted}
                style={styles.saveNameInput}
                autoFocus
                testID="snippet-preset-name"
              />
              <TouchableOpacity
                onPress={() => savePreset(presetName)}
                style={styles.saveNameBtn}
                testID="snippet-preset-confirm"
              >
                <Feather name="check" size={14} color={colors.onBrandPrimary} />
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  setShowSaveName(false);
                  setPresetName("");
                }}
                style={styles.saveNameCancel}
              >
                <Feather name="x" size={14} color={colors.muted} />
              </TouchableOpacity>
            </View>
          ) : null}

          {presets.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.presetsRow}
              testID="snippet-presets"
            >
              {presets.map((p) => {
                const s = CARD_STYLES.find((c) => c.key === p.style_key) ?? CARD_STYLES[0];
                return (
                  <Pressable
                    key={p.id}
                    onPress={() => applyPreset(p)}
                    onLongPress={() =>
                      Alert.alert(
                        "Delete preset",
                        `Remove "${p.name}"?`,
                        [
                          { text: "Cancel", style: "cancel" },
                          { text: "Delete", style: "destructive", onPress: () => removePreset(p.id) },
                        ],
                      )
                    }
                    style={styles.presetChip}
                    testID={`snippet-preset-${p.id}`}
                  >
                    <View style={[styles.presetSwatch, { backgroundColor: s.bg }]}>
                      <View style={[styles.presetSwatchAccent, { backgroundColor: s.accent }]} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.presetName} numberOfLines={1}>
                        {p.name}
                      </Text>
                      <Text style={styles.presetFont} numberOfLines={1}>
                        {p.font_family}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : !canSavePreset ? null : (
            <Text style={styles.presetsEmpty}>
              Save a look with the bookmark to reuse it later.
            </Text>
          )}
        </ScrollView>

        <View style={styles.actions}>
          <TouchableOpacity style={styles.secondaryBtn} onPress={onClose} testID="snippet-cancel">
            <Text style={styles.secondaryBtnText}>Cancel</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.primaryBtn, (sharing || !text.trim()) && { opacity: 0.6 }]}
            onPress={share}
            disabled={sharing || !text.trim()}
            testID="snippet-share"
          >
            <Feather name="share-2" size={14} color={colors.onBrandPrimary} />
            <Text style={styles.primaryBtnText}>{sharing ? "Preparing…" : "Share image"}</Text>
          </TouchableOpacity>
        </View>
      </Pressable>
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
    maxHeight: "92%",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.sm,
  },
  title: { color: colors.onSurface, fontSize: 18, fontWeight: "700" },
  helper: { color: colors.muted, fontSize: 12, lineHeight: 17, marginBottom: spacing.md },

  previewWrap: {
    alignItems: "center",
    padding: spacing.md,
    backgroundColor: colors.surfaceTertiary,
    borderRadius: 6,
    marginBottom: spacing.lg,
  },
  card: {
    width: 300,
    minHeight: 300,
    padding: spacing.xl,
    borderRadius: 6,
    justifyContent: "space-between",
  },
  cardAccent: { width: 32, height: 3, marginBottom: spacing.md },
  cardQuote: {
    fontSize: 20,
    lineHeight: 28,
    flex: 1,
  },
  cardFooter: { marginTop: spacing.lg, gap: 8 },
  cardFooterRule: { height: StyleSheet.hairlineWidth, width: 40, opacity: 0.6 },
  cardAuthor: { fontSize: 12, fontStyle: "italic" },
  cardBrand: {
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 2,
  },

  fieldLabel: {
    color: colors.muted,
    fontSize: 10,
    letterSpacing: 2,
    fontWeight: "700",
    marginTop: spacing.md,
    marginBottom: spacing.xs,
  },
  textInput: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 4,
    padding: spacing.md,
    minHeight: 100,
    color: colors.onSurface,
    fontSize: 14,
    lineHeight: 20,
    backgroundColor: colors.surfaceSecondary,
  },
  textInputSingle: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 4,
    padding: spacing.md,
    color: colors.onSurface,
    fontSize: 14,
    backgroundColor: colors.surfaceSecondary,
  },
  styleRow: { gap: spacing.sm, paddingVertical: spacing.xs },
  styleChip: {
    alignItems: "center",
    gap: 4,
    padding: 6,
    borderRadius: 4,
  },
  styleChipActive: { backgroundColor: colors.brandTertiary },
  styleSwatch: {
    width: 44,
    height: 44,
    borderRadius: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    padding: 8,
    justifyContent: "flex-end",
  },
  styleSwatchAccent: { width: 20, height: 3, borderRadius: 1 },
  styleLabel: { color: colors.onSurfaceSecondary, fontSize: 11 },
  styleLabelActive: { color: colors.onBrandTertiary, fontWeight: "700" },

  presetsHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  savePresetBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: colors.brandTertiary,
  },
  savePresetText: { color: colors.onBrandTertiary, fontSize: 11, fontWeight: "600" },
  saveNameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: spacing.xs,
  },
  saveNameInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 4,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    color: colors.onSurface,
    fontSize: 13,
    backgroundColor: colors.surfaceSecondary,
  },
  saveNameBtn: {
    width: 32,
    height: 32,
    borderRadius: 4,
    backgroundColor: colors.brandPrimary,
    alignItems: "center",
    justifyContent: "center",
  },
  saveNameCancel: {
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  presetsRow: { gap: spacing.sm, paddingVertical: spacing.sm },
  presetChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSecondary,
    minWidth: 140,
    maxWidth: 200,
  },
  presetSwatch: {
    width: 24,
    height: 24,
    borderRadius: 3,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    padding: 4,
    justifyContent: "flex-end",
  },
  presetSwatchAccent: { width: 10, height: 2, borderRadius: 1 },
  presetName: { color: colors.onSurface, fontSize: 12, fontWeight: "600" },
  presetFont: { color: colors.muted, fontSize: 10 },
  presetsEmpty: {
    color: colors.muted,
    fontSize: 11,
    fontStyle: "italic",
    marginVertical: spacing.sm,
  },

  actions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: colors.brandPrimary,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderRadius: 4,
  },
  primaryBtnText: { color: colors.onBrandPrimary, fontWeight: "600" },
  secondaryBtn: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  secondaryBtnText: { color: colors.onSurface, fontWeight: "500" },
}));
