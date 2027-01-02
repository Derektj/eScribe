// File-ops dropdown — pops out of the editor's "⋮" top-right button
// with three focused actions:
//
//   * Save as  → pick a format (TXT / HTML / RTF* / PDF) and drop the
//                file to the device's filesystem (via share-sheet so
//                "Save to Files" / "Save to Downloads" is one tap).
//   * Print    → fire `expo-print`'s native dialog so the writer can
//                pick any printer the device sees (AirPrint, cloud
//                print, USB).
//   * Export   → same format picker, but the dialog is labelled for
//                sending (Mail / Messages / WhatsApp / AirDrop / …).
//
// Below the three primary rows is a small "More tools…" link that
// opens the existing MoreOptionsModal so Find & Replace, Spellcheck,
// Handwriting, Insert Image, Version History, Save as Template,
// Delete etc. are all still one tap away. We never remove features —
// just surface the most-used ones.
//
// Positioning: rendered inside a <Modal transparent /> so it floats
// above the editor chrome without pushing anything else out of the
// way. The card sits in the top-right under the status bar; a tap
// anywhere outside dismisses it.
//
// *RTF is Studio-tier. We still show the chip so writers see what
// they'll unlock on upgrade — the handler is responsible for the
// paywall gate.

import Feather from "@react-native-vector-icons/feather";
import { useEffect, useState } from "react";
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

import { FEATURE_TIER } from "@/src/lib/entitlements";
import { TIER_INFO } from "@/src/lib/iap";
import {
  loadRecentExports,
  subscribeRecentExports,
  type RecentExport,
} from "@/src/lib/recent-exports";
import { makeStyles, spacing, useTheme } from "@/src/theme";

export type FileFormat = "txt" | "html" | "rtf" | "pdf" | "printpdf";

type Props = {
  visible: boolean;
  onClose: () => void;
  topInset: number;
  /** Called with the chosen format; the editor writes the file and
   *  pops a share-sheet whose dialog title reads like a save flow. */
  onSaveAs: (format: FileFormat) => void;
  /** Called with no args; the editor fires `Print.printAsync`. */
  onPrint: () => void;
  /** Called with the chosen format; same code path as `onSaveAs`
   *  but the share-sheet dialog title is framed for sending. */
  onExport: (format: FileFormat) => void;
  /** Opens the legacy MoreOptionsModal with every other tool. */
  onMoreTools: () => void;
  /** True when the writer's tier includes .rtf exports. The row is
   *  always shown so writers can see the format exists, but tapping
   *  it will route through the editor's paywall when not entitled. */
  hasRtf?: boolean;
  hasPrintReady?: boolean;
};

type Submenu = "save" | "export" | null;

