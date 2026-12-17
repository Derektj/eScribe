// Landscape feature cards
// -----------------------------------------------------------------------
// A single screen that renders the comparison grid in two modes:
//   `?mode=6` — all six versions (V1-V4 shipped, V5 Publisher planned,
//               V6 TBD planned). Used in-app from Settings; the writer
//               tilts their device to landscape to compare.
//   `?mode=4` — V1-V4 only, no planned columns. Used as the
//               App Store / Play Store / website hero card.
//
// Export surface — three one-tap paths, all Expo-Go-safe:
//   1. "PNG"      → system share sheet with a friendly-named PNG so
//                   writers can "Save to Files" / "Save to Downloads".
//   2. "Save PDF" → expo-print renders the captured card to a single-
//                   page landscape-US-Letter PDF, then share-sheet it.
//                   PDFs save cleanly to Files / Downloads on every OS.
//   3. "Print"    → expo-print opens the native print dialog (AirPrint
//                   on iOS, PrintService on Android) which also offers
//                   "Save as PDF" without any app-chooser detour.
//
// We lock the screen to landscape in both modes with
// `expo-screen-orientation` on mount and release on unmount.

import Feather from "@react-native-vector-icons/feather";
import * as FileSystem from "expo-file-system/legacy";
import * as Print from "expo-print";
import { Stack, router, useLocalSearchParams } from "expo-router";
import * as ScreenOrientation from "expo-screen-orientation";
import * as Sharing from "expo-sharing";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from "react-native";
import ViewShot from "react-native-view-shot";

import { AppHeader } from "@/src/components/app-header";
import { TemplateThumb } from "@/src/components/template-thumb";
import * as themeModule from "@/src/theme";
import { mee, useTheme, spacing } from "@/src/theme";

// MEE tokens (src/theme.ts `mee` when present, else the same values).
const T: Record<string, string> = ((themeModule as any).mee ?? {}) as Record<string, string>;
const M = {
  get orange() {
    return mee.orange;
  },
  get orangeDeep() {
    return mee.orangeDeep;
  },
  get orangeInk() {
    return mee.orangeInk;
  },
  get orangeSoft() {
    return mee.orangeSoft;
  },
  get orangeTint() {
    return mee.orangeTint;
  },
  get orangeWash() {
    return mee.orangeWash;
  },
  get orangeLine() {
    return mee.orangeLine;
  },
  lagoon: T.lagoon ?? "#1F5E5B",
  lagoonTint: T.lagoonTint ?? "#E0EFEC",
  lagoonInk: T.lagoonInk ?? "#123B39",
  lagoonLight: T.lagoonLight ?? "#3F8A84",
  paper: T.paper ?? "#FBF8F4",
  ink: T.ink ?? "#1F1B18",
  muted: "#6E6A62",
  line: "#ECE6DE",
};

// Each shipped version gets a deeper step of orange so the columns read
// as a ladder; planned versions use the lagoon teal.
const TIER_ACCENT: Record<string, string> = {
  blueprint: M.orangeSoft,
  author: M.orange,
  studio: M.orangeDeep,
  carpet: M.orangeInk,
  publisher: M.lagoon,
  v6: M.lagoonInk,
};

const HERO_W = 72;
const HERO_H = Math.round(HERO_W * 1.36);

// One cover + one monogram per tier is highlighted in the hero preview
// strip so writers can see — at a glance — exactly what that tier's
// design upgrade looks like without needing to open the Preview Gallery.
const HERO_PICKS: Record<string, { cover: string; mono: string }> = {
  blueprint: { cover: "cover_book",             mono: "monogram_botanical" },
  author:    { cover: "cover_journal_v2",       mono: "monogram_quill_v2" },
  studio:    { cover: "cover_report_v3",        mono: "monogram_deco_v3" },
  carpet:    { cover: "cover_book_v4",          mono: "monogram_ribbon_v4" },
  publisher: { cover: "cover_proposal_v7",      mono: "monogram_quill_v5" },
  v6:        { cover: "cover_report_v7",        mono: "monogram_botanical_v8" },
};

type ColDef = {
  key: string;
  version: string;   // "V1", "V5", …
  name: string;      // "Blueprint", "Publisher", …
  price: string;     // "$9.99", "Planned", …
  tagline: string;
  highlight?: "shipped" | "planned";
};

