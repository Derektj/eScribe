// Rich Text Editor screen. Renders a WebView-based rich editor
// (react-native-pell-rich-editor) with a sticky formatting toolbar and a
// keyboard-aware bottom bar. Autosaves to the backend every 800ms after
// changes settle. Export menu produces .html, .txt, .rtf, and .pdf via the
// offline exporters.

import Feather from "@react-native-vector-icons/feather";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import * as Print from "expo-print";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, AppState, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, Text, TextInput, TouchableOpacity, useWindowDimensions, View } from "react-native";
import { RichEditor } from "react-native-pell-rich-editor";
import { GestureDetector } from "react-native-gesture-handler";
import Animated, {
  FadeIn,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useSharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useT } from "@/src/i18n";
import { api, type DocumentFull } from "@/src/lib/api";
import { useBackground } from "@/src/lib/background";
import { exportDocument, htmlToText, ExportFormat } from "@/src/lib/exporters";
import { composePubBody, renderPrintableHtml } from "@/src/lib/print-renderer";
import {
  buildStationeryPrintHtml,
  pressPoints,
  sheetSpec,
  stationeryContentCss,
  stationeryPaginateScript,
} from "@/src/lib/stationery-print";
import { markdownToHtml, looksLikeMarkdown, plainTextToHtml } from "@/src/lib/markdown";
import { SnippetComposer } from "@/src/components/snippet-composer";
import { DistractionTimer } from "@/src/components/distraction-timer";
import { Paywall } from "@/src/components/paywall";
import { WebEditor, type WebEditorHandle } from "@/src/components/web-editor";
import {
  AUTOSAVE_DELAY,
  googleFontCssUrl,
  READING_THEME_KEY,
  READING_THEMES,
  type ReadingTheme,
} from "@/src/components/editor/editor-constants";
import { useEditorStyles } from "@/src/components/editor/editor-styles";
import {
  STATIONERY_SCRIPT,
  SURFACE_SCRIPT,
  surfaceVarsScript,
  WRITING_SURFACE_CSS,
} from "@/src/components/editor/writing-surface";
import type { TableOp } from "@/src/components/editor/toolbars/editor-format-dock";
import { FontPickerModal } from "@/src/components/editor/font-picker-modal";
import { NumberingMenu, RotationMenu } from "@/src/components/editor/command-menus";
import { HandwritingModal } from "@/src/components/editor/handwriting-modal";
import { CreateCoverModal } from "@/src/components/editor/modals/create-cover-modal";
import { ImportTextModal } from "@/src/components/editor/modals/import-text-modal";
import { MoreOptionsModal, type MoreOptionsToggle } from "@/src/components/editor/modals/more-options-modal";
import { PlannerControls } from "@/src/components/editor/planner-controls";
import { PlannerComposerModal } from "@/src/components/editor/planner-composer-modal";
import { SaveAsModal } from "@/src/components/editor/modals/save-as-modal";
import { FileOpsDropdown, type FileFormat } from "@/src/components/editor/file-ops-dropdown";
import { WritingPill, useWritingTools } from "@/src/components/editor/writing-tools";
import { SelectionFormatter } from "@/src/components/editor/selection-formatter";
import { TableModal } from "@/src/components/editor/modals/table-modal";
import { ReadingThemesModal } from "@/src/components/editor/reading-themes-modal";
import { SpellcheckModal } from "@/src/components/editor/spellcheck-modal";
import { usePhotoInsertion } from "@/src/components/editor/use-photo-insertion";
import { SaveAsTemplateSheet } from "@/src/components/save-as-template-sheet";
import { VersionHistoryModal } from "@/src/components/editor/version-history-modal";
import { textToInsertableHtml } from "@/src/lib/digital-ink";
import { parseSlashCommands, renderSectionMarker } from "@/src/lib/editor-commands";
import {
  clearSizeScript,
  fontFamilyScript,
  fontSizeScript,
  insertHtmlScript,
  setPaperTintScript,
} from "@/src/lib/selection-formatting";
import { recordRecentExport, type RecentFileFormat } from "@/src/lib/recent-exports";
import { Toast } from "@/src/components/toast";
import { tableCellDeleteScript } from "@/src/lib/table-cell-delete-script";
import {
  pickAndParseImportableFile,
  saveDocAsUserTemplate,
} from "@/src/lib/user-templates";
import { useEntitlements } from "@/src/lib/entitlements";
import { useWriterPrefs, PAGE_NUM_LOCATION_LABEL } from "@/src/lib/writer-prefs";
import { readDocOrientation } from "@/src/lib/orientation";
import {
  type Density,
  DENSITY_SCALE,
  scaleHtmlFontSizes,
} from "@/src/lib/density-scale";
import {
  buildPaginatorScript,
  buildReplacePillScript,
  extractEditRequest,
  extractFootnotePreview,
  findActiveHeader,
  PAGE_HEIGHT_FOR_SIZE,
  PAGE_WIDTH_FOR_SIZE,
  PAGINATOR_CSS,
  stripEditRequest,
  TAP_BRIDGE_SCRIPT,
  type EditRequest,
  type FootnotePreview,
} from "@/src/lib/editor-paginator";
import { FootnotePreviewPopover } from "@/src/components/editor/footnote-preview-popover";
import { DocOutlinePanel, buildReorderSectionsScript, buildRenameSectionScript } from "@/src/components/editor/doc-outline-panel";
import { PublisherToolsModal } from "@/src/components/editor/modals/publisher-tools-modal";
import { EditorTopBar } from "@/src/components/editor/toolbars/editor-top-bar";
import { EditorSubBar } from "@/src/components/editor/toolbars/editor-sub-bar";
import { EditorFormatDock } from "@/src/components/editor/toolbars/editor-format-dock";
import { EditorScrollRail, type RailHeading } from "@/src/components/editor/editor-scroll-rail";
import { useHeadingMarkers } from "@/src/components/editor/hooks/use-heading-markers";
import { embedFontsScript, familiesIn, withEmbeddedFonts } from "@/src/lib/font-embed";
import { usePinchZoom } from "@/src/components/editor/hooks/use-pinch-zoom";
import {
  describeTitleValidation,
  useSaveStatusLabel,
} from "@/src/components/editor/hooks/use-save-status-label";
import { stripDocLegend } from "@/src/lib/editor-save-sanitizer";
import { countInHtml, replaceInHtml } from "@/src/lib/html-replace";
import { sanitizeImportedHtml } from "@/src/lib/sanitize-html";
import {
  readPaperTint,
  readStationery,
  tintedPaper,
  type PaperTint,
  stationeryColors,
  stripStationery,
  stationeryDataUrl,
  stationeryMarker,
  withStationery,
} from "@/src/lib/stationery";
import { useCustomFonts } from "@/src/lib/custom-fonts";
import { storage } from "@/src/utils/storage";
import { mee, useTheme } from "@/src/theme";
import { AppScrollView as ScrollView } from "@/src/components/app-scroll-view";

// Strips the non-printing doc-state legend chip AND page-break markers
// out of a document's HTML before we persist or export it. The
// implementation lives in `@/src/lib/editor-save-sanitizer` so pure
// save-time cleanup logic stays unit-testable and out of this file.

// Reports heading + page-break positions (in WebView document px) so
// the scroll rail can draw chapter ticks and "Page X of Y".
const LAYOUT_PROBE_SCRIPT = `(() => {
  try {
    var root = document.querySelector('.pell-content') || document.body;
    var base = window.scrollY || 0;
    var hs = Array.prototype.slice.call(root.querySelectorAll('h1,h2,h3')).map(function (h) {
      return { y: h.getBoundingClientRect().top + base, l: Number(h.tagName.charAt(1)), t: (h.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 60) };
    });
    var ps = Array.prototype.slice.call(root.querySelectorAll('.mee-page-break-marker')).map(function (p) {
      return p.getBoundingClientRect().top + base;
    });
    if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'MEE_LAYOUT', data: { h: hs, p: ps } }));
  } catch (e) {}
  true;
})();`;

type DocumentPatch = Partial<
  Pick<DocumentFull, "title" | "content_html" | "content_text" | "font_family" | "font_size">
>;

// Exported files carry an encoded name so any language works in a path.
function decodeFileName(name: string): string {
  try {
    return decodeURIComponent(name);
  } catch {
    return name;
  }
}

// pell only re-measures the WebView height when the writer types or
// the HTML is replaced. Our injected styles (reading theme, fonts,
// page-break markers, legend) change the height silently, which left
// the end of long documents clipped. This watcher reports the real
// height whenever it changes.
const HEIGHT_WATCH_SCRIPT = `(() => {
  try {
    if (window.__meeHeightWatch) return;
    window.__meeHeightWatch = true;
    var last = 0;
    function report() {
      var el = document.querySelector('.pell-content');
      if (!el || !window.ReactNativeWebView) return;
      // Bottom of the editable surface in document coordinates.
      var h = Math.ceil(el.getBoundingClientRect().top + (window.scrollY || 0) + el.scrollHeight);
      if (Math.abs(h - last) > 2) {
        last = h;
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'OFFSET_HEIGHT', data: h }));
      }
    }
    setInterval(report, 600);
    if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', report);
    report();
  } catch (e) {}
  true;
})();`;

