// Import bottom-sheet. Lets users bring a document into MEE from any of
// four sources: device storage (real file picker), Google Drive, email
// attachments and WhatsApp attachments. MEE is not in the phone's share
// list, so the last three explain how to save the file first.

import Feather from "@react-native-vector-icons/feather";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Alert, Linking, Modal, Platform, Pressable, Text, TouchableOpacity, View } from "react-native";

import { api } from "@/src/lib/api";
import { useEntitlements } from "@/src/lib/entitlements";
import { pickAndParseImportableFile } from "@/src/lib/user-templates";
import {
  buildCoverHtml,
  buildFiguresHtml,
  buildLogoHtml,
  pickAndProcessPhotos,
  type ProcessedPhoto,
} from "@/src/lib/photo-import";
import {
  PhotoInsertOptions,
  type PhotoInsertStyle,
} from "@/src/components/photo-insert-options";
import { useWriterPrefs } from "@/src/lib/writer-prefs";
import { makeStyles, spacing, useTheme } from "@/src/theme";
import { AppScrollView as ScrollView } from "@/src/components/app-scroll-view";

interface Props {
  visible: boolean;
  onClose: () => void;
}

type Source = "device" | "photo" | "logo" | "drive" | "email" | "whatsapp";

const SOURCES: {
  key: Source;
  icon: string;
  label: string;
  hint: string;
}[] = [
  {
    key: "device",
    icon: "smartphone",
    label: "Device storage",
    hint: "Pick a .txt, .md, .rtf, .html or (Studio and up) .docx file.",
  },
  {
    key: "photo",
    icon: "image",
    label: "Photo",
    hint: "Import a JPG, PNG, GIF or WebP image as a new document.",
  },
  {
    key: "logo",
    icon: "award",
    label: "Logo",
    hint: "Bring in a brand mark or wordmark to head up a new document.",
  },
  {
    key: "drive",
    icon: "cloud",
    label: "Google Drive",
    hint: "Download the file in Drive first, then pick it from Device storage.",
  },
  {
    key: "email",
    icon: "mail",
    label: "Email attachment",
    hint: "Save the attachment to your phone, then pick it from Device storage.",
  },
  {
    key: "whatsapp",
    icon: "message-circle",
    label: "WhatsApp attachment",
    hint: "Save the document to your phone, then pick it from Device storage.",
  },
];

