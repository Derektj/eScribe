// Cover page fit for the document editor.
//
// Every bundled cover is designed on a full-size page (the same
// 940 px wide canvas the Covers tab preview uses, with 56 px padding
// and 72–110 px titles). Dropped raw into a phone-width editor those
// sizes overflow, the title wraps letter by letter and the page
// collapses to the height of its text, so the cover looks broken.
//
// Instead we lay each cover out at its design size, with a real page
// shape (A4, portrait or landscape), centre its content vertically, and
// scale the whole page down with CSS `zoom` to the editor's text width.
// The writer sees exactly what the Covers preview showed, as a page.
//
// The scale lives in CSS variables on <html>, which is never part of
// the saved document, so nothing here leaks into the stored HTML,
// print or export.

/** Design width of a portrait cover, matches buildCoverPreviewHtml. */
export const COVER_DESIGN_W = 940;
/** Design width of a landscape cover, matches buildCoverPreviewHtml. */
export const COVER_DESIGN_W_LANDSCAPE = 1100;
const A4 = 1.4142;

// Injected as the editor's top-level stylesheet (editorStyle.cssText).
export const COVER_FIT_CSS = `
  /* A cover is one page: laid out at design size, then zoomed to fit. */
  section.mee-cover {
    display: table-cell !important;   /* vertical centring that keeps
                                         the template's margin collapsing */
    vertical-align: middle !important;
    box-sizing: border-box !important;
    width: ${COVER_DESIGN_W}px !important;
    max-width: none !important;
    height: ${Math.round(COVER_DESIGN_W * A4)}px !important;
    min-height: 0 !important;
    zoom: var(--mee-cz, 0.35);
    /* Hairline page edge + soft lift so a cream cover still reads as a
       page on the cream editor paper. Scaled by zoom (~1px on phone). */
    box-shadow: 0 0 0 2px rgba(60, 45, 25, 0.10), 0 14px 40px rgba(43, 26, 16, 0.10);
    border-radius: 12px;
    overflow: hidden;
  }
  section.mee-cover.mee-cover-landscape {
    width: ${COVER_DESIGN_W_LANDSCAPE}px !important;
    height: ${Math.round(COVER_DESIGN_W_LANDSCAPE / A4)}px !important;
    zoom: var(--mee-czl, 0.3);
  }
  /* Content taller than a page (long titles) grows the page instead of
     being cut off: a table cell treats height as a minimum. */

  /* Full-bleed covers (Proposal's colour band) stretch their layout
     table to the page height, like on paper. */
  section.mee-cover > table[style*="min-height"] {
    height: 100% !important;
    min-height: 0 !important;
  }

  /* Photo covers size their artwork in em and fill the page with
     absolute layers, so keep them at text scale with a page shape. */
  section.mee-cover.mee-cover-art {
    display: block !important;
    width: auto !important;
    height: auto !important;
    aspect-ratio: 1 / ${A4};
    zoom: 1;
  }
  section.mee-cover.mee-cover-art.mee-cover-landscape { aspect-ratio: ${A4} / 1; }

  /* Continued frame (résumé / letter): natural height, no 820px wall. */
  section.mee-cover-frame { min-height: 0 !important; margin-top: 14px; border-radius: 4px; }
`;

// Computes the zoom from the editor's real text width. Re-runs when the
// width changes (rotation, page width lock, split view).
export const COVER_FIT_SCRIPT = `
(function () {
  if (window.__meeCoverFit) { window.__meeCoverFit(); return; }
  function fit() {
    var el = document.querySelector('.pell-content') || document.body;
    var cs = window.getComputedStyle(el);
    var w = el.clientWidth - parseFloat(cs.paddingLeft || 0) - parseFloat(cs.paddingRight || 0);
    if (!(w > 40)) return;
    var r = document.documentElement.style;
    r.setProperty('--mee-cz', (w / ${COVER_DESIGN_W}).toFixed(4));
    r.setProperty('--mee-czl', (w / ${COVER_DESIGN_W_LANDSCAPE}).toFixed(4));
  }
  window.__meeCoverFit = fit;
  fit();
  window.addEventListener('resize', fit);
  try {
    var target = document.querySelector('.pell-content') || document.body;
    if (window.ResizeObserver) new ResizeObserver(fit).observe(target);
  } catch (e) {}
  setTimeout(fit, 250);
})();
true;
`;