// Styles for the page-settings chip at the top of the document. They
// must live in a real stylesheet: the editor's contentCSSText is
// scoped inside .pell-content, but the chip sits outside it, so it was
// rendering as raw run-together text.
// A cover page at the top level (not the "continued" frame around a body).
const COVER_RE = /<section[^>]*class="[^"]*\bmee-cover\b(?![^"]*mee-cover-frame)/i;
const LEGEND_CSS = `.mee-doc-legend{display:flex;flex-wrap:wrap;align-items:center;gap:4px 6px;margin:4px 10px 14px;padding:6px 10px;border-radius:12px;background:rgba(185,175,151,0.12);color:#7A6E55;font-family:-apple-system,system-ui,sans-serif;font-size:10px;letter-spacing:1px;font-weight:700;text-transform:uppercase;user-select:none;-webkit-user-select:none;pointer-events:none;line-height:1.5}.mee-doc-legend .mee-legend-label{color:#9B8E7A}.mee-doc-legend .mee-legend-pill{display:inline-block;padding:2px 8px;margin-right:6px;background:rgba(255,255,255,0.7);border-radius:999px;color:#5B4F38}@media print{.mee-doc-legend{display:none!important}}`;

const NO_RAIL_MARKS: RailHeading[] = [];
const NO_RAIL_PAGES: number[] = [];

// Companion colour for table headers and code tints inside the page.
const SURFACE_SECOND = "#1F5E5B";

// Darken / lighten a #RRGGBB colour by `amt` (-1..1) for the desk
// behind the paper, so every reading theme gets a matching backdrop.
function shade(hex: string, amt: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const f = (c: number) =>
    Math.max(0, Math.min(255, Math.round(amt < 0 ? c * (1 + amt) : c + (255 - c) * amt)));
  const r = f((n >> 16) & 255);
  const g = f((n >> 8) & 255);
  const b = f(n & 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

export default function EditorScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const styles = useEditorStyles();
  const { colors } = useTheme();
  const t = useT();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const { width, height: windowH } = useWindowDimensions();
  // A phone on its side: only ~390pt of height. While writing there,
  // the header folds away so the page isn't squeezed into a slot.
  const compactLandscape = width > windowH && windowH < 520;
  const prefs = useWriterPrefs();
  const { fonts: customFonts } = useCustomFonts();

  const editorRef = useRef<RichEditor>(null);
  const webEditorRef = useRef<WebEditorHandle>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestHtml = useRef<string>("");
  const isWeb = Platform.OS === "web";

  // ----- Keyboard + scroll plumbing for the redesigned editor -----
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const keyboardVisibleRef = useRef(false);
  useEffect(() => {
    const showEvt = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvt = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const a = Keyboard.addListener(showEvt, () => {
      keyboardVisibleRef.current = true;
      setKeyboardVisible(true);
      // Once the keyboard has finished rising (and the page has
      // shrunk), ask the page where the caret is so we can lift it
      // clear of the keyboard.
      setTimeout(() => {
        try {
          editorRef.current?.injectJavascript?.("window.__meeCaretNudge && window.__meeCaretNudge(); true;");
        } catch {}
        keepCaretVisibleRef.current?.(true);
      }, Platform.OS === "ios" ? 380 : 220);
    });
    const b = Keyboard.addListener(hideEvt, () => {
      keyboardVisibleRef.current = false;
      setKeyboardVisible(false);
    });
    return () => {
      a.remove();
      b.remove();
    };
  }, []);
  // Latest caret position inside the page (WebView px) and whether it
  // sits in a table, as reported by SURFACE_SCRIPT.
  const caretRef = useRef<{ top: number; bottom: number } | null>(null);
  const [caretInTable, setCaretInTable] = useState(false);
  // True while the caret is in the page (not the title field).
  const [pageFocused, setPageFocused] = useState(false);
  const keepCaretVisibleRef = useRef<((force?: boolean) => void) | null>(null);
  // The editor is a WebView: RN's Keyboard.dismiss() alone does not
  // blur it, so we blur the contenteditable too.
  const dismissKeyboard = useCallback(() => {
    try {
      (editorRef.current as any)?.blurContentEditor?.();
    } catch {}
    Keyboard.dismiss();
  }, []);
  // Close the keyboard first, then open a sheet — otherwise the
  // keyboard window sits on top of the sheet on iPhone.
  const openAfterKeyboard = useCallback(
    (open: () => void) => {
      const wasOpen = keyboardVisible;
      dismissKeyboard();
      if (wasOpen) setTimeout(open, 140);
      else open();
    },
    [dismissKeyboard, keyboardVisible],
  );

  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  const scrollY = useSharedValue(0);
  const onScrollHandler = useAnimatedScrollHandler((e) => {
    scrollY.value = e.contentOffset.y;
  });
  const [viewportH, setViewportH] = useState(0);
  const viewportHRef = useRef(0);
  const [contentH, setContentH] = useState(0);
  const paperYRef = useRef(0);
  const [, setRailHeadings] = useState<RailHeading[]>([]);
  const [, setRailPages] = useState<number[]>([]);

  // Internal sentinel — kept untranslated so the "untitled" check in
  // canExportOrPrint() keeps working across languages. The visible
  // placeholder uses the i18n copy via editor.titlePlaceholder.
  const [title, setTitle] = useState("Untitled document");
  const [fontFamily, setFontFamily] = useState<string>("Fraunces");
  const [fontSize, setFontSize] = useState<number>(16);
  // The document's own font and size. fontFamily / fontSize above are
  // what the toolbar shows, which can be a pick for a few words only.
  const [docFont, setDocFont] = useState({ family: "Fraunces", size: 16 });
  const [wordCount, setWordCount] = useState(0);
  const [charCount, setCharCount] = useState(0);
  const [saving, setSaving] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);
  // Heading-break markers for the orange scrollbar. The hook scans
  // the contentEditable surface on web and returns [0..1] scroll
  // fractions for every H1/H2/H3; the chunky scrollbar paints them
  // as dark notches on its orange track. Noop on native.
  const headingMarkers = useHeadingMarkers(latestHtml.current);
  const [showMore, setShowMore] = useState(false);
  const [showFileOps, setShowFileOps] = useState(false);
  // Ref-latched repaginator so scheduleSave can trigger it without
  // depending on a function defined later in the component body.
  const repaginateRef = useRef<(() => void) | null>(null);
  // When "More tools…" is tapped inside the FileOps dropdown we want
  // to close THAT modal and then open MoreOptionsModal. Chaining two
  // Modal transitions back-to-back has a known race on Android where
  // the second modal silently refuses to mount. We stash the intent
  // here and open the second modal via a useEffect that fires only
  // AFTER showFileOps has actually become false.
  const [pendingMore, setPendingMore] = useState(false);
  useEffect(() => {
    if (!pendingMore) return;
    if (showFileOps) return;
    // FileOps modal is now gone — give the native host a frame to
    // finish teardown before opening the next modal.
    const h = setTimeout(() => {
      setShowMore(true);
      setPendingMore(false);
    }, 180);
    return () => clearTimeout(h);
  }, [pendingMore, showFileOps]);
  // Transient toast surfaced after a successful save/export so writers
  // see the resulting file path. The `null` value hides the toast.
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [showFontPicker, setShowFontPicker] = useState(false);
  const [readingTheme, setReadingTheme] = useState<ReadingTheme>("paper");
  // The paper this document is written on (a monogram paper id), or
  // null for plain paper. Kept in a ref too so every save carries it.
  const [stationeryId, setStationeryId] = useState<string | null>(null);
  const stationeryRef = useRef<string | null>(null);
  // Aa > Paper tint: a colour wash over the paper, saved on its marker.
  const tintRef = useRef<PaperTint | null>(null);
  const [paperTint, setPaperTint] = useState<PaperTint | null>(null);
  const [hasCover, setHasCover] = useState(false);
  const [showThemePicker, setShowThemePicker] = useState(false);
  const [showRotationMenu, setShowRotationMenu] = useState(false);
  const [showNumberingMenu, setShowNumberingMenu] = useState(false);
  const [showPublisherTools, setShowPublisherTools] = useState(false);
  // When set, the eScribe modal opens in "edit" mode pre-filled with
  // the tapped pill's values; on commit, the editor replaces that pill
  // in-place instead of inserting a new one at the caret.
  const [editingPill, setEditingPill] = useState<EditRequest | null>(null);
  // Footnote tap preview (popover with Edit/Delete).
  const [fnPreview, setFnPreview] = useState<FootnotePreview | null>(null);
  // Slide-in Doc Outline Panel.
  const [showOutline, setShowOutline] = useState(false);
  // Snapshot of HTML used by the section jump list; kept in state so
  // the strip re-renders when sections are added, renamed or removed.
  const [htmlSnapshot, setHtmlSnapshot] = useState<string>("");
  // Derived: the LATEST writer-defined running-header pill (if any).
  // The paginator uses the most recent header pill as the active one
  // for every page that follows, so we expose it as a one-tap-clear
  // chip in the subBar.
  const activeHeader = useMemo(
    () => findActiveHeader(htmlSnapshot),
    [htmlSnapshot],
  );
  // clearActiveHeader + handleInsertNewChapter are defined further
  // down, after insertHtmlAtCaret and applyPageBreakMarkers (which
  // they depend on).
  const [showSpellcheck, setShowSpellcheck] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [showSaveAsTemplate, setShowSaveAsTemplate] = useState(false);
  const [showVersionHistory, setShowVersionHistory] = useState(false);
  const [showHandwriting, setShowHandwriting] = useState(false);
  const [importText, setImportText] = useState("");
  const [showSnippet, setShowSnippet] = useState(false);
  const [showTableModal, setShowTableModal] = useState(false);
  const [showPaywall, setShowPaywall] = useState(false);
  // Planner Path A composer/search — modal + which tab to open on.
  const [composerVisible, setComposerVisible] = useState(false);
  const [composerTab, setComposerTab] = useState<"compose" | "search">("compose");

  // ----- View toggles (persisted per-session) -----
  const [showWordCount, setShowWordCount] = useState(true);
  const [showToolbar, setShowToolbar] = useState(true);
  const [showFontSelectorPill, setShowFontSelectorPill] = useState(true);
  const [showGuides, setShowGuides] = useState(false);

  // ----- Find & Replace overlay -----
  const [showFindReplace, setShowFindReplace] = useState(false);
  const [findText, setFindText] = useState("");
  const [replaceText, setReplaceText] = useState("");
  const [findCaseSensitive, setFindCaseSensitive] = useState(false);

  // ----- Save-as prompt -----
  const [showSaveAs, setShowSaveAs] = useState(false);
  const [saveAsTitle, setSaveAsTitle] = useState("");

  // Cover generator
  const [showCover, setShowCover] = useState(false);
  const [coverTitle, setCoverTitle] = useState("");
  const [coverSubtitle, setCoverSubtitle] = useState("");
  const [coverAuthor, setCoverAuthor] = useState("");

  // ----- Page zoom (pinch to scale the paper) -----
  // `usePinchZoom` wraps the Reanimated shared values and Gesture
  // config; the hook returns the committed scale (safe for React),
  // an animated style to apply to <Animated.View>, the gesture to
  // attach via <GestureDetector>, and a tap-to-reset helper.
  const { pageScale, paperAnimatedStyle, pinchGesture, resetZoom } =
    usePinchZoom();
  const pageScaleRef = useRef(1);
  pageScaleRef.current = pageScale;


  const ent = useEntitlements();
  const { bg: appBg } = useBackground();

  // Load persisted reading theme.
  useEffect(() => {
    (async () => {
      const t = (await storage.getItem<string>(READING_THEME_KEY, "paper")) as ReadingTheme | null;
      if (t && READING_THEMES[t]) setReadingTheme(t);
    })();
  }, []);

  const { data: doc, isLoading } = useQuery({
    queryKey: ["document", id],
    queryFn: () => api.getDocument(String(id)),
    enabled: !!id,
    // The page on screen is the newest copy. Loading the document again
    // behind the writer's back would put older text over it, so only an
    // explicit refresh (restoring a version) does that.
    staleTime: Infinity,
    refetchOnReconnect: false,
    refetchOnWindowFocus: false,
  });

  // Initialize local state once the document loads.
  useEffect(() => {
    if (!doc) return;
    setTitle(doc.title);
    setFontFamily(doc.font_family);
    setFontSize(doc.font_size);
    setDocFont({ family: doc.font_family, size: doc.font_size });
    latestHtml.current = doc.content_html || "";
    const paper = readStationery(doc.content_html);
    stationeryRef.current = paper;
    setStationeryId(paper);
    tintRef.current = readPaperTint(doc.content_html);
    setPaperTint(tintRef.current);
    setHasCover(COVER_RE.test(doc.content_html || ""));
    // Seed the section-jump snapshot so chips appear immediately for
    // docs that already contain eScribe section pills.
    setHtmlSnapshot(doc.content_html || "");
    const text = doc.content_text || htmlToText(doc.content_html || "");
    setCharCount(text.length);
    setWordCount(text.trim() ? text.trim().split(/\s+/).length : 0);
    // Push HTML into the active editor (native RichEditor or web fallback).
    const tryPush = () => {
      if (isWeb) webEditorRef.current?.setContentHTML(doc.content_html || "");
      else editorRef.current?.setContentHTML(doc.content_html || "");
      // ALSO re-apply the doc's font + size — `initialCss` baked the
      // defaults at useMemo time; without this nudge a doc created
      // with "Fjalla One" at the step-3 Font picker would render in
      // whatever `initialCss` captured (usually Fraunces).
      applyFontToSurface(doc.font_family, doc.font_size);
      void familiesIn(doc.content_html || "").then(embedFonts);
    };
    // Small delay to ensure the surface is mounted.
    setTimeout(tryPush, 250);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc]);

  const { mutateAsync: saveNow } = useMutation({
    mutationFn: (payload: DocumentPatch) => api.updateDocument(String(id), payload),
    onMutate: () => setSaving(true),
    onSuccess: () => {
      setLastSavedAt(new Date());
      qc.invalidateQueries({ queryKey: ["documents"] });
    },
    onSettled: () => setSaving(false),
  });

  // Edits not written yet. Title, text and font changes add up here, so
  // a quick rename after typing can't push the typing out of the save.
  const pendingSave = useRef<DocumentPatch | null>(null);
  const saveWarned = useRef(false);
  // Set once the document is deleted: nothing may be written after that.
  const gone = useRef(false);

  /** Writes waiting edits now. Resolves false if they could not be saved. */
  const flushSave = useCallback(async (): Promise<boolean> => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = null;
    const patch = pendingSave.current;
    if (!patch || gone.current) return true;
    pendingSave.current = null;
    try {
      await saveNow(patch);
      saveWarned.current = false;
      return true;
    } catch {
      // Keep the edits for the next try; anything newer wins.
      pendingSave.current = { ...patch, ...(pendingSave.current ?? {}) };
      if (!saveWarned.current && !gone.current) {
        saveWarned.current = true;
        Alert.alert(t("editor.alerts.saveFailed"), t("editor.alerts.notSavedBody"));
      }
      return false;
    }
  }, [saveNow, t]);
  const flushRef = useRef(flushSave);
  flushRef.current = flushSave;

  // Leaving the page or the app inside the autosave delay must not lose
  // the last words.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active") void flushRef.current();
    });
    return () => {
      sub.remove();
      void flushRef.current();
      // Next time, open the saved copy and not the one from this visit.
      qc.removeQueries({ queryKey: ["document", id] });
    };
  }, [qc, id]);

  const scheduleSave = useCallback(
    (partial: DocumentPatch) => {
      // Strip the non-printing legend chip from any HTML we're about
      // to persist — the chip is a view-only annotation injected by
      // applyDocLegend and must never make it into the saved doc.
      if (partial.content_html !== undefined) {
        partial = {
          ...partial,
          // The paper marker rides along with every save, even if the
          // writer selected everything and deleted it with the text.
          content_html: withStationery(
            stripDocLegend(partial.content_html),
            stationeryRef.current,
            tintRef.current,
          ),
        };
      }
      pendingSave.current = { ...(pendingSave.current ?? {}), ...partial };
      const htmlChanged = pendingSave.current.content_html !== undefined;
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => {
        void flushSave();
        // After each autosave settles, repaginate so dividers track
        // the writer's current content length. The ref-latched call
        // avoids a hook-ordering dependency: applyPageBreakMarkers is
        // defined further down and would be undefined if we referenced
        // it in the deps array of scheduleSave.
        if (htmlChanged) {
          setTimeout(() => repaginateRef.current?.(), 50);
        }
      }, AUTOSAVE_DELAY);
    },
    [flushSave],
  );

  const onEditorChange = useCallback(
    (html: string) => {
      // Detect typed slash commands and rewrite them to marker pills.
      const parsed = parseSlashCommands(html);
      const finalHtml = parsed.changed ? parsed.html : html;
      if (parsed.changed) {
        // Push the transformed HTML back into the editor so the pill
        // renders in place of the typed slash.
        try {
          if (isWeb) webEditorRef.current?.setContentHTML?.(finalHtml);
          else editorRef.current?.setContentHTML?.(finalHtml);
        } catch {}
      }
      // Footnote tap-to-preview: lighter path than the full modal.
      const fnReq = extractFootnotePreview(finalHtml);
      if (fnReq) {
        setFnPreview(fnReq);
        const cleaned = stripEditRequest(finalHtml);
        try {
          if (isWeb) webEditorRef.current?.setContentHTML?.(cleaned);
          else
            editorRef.current?.injectJavascript?.(
              `document.querySelectorAll('[data-mee-fn-preview]').forEach(function(p){p.removeAttribute('data-mee-fn-preview');});true;`,
            );
        } catch {}
        latestHtml.current = cleaned;
        return;
      }
      // Pill tap-to-edit bridge: when a pill carries the edit-request
      // flag, open the eScribe modal pre-filled and strip the flag so
      // nothing gets saved. See src/lib/editor-paginator/tap-bridge.ts.
      const editReq = extractEditRequest(finalHtml);
      if (editReq) {
        setEditingPill(editReq);
        setShowPublisherTools(true);
        const cleaned = stripEditRequest(finalHtml);
        try {
          if (isWeb) webEditorRef.current?.setContentHTML?.(cleaned);
          else
            editorRef.current?.injectJavascript?.(
              `document.querySelectorAll('[data-mee-edit-request]').forEach(function(p){p.removeAttribute('data-mee-edit-request');});true;`,
            );
        } catch {}
        latestHtml.current = cleaned;
        return;
      }
      latestHtml.current = finalHtml;
      // Refresh the section jump + override chip snapshot ONLY when
      // the identity of section, header or density pills changes, so
      // chip taps stay responsive while heavy typing still flows
      // through without re-rendering the whole subBar.
      setHtmlSnapshot((prev) => {
        if (!prev) return finalHtml;
        const prevSecCount = (prev.match(/data-mee-cmd="section"/gi) ?? []).length;
        const nextSecCount = (finalHtml.match(/data-mee-cmd="section"/gi) ?? []).length;
        if (prevSecCount !== nextSecCount) return finalHtml;
        // Header pills — same check so the override chip appears /
        // disappears as writers add or clear header overrides.
        const prevHdrCount = (prev.match(/data-mee-cmd="header"/gi) ?? []).length;
        const nextHdrCount = (finalHtml.match(/data-mee-cmd="header"/gi) ?? []).length;
        if (prevHdrCount !== nextHdrCount) return finalHtml;
        // Also refresh on title edits + header-text edits.
        const prevTitles = Array.from(prev.matchAll(/data-mee-title="([^"]*)"/gi))
          .map((x) => x[1])
          .join("|");
        const nextTitles = Array.from(finalHtml.matchAll(/data-mee-title="([^"]*)"/gi))
          .map((x) => x[1])
          .join("|");
        if (prevTitles !== nextTitles) return finalHtml;
        const prevTexts = Array.from(prev.matchAll(/data-mee-text="([^"]*)"/gi))
          .map((x) => x[1])
          .join("|");
        const nextTexts = Array.from(finalHtml.matchAll(/data-mee-text="([^"]*)"/gi))
          .map((x) => x[1])
          .join("|");
        if (prevTexts !== nextTexts) return finalHtml;
        return prev;
      });
      // Count words without the view-only chips (page settings, page
      // break markers, running headers).
      const text = htmlToText(stripDocLegend(finalHtml));
      setHasCover(COVER_RE.test(finalHtml));
      setCharCount(text.length);
      setWordCount(text.trim() ? text.trim().split(/\s+/).length : 0);
      scheduleSave({ content_html: finalHtml, content_text: text });
    },
    [scheduleSave, isWeb],
  );

  // Insert a piece of HTML at the current caret. Shared by tables, cover
  // insertion and the command markers below.
  const insertHtmlAtCaret = useCallback((html: string) => {
    if (isWeb) {
      webEditorRef.current?.insertHTML(html);
      return;
    }
    try {
      (editorRef.current as any)?.insertHTML?.(html);
    } catch {}
  }, [isWeb]);

  // Delete the row or column containing the caret's `<td>`. Same JS bridge
  // as `extendCurrentTable` but with delete-row / delete-column semantics.
  // If deleting the last row/col would leave a 0×0 table, the whole
  // `<table>` is removed instead.
  const runEditorScript = useCallback(
    (script: string) => {
      if (isWeb) {
        webEditorRef.current?.runScript(script);
        return;
      }
      try {
        editorRef.current?.injectJavascript?.(script);
      } catch {}
    },
    [isWeb],
  );

  // Gives the page MEE's own font files, so fonts show without internet.
  const embedFonts = useCallback(
    (families: string[]) => {
      void embedFontsScript(families).then((script) => {
        if (script) runEditorScript(script);
      });
    },
    [runEditorScript],
  );

  // The writer changed the font or size with nothing selected, which
  // means the whole document: keep it with the document.
  const onDocStyle = useCallback(
    (next: { family?: string; size?: number }) => {
      setDocFont((cur) => ({ family: next.family ?? cur.family, size: next.size ?? cur.size }));
      scheduleSave({
        ...(next.family ? { font_family: next.family } : null),
        ...(next.size ? { font_size: next.size } : null),
      });
    },
    [scheduleSave],
  );

  // Aa > Writing: focus mode, word goal, sprints.
  const writingTools = useWritingTools({
    docId: String(id ?? ""),
    words: wordCount,
    runScript: runEditorScript,
  });

  // Selection-scoped formatters wired to the left rail dropdowns.
  const applyFamilyToSelection = useCallback(
    (family: string) => {
      // Writer-uploaded (Carpet) fonts don't live on Google Fonts.
      const custom = customFonts.some((f) => f.family === family);
      embedFonts([family]);
      runEditorScript(fontFamilyScript(family, custom ? undefined : googleFontCssUrl(family)));
      if (isWeb) onDocStyle({ family });
      // Update local state so the rail's "Font" chip + the family
      // menu's active check-mark reflect the writer's pick — whether
      // they had text selected or not. If they DID have a selection
      // the body-wide family doesn't literally change, but the rail
      // should still surface "you just picked Fraunces".
      setFontFamily(family);
    },
    [runEditorScript, customFonts, embedFonts, isWeb, onDocStyle],
  );
  const applySizeToSelection = useCallback(
    (px: number) => {
      runEditorScript(fontSizeScript(px));
      if (isWeb) onDocStyle({ size: px });
      // Same reasoning as applyFamilyToSelection — keep the rail's
      // "Size" chip + size menu's active row in sync with the pick.
      setFontSize(px);
    },
    [runEditorScript, isWeb, onDocStyle],
  );
  const clearSelectionSize = useCallback(() => {
    runEditorScript(clearSizeScript());
  }, [runEditorScript]);

  // Fetches a template's full HTML on-demand and injects it at the
  // caret with the requested page-break framing. Backed by the same
  // /api/templates/{id} the Home launcher uses.
  const importTemplateAt = useCallback(
    async (templateId: string, position: "above" | "below" | "same") => {
      try {
        const full = await api.getTemplate(templateId);
        if (!full?.html) return;
        runEditorScript(insertHtmlScript(full.html, position));
      } catch (e: any) {
        Alert.alert(
          t("editor.alerts.couldntImportTemplate"),
          e?.message ?? t("editor.alerts.couldntImportTemplateBody"),
        );
      }
    },
    [runEditorScript, t],
  );

  // Direct HTML injection — used when the SelectionFormatter has
  // already rendered a user Cover Studio preset into its final HTML.
  const importRawHtmlAt = useCallback(
    (html: string, position: "above" | "below" | "same") => {
      runEditorScript(insertHtmlScript(html, position));
    },
    [runEditorScript],
  );

  // Tints the paper-watermark layer (`.mee-paper-bg`) to a chosen
  // brand colour, or clears any existing tint if `color` is null.
  // `strength` is a 0–1 opacity for the overlay (defaults to 0.45).
  // Backed by `setPaperTintScript`.
  // Draw the document's paper behind every page of the editor (or take
  // it away). Paper colours win over the reading theme so the text
  // always reads like ink on that stationery.
  const pushStationery = useCallback(() => {
    if (isWeb) return;
    const id = stationeryRef.current;
    let cfg = "null";
    if (id) {
      const c = stationeryColors(id);
      cfg = JSON.stringify({
        id,
        paper: tintedPaper(c.paper, tintRef.current),
        desk: readingTheme === "dark" ? "#2B2825" : "#E4DFD6",
        // Text keeps its own colours; only the light-on-dark reading
        // theme is switched to dark ink so it can be read on paper.
        ink: readingTheme === "dark" ? "#1F1B18" : null,
      });
    }
    try {
      editorRef.current?.injectJavascript?.(
        `window.__meeStationery && window.__meeStationery(${cfg}); true;`,
      );
    } catch {}
  }, [isWeb, readingTheme]);

  useEffect(() => {
    if (!doc) return;
    const h = setTimeout(pushStationery, 300);
    return () => clearTimeout(h);
  }, [doc, stationeryId, pushStationery]);

  // Put the whole document on a paper (or back on plain paper).
  const applyStationery = useCallback(
    (id: string | null) => {
      stationeryRef.current = id;
      setStationeryId(id);
      latestHtml.current = withStationery(latestHtml.current, id, tintRef.current);
      runEditorScript(
        `window.__meeSetPaperMarker && window.__meeSetPaperMarker(${JSON.stringify(
          id ? stationeryMarker(id, tintRef.current) : "",
        )}); true;`,
      );
      pushStationery();
      setTimeout(() => repaginateRef.current?.(), 200);
      scheduleSave({ content_html: latestHtml.current });
    },
    [runEditorScript, pushStationery, scheduleSave],
  );

  // Paper tint washes the document's paper (every page, saved and
  // exported). Old documents with an "Under" watermark get it too.
  // Aa > Cover page > Remove: takes every cover page off the top.
  const removeCoverPage = useCallback(() => {
    runEditorScript(
      `(function(){for(var i=0;i<4;i++){if(!document.querySelector('.pell-content > section.mee-cover:not(.mee-cover-frame)'))break;window.__meeRemoveCover&&window.__meeRemoveCover(0);}})(); true;`,
    );
    setHasCover(false);
  }, [runEditorScript]);

  const applyPaperTint = useCallback(
    (color: string | null, strength?: number) => {
      runEditorScript(setPaperTintScript(color, strength ?? 0.45));
      const tint = color ? { color: color.toUpperCase(), strength: strength ?? 0.45 } : null;
      tintRef.current = tint;
      setPaperTint(tint);
      const id = stationeryRef.current;
      if (!id) return;
      latestHtml.current = withStationery(latestHtml.current, id, tint);
      runEditorScript(
        `window.__meeSetPaperMarker && window.__meeSetPaperMarker(${JSON.stringify(
          stationeryMarker(id, tint),
        )}); true;`,
      );
      pushStationery();
      scheduleSave({ content_html: latestHtml.current });
    },
    [runEditorScript, pushStationery, scheduleSave],
  );

  const deleteCurrentTableRowOrCol = useCallback(
    (mode: "row" | "col") => {
      const script = `
        (function(){
          try {
            var sel = document.getSelection && document.getSelection();
            if (!sel || sel.rangeCount === 0) return;
            var cell = sel.anchorNode;
            while (cell && cell.nodeName !== "TD" && cell.nodeName !== "TH") {
              cell = cell.parentNode;
            }
            if (!cell) return;
            var tr = cell.parentNode;
            var table = tr && tr.closest && tr.closest("table");
            if (!table) return;
            var mode = ${JSON.stringify(mode)};
            if (mode === "row") {
              var rows = table.querySelectorAll("tr");
              if (rows.length <= 1) {
                table.parentNode && table.parentNode.removeChild(table);
              } else {
                tr.parentNode.removeChild(tr);
              }
            } else {
              var idx = -1;
              for (var i = 0; i < tr.children.length; i++) {
                if (tr.children[i] === cell) { idx = i; break; }
              }
              if (idx === -1) return;
              var trs = table.querySelectorAll("tr");
              if (trs[0] && trs[0].children.length <= 1) {
                table.parentNode && table.parentNode.removeChild(table);
              } else {
                for (var r = 0; r < trs.length; r++) {
                  if (trs[r].children[idx]) trs[r].removeChild(trs[r].children[idx]);
                }
              }
            }
            var editable = document.querySelector("[contenteditable=true]") || document.body;
            editable && editable.dispatchEvent(new Event("input", { bubbles: true }));
          } catch (e) {}
        })();
      `;
      if (isWeb) {
        (webEditorRef.current as any)?.injectJavascript?.(script);
        // WebEditor doesn't have injectJavascript — execute directly against
        // the DOM instead. The script is the same body but non-string.
        try {
          new Function(script)();
        } catch {}
        return;
      }
      try {
        (editorRef.current as any)?.injectJavascript?.(script);
      } catch {}
    },
    [isWeb],
  );

  // Add N rows or columns to the <table> containing the caret. Runs a small
  // JS bridge inside the editor's WebView so we don't have to round-trip the
  // whole HTML on every tap. On web the same script runs against the
  // content-editable div.
  const extendCurrentTable = useCallback(
    (mode: "rows" | "cols", n: number) => {
      const clampedN = Math.max(1, Math.min(20, Math.round(n)));
      const script = `
        (function(){
          try {
            var sel = document.getSelection && document.getSelection();
            if (!sel || sel.rangeCount === 0) return;
            var node = sel.anchorNode;
            while (node && node.nodeName !== "TABLE") node = node.parentNode;
            if (!node) return;
            var mode = ${JSON.stringify(mode)};
            var n = ${clampedN};
            if (mode === "rows") {
              var rows = node.querySelectorAll("tr");
              var last = rows[rows.length - 1];
              if (!last) return;
              var cols = last.children.length;
              for (var i = 0; i < n; i++) {
                var tr = document.createElement("tr");
                for (var j = 0; j < cols; j++) {
                  var td = document.createElement("td");
                  td.innerHTML = "&nbsp;";
                  tr.appendChild(td);
                }
                node.appendChild(tr);
              }
            } else {
              var trs = node.querySelectorAll("tr");
              for (var r = 0; r < trs.length; r++) {
                for (var k = 0; k < n; k++) {
                  var newCell = document.createElement(
                    r === 0 && trs[0].firstElementChild && trs[0].firstElementChild.nodeName === "TH" ? "th" : "td"
                  );
                  newCell.innerHTML = "&nbsp;";
                  trs[r].appendChild(newCell);
                }
              }
            }
            // Notify the outer app to persist the new HTML.
            if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
              window.ReactNativeWebView.postMessage(JSON.stringify({ type: "table-extended" }));
            }
            // Fire an input event so the RTE state syncs.
            var editable = document.querySelector("[contenteditable=true]") || document.body;
            editable && editable.dispatchEvent(new Event("input", { bubbles: true }));
          } catch (e) {}
        })();
      `;
      if (isWeb) {
        (webEditorRef.current as any)?.injectJavascript?.(script);
        return;
      }
      try {
        (editorRef.current as any)?.injectJavascript?.(script);
      } catch {}
    },
    [isWeb],
  );

  // Photo insertion (image + logo) is fully encapsulated in the hook.
  // Owns two modals (single-photo chooser + multi-photo review sheet)
  // and calls `insertHtmlAtCaret` when the writer commits.
  const photoInsert = usePhotoInsertion({
    insertHtmlAtCaret,
    onBeforePick: () => setShowMore(false),
  });

  const onTitleChange = (t: string) => {
    setTitle(t);
    scheduleSave({ title: t });
  };

  // Script that re-skins the editor surface with a given font family.
  // We call this both from the font picker (writer action) AND from
  // the initial document-load effect (so a Resume opened with
  // "Fjalla One" at step 3 actually RENDERS in Fjalla One — the
  // `initialCss` useMemo bakes the family at first render but has
  // `[]` deps so it never re-runs when the loaded doc arrives with a
  // different family).
  const applyFontToSurface = useCallback(
    (family: string, size: number) => {
      const custom = customFonts.some((f) => f.family === family);
      const url = custom ? "" : googleFontCssUrl(family);
      embedFonts([family]);
      const script = `(() => {
        try {
          document.querySelectorAll('link[data-freetype]').forEach(e => e.remove());
          var href = ${JSON.stringify(url)};
          if (href) {
            var l = document.createElement('link');
            l.rel = 'stylesheet';
            l.setAttribute('data-freetype', '1');
            l.href = href;
            document.head.appendChild(l);
          }
          var page = document.querySelector('[contenteditable=true]');
          if (page) { page.style.fontFamily = ''; page.style.fontSize = ''; }
          document.body.style.fontFamily = ${JSON.stringify(`"${family}", -apple-system, Georgia, serif`)};
          document.body.style.fontSize = ${JSON.stringify(`${size}px`)};
          true;
        } catch (e) { console.log(e); }
      })();`;
      try {
        if (isWeb) {
          webEditorRef.current?.runScript?.(script);
        } else {
          editorRef.current?.injectJavascript?.(script);
        }
      } catch {
        // Non-fatal — the WebView may not be mounted yet. The load
        // effect calls this on a settle timer, so the second attempt
        // from any later font change still works.
      }
    },
    [isWeb, customFonts, embedFonts],
  );

  const onPickFont = async (family: string) => {
    setFontFamily(family);
    setShowFontPicker(false);
    applyFontToSurface(family, docFont.size);
    onDocStyle({ family });
  };

  // Guard: exports/prints/emails are only allowed on named + saved
  // documents. Blank drafts (untitled, empty, unsaved) are blocked so
  // the app can't leak a hollow template out via share/print.
  const canExportOrPrint = (): { ok: boolean; reason?: string } => {
    const trimmedTitle = title.trim();
    if (!trimmedTitle || trimmedTitle.toLowerCase().startsWith("untitled"))
      return { ok: false, reason: t("editor.guards.needTitle") };
    const plain = htmlToText(latestHtml.current || "").trim();
    if (plain.length < 4)
      return { ok: false, reason: t("editor.guards.needContent") };
    return { ok: true };
  };

  const guardExportOrPrint = (action: string): boolean => {
    const g = canExportOrPrint();
    if (g.ok) return true;
    Alert.alert(t("editor.guards.cantAction", { action }), g.reason || t("editor.guards.fallback"));
    return false;
  };

  // Documents on stationery print as framed sheets laid out in the
  // editor (see stationery-print.ts). Returns null for plain paper,
  // on web, or if the page could not be laid out in time.
  const pageWaiters = useRef(new Map<string, (d: any) => void>());
  const buildStationeryPrint = async (
    bodyHtml: string,
    docTitle: string,
    printReady = false,
  ): Promise<{ html: string; pointsW: number; pointsH: number; lowRes: number } | null> => {
    const paperId = stationeryRef.current;
    // Documents with a cover page use this path too, so the cover gets a
    // whole page of its own in every export.
    const hasCover = /<section[^>]*class="[^"]*\bmee-cover\b(?![^"]*mee-cover-frame)/i.test(bodyHtml);
    if ((!paperId && !hasCover && !printReady) || isWeb) return null;
    const spec = sheetSpec(prefs.pageSize);
    const c = paperId
      ? stationeryColors(paperId)
      : { paper: "#FFFFFF", ink: "#1C1C1A", accent: "#C9C7BE", deep: "#4D4B46" };
    const css = stationeryContentCss({
      fontFamily: docFont.family,
      fontSize: docFont.size,
      ink: "#1C1C1A",
      deep: c.deep,
      accent: c.accent,
      contentH: spec.contentH,
    });
    const req = `st${Date.now()}`;
    const body = composePubBody(stripStationery(bodyHtml));
    const result = await new Promise<any>((resolve) => {
      const timer = setTimeout(() => {
        pageWaiters.current.delete(req);
        resolve(null);
      }, printReady ? 25000 : 12000);
      pageWaiters.current.set(req, (d) => {
        clearTimeout(timer);
        resolve(d);
      });
      runEditorScript(
        stationeryPaginateScript({
          req,
          html: body,
          css,
          contentW: spec.contentW,
          contentH: spec.contentH,
          sheetW: spec.w,
        }),
      );
    });
    if (!result || !Array.isArray(result.pages) || result.pages.length === 0) return null;
    return {
      html: buildStationeryPrintHtml({
        paperId,
        pages: result.pages,
        pageSize: prefs.pageSize,
        title: docTitle,
        fontFamily: docFont.family,
        fontSize: docFont.size,
        pageNumbers: prefs.pageNumbers,
        tint: tintRef.current,
        printReady,
      }),
      ...(printReady
        ? pressPoints(prefs.pageSize)
        : { pointsW: spec.pointsW, pointsH: spec.pointsH }),
      lowRes: Number(result.lowRes) || 0,
    };
  };

  const runExport = async (
    format: ExportFormat,
    mode: "save" | "export",
  ) => {
    setShowMore(false);
    setShowFileOps(false);
    // RTF is Studio-tier.
    if (format === "rtf" && !ent.has("rtf")) {
      setShowPaywall(true);
      return;
    }
    if (format === "printpdf" && !ent.has("print_ready_pdf")) {
      setShowPaywall(true);
      return;
    }
    const formatName = format === "printpdf" ? "PDF" : format.toUpperCase();
    const guardLabel = mode === "save"
      ? t("editor.guards.action.save", { format: formatName })
      : t("editor.guards.action.export", { format: formatName });
    if (!guardExportOrPrint(guardLabel)) return;
    try {
      await flushSave();
      const prebuilt =
        format === "pdf" || format === "html" || format === "printpdf"
          ? await buildStationeryPrint(stripDocLegend(latestHtml.current), title, format === "printpdf")
          : null;
      if (format === "printpdf" && prebuilt && prebuilt.lowRes > 0) {
        // iOS drops an alert shown while the menu is still closing.
        await new Promise((r) => setTimeout(r, 450));
        const n = prebuilt.lowRes;
        const goOn = await new Promise<boolean>((resolve) =>
          Alert.alert(
            n === 1 ? "One picture is below 300 dpi" : `${n} pictures are below 300 dpi`,
            "They may look soft on paper. For the sharpest print, make them smaller on the page or add them again from a larger photo.",
            [
              { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
              { text: "Export anyway", onPress: () => resolve(true) },
            ],
            { cancelable: false },
          ),
        );
        if (!goOn) return;
      }
      const uri = await exportDocument({
        title,
        prebuilt: prebuilt ?? undefined,
        html: stripDocLegend(latestHtml.current),
        fontFamily: docFont.family,
        fontSize: docFont.size,
        format,
        print: {
          pageSize: prefs.pageSize,
          defaultRotation: "portrait",
          pageNumbers: prefs.pageNumbers,
          pageNumLocation: prefs.pageNumLocation,
          margins: prefs.pageSize === "Legal" ? 60 : 40,
        },
      });
      // Record the recent destination so the FileOpsDropdown Recent
      // strip surfaces this one-tap shortcut next time.
      try {
        await recordRecentExport(format as RecentFileFormat, mode);
      } catch {
        // Non-fatal; the toast still fires below.
      }
      // Surface the file path so the writer knows where it landed on
      // this device. We show the file name only — the full URI is
      // long and OS-specific (file:///data/user/0/...).
      const niceName = decodeFileName((uri.split("/").pop() ?? uri).split("?")[0]);
      setToastMsg(
        mode === "save"
          ? t("editor.toasts.saved", { file: niceName })
          : t("editor.toasts.exported", { file: niceName }),
      );
    } catch (e) {
      const msg = e instanceof Error ? e.message : t("editor.alerts.tryAgain");
      Alert.alert(
        mode === "save" ? t("editor.alerts.saveFailed") : t("editor.alerts.exportFailed"),
        msg,
      );
      // Alert.alert is a no-op on web — surface the same message via
      // the toast so the writer isn't left wondering.
      if (Platform.OS === "web") {
        setToastMsg(
          mode === "save"
            ? t("editor.alerts.saveFailedWithMsg", { msg: msg.slice(0, 80) })
            : t("editor.alerts.exportFailedWithMsg", { msg: msg.slice(0, 80) }),
        );
      }
    }
  };

  // The legacy MoreOptionsModal still calls `onExport(format)` from
  // its own rows. Treat those as "export" mode (share-sheet flavoured).
  const onExport = (format: ExportFormat) => runExport(format, "export");

  // "Save as" vs "Export" from the new FileOpsDropdown route through
  // the same `runExport` with distinct `mode` tags. The mode tag is
  // what populates the Recent chip strip.
  const onSaveAsFormat = (format: FileFormat) =>
    runExport(format as ExportFormat, "save");
  const onExportFormat = (format: FileFormat) =>
    runExport(format as ExportFormat, "export");

  const openSnippetComposerGuarded = () => {
    // The composer itself is free; presets inside it are Studio-tier.
    setShowMore(false);
    setShowSnippet(true);
  };

  const openTableGuarded = () => {
    if (!ent.has("tables")) {
      setShowPaywall(true);
      return;
    }
    setShowTableModal(true);
  };

  // ---------- Print / Save As / Insert Image / Delete / Find & Replace ----------

  const sanitiseFileName = (s: string) =>
    (s || "Untitled").replace(/[<>:"/\\|?*]/g, "_").slice(0, 120);

  const onPrint = async () => {
    setShowMore(false);
    if (!guardExportOrPrint("print")) return;
    try {
      await flushSave();
      // Route through renderPrintableHtml so rotation + numbering pills
      // are honoured. Wrap the doc with an optional repeated title
      // header (still requested by prefs.repeatTitle).
      const safeTitle = sanitiseFileName(title);
      const repeatTitle = prefs.repeatTitle && title.trim().length > 0;
      const cleanHtml = stripDocLegend(latestHtml.current || "");
      const bodyHtml = repeatTitle
        ? `<div class="mee-title-header">${safeTitle}</div>${cleanHtml}`
        : cleanHtml;
      const framed = await buildStationeryPrint(bodyHtml, safeTitle);
      if (framed) {
        await Print.printAsync({ html: await withEmbeddedFonts(framed.html), width: framed.pointsW, height: framed.pointsH });
        return;
      }
      const html = renderPrintableHtml({
        html: bodyHtml,
        title: safeTitle,
        fontFamily: docFont.family,
        fontSize: docFont.size,
        pageSize: prefs.pageSize,
        defaultRotation: "portrait",
        pageNumbers: prefs.pageNumbers,
        pageNumLocation: prefs.pageNumLocation,
        margins: prefs.pageSize === "Legal" ? 60 : 40,
      });
      await Print.printAsync({ html: await withEmbeddedFonts(html) });
    } catch (e) {
      Alert.alert(t("editor.alerts.printFailed"), e instanceof Error ? e.message : t("editor.alerts.tryAgain"));
    }
  };

  const openSaveAs = () => {
    setSaveAsTitle(t("editor.alerts.saveAsCopyPrefix", { title }).slice(0, 120));
    setShowMore(false);
    setShowSaveAs(true);
  };

  const duplicateMutation = useMutation({
    mutationFn: (newTitle: string) => api.duplicateDocument(id as string, newTitle),
    onSuccess: async (created) => {
      await qc.invalidateQueries({ queryKey: ["documents"] });
      setShowSaveAs(false);
      router.replace(`/editor/${created.id}`);
    },
    onError: (e: Error) => {
      Alert.alert(t("editor.alerts.saveAsFailed"), e.message || t("editor.alerts.tryAgain"));
    },
  });

  const onSaveAsConfirm = () => {
    const clean = saveAsTitle.trim().slice(0, 120);
    if (!clean) {
      Alert.alert(t("editor.alerts.titleRequired"), t("editor.alerts.titleRequiredBody"));
      return;
    }
    // Save first so the copy has the latest words.
    void flushSave().then((ok) => {
      if (ok) duplicateMutation.mutate(clean);
    });
  };

  const deleteMutation = useMutation({
    mutationFn: () => {
      gone.current = true;
      if (saveTimer.current) clearTimeout(saveTimer.current);
      return api.deleteDocument(id as string);
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["documents"] });
      router.back();
    },
    onError: (e: Error) => {
      gone.current = false;
      Alert.alert(t("editor.alerts.deleteFailed"), e.message || t("editor.alerts.tryAgain"));
    },
  });

  const onDelete = () => {
    setShowMore(false);
    Alert.alert(
      t("editor.alerts.deleteTitle"),
      t("editor.alerts.deleteBody", { title }),
      [
        { text: t("common.cancel"), style: "cancel" },
        { text: t("common.delete"), style: "destructive", onPress: () => deleteMutation.mutate() },
      ],
    );
  };

  // ---------- Import Template / Create Cover / Insert Page Numbers ----------

  const onImportTemplate = async () => {
    setShowMore(false);
    try {
      const pick = await DocumentPicker.getDocumentAsync({
        type: [
          "text/html",
          "application/xhtml+xml",
          "text/plain",
          "text/markdown",
        ],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (pick.canceled || !pick.assets?.[0]) return;
      const asset = pick.assets[0];
      const raw = await new File(asset.uri).text();
      const ext = (asset.name || "").toLowerCase().split(".").pop();
      const html = sanitizeImportedHtml(
        ext === "md" || ext === "markdown"
          ? markdownToHtml(raw)
          : ext === "txt"
            ? plainTextToHtml(raw)
            : raw,
      );
      latestHtml.current = html;
      if (isWeb) webEditorRef.current?.setContentHTML(html);
      else editorRef.current?.setContentHTML?.(html);
      const text = htmlToText(html);
      setWordCount(text.trim() ? text.trim().split(/\s+/).length : 0);
      setCharCount(text.length);
      scheduleSave({ content_html: html, content_text: text });
      Alert.alert(t("editor.alerts.templateImported"), t("editor.alerts.templateImportedBody", { name: asset.name }));
    } catch (e) {
      Alert.alert(
        t("editor.alerts.importFailed"),
        e instanceof Error ? e.message : t("editor.alerts.importFailedBody"),
      );
    }
  };

  const openCreateCover = () => {
    setShowMore(false);
    setCoverTitle(title === "Untitled document" ? "" : title);
    setCoverSubtitle("");
    setCoverAuthor("");
    setShowCover(true);
  };

  const buildCoverHtml = (coverT: string, sub: string, author: string): string => {
    const esc = (s: string) =>
      s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    return `
<section style="min-height:90vh;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:64px 48px;page-break-after:always;">
  <h1 style="font-size:2.4em;letter-spacing:-0.5px;margin:0 0 12px 0;">${esc(coverT)}</h1>
  ${sub ? `<p style="font-size:1.15em;color:#4D4B46;margin:0 0 40px 0;font-style:italic;">${esc(sub)}</p>` : ""}
  ${author ? `<p style="font-size:0.95em;color:#4D4B46;margin-top:auto;letter-spacing:2px;text-transform:uppercase;">${esc(author)}</p>` : ""}
</section>
<div style="page-break-before:always;"></div>
`;
  };

  const onCoverConfirm = () => {
    if (!coverTitle.trim()) {
      Alert.alert(t("editor.alerts.coverTitleRequired"), t("editor.alerts.coverTitleRequiredBody"));
      return;
    }
    const coverHtml = buildCoverHtml(coverTitle, coverSubtitle, coverAuthor);
    const next = coverHtml + (latestHtml.current || "");
    latestHtml.current = next;
    if (isWeb) webEditorRef.current?.setContentHTML(next);
    else editorRef.current?.setContentHTML?.(next);
    const text = htmlToText(next);
    setWordCount(text.trim() ? text.trim().split(/\s+/).length : 0);
    setCharCount(text.length);
    scheduleSave({ content_html: next, content_text: text });
    setShowCover(false);
    Alert.alert(t("editor.alerts.coverAdded"), t("editor.alerts.coverAddedBody"));
  };

  const findMatchCount = useMemo(() => {
    return countInHtml(latestHtml.current, findText, { caseSensitive: findCaseSensitive });
  }, [findText, findCaseSensitive, htmlSnapshot]); // eslint-disable-line react-hooks/exhaustive-deps

  const onReplaceAll = () => {
    if (!findText) return;
    const { html: nextHtml, count } = replaceInHtml(latestHtml.current, findText, replaceText, {
      caseSensitive: findCaseSensitive,
    });
    if (count === 0) {
      Alert.alert(t("editor.alerts.nothingToReplace"), t("editor.alerts.nothingToReplaceBody"));
      return;
    }
    latestHtml.current = nextHtml;
    // Push the new content back into the editor.
    if (isWeb) {
      webEditorRef.current?.setContentHTML(nextHtml);
    } else {
      editorRef.current?.setContentHTML?.(nextHtml);
    }
    // Update counts & schedule save.
    const text = htmlToText(nextHtml);
    setWordCount(text.trim() ? text.trim().split(/\s+/).length : 0);
    setCharCount(text.length);
    scheduleSave({ content_html: nextHtml, content_text: text });
    Alert.alert(
      t("editor.alerts.replacedTitle"),
      count === 1
        ? t("editor.alerts.replacedBodyOne", { count })
        : t("editor.alerts.replacedBodyMany", { count }),
    );
  };

  // Apply the reading theme to the WebView editor body via injected CSS.
  const applyReadingTheme = useCallback(
    (theme: ReadingTheme) => {
      const t = READING_THEMES[theme];
      const scaledSize = Math.round(docFont.size * t.scale);
      try {
        editorRef.current?.injectJavascript?.(
          `(() => {
            try {
              var s = document.getElementById('freetype-theme') || document.createElement('style');
              s.id = 'freetype-theme';
              s.textContent = ${JSON.stringify(
                `html, body { background: ${t.bg} !important; } body { color: ${t.text} !important; font-size: ${scaledSize}px !important; line-height: ${prefs.lineSpacing} !important; } h1, h2, h3 { line-height: 1.25 !important; } blockquote { color: ${t.muted} !important; }`,
              )};
              document.head.appendChild(s);
              true;
            } catch (e) { console.log(e); }
          })();`,
        );
        editorRef.current?.injectJavascript?.(
          surfaceVarsScript({
            ink: t.text,
            muted: t.muted,
            paper: t.bg,
            desk: shade(t.bg, theme === "dark" ? -0.35 : -0.045),
            accent: colors.brandPrimary,
            second: SURFACE_SECOND,
            fontSizePx: scaledSize,
            lineHeight: prefs.lineSpacing,
            dark: theme === "dark",
          }),
        );
      } catch {
        // WebView unavailable (web preview) — non-fatal.
      }
    },
    [docFont.size, prefs.lineSpacing, colors.brandPrimary],
  );

  const onPickReadingTheme = async (theme: ReadingTheme) => {
    // Gate Sepia (Studio) and Focus (Plus).
    if (theme === "sepia" && !ent.has("sepia_theme")) {
      setShowThemePicker(false);
      setShowPaywall(true);
      return;
    }
    if (theme === "focus" && !ent.has("focus_theme")) {
      setShowThemePicker(false);
      setShowPaywall(true);
      return;
    }
    setReadingTheme(theme);
    setShowThemePicker(false);
    await storage.setItem(READING_THEME_KEY, theme);
    applyReadingTheme(theme);
  };

  // Re-apply theme when the underlying WebView re-mounts or font size changes.
  useEffect(() => {
    if (!doc) return;
    // Delay so the injected script sees a mounted body.
    const h = setTimeout(() => applyReadingTheme(readingTheme), 400);
    return () => clearTimeout(h);
  }, [doc, readingTheme, docFont.size, prefs.lineSpacing, applyReadingTheme]);

  // ---------- Doc-state legend chip ----------
  // Injects (or updates) a small non-printing badge at the very top
  // of the editor body that summarises how this document is paginated
  // — orientation, page size, page-number style and location. A
  // writer glancing at the top of the doc can see "Portrait · Letter
  // · Numbered 1 2 3 (bottom-centre)" without hunting through menus.
  //
  // The chip is keyed with `data-mee-legend` so we can remove or
  // replace it on prefs change without touching the writer's actual
  // content. It carries `contenteditable="false"` so the caret never
  // lands inside it.
  const applyDocLegend = useCallback(() => {
    if (!doc) return;
    const orientation = readDocOrientation(doc.content_html || "");
    const parts: { label: string; value: string }[] = [
      {
        label: "Orientation",
        value: orientation === "landscape" ? "Landscape" : "Portrait",
      },
      { label: "Page", value: prefs.pageSize },
    ];
    if (prefs.pageNumbers) {
      const where = PAGE_NUM_LOCATION_LABEL[prefs.pageNumLocation] ?? "";
      parts.push({
        label: "Numbered",
        value: `1 2 3 · ${where}`.trim(),
      });
    } else {
      parts.push({ label: "Numbering", value: "Off" });
    }
    const pillsHtml = parts
      .map(
        (p) =>
          `<span class="mee-legend-label">${p.label}</span>` +
          `<span class="mee-legend-pill">${p.value}</span>`,
      )
      .join("");
    const legendHtml =
      `<div class="mee-doc-legend" contenteditable="false">${pillsHtml}</div>`;
    const script = `(() => {
      try {
        // Put the chip inside pell's editable surface so the editor's
        // own height measurement includes it (otherwise the bottom of
        // the document got clipped by the chip's height).
        var body = document.querySelector('.pell-content') || document.body;
        if (!body) return;
        if (!document.getElementById('mee-legend-css')) {
          var st = document.createElement('style');
          st.id = 'mee-legend-css';
          st.textContent = ${JSON.stringify(LEGEND_CSS)};
          document.head.appendChild(st);
        }
        document.querySelectorAll('.mee-doc-legend').forEach(function (o) {
          o.parentNode && o.parentNode.removeChild(o);
        });
        var tmp = document.createElement('div');
        tmp.innerHTML = ${JSON.stringify(legendHtml)};
        var chip = tmp.firstChild;
        if (chip) body.insertBefore(chip, body.firstChild);
      } catch (e) { /* non-fatal */ }
      true;
    })();`;
    try {
      editorRef.current?.injectJavascript?.(script);
    } catch {
      /* web preview — handled by useEffect below */
    }
  }, [doc, prefs.pageSize, prefs.pageNumbers, prefs.pageNumLocation]);

  // Keep the legend in sync with the doc load and any pref changes.
  useEffect(() => {
    if (!doc) return;
    const h = setTimeout(applyDocLegend, 450);
    return () => clearTimeout(h);
  }, [doc, applyDocLegend]);

  // Inserts a real DOM sibling "— page break —" marker after every
  // element with page-break-after:always in its inline style, AND
  // auto-paginates long bodies by inserting markers every "page worth"
  // of pixels (based on the writer's chosen page size). Delegates to
  // the editor-paginator module for the DOM-walking algorithm —
  // see /src/lib/editor-paginator for the full logic including
  // Publisher V5 section/header/footnote/density handling.
  const applyPageBreakMarkers = useCallback(() => {
    if (!doc) return;
    const pageHeight = PAGE_HEIGHT_FOR_SIZE[prefs.pageSize] ?? 912;
    const pageWidth = PAGE_WIDTH_FOR_SIZE[prefs.pageSize] ?? 816;
    const script = buildPaginatorScript({
      pageHeight,
      pageWidth,
      widthLock: prefs.pageWidthLock,
    });
    try {
      editorRef.current?.injectJavascript?.(script);
    } catch { /* non-fatal */ }
  }, [doc, prefs.pageSize, prefs.pageWidthLock]);

  // Cross-platform helper: inject a JS snippet into whichever editor
  // is mounted. The native pell WebView exposes `injectJavascript`
  // while our web contentEditable wrapper exposes `runScript`. All
  // the eScribe / paginator / tap-bridge consumers go through this
  // so behavior stays identical across platforms.
  const injectEditorScript = useCallback(
    (script: string) => {
      try {
        if (isWeb) webEditorRef.current?.runScript?.(script);
        else editorRef.current?.injectJavascript?.(script);
      } catch {
        /* non-fatal */
      }
    },
    [isWeb],
  );

  // Remove the active running-header pill from the WebView DOM in a
  // single pass. Falls back to a no-op when the pill has already
  // vanished (writer edited it away while the chip was still showing).
  const clearActiveHeader = useCallback(
    (pillId: string) => {
      const script = `(() => {
        try {
          var el = document.querySelector('[data-mee-pill-id="${pillId}"]');
          if (el && el.parentNode) el.parentNode.removeChild(el);
          (document.querySelector('.pell-content') || document.body).dispatchEvent(new Event('input', { bubbles: true }));
        } catch (e) {}
        true;
      })();`;
      injectEditorScript(script);
      setTimeout(() => applyPageBreakMarkers(), 160);
    },
    [injectEditorScript, applyPageBreakMarkers],
  );

  // Insert a Section pill + fresh H1 in one tap. Section numbering
  // style is inherited from the latest section pill in the doc so a
  // "body" writer keeps decimal numbering; a "front matter" writer
  // keeps roman. Falls back to decimal for empty docs.
  const handleInsertNewChapter = useCallback(() => {
    const numMatch = Array.from(
      htmlSnapshot.matchAll(/data-mee-numbering="([^"]+)"/gi),
    ).pop();
    const numbering = (numMatch?.[1] ?? "1") as
      | "1"
      | "i"
      | "I"
      | "a"
      | "A";
    const h1s = htmlSnapshot.match(/<h1\b/gi)?.length ?? 0;
    const chapterTitle = `Chapter ${h1s + 1}`;
    const sectionHtml =
      `<p>${renderSectionMarker({
        numbering,
        reset: false,
        title: chapterTitle,
      })}</p>` +
      `<h1>${chapterTitle}</h1>` +
      `<p><br></p>`;
    insertHtmlAtCaret(sectionHtml);
    setTimeout(() => applyPageBreakMarkers(), 160);
  }, [htmlSnapshot, insertHtmlAtCaret, applyPageBreakMarkers]);

  useEffect(() => {
    if (!doc) return;
    const h = setTimeout(applyPageBreakMarkers, 500);
    return () => clearTimeout(h);
  }, [doc, applyPageBreakMarkers]);

  // Latch the paginator into a ref so scheduleSave (declared earlier
  // in the component body) can trigger it after each autosave.
  useEffect(() => {
    repaginateRef.current = () => {
      applyPageBreakMarkers();
      setTimeout(() => {
        try {
          editorRef.current?.injectJavascript?.(LAYOUT_PROBE_SCRIPT);
        } catch {}
      }, 350);
    };
  }, [applyPageBreakMarkers]);

  // First layout probe once the doc and paginator have settled.
  useEffect(() => {
    if (!doc || isWeb) return;
    const h = setTimeout(() => {
      try {
        editorRef.current?.injectJavascript?.(LAYOUT_PROBE_SCRIPT);
      } catch {}
    }, 1100);
    return () => clearTimeout(h);
  }, [doc, isWeb]);

  // Messages posted from inside the editor WebView.
  const onEditorMessage = useCallback(
    (msg: { type?: string; data?: any }) => {
      if (!msg?.type) return;
      if (msg.type === "MEE_DOC_STYLE") {
        const size = Number(msg.data?.size);
        onDocStyle({
          family: typeof msg.data?.family === "string" ? msg.data.family : undefined,
          size: size > 0 ? size : undefined,
        });
        return;
      }
      if (msg.type === "MEE_SHEET_SIZES") {
        const id = String(msg.data?.id ?? "");
        const keys: string[] = Array.isArray(msg.data?.keys) ? msg.data.keys : [];
        if (!id || id !== stationeryRef.current || keys.length === 0) return;
        const map: Record<string, string> = {};
        for (const k of keys.slice(0, 40)) {
          const m = /^(\d+)x(\d+)$/.exec(k);
          if (!m) continue;
          const w = Math.max(40, Number(m[1]));
          const h = Math.max(40, Number(m[2]));
          map[k] = stationeryDataUrl(id, w, h, tintRef.current);
        }
        try {
          editorRef.current?.injectJavascript?.(
            `window.__meeSheetArt && window.__meeSheetArt(${JSON.stringify(id)}, ${JSON.stringify(map)}); true;`,
          );
        } catch {}
        return;
      }
      if (msg.type === "MEE_ST_PAGES") {
        const req = String(msg.data?.req ?? "");
        const done = pageWaiters.current.get(req);
        if (done) {
          pageWaiters.current.delete(req);
          done(msg.data);
        }
        return;
      }
      if (msg.type === "MEE_CARET") {
        const top = Number(msg.data?.top ?? -1);
        const bottom = Number(msg.data?.bottom ?? -1);
        caretRef.current = top >= 0 ? { top, bottom } : null;
        setPageFocused(top >= 0);
        setCaretInTable(!!msg.data?.inTable);
        keepCaretVisibleRef.current?.();
        return;
      }
      if (msg.type === "MEE_REMOVE_COVER") {
        const index = Number(msg.data?.index ?? -1);
        const kind = String(msg.data?.kind ?? "cover page");
        if (index < 0) return;
        Alert.alert(
          kind === "paper" ? "Remove this paper?" : "Remove the cover page?",
          "The rest of your document stays as it is. You can undo with the undo button.",
          [
            { text: "Keep it", style: "cancel" },
            {
              text: "Remove",
              style: "destructive",
              onPress: () => {
                try {
                  editorRef.current?.injectJavascript?.(
                    `window.__meeRemoveCover && window.__meeRemoveCover(${index}); true;`,
                  );
                } catch {}
              },
            },
          ],
        );
        return;
      }
      if (msg.type === "MEE_SCROLL_TO") {
        const y = Number(msg.data?.y ?? 0);
        const target = Math.max(0, paperYRef.current + y * pageScaleRef.current - 90);
        (scrollRef.current as any)?.scrollTo?.({ y: target, animated: true });
      } else if (msg.type === "MEE_LAYOUT") {
        const top = paperYRef.current;
        const hs = Array.isArray(msg.data?.h) ? msg.data.h : [];
        const ps = Array.isArray(msg.data?.p) ? msg.data.p : [];
        setRailHeadings(
          hs.map((h: any) => ({ y: top + Number(h.y) * pageScaleRef.current, level: Number(h.l) || 1, text: String(h.t ?? "") })),
        );
        setRailPages(ps.map((y: any) => top + Number(y) * pageScaleRef.current));
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // Keep the line being typed comfortably above the keyboard (and
  // below the top bar). The page is a WebView that can't scroll itself,
  // so the outer ScrollView follows the caret: when it drifts into the
  // bottom quarter of what's visible, glide it back up to about 60%.
  const keepCaretVisible = useCallback(
    (force?: boolean) => {
      const caret = caretRef.current;
      const vh = viewportHRef.current;
      if (!caret || !vh || isWeb) return;
      if (!keyboardVisibleRef.current && !force) return;
      // 14 = the paper card's top padding above the WebView.
      const base = paperYRef.current + 14;
      const s = pageScaleRef.current;
      const top = base + caret.top * s;
      const bottom = base + caret.bottom * s;
      const viewTop = scrollY.value;
      const viewBottom = viewTop + vh;
      let target: number | null = null;
      if (bottom > viewBottom - Math.max(56, vh * 0.22)) {
        target = bottom - vh * 0.6;
      } else if (top < viewTop + 24) {
        target = top - Math.min(140, vh * 0.25);
      }
      if (target === null) return;
      (scrollRef.current as any)?.scrollTo?.({ y: Math.max(0, target), animated: true });
    },
    [isWeb, scrollRef, scrollY],
  );
  useEffect(() => {
    keepCaretVisibleRef.current = keepCaretVisible;
  }, [keepCaretVisible]);

  const runTableOp = useCallback(
    (op: TableOp) => {
      try {
        editorRef.current?.injectJavascript?.(
          `window.__meeTable && window.__meeTable(${JSON.stringify(op)}); true;`,
        );
      } catch {}
    },
    [],
  );

  // ---------- Per-doc density override ----------
  // Switches this document's density between Compact / Comfortable /
  // Roomy by rescaling every font-size in the current HTML at the
  // RATIO of the new scale to the current scale. That way repeated
  // toggles compose cleanly instead of compounding: comfortable (1.0)
  // → roomy (1.1) → compact (0.9) ends at 0.9× the original, not at
  // 0.9 × 1.1 × 1.0 = 0.99×.
  const handleDensityChange = useCallback(
    (next: Density) => {
      if (next === prefs.density) return;
      const currentScale = DENSITY_SCALE[prefs.density] ?? 1;
      const nextScale = DENSITY_SCALE[next] ?? 1;
      const ratio = nextScale / currentScale;
      // Persist the new density choice for future doc creations too.
      prefs.setDensity(next);
      if (ratio === 1 || !latestHtml.current) return;
      const rescaled = scaleHtmlFontSizes(latestHtml.current, ratio);
      latestHtml.current = rescaled;
      if (isWeb) webEditorRef.current?.setContentHTML?.(rescaled);
      else editorRef.current?.setContentHTML?.(rescaled);
      const plain = htmlToText(rescaled);
      setCharCount(plain.length);
      setWordCount(plain.trim() ? plain.trim().split(/\s+/).length : 0);
      scheduleSave({ content_html: rescaled, content_text: plain });
      // Nudge the reading theme + legend after the HTML swap so the
      // injected styles still apply on the fresh DOM.
      setTimeout(() => {
        applyReadingTheme(readingTheme);
        applyDocLegend();
        applyPageBreakMarkers();
      }, 250);
    },
    [prefs, isWeb, scheduleSave, applyReadingTheme, readingTheme, applyDocLegend, applyPageBreakMarkers],
  );

  // ---------- Markdown / plain-text import ----------
  const handleImportText = () => {
    const text = importText;
    if (!text.trim()) {
      setShowImport(false);
      return;
    }
    const html = sanitizeImportedHtml(
      looksLikeMarkdown(text) ? markdownToHtml(text) : plainTextToHtml(text),
    );
    // Append at end, or replace empty document.
    const combined = latestHtml.current && latestHtml.current.replace(/<p><br?\/?><\/p>/gi, "").trim()
      ? `${latestHtml.current}<hr/>${html}`
      : html;
    latestHtml.current = combined;
    if (isWeb) webEditorRef.current?.setContentHTML(combined);
    else editorRef.current?.setContentHTML(combined);
    setImportText("");
    setShowImport(false);
    const plain = htmlToText(combined);
    setCharCount(plain.length);
    setWordCount(plain.trim() ? plain.trim().split(/\s+/).length : 0);
    scheduleSave({ content_html: combined, content_text: plain });
    // Re-apply theme on freshly injected content.
    setTimeout(() => applyReadingTheme(readingTheme), 250);
  };

  const openFilePicker = async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ["text/plain", "text/markdown", "text/*", "application/octet-stream"],
        multiple: false,
        copyToCacheDirectory: true,
      });
      if (result.canceled) return;
      const asset = result.assets?.[0];
      if (!asset?.uri) return;
      const content = await new File(asset.uri).text();
      setImportText(content);
    } catch (e) {
      Alert.alert(t("editor.alerts.importFailed"), e instanceof Error ? e.message : t("editor.alerts.couldNotOpenFile"));
    }
  };

  // ---------- Snippet share ----------
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const openSnippetComposer = openSnippetComposerGuarded;

  // ---------- Insert Table ----------
  const insertTable = (rows: number, cols: number) => {
    setShowTableModal(false);
    const r = Math.max(1, Math.min(rows, 8));
    const c = Math.max(1, Math.min(cols, 6));
    // Inline borders/tint stay so exports and prints keep the grid;
    // the editor's own stylesheet handles fit and spacing on screen.
    const cell = (tag: "th" | "td", content: string) =>
      tag === "th"
        ? `<th style="border:1px solid #D6D0C4;padding:6px 8px;background:#F2EEE7;text-align:left;">${content}</th>`
        : `<td style="border:1px solid #D6D0C4;padding:6px 8px;">${content}</td>`;
    let html = `<table style="border-collapse:collapse;width:100%;margin:8px 0;"><thead><tr>`;
    for (let j = 0; j < c; j++) html += cell("th", `Column ${j + 1}`);
    html += `</tr></thead><tbody>`;
    for (let i = 0; i < r - 1; i++) {
      html += "<tr>";
      for (let j = 0; j < c; j++) html += cell("td", "&nbsp;");
      html += "</tr>";
    }
    html += `</tbody></table><p><br/></p>`;
    if (isWeb) {
      webEditorRef.current?.insertHTML(html);
      // After insertion the DOM change fires onInput so state syncs naturally.
    } else {
      try {
        (editorRef.current as any)?.insertHTML?.(html);
      } catch {}
    }
    // Update local state
    setTimeout(() => {
      const nextHtml = latestHtml.current + (latestHtml.current.includes("<table") ? "" : html);
      // Trust the editor to emit onChange with authoritative HTML.
      const plain = htmlToText(nextHtml);
      setCharCount(plain.length);
      setWordCount(plain.trim() ? plain.trim().split(/\s+/).length : 0);
    }, 300);
  };

  // The page's stylesheet. It goes to pell as `cssText` (a real
  // top-level <style>): `contentCSSText` is pasted inside a
  // `.pell-content { }` block, where body/@import rules never applied.
  // Theme colours and sizes arrive later as CSS variables
  // (applyReadingTheme); the font via applyFontToSurface.
  const surfaceCss = WRITING_SURFACE_CSS + PAGINATOR_CSS;

  // Memoised toggle list for the More menu (VIEW section). Declared BEFORE
  // the early-return below so React's hook-order stays stable between the
  // loading render and the loaded render.
  const moreToggles = useMemo<readonly MoreOptionsToggle[]>(
    () => [
      { key: "word", label: t("editor.moreMenu.wordCount"), hint: t("editor.moreMenu.wordCountHint"), value: showWordCount, set: setShowWordCount },
      { key: "toolbar", label: t("editor.moreMenu.toolbar"), hint: t("editor.moreMenu.toolbarHint"), value: showToolbar, set: setShowToolbar },
      { key: "font", label: t("editor.moreMenu.fontPill"), hint: t("editor.moreMenu.fontPillHint"), value: showFontSelectorPill, set: setShowFontSelectorPill },
      { key: "guides", label: t("editor.moreMenu.guides"), hint: t("editor.moreMenu.guidesHint"), value: showGuides, set: setShowGuides },
    ],
    [t, showWordCount, showToolbar, showFontSelectorPill, showGuides],
  );

  // Translated "Saved · Xs ago" label — the hook owns the 5s timer
  // so the parent doesn't have to re-render the whole component.
  // MUST sit before the loading early-return so React's hook order
  // stays consistent across renders.
  const savedLabel = useSaveStatusLabel({ saving, lastSavedAt, t });
  const outlineCount = useMemo(
    () =>
      (htmlSnapshot.match(/<h[123]\b/gi)?.length ?? 0) +
      (htmlSnapshot.match(/data-mee-cmd="section"/gi)?.length ?? 0),
    [htmlSnapshot],
  );

  if (isLoading || !doc) {
    return (
      <View style={[styles.container, styles.centered]}>
        <ActivityIndicator color={colors.brandPrimary} />
      </View>
    );
  }

  // Title validation — flag OS-reserved characters that break file export.
  const { invalidChars: titleInvalidChars, tooLong: titleTooLong } =
    describeTitleValidation(title);

  // The page itself: a soft "sheet of paper" card floating on a desk
  // tinted to match the reading theme.
  const themeSpec = READING_THEMES[readingTheme];
  const deskColor = shade(themeSpec.bg, readingTheme === "dark" ? -0.35 : -0.045);
  const renderPaper = () => (
            <GestureDetector gesture={pinchGesture}>
              <Animated.View
                style={[
                  styles.editorPaper,
                  !isWeb && [
                    styles.paperCard,
                    {
                      backgroundColor: stationeryId
                        ? readingTheme === "dark" ? "#2B2825" : "#E4DFD6"
                        : themeSpec.bg,
                    },
                  ],
                  paperAnimatedStyle,
                ]}
                onLayout={(e) => {
                  paperYRef.current = e.nativeEvent.layout.y;
                }}
                testID="editor-paper"
                collapsable={false}
              >
                {showGuides ? (
                  <>
                    <View style={styles.marginGuideLeft} />
                    <View style={styles.marginGuideRight} />
                  </>
                ) : null}
                {isWeb ? (
                  <>
                    <View style={styles.webNotice} testID="editor-web-notice">
                      <Feather name="smartphone" size={12} color={colors.brandPrimary} />
                      <Text style={styles.webNoticeText}>
                        {t("editor.webNotice")}
                      </Text>
                    </View>
                    <WebEditor
                      ref={webEditorRef}
                      initialContentHTML={doc.content_html || ""}
                      onChange={onEditorChange}
                      fontFamily={docFont.family}
                      fontSize={Math.round(docFont.size * READING_THEMES[readingTheme].scale)}
                      bg={READING_THEMES[readingTheme].bg}
                      text={READING_THEMES[readingTheme].text}
                      placeholder={t("editor.placeholderStartWriting")}
                    />
                  </>
                ) : (
                  <RichEditor
                    ref={editorRef}
                    initialContentHTML={doc.content_html || ""}
                    onChange={onEditorChange}
                    placeholder={t("editor.placeholderStartWriting")}
                    // IMPORTANT: useContainer MUST be true so pell-rich-editor
                    // auto-grows its WebView height as content expands. With
                    // useContainer=false the WebView stays clamped to
                    // `initialHeight` forever (480 px) because the library
                    // only runs `setState({height})` when useContainer is
                    // true — long docs on a tablet appeared cut off below
                    // the first page. See
                    // node_modules/react-native-pell-rich-editor/src/RichEditor.js:229.
                    useContainer={true}
                    initialHeight={480}
                    onMessage={onEditorMessage}
                    editorInitializedCallback={() => {
                      // Install the long-press "delete row / column" affordance
                      // once the editor's WebView is fully mounted. Idempotent, so
                      // rebinding on hot-reload is safe.
                      try {
                        editorRef.current?.injectJavascript?.(tableCellDeleteScript);
                      } catch {}
                      // Install the eScribe pill tap-to-edit bridge so
                      // writers can tap any pill to re-open its editor.
                      try {
                        editorRef.current?.injectJavascript?.(TAP_BRIDGE_SCRIPT);
                      } catch {}
                      try {
                        editorRef.current?.injectJavascript?.(HEIGHT_WATCH_SCRIPT);
                      } catch {}
                      try {
                        editorRef.current?.injectJavascript?.(SURFACE_SCRIPT);
                      } catch {}
                      try {
                        editorRef.current?.injectJavascript?.(STATIONERY_SCRIPT);
                      } catch {}
                      applyReadingTheme(readingTheme);
                      pushStationery();
                    }}
                    editorStyle={{
                      backgroundColor: themeSpec.bg,
                      color: themeSpec.text,
                      placeholderColor: themeSpec.muted,
                      caretColor: colors.brandPrimary,
                      cssText: surfaceCss,
                    }}
                    // Real paragraphs (not bare <div>s) so spacing,
                    // export and headings behave; phone-keyboard
                    // comforts a writing app needs.
                    defaultParagraphSeparator="p"
                    autoCapitalize="sentences"
                    autoCorrect={true}
                    style={styles.richEditor}
                  />
                )}
              </Animated.View>
            </GestureDetector>
  );

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: appBg,
          paddingTop: insets.top,
          // Landscape notch / rounded corners.
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      ]}
    >
      {/* Transient toast — surfaces the file path after Save-as / Export. */}
      <Toast
        message={toastMsg}
        onDismiss={() => setToastMsg(null)}
        topInset={insets.top}
      />
      {/* Header: tapping any empty part of it also closes the keyboard.
          Folds away while writing on a phone held sideways. */}
      {compactLandscape && keyboardVisible && pageFocused ? null : (
      <Animated.View entering={FadeIn.duration(180)}>
      <Pressable onPress={dismissKeyboard} accessible={false}>
        <EditorTopBar
          title={title}
          onTitleChange={onTitleChange}
          readingTheme={readingTheme}
          onBack={() => router.back()}
          onOpenThemePicker={() => openAfterKeyboard(() => setShowThemePicker(true))}
          onOpenFileOps={() => openAfterKeyboard(() => setShowFileOps(true))}
          wordCount={wordCount}
          showWordCount={showWordCount}
          savedLabel={savedLabel}
          saving={saving}
          titleNote={
            titleTooLong
              ? "Title is long, it'll be shortened on export"
              : titleInvalidChars
                ? `${titleInvalidChars.join(" ")} becomes _ on export`
                : null
          }
        />
        {!READING_THEMES[readingTheme].hideChrome ? (
          <EditorSubBar
            fontFamily={fontFamily}
            showFontSelectorPill={showFontSelectorPill}
            outlineCount={outlineCount}
            activeHeader={activeHeader}
            pageRotation={!!prefs.pageRotation}
            pageNumbers={!!prefs.pageNumbers}
            onOpenFontPicker={() => openAfterKeyboard(() => setShowFontPicker(true))}
            onOpenOutline={() => openAfterKeyboard(() => setShowOutline(true))}
            onOpenPublisherTools={() => openAfterKeyboard(() => setShowPublisherTools(true))}
            onInsertNewChapter={handleInsertNewChapter}
            onClearActiveHeader={clearActiveHeader}
            onOpenRotationMenu={() => openAfterKeyboard(() => setShowRotationMenu(true))}
            onOpenNumberingMenu={() => openAfterKeyboard(() => setShowNumberingMenu(true))}
          />
        ) : null}
      </Pressable>
      </Animated.View>
      )}

      {showFindReplace && !READING_THEMES[readingTheme].hideChrome ? (
        <View style={styles.findBar} testID="editor-find-bar">
          <TextInput
            value={findText}
            onChangeText={setFindText}
            placeholder={t("editor.find.findPlaceholder")}
            placeholderTextColor={colors.muted}
            style={styles.findInput}
            autoCorrect={false}
            testID="editor-find-input"
          />
          <TextInput
            value={replaceText}
            onChangeText={setReplaceText}
            placeholder={t("editor.find.replacePlaceholder")}
            placeholderTextColor={colors.muted}
            style={styles.findInput}
            autoCorrect={false}
            testID="editor-replace-input"
          />
          <TouchableOpacity
            style={styles.findCase}
            onPress={() => setFindCaseSensitive((v) => !v)}
            hitSlop={8}
            testID="editor-find-case"
          >
            <Feather
              name={findCaseSensitive ? "check-square" : "square"}
              size={13}
              color={colors.onSurfaceSecondary}
            />
            <Text style={styles.findCaseText}>Aa</Text>
          </TouchableOpacity>
          <Text style={styles.findCount} testID="editor-find-count">
            {findText
              ? findMatchCount === 1
                ? t("editor.find.matchSingle", { count: findMatchCount })
                : t("editor.find.matchMany", { count: findMatchCount })
              : ""}
          </Text>
          <TouchableOpacity style={styles.findBtn} onPress={onReplaceAll} testID="editor-find-replace-all">
            <Text style={styles.findBtnText}>{t("editor.find.replaceAll")}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setShowFindReplace(false)} hitSlop={10} testID="editor-find-close">
            <Feather name="x" size={16} color={colors.muted} />
          </TouchableOpacity>
        </View>
      ) : null}

      <KeyboardAvoidingView
        // Android draws edge to edge (SDK 58), so the window no longer
        // shrinks for the keyboard: pad on both platforms.
        behavior="padding"
        style={{ flex: 1 }}
        keyboardVerticalOffset={0}
      >
        <PlannerControls
          html={latestHtml.current}
          baseTitle={title}
          onOpenComposer={(tab) => {
            setComposerTab(tab);
            setComposerVisible(true);
          }}
          onSetHtml={(next) => {
            latestHtml.current = next;
            if (isWeb) webEditorRef.current?.setContentHTML(next);
            else editorRef.current?.setContentHTML(next);
            const text = htmlToText(next);
            scheduleSave({ content_html: next, content_text: text });
          }}
          onRecreateForwards={async (copies) => {
            try {
              const created = [];
              for (const c of copies) {
                const d = await api.createDocument({
                  title: c.title,
                  content_html: c.html,
                  content_text: htmlToText(c.html),
                  font_family: prefs.fontFamily,
                  font_size: prefs.fontSize,
                });
                created.push(d);
              }
              await qc.invalidateQueries({ queryKey: ["documents"] });
              const createdLabel = created.length === 1
                ? t("editor.alerts.plannersCreatedOne", { count: created.length })
                : t("editor.alerts.plannersCreatedMany", { count: created.length });
              Alert.alert(
                createdLabel,
                t("editor.alerts.plannersCreatedBody"),
              );
            } catch (e: any) {
              Alert.alert(
                t("editor.alerts.plannersFailed"),
                e?.message ?? t("editor.alerts.plannersFailedBody"),
              );
            }
          }}
        />
        <PlannerComposerModal
          visible={composerVisible}
          onClose={() => setComposerVisible(false)}
          initialTab={composerTab}
          html={latestHtml.current}
          onInsertText={(text) => {
            // Escape into safe HTML so ampersands / brackets survive.
            const safe = text
              .replace(/&/g, "&amp;")
              .replace(/</g, "&lt;")
              .replace(/>/g, "&gt;");
            insertHtmlAtCaret(safe);
          }}
        />
        <View
          style={{ flex: 1, position: "relative" }}
          onLayout={(e) => {
            viewportHRef.current = e.nativeEvent.layout.height;
            setViewportH(e.nativeEvent.layout.height);
            // The page area shrinks when the keyboard or table bar
            // appears: re-check that the caret is still in view.
            keepCaretVisibleRef.current?.();
          }}
        >
          {isWeb ? (
          <ScrollView
            style={[styles.editorScroll, { backgroundColor: READING_THEMES[readingTheme].bg }]}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.editorScrollContent}
            testID="editor-scroll"
            markers={headingMarkers}
          >
            {renderPaper()}
          </ScrollView>
          ) : (
          <Animated.ScrollView
            ref={scrollRef}
            style={[styles.editorScroll, { backgroundColor: deskColor }]}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            contentContainerStyle={styles.editorScrollContent}
            onScroll={onScrollHandler}
            scrollEventThrottle={16}
            showsVerticalScrollIndicator={false}
            onContentSizeChange={(_w, h) => setContentH(h)}
            testID="editor-scroll"
          >
            {renderPaper()}
            {/* Blank runway under the page: tap it to close the keyboard. */}
            <Pressable
              onPress={dismissKeyboard}
              style={[styles.endZone, { minHeight: Math.max(180, windowH * 0.3) }]}
              testID="editor-end-zone"
              accessibilityLabel="Close keyboard"
            >
              <Text style={[styles.endMark, { color: READING_THEMES[readingTheme].muted }]}>
                ❦
              </Text>
              {keyboardVisible ? (
                <Animated.Text entering={FadeIn} style={[styles.endHint, { color: READING_THEMES[readingTheme].muted }]}>
                  Tap here or swipe down to close the keyboard
                </Animated.Text>
              ) : null}
            </Pressable>
          </Animated.ScrollView>
          )}
          {!isWeb ? (
            <EditorScrollRail
              scrollRef={scrollRef}
              scrollY={scrollY}
              viewportH={viewportH}
              contentH={contentH}
              // A clean rail: no tick lines across it (derek, 16 Dec).
              headings={NO_RAIL_MARKS}
              pageBreaks={NO_RAIL_PAGES}
              ink={READING_THEMES[readingTheme].text}
              accent={mee.orange}
            />
          ) : null}


          {/* Left-rail selection formatter (font + size + import on selected text) */}
          <SelectionFormatter
            currentFamily={fontFamily}
            currentSize={fontSize}
            extraFonts={customFonts.map((f) => f.family)}
            onApplyFamily={applyFamilyToSelection}
            onApplySize={applySizeToSelection}
            onClearSize={clearSelectionSize}
            onImportTemplate={importTemplateAt}
            onImportHtml={importRawHtmlAt}
            onApplyPaperTint={applyPaperTint}
            stationeryId={stationeryId}
            onApplyStationery={applyStationery}
            hasCover={hasCover}
            onRemoveCover={removeCoverPage}
            paperTint={paperTint}
            writing={writingTools}
          />
          <WritingPill tools={writingTools} />

          {/* Zoom indicator — only visible once the paper has been scaled */}
          {pageScale !== 1 ? (
            <TouchableOpacity
              style={styles.zoomPill}
              onPress={resetZoom}
              testID="editor-zoom-reset"
              accessibilityLabel={t("editor.resetZoomAccessibility")}
            >
              <Feather name="maximize-2" size={12} color={colors.onBrandPrimary} />
              <Text style={styles.zoomPillText}>{Math.round(pageScale * 100)}%</Text>
              <Text style={styles.zoomPillHint}>{t("editor.resetZoom")}</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {showToolbar ? (
          isWeb ? (
          <ScrollView
            horizontal={width >= 640}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.webToolbar}
            style={{ flexGrow: 0 }}
            testID="editor-web-toolbar"
          >
            {(
              [
                { cmd: "bold", icon: "bold", label: "B" },
                { cmd: "italic", icon: "italic", label: "I" },
                { cmd: "underline", icon: "underline", label: "U" },
                { cmd: "strikeThrough", icon: "type", label: "S" },
                { cmd: "formatBlock:h1", icon: null, label: "H1" },
                { cmd: "formatBlock:h2", icon: null, label: "H2" },
                { cmd: "formatBlock:h3", icon: null, label: "H3" },
                { cmd: "insertUnorderedList", icon: "list", label: null },
                { cmd: "insertOrderedList", icon: "list", label: null },
                { cmd: "formatBlock:blockquote", icon: "message-square", label: null },
                { cmd: "indent", icon: "chevrons-right", label: null },
                { cmd: "outdent", icon: "chevrons-left", label: null },
                { cmd: "justifyLeft", icon: "align-left", label: null },
                { cmd: "justifyCenter", icon: "align-center", label: null },
                { cmd: "justifyRight", icon: "align-right", label: null },
                { cmd: "table", icon: "grid", label: null },
                { cmd: "undo", icon: "corner-up-left", label: null },
                { cmd: "redo", icon: "corner-up-right", label: null },
              ] as const
            ).map((btn) => (
              <TouchableOpacity
                key={btn.cmd + (btn.label ?? "")}
                style={styles.webToolbarBtn}
                testID={`web-toolbar-${btn.cmd}`}
                onPress={() => {
                  if (btn.cmd === "table") {
                    setShowTableModal(true);
                    return;
                  }
                  if (btn.cmd.startsWith("formatBlock:")) {
                    const tag = btn.cmd.split(":")[1];
                    webEditorRef.current?.command("formatBlock", tag);
                  } else {
                    webEditorRef.current?.command(btn.cmd);
                  }
                }}
              >
                  {btn.label ? (
                    <Text style={styles.webToolbarLabel}>{btn.label}</Text>
                  ) : (
                    <Feather name={btn.icon as any} size={16} color={colors.onSurfaceSecondary} />
                  )}
                  {btn.cmd === "table" && !ent.has("tables") ? (
                    <View style={styles.miniLock}>
                      <Feather name="lock" size={9} color={colors.onSurface} />
                    </View>
                  ) : null}
                </TouchableOpacity>
              ))}
            </ScrollView>
          ) : (
            <EditorFormatDock
              editorRef={editorRef}
              keyboardVisible={keyboardVisible}
              tableActive={caretInTable}
              onTableAction={runTableOp}
              onHideKeyboard={dismissKeyboard}
              onInsertTable={() => openAfterKeyboard(openTableGuarded)}
              tableLocked={!ent.has("tables")}
              bottomInset={insets.bottom}
            />
          )
        ) : null}
      </KeyboardAvoidingView>

      {/* Distraction timer (only in Focus reading theme) */}
      <DistractionTimer
        visible={readingTheme === "focus" && ent.has("distraction_timer")}
        textColor={READING_THEMES[readingTheme].text}
      />

      <TableModal
        visible={showTableModal}
        onClose={() => setShowTableModal(false)}
        onPickSize={insertTable}
        onExtend={extendCurrentTable}
        onDeleteCurrent={deleteCurrentTableRowOrCol}
      />

      <FileOpsDropdown
        visible={showFileOps}
        onClose={() => setShowFileOps(false)}
        topInset={insets.top}
        hasRtf={ent.has("rtf")}
        hasPrintReady={ent.has("print_ready_pdf")}
        onSaveAs={onSaveAsFormat}
        onExport={onExportFormat}
        onPrint={onPrint}
        onMoreTools={() => {
          // Close the FileOps dropdown and queue up More options via
          // the pendingMore state. The useEffect above opens the
          // second modal once the first has truly unmounted — the
          // only reliable way on Android to avoid a silent-fail.
          setPendingMore(true);
          setShowFileOps(false);
        }}
      />

      <MoreOptionsModal
        visible={showMore}
        onClose={() => setShowMore(false)}
        toggles={moreToggles}
        density={prefs.density}
        onDensityChange={handleDensityChange}
        onPublisherTools={() => {
          setShowMore(false);
          // Give the sheet a tick to unmount before mounting the next
          // modal — same race workaround we use for MoreOptions.
          setTimeout(() => setShowPublisherTools(true), 180);
        }}
        onInsertPageBreak={() => {
          setShowMore(false);
          // Insert an empty div with page-break-after at the current
          // caret. The paginator will pick it up (Pass 1 explicit
          // breaks) and the print engine honours it for real paper too.
          const html =
            '<div style="page-break-after:always;border-top:1px dashed #C7BFAE;margin:1em 0;"></div><p><br/></p>';
          try {
            if (isWeb) webEditorRef.current?.insertHTML?.(html);
            else editorRef.current?.insertHTML?.(html);
          } catch { /* non-fatal */ }
          // Re-run the paginator so the new break shows immediately
          // instead of waiting for the next autosave tick.
          setTimeout(() => applyPageBreakMarkers(), 120);
        }}
        hasFindReplace={ent.has("snippet_presets")}
        hasUserTemplates={ent.has("user_templates")}
        hasDocxImport={ent.has("docx_import")}
        hasPrintReady={ent.has("print_ready_pdf")}
        hasHandwritingRaw={ent.has("handwriting_raw")}
        hasHandwritingPolished={ent.has("handwriting")}
        onFindReplace={() => {
          if (!ent.has("snippet_presets")) {
            setShowMore(false);
            setShowPaywall(true);
            return;
          }
          setShowMore(false);
          setShowFindReplace(true);
        }}
        onSpellcheck={() => {
          setShowMore(false);
          setShowSpellcheck(true);
        }}
        onInsertLogo={photoInsert.pickAndInsertLogo}
        onHandwriting={() => {
          if (!ent.has("handwriting_raw")) {
            setShowMore(false);
            setShowPaywall(true);
            return;
          }
          setShowMore(false);
          setShowHandwriting(true);
        }}
        onPrint={onPrint}
        onSaveAs={openSaveAs}
        onInsertImage={photoInsert.pickAndInsertImage}
        onCreateCover={openCreateCover}
        onImportTemplate={onImportTemplate}
        onVersionHistory={() => {
          setShowMore(false);
          setShowVersionHistory(true);
        }}
        onSaveAsTemplate={() => {
          if (!ent.has("user_templates")) {
            setShowMore(false);
            setShowPaywall(true);
            return;
          }
          setShowMore(false);
          setShowSaveAsTemplate(true);
        }}
        onImportAsTemplate={async () => {
          if (!ent.has("user_templates")) {
            setShowMore(false);
            setShowPaywall(true);
            return;
          }
          setShowMore(false);
          const allowDocx = ent.has("docx_import");
          const r = await pickAndParseImportableFile({ allowDocx });
          if (!r.ok) {
            if (r.reason === "cancelled") return;
            if (r.reason === "docx-not-allowed") {
              // Shouldn't happen (we only offer it when allowed), but
              // guard anyway.
              setShowPaywall(true);
              return;
            }
            Alert.alert(
              t("editor.alerts.couldntImport"),
              r.reason === "empty-file"
                ? t("editor.alerts.couldntImportEmpty")
                : r.reason,
            );
            return;
          }
          const words = r.wordCount === 1
            ? t("editor.alerts.importWordsOne", { count: r.wordCount })
            : t("editor.alerts.importWordsMany", { count: r.wordCount });
          const parts = [words];
          if (r.imageCount > 0) {
            parts.push(
              r.imageCount === 1
                ? t("editor.alerts.importImagesOne", { count: r.imageCount })
                : t("editor.alerts.importImagesMany", { count: r.imageCount }),
            );
          }
          if (r.linkCount > 0) {
            parts.push(
              r.linkCount === 1
                ? t("editor.alerts.importLinksOne", { count: r.linkCount })
                : t("editor.alerts.importLinksMany", { count: r.linkCount }),
            );
          }
          const kindLine = r.fromDocx
            ? t("editor.alerts.importKindDocx", { parts: parts.join(" • ") })
            : t("editor.alerts.importKindGeneric", {
                ext: r.originalName.split(".").pop()?.toUpperCase() ?? "TEXT",
                parts: parts.join(" • "),
              });
          Alert.alert(
            t("editor.alerts.importAskTitle", { name: r.name }),
            t("editor.alerts.importAskBody", { kindLine }),
            [
              { text: t("common.cancel"), style: "cancel" },
              {
                text: t("editor.alerts.newDocument"),
                onPress: async () => {
                  try {
                    const doc = await api.createDocument({
                      title: r.name,
                      content_html: r.html,
                      content_text: r.text,
                      font_family: prefs.fontFamily,
                      font_size: prefs.fontSize,
                    });
                    await qc.invalidateQueries({ queryKey: ["documents"] });
                    router.push(`/editor/${doc.id}`);
                  } catch (e: any) {
                    Alert.alert(
                      t("editor.alerts.couldntOpen"),
                      e?.message ?? t("editor.alerts.couldntOpenBody"),
                    );
                  }
                },
              },
              {
                text: t("editor.alerts.saveAsTemplate"),
                onPress: async () => {
                  try {
                    const tpl = await saveDocAsUserTemplate({
                      name: r.name,
                      description: t("editor.alerts.importedFrom", { file: r.originalName }),
                      html: r.html,
                    });
                    Alert.alert(
                      t("editor.alerts.templateSaved"),
                      t("editor.alerts.templateSavedBody", { name: tpl.name }),
                    );
                  } catch (e: any) {
                    Alert.alert(
                      t("editor.alerts.couldntSave"),
                      e?.message ?? t("editor.alerts.couldntSaveBody"),
                    );
                  }
                },
              },
            ],
          );
        }}
        onImportMarkdown={() => {
          setShowMore(false);
          setImportText("");
          setShowImport(true);
        }}
        onShareSnippet={openSnippetComposerGuarded}
        onDelete={onDelete}
        onExport={onExport}
      />

      <CreateCoverModal
        visible={showCover}
        onClose={() => setShowCover(false)}
        onConfirm={onCoverConfirm}
        coverTitle={coverTitle}
        setCoverTitle={setCoverTitle}
        coverSubtitle={coverSubtitle}
        setCoverSubtitle={setCoverSubtitle}
        coverAuthor={coverAuthor}
        setCoverAuthor={setCoverAuthor}
      />

      <SaveAsModal
        visible={showSaveAs}
        onClose={() => setShowSaveAs(false)}
        onConfirm={onSaveAsConfirm}
        isPending={duplicateMutation.isPending}
        saveAsTitle={saveAsTitle}
        setSaveAsTitle={setSaveAsTitle}
      />

      {/* Reading theme picker */}
      <ReadingThemesModal
        visible={showThemePicker}
        onClose={() => setShowThemePicker(false)}
        current={readingTheme}
        onPick={onPickReadingTheme}
        effectiveTier={ent.effectiveTier}
        onLockedTap={() => {
          setShowThemePicker(false);
          setShowPaywall(true);
        }}
      />

      <ImportTextModal
        visible={showImport}
        onClose={() => setShowImport(false)}
        importText={importText}
        setImportText={setImportText}
        onPickFile={openFilePicker}
        onImport={handleImportText}
      />

      {/* Shareable snippet composer */}
      <Modal
        visible={showSnippet}
        transparent
        animationType="slide"
        onRequestClose={() => setShowSnippet(false)}
      >
        <SnippetComposer
          visible={showSnippet}
          initialText={htmlToText(latestHtml.current)}
          fontFamily={docFont.family}
          onClose={() => setShowSnippet(false)}
        />
      </Modal>

      {/* Paywall */}
      <Modal
        visible={showPaywall}
        transparent
        animationType="slide"
        onRequestClose={() => setShowPaywall(false)}
      >
        <Paywall visible={showPaywall} onClose={() => setShowPaywall(false)} />
      </Modal>

      {/* Font picker */}
      <RotationMenu
        visible={showRotationMenu}
        onClose={() => setShowRotationMenu(false)}
        onInsert={insertHtmlAtCaret}
      />
      <NumberingMenu
        visible={showNumberingMenu}
        onClose={() => setShowNumberingMenu(false)}
        onInsert={insertHtmlAtCaret}
      />
      <PublisherToolsModal
        visible={showPublisherTools}
        onClose={() => {
          setShowPublisherTools(false);
          setEditingPill(null);
        }}
        editingPill={editingPill}
        currentHtml={latestHtml.current}
        onInsert={(html, pillId) => {
          if (pillId) {
            // Edit mode — replace the tapped pill in place.
            injectEditorScript(buildReplacePillScript(pillId, html));
          } else {
            insertHtmlAtCaret(html);
          }
          setEditingPill(null);
          // Nudge the paginator so running headers / section resets
          // reflow immediately.
          setTimeout(() => applyPageBreakMarkers(), 180);
        }}
      />
      <FootnotePreviewPopover
        visible={!!fnPreview}
        num={fnPreview?.num ?? ""}
        text={fnPreview?.text ?? ""}
        onClose={() => setFnPreview(null)}
        onEdit={() => {
          if (!fnPreview) return;
          // Switch into full eScribe edit mode for this footnote.
          setEditingPill({
            pillId: fnPreview.pillId,
            cmd: "footnote",
            text: fnPreview.text,
          });
          setFnPreview(null);
          setShowPublisherTools(true);
        }}
        onDelete={() => {
          if (!fnPreview) return;
          const script = `(() => {
            try {
              var el = document.querySelector('[data-mee-pill-id="${fnPreview.pillId}"]');
              if (el && el.parentNode) {
                el.parentNode.removeChild(el);
                (document.querySelector('.pell-content') || document.body).dispatchEvent(new Event('input', { bubbles: true }));
              }
            } catch (e) {}
            true;
          })();`;
          injectEditorScript(script);
          setFnPreview(null);
          setTimeout(() => applyPageBreakMarkers(), 160);
        }}
      />
      <DocOutlinePanel
        visible={showOutline}
        html={htmlSnapshot}
        onClose={() => setShowOutline(false)}
        onJump={(script) => injectEditorScript(script)}
        onAddChapter={handleInsertNewChapter}
        onReorderSections={(newOrder) => {
          // Rebuild the WebView body to match the writer's new section
          // order; the paginator is re-run on the next tick so page
          // break markers follow the new arrangement.
          injectEditorScript(buildReorderSectionsScript(newOrder));
          setTimeout(() => applyPageBreakMarkers(), 220);
        }}
        onRenameSection={(pillId, newTitle) => {
          // Mutate the section pill's data-mee-title (+ visible label)
          // in-place. The paginator reads the new title on its next
          // sweep so chapter autofill and running headers follow
          // without a round-trip through the eScribe modal.
          injectEditorScript(buildRenameSectionScript(pillId, newTitle));
          setTimeout(() => applyPageBreakMarkers(), 180);
        }}
      />

      <SpellcheckModal
        visible={showSpellcheck}
        onClose={() => setShowSpellcheck(false)}
        getHtml={() => latestHtml.current}
        effectiveTier={ent.effectiveTier}
        onLockedTap={() => {
          setShowSpellcheck(false);
          setShowPaywall(true);
        }}
        onReplace={(word, replacement) => {
          const before = latestHtml.current || "";
          const after = replaceInHtml(before, word, replacement, {
            caseSensitive: true,
            wholeWord: true,
          }).html;
          if (after !== before) {
            latestHtml.current = after;
            try {
              if (isWeb) webEditorRef.current?.setContentHTML?.(after);
              else editorRef.current?.setContentHTML?.(after);
            } catch {}
            scheduleSave({ content_html: after, content_text: htmlToText(after) });
          }
        }}
      />

      {photoInsert.overlays}

      <SaveAsTemplateSheet
        visible={showSaveAsTemplate}
        initialName={title || t("editor.newTemplateName")}
        html={latestHtml.current}
        onClose={() => setShowSaveAsTemplate(false)}
      />

      <VersionHistoryModal
        visible={showVersionHistory}
        onClose={() => setShowVersionHistory(false)}
        documentId={id as string}
        beforeRestore={flushSave}
        effectiveTier={ent.effectiveTier}
        onLockedTap={() => {
          setShowVersionHistory(false);
          setShowPaywall(true);
        }}
      />

      <FontPickerModal
        visible={showFontPicker}
        onClose={() => setShowFontPicker(false)}
        currentFamily={fontFamily}
        onPick={onPickFont}
      />

      <HandwritingModal
        visible={showHandwriting}
        onClose={() => setShowHandwriting(false)}
        mode={ent.has("handwriting") ? "polished" : "raw"}
        onConvert={(text) => {
          const html = textToInsertableHtml(text);
          insertHtmlAtCaret(html);
        }}
      />
    </View>
  );
}

