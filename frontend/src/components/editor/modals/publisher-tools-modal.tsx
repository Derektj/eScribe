// eScribe Tools modal — bottom sheet that inserts or edits eScribe
// command pills:
//   • Section break       – change page-number style and/or restart
//                           the counter from 1 (or any starting
//                           number), optional running-header title
//   • Running header      – change the header that appears on every
//                           following page break
//   • Footnote            – attach a superscript note to the caret;
//                           the paginator shows it in the footer of
//                           the page the reference lands on
//   • Density here        – switch the active density (compact /
//                           comfortable / roomy) from this point on
//
// Edit mode: when `editingPill` is passed, the sheet opens pre-filled
// with that pill's attributes and the commit button replaces the
// existing pill in-place instead of inserting a new one at the caret.
//
// Autofill preview: when editing/inserting a section with a blank
// title, the sheet computes the running header that WILL be used
// (the next heading's text) and shows it live so the writer can see
// the resolved header before committing.

import Feather from "@react-native-vector-icons/feather";
import { useEffect, useMemo, useState } from "react";
import {
  Pressable,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

import {
  DENSITY_LEVEL_LABEL,
  SECTION_NUMBERING_LABEL,
  renderDensityMarker,
  renderFootnoteMarker,
  renderHeaderMarker,
  renderSectionMarker,
  type DensityLevel,
  type SectionNumbering,
} from "@/src/lib/editor-commands";
import type { EditRequest } from "@/src/lib/editor-paginator";
import Animated, { FadeIn } from "react-native-reanimated";
import { EditorSheet, SheetPrimaryButton } from "@/src/components/editor/editor-sheet";
import { makeStyles, spacing, useTheme } from "@/src/theme";

export interface PublisherToolsModalProps {
  visible: boolean;
  onClose: () => void;
  /** Called on commit. When editingPill was provided, pillId is set. */
  onInsert: (html: string, pillId?: string) => void;
  /** Pre-fill state from an existing pill tap (tap-to-edit). */
  editingPill?: EditRequest | null;
  /** Current editor body HTML — used for the running-header preview. */
  currentHtml?: string;
}

type Tab = "section" | "header" | "footnote" | "density";

function cmdToTab(cmd: EditRequest["cmd"] | undefined): Tab {
  if (cmd === "header") return "header";
  if (cmd === "footnote") return "footnote";
  if (cmd === "density") return "density";
  return "section";
}

// Scan HTML for the first heading that comes AFTER the given pill id.
// If no pillId is supplied, returns the first heading in the doc.
// Headers encountered before the pill id itself are skipped.
function autofillPreview(
  html: string,
  pillId: string | undefined,
): string {
  if (!html) return "";
  let scope = html;
  if (pillId) {
    // Narrow the scope to content AFTER the pill with this id.
    const idx = html.indexOf(`data-mee-pill-id="${pillId}"`);
    if (idx >= 0) {
      const closing = html.indexOf(">", idx);
      scope = closing > 0 ? html.slice(closing + 1) : html;
    }
  }
  // Stop at the next header pill (explicit running header wins).
  const stopAt = scope.search(/<span[^>]*data-mee-cmd="header"/i);
  if (stopAt >= 0) scope = scope.slice(0, stopAt);
  const m = scope.match(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/i);
  if (!m) return "";
  return m[1]
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .substring(0, 120);
}

export function PublisherToolsModal({
  visible,
  onClose,
  onInsert,
  editingPill,
  currentHtml,
}: PublisherToolsModalProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  const isEditing = !!editingPill;

  // Tab selection — honours editing mode on mount.
  const [tab, setTab] = useState<Tab>("section");

  // Section state
  const [secNumbering, setSecNumbering] = useState<SectionNumbering>("1");
  const [secReset, setSecReset] = useState(true);
  const [secStart, setSecStart] = useState("1");
  const [secTitle, setSecTitle] = useState("");

  // Header state
  const [headerText, setHeaderText] = useState("");

  // Footnote state
  const [fnText, setFnText] = useState("");

  // Density state
  const [density, setDensity] = useState<DensityLevel>("comfortable");

  // Pre-fill from editingPill when the sheet opens.
  useEffect(() => {
    if (!visible) return;
    if (!editingPill) {
      // Entering INSERT mode — leave current values (writer might have
      // been mid-edit when they closed and reopened).
      return;
    }
    setTab(cmdToTab(editingPill.cmd));
    if (editingPill.cmd === "section") {
      setSecNumbering(
        (editingPill.numbering as SectionNumbering) ?? "1",
      );
      setSecReset(!!editingPill.reset);
      setSecStart(String(editingPill.startAt ?? 1));
      setSecTitle(editingPill.title ?? "");
    } else if (editingPill.cmd === "header") {
      setHeaderText(editingPill.text ?? "");
    } else if (editingPill.cmd === "footnote") {
      setFnText(editingPill.text ?? "");
    } else if (editingPill.cmd === "density") {
      setDensity((editingPill.level as DensityLevel) ?? "comfortable");
    }
  }, [visible, editingPill]);

  // Running-header live preview: what the paginator WILL use.
  const resolvedHeader = useMemo(() => {
    if (tab !== "section") return "";
    const trimmed = secTitle.trim();
    if (trimmed) return trimmed;
    return autofillPreview(currentHtml ?? "", editingPill?.pillId);
  }, [tab, secTitle, currentHtml, editingPill?.pillId]);

  function commit() {
    let html = "";
    if (tab === "section") {
      const startNum = parseInt(secStart, 10);
      html = renderSectionMarker({
        numbering: secNumbering,
        reset: secReset,
        startAt: secReset && Number.isFinite(startNum) ? startNum : undefined,
        title: secTitle.trim() || undefined,
      });
    } else if (tab === "header") {
      html = renderHeaderMarker(headerText.trim());
    } else if (tab === "footnote") {
      if (!fnText.trim()) return;
      html = renderFootnoteMarker(fnText.trim());
    } else if (tab === "density") {
      html = renderDensityMarker(density);
    }
    if (!html) return;
    onInsert(html, editingPill?.pillId);
    // Reset local draft state so the sheet opens fresh next time.
    setSecTitle("");
    setHeaderText("");
    setFnText("");
    onClose();
  }

  const styleOptions: SectionNumbering[] = ["1", "i", "I", "a", "A"];
  const densityOptions: DensityLevel[] = ["compact", "comfortable", "roomy"];

  const TOOLS: { key: Tab; icon: any; label: string; blurb: string }[] = [
    { key: "section", icon: "bookmark", label: "Section", blurb: "New part with its own page numbers" },
    { key: "header", icon: "align-center", label: "Header", blurb: "Text at the top of every page" },
    { key: "footnote", icon: "hash", label: "Footnote", blurb: "Numbered note at the page bottom" },
    { key: "density", icon: "maximize-2", label: "Spacing", blurb: "Tighter or roomier text from here" },
  ];

  return (
    <EditorSheet
      visible={visible}
      onClose={onClose}
      title="eScribe tools"
      subtitle={
        isEditing
          ? "Editing the marker you tapped. Saving replaces it in place."
          : "Add book-style page features where your cursor is."
      }
      icon="feather"
      testID="editor-publisher-tools"
      maxHeightRatio={0.9}
      headerRight={
        isEditing ? (
          <View style={styles.editBadge}>
            <Feather name="edit-3" size={11} color={colors.onBrandPrimary} />
            <Text style={styles.editBadgeText}>Editing</Text>
          </View>
        ) : null
      }
      footer={
        <SheetPrimaryButton
          label={isEditing ? "Save changes" : `Insert ${TOOLS.find((x) => x.key === tab)?.label.toLowerCase()}`}
          icon={isEditing ? "check" : "plus"}
          onPress={commit}
          disabled={tab === "footnote" && !fnText.trim()}
          testID="pub-commit"
        />
      }
    >
          <View style={styles.toolGrid}>
            {TOOLS.map((t) => {
              const active = tab === t.key;
              const disabled = isEditing && !active;
              return (
                <Pressable
                  key={t.key}
                  style={({ pressed }) => [
                    styles.toolCard,
                    active && styles.toolCardActive,
                    disabled && { opacity: 0.35 },
                    pressed && !disabled && { transform: [{ scale: 0.97 }] },
                  ]}
                  onPress={() => !disabled && setTab(t.key)}
                  disabled={disabled}
                  testID={`pub-tab-${t.key}`}
                >
                  <View style={[styles.toolIcon, active && styles.toolIconActive]}>
                    <Feather
                      name={t.icon}
                      size={16}
                      color={active ? colors.onBrandPrimary : colors.brandPrimary}
                    />
                  </View>
                  <Text style={[styles.toolLabel, active && { color: colors.brandPrimary }]}>
                    {t.label}
                  </Text>
                  <Text style={styles.toolBlurb} numberOfLines={2}>
                    {t.blurb}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Animated.View key={tab} entering={FadeIn.duration(180)} style={styles.panelBox}>
          {/* Section panel */}
          {tab === "section" ? (
            <View style={{ gap: 8 }}>
              <Text style={styles.groupLabel}>Numbering style</Text>
              <View style={styles.pillRow}>
                {styleOptions.map((s) => {
                  const active = secNumbering === s;
                  return (
                    <TouchableOpacity
                      key={s}
                      style={[styles.pill, active && styles.pillActive]}
                      onPress={() => setSecNumbering(s)}
                      testID={`pub-numbering-${s}`}
                    >
                      <Text
                        style={[
                          styles.pillText,
                          active && styles.pillTextActive,
                        ]}
                      >
                        {SECTION_NUMBERING_LABEL[s]}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <View style={styles.rowAligned}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.groupLabel}>Restart page numbers</Text>
                  <Text style={styles.rowHint}>
                    Front matter → body usually resets to 1.
                  </Text>
                </View>
                <Switch
                  value={secReset}
                  onValueChange={setSecReset}
                  trackColor={{
                    true: colors.brandPrimary,
                    false: colors.borderStrong,
                  }}
                  testID="pub-reset-toggle"
                />
              </View>

              {secReset ? (
                <>
                  <Text style={styles.groupLabel}>Start at</Text>
                  <TextInput
                    keyboardType="number-pad"
                    value={secStart}
                    onChangeText={(t) =>
                      setSecStart(t.replace(/[^0-9]/g, "") || "")
                    }
                    style={styles.input}
                    placeholder="1"
                    placeholderTextColor={colors.muted}
                    testID="pub-start-input"
                  />
                </>
              ) : null}

              <Text style={styles.groupLabel}>
                Section title (optional, becomes running header)
              </Text>
              <TextInput
                value={secTitle}
                onChangeText={setSecTitle}
                style={styles.input}
                placeholder="Chapter 1 — The Journey"
                placeholderTextColor={colors.muted}
                testID="pub-section-title"
              />
              <Text style={[styles.rowHint, { marginTop: 4 }]}>
                Leave blank to auto-fill from the next heading in the section.
              </Text>

              {/* Live running-header preview — shows the exact text
                   that will appear on every page in this section. */}
              <View style={styles.previewBox} testID="pub-header-preview">
                <Text style={styles.previewLabel}>Running header</Text>
                <Text
                  style={[
                    styles.previewValue,
                    !resolvedHeader && { fontStyle: "italic", color: colors.muted },
                  ]}
                  numberOfLines={1}
                >
                  {resolvedHeader ||
                    "— blank (no heading found after this section)"}
                </Text>
                {!secTitle.trim() && resolvedHeader ? (
                  <Text style={styles.previewHint}>
                    from next heading · edit title to override
                  </Text>
                ) : null}
              </View>
            </View>
          ) : null}

          {/* Running header panel */}
          {tab === "header" ? (
            <View style={{ gap: 8 }}>
              <Text style={styles.groupLabel}>Header text</Text>
              <Text style={styles.rowHint}>
                Appears above the page content after every break. Leave empty
                to clear the header for pages that follow.
              </Text>
              <TextInput
                value={headerText}
                onChangeText={setHeaderText}
                style={styles.input}
                placeholder="Part II · The Long Road"
                placeholderTextColor={colors.muted}
                testID="pub-header-input"
              />
            </View>
          ) : null}

          {/* Footnote panel */}
          {tab === "footnote" ? (
            <View style={{ gap: 8 }}>
              <Text style={styles.groupLabel}>Footnote text</Text>
              <Text style={styles.rowHint}>
                A small superscript number is dropped at the caret; the full
                note shows in the footer of the page the reference lands on.
              </Text>
              <TextInput
                value={fnText}
                onChangeText={setFnText}
                multiline
                style={[styles.input, { minHeight: 90, textAlignVertical: "top" }]}
                placeholder="See Smith (2024) for the longer argument."
                placeholderTextColor={colors.muted}
                testID="pub-footnote-input"
              />
            </View>
          ) : null}

          {/* Density panel */}
          {tab === "density" ? (
            <View style={{ gap: 8 }}>
              <Text style={styles.groupLabel}>Density from here on</Text>
              <Text style={styles.rowHint}>
                Mid-doc density change — useful for reference tables or a
                roomier chapter opener.
              </Text>
              <View style={styles.pillRow}>
                {densityOptions.map((d) => {
                  const active = density === d;
                  return (
                    <TouchableOpacity
                      key={d}
                      style={[styles.pill, active && styles.pillActive]}
                      onPress={() => setDensity(d)}
                      testID={`pub-density-${d}`}
                    >
                      <Text
                        style={[
                          styles.pillText,
                          active && styles.pillTextActive,
                        ]}
                      >
                        {DENSITY_LEVEL_LABEL[d]}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          ) : null}

          </Animated.View>
    </EditorSheet>
  );
}

const useStyles = makeStyles((colors) => ({
  toolGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 14 },
  toolCard: {
    width: "48.5%",
    padding: 12,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    gap: 4,
  },
  toolCardActive: {
    borderColor: colors.brandPrimary,
    backgroundColor: colors.brandTertiary,
  },
  toolIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: colors.brandTertiary,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  toolIconActive: { backgroundColor: colors.brandPrimary },
  toolLabel: { color: colors.onSurface, fontSize: 14.5, fontWeight: "700" },
  toolBlurb: { color: colors.muted, fontSize: 11.5, lineHeight: 15 },
  panelBox: {
    padding: 14,
    borderRadius: 16,
    backgroundColor: colors.surfaceSecondary,
    gap: 8,
  },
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
    gap: spacing.sm,
    maxHeight: "92%",
  },
  handle: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.divider,
    marginBottom: spacing.sm,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  title: {
    color: colors.onSurface,
    fontSize: 20,
    fontWeight: "700",
    letterSpacing: -0.3,
  },
  editBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.brandPrimary,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  editBadgeText: {
    color: colors.onBrandPrimary,
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.5,
  },
  subtitle: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 17,
    marginBottom: spacing.sm,
  },
  tabRow: {
    flexDirection: "row",
    gap: 6,
    marginVertical: spacing.sm,
  },
  tab: {
    flex: 1,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 4,
    paddingVertical: 8,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  tabActive: {
    backgroundColor: colors.brandPrimary,
    borderColor: colors.brandPrimary,
  },
  tabText: {
    color: colors.onSurfaceSecondary,
    fontSize: 11,
    fontWeight: "600",
    letterSpacing: 0.3,
  },
  tabTextActive: { color: colors.onBrandPrimary },
  groupLabel: {
    color: colors.onSurfaceSecondary,
    fontSize: 12.5,
    fontWeight: "700",
    marginTop: 4,
  },
  rowAligned: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  rowHint: { color: colors.muted, fontSize: 12, lineHeight: 16 },
  pillRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  pill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  pillActive: {
    backgroundColor: colors.brandPrimary,
    borderColor: colors.brandPrimary,
  },
  pillText: {
    color: colors.onSurfaceSecondary,
    fontSize: 12,
    fontWeight: "600",
  },
  pillTextActive: { color: colors.onBrandPrimary },
  input: {
    minHeight: 44,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    color: colors.onSurface,
    backgroundColor: colors.surface,
    fontSize: 15,
  },
  previewBox: {
    marginTop: spacing.sm,
    padding: 12,
    borderRadius: 12,
    backgroundColor: colors.surface,
    borderLeftWidth: 3,
    borderLeftColor: colors.brandPrimary,
  },
  previewLabel: {
    color: colors.muted,
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 2,
    textTransform: "uppercase",
    marginBottom: 2,
  },
  previewValue: {
    color: colors.onSurface,
    fontSize: 14,
    fontWeight: "600",
  },
  previewHint: {
    color: colors.muted,
    fontSize: 11,
    marginTop: 3,
    fontStyle: "italic",
  },
  confirmBtn: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 6,
    marginTop: spacing.md,
    height: 44,
    borderRadius: 4,
    backgroundColor: colors.brandPrimary,
  },
  confirmBtnText: {
    color: colors.onBrandPrimary,
    fontSize: 14,
    fontWeight: "700",
    letterSpacing: 0.4,
  },
}));
