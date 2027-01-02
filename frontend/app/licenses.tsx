// Full License, Credits, Sources screen. Groups fonts by license, lists
// software libraries, and offers an "Attribution" copy-to-clipboard for
// publishing docs.

import Feather from "@react-native-vector-icons/feather";
import * as Clipboard from "expo-clipboard";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { ActivityIndicator, Alert, Linking, Modal, Pressable, Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { api, FontLicense, LicenseDetail } from "@/src/lib/api";
import { useBackground } from "@/src/lib/background";
import { makeStyles, spacing, useTheme } from "@/src/theme";
import { AppScrollView as ScrollView } from "@/src/components/app-scroll-view";

const SOFTWARE_LIBRARIES: {
  name: string;
  license: string;
  url: string;
  purpose: string;
}[] = [
  { name: "React Native", license: "MIT", url: "https://github.com/facebook/react-native", purpose: "Cross-platform mobile UI" },
  { name: "Expo", license: "MIT", url: "https://github.com/expo/expo", purpose: "Mobile app framework" },
  { name: "Expo Router", license: "MIT", url: "https://github.com/expo/expo/tree/main/packages/expo-router", purpose: "File-based navigation" },
  { name: "react-native-pell-rich-editor", license: "MIT", url: "https://github.com/wxik/react-native-rich-editor", purpose: "Rich text editor (mobile)" },
  { name: "react-native-webview", license: "MIT", url: "https://github.com/react-native-webview/react-native-webview", purpose: "Web content rendering" },
  { name: "react-native-view-shot", license: "MIT", url: "https://github.com/gre/react-native-view-shot", purpose: "Snippet image capture" },
  { name: "react-native-reanimated", license: "MIT", url: "https://github.com/software-mansion/react-native-reanimated", purpose: "Animations" },
  { name: "react-native-gesture-handler", license: "MIT", url: "https://github.com/software-mansion/react-native-gesture-handler", purpose: "Gestures" },
  { name: "@gorhom/bottom-sheet", license: "MIT", url: "https://github.com/gorhom/react-native-bottom-sheet", purpose: "Bottom sheets" },
  { name: "@tanstack/react-query", license: "MIT", url: "https://github.com/TanStack/query", purpose: "Server state / caching" },
  { name: "Feather Icons", license: "MIT", url: "https://github.com/feathericons/feather", purpose: "Icon set" },
  { name: "expo-print", license: "MIT", url: "https://github.com/expo/expo", purpose: "PDF export" },
  { name: "expo-document-picker", license: "MIT", url: "https://github.com/expo/expo", purpose: "File import" },
  { name: "expo-sharing", license: "MIT", url: "https://github.com/expo/expo", purpose: "Share sheet" },
];

export default function LicensesScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { bg } = useBackground();

  const { data: fonts, isLoading: fontsLoading } = useQuery({
    queryKey: ["fonts", "ALL"],
    queryFn: () => api.listFonts(),
  });
  const { data: licenses } = useQuery({
    queryKey: ["licenses"],
    queryFn: () => api.listLicenses(),
  });
  const { data: templatesData } = useQuery({
    queryKey: ["templates"],
    queryFn: () => api.listTemplates(),
  });

  // Templates that ship with a manual attribution — surfaced here so
  // writers (and the app's compliance story) can see exactly which
  // outside works informed each template, with a tappable link.
  const attributedTemplates = useMemo(() => {
    return (templatesData ?? []).filter((t) => !!t.attribution);
  }, [templatesData]);

  // Pull any http(s) URLs out of a free-form attribution string so we
  // can render them as tap-to-open links without hard-coding a schema.
  const extractUrls = (s: string): string[] => {
    const re = /https?:\/\/[^\s)]+/g;
    return s.match(re) ?? [];
  };

  const [selectedLicense, setSelectedLicense] = useState<LicenseDetail | null>(null);

  const licenseMap = useMemo(() => {
    const m = new Map<string, LicenseDetail>();
    (licenses ?? []).forEach((l) => m.set(l.code, l));
    return m;
  }, [licenses]);

  // Group fonts by license code.
  const fontsByLicense = useMemo(() => {
    const m = new Map<FontLicense, string[]>();
    (fonts ?? []).forEach((f) => {
      const arr = m.get(f.license) ?? [];
      arr.push(f.family);
      m.set(f.license, arr);
    });
    // Sort alphabetically inside each bucket
    m.forEach((arr) => arr.sort());
    return m;
  }, [fonts]);

  const copyAttribution = async () => {
    const lines: string[] = [];
    lines.push("This app uses the following open-source fonts and libraries.");
    lines.push("");
    fontsByLicense.forEach((families, code) => {
      const info = licenseMap.get(code);
      lines.push(`${info?.name ?? code}:`);
      families.forEach((f) => lines.push(`  • ${f}`));
      lines.push("");
    });
    lines.push("Software libraries:");
    SOFTWARE_LIBRARIES.forEach((lib) => {
      lines.push(`  • ${lib.name} — ${lib.license} — ${lib.url}`);
    });
    if (attributedTemplates.length > 0) {
      lines.push("");
      lines.push("Template sources:");
      attributedTemplates.forEach((t) => {
        lines.push(`  • ${t.name} — ${t.attribution}`);
      });
    }
    await Clipboard.setStringAsync(lines.join("\n"));
    Alert.alert("Copied", "Attribution text is on your clipboard.");
  };

  return (
    <View style={[styles.container, { backgroundColor: bg, paddingTop: insets.top }]}>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={12} testID="licenses-back">
          <Feather name="chevron-left" size={26} color={colors.onSurface} />
        </TouchableOpacity>
        <Text style={styles.topTitle}>License, Credits, Sources</Text>
        <TouchableOpacity onPress={copyAttribution} hitSlop={12} testID="licenses-copy">
          <Feather name="copy" size={20} color={colors.onSurface} />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={{ padding: spacing.xl, paddingBottom: spacing.xxxl }}>
        <Text style={styles.eyebrow}>ABOUT</Text>
        <Text style={styles.h1}>Free by design</Text>
        <Text style={styles.body}>
          Every font shipped inside My eScribe Engine is open-source. The list below groups them by
          license and links to the plain-English summary and the full license text. Tap the copy
          icon (top right) to put a ready-to-publish attribution block on your clipboard.
        </Text>

        <Text style={styles.section}>FONTS</Text>
        {fontsLoading ? (
          <ActivityIndicator color={colors.brandPrimary} style={{ marginTop: spacing.md }} />
        ) : (
          Array.from(fontsByLicense.entries()).map(([code, families]) => {
            const info = licenseMap.get(code);
            return (
              <View key={code} style={styles.licenseGroup} testID={`license-group-${code}`}>
                <TouchableOpacity
                  style={styles.licenseGroupHeader}
                  onPress={() => info && setSelectedLicense(info)}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.licenseTitle}>{info?.name ?? code}</Text>
                    <Text style={styles.licenseCount}>
                      {families.length} font{families.length === 1 ? "" : "s"}
                    </Text>
                  </View>
                  <View style={styles.licenseBadge}>
                    <Text style={styles.licenseBadgeText}>{code}</Text>
                  </View>
                  <Feather name="chevron-right" size={16} color={colors.muted} />
                </TouchableOpacity>
                <View style={styles.familyList}>
                  {families.map((f) => (
                    <Text key={f} style={styles.familyItem}>
                      {f}
                    </Text>
                  ))}
                </View>
              </View>
            );
          })
        )}

        <Text style={styles.section}>SOFTWARE LIBRARIES</Text>
        <View style={styles.libCard}>
          {SOFTWARE_LIBRARIES.map((lib, i) => (
            <View key={lib.name}>
              <TouchableOpacity
                style={styles.libRow}
                onPress={() => Linking.openURL(lib.url)}
                testID={`lib-${lib.name}`}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.libName}>{lib.name}</Text>
                  <Text style={styles.libPurpose}>{lib.purpose}</Text>
                </View>
                <View style={styles.libBadge}>
                  <Text style={styles.libBadgeText}>{lib.license}</Text>
                </View>
                <Feather name="external-link" size={14} color={colors.muted} />
              </TouchableOpacity>
              {i < SOFTWARE_LIBRARIES.length - 1 ? <View style={styles.divider} /> : null}
            </View>
          ))}
        </View>

        {attributedTemplates.length > 0 ? (
          <>
            <Text style={styles.section}>TEMPLATE SOURCES</Text>
            <Text style={[styles.body, { marginTop: 0, marginBottom: spacing.md }]}>
              Templates below adapt structures published in outside works. Their attribution
              lives here — not inside the document — so anything you create from them stays
              clean.
            </Text>
            <View style={styles.libCard}>
              {attributedTemplates.map((t, i) => {
                const urls = extractUrls(t.attribution ?? "");
                return (
                  <View key={t.id}>
                    <View style={styles.libRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.libName}>{t.name}</Text>
                        <Text style={styles.libPurpose}>{t.attribution}</Text>
                        {urls.map((u) => (
                          <TouchableOpacity
                            key={u}
                            onPress={() => Linking.openURL(u)}
                            style={styles.tplLinkRow}
                            testID={`template-src-link-${t.id}`}
                          >
                            <Feather
                              name="external-link"
                              size={12}
                              color={colors.brandPrimary}
                            />
                            <Text style={styles.tplLinkText} numberOfLines={1}>
                              {u}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    </View>
                    {i < attributedTemplates.length - 1 ? (
                      <View style={styles.divider} />
                    ) : null}
                  </View>
                );
              })}
            </View>
          </>
        ) : null}

        <Text style={styles.disclaimer}>
          My eScribe Engine is an aggregate work: paid tiers unlock features that use these fonts, but
          the font files themselves are never sold. See each license for the exact terms.
        </Text>
      </ScrollView>

      {/* License detail modal — same shape as the in-fonts-tab modal */}
      <Modal
        visible={!!selectedLicense}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedLicense(null)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setSelectedLicense(null)}>
          <Pressable style={styles.modalCard} onPress={() => {}} testID="licenses-modal">
            {selectedLicense ? (
              <>
                <View style={styles.modalHeader}>
                  <Text style={styles.modalEyebrow}>LICENSE</Text>
                  <TouchableOpacity onPress={() => setSelectedLicense(null)} hitSlop={12}>
                    <Feather name="x" size={20} color={colors.onSurface} />
                  </TouchableOpacity>
                </View>
                <Text style={styles.modalTitle}>{selectedLicense.name}</Text>
                <Text style={styles.modalDescription}>{selectedLicense.description}</Text>
                <TouchableOpacity
                  onPress={() => Linking.openURL(selectedLicense.url)}
                  style={styles.modalLink}
                >
                  <Feather name="external-link" size={14} color={colors.brandPrimary} />
                  <Text style={styles.modalLinkText}>Read full license</Text>
                </TouchableOpacity>
              </>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  container: { flex: 1, backgroundColor: colors.surface },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: spacing.sm,
    borderBottomWidth: 0.5,
    borderBottomColor: colors.divider,
  },
  topTitle: { flex: 1, color: colors.onSurface, fontSize: 17, fontWeight: "700" },

  eyebrow: {
    color: colors.brandPrimary,
    fontSize: 11,
    letterSpacing: 2,
    fontWeight: "700",
    marginBottom: 6,
  },
  h1: { color: colors.onSurface, fontSize: 28, fontWeight: "700", letterSpacing: -0.4 },
  body: { color: colors.muted, fontSize: 13, lineHeight: 20, marginTop: 8 },

  section: {
    color: colors.muted,
    fontSize: 11,
    letterSpacing: 2,
    fontWeight: "700",
    marginTop: spacing.xl,
    marginBottom: spacing.md,
  },

  licenseGroup: {
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    marginBottom: spacing.md,
    backgroundColor: colors.surfaceSecondary,
  },
  licenseGroupHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  licenseTitle: { color: colors.onSurface, fontSize: 15, fontWeight: "700" },
  licenseCount: { color: colors.muted, fontSize: 11, marginTop: 2 },
  licenseBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: colors.brandTertiary,
  },
  licenseBadgeText: { color: colors.onBrandTertiary, fontSize: 10, fontWeight: "700", letterSpacing: 0.5 },
  familyList: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: spacing.sm },
  familyItem: {
    color: colors.onSurfaceSecondary,
    fontSize: 12,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 3,
    backgroundColor: colors.surface,
    borderWidth: 0.5,
    borderColor: colors.border,
  },

  libCard: {
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSecondary,
    overflow: "hidden",
  },
  libRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md,
  },
  libName: { color: colors.onSurface, fontSize: 14, fontWeight: "600" },
  libPurpose: { color: colors.muted, fontSize: 11, marginTop: 2 },
  libBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: colors.brandTertiary,
  },
  libBadgeText: { color: colors.onBrandTertiary, fontSize: 10, fontWeight: "700" },
  divider: { height: 0.5, backgroundColor: colors.divider, marginLeft: spacing.md },

  tplLinkRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 4,
  },
  tplLinkText: {
    color: colors.brandPrimary,
    fontSize: 11,
    fontWeight: "600",
    flexShrink: 1,
  },

  disclaimer: {
    color: colors.muted,
    fontSize: 11,
    lineHeight: 16,
    marginTop: spacing.xl,
    fontStyle: "italic",
  },

  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.4)",
    justifyContent: "center",
    alignItems: "center",
    padding: spacing.xl,
  },
  modalCard: {
    backgroundColor: colors.surface,
    borderRadius: 8,
    padding: spacing.xl,
    width: "100%",
    maxWidth: 400,
    gap: spacing.md,
  },
  modalHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  modalEyebrow: {
    color: colors.brandPrimary,
    fontSize: 10,
    letterSpacing: 2,
    fontWeight: "700",
  },
  modalTitle: { color: colors.onSurface, fontSize: 20, fontWeight: "700" },
  modalDescription: { color: colors.onSurfaceSecondary, fontSize: 14, lineHeight: 21 },
  modalLink: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: spacing.sm },
  modalLinkText: { color: colors.brandPrimary, fontSize: 14, fontWeight: "500" },
}));
