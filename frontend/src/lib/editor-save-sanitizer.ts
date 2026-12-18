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
  // For each continuation table, extract its <tr> rows and append
  // them to the origin table's last tbody. Then remove the entire
  // continuation table from the string.
  const contRe = /<table[^>]*data-mee-split-continuation="([^"]+)"[^>]*>([\s\S]*?)<\/table>/gi;
  const rowsBySplitId = new Map<string, string>();
  let withoutCont = html.replace(contRe, (_full, id: string, inner: string) => {
    // Extract the inner <tr>…</tr> rows (ignore thead/tfoot wrappers
    // since the thead was cloned from the origin).
    const trRe = /<tr[\s\S]*?<\/tr>/gi;
    const bodyMatch = inner.match(/<tbody[^>]*>([\s\S]*?)<\/tbody>/i);
    const source = bodyMatch ? bodyMatch[1] : inner;
    const rows = source.match(trRe) || [];
    rowsBySplitId.set(id, rows.join(""));
    return "";
  });
  if (rowsBySplitId.size === 0) return withoutCont;
  // Append the recovered rows to the matching origin table.
  rowsBySplitId.forEach((rows, id) => {
    const originRe = new RegExp(
      `(<table[^>]*data-mee-split-origin="${id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"[^>]*>)([\\s\\S]*?)(<\\/table>)`,
      "i",
    );
    withoutCont = withoutCont.replace(originRe, (_m, open, inner, close) => {
      // Try to insert inside the last </tbody>, else before </table>.
      const tbodyClose = inner.lastIndexOf("</tbody>");
      let patched;
      if (tbodyClose >= 0) {
        patched = inner.slice(0, tbodyClose) + rows + inner.slice(tbodyClose);
      } else {
        patched = inner + rows;
      }
      return open + patched + close;
    });
  });
  return withoutCont;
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
