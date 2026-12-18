// Printing a document that is written on stationery.
//
// Print engines differ on the one thing a framed page needs: a design
// that repeats on every page. Android's print WebView runs no scripts,
// and iOS prints neither repeated `position: fixed` art nor repeated
// table headers. So instead of hoping the engine repeats the frame, we
// lay the pages out ourselves:
//
//   1. stationeryPaginateScript() runs inside the editor's WebView (where
//      the writer's fonts are already loaded). It pours the document into
//      page-sized boxes the size of the space inside the frame, splitting
//      long paragraphs between words, lists between items and tables
//      between rows, and posts the pages back as HTML.
//   2. buildStationeryPrintHtml() turns those pages into fixed-size
//      sheets, each with its own frame picture and its text inside it,
//      one sheet per printed page. Every engine prints that the same way.
//
// All layout is in 96-per-inch CSS pixels, which is what both print
// engines use for the page (checked on derek's iPhone export); the page
// size handed to expo-print is in points.

import { STATIONERY_W, TEXT_INSET, stationeryColors, stationerySvg, tintedPaper, type PaperTint } from "./stationery";

export type SheetSpec = {
  /** Sheet size in 96-dpi CSS px. */
  w: number;
  h: number;
  /** Space inside the frame where text goes. */
  padX: number;
  padY: number;
  contentW: number;
  contentH: number;
  /** Page size for expo-print, in points. */
  pointsW: number;
  pointsH: number;
};

const INCHES: Record<string, [number, number]> = {
  A4: [8.27, 11.69],
  Letter: [8.5, 11],
  Legal: [8.5, 14],
  A5: [5.83, 8.27],
};

export function sheetSpec(pageSize: string): SheetSpec {
  const [wi, hi] = INCHES[pageSize] ?? INCHES.A4;
  const w = Math.round(wi * 96);
  const h = Math.round(hi * 96);
  const k = w / STATIONERY_W;
  const padX = Math.round(TEXT_INSET.x * k);
  const padY = Math.round(Math.max(TEXT_INSET.top, TEXT_INSET.bottom) * k);
  return {
    w,
    h,
    padX,
    padY,
    contentW: w - 2 * padX,
    contentH: h - 2 * padY,
    pointsW: Math.round(wi * 72),
    pointsH: Math.round(hi * 72),
  };
}