export function ImportSheet({ visible, onClose }: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const prefs = useWriterPrefs();
  const ent = useEntitlements();
  const qc = useQueryClient();
  const [busy, setBusy] = useState<Source | null>(null);
  const [expanded, setExpanded] = useState<Source | null>(null);
  const [showWebWarn, setShowWebWarn] = useState(false);
  // Photo insert-style chooser (single-photo case).
  const [pendingPhoto, setPendingPhoto] = useState<ProcessedPhoto | null>(null);

  const doDevicePick = async () => {
    setBusy("device");
    try {
      const file = await pickAndParseImportableFile({ allowDocx: ent.has("docx_import") });
      if (!file.ok) {
        if (file.reason === "cancelled") return;
        if (file.reason === "docx-not-allowed") {
          Alert.alert("Word files need Studio", "Importing .docx comes with the Studio and Carpet versions.");
          return;
        }
        Alert.alert(
          "Import failed",
          file.reason === "empty-file"
            ? "That file was empty. Pick one with some text in it."
            : "MEE could not read that file. Text, Markdown, RTF, HTML and Word files work.",
        );
        return;
      }
      const doc = await api.createDocument({
        title: file.name,
        content_html: file.html,
        content_text: file.text,
        font_family: prefs.fontFamily,
        font_size: prefs.fontSize,
      });
      void qc.invalidateQueries({ queryKey: ["documents"] });
      onClose();
      router.push(`/editor/${doc.id}`);
    } catch (e: any) {
      Alert.alert("Import failed", e?.message ?? "Unknown error");
    } finally {
      setBusy(null);
    }
  };

  const pickFromDevice = async () => {
    // On react-native-web, Alert.alert with multiple buttons is unreliable —
    // fall back to an in-sheet Modal. On native, use the native Alert.
    if (Platform.OS === "web") {
      setShowWebWarn(true);
      return;
    }
    const confirmed = await new Promise<boolean>((resolve) => {
      Alert.alert(
        "Heads up — settings may be lost",
        "Fonts, margins, headers, page numbers and some colours and sizes from the original file may not carry over. You can set them again in the editor.\n\nContinue?",
        [
          { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
          { text: "Import anyway", onPress: () => resolve(true) },
        ],
        { cancelable: true, onDismiss: () => resolve(false) },
      );
    });
    if (!confirmed) return;
    await doDevicePick();
  };

  const openDrive = async () => {
    // Best-effort deep link — falls back to the web.
    try {
      const url = "googledrive://";
      const supported = await Linking.canOpenURL(url);
      if (supported) {
        await Linking.openURL(url);
        return;
      }
    } catch {
      // ignore
    }
    Linking.openURL("https://drive.google.com").catch(() => {});
  };

  const handlePick = (src: Source) => {
    if (src === "device") {
      pickFromDevice();
      return;
    }
    if (src === "photo") {
      pickPhoto();
      return;
    }
    if (src === "logo") {
      pickLogo();
      return;
    }
    if (src === "drive") {
      openDrive();
      return;
    }
    // Email + WhatsApp: expand instructions inline.
    setExpanded((cur) => (cur === src ? null : src));
  };

  const pickLogo = async () => {
    setBusy("logo");
    try {
      const photos = await pickAndProcessPhotos({ multiple: false });
      if (!photos || photos.length === 0) return;
      const photo = photos[0];
      // Wrap logo in a centred header block so it opens a fresh
      // branded document with the logo at the top.
      const html =
        `<p style="text-align:center;margin:0 0 24px 0;">${buildLogoHtml(
          photo,
          "large",
        )}</p><h1 style="text-align:center;">[Document title]</h1><p>&nbsp;</p>`;
      const doc = await api.createDocument({
        title: photo.caption || "Branded document",
        content_html: html,
        content_text: "",
        font_family: prefs.fontFamily,
        font_size: prefs.fontSize,
      });
      onClose();
      router.push(`/editor/${doc.id}`);
    } catch (e: any) {
      Alert.alert("Logo import failed", e?.message ?? "Unknown error");
    } finally {
      setBusy(null);
    }
  };

  const pickPhoto = async () => {
    setBusy("photo");
    try {
      const photos = await pickAndProcessPhotos({ multiple: true });
      if (!photos || photos.length === 0) return;
      if (photos.length === 1) {
        // Ask the user whether this should be a figure or a full-page cover.
        setPendingPhoto(photos[0]);
        return;
      }
      // Multi-photo import: each on its own page.
      const html = buildFiguresHtml(photos);
      const title = `Photo album · ${photos.length} images`;
      const doc = await api.createDocument({
        title,
        content_html: html,
        content_text: photos.map((p) => p.caption).join(" · "),
        font_family: prefs.fontFamily,
        font_size: prefs.fontSize,
      });
      onClose();
      router.push(`/editor/${doc.id}`);
    } catch (e: any) {
      Alert.alert("Photo import failed", e?.message ?? "Unknown error");
    } finally {
      setBusy(null);
    }
  };

  // Finalise a single-photo import after the user picks Figure vs Cover.
  const commitSinglePhoto = async (
    photo: ProcessedPhoto,
    style: PhotoInsertStyle,
    frame: import("@/src/lib/photo-suite").PhotoFrame,
  ) => {
    setPendingPhoto(null);
    try {
      const html =
        style === "cover"
          ? buildCoverHtml(photo)
          : frame === "none"
            ? buildFiguresHtml([photo])
            : require("@/src/lib/photo-suite").buildFramedFigureHtml(
                photo,
                frame,
                photo.caption,
              );
      const doc = await api.createDocument({
        title: photo.caption,
        content_html: html,
        content_text: photo.caption,
        font_family: prefs.fontFamily,
        font_size: prefs.fontSize,
      });
      onClose();
      router.push(`/editor/${doc.id}`);
    } catch (e: any) {
      Alert.alert("Photo import failed", e?.message ?? "Unknown error");
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable
          style={styles.sheet}
          onPress={() => {}}
          testID="documents-import-sheet"
        >
          <View style={styles.handle} />
          <Text style={styles.title}>Import a document</Text>
          <Text style={styles.subtitle}>
            Bring in an existing file from any of these sources.
          </Text>
          <ScrollView style={{ maxHeight: 460 }}>
            {SOURCES.map((s) => {
              const isBusy = busy === s.key;
              const isExpanded = expanded === s.key;
              return (
                <TouchableOpacity
                  key={s.key}
                  style={[styles.row, isExpanded && styles.rowExpanded]}
                  onPress={() => handlePick(s.key)}
                  activeOpacity={0.7}
                  disabled={isBusy}
                  testID={`import-source-${s.key}`}
                >
                  <View style={styles.rowIcon}>
                    <Feather
                      name={s.icon as any}
                      size={20}
                      color={colors.brandPrimary}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowLabel}>{s.label}</Text>
                    <Text style={styles.rowHint}>{s.hint}</Text>
                    {isExpanded && (s.key === "email" || s.key === "whatsapp") ? (
                      <View style={styles.stepsBox}>
                        <Text style={styles.stepsTitle}>
                          How to import via {s.label}:
                        </Text>
                        <Text style={styles.stepLine}>
                          1. Open the {s.key === "email" ? "email" : "chat"} that has the file.
                        </Text>
                        <Text style={styles.stepLine}>
                          2. Tap the attachment to preview it.
                        </Text>
                        <Text style={styles.stepLine}>
                          3. Tap {Platform.OS === "ios" ? "Share, then Save to Files" : "⋮, then Save or Download"}.
                        </Text>
                        <Text style={styles.stepLine}>
                          4. Come back here and tap Device storage.
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <Feather
                    name={isBusy ? "loader" : "chevron-right"}
                    size={16}
                    color={colors.muted}
                  />
                </TouchableOpacity>
              );
            })}
          </ScrollView>
          <TouchableOpacity
            style={styles.closeBtn}
            onPress={onClose}
            testID="import-close"
          >
            <Text style={styles.closeBtnText}>Done</Text>
          </TouchableOpacity>
        </Pressable>
      </Pressable>

      {/* Web fallback for the "Heads up" warning (react-native-web
          multi-button Alert isn't reliable). */}
      <Modal
        visible={showWebWarn}
        transparent
        animationType="fade"
        onRequestClose={() => setShowWebWarn(false)}
      >
        <Pressable
          style={styles.backdrop}
          onPress={() => setShowWebWarn(false)}
        >
          <Pressable
            style={[styles.sheet, { alignSelf: "center", maxWidth: 420 }]}
            onPress={() => {}}
            testID="import-web-warn"
          >
            <Text style={styles.title}>Heads up — settings may be lost</Text>
            <Text style={styles.subtitle}>
              Imported documents come in as plain text or Markdown. Fonts,
              sizes, colours, margins, headers/footers, page numbers and
              rotation settings from the source file will not carry over.
              Reapply them in the editor after import.
            </Text>
            <View style={{ flexDirection: "row", gap: spacing.sm }}>
              <TouchableOpacity
                style={[styles.closeBtn, { flex: 1, backgroundColor: colors.surfaceSecondary }]}
                onPress={() => setShowWebWarn(false)}
                testID="import-web-warn-cancel"
              >
                <Text style={[styles.closeBtnText, { color: colors.onSurface }]}>
                  Cancel
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.closeBtn, { flex: 1 }]}
                onPress={() => {
                  setShowWebWarn(false);
                  doDevicePick();
                }}
                testID="import-web-warn-confirm"
              >
                <Text style={styles.closeBtnText}>Import anyway</Text>
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <PhotoInsertOptions
        visible={pendingPhoto !== null}
        photo={pendingPhoto}
        onClose={() => setPendingPhoto(null)}
        onConfirm={commitSinglePhoto}
      />
    </Modal>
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
    gap: spacing.sm,
  },
  handle: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.divider,
    marginBottom: spacing.sm,
  },
  title: {
    color: colors.onSurface,
    fontSize: 20,
    fontWeight: "700",
    letterSpacing: -0.3,
  },
  subtitle: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 17,
    marginBottom: spacing.sm,
  },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
    borderRadius: 6,
  },
  rowExpanded: {
    backgroundColor: colors.surfaceSecondary,
  },
  rowIcon: {
    width: 36,
    height: 36,
    borderRadius: 4,
    backgroundColor: colors.brandTertiary,
    alignItems: "center",
    justifyContent: "center",
  },
  rowLabel: {
    color: colors.onSurface,
    fontSize: 15,
    fontWeight: "600",
    marginBottom: 2,
  },
  rowHint: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 17,
  },
  stepsBox: {
    marginTop: spacing.sm,
    padding: spacing.md,
    borderRadius: 4,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 4,
  },
  stepsTitle: {
    color: colors.onSurface,
    fontSize: 12,
    fontWeight: "700",
    marginBottom: 4,
  },
  stepLine: {
    color: colors.onSurfaceSecondary,
    fontSize: 12,
    lineHeight: 17,
  },
  closeBtn: {
    marginTop: spacing.md,
    paddingVertical: spacing.md,
    borderRadius: 4,
    alignItems: "center",
    backgroundColor: colors.brandPrimary,
  },
  closeBtnText: {
    color: colors.onBrandPrimary,
    fontSize: 14,
    fontWeight: "700",
  },
}));
