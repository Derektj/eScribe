// Selection-scoped formatting helpers. These build small JS snippets
// that run in a browser DOM context — either the native RichEditor's
// WebView (via RichEditor.injectJavascript) or the web-only WebEditor
// (via WebEditorHandle.runScript). Both surfaces target the browser
// selection API, so the exact same snippet works cross-platform.
//
// IMPORTANT: every snippet is wrapped in an IIFE so top-level `return`
// statements are legal everywhere. On native RichEditor the raw script
// is injected at the top level of a WebView — without the IIFE a
// `return` outside a function becomes a SyntaxError and the whole
// snippet silently no-ops. That bit us on Blueprint/Author Expo Go
// (size dropdown appeared unresponsive).
//
// Design notes:
//   * document.execCommand("fontSize", …) only accepts the legacy 1-7
//     scale, so we can't ask for "20px" directly. Instead we set
//     fontSize=7 (which produces `font-size: xx-large` or a legacy
//     <font size="7">), then walk the freshly-inserted nodes and
//     rewrite them to the pixel size we actually want.
//   * document.execCommand("fontName", …) with styleWithCSS=true
//     produces inline `font-family` spans — reversible via the same
//     command.

/** Wraps `body` as `(function(){ try { body } catch(e){} })();`. */
function wrapIIFE(body: string): string {
  return `(function(){try{${body}}catch(e){}})();`;
}

/**
 * Applies a font family to the current selection. Also injects the
 * Google Fonts stylesheet for the requested family (once per family)
 * so the font actually renders on both the native WebView and the web
 * contenteditable surface.
 *
 * For writer-uploaded (Carpet "custom-font upload") families there is
 * no Google Fonts URL — pass `customFontUri` instead and the script
 * injects a `@font-face` rule pointing at the local file:// URI so
 * the WebView can render it.
 */
