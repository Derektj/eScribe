// The writing surface: everything that lives INSIDE the editor's
// WebView (pell) to make writing comfortable on a phone.
//
//   • WRITING_SURFACE_CSS  – page typography, headings, lists, quotes,
//     tables, images, page gaps. Passed to pell as `cssText` (a real
//     top-level <style>). pell's `contentCSSText` is pasted INSIDE a
//     `.pell-content { … }` block, so `body`, `@import` and `html`
//     rules there never applied: the writer's font fell back to Arial
//     and wide tables ran off the page.
//   • surfaceVarsScript()  – sets the CSS variables (ink, paper, desk,
//     accent, font size, line height) whenever the reading theme or
//     font size changes. One place, so every rule stays in step.
//   • SURFACE_SCRIPT       – installed once: reports the caret position
//     so the screen can keep it above the keyboard, marks the table
//     cell being edited, lets very wide tables scroll sideways, and
//     exposes window.__meeTable(op) for the table bar.
//
// Every attribute this file adds to the writer's content
// (data-mee-wide, data-mee-cell) is stripped again by
// `stripDocLegend` before saving or exporting.

export type SurfaceVars = {
  ink: string;
  muted: string;
  paper: string;
  desk: string;
  accent: string;
  /** Soft companion colour for table headers and tints. */
  second: string;
  fontSizePx: number;
  lineHeight: number;
  dark: boolean;
};

