// Slide-in document outline — right-anchored panel listing every
// eScribe section with every H1/H2 inside. Writers can:
//   • Tap a section or heading to jump the editor to that anchor
//   • Tap the section row's caret to collapse / expand its children
//   • Long-press a section row's drag handle to reorder chapters —
//     the editor rebuilds the body in the new order on drop.
//
// Reorder semantics
// -----------------
// A section's "content" is the pill's enclosing block + every block
// up to (but not including) the next section pill's enclosing block.
// The synthetic "Document" bucket (orphan H1/H2 before the first
// section) always stays in position zero and never drags.
//
// Why DraggableFlatList
// ---------------------
// react-native-draggable-flatlist gives us free gesture-handler
// hooks, auto-scrolling and smooth cross-platform drag UX — writing
// an up/down button pair would ship faster but would not survive
// long chapter lists.

import Feather from "@react-native-vector-icons/feather";
import * as Haptics from "expo-haptics";
import { useEffect, useMemo, useState } from "react";
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, {
  Easing,
  FadeIn,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import DraggableFlatList, {
  type RenderItemParams,
} from "react-native-draggable-flatlist";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { accentAlpha, makeStyles, mee, spacing, useTheme } from "@/src/theme";

export interface OutlineEntry {
  kind: "section" | "heading";
  level: number;         // 1–3 for H1–H3, 0 for sections
  text: string;
  pillId?: string;
  headingTag?: "h1" | "h2" | "h3";
  headingIndex?: number;
}

export interface OutlineNode {
  // Stable key so DraggableFlatList can track items across reorders.
  key: string;
  header: OutlineEntry;
  children: OutlineEntry[];
}

/**
 * Builds the outline from the raw editor HTML.
 */
export function buildOutline(html: string): OutlineNode[] {
  if (!html) return [];
  const nodes: OutlineNode[] = [];
  let current: OutlineNode | null = null;
  const counts = { h1: 0, h2: 0, h3: 0 };
  let synthCount = 0;

  const re =
    /<span[^>]*data-mee-cmd="section"[^>]*>[\s\S]*?<\/span>(?:&nbsp;)?|<h([123])[^>]*>([\s\S]*?)<\/h[123]>/gi;

  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    const whole = m[0];
    if (/data-mee-cmd="section"/i.test(whole)) {
      const idMatch = whole.match(/data-mee-pill-id="([^"]+)"/i);
      const titleMatch = whole.match(/data-mee-title="([^"]*)"/i);
      let title = titleMatch ? decode(titleMatch[1]) : "";
      if (!title) {
        const after = html.slice(m.index + m[0].length);
        const stopAt = after.search(/<span[^>]*data-mee-cmd="section"/i);
        const scope = stopAt >= 0 ? after.slice(0, stopAt) : after;
        const hm = scope.match(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/i);
        if (hm) title = clean(hm[1]);
      }
      if (!title) title = "Untitled section";
      const pillId = idMatch?.[1];
      current = {
        key: pillId ?? `section-${nodes.length}`,
        header: {
          kind: "section",
          level: 0,
          text: title,
          pillId,
        },
        children: [],
      };
      nodes.push(current);
    } else {
      const tag = `h${m[1]}` as "h1" | "h2" | "h3";
      counts[tag] += 1;
      const heading: OutlineEntry = {
        kind: "heading",
        level: Number(m[1]),
        text: clean(m[2]),
        headingTag: tag,
        headingIndex: counts[tag] - 1,
      };
      if (!current) {
        synthCount += 1;
        current = {
          key: "__doc__",
          header: { kind: "section", level: 0, text: "Document" },
          children: [],
        };
        nodes.push(current);
      }
      current.children.push(heading);
    }
  }
  // Keep ref for noise-free linter — synthCount reflects orphan
  // heading groups; we currently cap at one but future bucketing may
  // produce more.
  void synthCount;
  return nodes;
}