export function fontFamilyScript(
  family: string,
  googleFontsUrl?: string,
  customFontUri?: string,
): string {
  const safe = family.replace(/"/g, '\\"');
  const cssHref = googleFontsUrl ? JSON.stringify(googleFontsUrl) : "null";
  const customUri = customFontUri ? JSON.stringify(customFontUri) : "null";
  return wrapIIFE(`
    var _sel = window.getSelection && window.getSelection();
    var _hasSelection = _sel && _sel.rangeCount > 0 && !_sel.getRangeAt(0).collapsed && _sel.toString().length > 0;
    // Lazy-load the Google Fonts CSS for this family (runs regardless
    // of selection state so the font actually renders when applied
    // document-wide below). Idempotent via a data-attribute key.
    var href = ${cssHref};
    var customUri = ${customUri};
    var key = "gf-" + ${JSON.stringify(safe)}.replace(/[^a-z0-9]/gi, "-").toLowerCase();
    if (href) {
      if (!document.querySelector('link[data-gfkey="' + key + '"]')) {
        var l = document.createElement("link");
        l.rel = "stylesheet";
        l.href = href;
        l.setAttribute("data-gfkey", key);
        document.head.appendChild(l);
      }
    } else if (customUri) {
      // Writer-uploaded family — inject a @font-face rule pointing at
      // the local file URI. Idempotent via the same key.
      if (!document.querySelector('style[data-gfkey="' + key + '"]')) {
        var s = document.createElement("style");
        s.setAttribute("data-gfkey", key);
        s.textContent =
          '@font-face { font-family: "' + ${JSON.stringify(safe)} +
          '"; src: url("' + customUri + '") format("truetype"), ' +
          'url("' + customUri + '") format("opentype"); ' +
          'font-display: swap; }';
        document.head.appendChild(s);
      }
    }
    if (_hasSelection) {
      // Fast path: writer highlighted text first. Apply to the
      // selection only via execCommand — leaves surrounding content
      // alone.
      document.execCommand("styleWithCSS", false, "true");
      document.execCommand("fontName", false, "${safe}");
    } else {
      // Fallback: nothing highlighted → apply to the whole typing
      // surface. On native (react-native-pell-rich-editor) the
      // typing surface is a [contenteditable=true] child of body,
      // not body itself — so setting body.style here is invisible.
      // On the web WebEditor we target the same element and it
      // lands correctly too. Falls back to body when neither is
      // present (defensive).
      var _editable =
        document.querySelector('[contenteditable=true]') ||
        document.body;
      var _fam = '"' + ${JSON.stringify(safe)} +
        '", -apple-system, Georgia, serif';
      try { _editable.style.fontFamily = _fam; } catch (e) {}
      // Also set on body so inherited contexts (e.g. the editor's
      // own placeholder paragraph before any typing) pick it up.
      try { document.body.style.fontFamily = _fam; } catch (e) {}
      // Strip any inline font-family on the direct children of the
      // editable area so the new document-wide family actually
      // shows through on the empty/placeholder paragraph the
      // writer is about to type into. Deeper writer-set families
      // (an explicit span they picked earlier) are left alone.
      try {
        var _topParas = _editable.querySelectorAll(
          ':scope > p, :scope > div, :scope > section > p'
        );
        for (var _pi = 0; _pi < _topParas.length; _pi++) {
          var _pp = _topParas[_pi];
          if (_pp && _pp.style && _pp.style.fontFamily) {
            _pp.style.fontFamily = '';
            if (!_pp.getAttribute('style')) _pp.removeAttribute('style');
          }
        }
      } catch (e) {}
      // Mark the editor dirty so the native/web onChange persists.
      try {
        _editable.dispatchEvent(new Event('input', { bubbles: true }));
      } catch (e) {}
    }
  `);
}

/**
 * Applies an absolute pixel font size to the current selection.
 *
 * Design notes (and why we no longer use execCommand):
 *   * execCommand("fontSize", "7") is the legacy approach, but it has
 *     three bugs that compound and produce the "I picked 72px, text
 *     shrank to miniscule" complaint:
 *       1. Many WebViews ignore styleWithCSS and emit <font size="7">
 *          wrappers that nest around (not replace) existing styled
 *          spans — so the inner span's old pixel size still wins.
 *       2. "xx-large" is roughly 32px no matter which target size we
 *          intended; our rewrite step misses nested cases.
 *       3. Re-applying size over an already-sized selection stacks a
 *          new wrapper, so the smallest innermost font-size wins.
 *
 * The deterministic replacement below:
 *   1. Captures the current Range.
 *   2. extractContents() → DocumentFragment (also splits boundary
 *      elements so we don't bleed styles into unselected text).
 *   3. Recursively strips `font-size` inline styles AND legacy
 *      `size` attributes from every element in the fragment, so no
 *      inner node fights the new wrapper.
 *   4. Wraps the stripped fragment in a single
 *      `<span style="font-size: Xpx;">` wrapper.
 *   5. Reselects the wrapped contents so chained formatting (e.g.
 *      font family right after size) applies to the same text.
 */
export function fontSizeScript(px: number): string {
  const size = Math.max(6, Math.min(400, Math.round(px)));
  return wrapIIFE(`
    var sel = window.getSelection && window.getSelection();
    var hasSelection = sel && sel.rangeCount > 0 && !sel.getRangeAt(0).collapsed && sel.toString().length > 0;
    if (!hasSelection) {
      // Fallback: nothing highlighted → treat this as "change the
      // print size of the whole document". On native (react-native-
      // pell-rich-editor) the typing surface is a
      // [contenteditable=true] child of body, not body itself — so
      // setting body.style was invisible there. Target the actual
      // editable element on both surfaces, and also set body as a
      // belt-and-braces fallback.
      var _editable =
        document.querySelector('[contenteditable=true]') ||
        document.body;
      try { _editable.style.fontSize = "${size}px"; } catch (e) {}
      try { document.body.style.fontSize = "${size}px"; } catch (e) {}
      // Also strip any font-size inline styles from the PLACEHOLDER
      // typing paragraphs (direct children of the editable element
      // or of our tamed cover's wrapper) so the body-level size
      // actually shows up. Writer-added font-size wrappers deeper
      // in the tree are left alone.
      try {
        var topParas = _editable.querySelectorAll(
          ":scope > p, :scope > div, :scope > section > p"
        );
        for (var pi = 0; pi < topParas.length; pi++) {
          var pp = topParas[pi];
          if (pp && pp.style && pp.style.fontSize) {
            pp.style.fontSize = "";
            if (!pp.getAttribute("style")) pp.removeAttribute("style");
          }
        }
      } catch (e) {}
      // Mark the editor dirty so the native/web onChange persists.
      try {
        _editable.dispatchEvent(new Event("input", { bubbles: true }));
      } catch (e) {}
      return;
    }
    var range = sel.getRangeAt(0);

    // Pull the selected content out of the DOM. extractContents
    // intentionally splits any boundary elements so our new wrapper
    // doesn't contaminate neighbors.
    var frag = range.extractContents();

    // Recursively strip any font-size indicators inside the fragment.
    // We keep every OTHER style/attribute untouched (bold, color,
    // font-family, etc.) so size is truly an independent axis.
    function stripSize(node) {
      if (!node) return;
      if (node.nodeType === 1) {
        try {
          if (node.tagName === "FONT" && node.hasAttribute("size")) {
            node.removeAttribute("size");
          }
          if (node.style && node.style.fontSize) {
            node.style.fontSize = "";
            // Clean up a now-empty style attribute so the DOM stays tidy.
            if (!node.getAttribute("style")) node.removeAttribute("style");
          }
        } catch (e) {}
        for (var i = 0; i < node.childNodes.length; i++) {
          stripSize(node.childNodes[i]);
        }
      } else if (node.childNodes) {
        for (var j = 0; j < node.childNodes.length; j++) {
          stripSize(node.childNodes[j]);
        }
      }
    }
    stripSize(frag);

    // Wrap and re-insert.
    var wrap = document.createElement("span");
    wrap.style.fontSize = "${size}px";
    wrap.appendChild(frag);
    range.insertNode(wrap);

    // Reselect the wrapped content so the user can keep chaining
    // formatting (family, color, etc.) without losing the selection.
    var newRange = document.createRange();
    newRange.selectNodeContents(wrap);
    sel.removeAllRanges();
    sel.addRange(newRange);

    // Nudge the editor's change tracker on both surfaces.
    try {
      if (window.ReactNativeWebView) {
        document.dispatchEvent(new Event("input", { bubbles: true }));
      }
    } catch (e) {}
  `);
}

/**
 * Removes any inline font-size on the current selection.
 *
 * Uses the same extract → strip → reinsert pattern as fontSizeScript
 * so it reliably clears nested size wrappers (which the old
 * TreeWalker version missed when wrappers were outside
 * commonAncestorContainer).
 */
export function clearSizeScript(): string {
  return wrapIIFE(`
    var sel = window.getSelection && window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    var range = sel.getRangeAt(0);
    if (range.collapsed) return;

    var frag = range.extractContents();
    function stripSize(node) {
      if (!node) return;
      if (node.nodeType === 1) {
        try {
          if (node.tagName === "FONT" && node.hasAttribute("size")) {
            node.removeAttribute("size");
          }
          if (node.style && node.style.fontSize) {
            node.style.fontSize = "";
            if (!node.getAttribute("style")) node.removeAttribute("style");
          }
        } catch (e) {}
        for (var i = 0; i < node.childNodes.length; i++) {
          stripSize(node.childNodes[i]);
        }
      } else if (node.childNodes) {
        for (var j = 0; j < node.childNodes.length; j++) {
          stripSize(node.childNodes[j]);
        }
      }
    }
    stripSize(frag);
    range.insertNode(frag);

    try {
      if (window.ReactNativeWebView) {
        document.dispatchEvent(new Event("input", { bubbles: true }));
      }
    } catch (e) {}
  `);
}

/**
 * Inserts raw HTML into the document in one of three framings:
 *   * "above" → inserted as a visually-boxed "page" immediately BEFORE
 *               the block containing the caret, plus a print
 *               `page-break-after:always` so printers also break here.
 *   * "below" → same box, inserted immediately AFTER the block
 *               containing the caret, with `page-break-before:always`.
 *   * "same"  → treated as "Under" — the HTML becomes a watermark /
 *               paper layer behind the editable content. Any previous
 *               paper layer is removed so the user can swap covers.
 *
 * We deliberately avoid `document.execCommand("insertHTML", …)` here:
 * it has no notion of block ancestors (so "above"/"below" would end up
 * mid-paragraph) and it can't position content behind the caret for
 * the "Under" use case. Instead we walk the selection to the nearest
 * direct child of the contenteditable and splice via DOM APIs.
 *
 * Used by the "Import Cover" commands on the left rail.
 */
export function insertHtmlScript(
  html: string,
  where: "above" | "below" | "same",
): string {
  const safe = JSON.stringify(html);
  const whereLit = JSON.stringify(where);

  return wrapIIFE(`
    var html = ${safe};
    var where = ${whereLit};
    var editable = document.querySelector('[contenteditable=true]') || document.body;

    // -----------------------------------------------------------------
    // "Under" = cover becomes the paper/background of the editable area
    //
    // DOM layout
    //   <div class="mee-paper-bg">            // positioning host, full opacity
    //     <div class="mee-paper-content">     // cover art, dimmed so it
    //       [stripped cover HTML]             //   never fights the real text
    //     </div>
    //     <div class="mee-paper-tint"/>       // optional brand-colour wash
    //   </div>
    //
    // Splitting the dim-opacity onto '.mee-paper-content' (instead of
    // the parent) means a tint overlay can render at a higher, visible
    // alpha without turning the writer's typed body text into mush.
    //
    // Only the DECORATION layer is kept (SVG shapes, <img>, background
    // divs). All text — HTML text nodes AND <text>/<p>/<h*>/<li>/etc —
    // is stripped so a resume cover's placeholder "Name" / "Email"
    // text doesn't bleed over the user's own typed resume content.
    // -----------------------------------------------------------------
    if (where === "same") {
      // Make the editable area a positioning context.
      var cs = window.getComputedStyle(editable);
      if (cs.position === "static" || !cs.position) {
        editable.style.position = "relative";
      }
      // Replace any previous paper layer so the user can swap covers.
      var prev = editable.querySelector(":scope > .mee-paper-bg");
      // Preserve the current tint (if any) across cover swaps — the
      // writer picked that colour for a reason.
      var preservedTint = null;
      if (prev) {
        preservedTint = prev.querySelector(":scope > .mee-paper-tint");
        if (prev.parentNode) prev.parentNode.removeChild(prev);
      }

      var bg = document.createElement("div");
      bg.className = "mee-paper-bg";
      bg.setAttribute("contenteditable", "false");
      bg.style.cssText = [
        "position:absolute",
        "left:0","top:0","right:0","bottom:0",
        "z-index:0",
        "pointer-events:none",
        "overflow:hidden",
      ].join(";");

      // Cover-art child — this is where opacity lives now.
      var content = document.createElement("div");
      content.className = "mee-paper-content";
      content.style.cssText = [
        "position:absolute",
        "left:0","top:0","right:0","bottom:0",
        "opacity:0.28",
      ].join(";");
      content.innerHTML = html;

      // Strip textual content so we keep only decoration. Walks the
      // tree depth-first; removes all TEXT_NODEs, all SVG <text> /
      // <tspan>, and the common HTML text containers. Decorative
      // containers (div/section/figure) are kept so their background
      // styles survive.
      var TEXT_TAGS = {
        text: 1, tspan: 1,
        p: 1, h1: 1, h2: 1, h3: 1, h4: 1, h5: 1, h6: 1,
        li: 1, ul: 1, ol: 1, a: 1, blockquote: 1, code: 1, pre: 1,
        strong: 1, em: 1, b: 1, i: 1, u: 1, label: 1,
      };
      function stripText(node) {
        if (!node || !node.childNodes) return;
        for (var i = node.childNodes.length - 1; i >= 0; i--) {
          var c = node.childNodes[i];
          if (c.nodeType === 3) {
            c.parentNode.removeChild(c);
          } else if (c.nodeType === 1) {
            var tag = (c.tagName || "").toLowerCase();
            if (TEXT_TAGS[tag]) {
              c.parentNode.removeChild(c);
            } else {
              stripText(c);
            }
          }
        }
      }
      stripText(content);
      bg.appendChild(content);

      // Re-attach the writer's chosen tint on top of the new cover.
      if (preservedTint) bg.appendChild(preservedTint);

      // Must be the FIRST child so the sibling-rule below lifts the
      // real content above it.
      if (editable.firstChild) editable.insertBefore(bg, editable.firstChild);
      else editable.appendChild(bg);

      // Install the stacking rule once per document.
      var styleId = "mee-paper-stacking";
      if (!document.getElementById(styleId)) {
        var s = document.createElement("style");
        s.id = styleId;
        s.textContent =
          "[contenteditable=true]>*:not(.mee-paper-bg){position:relative;z-index:1;}";
        document.head.appendChild(s);
      }

      // Mark dirty so the native/web onChange persists the new HTML.
      editable.dispatchEvent(new Event("input", { bubbles: true }));
      return;
    }

    // -----------------------------------------------------------------
    // "Above" / "Below"
    //
    // A COVER becomes the document's cover page, exactly like a cover
    // picked on the Covers tab: a top-level section.mee-cover at the very
    // top (replacing any cover already there), so the editor's coverFit
    // sizes it to the page and the paper sheets leave it plain. It used
    // to land inside a dashed 900px box, squashed and cropped.
    //
    // A BODY is added as ordinary blocks with a real page break, before
    // (above) or after (below) the paragraph holding the caret.
    // -----------------------------------------------------------------
    var holder = document.createElement("div");
    holder.innerHTML = html.replace(/min-height\\s*:\\s*100vh/gi, "min-height:820px");
    var LOCKED = /(^|\\s)(mee-stationery|mee-doc-legend|mee-cover-tools|mee-running-header|mee-page-break-marker)(\\s|$)/;
    function isLocked(n) { return n && n.nodeType === 1 && LOCKED.test(n.className || ""); }
    var coverEl = null;
    for (var i = 0; i < holder.children.length; i++) {
      var c0 = holder.children[i];
      if (c0.matches && c0.matches("section.mee-cover:not(.mee-cover-frame)")) { coverEl = c0; break; }
    }
    if (coverEl) {
      // Drop the old cover page (and its chip) if the document has one.
      Array.prototype.slice.call(editable.children).forEach(function (n) {
        if (n.matches && n.matches("section.mee-cover:not(.mee-cover-frame)")) {
          var t = n.previousElementSibling;
          if (t && t.classList.contains("mee-cover-tools")) t.parentNode.removeChild(t);
          n.parentNode.removeChild(n);
        }
      });
      var st = coverEl.getAttribute("style") || "";
      if (!/page-break-after/i.test(st)) coverEl.setAttribute("style", st + (st && !/;\\s*$/.test(st) ? ";" : "") + "page-break-after:always;");
      // After the hidden paper marker / page-settings chip, before text.
      var first = editable.firstChild;
      while (first && (isLocked(first) || (first.nodeType === 3 && !first.nodeValue.trim()))) first = first.nextSibling;
      // Anything else that came with the cover (a body) follows it.
      var frag0 = document.createDocumentFragment();
      while (holder.firstChild) frag0.appendChild(holder.firstChild);
      if (first) editable.insertBefore(frag0, first); else editable.appendChild(frag0);
      // Always somewhere to type after the cover.
      var after = coverEl.nextSibling;
      while (after && after.nodeType === 3 && !after.nodeValue.trim()) after = after.nextSibling;
      if (!after) {
        var p0 = document.createElement("p");
        p0.appendChild(document.createElement("br"));
        editable.appendChild(p0);
      }
      if (window.__meeFit) { try { window.__meeFit(); } catch (e2) {} }
      editable.dispatchEvent(new Event("input", { bubbles: true }));
      return;
    }

    // Find the direct child of \`editable\` that holds the caret so the
    // new page lands outside the current paragraph, not mid-text.
    var anchorBlock = null;
    var sel = window.getSelection && window.getSelection();
    if (sel && sel.rangeCount) {
      var node = sel.getRangeAt(0).endContainer;
      while (node && node !== editable && node.parentNode !== editable) {
        node = node.parentNode;
      }
      if (node && node.parentNode === editable && !isLocked(node)) anchorBlock = node;
    }
    var brk = document.createElement("div");
    brk.setAttribute("style", "page-break-after:always;");
    var frag = document.createDocumentFragment();
    if (where === "below") frag.appendChild(brk);
    var firstNew = null;
    while (holder.firstChild) {
      if (!firstNew && holder.firstChild.nodeType === 1) firstNew = holder.firstChild;
      frag.appendChild(holder.firstChild);
    }
    if (where === "above") frag.appendChild(brk);
    if (where === "above") {
      var target = anchorBlock;
      if (!target) {
        target = editable.firstChild;
        while (target && (isLocked(target) || (target.matches && target.matches("section.mee-cover")) || (target.nodeType === 3 && !target.nodeValue.trim()))) target = target.nextSibling;
      }
      if (target) editable.insertBefore(frag, target); else editable.appendChild(frag);
    } else if (anchorBlock && anchorBlock.nextSibling) {
      editable.insertBefore(frag, anchorBlock.nextSibling);
    } else {
      editable.appendChild(frag);
    }
    if (firstNew && firstNew.scrollIntoView) { try { firstNew.scrollIntoView({ block: "start" }); } catch (e4) {} }
    editable.dispatchEvent(new Event("input", { bubbles: true }));
  `);
}

/** Font size options shown in the left-rail dropdown. */
export const FONT_SIZE_STEPS: number[] = [
  10, 11, 12, 13, 14, 15, 16, 18, 20, 22, 24, 28, 32, 36, 42, 48, 56, 64, 72, 96,
];

/**
 * Tints or clears the `.mee-paper-bg` watermark the writer imported
 * as "paper". A tint is rendered as a solid-colour overlay inside
 * `.mee-paper-bg` at an opacity controlled by `strength` (default
 * 0.45) so it's immediately visible on every WebView (iOS, Android,
 * web).
 *
 * We deliberately avoid `mix-blend-mode: multiply` here even though
 * it produces prettier results on Chromium — Android System WebView
 * silently drops the property on some devices and the writer sees
 * nothing happen. A plain semi-transparent wash is predictable.
 *
 * Passing `null` for `color` strips any existing tint and returns
 * the paper to its original palette. If no `.mee-paper-bg` exists
 * yet (no paper has been imported) the script is a no-op.
 *
 * `strength` is a number in `[0, 1]`. Values are clamped. The script
 * also writes the strength onto the DOM element as `data-strength`
 * so a subsequent setPaperTintScript call (e.g. only to change the
 * strength) can read the previous value via querySelector.
 */
export function setPaperTintScript(
  color: string | null,
  strength: number = 0.45,
): string {
  const safeColor = color ? JSON.stringify(color) : "null";
  const clamped = Math.max(0, Math.min(1, strength));
  const safeStrength = JSON.stringify(clamped);
  return wrapIIFE(`
    var editable = document.querySelector('[contenteditable=true]') || document.body;
    var bg = editable.querySelector(':scope > .mee-paper-bg');
    if (!bg) return;

    // Always remove the existing tint overlay first so repeat calls
    // never stack layers on top of each other.
    var prev = bg.querySelector(':scope > .mee-paper-tint');
    if (prev && prev.parentNode) prev.parentNode.removeChild(prev);

    var color = ${safeColor};
    var strength = ${safeStrength};
    if (color) {
      var tint = document.createElement('div');
      tint.className = 'mee-paper-tint';
      tint.setAttribute('contenteditable', 'false');
      tint.setAttribute('data-color', color);
      tint.setAttribute('data-strength', String(strength));
      tint.style.cssText = [
        'position:absolute',
        'left:0','top:0','right:0','bottom:0',
        'background-color:' + color,
        'opacity:' + strength,
        'pointer-events:none',
        'z-index:2',
      ].join(';');
      // Append LAST so it layers over the cover artwork inside .mee-paper-bg.
      bg.appendChild(tint);
    }
    editable.dispatchEvent(new Event('input', { bubbles: true }));
  `);
}

/** Preset brand-palette swatches shown in the paper-tint picker. */
export const PAPER_TINT_SWATCHES: {
  key: string;
  color: string;
  label: string;
}[] = [
  { key: "mee",       color: "#D2642D", label: "MEE orange" },
  { key: "lagoon",    color: "#1F5E5B", label: "Lagoon" },
  { key: "sepia",     color: "#d4a574", label: "Sepia" },
  { key: "indigo",    color: "#6366f1", label: "Indigo" },
  { key: "navy",      color: "#1e3a8a", label: "Navy" },
  { key: "forest",    color: "#15803d", label: "Forest" },
  { key: "teal",      color: "#0d9488", label: "Teal" },
  { key: "crimson",   color: "#b91c1c", label: "Crimson" },
  { key: "rose",      color: "#e11d48", label: "Rose" },
  { key: "amber",     color: "#d97706", label: "Amber" },
  { key: "violet",    color: "#7c3aed", label: "Violet" },
  { key: "slate",     color: "#475569", label: "Slate" },
  { key: "charcoal",  color: "#1f2937", label: "Charcoal" },
  { key: "mint",      color: "#10b981", label: "Mint" },
];
