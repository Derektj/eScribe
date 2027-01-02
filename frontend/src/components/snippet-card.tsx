// The picture a snippet is shared as. Drawn from one base design that
// scales, so the preview, the full-size image and the PDF all match.

import { forwardRef, type ComponentRef } from "react";
import { Text, View, type LayoutChangeEvent } from "react-native";

export type SnippetLook = { bg: string; accent: string; text: string; muted: string };

/** Sizes are output pixels. "card" grows with the passage instead. */
export const SNIPPET_SIZES = [
  { key: "card", label: "Card", hint: "Fits the text", w: 0, h: 0 },
  { key: "square", label: "Square", hint: "1080 × 1080", w: 1080, h: 1080 },
  { key: "portrait", label: "Portrait", hint: "1080 × 1350", w: 1080, h: 1350 },
  { key: "story", label: "Story", hint: "1080 × 1920", w: 1080, h: 1920 },
  { key: "wide", label: "Wide", hint: "1920 × 1080", w: 1920, h: 1080 },
] as const;

export type SnippetSize = (typeof SNIPPET_SIZES)[number];

export const SNIPPET_BRAND = "My eScribe Engine";
/** Base width of every card before scaling. */
export const BASE_W = 300;

export function baseHeight(size: SnippetSize): number | null {
  return size.h ? (BASE_W * size.h) / size.w : null;
}

/** Biggest type that lets the whole passage fit a fixed-height card. */
export function quoteSize(text: string, size: SnippetSize, hasAuthor: boolean, hasBrand: boolean, font = ""): number {
  const h = baseHeight(size);
  if (h === null) return 20;
  const pad = padFor(size);
  const room = h - 2 * pad - 15 - (
    size.key === "wide"
      ? 12 + 1 + (hasAuthor || hasBrand ? 23 : 0) // one line
      : 16 + 1 + (hasAuthor ? 24 : 0) + (hasBrand ? 21 : 0)
  );
  const perChar = /mono|courier|typewriter/i.test(font) ? 0.62 : 0.53;
  const width = BASE_W - 2 * pad;
  for (let fs = 30; fs > 6; fs -= 0.5) {
    const perLine = Math.max(1, Math.floor(width / (fs * perChar)));
    const lines = `“${text}”`
      .split("\n")
      .reduce((n, l) => n + Math.max(1, Math.ceil(wideLength(l) / perLine)), 0);
    if (lines * fs * 1.4 <= room) return fs;
  }
  return 6;
}

// Chinese, Japanese and Korean characters take about twice the width,
// and capitals about a third more.
function wideLength(s: string): number {
  let n = 0;
  for (const ch of s) n += /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uff00-\uffef]/.test(ch) ? 1.9 : ch !== ch.toLowerCase() ? 1.35 : 1;
  return n * 1.03;
}

export const padFor = (size: SnippetSize) => (size.key === "wide" ? 16 : 24);

type Props = {
  text: string;
  author: string;
  font: string;
  look: SnippetLook;
  size: SnippetSize;
  brand: boolean;
  /** Width to draw at. */
  width: number;
  onLayout?: (e: LayoutChangeEvent) => void;
  testID?: string;
};

