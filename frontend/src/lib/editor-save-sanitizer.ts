// Save-time HTML sanitizer for the editor.
//
// The editor's WebView paginator injects a number of runtime-only
// annotations into the DOM so that pages render with the right
// legend chip, page-break markers, running headers, footnote
// footers, and so on. These are view-only — they must never be
// persisted to the backend or leak into exports.
//
// Two problems to solve before a save:
//   1) The paginator splits long tables into origin + continuation
//      pairs so a page break can land between rows. We stitch those
//      back into a single <table> here.
//   2) Every transient class/attribute injected by the paginator is
//      stripped, so the stored HTML is a complete, publishable doc.
//
// This module is pure — no React, no editor refs. Call `stripDocLegend`
// from the editor's save pipeline just before shipping HTML to the API.

/**
 * Merges any runtime-split tables back into a single table. The
 * paginator emits an origin table (`data-mee-split-origin="X"`) and
 * one or more continuation tables (`data-mee-split-continuation="X"`)
 * so page breaks can land between rows. We parse row-group markers by
 * string scan rather than wiring up a full HTML parser; templates we
 * support use well-formed `<tbody>` or implicit tbody and both are
 * handled.
 */
export function undoTableSplits(html: string): string {
  if (!html || html.indexOf("data-mee-split-continuation") === -1) return html;
  // Walk from the last continuation back to the first. A long table can
  // run over several pages, and every piece belongs to the same origin.
  const openRe = /<table\b[^>]*\bdata-mee-split-continuation="([^"]+)"[^>]*>/gi;
  const pieces = Array.from(html.matchAll(openRe));
  let out = html;
  for (let i = pieces.length - 1; i >= 0; i--) {
    const at = pieces[i].index;
    const id = pieces[i][1];
    const end = tableEnd(out, at);
    if (end === -1) continue;
    const before = out.slice(0, at);
    const rows = bodyRows(out.slice(at, end));
    const after = out.slice(end);

    // The piece just before this one (same id), or the origin.
    const prev = Math.max(
      before.lastIndexOf(`data-mee-split-continuation="${id}"`),
      before.lastIndexOf(`data-mee-split-origin="${id}"`),
    );
    const prevOpen = prev === -1 ? -1 : before.lastIndexOf("<table", prev);
    const prevEnd = prevOpen === -1 ? -1 : tableEnd(before, prevOpen);
    // No owner left (the writer deleted it): keep the rows as they are.
    if (prevEnd === -1) continue;
    const table = before.slice(prevOpen, prevEnd);
    const spot = /<\/tbody\s*>\s*(?:<tfoot\b[\s\S]*<\/tfoot\s*>\s*)?<\/table\s*>$/i.exec(table);
    const insertAt = prevOpen + (spot ? spot.index : table.lastIndexOf("</"));
    out = before.slice(0, insertAt) + rows + before.slice(insertAt) + after;
  }
  return out;
}

/** Index just past the </table> that closes the table opening at `at`. */
function tableEnd(html: string, at: number): number {
  const re = /<(\/?)table\b[^>]*>/gi;
  re.lastIndex = at;
  let depth = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    depth += m[1] ? -1 : 1;
    if (depth === 0) return re.lastIndex;
  }
  return -1;
}

/** The rows of a continuation piece, without the copied heading row. */
function bodyRows(table: string): string {
  return table
    .replace(/^<table\b[^>]*>/i, "")
    .replace(/<\/table\s*>$/i, "")
    .replace(/^\s*<thead\b[\s\S]*?<\/thead\s*>/i, "")
    .replace(/^\s*<tbody\b[^>]*>/i, "")
    .replace(/<\/tbody\s*>\s*$/i, "");
}

/**
 * Strips every runtime-only annotation the paginator injected into the
 * DOM so the saved HTML is a complete, publishable document:
 *   • `mee-doc-legend` chip (small floating "page N of M" tag)
 *   • `data-mee-legend` divs (same purpose, older markup)
 *   • `mee-page-break-marker` separators
 *   • `mee-running-header` chrome on paginated pages
 *   • `mee-footnotes` footer block
 *   • `data-mee-split-origin/continuation` attributes (after the
 *     split tables have been stitched back by `undoTableSplits`)
 *   • `data-mee-density-tagged` markers from mid-doc density pills
 *   • `data-mee-edit-request` — transient pill edit requests
 *   • `mee-density-{compact,comfortable,roomy}` transient classes
 *   • `data-mee-cell` / `data-mee-wide` — caret-cell and wide-table
 *     marks from the writing surface
 */
export function stripDocLegend(html: string): string {
  if (!html) return html;
  // First merge split tables back, THEN strip view-only chips so the
  // stored HTML is a complete, publishable document.
  let out = undoTableSplits(html);
  out = out
    .replace(/<div\s+[^>]*class="[^"]*mee-doc-legend[^"]*"[^>]*>[\s\S]*?<\/div>\s*/gi, "")
    .replace(/<div\s+[^>]*data-mee-legend[^>]*>[\s\S]*?<\/div>\s*/gi, "")
    .replace(/<div\s+[^>]*class="[^"]*mee-page-break-marker[^"]*"[^>]*>[\s\S]*?<\/div>\s*/gi, "")
    .replace(/<div\s+[^>]*class="[^"]*mee-running-header[^"]*"[^>]*>[\s\S]*?<\/div>\s*/gi, "")
    .replace(/<div\s+[^>]*class="[^"]*mee-cover-tools[^"]*"[^>]*>[\s\S]*?<\/div>\s*/gi, "")
    .replace(/<div\s+[^>]*class="[^"]*mee-footnotes[^"]*"[^>]*>[\s\S]*?<\/div>\s*/gi, "")
    .replace(/\s+data-mee-split-(?:origin|continuation)="[^"]*"/gi, "")
    .replace(/\s+data-mee-density-tagged="[^"]*"/gi, "")
    .replace(/\s+data-mee-edit-request="[^"]*"/gi, "")
    // Editor-only marks from writing-surface.ts: the table cell holding
    // the caret, and tables that scroll sideways on a phone.
    .replace(/\s+data-mee-(?:cell|wide|fit|flow|bleed|bleed-end|cv)="[^"]*"/gi, "");
  // Also unwrap any density-tagged classes added as transient scopes
  // (they live on the writer's actual blocks, not injected siblings).
  out = out.replace(
    / class="([^"]*)\bmee-density-(?:compact|comfortable|roomy)\b([^"]*)"/gi,
    (_m, before: string, after: string) => {
      const cleaned = `${before} ${after}`.replace(/\s+/g, " ").trim();
      return cleaned ? ` class="${cleaned}"` : "";
    },
  );
  return out;
}
