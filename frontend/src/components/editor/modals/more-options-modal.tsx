// The "More options" modal — VIEW / FILE / EXPORT sections opened from the
// editor's overflow button. Pure UI: state lives in the parent so tier-gate
// logic, mutations and share sheets stay where they belong.

import Feather from "@react-native-vector-icons/feather";
import React from "react";
import { Modal, Pressable, Switch, Text, TouchableOpacity, View } from "react-native";

import { useEditorStyles } from "@/src/components/editor/editor-styles";
import type { ExportFormat } from "@/src/lib/exporters";
import { useTheme } from "@/src/theme";
import { AppScrollView as ScrollView } from "@/src/components/app-scroll-view";
import {
  DENSITIES,
  DENSITY_LABEL,
  type Density,
} from "@/src/lib/density-scale";

type ToggleKey = "word" | "toolbar" | "font" | "guides";

export type MoreOptionsToggle = {
  key: ToggleKey;
  label: string;
  hint: string;
  value: boolean;
  set: (v: boolean) => void;
};

type ExportRow = {
  key: ExportFormat;
  label: string;
  hint: string;
  icon: React.ComponentProps<typeof Feather>["name"];
};

const EXPORTS: readonly ExportRow[] = [
  { key: "pdf", label: "PDF", hint: "Universal, ready to share", icon: "file" },
  { key: "printpdf", label: "Print-ready PDF", hint: "For a print shop: 300 dpi, bleed, crop marks", icon: "crop" },
  { key: "html", label: "HTML", hint: ".html — opens directly in Word", icon: "code" },
  { key: "rtf", label: "Rich Text (RTF)", hint: "Classic word-processor interchange", icon: "align-left" },
  { key: "txt", label: "Plain text", hint: ".txt — pure content", icon: "file-text" },
] as const;

export type MoreOptionsModalProps = {
  visible: boolean;
  onClose: () => void;

  toggles: readonly MoreOptionsToggle[];

  // Per-document density override. Switching rescales every font-size
  // in the doc proportionally, preserving the hierarchy a template
  // designer baked in (headings stay relatively bigger than body).
  density: Density;
  onDensityChange: (d: Density) => void;
  onInsertPageBreak: () => void;
  onPublisherTools: () => void;

  hasFindReplace: boolean;
  hasUserTemplates: boolean;
  hasDocxImport: boolean;
  hasPrintReady: boolean;
  hasHandwritingRaw: boolean;
  hasHandwritingPolished: boolean;

  onFindReplace: () => void;
  onSpellcheck: () => void;
  onInsertLogo: () => void;
  onHandwriting: () => void;
  onPrint: () => void;
  onSaveAs: () => void;
  onInsertImage: () => void;
  onCreateCover: () => void;
  onImportTemplate: () => void;
  onVersionHistory: () => void;
  onSaveAsTemplate: () => void;
  onImportAsTemplate: () => void;
  onImportMarkdown: () => void;
  onShareSnippet: () => void;
  onDelete: () => void;
  onExport: (f: ExportFormat) => void;
};