export const SnippetCard = forwardRef<ComponentRef<typeof View>, Props>(function SnippetCard(
  { text, author, font, look, size, brand, width, onLayout, testID },
  ref,
) {
  const k = width / BASE_W;
  const h = baseHeight(size);
  const fs = quoteSize(text, size, !!author, brand, font);
  const wide = size.key === "wide";
  return (
    <View
      ref={ref}
      collapsable={false}
      onLayout={onLayout}
      testID={testID}
      style={{
        width,
        ...(h === null ? { minHeight: BASE_W * k } : { height: h * k }),
        padding: padFor(size) * k,
        justifyContent: "space-between",
        backgroundColor: look.bg,
        overflow: "hidden",
      }}
    >
      <View style={{ width: 32 * k, height: 3 * k, marginBottom: 12 * k, backgroundColor: look.accent }} />
      <View style={{ flexGrow: 1, justifyContent: h === null ? "flex-start" : "center" }}>
        <Text
          allowFontScaling={false}
          style={{ fontSize: fs * k, lineHeight: fs * 1.4 * k, color: look.text, fontFamily: font }}
        >
          “{text || "Your passage will appear here."}”
        </Text>
      </View>
      <View style={{ marginTop: (wide ? 12 : 16) * k, gap: 8 * k }}>
        <View style={{ height: Math.max(0.5, 0.5 * k), width: 40 * k, opacity: 0.6, backgroundColor: look.muted }} />
        <View style={wide ? { flexDirection: "row", alignItems: "center", justifyContent: "space-between" } : { gap: 8 * k }}>
        {author ? (
          <Text allowFontScaling={false} style={{ fontSize: 12 * k, fontStyle: "italic", color: look.muted }}>
            — {author}
          </Text>
        ) : null}
        {brand ? (
          <Text
            allowFontScaling={false}
            style={{ fontSize: 10 * k, fontWeight: "700", letterSpacing: 1.5 * k, color: look.accent }}
          >
            {SNIPPET_BRAND}
          </Text>
        ) : null}
        </View>
      </View>
    </View>
  );
});

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The same card as a one-page web page, for a PDF with real text in it. */
export function snippetHtml(p: Omit<Props, "width" | "onLayout" | "testID"> & { cardHeight: number }): {
  html: string;
  pointsW: number;
  pointsH: number;
} {
  const W = 540; // CSS px, 96 to the inch
  const k = W / BASE_W;
  const H = Math.ceil((baseHeight(p.size) ?? Math.max(BASE_W, p.cardHeight)) * k);
  const fs = quoteSize(p.text, p.size, !!p.author, p.brand, p.font);
  const wide = p.size.key === "wide";
  const font = p.font.replace(/["<>;{}]/g, "");
  const center = p.size.h ? "center" : "flex-start";
  const html = `<!doctype html><html><head><meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<style>
@page { size: ${W}px ${H}px; margin: 0; }
html, body { margin: 0; padding: 0; background: ${p.look.bg}; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.c { box-sizing: border-box; width: ${W}px; height: ${H - 1}px; padding: ${padFor(p.size) * k}px; display: flex; flex-direction: column;
  overflow: hidden; background: ${p.look.bg}; }
.a { width: ${32 * k}px; height: ${3 * k}px; margin-bottom: ${12 * k}px; background: ${p.look.accent}; flex: none; }
.q { flex: 1; display: flex; flex-direction: column; justify-content: ${center}; font-family: "${font}", Georgia, serif;
  font-size: ${fs * k}px; line-height: 1.4; color: ${p.look.text}; white-space: pre-wrap; overflow-wrap: break-word; }
.r { width: ${40 * k}px; height: 1px; opacity: 0.6; background: ${p.look.muted}; margin-top: ${(wide ? 12 : 16) * k}px; flex: none; }
.f { display: ${wide ? "flex" : "block"}; justify-content: space-between; align-items: center; flex: none; }
.n { font: italic ${12 * k}px -apple-system, Roboto, sans-serif; color: ${p.look.muted}; margin-top: ${8 * k}px; }
.b { font: 700 ${10 * k}px -apple-system, Roboto, sans-serif; letter-spacing: ${1.5 * k}px; color: ${p.look.accent}; margin-top: ${8 * k}px; }
</style></head><body><div class="c"><div class="a"></div><div class="q"><div>“${esc(p.text)}”</div></div><div class="r"></div><div class="f">${
    p.author ? `<div class="n">— ${esc(p.author)}</div>` : ""
  }${p.brand ? `<div class="b">${SNIPPET_BRAND}</div>` : ""}</div></div></body></html>`;
  return { html, pointsW: Math.round((W * 72) / 96), pointsH: Math.round((H * 72) / 96) };
}