const COLS_6: ColDef[] = [
  { key: "blueprint", version: "V1", name: "Blueprint", price: "$9.99",   tagline: "English kit · offline · 29 fonts", highlight: "shipped" },
  { key: "author",    version: "V2", name: "Author",    price: "$19.99",  tagline: "+Fr/Es/Pt · app lock · tables",     highlight: "shipped" },
  { key: "studio",    version: "V3", name: "Studio",    price: "$29.99",  tagline: "+Ru/Hi · .docx import · themes",    highlight: "shipped" },
  { key: "carpet",    version: "V4", name: "Carpet",    price: "$39.99",  tagline: "+De/Zh · handwriting · custom fonts",highlight: "shipped" },
  { key: "publisher", version: "V5", name: "Extant",   price: "$59.99",  tagline: "Pagination · footnotes · DOCX · pencil surface", highlight: "planned" },
  { key: "v6",        version: "V6", name: "Terra",    price: "TBD",     tagline: "Premium-plus · reserved",            highlight: "planned" },
];

const COLS_4: ColDef[] = COLS_6.slice(0, 4);

// Each row = one capability. "✓" means the column includes this
// capability; blank cell means it doesn't. "+" denotes a tier-specific
// enhancement (e.g., "+Fr/Es/Pt" languages).
type Row = { label: string; group: string; cells: Record<string, string> };

const ROWS: Row[] = [
  // Writing engine
  { group: "Writing", label: "Rich editor + autosave",       cells: { blueprint: "✓", author: "✓", studio: "✓", carpet: "✓", publisher: "✓", v6: "✓" } },
  { group: "Writing", label: "Open-source fonts",            cells: { blueprint: "29", author: "44", studio: "59", carpet: "74", publisher: "74+", v6: "74+" } },
  { group: "Writing", label: "Custom-font upload",           cells: { blueprint: "", author: "", studio: "", carpet: "✓", publisher: "✓", v6: "✓" } },
  { group: "Writing", label: "Spellcheck languages",         cells: { blueprint: "En", author: "+Fr/Es/Pt", studio: "+Ru/Hi", carpet: "+De/Zh", publisher: "+", v6: "+" } },

  // Covers / monograms
  { group: "Design",  label: "Cover templates",              cells: { blueprint: "10", author: "18", studio: "26", carpet: "34", publisher: "42", v6: "50" } },
  { group: "Design",  label: "Monogram paper motifs",        cells: { blueprint: "5", author: "10", studio: "15", carpet: "20", publisher: "35", v6: "40" } },
  { group: "Design",  label: "Themes",                       cells: { blueprint: "1", author: "+Dark/Blue", studio: "+Sepia/Grey", carpet: "+3", publisher: "+", v6: "+" } },

  // Templates
  { group: "Templates", label: "Starter body templates",     cells: {
    blueprint: "7\n(Freestyle · Agenda · Memo · PO · Time Sheet · Resume · Grant App)",
    author:    "+4\n(Task Planner · Meeting Minutes · Cover Letter · Risk Register)",
    studio:    "+4\n(Meal Planner · Business Case · Interview Qs · Code of Conduct)",
    carpet:    "+4\n(Crisis Mgmt · Board Resolution · Onboarding · POPS Checklist)",
    publisher: "+",
    v6:        "+",
  } },
  { group: "Templates", label: "User-saved templates",       cells: { blueprint: "", author: "✓", studio: "✓", carpet: "✓", publisher: "✓", v6: "✓" } },

  // Security
  { group: "Security", label: "App lock + biometrics",       cells: { blueprint: "", author: "✓", studio: "✓", carpet: "✓", publisher: "✓", v6: "✓" } },
  { group: "Security", label: "Auto-lock",                   cells: { blueprint: "", author: "", studio: "", carpet: "✓", publisher: "✓", v6: "✓" } },

  // Import / export
  { group: "I/O",      label: "PDF · HTML · TXT · Markdown export", cells: { blueprint: "✓", author: "✓", studio: "✓", carpet: "✓", publisher: "✓", v6: "✓" } },
  { group: "I/O",      label: ".docx import",                 cells: { blueprint: "", author: "", studio: "✓", carpet: "✓", publisher: "✓", v6: "✓" } },
  { group: "I/O",      label: "RTF import + export",          cells: { blueprint: "", author: "✓", studio: "✓", carpet: "✓", publisher: "✓", v6: "✓" } },
  { group: "I/O",      label: ".docx export",                 cells: { blueprint: "", author: "", studio: "", carpet: "", publisher: "✓ (planned)", v6: "✓" } },

  // Pencil / pagination (V5+)
  { group: "V5+",      label: "True pagination · print preview", cells: { blueprint: "", author: "", studio: "", carpet: "", publisher: "✓ (planned)", v6: "✓" } },
  { group: "V5+",      label: "Headers · footers · sections",  cells: { blueprint: "", author: "", studio: "", carpet: "", publisher: "✓ (planned)", v6: "✓" } },
  { group: "V5+",      label: "Footnotes · endnotes",          cells: { blueprint: "", author: "", studio: "", carpet: "", publisher: "✓ (planned)", v6: "✓" } },
  { group: "V5+",      label: "Native pencil surface",         cells: { blueprint: "", author: "", studio: "", carpet: "(cleanup only)", publisher: "✓ (planned)", v6: "✓" } },
];