export const WRITING_SURFACE_CSS = `
:root {
  --mee-ink: #1C1C1A;
  --mee-muted: #827F76;
  --mee-paper: #FDFCF8;
  --mee-desk: #EFEBE3;
  --mee-accent: #D2642D;
  --mee-accent-soft: rgba(210, 100, 45, 0.14);
  --mee-second: #1F5E5B;
  --mee-second-soft: rgba(31, 94, 91, 0.09);
  --mee-rule: rgba(28, 28, 26, 0.14);
  --mee-rule-strong: rgba(28, 28, 26, 0.24);
  --mee-size: 16px;
  --mee-lh: 1.6;
  /* Margins grow on wide screens (iPad, phone on its side) so lines
     stay a comfortable ~70 characters instead of running wall to wall. */
  --mee-pad-x: max(22px, calc((100vw - 720px) / 2));
}
html, body { background: var(--mee-paper); }
body {
  font-family: Georgia, "Iowan Old Style", "Times New Roman", serif;
  -webkit-text-size-adjust: 100%;
  text-rendering: optimizeLegibility;
  -webkit-font-smoothing: antialiased;
}
/* pell hard-codes Arial on its wrapper: let the writer's font through. */
.content, .pell-content { font-family: inherit !important; }

.pell-content {
  color: var(--mee-ink);
  font-size: inherit;
  line-height: var(--mee-lh);
  padding: 10px var(--mee-pad-x) 30px !important;
  overflow-wrap: break-word;
  word-wrap: break-word;
  caret-color: var(--mee-accent);
  min-height: 420px;
}
.pell-content ::selection { background: var(--mee-accent-soft); }
/* pell turns off iOS's long-press behaviour on every element; give the
   writing back the native loupe and Select / Copy / Paste menu. */
.pell-content, .pell-content * { -webkit-touch-callout: default; }
/* Empty decorative layers in covers never swallow a tap meant for text. */
.pell-content section.mee-cover [style*="position:absolute"]:empty,
.pell-content section.mee-cover [aria-hidden="true"] { pointer-events: none; }
/* A page keeps a sheet's proportions (816 x 1056) even when it is
   nearly empty, so a free document opens on a whole, balanced page
   instead of a short strip (and taps anywhere on it can start typing). */
.pell-content { min-height: max(420px, calc(100vw * 1.294)); box-sizing: border-box; }
/* Free document: a bold title line and a body line, each with a hint
   while the page is blank. The hints float, so the caret stays at the
   start of the line. */
.pell-content.mee-blank > h1:first-of-type,
.pell-content.mee-blank > p:last-of-type,
.pell-content.mee-body-empty > p:last-of-type { position: relative; }
.pell-content:focus { outline: none; }
.pell-content h1.mee-free-title {
  font-size: 2.15em; font-weight: 800; letter-spacing: -0.02em; margin: 0.35em 0 0.5em;
}
.pell-content.mee-blank > h1:first-of-type::before {
  content: var(--mee-ph-title, "Title");
  position: absolute; left: 0; top: 0; pointer-events: none;
  color: inherit; opacity: 0.28;
}
.pell-content.mee-blank > h1:first-of-type::after {
  content: ""; display: block; width: 46px; height: 4px; border-radius: 4px;
  background: var(--mee-accent); margin-top: 0.32em; opacity: 0.9;
}
.pell-content.mee-blank > p:last-of-type::before,
.pell-content.mee-body-empty > p:last-of-type::before {
  content: var(--mee-ph, "Start writing\\2026");
  position: absolute; left: 0; top: 0; pointer-events: none;
  color: var(--mee-muted); font-style: italic; opacity: 0.85;
}
.pell-content[placeholder]:empty:before {
  color: var(--mee-muted) !important;
  font-style: italic;
  opacity: 0.85;
}

/* ---------- Text blocks ---------- */
.pell-content p,
.pell-content > div:not([class]):not([contenteditable="false"]) {
  margin: 0 0 0.75em;
}
.pell-content h1, .pell-content h2, .pell-content h3,
.pell-content h4, .pell-content h5, .pell-content h6 {
  color: inherit;
  line-height: 1.22 !important;
  letter-spacing: -0.01em;
  margin: 1.15em 0 0.45em;
  font-weight: 700;
  text-wrap: balance;
}
.pell-content h1 { font-size: 1.8em; }
.pell-content h2 { font-size: 1.42em; }
.pell-content h3 { font-size: 1.16em; }
.pell-content h4 { font-size: 1.02em; text-transform: uppercase; letter-spacing: 0.06em; }
.pell-content > h1:first-child,
.pell-content > h2:first-child,
.pell-content > h3:first-child,
.pell-content > .mee-doc-legend + h1,
.pell-content > .mee-doc-legend + h2 { margin-top: 0.25em; }

.pell-content ul, .pell-content ol { padding-left: 1.45em; margin: 0.2em 0 0.85em; }
.pell-content li { margin: 0.22em 0; padding-left: 0.15em; }
.pell-content li::marker { color: var(--mee-accent); font-weight: 700; }
.pell-content li > p { margin: 0; }

.pell-content blockquote {
  margin: 1em 0;
  padding: 0.55em 0.95em;
  border-left: 3px solid var(--mee-accent);
  border-radius: 0 12px 12px 0;
  background: var(--mee-accent-soft);
  color: inherit;
  font-style: italic;
}
.pell-content hr {
  border: 0;
  height: 1px;
  width: 38%;
  margin: 1.8em auto;
  background: var(--mee-rule-strong);
}
.pell-content a { color: var(--mee-accent); text-decoration-thickness: 1px; text-underline-offset: 2px; }
.pell-content img, .pell-content video, .pell-content svg, .pell-content canvas {
  max-width: 100% !important;
  height: auto;
}
.pell-content img { border-radius: 6px; }
.pell-content pre, .pell-content code {
  font-family: ui-monospace, Menlo, monospace;
  font-size: 0.88em;
  background: var(--mee-second-soft);
  border-radius: 6px;
}
.pell-content code { padding: 0.1em 0.35em; }
.pell-content pre { padding: 0.7em 0.9em; white-space: pre-wrap; }

/* ---------- Tables ----------
   Fit the page and wrap long words. Inline styles from templates win
   where they set colours; we only fill in what they leave out. */
.pell-content table {
  width: 100% !important;
  max-width: 100%;
  border-collapse: collapse;
  margin: 0.6em 0 1em;
  font-size: 0.92em;
  line-height: 1.4;
}
.pell-content th, .pell-content td {
  min-width: 0 !important;
  padding: 0.5em 0.6em;
  border: 1px solid var(--mee-rule-strong);
  vertical-align: top;
  overflow-wrap: break-word;
  word-break: normal;
}
.pell-content th, .pell-content thead td {
  background: var(--mee-second-soft);
  font-weight: 700;
  text-align: left;
}
.pell-content th *, .pell-content td * { max-width: 100%; }
/* pell shrinks every span in a table to 12px; keep the writer's size. */
.pell-content table span { font-size: inherit !important; }
/* The cell holding the caret. */
.pell-content [data-mee-cell] {
  box-shadow: inset 0 0 0 2px var(--mee-accent);
  background-color: var(--mee-accent-soft);
}
/* Tables too wide for a phone scroll sideways instead of spilling off
   the page or crushing words one letter per line. */
.pell-content table[data-mee-wide] {
  display: block;
  width: auto !important;
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
  border-radius: 8px;
  box-shadow: inset -14px 0 12px -12px rgba(0,0,0,0.18);
}
.pell-content table[data-mee-wide] th,
.pell-content table[data-mee-wide] td {
  min-width: 6.5em !important;
  max-width: 16em;
  overflow-wrap: normal;
}

/* ---------- Page gaps ----------
   Page breaks read as a gap between two sheets of paper, not a dashed
   banner across the writing. */
.pell-content .mee-page-break-marker {
  margin: 26px calc(-1 * var(--mee-pad-x)) 22px !important;
  padding: 9px 16px !important;
  border: 0 !important;
  background: var(--mee-desk) !important;
  box-shadow: inset 0 7px 8px -7px rgba(0,0,0,0.16), inset 0 -7px 8px -7px rgba(0,0,0,0.16);
  color: var(--mee-muted) !important;
  font-size: 9.5px !important;
  letter-spacing: 2.4px !important;
}
.pell-content .mee-page-break-marker .mee-pg-head { color: var(--mee-muted) !important; }
.pell-content .mee-page-break-marker .mee-pg-num {
  background: var(--mee-paper) !important;
  border: 0 !important;
  color: var(--mee-ink) !important;
  box-shadow: 0 1px 3px rgba(0,0,0,0.12);
}
.pell-content .mee-running-header {
  color: var(--mee-muted) !important;
  border-bottom-color: var(--mee-rule) !important;
  margin: 0 0 14px !important;
}
.pell-content .mee-footnotes {
  background: transparent !important;
  border-top-color: var(--mee-rule) !important;
  color: var(--mee-muted) !important;
  margin: 16px 0 4px !important;
}

/* Cover sections shrink to their content in the editor (print still
   gets a full page via page-break-after). */
.pell-content section.mee-cover,
.pell-content section.mee-cover-frame,
.pell-content section.mee-cover-option { min-height: 0 !important; }

/* Cover pages: text sits above the ornaments, and big words wrap
   between words instead of splitting into single letters. */
.pell-content section.mee-cover { max-width: min(100%, 520px); margin-left: auto !important; margin-right: auto !important; }
/* A cover keeps a page shape (so ornaments pinned to its corners and
   bottom don't pile onto the title) and grows if the text needs it. */
.pell-content section.mee-cover:not(.mee-cover-frame) { aspect-ratio: 1 / 1.36; height: auto; }
.pell-content section.mee-cover > :not([aria-hidden="true"]):not(svg):not([style*="position:absolute"]):not([style*="position: absolute"]) { position: relative; z-index: 1; }
.pell-content section.mee-cover [data-mee-flow] {
  position: relative !important;
  top: auto !important; right: auto !important; bottom: auto !important; left: auto !important;
  display: block !important;
  margin-top: 18px !important;
  transform: none !important;
}
.pell-content .mee-cover-tools {
  display: flex; align-items: center; justify-content: space-between;
  margin: 2px auto 8px; max-width: 520px; font-family: -apple-system, system-ui, sans-serif;
  user-select: none; -webkit-user-select: none;
}
.pell-content .mee-ct-label {
  font-size: 10px; font-weight: 800; letter-spacing: 1.6px; text-transform: uppercase; color: var(--mee-muted);
}
.pell-content .mee-ct-remove {
  font: 700 12.5px -apple-system, system-ui, sans-serif; color: var(--mee-accent);
  background: var(--mee-accent-soft); border: 0; border-radius: 999px; padding: 8px 14px; min-height: 34px;
}
@media print { .pell-content .mee-cover-tools { display: none !important; } }
/* A cover page is shown like the exported page: coverFit() (below)
   lays it out at its 940px design width, page shaped, and scales it to
   the full width of the page, edge to edge. The layout box stays 940px
   wide, so the page must not scroll sideways because of it. */
html, body { overflow-x: hidden; }
.pell-content section.mee-cover h1,
.pell-content section.mee-cover h2 { overflow-wrap: normal; word-break: normal; hyphens: manual; text-wrap: balance; }

/* ---------- Stationery ----------
   When a document is written on a paper (html.mee-st), every page is a
   sheet of that paper drawn by STATIONERY_SCRIPT behind the text. Text
   keeps its own colours and sits inside the paper's margins; the gaps
   between pages show the desk. */
html.mee-st {
  /* The paper art keeps to ~96 x 134 of an 816-wide page. */
  --mee-frame: 11.8vw;
  --mee-frame-y: 16.4vw;
  --mee-pad-x: max(calc(var(--mee-frame) + 4px), calc((100vw - 720px) / 2));
}
html.mee-st, html.mee-st body { background: var(--mee-st-desk) !important; }
html.mee-st .pell-content {
  position: relative;
  z-index: 1;
  background: transparent !important;
  padding: calc(var(--mee-frame-y) + 4px) var(--mee-pad-x) calc(var(--mee-frame-y) + 8px) !important;
}
html.mee-st.mee-st-ink .pell-content { color: var(--mee-st-ink) !important; }
html.mee-st .pell-content::after { content: ""; display: block; height: var(--mee-tail, 0px); pointer-events: none; }
html.mee-st .pell-content .mee-page-break-marker {
  margin: calc(var(--mee-frame-y) + 8px) calc(-1 * var(--mee-pad-x)) calc(var(--mee-frame-y) + 6px) !important;
  background: transparent !important;
  box-shadow: none !important;
}
/* A cover page is its own sheet: it fills the page edge to edge, page
   shaped, and gets no paper (the sheets script leaves it plain). */
/* On paper the "Remove cover page" chip sits in the cover's
   bottom-right corner (placed by coverFit), clear of the title. */
html.mee-st .pell-content > .mee-cover-tools {
  position: absolute; left: auto; right: 10px; z-index: 3;
  max-width: none; margin: 0 !important;
}
/* On paper the page-settings chip sits on the desk above the first
   sheet instead of on the paper. */
html.mee-st .pell-content > .mee-doc-legend {
  margin: calc(-1 * (var(--mee-frame-y) + 4px) + 2px) calc(-1 * var(--mee-pad-x) + 10px) calc(var(--mee-frame-y) + 16px) !important;
}
html.mee-st .pell-content > .mee-cover-tools .mee-ct-label { display: none; }
#mee-sheets .mee-sheet.mee-sheet-cover { background: transparent; background-image: none !important; box-shadow: 0 6px 18px rgba(0,0,0,0.10); }
#mee-sheets { position: absolute; left: 0; top: 0; width: 0; height: 0; z-index: 0; pointer-events: none; }
#mee-sheets .mee-sheet {
  position: absolute;
  box-sizing: border-box;
  background-color: var(--mee-st-paper);
  background-size: 100% 100%;
  background-repeat: no-repeat;
  box-shadow: 0 1px 2px rgba(0,0,0,0.06), 0 6px 18px rgba(0,0,0,0.10);
}
@media print { #mee-sheets { display: none; } }

@media print {
  .pell-content [data-mee-cell] { box-shadow: none; background-color: transparent; }
}
`;