/** Typography for text on a printed sheet. Used for measuring AND printing. */
export function stationeryContentCss(opts: {
  fontFamily: string;
  fontSize: number;
  ink: string;
  deep: string;
  accent: string;
  contentH: number;
}): string {
  const fam = opts.fontFamily.replace(/["<>]/g, "");
  const fs = opts.fontSize;
  return `
.mee-pc { font-family: "${fam}", Georgia, "Times New Roman", serif; font-size: ${fs}px; line-height: 1.6;
  color: ${opts.ink}; letter-spacing: normal; word-spacing: normal; text-align: left; display: flow-root;
  overflow-wrap: break-word; -webkit-text-size-adjust: 100%; }
.mee-pc * { box-sizing: border-box; }
.mee-pc h1, .mee-pc h2, .mee-pc h3, .mee-pc h4 { line-height: 1.25 !important; margin: 0.5em 0 0.4em; font-weight: 700; }
.mee-pc h1 { font-size: ${fs * 2}px; } .mee-pc h1.mee-free-title { font-size: ${fs * 2.15}px; font-weight: 800; letter-spacing: -0.02em; } .mee-pc h2 { font-size: ${fs * 1.6}px; } .mee-pc h3 { font-size: ${fs * 1.3}px; }
.mee-pc > :first-child { margin-top: 0 !important; }
.mee-pc p { margin: 0.5em 0; }
.mee-pc ul, .mee-pc ol { padding-left: 1.4em; margin: 0.4em 0; }
.mee-pc blockquote { margin: 0.5em 0; padding-left: 1em; border-left: 3px solid #C9C7BE; color: #4D4B46; }
.mee-pc img, .mee-pc svg, .mee-pc video { max-width: 100% !important; height: auto; max-height: ${Math.floor(opts.contentH)}px; }
.mee-pc table { width: 100% !important; border-collapse: collapse; font-size: 0.92em; line-height: 1.4; margin: 0.6em 0; }
.mee-pc th, .mee-pc td { border: 1px solid rgba(0,0,0,0.22); padding: 0.4em 0.5em; vertical-align: top; min-width: 0 !important; }
.mee-pc th { background: rgba(0,0,0,0.04); text-align: left; }
.mee-pc pre, .mee-pc code { font-family: ui-monospace, Menlo, monospace; font-size: 0.88em; white-space: pre-wrap; }
.mee-pc section.mee-cover, .mee-pc section.mee-cover-frame, .mee-pc section.mee-cover-option { min-height: 0 !important; max-width: 100%; }
.mee-pc .mee-section-running-header { margin: 0 0 1em; font-size: 11px; letter-spacing: 2px; text-transform: uppercase; color: #5B4F38; border-bottom: 1px solid rgba(0,0,0,0.15); }
.mee-pc .mee-print-footnotes { margin-top: 2em; padding-top: 8px; border-top: 1px solid rgba(0,0,0,0.15); font-size: 11px; line-height: 1.5; }
.mee-pc sup.mee-print-fn { font-weight: 700; }
.mee-pc .mee-stationery, .mee-pc .mee-cover-tools { display: none !important; }
`;
}

/**
 * Script for the editor WebView: lays `html` out into pages and posts
 * { type: "MEE_ST_PAGES", data: { req, pages } } back to React Native.
 */
export function stationeryPaginateScript(opts: {
  req: string;
  html: string;
  css: string;
  contentW: number;
  contentH: number;
}): string {
  return `(() => {
  var req = ${JSON.stringify(opts.req)};
  function post(data) {
    if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'MEE_ST_PAGES', data: data }));
  }
  try {
    var W = ${Math.floor(opts.contentW)}, H = ${Math.floor(opts.contentH)};
    // Leave a little room: print can wrap a line differently.
    var BUDGET = Math.floor(H * 0.94);
    var host = document.createElement('div');
    host.setAttribute('aria-hidden', 'true');
    host.style.cssText = 'position:absolute;left:-30000px;top:0;width:' + W + 'px;visibility:hidden;pointer-events:none;';
    var st = document.createElement('style');
    st.textContent = ${JSON.stringify(opts.css)};
    host.appendChild(st);
    document.body.appendChild(host);

    var src = document.createElement('div');
    src.className = 'mee-pc';
    src.style.width = W + 'px';
    src.innerHTML = ${JSON.stringify(opts.html)};
    host.appendChild(src);

    var pages = [];
    var cur = null;
    function newPage() {
      cur = document.createElement('div');
      cur.className = 'mee-pc';
      cur.style.width = W + 'px';
      host.appendChild(cur);
      pages.push(cur);
    }
    // A cover page always gets a page of its own.
    function isCover(el) {
      return el.matches && el.matches('section.mee-cover:not(.mee-cover-frame)');
    }
    function used() { return cur.getBoundingClientRect().height; }
    function forcesBreakBefore(el) {
      var s = (el.getAttribute && el.getAttribute('style')) || '';
      return /page-break-before\\s*:\\s*always|break-before\\s*:\\s*page/i.test(s);
    }
    function forcesBreakAfter(el) {
      var s = (el.getAttribute && el.getAttribute('style')) || '';
      return /page-break-after\\s*:\\s*always|break-after\\s*:\\s*page/i.test(s);
    }
    function isBlock(el) {
      var d = getComputedStyle(el).display;
      return d === 'block' || d === 'list-item' || d === 'table' || d === 'flex' || d === 'grid' || d === 'table-row-group' || d === 'flow-root';
    }
    function hasBlockKids(el) {
      for (var i = 0; i < el.children.length; i++) if (isBlock(el.children[i])) return true;
      return false;
    }
    // Text block: cut between words so the head fits in 'room' px.
    function splitText(el, room) {
      var top = cur.getBoundingClientRect().top;
      var limit = top + room;
      var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
      var nodes = [], total = 0, n;
      while ((n = walker.nextNode())) { nodes.push([n, total]); total += n.nodeValue.length; }
      if (total < 2) return null;
      function pos(k) {
        for (var i = nodes.length - 1; i >= 0; i--) if (nodes[i][1] <= k) return [nodes[i][0], Math.min(k - nodes[i][1], nodes[i][0].nodeValue.length)];
        return [nodes[0][0], 0];
      }
      function bottomAt(k) {
        var p = pos(k);
        var r = document.createRange();
        r.setStart(el, 0);
        r.setEnd(p[0], p[1]);
        var rs = r.getClientRects(), b = top;
        for (var i = 0; i < rs.length; i++) if (rs[i].bottom > b) b = rs[i].bottom;
        return b;
      }
      var lo = 0, hi = total;
      while (lo < hi) {
        var mid = Math.ceil((lo + hi) / 2);
        if (bottomAt(mid) <= limit) lo = mid; else hi = mid - 1;
      }
      // Back up to the last space so no word is cut in half.
      var k = lo;
      while (k > 0) {
        var q = pos(k), ch = q[0].nodeValue.charAt(q[1] - 1);
        if (/\\s/.test(ch)) break;
        k--;
      }
      if (k <= 0) k = lo;
      if (k <= 0 || k >= total) return null;
      var p2 = pos(k);
      var tailRange = document.createRange();
      tailRange.setStart(p2[0], p2[1]);
      tailRange.setEnd(el, el.childNodes.length);
      var tail = el.cloneNode(false);
      tail.appendChild(tailRange.extractContents());
      tail.removeAttribute('id');
      return tail;
    }
    // Container: move the children that do not fit into a copy.
    function splitContainer(el, room) {
      var top = cur.getBoundingClientRect().top;
      var limit = top + room;
      var tag = el.tagName;
      var kids, holder = el;
      if (tag === 'TABLE') {
        holder = el.tBodies && el.tBodies[0] ? el.tBodies[el.tBodies.length - 1] : el;
        kids = Array.prototype.slice.call(holder.children).filter(function (c) { return c.tagName === 'TR'; });
      } else {
        kids = Array.prototype.slice.call(el.children);
      }
      var idx = -1;
      for (var i = 0; i < kids.length; i++) {
        if (kids[i].getBoundingClientRect().bottom > limit) { idx = i; break; }
      }
      if (idx < 0) return null;
      var tail = el.cloneNode(false);
      tail.removeAttribute('id');
      if (idx === 0) {
        // The first child alone is too tall: split inside it.
        if (tag === 'TABLE') return null;
        var inner = splitNode(kids[0], room - (kids[0].getBoundingClientRect().top - top));
        if (!inner) return null;
        tail.appendChild(inner);
        for (var j = 1; j < kids.length; j++) tail.appendChild(kids[j]);
      } else {
        if (tag === 'TABLE') {
          var head = el.tHead;
          if (head) tail.appendChild(head.cloneNode(true));
          var tb = document.createElement('tbody');
          for (var j2 = idx; j2 < kids.length; j2++) tb.appendChild(kids[j2]);
          tail.appendChild(tb);
        } else {
          for (var j3 = idx; j3 < kids.length; j3++) tail.appendChild(kids[j3]);
        }
      }
      if (tag === 'OL') {
        var start = parseInt(el.getAttribute('start') || '1', 10) || 1;
        tail.setAttribute('start', String(start + el.children.length));
      }
      return tail;
    }
    function splitNode(el, room) {
      if (room < 24) return null;
      if (el.tagName === 'IMG' || el.tagName === 'svg' || el.tagName === 'FIGURE') return null;
      if (el.tagName === 'TABLE' || el.tagName === 'UL' || el.tagName === 'OL' || hasBlockKids(el)) return splitContainer(el, room);
      return splitText(el, room);
    }

    var queue = Array.prototype.slice.call(src.childNodes);
    newPage();
    var guard = 0;
    while (queue.length && guard++ < 20000) {
      var node = queue.shift();
      if (node.nodeType === 3) {
        if (!node.nodeValue.trim()) continue;
        var p = document.createElement('p');
        p.appendChild(node);
        node = p;
      }
      if (node.nodeType !== 1) continue;
      if (node.classList && (node.classList.contains('mee-stationery') || node.classList.contains('mee-cover-tools'))) continue;
      if (isCover(node)) {
        if (cur.childNodes.length) newPage();
        cur.appendChild(node);
        cur.__meeCover = true;
        if (queue.length) newPage();
        continue;
      }
      if (forcesBreakBefore(node) && cur.childNodes.length) newPage();
      cur.appendChild(node);
      if (used() > BUDGET) {
        var before = used();
        var room = BUDGET - (node.getBoundingClientRect().top - cur.getBoundingClientRect().top);
        var tail = splitNode(node, room);
        if (tail) {
          queue.unshift(tail);
          newPage();
        } else if (cur.childNodes.length > 1) {
          cur.removeChild(node);
          queue.unshift(node);
          newPage();
          continue;
        } else {
          newPage(); // a single thing taller than a page: it gets the page to itself
        }
      }
      if (forcesBreakAfter(node) && queue.length) newPage();
    }
    var out = pages
      .map(function (pg) { return { html: pg.innerHTML, cover: !!pg.__meeCover }; })
      .filter(function (pg, i, a) { return pg.html.trim() || a.length === 1; });
    document.body.removeChild(host);
    post({ req: req, pages: out });
  } catch (e) {
    post({ req: req, error: String(e && e.message || e) });
  }
  true;
})();`;
}

/** Printable HTML: one framed sheet per page, text inside the frame. */
export type PrintPage = { html: string; cover?: boolean };

const COVER_W = 940; // covers are designed 940px wide

export function buildStationeryPrintHtml(opts: {
  /** The paper for text pages, or null for plain white pages. */
  paperId: string | null;
  pages: (PrintPage | string)[];
  pageSize: string;
  title: string;
  fontFamily: string;
  fontSize: number;
  pageNumbers?: boolean;
  /** Colour wash over the paper (Aa > Paper tint). */
  tint?: PaperTint | null;
}): string {
  const spec = sheetSpec(opts.pageSize);
  const base = opts.paperId
    ? stationeryColors(opts.paperId)
    : { paper: "#FFFFFF", ink: "#1C1C1A", accent: "#C9C7BE", deep: "#4D4B46" };
  const colors = { ...base, paper: opts.paperId ? tintedPaper(base.paper, opts.tint) : base.paper };
  const frameUrl = opts.paperId
    ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(stationerySvg(opts.paperId, { width: spec.w, height: spec.h, tint: opts.tint }))}`
    : "";
  const coverK = spec.w / COVER_W;
  const coverH = Math.round(spec.h / coverK);
  const css = stationeryContentCss({
    fontFamily: opts.fontFamily,
    fontSize: opts.fontSize,
    ink: "#1C1C1A",
    deep: colors.deep,
    accent: colors.accent,
    contentH: spec.contentH,
  });
  const fam = opts.fontFamily.replace(/["<>]/g, "");
  const google = fam.replace(/\s+/g, "+");
  const n = opts.pages.length;
  const sheets = opts.pages
    .map((pg, i) => {
      const { html, cover } = typeof pg === "string" ? { html: pg, cover: false } : pg;
      const last = i === n - 1 ? " last" : "";
      if (cover) {
        // The cover fills the whole page with no paper: laid out at its
        // 940px design width and zoomed to the page (zoom, not transform,
        // so print never cuts it at the page edge).
        return (
          `<div class="sheet cover${last}"><div class="cover-fit" style="width:${COVER_W}px;height:${coverH - 1}px;zoom:${coverK.toFixed(5)};">${html}</div></div>`
        );
      }
      return (
        `<div class="sheet${last}">` +
        (frameUrl ? `<img class="frame" alt="" src="${frameUrl}"/>` : "") +
        `<div class="mee-pc content">${html}</div>` +
        (opts.pageNumbers ? `<div class="num">${i + 1}</div>` : "") +
        `</div>`
      );
    })
    .join("\n");
  return `<!doctype html>
<html><head><meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${opts.title.replace(/</g, "&lt;")}</title>
<link href="https://fonts.googleapis.com/css2?family=${google}:ital,wght@0,400;0,700;1,400;1,700&display=swap" rel="stylesheet"/>
<style>
@page { size: ${spec.w}px ${spec.h}px; margin: 0; }
html, body { margin: 0; padding: 0; background: ${colors.paper}; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.sheet { position: relative; width: ${spec.w}px; height: ${spec.h - 1}px; overflow: hidden; background: ${colors.paper};
  page-break-after: always; break-after: page; page-break-inside: avoid; break-inside: avoid; }
.sheet.last { page-break-after: auto; break-after: auto; }
.sheet.cover { background: #FFFFFF; }
.cover-fit { position: absolute; left: 0; top: 0; overflow: hidden; }
.cover-fit > section, .cover-fit > .mee-cover { width: 100% !important; max-width: none !important; height: 100% !important;
  min-height: 0 !important; margin: 0 !important; box-sizing: border-box; page-break-after: auto !important; aspect-ratio: auto !important; }
.frame { position: absolute; left: 0; top: 0; width: ${spec.w}px; height: ${spec.h}px; }
.content { position: absolute; left: ${spec.padX}px; top: ${spec.padY}px; width: ${spec.contentW}px; }
.num { position: absolute; left: 0; right: 0; bottom: ${Math.round(spec.padY * 0.45)}px; text-align: center;
  font: 600 11px -apple-system, system-ui, sans-serif; color: ${colors.deep}; letter-spacing: 1px; }
@media screen { body { background: #E4DFD6; } .sheet { margin: 16px auto; box-shadow: 0 4px 18px rgba(0,0,0,0.15); } }
@media print { .sheet { margin: 0; box-shadow: none; } }
${css}
</style></head>
<body>
${sheets}
</body></html>`;
}