function decode(s: string): string {
  return s
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function clean(inner: string): string {
  return decode(inner)
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .substring(0, 120);
}

export function buildScrollToEntryScript(entry: OutlineEntry): string {
  if (entry.kind === "section" && entry.pillId) {
    return `(() => {
      try {
        var el = document.querySelector('[data-mee-pill-id="${entry.pillId}"]');
        if (!el) return;
        try { var __r = el.getBoundingClientRect(); if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'MEE_SCROLL_TO', data: { y: __r.top + (window.scrollY || 0) } })); } catch (e2) {}
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        var prev = el.style.boxShadow;
        el.style.transition = 'box-shadow 300ms ease';
        el.style.boxShadow = '0 0 0 3px ${mee.orange}, 0 0 20px ${accentAlpha(0.5)}';
        setTimeout(function(){ el.style.boxShadow = prev || ''; }, 1200);
      } catch (e) {}
      true;
    })();`;
  }
  if (entry.headingTag !== undefined && entry.headingIndex !== undefined) {
    return `(() => {
      try {
        var all = document.querySelectorAll('${entry.headingTag}');
        var el = all[${entry.headingIndex}];
        if (!el) return;
        try { var __r = el.getBoundingClientRect(); if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'MEE_SCROLL_TO', data: { y: __r.top + (window.scrollY || 0) } })); } catch (e2) {}
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        var prev = el.style.outline;
        el.style.transition = 'outline 300ms ease';
        el.style.outline = '2px solid ${mee.orange}';
        el.style.outlineOffset = '4px';
        setTimeout(function(){
          el.style.outline = prev || 'none';
          el.style.outlineOffset = '0';
        }, 1200);
      } catch (e) {}
      true;
    })();`;
  }
  return `true;`;
}

/**
 * Injectable JS that reorders section-content blocks in the editor
 * body to match `newOrder` (an ordered list of pill ids). The
 * pre-section content stays pinned at the top.
 */
export function buildReorderSectionsScript(newOrder: string[]): string {
  const json = JSON.stringify(newOrder);
  return `(() => {
    try {
      var body = document.body;
      if (!body) return;
      // 1. Walk top-level children into groups. Each group starts at
      //    the block that CONTAINS a section pill (or at the body
      //    start for pre-section content).
      var kids = Array.prototype.slice.call(body.children);
      var groups = [];
      var current = { pillId: null, nodes: [] };
      groups.push(current);
      for (var i = 0; i < kids.length; i++) {
        var k = kids[i];
        // Skip view-only paginator nodes — they belong to the group
        // of whatever block they follow, not a separate section.
        if (k.classList && (
          k.classList.contains('mee-page-break-marker') ||
          k.classList.contains('mee-running-header') ||
          k.classList.contains('mee-footnotes') ||
          k.classList.contains('mee-doc-legend')
        )) { current.nodes.push(k); continue; }
        var pill = k.querySelector ? k.querySelector('[data-mee-cmd="section"]') : null;
        if (pill) {
          current = { pillId: pill.getAttribute('data-mee-pill-id'), nodes: [] };
          groups.push(current);
        }
        current.nodes.push(k);
      }
      // 2. Map pillId → group so the reorder can look things up.
      var map = {};
      for (var g = 0; g < groups.length; g++) {
        var id = groups[g].pillId;
        if (id) map[id] = groups[g];
      }
      // 3. Build the new order: the pre-section group first (always),
      //    then each requested pill id in the supplied order. Sections
      //    omitted from the list are appended at the end so edge-case
      //    desyncs never drop content.
      var newOrderList = ${json};
      var seen = {};
      var out = [];
      for (var g2 = 0; g2 < groups.length; g2++) {
        if (groups[g2].pillId === null) out.push(groups[g2]);
      }
      for (var j = 0; j < newOrderList.length; j++) {
        var hit = map[newOrderList[j]];
        if (hit) { out.push(hit); seen[newOrderList[j]] = true; }
      }
      for (var g3 = 0; g3 < groups.length; g3++) {
        if (groups[g3].pillId && !seen[groups[g3].pillId]) out.push(groups[g3]);
      }
      // 4. Replace body children with the reordered set.
      var frag = document.createDocumentFragment();
      out.forEach(function(group){
        group.nodes.forEach(function(n){ frag.appendChild(n); });
      });
      while (body.firstChild) body.removeChild(body.firstChild);
      body.appendChild(frag);
      body.dispatchEvent(new Event('input', { bubbles: true }));
    } catch (e) { /* non-fatal */ }
    true;
  })();`;
}

/**
 * Injectable JS that renames the section pill with `pillId`. Updates
 * both the visible label text AND the `data-mee-title` attribute so
 * the paginator / running-header rules pick up the new chapter name
 * on the next tick. Preserves numbering style and reset flags.
 */
export function buildRenameSectionScript(pillId: string, newTitle: string): string {
  const safeTitle = String(newTitle ?? "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  const safeJs = safeTitle.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  return `(() => {
    try {
      var el = document.querySelector('[data-mee-pill-id="${pillId}"][data-mee-cmd="section"]');
      if (!el) return;
      var newTitle = '${safeJs}';
      if (newTitle) el.setAttribute('data-mee-title', newTitle);
      else el.removeAttribute('data-mee-title');
      // Rebuild the pill's visible label: "§ Section · <title> · Pages <style> · <reset-info>"
      var numbering = el.getAttribute('data-mee-numbering') || '1';
      var reset = el.getAttribute('data-mee-reset') === '1';
      var startAt = el.getAttribute('data-mee-start');
      var styleLabels = { '1': '1, 2, 3…', 'i': 'i, ii, iii…', 'I': 'I, II, III…',
                          'a': 'a, b, c…', 'A': 'A, B, C…' };
      var parts = ['§ Section'];
      if (newTitle) parts.push(newTitle);
      parts.push('Pages ' + (styleLabels[numbering] || styleLabels['1']));
      if (reset) parts.push(startAt ? ('restart at ' + startAt) : 'restart at 1');
      el.textContent = parts.join(' · ');
      var root = document.querySelector('.pell-content') || document.body;
      root.dispatchEvent(new Event('input', { bubbles: true }));
    } catch (e) { /* non-fatal */ }
    true;
  })();`;
}

export interface DocOutlinePanelProps {
  visible: boolean;
  html: string;
  onClose: () => void;
  /** Called to inject a JS snippet into the editor WebView. */
  onJump: (script: string) => void;
  /** Called when the writer reorders sections — list of pill ids. */
  onReorderSections?: (newOrder: string[]) => void;
  /** Called when the writer renames a section inline from the outline. */
  onRenameSection?: (pillId: string, newTitle: string) => void;
  /** Inserts a new chapter at the caret (shown as the panel's main action). */
  onAddChapter?: () => void;
}

const haptic = () => {
  if (Platform.OS === "ios") Haptics.selectionAsync().catch(() => {});
};

/** Rough word count per outline group, from the HTML between markers. */
function wordsBySection(html: string): Map<string, number> {
  const out = new Map<string, number>();
  if (!html) return out;
  const re = /<span[^>]*data-mee-cmd="section"[^>]*data-mee-pill-id="([^"]+)"[^>]*>|<span[^>]*data-mee-pill-id="([^"]+)"[^>]*data-mee-cmd="section"[^>]*>/gi;
  const marks: { id: string; at: number }[] = [{ id: "__doc__", at: 0 }];
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) marks.push({ id: m[1] ?? m[2], at: m.index });
  for (let i = 0; i < marks.length; i++) {
    const chunk = html.slice(marks[i].at, marks[i + 1]?.at ?? html.length);
    const text = chunk.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").trim();
    out.set(marks[i].id, text ? text.split(/\s+/).length : 0);
  }
  return out;
}

export function DocOutlinePanel({
  visible,
  html,
  onClose,
  onJump,
  onReorderSections,
  onRenameSection,
  onAddChapter,
}: DocOutlinePanelProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const panelW = Math.min(380, Math.round(width * 0.88));
  const outline = useMemo(() => buildOutline(html), [html]);
  const words = useMemo(() => wordsBySection(html), [html]);
  const totalHeadings = outline.reduce((n, g) => n + g.children.length, 0);
  const totalSections = outline.filter((g) => g.header.pillId).length;
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [draft, setDraft] = useState("");

  // Drawer motion: slide in from the right with a spring.
  const [mounted, setMounted] = useState(visible);
  const progress = useSharedValue(0);
  useEffect(() => {
    if (visible) {
      setMounted(true);
      progress.value = withSpring(1, { damping: 22, stiffness: 210 });
    } else if (mounted) {
      progress.value = withTiming(0, { duration: 200, easing: Easing.in(Easing.cubic) }, (done) => {
        if (done) runOnJS(setMounted)(false);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);
  const backdropStyle = useAnimatedStyle(() => ({ opacity: progress.value }));
  const panelStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: (1 - progress.value) * (panelW + 30) }],
  }));

  const toggleCollapse = (key: string) => {
    haptic();
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };
  const collapsibleKeys = useMemo(
    () => outline.filter((g) => g.children.length > 0).map((g) => g.key),
    [outline],
  );
  const allCollapsed =
    collapsibleKeys.length > 0 && collapsibleKeys.every((k) => collapsed.has(k));
  const toggleAll = () => {
    haptic();
    setCollapsed(allCollapsed ? new Set() : new Set(collapsibleKeys));
  };

  function jump(entry: OutlineEntry) {
    if (editingKey) return;
    haptic();
    onJump(buildScrollToEntryScript(entry));
    onClose();
  }
  function startRename(group: OutlineNode) {
    haptic();
    setEditingKey(group.key);
    setDraft(group.header.text === "Untitled section" ? "" : group.header.text);
  }
  function commitRename(group: OutlineNode) {
    if (!editingKey || editingKey !== group.key) return;
    if (group.header.pillId) onRenameSection?.(group.header.pillId, draft.trim());
    setEditingKey(null);
    setDraft("");
  }
  function cancelRename() {
    setEditingKey(null);
    setDraft("");
  }

  const docGroup = outline.find((g) => !g.header.pillId);
  const sectionGroups = outline.filter((g) => !!g.header.pillId);

  function onDragEnd({ data }: { data: OutlineNode[] }) {
    const newOrder = data.map((g) => g.header.pillId).filter((id): id is string => !!id);
    onReorderSections?.(newOrder);
  }

  const renderGroup = ({ item, drag, isActive, getIndex }: RenderItemParams<OutlineNode>) => {
    const isCollapsed = collapsed.has(item.key);
    const isSection = !!item.header.pillId;
    const idx = getIndex?.() ?? -1;
    const count = words.get(item.header.pillId ?? "__doc__") ?? 0;
    return (
      <View style={[styles.group, isActive && styles.groupDragging]}>
        <View style={styles.sectionRow}>
          <Pressable
            onPress={() => (isSection ? jump(item.header) : toggleCollapse(item.key))}
            style={({ pressed }) => [styles.section, pressed && { opacity: 0.75 }]}
            testID={`doc-outline-section-${item.key}`}
          >
            <View style={[styles.sectionNum, !isSection && styles.sectionNumDoc]}>
              {isSection ? (
                <Text style={styles.sectionNumText}>{idx + 1}</Text>
              ) : (
                <Feather name="file-text" size={12} color={colors.brandPrimary} />
              )}
            </View>
            {editingKey === item.key ? (
              <TextInput
                value={draft}
                onChangeText={setDraft}
                onSubmitEditing={() => commitRename(item)}
                autoFocus
                returnKeyType="done"
                placeholder="Section title"
                placeholderTextColor={colors.muted}
                style={styles.renameInput}
                testID={`doc-outline-rename-${item.key}`}
              />
            ) : (
              <View style={{ flex: 1 }}>
                <Text style={styles.sectionText} numberOfLines={1}>
                  {item.header.text}
                </Text>
                <Text style={styles.sectionMeta}>
                  {count.toLocaleString()} words
                  {item.children.length ? ` · ${item.children.length} heading${item.children.length === 1 ? "" : "s"}` : ""}
                </Text>
              </View>
            )}
          </Pressable>
          {editingKey === item.key ? (
            <View style={styles.rowActions}>
              <TouchableOpacity onPress={() => commitRename(item)} hitSlop={8} style={styles.iconBtn} testID={`doc-outline-rename-save-${item.key}`}>
                <Feather name="check" size={15} color={colors.brandPrimary} />
              </TouchableOpacity>
              <TouchableOpacity onPress={cancelRename} hitSlop={8} style={styles.iconBtn} testID={`doc-outline-rename-cancel-${item.key}`}>
                <Feather name="x" size={15} color={colors.muted} />
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.rowActions}>
              {isSection && onRenameSection ? (
                <TouchableOpacity onPress={() => startRename(item)} hitSlop={6} style={styles.iconBtn} accessibilityLabel="Rename section" testID={`doc-outline-edit-${item.key}`}>
                  <Feather name="edit-2" size={13} color={colors.muted} />
                </TouchableOpacity>
              ) : null}
              {item.children.length > 0 ? (
                <TouchableOpacity onPress={() => toggleCollapse(item.key)} hitSlop={6} style={styles.iconBtn} testID={`doc-outline-caret-${item.key}`}>
                  <Feather name={isCollapsed ? "chevron-down" : "chevron-up"} size={15} color={colors.onSurfaceSecondary} />
                </TouchableOpacity>
              ) : null}
              {isSection && sectionGroups.length > 1 ? (
                <TouchableOpacity
                  onLongPress={() => {
                    haptic();
                    drag();
                  }}
                  delayLongPress={150}
                  style={styles.iconBtn}
                  testID={`doc-outline-drag-${item.key}`}
                  accessibilityLabel="Hold and drag to reorder this section"
                >
                  <Feather name="menu" size={14} color={colors.muted} />
                </TouchableOpacity>
              ) : null}
            </View>
          )}
        </View>
        {!isCollapsed ? (
          <View style={styles.children}>
            {item.children.map((child, j) => (
              <Pressable
                key={`${item.key}-${j}`}
                onPress={() => jump(child)}
                style={({ pressed }) => [
                  styles.child,
                  { paddingLeft: 14 + (child.level - 1) * 16 },
                  pressed && { backgroundColor: colors.brandTertiary },
                ]}
                testID={`doc-outline-${item.key}-h${child.level}-${j}`}
              >
                <View
                  style={[
                    styles.childDot,
                    child.level === 1 && { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.brandPrimary },
                  ]}
                />
                <Text
                  style={[
                    styles.childText,
                    child.level === 1 && styles.childTextH1,
                    child.level === 3 && styles.childTextH3,
                  ]}
                  numberOfLines={1}
                >
                  {child.text || "Untitled heading"}
                </Text>
                <Feather name="arrow-right" size={12} color={colors.borderStrong} />
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>
    );
  };

  if (!mounted) return null;

  return (
    <Modal transparent visible animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, backdropStyle]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        </Animated.View>
        <Animated.View
          style={[
            styles.panel,
            { width: panelW, paddingTop: insets.top + 14, paddingBottom: Math.max(insets.bottom, 14) },
            panelStyle,
          ]}
          testID="editor-doc-outline-panel"
        >
          <View style={styles.header}>
            <View style={styles.headerIcon}>
              <Feather name="list" size={16} color={colors.brandPrimary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>Outline</Text>
              <Text style={styles.meta}>
                {totalSections} section{totalSections === 1 ? "" : "s"} · {totalHeadings} heading
                {totalHeadings === 1 ? "" : "s"}
              </Text>
            </View>
            {collapsibleKeys.length > 0 ? (
              <TouchableOpacity onPress={toggleAll} style={styles.iconBtnSoft} testID="doc-outline-toggle-all" accessibilityLabel={allCollapsed ? "Expand all sections" : "Collapse all sections"}>
                <Feather name={allCollapsed ? "chevrons-down" : "chevrons-up"} size={15} color={colors.onSurfaceSecondary} />
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity onPress={onClose} hitSlop={10} style={styles.iconBtnSoft} testID="doc-outline-close">
              <Feather name="x" size={16} color={colors.onSurfaceSecondary} />
            </TouchableOpacity>
          </View>
          <Text style={styles.tip}>
            Tap a title to jump there.{sectionGroups.length > 1 ? " Hold ≡ to reorder." : ""}
          </Text>

          {outline.length === 0 ? (
            <Animated.View entering={FadeIn} style={styles.empty}>
              <View style={styles.emptyIcon}>
                <Feather name="map" size={24} color={colors.brandPrimary} />
              </View>
              <Text style={styles.emptyLabel}>Your outline is empty</Text>
              <Text style={styles.emptyHint}>
                Headings (H1, H2, H3 on the toolbar) and chapters show up here, so you can
                jump around a long document in one tap.
              </Text>
            </Animated.View>
          ) : (
            <View style={{ flex: 1 }}>
              {docGroup ? (
                <ScrollView style={{ maxHeight: sectionGroups.length ? 220 : undefined, flexGrow: 0 }} showsVerticalScrollIndicator={false}>
                  {renderGroup({ item: docGroup, drag: () => {}, isActive: false, getIndex: () => -1 } as unknown as RenderItemParams<OutlineNode>)}
                </ScrollView>
              ) : null}
              <DraggableFlatList
                data={sectionGroups}
                keyExtractor={(g) => g.key}
                renderItem={renderGroup}
                onDragEnd={onDragEnd}
                activationDistance={8}
                contentContainerStyle={{ paddingBottom: 16 }}
                showsVerticalScrollIndicator={false}
                testID="doc-outline-sections"
              />
            </View>
          )}

          {onAddChapter ? (
            <Pressable
              onPress={() => {
                haptic();
                onAddChapter();
                onClose();
              }}
              style={({ pressed }) => [styles.addBtn, pressed && { transform: [{ scale: 0.98 }] }]}
              testID="doc-outline-add-chapter"
            >
              <Feather name="plus" size={16} color={colors.onBrandPrimary} />
              <Text style={styles.addBtnText}>New chapter at cursor</Text>
            </Pressable>
          ) : null}
        </Animated.View>
      </GestureHandlerRootView>
    </Modal>
  );
}

const useStyles = makeStyles((colors) => ({
  backdrop: { backgroundColor: "rgba(20,16,12,0.4)" },
  panel: {
    position: "absolute",
    top: 0,
    bottom: 0,
    right: 0,
    backgroundColor: colors.surface,
    paddingHorizontal: 16,
    borderTopLeftRadius: 26,
    borderBottomLeftRadius: 26,
    shadowColor: "#000",
    shadowOffset: { width: -6, height: 0 },
    shadowOpacity: 0.16,
    shadowRadius: 20,
    elevation: 16,
  },
  header: { flexDirection: "row", alignItems: "center", gap: 10 },
  headerIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: colors.brandTertiary,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { color: colors.onSurface, fontSize: 20, fontWeight: "700", letterSpacing: -0.3 },
  meta: { color: colors.muted, fontSize: 12, marginTop: 1 },
  tip: { color: colors.muted, fontSize: 12, marginTop: 12, marginBottom: 12 },
  iconBtnSoft: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.surfaceSecondary,
    alignItems: "center",
    justifyContent: "center",
  },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 18 },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: colors.brandTertiary,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 6,
  },
  emptyLabel: { color: colors.onSurface, fontSize: 16, fontWeight: "700" },
  emptyHint: { color: colors.muted, fontSize: 13, textAlign: "center", lineHeight: 19 },
  group: {
    marginBottom: 10,
    borderRadius: 16,
    backgroundColor: colors.surfaceSecondary,
    overflow: "hidden",
  },
  groupDragging: {
    opacity: 0.96,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.16,
    shadowRadius: 12,
    elevation: 8,
    transform: [{ scale: 1.02 }],
  },
  sectionRow: { flexDirection: "row", alignItems: "center", paddingRight: 6 },
  section: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10, padding: 12 },
  sectionNum: {
    width: 26,
    height: 26,
    borderRadius: 9,
    backgroundColor: colors.brandPrimary,
    alignItems: "center",
    justifyContent: "center",
  },
  sectionNumDoc: { backgroundColor: colors.brandTertiary },
  sectionNumText: { color: colors.onBrandPrimary, fontSize: 12, fontWeight: "800" },
  sectionText: { color: colors.onSurface, fontSize: 14.5, fontWeight: "700" },
  sectionMeta: { color: colors.muted, fontSize: 11.5, marginTop: 1 },
  rowActions: { flexDirection: "row", alignItems: "center" },
  iconBtn: { width: 30, height: 30, alignItems: "center", justifyContent: "center" },
  renameInput: {
    flex: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1.5,
    borderColor: colors.brandPrimary,
    borderRadius: 10,
    backgroundColor: colors.surface,
    color: colors.onSurface,
    fontSize: 14,
    fontWeight: "700",
  },
  children: { backgroundColor: colors.surface, marginHorizontal: 6, marginBottom: 6, borderRadius: 12 },
  child: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
    paddingRight: 12,
    borderRadius: 10,
  },
  childDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: colors.borderStrong },
  childText: { flex: 1, color: colors.onSurfaceSecondary, fontSize: 13.5, fontWeight: "500" },
  childTextH1: { color: colors.onSurface, fontWeight: "700", fontSize: 14 },
  childTextH3: { color: colors.muted, fontSize: 12.5 },
  addBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    height: 48,
    borderRadius: 15,
    backgroundColor: colors.brandPrimary,
    marginTop: 8,
  },
  addBtnText: { color: colors.onBrandPrimary, fontSize: 14.5, fontWeight: "700" },
}));