export function FileOpsDropdown({
  visible,
  onClose,
  topInset,
  onSaveAs,
  onPrint,
  onExport,
  onMoreTools,
  hasRtf,
  hasPrintReady,
}: Props) {
  const { colors } = useTheme();
  const styles = useStyles();
  // Which format submenu is currently open. Null = showing the top
  // three actions.
  const [sub, setSub] = useState<Submenu>(null);
  const [recents, setRecents] = useState<RecentExport[]>([]);

  // Load the writer's recent-exports list on mount, then subscribe to
  // further writes so a successful export elsewhere in the editor
  // bubbles into the pill strip without re-mounting the dropdown.
  useEffect(() => {
    let alive = true;
    loadRecentExports().then((list) => {
      if (alive) setRecents(list);
    });
    const unsub = subscribeRecentExports((list) => setRecents(list));
    return () => {
      alive = false;
      unsub();
    };
  }, []);

  const close = () => {
    setSub(null);
    onClose();
  };

  const pickFormat = (fmt: FileFormat) => {
    if (sub === "save") onSaveAs(fmt);
    else if (sub === "export") onExport(fmt);
    close();
  };

  // Runs a recent {format, mode} entry directly, skipping the sub-view.
  const runRecent = (r: RecentExport) => {
    if (r.mode === "save") onSaveAs(r.format);
    else onExport(r.format);
    close();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={close}
    >
      <Pressable style={styles.backdrop} onPress={close}>
        <Pressable
          style={[styles.card, { top: topInset + 44 }]}
          onPress={() => {}}
          testID="file-ops-dropdown"
        >
          {sub === null ? (
            <>
              {recents.length > 0 ? (
                <>
                  <Text style={styles.header}>RECENT</Text>
                  <View
                    style={styles.recentRow}
                    testID="file-ops-recent-row"
                  >
                    {recents.slice(0, 3).map((r) => (
                      <TouchableOpacity
                        key={`${r.mode}:${r.format}`}
                        style={styles.recentChip}
                        onPress={() => runRecent(r)}
                        testID={`file-ops-recent-${r.mode}-${r.format}`}
                      >
                        <Feather
                          name={r.mode === "save" ? "save" : "share-2"}
                          size={11}
                          color={colors.brandPrimary}
                        />
                        <Text style={styles.recentChipText}>
                          {r.format === "printpdf" ? "PRINT PDF" : r.format.toUpperCase()}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  <View style={styles.divider} />
                </>
              ) : null}
              <Text style={styles.header}>FILE</Text>
              <TouchableOpacity
                style={styles.row}
                onPress={() => setSub("save")}
                testID="file-ops-save-as"
              >
                <View style={styles.rowIcon}>
                  <Feather
                    name="save"
                    size={16}
                    color={colors.brandPrimary}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowLabel}>Save as</Text>
                  <Text style={styles.rowHint}>
                    Write a file to this device
                  </Text>
                </View>
                <Feather
                  name="chevron-right"
                  size={16}
                  color={colors.muted}
                />
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.row}
                onPress={() => {
                  onPrint();
                  close();
                }}
                testID="file-ops-print"
              >
                <View style={styles.rowIcon}>
                  <Feather
                    name="printer"
                    size={16}
                    color={colors.brandPrimary}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowLabel}>Print</Text>
                  <Text style={styles.rowHint}>
                    Any printer paired with this device
                  </Text>
                </View>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.row}
                onPress={() => setSub("export")}
                testID="file-ops-export"
              >
                <View style={styles.rowIcon}>
                  <Feather
                    name="share-2"
                    size={16}
                    color={colors.brandPrimary}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowLabel}>Export</Text>
                  <Text style={styles.rowHint}>
                    Mail, Messages, WhatsApp, AirDrop…
                  </Text>
                </View>
                <Feather
                  name="chevron-right"
                  size={16}
                  color={colors.muted}
                />
              </TouchableOpacity>

              <View style={styles.divider} />

              <TouchableOpacity
                style={styles.rowSecondary}
                onPress={() => {
                  close();
                  onMoreTools();
                }}
                testID="file-ops-more-tools"
              >
                <Feather
                  name="sliders"
                  size={14}
                  color={colors.muted}
                />
                <Text style={styles.rowSecondaryLabel}>More tools…</Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              <View style={styles.subHeader}>
                <TouchableOpacity
                  onPress={() => setSub(null)}
                  hitSlop={10}
                  testID="file-ops-sub-back"
                >
                  <Feather
                    name="chevron-left"
                    size={16}
                    color={colors.onSurface}
                  />
                </TouchableOpacity>
                <Text style={styles.subHeaderText}>
                  {sub === "save" ? "SAVE AS" : "EXPORT AS"}
                </Text>
              </View>

              {FORMAT_ROWS.map((f) => {
                const needs =
                  f.key === "rtf" && !hasRtf
                    ? "rtf"
                    : f.key === "printpdf" && !hasPrintReady
                      ? "print_ready_pdf"
                      : null;
                return (
                  <TouchableOpacity
                    key={f.key}
                    style={styles.row}
                    onPress={() => pickFormat(f.key)}
                    testID={`file-ops-${sub}-${f.key}`}
                  >
                    <View style={styles.rowIcon}>
                      <Text style={styles.rowIconText}>{f.badge}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowLabel}>{f.label}</Text>
                      <Text style={styles.rowHint}>{f.hint}</Text>
                    </View>
                    {needs ? (
                      <View style={styles.lockChip}>
                        <Feather
                          name="lock"
                          size={10}
                          color={colors.brandPrimary}
                        />
                        <Text style={styles.lockChipText}>{TIER_INFO[FEATURE_TIER[needs]].name}</Text>
                      </View>
                    ) : null}
                  </TouchableOpacity>
                );
              })}
            </>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const FORMAT_ROWS: {
  key: FileFormat;
  label: string;
  hint: string;
  badge: string;
}[] = [
  { key: "pdf",  label: "PDF",   hint: "Final delivery format",            badge: "PDF" },
  { key: "printpdf", label: "Print-ready PDF", hint: "For a print shop: 300 dpi, bleed, crop marks", badge: "300" },
  { key: "html", label: "HTML",  hint: "Opens in any browser or Word",     badge: "HT" },
  { key: "txt",  label: "Plain text", hint: "Just the words, no styling",  badge: "TXT" },
  { key: "rtf",  label: "RTF",   hint: "Interchange with word processors", badge: "RTF" },
];

const useStyles = makeStyles((colors) => ({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.18)",
  },
  card: {
    position: "absolute",
    right: spacing.md,
    width: 280,
    backgroundColor: colors.surface,
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  header: {
    paddingHorizontal: 10,
    paddingTop: 2,
    paddingBottom: 8,
    fontSize: 10,
    letterSpacing: 1.5,
    fontWeight: "800",
    color: colors.muted,
  },
  recentRow: {
    flexDirection: "row",
    gap: 6,
    paddingHorizontal: 10,
    paddingBottom: 6,
    flexWrap: "wrap",
  },
  recentChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: colors.brandTertiary,
    borderWidth: 1,
    borderColor: colors.brandPrimary,
  },
  recentChipText: {
    color: colors.brandPrimary,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.3,
  },
  subHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 6,
    paddingTop: 2,
    paddingBottom: 8,
  },
  subHeaderText: {
    fontSize: 10,
    letterSpacing: 1.5,
    fontWeight: "800",
    color: colors.muted,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 10,
  },
  rowIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.brandTertiary,
  },
  rowIconText: {
    color: colors.brandPrimary,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.4,
  },
  rowLabel: {
    color: colors.onSurface,
    fontSize: 14,
    fontWeight: "700",
  },
  rowHint: {
    color: colors.muted,
    fontSize: 11,
    marginTop: 2,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
    marginVertical: 6,
    marginHorizontal: 10,
  },
  rowSecondary: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
  },
  rowSecondaryLabel: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: "600",
  },
  lockChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: colors.brandTertiary,
    borderWidth: 1,
    borderColor: colors.brandPrimary,
  },
  lockChipText: {
    color: colors.brandPrimary,
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 0.3,
  },
}));