export default function FeatureCardScreen() {
  const { colors: themeColors } = useTheme();
  // Brand orange on every version (derek, 15 Dec): never the per-tier wine.
  const colors = {
    ...themeColors,
    brandPrimary: M.orange,
    onBrand: "#FFFFFF",
    brandTertiary: M.orangeTint,
    onBrandTertiary: M.orangeInk,
    background: M.paper,
  };
  const styles = makeStyles(colors);
  const params = useLocalSearchParams<{ mode?: string }>();
  const mode = params?.mode === "4" ? "4" : "6";
  const cols = mode === "4" ? COLS_4 : COLS_6;
  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;
  const viewShotRef = useRef<ViewShot>(null);
  const [exporting, setExporting] = useState<null | "png" | "pdf" | "print">(null);

  useEffect(() => {
    // Prefer landscape — this screen is designed to be read sideways.
    // If the device refuses to rotate (locked settings), the layout
    // still works vertically but the writer sees a hint.
    ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE).catch(() => {});
    return () => {
      ScreenOrientation.unlockAsync().catch(() => {});
    };
  }, []);

  // Friendly filename stem based on current mode.
  const fileStem = `MyEScribe-Feature-Card-V1-V${mode === "4" ? "4" : "6"}`;

  // Capture the grid as a PNG file for the Share sheet. In Expo Go,
  // Normalise ViewShot / Print base64 output: strip any `data:…;base64,`
  // prefix, drop whitespace that would make the native decoder reject
  // the string, and ensure proper `=` padding.
  const normaliseB64 = useCallback((raw: string): string => {
    let b = raw.replace(/^data:[^;]+;base64,/i, "");
    b = b.replace(/\s+/g, "");
    const mod = b.length % 4;
    if (mod === 2) b += "==";
    else if (mod === 3) b += "=";
    else if (mod === 1) b = b.slice(0, -1);
    return b;
  }, []);

  // Capture the grid as a PNG into the experience's scoped cache
  // under a friendly filename. We use the same proven pattern as the
  // rest of the app (eula.tsx / documents.tsx / cover-presets-backup):
  //   1. produce the payload (here: base64 from ViewShot)
  //   2. `FileSystem.writeAsStringAsync` into `cacheDirectory`
  //   3. hand that scoped URI to `Sharing.shareAsync`
  // This path works in Expo Go, dev builds, and release builds, for
  // both UTF-8 (text) and Base64 (binary) writes.
  const capturePngToCache = useCallback(async (): Promise<string> => {
    const node: any = viewShotRef.current;

    if (Platform.OS === "web") {
      const rawUri: string | undefined = await node?.capture?.();
      if (!rawUri) throw new Error("Capture returned no URI");
      return rawUri;
    }

    const b64raw: string | undefined = await node?.capture?.({ result: "base64" });
    if (!b64raw) throw new Error("Capture returned no base64 data");
    const b64 = normaliseB64(b64raw);

    const dir = FileSystem.cacheDirectory ?? FileSystem.documentDirectory ?? "";
    const uri = `${dir}${fileStem}.png`;
    try { await FileSystem.deleteAsync(uri, { idempotent: true }); } catch {}
    await FileSystem.writeAsStringAsync(uri, b64, {
      encoding: FileSystem.EncodingType.Base64,
    });
    return uri;
  }, [fileStem, normaliseB64]);

  // Render the captured PNG to a landscape US Letter PDF and write it
  // into scoped cache. Returns the scoped PDF URI.
  const capturePdfToCache = useCallback(async (): Promise<string> => {
    const pngUri = await capturePngToCache();
    const html = `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <style>
      @page { size: letter landscape; margin: 0; }
      html, body { margin: 0; padding: 0; height: 100%; }
      body { display: flex; align-items: center; justify-content: center; background: #fff; }
      img { width: 100%; height: 100%; object-fit: contain; }
    </style>
  </head>
  <body>
    <img src="${pngUri}" alt="MyEScribe Feature Card" />
  </body>
</html>`;
    const printed = await Print.printToFileAsync({
      html,
      base64: true,
      width: 792,
      height: 612,
    });
    if (!printed?.base64) throw new Error("PDF generation returned no base64");
    const b64 = normaliseB64(printed.base64);

    const dir = FileSystem.cacheDirectory ?? FileSystem.documentDirectory ?? "";
    const uri = `${dir}${fileStem}.pdf`;
    try { await FileSystem.deleteAsync(uri, { idempotent: true }); } catch {}
    await FileSystem.writeAsStringAsync(uri, b64, {
      encoding: FileSystem.EncodingType.Base64,
    });
    return uri;
  }, [capturePngToCache, fileStem, normaliseB64]);

  // Export the captured card as a PNG via the system share sheet. On
  // iOS this includes native "Save to Photos" / "Save to Files"; on
  // Android it includes Drive / Downloads via app targets.
  const handleSharePng = useCallback(async () => {
    if (exporting) return;
    try {
      setExporting("png");
      const uri = await capturePngToCache();

      if (Platform.OS === "web") {
        try { await Linking.openURL(uri); } catch {}
        return;
      }

      const canShare = await Sharing.isAvailableAsync();
      if (!canShare) {
        Alert.alert("Can't share the card", "This device doesn't expose a system share sheet.");
        return;
      }
      await Sharing.shareAsync(uri, {
        mimeType: "image/png",
        dialogTitle: `Save ${fileStem}.png`,
        UTI: "public.png",
      });
    } catch (e: any) {
      Alert.alert(
        "Couldn't save the card",
        e?.message ?? "The capture failed. Please try again in landscape mode.",
      );
    } finally {
      setExporting(null);
    }
  }, [exporting, capturePngToCache, fileStem]);

  // Export the captured card as a PDF via the system share sheet.
  const handleSavePdf = useCallback(async () => {
    if (exporting) return;
    try {
      setExporting("pdf");

      if (Platform.OS === "web") {
        const pngUri = await capturePngToCache();
        try { await Linking.openURL(pngUri); } catch {}
        return;
      }

      const pdfUri = await capturePdfToCache();

      const canShare = await Sharing.isAvailableAsync();
      if (!canShare) {
        Alert.alert("Can't share the PDF", "This device doesn't expose a system share sheet.");
        return;
      }
      await Sharing.shareAsync(pdfUri, {
        mimeType: "application/pdf",
        dialogTitle: `Save ${fileStem}.pdf`,
        UTI: "com.adobe.pdf",
      });
    } catch (e: any) {
      Alert.alert(
        "Couldn't build the PDF",
        e?.message ?? "The PDF generation failed. Please try again in landscape mode.",
      );
    } finally {
      setExporting(null);
    }
  }, [exporting, capturePngToCache, capturePdfToCache, fileStem]);

  // Open the native print dialog with a correctly sized PDF so the
  // print preview doesn't shrink the card down to A4-portrait.
  const handlePrint = useCallback(async () => {
    if (exporting) return;
    try {
      setExporting("print");
      if (Platform.OS === "web") {
        const pngUri = await capturePngToCache();
        try { await Linking.openURL(pngUri); } catch {}
        return;
      }
      const pdfUri = await capturePdfToCache();
      await Print.printAsync({ uri: pdfUri });
    } catch (e: any) {
      const msg = (e?.message ?? "").toLowerCase();
      if (msg.includes("cancel") || msg.includes("dismiss")) return;
      Alert.alert(
        "Couldn't open print",
        e?.message ?? "The print dialog failed to open.",
      );
    } finally {
      setExporting(null);
    }
  }, [exporting, capturePngToCache, capturePdfToCache]);

  // Group rows for a visual spacer between sections.
  const groups: { group: string; rows: Row[] }[] = [];
  ROWS.forEach((r) => {
    const last = groups[groups.length - 1];
    if (last && last.group === r.group) last.rows.push(r);
    else groups.push({ group: r.group, rows: [r] });
  });

  // Fixed-width columns keep the grid tabular on any screen. The
  // captured width is the natural grid width so the exported PNG shows
  // every column even when the screen only reveals part of it.
  const colCount = cols.length + 1; // +1 for the row label column
  const minColWidth = 120;
  const totalMin = minColWidth * colCount;
  const grow = Math.max(0, width - totalMin - spacing.md * 2);
  const colWidth = minColWidth + grow / colCount;
  const exportColWidth = Math.max(colWidth, 168);
  const labelColWidth = exportColWidth;
  const exportWidth = labelColWidth + exportColWidth * cols.length + spacing.md * 2;

  const renderValue = (v: string, planned: boolean) => {
    if (v === "✓") {
      return (
        <View style={[styles.check, planned && styles.checkPlanned]}>
          <Feather name="check" size={13} color="#FFFFFF" />
        </View>
      );
    }
    if (!v) return <View style={styles.dash} />;
    const isPlanned = v.includes("planned");
    const [main, ...rest] = v.split("\n");
    return (
      <View style={{ alignItems: "center" }}>
        <Text style={[styles.valueText, isPlanned && styles.valuePlanned]}>
          {isPlanned ? main.replace(" (planned)", "") : main}
        </Text>
        {isPlanned ? <Text style={styles.valueSoon}>planned</Text> : null}
        {rest.length ? <Text style={styles.valueSmall}>{rest.join(" ")}</Text> : null}
      </View>
    );
  };

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ headerShown: false }} />
      <AppHeader
        title={`Feature card · ${mode === "6" ? "V1-V6" : "V1-V4"}`}
        subtitle={
          mode === "6"
            ? "6 versions · in-app roadmap · V5/V6 planned"
            : "4 versions · App & Play Store / website"
        }
      />

      {/* Action bar */}
      <View style={styles.actionBar}>
        {!isLandscape ? (
          <View style={styles.rotateHint}>
            <Feather name="rotate-cw" size={13} color={M.orangeInk} />
            <Text style={styles.rotateHintText}>Turn your phone sideways to compare</Text>
          </View>
        ) : (
          <View style={{ flex: 1 }} />
        )}

        <TouchableOpacity
          style={[styles.exportBtn, styles.exportBtnGhost, !!exporting && { opacity: 0.5 }]}
          onPress={handleSharePng}
          disabled={!!exporting}
          testID="feature-card-share-png"
          accessibilityLabel="Share as picture"
        >
          {exporting === "png" ? (
            <ActivityIndicator size="small" color={M.orange} />
          ) : (
            <Feather name="image" size={14} color={M.orangeDeep} />
          )}
          <Text style={styles.exportBtnGhostText}>Picture</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.exportBtn, styles.exportBtnPrimary, !!exporting && { opacity: 0.5 }]}
          onPress={handleSavePdf}
          disabled={!!exporting}
          testID="feature-card-save-pdf"
        >
          {exporting === "pdf" ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Feather name="download" size={14} color="#FFFFFF" />
          )}
          <Text style={styles.exportBtnPrimaryText}>Save PDF</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.exportBtn, styles.exportBtnGhost, !!exporting && { opacity: 0.5 }]}
          onPress={handlePrint}
          disabled={!!exporting}
          testID="feature-card-print"
        >
          {exporting === "print" ? (
            <ActivityIndicator size="small" color={M.orange} />
          ) : (
            <Feather name="printer" size={14} color={M.orangeDeep} />
          )}
          <Text style={styles.exportBtnGhostText}>Print</Text>
        </TouchableOpacity>
      </View>

      {/* Two-axis scroll; ViewShot wraps the FULL grid for export. */}
      <ScrollView contentContainerStyle={styles.scrollV} showsVerticalScrollIndicator>
        <ScrollView horizontal contentContainerStyle={styles.scrollH} showsHorizontalScrollIndicator>
          <ViewShot
            ref={viewShotRef}
            options={{ format: "png", quality: 0.95, result: "tmpfile" }}
            style={{ backgroundColor: M.paper, width: exportWidth, padding: spacing.md }}
          >
            {/* Title */}
            <View style={styles.titleRow}>
              <Text style={styles.eyebrow}>MY ESCRIBE ENGINE</Text>
              <Text style={styles.title}>Pick the MEE that fits your writing</Text>
              <Text style={styles.subtitle}>
                Every version keeps everything from the one before it, then adds more.
              </Text>
            </View>

            {/* Version cards */}
            <View style={styles.row}>
              <View style={[styles.cornerCell, { width: labelColWidth }]}>
                <Text style={styles.cornerLabel}>Versions</Text>
                <Text style={styles.cornerHint}>One-time price</Text>
              </View>
              {cols.map((c) => {
                const planned = c.highlight === "planned";
                const accent = TIER_ACCENT[c.key] ?? M.orange;
                return (
                  <View key={c.key} style={[styles.colWrap, { width: exportColWidth }]}>
                    <View style={[styles.verCard, planned && styles.verCardPlanned]}>
                      <View style={[styles.verStripe, { backgroundColor: accent }]} />
                      <View style={styles.verTop}>
                        <View style={[styles.verChip, { backgroundColor: planned ? M.lagoonTint : M.orangeTint }]}>
                          <Text style={[styles.verChipText, { color: planned ? M.lagoonInk : M.orangeInk }]}>
                            {c.version}
                          </Text>
                        </View>
                        {planned ? (
                          <View style={styles.plannedBadge}>
                            <Feather name="clock" size={9} color="#FFFFFF" />
                            <Text style={styles.plannedBadgeText}>Planned</Text>
                          </View>
                        ) : null}
                      </View>
                      <Text style={styles.colName}>{c.name}</Text>
                      <Text style={[styles.colPrice, { color: planned ? M.lagoon : M.orangeDeep }]}>
                        {c.price}
                      </Text>
                      <Text style={styles.colTagline} numberOfLines={3}>
                        {c.tagline}
                      </Text>
                    </View>
                  </View>
                );
              })}
            </View>

            {/* Hero previews: one signature cover + one paper per version,
                drawn on the phone (no server pictures needed). */}
            <View style={[styles.row, { marginTop: 10 }]}>
              <View style={[styles.cornerCell, { width: labelColWidth, justifyContent: "center" }]}>
                <Text style={styles.cornerLabel}>Looks</Text>
                <Text style={styles.cornerHint}>Signature cover and paper. Tap to see them all.</Text>
              </View>
              {cols.map((c) => {
                const hero = HERO_PICKS[c.key];
                const planned = c.highlight === "planned";
                return (
                  <View key={c.key} style={[styles.colWrap, { width: exportColWidth }]}>
                    <TouchableOpacity
                      style={[styles.heroCard, planned && styles.heroCardPlanned]}
                      activeOpacity={planned ? 1 : 0.8}
                      disabled={planned}
                      onPress={() =>
                        router.push(`/preview-gallery?from=feature-card&focus=${c.key}` as any)
                      }
                      testID={`feature-hero-${c.key}`}
                      accessibilityLabel={`${c.name} covers and papers`}
                    >
                      {hero ? (
                        <View style={[styles.heroPair, planned && { opacity: 0.45 }]}>
                          <View style={[styles.heroSheet, { transform: [{ rotate: "-5deg" }], zIndex: 1 }]}>
                            <TemplateThumb id={hero.cover} width={HERO_W} height={HERO_H} />
                          </View>
                          <View
                            style={[
                              styles.heroSheet,
                              { marginLeft: -14, marginTop: 8, transform: [{ rotate: "4deg" }], zIndex: 2 },
                            ]}
                          >
                            <TemplateThumb id={hero.mono} width={HERO_W} height={HERO_H} />
                          </View>
                        </View>
                      ) : null}
                      {planned ? (
                        <Text style={styles.heroSoon}>Coming later</Text>
                      ) : (
                        <View style={styles.heroLink}>
                          <Text style={styles.heroLinkText}>See all</Text>
                          <Feather name="chevron-right" size={12} color={M.orangeDeep} />
                        </View>
                      )}
                    </TouchableOpacity>
                  </View>
                );
              })}
            </View>

            {/* Grouped feature rows */}
            <View style={styles.table}>
              {groups.map((g, gi) => (
                <View key={g.group}>
                  <View style={[styles.groupRow, gi === 0 && { borderTopWidth: 0 }]}>
                    <View style={styles.groupDot} />
                    <Text style={styles.groupHeader}>{g.group}</Text>
                  </View>
                  {g.rows.map((r, ri) => (
                    <View key={`${gi}-${ri}`} style={[styles.row, styles.featRow, ri % 2 === 1 && styles.featRowAlt]}>
                      <View style={[styles.cellLabel, { width: labelColWidth }]}>
                        <Text style={styles.cellLabelText}>{r.label}</Text>
                      </View>
                      {cols.map((c) => {
                        const planned = c.highlight === "planned";
                        return (
                          <View
                            key={c.key}
                            style={[styles.cellValue, { width: exportColWidth }, planned && styles.cellValuePlanned]}
                          >
                            {renderValue(r.cells[c.key] ?? "", planned)}
                          </View>
                        );
                      })}
                    </View>
                  ))}
                </View>
              ))}
            </View>

            {/* Legend + gallery link */}
            <View style={styles.footerRow}>
              <View style={styles.legend}>
                <View style={[styles.check, { width: 18, height: 18 }]}>
                  <Feather name="check" size={11} color="#FFFFFF" />
                </View>
                <Text style={styles.legendText}>Included</Text>
                <View style={[styles.dash, { marginLeft: 10 }]} />
                <Text style={styles.legendText}>Not in this version</Text>
              </View>
              <TouchableOpacity
                style={styles.footerLinkBtn}
                onPress={() => router.push("/preview-gallery?from=feature-card" as any)}
                testID="feature-card-open-gallery"
              >
                <Feather name="grid" size={13} color="#FFFFFF" />
                <Text style={styles.footerLink}>Open the Preview Gallery</Text>
              </TouchableOpacity>
            </View>
          </ViewShot>
        </ScrollView>
      </ScrollView>
    </View>
  );
}