/** Script that updates the surface's CSS variables in place. */
export function surfaceVarsScript(v: SurfaceVars): string {
  const alpha = (hex: string, a: number) => {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex);
    if (!m) return hex;
    const n = parseInt(m[1], 16);
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
  };
  const vars: Record<string, string> = {
    "--mee-ink": v.ink,
    "--mee-muted": v.muted,
    "--mee-paper": v.paper,
    "--mee-desk": v.desk,
    "--mee-accent": v.accent,
    "--mee-accent-soft": alpha(v.accent, v.dark ? 0.24 : 0.13),
    "--mee-second": v.second,
    "--mee-second-soft": alpha(v.dark ? "#9FD3CC" : v.second, v.dark ? 0.16 : 0.09),
    "--mee-rule": alpha(v.ink, v.dark ? 0.2 : 0.13),
    "--mee-rule-strong": alpha(v.ink, v.dark ? 0.32 : 0.22),
    "--mee-size": `${v.fontSizePx}px`,
    "--mee-lh": String(v.lineHeight),
  };
  return `(() => {
    try {
      var r = document.documentElement, v = ${JSON.stringify(vars)};
      for (var k in v) r.style.setProperty(k, v[k]);
      if (window.__meeMarkWide) window.__meeMarkWide();
    } catch (e) {}
    true;
  })();`;
}