export function MoreOptionsModal({
  visible,
  onClose,
  toggles,
  density,
  onDensityChange,
  onInsertPageBreak,
  onPublisherTools,
  hasFindReplace,
  hasUserTemplates,
  hasDocxImport,
  hasPrintReady,
  hasHandwritingRaw,
  hasHandwritingPolished,
  onFindReplace,
  onSpellcheck,
  onInsertLogo,
  onHandwriting,
  onPrint,
  onSaveAs,
  onInsertImage,
  onCreateCover,
  onImportTemplate,
  onVersionHistory,
  onSaveAsTemplate,
  onImportAsTemplate,
  onImportMarkdown,
  onShareSnippet,
  onDelete,
  onExport,
}: MoreOptionsModalProps) {
  const styles = useEditorStyles();
  const { colors } = useTheme();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <Pressable style={styles.modalBackdrop} onPress={onClose}>
        <Pressable
          style={styles.moreMenu}
          onPress={() => {}}
          testID="editor-more-menu"
        >
          <ScrollView showsVerticalScrollIndicator={false}>
            {/* ---------- VIEW ---------- */}
            <Text style={styles.moreSectionLabel}>VIEW</Text>
            {toggles.map((t) => (
              <View style={styles.toggleRow} key={t.key} testID={`toggle-${t.key}`}>
                <View style={styles.toggleLeft}>
                  <Feather name="eye" size={16} color={colors.brandPrimary} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.toggleLabel}>{t.label}</Text>
                    <Text style={styles.toggleHint}>{t.hint}</Text>
                  </View>
                </View>
                <Switch
                  value={t.value}
                  onValueChange={t.set}
                  trackColor={{
                    true: colors.brandPrimary,
                    false: colors.borderStrong,
                  }}
                />
              </View>
            ))}

            {/* Density override — rescales every font-size in the
                doc proportionally. The template designer's hierarchy
                survives; the whole ramp just gets tighter or looser. */}
            <View style={styles.moreRow} testID="editor-density">
              <Feather name="maximize-2" size={18} color={colors.brandPrimary} />
              <View style={{ flex: 1 }}>
                <Text style={styles.moreRowLabel}>Density</Text>
                <Text style={styles.moreRowHint}>
                  Rescale every font size in this doc at once
                </Text>
                <View
                  style={{
                    flexDirection: "row",
                    marginTop: 8,
                    gap: 6,
                  }}
                >
                  {DENSITIES.map((d) => {
                    const active = d === density;
                    return (
                      <TouchableOpacity
                        key={d}
                        onPress={() => onDensityChange(d)}
                        testID={`density-${d}`}
                        style={{
                          flex: 1,
                          paddingVertical: 8,
                          paddingHorizontal: 10,
                          borderRadius: 6,
                          borderWidth: 1,
                          borderColor: active
                            ? colors.brandPrimary
                            : colors.borderStrong,
                          backgroundColor: active
                            ? colors.brandPrimary
                            : "transparent",
                          alignItems: "center",
                        }}
                      >
                        <Text
                          style={{
                            color: active
                              ? colors.onBrandPrimary
                              : colors.onSurface,
                            fontSize: 12,
                            fontWeight: "700",
                            letterSpacing: 0.3,
                          }}
                        >
                          {DENSITY_LABEL[d]}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            </View>

            <TouchableOpacity
              style={styles.moreRow}
              onPress={onInsertPageBreak}
              testID="editor-insert-page-break"
            >
              <Feather name="scissors" size={18} color={colors.brandPrimary} />
              <View style={{ flex: 1 }}>
                <Text style={styles.moreRowLabel}>Insert page break</Text>
                <Text style={styles.moreRowHint}>
                  Force a new page here — the next line starts on a fresh page
                </Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.moreRow}
              onPress={onPublisherTools}
              testID="editor-publisher-tools-open"
            >
              <Feather name="bookmark" size={18} color={colors.brandPrimary} />
              <View style={{ flex: 1 }}>
                <Text style={styles.moreRowLabel}>eScribe Tools</Text>
                <Text style={styles.moreRowHint}>
                  Section breaks, running headers, footnotes, mid-doc density
                  — everything a long-form manuscript needs
                </Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.moreRow}
              onPress={onFindReplace}
              testID="editor-find-replace-open"
            >
              <Feather name="search" size={18} color={colors.brandPrimary} />
              <View style={{ flex: 1 }}>
                <Text style={styles.moreRowLabel}>Find &amp; Replace</Text>
                <Text style={styles.moreRowHint}>
                  Search and swap text across the document
                </Text>
              </View>
              {!hasFindReplace ? (
                <View style={styles.tierChip}>
                  <Feather name="lock" size={10} color={colors.onBrandTertiary} />
                  <Text style={styles.tierChipText}>STUDIO</Text>
                </View>
              ) : null}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.moreRow}
              onPress={onSpellcheck}
              testID="editor-spellcheck-open"
            >
              <Feather name="check-square" size={18} color={colors.brandPrimary} />
              <View style={{ flex: 1 }}>
                <Text style={styles.moreRowLabel}>Spellcheck</Text>
                <Text style={styles.moreRowHint}>
                  Offline squiggles across up to 8 bundled languages —
                  English, Français, Español, Português, Русский, हिन्दी,
                  Deutsch and 中文.
                </Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.moreRow}
              onPress={onInsertLogo}
              testID="editor-insert-logo"
            >
              <Feather name="award" size={18} color={colors.brandPrimary} />
              <View style={{ flex: 1 }}>
                <Text style={styles.moreRowLabel}>Insert logo</Text>
                <Text style={styles.moreRowHint}>
                  Small brand mark inline — JPG, PNG, GIF or WebP.
                </Text>
              </View>
            </TouchableOpacity>

            {/* Studio: rough handwriting → text; Carpet unlocks polished mode. */}
            <TouchableOpacity
              style={styles.moreRow}
              onPress={onHandwriting}
              testID="editor-handwriting-open"
            >
              <Feather name="edit-3" size={18} color={colors.brandPrimary} />
              <View style={{ flex: 1 }}>
                <Text style={styles.moreRowLabel}>
                  Handwrite → text
                  {!hasHandwritingRaw
                    ? " · Studio"
                    : !hasHandwritingPolished
                      ? " · raw"
                      : " · polished"}
                </Text>
                <Text style={styles.moreRowHint}>
                  {!hasHandwritingRaw
                    ? "Scribble with finger or stylus — on-device recognition, no network. Studio unlocks the raw version; Carpet adds candidate picker + cleanup."
                    : !hasHandwritingPolished
                      ? "Raw recognition — top ML Kit candidate inserted as-is. Upgrade to Carpet for a candidate picker + auto-capitalise & smart quotes."
                      : "Polished — pick from up to 3 candidates; auto-capitalise and smart-quote applied before insert."}
                </Text>
              </View>
              {!hasHandwritingRaw ? (
                <View style={styles.tierChip}>
                  <Feather name="lock" size={10} color={colors.onBrandTertiary} />
                  <Text style={styles.tierChipText}>STUDIO</Text>
                </View>
              ) : !hasHandwritingPolished ? (
                <View style={styles.tierChip}>
                  <Feather name="lock" size={10} color={colors.onBrandTertiary} />
                  <Text style={styles.tierChipText}>CARPET</Text>
                </View>
              ) : null}
            </TouchableOpacity>

            {/* ---------- FILE ---------- */}
            <Text style={styles.moreSectionLabel}>FILE</Text>
            <TouchableOpacity style={styles.moreRow} onPress={onPrint} testID="editor-print">
              <Feather name="printer" size={18} color={colors.brandPrimary} />
              <View style={{ flex: 1 }}>
                <Text style={styles.moreRowLabel}>Print…</Text>
                <Text style={styles.moreRowHint}>
                  Send to a printer or save as PDF (system dialog)
                </Text>
              </View>
            </TouchableOpacity>
            <TouchableOpacity style={styles.moreRow} onPress={onSaveAs} testID="editor-save-as">
              <Feather name="copy" size={18} color={colors.brandPrimary} />
              <View style={{ flex: 1 }}>
                <Text style={styles.moreRowLabel}>Save As…</Text>
                <Text style={styles.moreRowHint}>
                  Duplicate this document under a new title
                </Text>
              </View>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.moreRow}
              onPress={onInsertImage}
              testID="editor-insert-image"
            >
              <Feather name="image" size={18} color={colors.brandPrimary} />
              <View style={{ flex: 1 }}>
                <Text style={styles.moreRowLabel}>Insert Image</Text>
                <Text style={styles.moreRowHint}>Pick from your photo library</Text>
              </View>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.moreRow}
              onPress={onCreateCover}
              testID="editor-create-cover"
            >
              <Feather name="bookmark" size={18} color={colors.brandPrimary} />
              <View style={{ flex: 1 }}>
                <Text style={styles.moreRowLabel}>Create Cover</Text>
                <Text style={styles.moreRowHint}>
                  Insert a title / subtitle / author page at the top
                </Text>
              </View>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.moreRow}
              onPress={onImportTemplate}
              testID="editor-import-template"
            >
              <Feather name="file-plus" size={18} color={colors.brandPrimary} />
              <View style={{ flex: 1 }}>
                <Text style={styles.moreRowLabel}>Import Template</Text>
                <Text style={styles.moreRowHint}>
                  Pick an .html, .md or .txt template from your files
                </Text>
              </View>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.moreRow}
              onPress={onVersionHistory}
              testID="editor-version-history"
            >
              <Feather name="clock" size={18} color={colors.brandPrimary} />
              <View style={{ flex: 1 }}>
                <Text style={styles.moreRowLabel}>Version history</Text>
                <Text style={styles.moreRowHint}>
                  Browse prior snapshots and restore — retention scales with your tier
                </Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.moreRow}
              onPress={onSaveAsTemplate}
              testID="editor-save-as-template"
            >
              <Feather name="bookmark" size={18} color={colors.brandPrimary} />
              <View style={{ flex: 1 }}>
                <Text style={styles.moreRowLabel}>
                  Save as Template
                  {!hasUserTemplates ? " · Author" : ""}
                </Text>
                <Text style={styles.moreRowHint}>
                  Turn this document into a reusable starter in your Templates picker
                </Text>
              </View>
              {!hasUserTemplates ? (
                <Feather name="lock" size={14} color={colors.muted} />
              ) : null}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.moreRow}
              onPress={onImportAsTemplate}
              testID="editor-import-as-template"
            >
              <Feather name="upload" size={18} color={colors.brandPrimary} />
              <View style={{ flex: 1 }}>
                <Text style={styles.moreRowLabel}>
                  Import file
                  {!hasUserTemplates ? " · Author" : ""}
                  {hasUserTemplates && hasDocxImport ? " · +.docx" : ""}
                </Text>
                <Text style={styles.moreRowHint}>
                  {hasDocxImport
                    ? "Pick a .docx / .txt / .md / .rtf / .html — choose to save as template or open as a new document."
                    : "Pick any .txt / .md / .rtf / .html — choose to save as template or open as a new document. Upgrade to Studio for .docx."}
                </Text>
              </View>
              {!hasUserTemplates ? (
                <Feather name="lock" size={14} color={colors.muted} />
              ) : null}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.moreRow}
              onPress={onImportMarkdown}
              testID="editor-import-open"
            >
              <Feather name="download" size={18} color={colors.brandPrimary} />
              <View style={{ flex: 1 }}>
                <Text style={styles.moreRowLabel}>Import Markdown / Text</Text>
                <Text style={styles.moreRowHint}>
                  Paste .md or .txt to keep the formatting
                </Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.moreRow}
              onPress={onShareSnippet}
              testID="editor-snippet-open"
            >
              <Feather name="share-2" size={18} color={colors.brandPrimary} />
              <View style={{ flex: 1 }}>
                <Text style={styles.moreRowLabel}>Share Snippet</Text>
                <Text style={styles.moreRowHint}>
                  Turn a passage into a shareable card
                </Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity style={styles.moreRow} onPress={onDelete} testID="editor-delete">
              <Feather name="trash-2" size={18} color={colors.warning} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.moreRowLabel, { color: colors.warning }]}>
                  Delete document
                </Text>
                <Text style={styles.moreRowHint}>Move to trash</Text>
              </View>
            </TouchableOpacity>

            {/* ---------- EXPORT ---------- */}
            <Text style={styles.moreSectionLabel}>EXPORT</Text>
            <Text style={styles.moreSubtitle}>
              All formats open natively in Word, Pages, LibreOffice or WordPerfect.
            </Text>
            {EXPORTS.map((item) => (
              <TouchableOpacity
                key={item.key}
                style={styles.moreRow}
                onPress={() => onExport(item.key)}
                testID={`export-${item.key}`}
              >
                <Feather name={item.icon} size={18} color={colors.brandPrimary} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.moreRowLabel}>
                    {item.label}
                    {item.key === "printpdf" && !hasPrintReady ? " · Studio" : ""}
                  </Text>
                  <Text style={styles.moreRowHint}>{item.hint}</Text>
                </View>
                <Feather
                  name={item.key === "printpdf" && !hasPrintReady ? "lock" : "share"}
                  size={16}
                  color={colors.muted}
                />
              </TouchableOpacity>
            ))}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