function makeStyles(colors: ReturnType<typeof useTheme>["colors"]) {
  const shadow = {
    shadowColor: "#7A3A16",
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 5 },
    elevation: 2,
  };
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: M.paper },
    actionBar: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingHorizontal: spacing.md,
      paddingVertical: 8,
      backgroundColor: M.paper,
      borderBottomWidth: 1,
      borderBottomColor: M.line,
    },
    exportBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingHorizontal: 14,
      borderRadius: 999,
      minHeight: 38,
    },
    exportBtnPrimary: { backgroundColor: M.orange, ...shadow },
    exportBtnPrimaryText: { color: "#FFFFFF", fontSize: 13, fontWeight: "800" },
    exportBtnGhost: {
      backgroundColor: "#FFFFFF",
      borderWidth: 1,
      borderColor: M.orangeLine,
    },
    exportBtnGhostText: { color: M.orangeDeep, fontSize: 13, fontWeight: "800" },
    rotateHint: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      backgroundColor: M.orangeWash,
      paddingVertical: 8,
      paddingHorizontal: 12,
      borderRadius: 999,
    },
    rotateHintText: { color: M.orangeInk, fontSize: 12, fontWeight: "700" },
    scrollH: { paddingBottom: spacing.md },
    scrollV: {},
    row: { flexDirection: "row" },

    titleRow: { paddingHorizontal: 4, paddingBottom: 14 },
    eyebrow: { color: M.orange, fontSize: 11, fontWeight: "900", letterSpacing: 2 },
    title: { color: M.ink, fontSize: 24, fontWeight: "900", marginTop: 4, letterSpacing: -0.3 },
    subtitle: { color: M.muted, fontSize: 13, marginTop: 4 },

    cornerCell: { paddingHorizontal: 4, paddingVertical: 10, justifyContent: "flex-end" },
    cornerLabel: { color: M.ink, fontSize: 15, fontWeight: "900" },
    cornerHint: { color: M.muted, fontSize: 11, marginTop: 3, lineHeight: 15, paddingRight: 8 },
    colWrap: { paddingHorizontal: 5 },
    verCard: {
      flex: 1,
      backgroundColor: "#FFFFFF",
      borderRadius: 18,
      padding: 14,
      paddingTop: 16,
      overflow: "hidden",
      borderWidth: 1,
      borderColor: M.line,
      ...shadow,
    },
    verCardPlanned: { backgroundColor: "#F7FBFA", borderColor: M.lagoonTint },
    verStripe: { position: "absolute", top: 0, left: 0, right: 0, height: 5 },
    verTop: { flexDirection: "row", alignItems: "center", gap: 6 },
    verChip: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999 },
    verChipText: { fontSize: 11, fontWeight: "900", letterSpacing: 1 },
    plannedBadge: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 999,
      backgroundColor: M.lagoon,
    },
    plannedBadgeText: { color: "#FFFFFF", fontSize: 10, fontWeight: "800" },
    colName: { color: M.ink, fontSize: 19, fontWeight: "900", marginTop: 10 },
    colPrice: { fontSize: 22, fontWeight: "900", marginTop: 2, letterSpacing: -0.3 },
    colTagline: { color: M.muted, fontSize: 11.5, marginTop: 6, lineHeight: 16 },

    heroCard: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: M.orangeWash,
      borderRadius: 18,
      paddingTop: 14,
      paddingBottom: 10,
      borderWidth: 1,
      borderColor: M.orangeLine,
    },
    heroCardPlanned: { backgroundColor: "#F2F7F6", borderColor: M.lagoonTint },
    heroPair: { flexDirection: "row", alignItems: "flex-start", height: HERO_H + 14 },
    heroSheet: {
      borderRadius: 4,
      backgroundColor: "#FFFFFF",
      shadowColor: "#000",
      shadowOpacity: 0.16,
      shadowRadius: 6,
      shadowOffset: { width: 0, height: 3 },
      elevation: 3,
      overflow: "visible",
    },
    heroLink: { flexDirection: "row", alignItems: "center", gap: 2, marginTop: 8 },
    heroLinkText: { color: M.orangeDeep, fontSize: 12, fontWeight: "800" },
    heroSoon: { color: M.lagoon, fontSize: 12, fontWeight: "800", marginTop: 8 },

    table: {
      marginTop: 14,
      backgroundColor: "#FFFFFF",
      borderRadius: 18,
      borderWidth: 1,
      borderColor: M.line,
      overflow: "hidden",
    },
    groupRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingHorizontal: 14,
      paddingTop: 14,
      paddingBottom: 8,
      borderTopWidth: 1,
      borderTopColor: M.line,
    },
    groupDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: M.orange },
    groupHeader: { color: M.orangeInk, fontSize: 12, fontWeight: "900", letterSpacing: 1.5, textTransform: "uppercase" },
    featRow: { minHeight: 44 },
    featRowAlt: { backgroundColor: "#FCFAF7" },
    cellLabel: { paddingHorizontal: 14, paddingVertical: 10, justifyContent: "center" },
    cellLabelText: { color: M.ink, fontSize: 13, fontWeight: "600" },
    cellValue: {
      paddingHorizontal: 8,
      paddingVertical: 10,
      alignItems: "center",
      justifyContent: "center",
    },
    cellValuePlanned: { backgroundColor: "rgba(224,239,236,0.45)" },
    check: {
      width: 22,
      height: 22,
      borderRadius: 11,
      backgroundColor: M.orange,
      alignItems: "center",
      justifyContent: "center",
    },
    checkPlanned: { backgroundColor: M.lagoonLight },
    dash: { width: 12, height: 2, borderRadius: 1, backgroundColor: "#D9D3CB" },
    valueText: { color: M.ink, fontSize: 13, fontWeight: "800", textAlign: "center" },
    valuePlanned: { color: M.lagoon },
    valueSoon: { color: M.lagoon, fontSize: 10, fontWeight: "700", marginTop: 1 },
    valueSmall: { color: M.muted, fontSize: 10.5, lineHeight: 14, textAlign: "center", marginTop: 3 },

    footerRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
      marginTop: 14,
      flexWrap: "wrap",
    },
    legend: { flexDirection: "row", alignItems: "center", gap: 6 },
    legendText: { color: M.muted, fontSize: 12 },
    footerLinkBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingHorizontal: 16,
      paddingVertical: 10,
      borderRadius: 999,
      backgroundColor: M.orange,
      ...shadow,
    },
    footerLink: { color: "#FFFFFF", fontSize: 13, fontWeight: "800" },
  });
}