export const SURFACE_SCRIPT = `(() => {
  try {
    if (window.__meeSurface) return;
    window.__meeSurface = true;
    var post = function (type, data) {
      if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify({ type: type, data: data }));
    };
    var root = function () { return document.querySelector('.pell-content'); };
    var fire = function () {
      var el = root();
      if (el) el.dispatchEvent(new Event('input', { bubbles: true }));
    };

    // ---- Templates fit the phone ----
    // Templates and covers are designed on a ~940px page with 56px
    // margins, 60–140px titles and absolutely placed ornaments. On a
    // phone those titles split letter by letter and ornaments land on
    // top of the text. We re-proportion them for the screen without
    // touching the saved HTML: each styled element gets a data-mee-fit
    // id, and one generated stylesheet overrides its px sizes.
    //   • spacing, widths and positions shrink with the screen;
    //   • big type shrinks smoothly, text up to 30px is left alone, so
    //     body text stays readable and easy to tap into.
    var FIT_DESIGN = 600;   // width at which nothing needs to change
    var fitStyle = null;
    var fitTick = 0;
    function fit() {
      var el = root();
      if (!el) return;
      var cs = getComputedStyle(el);
      var avail = el.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
      var f = Math.max(0.35, Math.min(1, avail / FIT_DESIGN));
      var g = f * 0.85;
      if (!fitStyle) {
        fitStyle = document.createElement('style');
        fitStyle.id = 'mee-fit';
        document.head.appendChild(fitStyle);
      }
      var rules = [];
      var nodes = el.querySelectorAll('[style]');
      var id = 0;
      el.querySelectorAll('[data-mee-fit]').forEach(function (n) { n.removeAttribute('data-mee-fit'); });
      // Covers are capped narrower than the page on wide screens, so
      // they scale against their own width.
      var coverF = function (n) {
        var c = n.closest && n.closest('section.mee-cover');
        if (!c) return f;
        if (c.__meeF === undefined || c.__meeFTick !== fitTick) {
          c.__meeF = Math.max(0.35, Math.min(1, (c.getBoundingClientRect().width || avail) / FIT_DESIGN));
          c.__meeFTick = fitTick;
        }
        return Math.min(f, c.__meeF);
      };
      fitTick += 1;
      var gBase = g;
      {
        for (var i = 0; i < nodes.length; i++) {
          var n = nodes[i], st = n.style, out = [];
          // Cover pages are not re-proportioned: they are shown at their
          // real design size and zoomed to the page (see CSS).
          if (n.closest && n.closest('section.mee-cover:not(.mee-cover-frame), .mee-cover-tools, .mee-doc-legend, .mee-page-break-marker')) continue;
          f = coverF(n);
          if (f >= 1) continue;
          g = f * 0.85;
          var fsRatio = 0;
          var fsRaw = st.getPropertyValue('font-size');
          var fsm = /^(-?[0-9.]+)px$/.exec(fsRaw.trim());
          if (fsm) {
            var fs = parseFloat(fsm[1]);
            if (fs > 30) {
              var nfs = 30 + (fs - 30) * g;
              fsRatio = nfs / fs;
              out.push('font-size:' + nfs.toFixed(1) + 'px!important');
            }
          }
          for (var k = 0; k < st.length; k++) {
            var prop = st.item(k);
            if (prop === 'font-size' || prop.indexOf('--') === 0) continue;
            var val = st.getPropertyValue(prop);
            if (!val || val.indexOf('px') < 0) continue;
            var isType = prop === 'line-height' || prop === 'letter-spacing' || prop === 'word-spacing';
            // Wide tracking (S P A C E D  caps) narrows with the page
            // even when the text itself keeps its size.
            var trackOnly = isType && !fsRatio;
            if (trackOnly && prop !== 'letter-spacing') continue;
            if (/border.*width|^border$|^border-(top|right|bottom|left)$|outline|box-shadow|text-shadow/.test(prop)) continue;
            var changed = false;
            var nv = val.replace(/(-?[0-9.]+)px/g, function (m, num) {
              var x = parseFloat(num);
              if (trackOnly) {
                if (Math.abs(x) <= 2) return m;
                changed = true;
                return (x * Math.max(f, 0.5)).toFixed(1) + 'px';
              }
              if (isType) { changed = true; return (x * fsRatio).toFixed(1) + 'px'; }
              if (Math.abs(x) <= 8) return m;
              changed = true;
              return (x * f).toFixed(1) + 'px';
            });
            if (changed) out.push(prop + ':' + nv + '!important');
          }
          if (out.length) {
            id += 1;
            n.setAttribute('data-mee-fit', String(id));
            rules.push('.pell-content [data-mee-fit="' + id + '"]{' + out.join(';') + '}');
          }
        }
      }
      f = Math.max(0.35, Math.min(1, avail / FIT_DESIGN));
      g = gBase;
      fitStyle.textContent = rules.join(' ');
      unstack(el, true);
      coverTools(el);
      coverFit();
    }
    // ---- Cover pages fit their page ----
    // Explicit pixels only (no zoom, no var() arithmetic): iPhone's
    // WebKit handled those differently from Chrome. Each cover is laid
    // out 940px wide, page shaped, scaled to the page width with a
    // transform, and its margins are set so it starts at the page's left
    // edge and the next thing starts right under its scaled bottom. On
    // paper a cover also fills its own sheet top to bottom
    // (c.__meeCoverSheet tells the sheets script to leave it plain).
    var coverStyle = null;
    function coverFit() {
      var el = root();
      if (!el) return;
      if (!coverStyle) {
        coverStyle = document.createElement('style');
        coverStyle.id = 'mee-cover-fit';
        document.head.appendChild(coverStyle);
      }
      var onPaper = document.documentElement.classList.contains('mee-st');
      var covers = Array.prototype.filter.call(el.children, function (c) {
        return c.matches && c.matches('section.mee-cover:not(.mee-cover-frame)');
      });
      el.querySelectorAll('[data-mee-cv]').forEach(function (n) {
        if (covers.indexOf(n) < 0) n.removeAttribute('data-mee-cv');
      });
      if (!covers.length) { coverStyle.textContent = ''; return; }
      var W = el.clientWidth;
      var k = Math.min(1, W / 940);
      var pl = parseFloat(getComputedStyle(el).paddingLeft) || 0;
      var sel = function (i) { return '.pell-content > section.mee-cover[data-mee-cv="' + i + '"]'; };
      var base = function (i) {
        return sel(i) + '{width:940px!important;max-width:none!important;min-height:1216px!important;height:auto!important;' +
          'aspect-ratio:auto!important;box-sizing:border-box!important;transform:scale(' + k.toFixed(5) + ');transform-origin:0 0;';
      };
      var done = [];
      covers.forEach(function (c, i) { c.setAttribute('data-mee-cv', String(i)); });
      // Lay out every cover at full size with plain margins first.
      coverStyle.textContent = covers.map(function (c, i) {
        return base(i) + 'margin:0 0 0 ' + (-pl) + 'px!important;}';
      }).join('');
      covers.forEach(function (c, i) {
        var h = c.offsetHeight;
        var prev = c.previousElementSibling;
        while (prev && prev.classList && (prev.classList.contains('mee-cover-tools') || prev.classList.contains('mee-stationery') ||
          prev.classList.contains('mee-running-header') || prev.classList.contains('mee-doc-legend'))) prev = prev.previousElementSibling;
        var next = c.nextElementSibling;
        var mt = 0;
        var mb = -h * (1 - k);
        var sheet = false;
        if (onPaper) {
          var target = null;
          if (!prev) {
            var lg = el.querySelector(':scope > .mee-doc-legend');
            target = lg ? lg.getBoundingClientRect().bottom + 6 : el.getBoundingClientRect().top;
          } else if (prev.classList.contains('mee-page-break-marker')) {
            target = prev.getBoundingClientRect().bottom;
          }
          if (target !== null) {
            mt = target - c.getBoundingClientRect().top;
            sheet = true;
            if (next && next.classList.contains('mee-page-break-marker')) mb -= parseFloat(getComputedStyle(next).marginTop) || 0;
          }
        } else {
          mb += 18;
        }
        c.__meeCoverSheet = sheet;
        done.push(base(i) + 'margin:' + mt.toFixed(1) + 'px 0 ' + mb.toFixed(1) + 'px ' + (-pl) + 'px!important;}');
        // Apply this cover's margins before measuring the next one.
        coverStyle.textContent = done.concat(covers.slice(i + 1).map(function (c2, j) {
          return base(i + 1 + j) + 'margin:0 0 0 ' + (-pl) + 'px!important;}';
        })).join('');
      });
      // The "Remove cover page" chip sits in the cover's bottom-right
      // corner, where covers are empty, clear of the title.
      if (onPaper) {
        var top0 = el.getBoundingClientRect().top;
        covers.forEach(function (c) {
          var t = c.previousElementSibling;
          if (t && t.classList.contains('mee-cover-tools')) t.style.top = (c.getBoundingClientRect().bottom - top0 - 46) + 'px';
        });
      } else {
        el.querySelectorAll(':scope > .mee-cover-tools').forEach(function (t) { t.style.top = ''; });
      }
    }
    window.__meeCoverFit = coverFit;
    // A small "Remove cover page" chip above each cover, so a cover that
    // came with a new document can be taken off in one tap.
    function coverTools(el) {
      var covers = el.querySelectorAll(':scope > section.mee-cover:not(.mee-cover-frame)');
      el.querySelectorAll(':scope > .mee-cover-tools').forEach(function (t) {
        var nx = t.nextElementSibling;
        if (!nx || !nx.matches('section.mee-cover')) t.parentNode.removeChild(t);
      });
      covers.forEach(function (c, i) {
        var prev = c.previousElementSibling;
        if (prev && prev.classList.contains('mee-cover-tools')) return;
        var bar = document.createElement('div');
        bar.className = 'mee-cover-tools';
        bar.setAttribute('contenteditable', 'false');
        var kind = c.classList.contains('mee-monogram') ? 'paper' : 'cover page';
        bar.innerHTML = '<span class="mee-ct-label">' + (kind === 'paper' ? 'Paper' : 'Cover page') + '</span>' +
          '<button type="button" class="mee-ct-remove">Remove ' + kind + '</button>';
        bar.querySelector('button').addEventListener('click', function (e) {
          e.preventDefault();
          e.stopPropagation();
          var all = Array.prototype.slice.call(el.querySelectorAll(':scope > section.mee-cover:not(.mee-cover-frame)'));
          post('MEE_REMOVE_COVER', { index: all.indexOf(c), kind: kind });
        });
        c.parentNode.insertBefore(bar, c);
      });
    }
    window.__meeRemoveCover = function (index) {
      var el = root();
      if (!el) return;
      var all = el.querySelectorAll(':scope > section.mee-cover:not(.mee-cover-frame)');
      var c = all[index];
      if (!c) return;
      var prev = c.previousElementSibling;
      if (prev && prev.classList.contains('mee-cover-tools')) prev.parentNode.removeChild(prev);
      c.parentNode.removeChild(c);
      fire();
    };
    // A label pinned with position:absolute (an author line in a cover
    // corner, a footer tag) can land on top of the title once the page
    // is narrow. If it overlaps other text, drop it back into the flow.
    function textBoxes(scope, skip) {
      var out = [];
      var walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
      var t;
      while ((t = walker.nextNode())) {
        if (!t.nodeValue || !t.nodeValue.trim()) continue;
        if (skip.contains(t)) continue;
        var r = document.createRange();
        r.selectNodeContents(t);
        var rects = r.getClientRects();
        for (var i = 0; i < rects.length; i++) out.push(rects[i]);
      }
      return out;
    }
    function hit(a, b) {
      return a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
    }
    function unstack(el, narrow) {
      el.querySelectorAll('[data-mee-flow]').forEach(function (n) { n.removeAttribute('data-mee-flow'); });
      if (!narrow) return;
      el.querySelectorAll('section.mee-cover [style*="position:absolute"], section.mee-cover [style*="position: absolute"]').forEach(function (n) {
        if (n.getAttribute('aria-hidden') === 'true' || !(n.textContent || '').trim()) return;
        var section = n.closest('section.mee-cover');
        var mine = textBoxes(n, document.createElement('i'));
        var others = textBoxes(section, n);
        var clash = mine.some(function (a) { return others.some(function (b) { return hit(a, b); }); });
        if (clash) n.setAttribute('data-mee-flow', '1');
      });
    }
    window.__meeFit = fit;
    var fitTimer = null;
    var scheduleFit = function () {
      if (fitTimer) clearTimeout(fitTimer);
      fitTimer = setTimeout(function () { fit(); markWide(); }, 300);
    };

    // ---- Wide tables scroll sideways ----
    var wideTimer = null;
    function markWide() {
      var el = root();
      if (!el) return;
      var tables = el.querySelectorAll('table');
      tables.forEach(function (t) { t.removeAttribute('data-mee-wide'); });
      tables.forEach(function (t) {
        var host = t.parentElement || el;
        var cs = getComputedStyle(host);
        var avail = host.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
        // Too wide, or so narrow per column that words split mid-word.
        var cols = 0;
        var first = t.rows && t.rows[0];
        if (first) for (var i = 0; i < first.cells.length; i++) cols += first.cells[i].colSpan || 1;
        if (t.scrollWidth > avail + 1 || (cols > 0 && avail / cols < 58)) t.setAttribute('data-mee-wide', '1');
      });
    }
    window.__meeMarkWide = markWide;
    var scheduleWide = function () {
      if (wideTimer) clearTimeout(wideTimer);
      wideTimer = setTimeout(markWide, 350);
    };

    // ---- Caret reporting ----
    var lastKey = '';
    var raf = 0;
    function caretInfo() {
      var sel = window.getSelection && window.getSelection();
      if (!sel || !sel.rangeCount) return null;
      var el = root();
      var node = sel.anchorNode;
      if (!el || !node || !el.contains(node)) return null;
      var range = sel.getRangeAt(0);
      var rect = null;
      var rects = range.getClientRects();
      if (rects && rects.length) rect = rects[rects.length - 1];
      if (!rect || (rect.top === 0 && rect.bottom === 0)) {
        var host = node.nodeType === 1 ? node : node.parentNode;
        if (host && host.getBoundingClientRect) rect = host.getBoundingClientRect();
      }
      if (!rect) return null;
      var y = window.scrollY || 0;
      var cell = null, block = 'p', n = node.nodeType === 1 ? node : node.parentNode;
      for (var p = n; p && p !== el; p = p.parentNode) {
        if (!cell && (p.nodeName === 'TD' || p.nodeName === 'TH')) cell = p;
        if (/^(H[1-6]|LI|BLOCKQUOTE|PRE)$/.test(p.nodeName) && block === 'p') block = p.nodeName.toLowerCase();
      }
      return { top: Math.round(rect.top + y), bottom: Math.round(rect.bottom + y), cell: cell, block: block };
    }
    function report() {
      raf = 0;
      var info = caretInfo();
      var el = root();
      if (el) {
        var prev = el.querySelectorAll('[data-mee-cell]');
        for (var i = 0; i < prev.length; i++) if (!info || prev[i] !== info.cell) prev[i].removeAttribute('data-mee-cell');
        if (info && info.cell && !info.cell.hasAttribute('data-mee-cell')) info.cell.setAttribute('data-mee-cell', '1');
      }
      if (!info) return;
      var key = info.top + ':' + info.bottom + ':' + !!info.cell + ':' + info.block;
      if (key === lastKey) return;
      lastKey = key;
      post('MEE_CARET', { top: info.top, bottom: info.bottom, inTable: !!info.cell, block: info.block });
    }
    var queue = function () { if (!raf) raf = requestAnimationFrame(report); };
    document.addEventListener('selectionchange', queue);
    document.addEventListener('input', function () { lastKey = ''; queue(); scheduleWide(); }, true);
    document.addEventListener('focusin', function () { lastKey = ''; queue(); });
    document.addEventListener('focusout', function () {
      setTimeout(function () {
        var el = root();
        if (el && document.activeElement !== el) {
          el.querySelectorAll('[data-mee-cell]').forEach(function (c) { c.removeAttribute('data-mee-cell'); });
          lastKey = '';
          post('MEE_CARET', { top: -1, bottom: -1, inTable: false, block: 'p' });
        }
      }, 60);
    });
    window.__meeCaretNudge = function () { lastKey = ''; queue(); };
    // Precise caret moves for the dock's arrow keys (fingers are too
    // wide to hit the gap between two letters).
    window.__meeCaret = function (op) {
      try {
        var el = root();
        var sel = window.getSelection();
        if (!el || !sel || !sel.rangeCount || !el.contains(sel.anchorNode)) return;
        if (op === 'left' || op === 'right' || op === 'wordLeft' || op === 'wordRight') {
          var dir = op === 'left' || op === 'wordLeft' ? 'backward' : 'forward';
          if (!sel.isCollapsed) {
            if (dir === 'backward') sel.collapseToStart(); else sel.collapseToEnd();
          } else {
            sel.modify('move', dir, op.indexOf('word') === 0 ? 'word' : 'character');
          }
        } else if (op === 'selectWord') {
          if (sel.isCollapsed) {
            sel.modify('move', 'forward', 'character');
            sel.modify('move', 'backward', 'word');
            sel.modify('extend', 'forward', 'word');
          } else {
            sel.modify('extend', 'forward', 'word');
          }
        } else if (op === 'deleteWord') {
          if (sel.isCollapsed) sel.modify('extend', 'backward', 'word');
          document.execCommand('delete', false);
        }
        lastKey = '';
        queue();
      } catch (e) {}
    };
    window.addEventListener('resize', scheduleFit);

    // ---- Always somewhere to type ----
    // A free (blank) document on paper holds only our hidden paper
    // marker and the page-settings chip, both contenteditable=false.
    // iPad WebKit then has nowhere to put the caret, so the page took no
    // typing at all. Keep a real paragraph after the last locked block,
    // and send taps on the empty page below the text to the end.
    function locked(n) {
      return n && n.nodeType === 1 && (n.getAttribute('contenteditable') === 'false' ||
        /(^|\\s)(mee-stationery|mee-doc-legend|mee-cover-tools)(\\s|$)/.test(n.className || ''));
    }
    function lastSpot(el) {
      for (var n = el.lastChild; n; n = n.previousSibling) {
        if (n.nodeType === 3 && !n.nodeValue.trim()) continue;
        return locked(n) ? null : n;
      }
      return null;
    }
    function ensureWritable() {
      var el = root();
      if (!el) return;
      if (!lastSpot(el)) {
        var p = document.createElement('p');
        p.appendChild(document.createElement('br'));
        el.appendChild(p);
      }
      markBlank(el);
    }
    // Blank page: show the title / body hints on the empty starter blocks.
    function markBlank(el) {
      var text = (el.innerText || '').replace(/\\s+/g, '');
      var legend = el.querySelector(':scope > .mee-doc-legend');
      if (legend) text = text.replace((legend.innerText || '').replace(/\\s+/g, ''), '');
      var blank = !text && !el.querySelector('img,table,hr,section,svg,li');
      el.classList.toggle('mee-blank', blank);
      // Title typed, body still empty: keep the body hint.
      var ttl = el.querySelector(':scope > h1.mee-free-title');
      var bodyEmpty = false;
      if (ttl && !blank) {
        var rest = (text || '').length - ((ttl.innerText || '').replace(/\\s+/g, '').length);
        bodyEmpty = rest <= 0 && ttl.nextElementSibling && ttl.nextElementSibling.tagName === 'P' && !ttl.nextElementSibling.nextElementSibling;
      }
      el.classList.toggle('mee-body-empty', !!bodyEmpty);
      if (blank && !el.__meePh) {
        el.__meePh = 1;
        var ph = el.getAttribute('placeholder');
        if (ph) el.style.setProperty('--mee-ph', JSON.stringify(ph));
      }
    }
    window.__meeEnsureWritable = ensureWritable;

    // ---- Focus mode (Aa > Writing) ----
    // Every top-level block but the one holding the caret fades back.
    // Done with a generated nth-child rule, so nothing in the document
    // changes (nothing to strip on save).
    var focusOn = false;
    var focusStyle = null;
    function focusTick() {
      if (!focusStyle) {
        focusStyle = document.createElement('style');
        focusStyle.id = 'mee-focus';
        document.head.appendChild(focusStyle);
      }
      if (!focusOn) { focusStyle.textContent = ''; return; }
      var el = root();
      var sel = window.getSelection && window.getSelection();
      var idx = -1;
      if (el && sel && sel.rangeCount) {
        var n = sel.getRangeAt(0).startContainer;
        while (n && n.parentNode && n.parentNode !== el) n = n.parentNode;
        if (n && n.parentNode === el && n.nodeType === 1) idx = Array.prototype.indexOf.call(el.children, n) + 1;
      }
      focusStyle.textContent = '.pell-content > * { transition: opacity .28s ease; }' +
        '.pell-content > :not(.mee-doc-legend):not(.mee-cover-tools):not(.mee-page-break-marker) { opacity: 0.26; }' +
        (idx > 0 ? '.pell-content > :nth-child(' + idx + ') { opacity: 1 !important; }' : '');
    }
    window.__meeFocus = function (on) { focusOn = !!on; focusTick(); };
    document.addEventListener('selectionchange', function () { if (focusOn) focusTick(); });
    document.addEventListener('input', function () { var el = root(); if (el) markBlank(el); }, true);
    document.addEventListener('click', function (e) {
      var el = root();
      if (!el || (e.target !== el && e.target !== document.body && e.target !== document.documentElement)) return;
      var last = lastSpot(el);
      if (!last) { ensureWritable(); last = lastSpot(el); }
      if (!last) return;
      var lb = last.getBoundingClientRect ? last.getBoundingClientRect() : null;
      if (lb && e.clientY < lb.bottom) return; // a tap inside the text: leave it to WebKit
      // A blank free document starts at its title line.
      var ttl = el.classList.contains('mee-blank') && el.querySelector(':scope > h1.mee-free-title');
      if (ttl) last = ttl;
      try {
        el.focus();
        var r = document.createRange();
        r.selectNodeContents(last);
        r.collapse(false);
        var s = window.getSelection();
        s.removeAllRanges();
        s.addRange(r);
      } catch (err) {}
    });

    // Whole-document swaps (load, import, find & replace) don't fire
    // input events, so watch the top level for new blocks too.
    if (window.MutationObserver && root()) {
      new MutationObserver(function () { scheduleFit(); ensureWritable(); }).observe(root(), { childList: true });
    }
    ensureWritable();
    setTimeout(ensureWritable, 400);
    setTimeout(function () { fit(); markWide(); }, 250);
    setTimeout(markWide, 1500);

    // ---- Table bar actions ----
    function place(cell) {
      if (!cell) return;
      var r = document.createRange();
      r.selectNodeContents(cell);
      r.collapse(true);
      var s = window.getSelection();
      s.removeAllRanges();
      s.addRange(r);
    }
    function blank(tag) {
      var c = document.createElement(tag);
      c.innerHTML = '<br>';
      return c;
    }
    function cloneCell(src, tag) {
      var c = blank(tag || src.nodeName.toLowerCase());
      var st = src.getAttribute('style');
      if (st) c.setAttribute('style', st);
      return c;
    }
    window.__meeTable = function (op) {
      try {
        var info = caretInfo();
        var cell = info && info.cell;
        if (!cell) return;
        var tr = cell.parentNode;
        var table = cell.closest('table');
        if (!table || !tr) return;
        var idx = Array.prototype.indexOf.call(tr.cells, cell);
        var rows = table.rows;
        if (op === 'rowBelow' || op === 'rowAbove') {
          var nr = document.createElement('tr');
          var bodyRow = tr.parentNode.nodeName === 'THEAD' ? (table.tBodies[0] && table.tBodies[0].rows[0]) : tr;
          var model = bodyRow || tr;
          for (var i = 0; i < model.cells.length; i++) nr.appendChild(cloneCell(model.cells[i], 'td'));
          if (tr.parentNode.nodeName === 'THEAD') {
            var tb = table.tBodies[0] || table.appendChild(document.createElement('tbody'));
            tb.insertBefore(nr, tb.firstChild);
          } else if (op === 'rowAbove') {
            tr.parentNode.insertBefore(nr, tr);
          } else {
            tr.parentNode.insertBefore(nr, tr.nextSibling);
          }
          place(nr.cells[Math.min(idx, nr.cells.length - 1)]);
        } else if (op === 'colRight' || op === 'colLeft') {
          var target = null;
          for (var r = 0; r < rows.length; r++) {
            var row = rows[r];
            var ref = row.cells[Math.min(idx, row.cells.length - 1)];
            var nc = ref ? cloneCell(ref) : blank('td');
            if (op === 'colLeft') row.insertBefore(nc, ref || null);
            else row.insertBefore(nc, ref ? ref.nextSibling : null);
            if (row === tr) target = nc;
          }
          place(target);
        } else if (op === 'delRow') {
          if (rows.length <= 1) { table.parentNode.removeChild(table); }
          else {
            var ri = Array.prototype.indexOf.call(rows, tr);
            tr.parentNode.removeChild(tr);
            var next = table.rows[Math.min(ri, table.rows.length - 1)];
            if (next) place(next.cells[Math.min(idx, next.cells.length - 1)]);
          }
        } else if (op === 'delCol') {
          if (tr.cells.length <= 1) { table.parentNode.removeChild(table); }
          else {
            for (var r2 = 0; r2 < rows.length; r2++) {
              var c2 = rows[r2].cells[idx];
              if (c2) rows[r2].removeChild(c2);
            }
            place(tr.cells[Math.min(idx, tr.cells.length - 1)]);
          }
        } else if (op === 'delTable') {
          var after = table.nextElementSibling;
          table.parentNode.removeChild(table);
          if (after) place(after);
        } else if (op === 'exit') {
          var nxt = table.nextElementSibling;
          if (!nxt || nxt.querySelector('table') || nxt.nodeName === 'TABLE') {
            nxt = document.createElement('p');
            nxt.innerHTML = '<br>';
            table.parentNode.insertBefore(nxt, table.nextSibling);
          }
          place(nxt);
        }
        markWide();
        lastKey = '';
        fire();
        queue();
      } catch (e) {}
    };
  } catch (e) {}
  true;
})();`;


