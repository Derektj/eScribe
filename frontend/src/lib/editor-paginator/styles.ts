// All pagination-related CSS strings consumed by the editor WebView
// and injected at mount time. Lives in its own file so the paginator
// visuals can evolve without touching the editor screen.

export const PAGINATOR_CSS = `
      /* Page width lock / page-frame body rules used to live here.
         They were nested inside pell's .pell-content block, so they
         never applied; now that this sheet is a real top-level style
         they would paint the paper beige in every reading theme, so
         they are gone. Page gaps are styled in writing-surface.ts. */

      /* ---------- App-wide "— page break —" divider ---------- */
      .mee-page-break-marker {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 10px;
        margin: 4px -4px 4px;
        padding: 8px 16px;
        text-align: center;
        font-family: -apple-system, system-ui, sans-serif;
        font-size: 10px;
        letter-spacing: 3px;
        font-weight: 800;
        color: #9B8E7A;
        text-transform: uppercase;
        pointer-events: none;
        user-select: none;
        border-top: 1px dashed #B9AF97;
        border-bottom: 1px dashed #B9AF97;
        background: repeating-linear-gradient(
          90deg,
          transparent 0,
          transparent 10px,
          rgba(185, 175, 151, 0.12) 10px,
          rgba(185, 175, 151, 0.12) 11px
        );
        position: relative;
      }
      .mee-page-break-marker .mee-pg-head {
        max-width: 50%;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        color: #5B4F38;
        letter-spacing: 2px;
      }
      /* Running page-number badge injected on the divider's right side. */
      .mee-page-break-marker .mee-pg-num {
        position: absolute;
        right: 14px;
        padding: 2px 10px;
        background: rgba(255,255,255,0.75);
        border: 1px solid rgba(185, 175, 151, 0.4);
        border-radius: 999px;
        color: #5B4F38;
        font-size: 10px;
        letter-spacing: 1.5px;
      }

      /* ---------- Per-page running header injected ABOVE the content
         of each page (after a divider). A faint tinted strip. */
      .mee-running-header {
        display: block;
        margin: 2px -4px 10px;
        padding: 4px 16px 6px;
        text-align: center;
        font-family: -apple-system, system-ui, sans-serif;
        font-size: 11px;
        letter-spacing: 2px;
        font-weight: 600;
        color: #7A6E55;
        text-transform: uppercase;
        border-bottom: 1px solid rgba(185, 175, 151, 0.5);
        user-select: none;
        pointer-events: none;
      }

      /* ---------- Per-page footnotes block injected BEFORE each
         divider (so the notes sit at the bottom of their page). */
      .mee-footnotes {
        margin: 12px -4px 4px;
        padding: 8px 14px;
        border-top: 1px solid rgba(185, 175, 151, 0.5);
        background: rgba(255, 253, 247, 0.6);
        color: #4D4B46;
        font-size: 12px;
        line-height: 1.5;
        user-select: none;
        pointer-events: none;
      }
      .mee-footnotes ol {
        margin: 0;
        padding-left: 1.4em;
      }
      .mee-footnotes li {
        margin-bottom: 2px;
      }

      /* ---------- Density scope: in-doc density pill effect. */
      .mee-density-compact { font-size: 0.9em; line-height: 1.4; }
      .mee-density-comfortable { font-size: 1em; line-height: 1.6; }
      .mee-density-roomy { font-size: 1.1em; line-height: 1.8; }

      @media print {
        .mee-page-break-marker { display: none !important; }
        .mee-running-header { display: none !important; }
        .mee-doc-legend { display: none !important; }
      }

      /* ---------- Doc-state legend chip ---------- */
      .mee-doc-legend {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px;
        margin: 0 0 20px 0;
        padding: 8px 12px;
        border: 1px dashed #B9AF97;
        border-radius: 3px;
        background: rgba(185, 175, 151, 0.08);
        color: #7A6E55;
        font-family: -apple-system, system-ui, sans-serif;
        font-size: 10px;
        letter-spacing: 1.5px;
        font-weight: 700;
        text-transform: uppercase;
        user-select: none;
        pointer-events: none;
        line-height: 1.6;
      }
      .mee-doc-legend .mee-legend-label {
        color: #9B8E7A;
        margin-right: 6px;
      }
      .mee-doc-legend .mee-legend-pill {
        display: inline-block;
        padding: 2px 8px;
        background: rgba(255,255,255,0.6);
        border: 1px solid rgba(185, 175, 151, 0.4);
        border-radius: 999px;
        color: #5B4F38;
        margin-right: 10px;
      }
`;
