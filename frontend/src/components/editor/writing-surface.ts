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
  --mee-pad-x: 22px;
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
    window.addEventListener('resize', scheduleWide);
    // Whole-document swaps (load, import, find & replace) don't fire
    // input events, so watch the top level for new blocks too.
    if (window.MutationObserver && root()) {
      new MutationObserver(scheduleWide).observe(root(), { childList: true });
    }
    setTimeout(markWide, 300);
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