// Puts every page of a document on its paper. RN calls
// window.__meeStationery({ id, paper, desk, ink? }) to turn it on (null
// turns it off). The sheets follow page breaks, typing and rotation by
// themselves; for each new sheet size the page asks RN for the art
// (MEE_SHEET_SIZES) and RN answers with window.__meeSheetArt(id, map).
export const STATIONERY_SCRIPT = `(() => {
  try {
    if (window.__meeStationery) return;
    var cfg = null;
    var layer = null;
    var arts = {};   // "WxH" -> data: URL of the paper at that size
    var asked = {};
    var queued = false;
    var root = function () { return document.querySelector('.pell-content'); };
    function ensureLayer() {
      if (layer && layer.parentNode) return layer;
      layer = document.getElementById('mee-sheets');
      if (!layer) {
        layer = document.createElement('div');
        layer.id = 'mee-sheets';
        layer.setAttribute('aria-hidden', 'true');
        document.body.insertBefore(layer, document.body.firstChild);
      }
      return layer;
    }
    function layout() {
      queued = false;
      var el = root();
      var L = ensureLayer();
      if (!cfg || !el) { L.innerHTML = ''; if (window.__meeCoverFit) window.__meeCoverFit(); return; }
      var y0 = window.scrollY || 0;
      var x0 = window.scrollX || 0;
      var r = el.getBoundingClientRect();
      var top = r.top + y0;
      var bottom = r.bottom + y0;
      // Cover pages fill their own sheet and get no paper.
      if (window.__meeCoverFit) window.__meeCoverFit();
      var covers = Array.prototype.filter.call(el.children, function (c) { return c.__meeCoverSheet; });
      r = el.getBoundingClientRect();
      top = r.top + y0;
      bottom = r.bottom + y0;
      // On paper the page-settings chip sits on the desk above the first sheet.
      var lg = el.querySelector(':scope > .mee-doc-legend');
      if (lg) top = lg.getBoundingClientRect().bottom + y0 + 6;
      var coverTops = covers.map(function (c) { return c.getBoundingClientRect().top + y0; });
      var cuts = Array.prototype.slice.call(el.querySelectorAll('.mee-page-break-marker'))
        .map(function (m) { var b = m.getBoundingClientRect(); return [b.top + y0, b.bottom + y0]; })
        .filter(function (c) { return c[1] > c[0]; })
        .sort(function (a, b) { return a[0] - b[0]; });
      var spans = [];
      var start = top;
      cuts.forEach(function (c) { spans.push([start, c[0]]); start = c[1]; });
      spans.push([start, bottom]);
      while (L.children.length > spans.length) L.removeChild(L.lastChild);
      while (L.children.length < spans.length) {
        var d = document.createElement('div');
        d.className = 'mee-sheet';
        L.appendChild(d);
      }
      var w = Math.round(r.width);
      // The last sheet is always at least one whole page tall (a page
      // after a cover, or a short last page, used to be a thin strip).
      var lastSp = spans[spans.length - 1];
      var tailNow = parseFloat(el.style.getPropertyValue('--mee-tail')) || 0;
      var want = Math.max(0, Math.round(r.width * 1056 / 816 - (lastSp[1] - lastSp[0] - tailNow)));
      if (Math.abs(want - tailNow) > 2) {
        el.style.setProperty('--mee-tail', want + 'px');
        queue();
        return;
      }
      var missing = [];
      spans.forEach(function (sp, i) {
        var d = L.children[i];
        var h = Math.max(0, sp[1] - sp[0]);
        d.style.left = (r.left + x0) + 'px';
        d.style.top = sp[0] + 'px';
        d.style.width = r.width + 'px';
        d.style.height = h + 'px';
        var isCover = coverTops.some(function (t) { return t >= sp[0] - 12 && t <= sp[0] + 12; });
        d.classList.toggle('mee-sheet-cover', isCover);
        if (isCover) return;
        // The paper is drawn by React Native for each sheet size
        // (rounded, so typing does not redraw it every line).
        var key = w + 'x' + (Math.round(h / 24) * 24);
        var url = arts[key];
        if (url) {
          if (d.__meeKey !== key) { d.style.backgroundImage = 'url("' + url + '")'; d.__meeKey = key; }
        } else if (!asked[key]) {
          asked[key] = 1;
          missing.push(key);
        }
      });
      if (missing.length && window.ReactNativeWebView) {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'MEE_SHEET_SIZES', data: { id: cfg.id, keys: missing } }));
      }
    }
    function queue() {
      if (queued) return;
      queued = true;
      (window.requestAnimationFrame || setTimeout)(layout);
    }
    window.__meeStationery = function (next) {
      if (!next || !cfg || next.id !== cfg.id || next.paper !== cfg.paper) {
        arts = {};
        asked = {};
        if (layer) Array.prototype.forEach.call(layer.children, function (d) { d.__meeKey = ''; d.style.backgroundImage = ''; });
      }
      cfg = next || null;
      var html = document.documentElement;
      if (cfg) {
        html.classList.add('mee-st');
        html.style.setProperty('--mee-st-paper', cfg.paper);
        html.style.setProperty('--mee-st-desk', cfg.desk);
        if (cfg.ink) { html.classList.add('mee-st-ink'); html.style.setProperty('--mee-st-ink', cfg.ink); }
        else html.classList.remove('mee-st-ink');
      } else {
        html.classList.remove('mee-st');
        html.classList.remove('mee-st-ink');
      }
      layout();
      // Fonts and the paginator settle a moment later.
      setTimeout(queue, 120);
      setTimeout(queue, 600);
    };
    // Keep the hidden marker in the document in step with the paper
    // (so saving straight from the page keeps it) and tell pell.
    window.__meeSetPaperMarker = function (markerHtml) {
      var el = root();
      if (!el) return;
      el.querySelectorAll('.mee-stationery').forEach(function (n) { n.parentNode && n.parentNode.removeChild(n); });
      if (markerHtml) {
        var t = document.createElement('div');
        t.innerHTML = markerHtml;
        if (t.firstChild) el.insertBefore(t.firstChild, el.firstChild);
      }
      el.dispatchEvent(new Event('input', { bubbles: true }));
    };
    window.__meeSheetsLayout = queue;
    window.__meeSheetArt = function (id, map) {
      if (!cfg || cfg.id !== id) return;
      for (var k in map) arts[k] = map[k];
      queue();
    };
    var el0 = root();
    if (window.ResizeObserver && el0) new ResizeObserver(queue).observe(el0);
    if (window.MutationObserver && el0) new MutationObserver(queue).observe(el0, { childList: true, subtree: true });
    window.addEventListener('resize', queue);
    if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', queue);
  } catch (e) {}
  true;
})();`;
