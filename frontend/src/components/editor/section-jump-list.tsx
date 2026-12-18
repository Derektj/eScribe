// Horizontal "Sections" strip that lists every eScribe section pill
// in document order. Tapping a chip scrolls the editor WebView to
// that section, giving writers a fast nav rail without diving into a
// separate TOC modal. If the section has no explicit title, we
// autofill from the next heading (same rule as the paginator).

import Feather from "@react-native-vector-icons/feather";
import { useMemo } from "react";
import { ScrollView, Text, TouchableOpacity, View } from "react-native";

import { accentAlpha, makeStyles, mee, spacing, useTheme } from "@/src/theme";

export interface SectionJumpItem {
  pillId: string;
  title: string;
  numberingLabel: string;
}

export interface SectionJumpListProps {
  html: string;
  onJump: (pillId: string) => void;
  /** Opens the full Doc Outline Panel. The caller owns the state. */
  onOpenOutline?: () => void;
}

const NUMBERING_LABEL: Record<string, string> = {
  "1": "1,2,3",
  i: "i,ii,iii",
  I: "I,II,III",
  a: "a,b,c",
  A: "A,B,C",
};

// Extract the sections list from the given HTML.
export function extractSectionList(html: string): SectionJumpItem[] {
  if (!html) return [];
  const items: SectionJumpItem[] = [];
  const re =
    /<span[^>]*data-mee-cmd="section"[^>]*>[\s\S]*?<\/span>(?:&nbsp;)?/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    const tag = m[0];
    const idMatch = tag.match(/data-mee-pill-id="([^"]+)"/i);
    const nMatch = tag.match(/data-mee-numbering="([^"]+)"/i);
    const tMatch = tag.match(/data-mee-title="([^"]*)"/i);
    if (!idMatch) continue;
    let title = tMatch ? decode(tMatch[1]) : "";
    if (!title) {
      // Autofill: look at HTML AFTER this pill for the first heading.
      const after = html.slice(m.index + m[0].length);
      // Stop at the next section pill or header pill.
      const stopAt = Math.min(
        ...[
          after.search(/<span[^>]*data-mee-cmd="section"/i),
          after.search(/<span[^>]*data-mee-cmd="header"/i),
        ].filter((n) => n >= 0),
        after.length,
      );
      const scope = after.slice(0, stopAt);
      const hm = scope.match(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/i);
      if (hm) {
        title = hm[1]
          .replace(/<[^>]+>/g, "")
          .replace(/&nbsp;/g, " ")
          .replace(/\s+/g, " ")
          .trim();
      }
    }
    if (!title) title = "Untitled section";
    items.push({
      pillId: idMatch[1],
      title: title.substring(0, 60),
      numberingLabel: NUMBERING_LABEL[nMatch?.[1] ?? "1"] ?? "1,2,3",
    });
  }
  return items;
}

function decode(s: string): string {
  return s
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

export function SectionJumpList({
  html,
  onJump,
  onOpenOutline,
}: SectionJumpListProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  const items = useMemo(() => extractSectionList(html), [html]);
  // Also show the strip when there are headings but no sections so
  // writers can still open the outline for a heading-only doc.
  const hasHeadings = /<h[12]\b/i.test(html);
  if (items.length === 0 && !hasHeadings) return null;
  return (
    <View style={styles.strip} testID="editor-section-jump-list">
      <View style={styles.leadIcon}>
        <Feather name="list" size={12} color={colors.onSurfaceSecondary} />
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {items.map((item, i) => (
          <TouchableOpacity
            key={item.pillId}
            style={styles.chip}
            onPress={() => onJump(item.pillId)}
            testID={`section-jump-${i}`}
          >
            <Text style={styles.chipIndex}>{i + 1}</Text>
            <Text style={styles.chipTitle} numberOfLines={1}>
              {item.title}
            </Text>
            <Text style={styles.chipStyle}>{item.numberingLabel}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
      {onOpenOutline ? (
        <TouchableOpacity
          style={styles.outlineBtn}
          onPress={onOpenOutline}
          testID="editor-open-outline"
          accessibilityLabel="Open the document outline"
        >
          <Feather name="layout" size={11} color={colors.onBrandPrimary} />
          <Text style={styles.outlineBtnText}>Outline</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

// Injectable JS that scrolls the WebView to the pill with this id.
export function buildScrollToPillScript(pillId: string): string {
  return `(() => {
    try {
      var el = document.querySelector('[data-mee-pill-id="${pillId}"]');
      if (!el) return;
      try { var __r = el.getBoundingClientRect(); if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'MEE_SCROLL_TO', data: { y: __r.top + (window.scrollY || 0) } })); } catch (e2) {}
      // Scroll the nearest scrollable ancestor; fall back to the pill's
      // bounding rect if we're already inside a contenteditable body.
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      // Brief glow so the writer can see where they landed.
      var prev = el.style.boxShadow;
      el.style.transition = 'box-shadow 300ms ease';
      el.style.boxShadow = '0 0 0 3px ${mee.orange}, 0 0 20px ${accentAlpha(0.5)}';
      setTimeout(function(){ el.style.boxShadow = prev || ''; }, 1200);
    } catch (e) { /* non-fatal */ }
    true;
  })();`;
}

const useStyles = makeStyles((colors) => ({
  strip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: spacing.sm,
    backgroundColor: colors.surfaceSecondary,
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
  },
  leadIcon: {
    width: 22,
    height: 22,
    borderRadius: 11,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: colors.surface,
  },
  scrollContent: {
    gap: 6,
    alignItems: "center",
    paddingRight: 8,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: colors.surface,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    maxWidth: 220,
  },
  chipIndex: {
    color: colors.brandPrimary,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.3,
    minWidth: 12,
    textAlign: "center",
  },
  chipTitle: {
    color: colors.onSurface,
    fontSize: 12,
    fontWeight: "600",
    maxWidth: 160,
  },
  chipStyle: {
    color: colors.muted,
    fontSize: 9,
    fontWeight: "700",
    letterSpacing: 1,
    textTransform: "uppercase",
    paddingLeft: 4,
    borderLeftWidth: 1,
    borderLeftColor: colors.divider,
    paddingHorizontal: 4,
  },
  outlineBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    marginLeft: 6,
    borderRadius: 999,
    backgroundColor: colors.brandPrimary,
  },
  outlineBtnText: {
    color: colors.onBrandPrimary,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.3,
  },
}));
