// Print-time renderer for the Rotation, Page-Numbering, Section,
// Running-header, Footnote and Density pill markers inserted by the
// editor. Splits the document HTML along those markers, wraps segments
// in `<section>` blocks with named CSS `page:` rules so that PDF export
// respects mixed orientation and per-section numbering, and emits the
// right counter-style + counter-reset for each section.

import type {
  PageNumCommand,
  PageNumStyle,
  RotationMode,
  SectionNumbering,
} from "./editor-commands";

type Rotation = "portrait" | "landscape";

const STYLE_TO_CSS: Record<PageNumStyle, string> = {
  "1": "decimal",
  i: "lower-roman",
  I: "upper-roman",
  a: "lower-alpha",
  A: "upper-alpha",
};

const NUMBERING_TO_CSS: Record<SectionNumbering, string> = {
  "1": "decimal",
  i: "lower-roman",
  I: "upper-roman",
  a: "lower-alpha",
  A: "upper-alpha",
};

const LOC_TO_CSS: Record<string, string> = {
  topLeft: "top-left",
  topCenter: "top-center",
  topRight: "top-right",
  bottomLeft: "bottom-left",
  bottomCenter: "bottom-center",
  bottomRight: "bottom-right",
};

interface RotationSegment {
  html: string;
  rotation: Rotation;
}

// Split the HTML into segments based on rotation pill markers.
// The first segment inherits the document's default rotation (portrait).
// Each subsequent segment is derived from the marker that started it.
export function splitByRotation(html: string, defaultRotation: Rotation = "portrait"): RotationSegment[] {
  const marker = /<span[^>]*data-mee-cmd="rotate"[^>]*data-mee-mode="([^"]+)"[^>]*>[\s\S]*?<\/span>(?:&nbsp;)?/gi;
  const segments: RotationSegment[] = [];
  let lastIndex = 0;
  let currentRotation: Rotation = defaultRotation;
  let m: RegExpExecArray | null;

  while ((m = marker.exec(html)) !== null) {
    const before = html.slice(lastIndex, m.index);
    if (before.length > 0) {
      segments.push({ html: before, rotation: currentRotation });
    }
    const mode = m[1] as RotationMode;
    if (mode === "lock-landscape") currentRotation = "landscape";
    else if (mode === "lock-portrait") currentRotation = "portrait";
    else currentRotation = defaultRotation;
    lastIndex = m.index + m[0].length;
  }
  const tail = html.slice(lastIndex);
  if (tail.length > 0 || segments.length === 0) {
    segments.push({ html: tail, rotation: currentRotation });
  }
  return segments;
}

// Extract the first page-number pill so we can set the document's
// counter style + optional start value. Later markers are recorded as
// informational HTML comments — future work can honour mid-document
// changes via multiple counters.
export interface PageNumConfig {
  style: PageNumStyle;
  command: PageNumCommand;
  startAt?: number;
  suppress: boolean;
}

export function extractPageNumConfig(html: string): PageNumConfig | null {
  const pill = /<span[^>]*data-mee-cmd="pgnum"[^>]*>[\s\S]*?<\/span>/i;
  const m = html.match(pill);
  if (!m) return null;
  const raw = m[0];
  const styleMatch = raw.match(/data-mee-style="([^"]+)"/i);
  const cmdMatch = raw.match(/data-mee-command="([^"]+)"/i);
  const valueMatch = raw.match(/data-mee-value="([^"]+)"/i);
  const style = (styleMatch?.[1] ?? "1") as PageNumStyle;
  const command = (cmdMatch?.[1] ?? "sequential") as PageNumCommand;
  const startAt = valueMatch ? parseInt(valueMatch[1], 10) : undefined;
  return {
    style,
    command,
    startAt: Number.isFinite(startAt as number) ? (startAt as number) : undefined,
    suppress: command === "suppress",
  };
}

// ---------- Publisher V5 section split ----------
// A "Pub section" is introduced by a section pill and collects every
// subsequent block until the next section pill (or the end of the
// doc). Each section can carry its own numbering style, optional
// counter reset, optional starting number and optional running header
// title. Footnotes referenced inside the section are gathered into a
// footer block appended AT THE END of the section (closest practical
// approximation of per-page footnotes in print — browser `@footnote`
// is not widely supported).

interface PubSection {
  index: number;             // 0-based index
  numbering: SectionNumbering;
  reset: boolean;
  startAt?: number;
  title: string;             // running-header text (optional)
  html: string;              // raw inner HTML (still contains pills)
}

export function splitByPubSections(html: string): PubSection[] {
  const marker = /<span[^>]*data-mee-cmd="section"[^>]*>[\s\S]*?<\/span>(?:&nbsp;)?/gi;
  const sections: PubSection[] = [];
  let lastIndex = 0;
  let currentMeta: Omit<PubSection, "html" | "index"> = {
    numbering: "1",
    reset: false,
    title: "",
  };
  let m: RegExpExecArray | null;

  while ((m = marker.exec(html)) !== null) {
    const before = html.slice(lastIndex, m.index);
    // Push the segment that precedes this marker (first segment uses
    // default meta — decimal numbering, no reset, no title).
    sections.push({ index: sections.length, ...currentMeta, html: before });
    const pill = m[0];
    const nMatch = pill.match(/data-mee-numbering="([^"]+)"/i);
    const rMatch = pill.match(/data-mee-reset="([^"]+)"/i);
    const sMatch = pill.match(/data-mee-start="([^"]+)"/i);
    const tMatch = pill.match(/data-mee-title="([^"]+)"/i);
    currentMeta = {
      numbering: (nMatch?.[1] ?? "1") as SectionNumbering,
      reset: rMatch?.[1] === "1",
      startAt: sMatch ? parseInt(sMatch[1], 10) : undefined,
      title: tMatch?.[1] ? decodeAttr(tMatch[1]) : "",
    };
    lastIndex = m.index + m[0].length;
  }
  const tail = html.slice(lastIndex);
  sections.push({ index: sections.length, ...currentMeta, html: tail });
  return sections;
}

// Extract running-header pills inside a section (they can override the
// section title mid-section). Returns the LAST header text encountered.
export function extractLatestHeader(html: string, fallback: string): string {
  const re = /<span[^>]*data-mee-cmd="header"[^>]*data-mee-text="([^"]*)"[^>]*>[\s\S]*?<\/span>(?:&nbsp;)?/gi;
  let last = fallback;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    last = decodeAttr(m[1]);
  }
  return last;
}

// Chapter autofill: when a section has no explicit title, use the text
// of the first heading (h1..h6) that appears in its HTML as the
// running header. Mirrors `autofillFromNextHeading` in the editor's
// paginator so print output matches on-screen behaviour.
export function autofillHeadingTitle(html: string): string {
  // Stop at the first header pill — if the writer explicitly set one
  // we shouldn't borrow from a nearby heading.
  const stopAt = html.search(/<span[^>]*data-mee-cmd="header"/i);
  const scope = stopAt >= 0 ? html.slice(0, stopAt) : html;
  const m = scope.match(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/i);
  if (!m) return "";
  // Strip inner tags to recover plain text.
  const text = m[1]
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return text.substring(0, 120);
}

function decodeAttr(s: string): string {
  return s
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

// Convert footnote sup pills into real <sup>n</sup> references AND
// collect the note bodies in order so we can append them as a notes
// block. Returns the rewritten HTML + the ordered list of note bodies.
export function renderFootnotes(
  html: string,
  startNum: number,
): { html: string; notes: { num: number; text: string }[] } {
  const notes: { num: number; text: string }[] = [];
  let n = startNum;
  const rewritten = html.replace(
    /<sup[^>]*data-mee-cmd="footnote"[^>]*data-mee-text="([^"]*)"[^>]*>[\s\S]*?<\/sup>/gi,
    (_full, raw: string) => {
      const num = n++;
      notes.push({ num, text: decodeAttr(raw) });
      return `<sup class="mee-print-fn">${num}</sup>`;
    },
  );
  return { html: rewritten, notes };
}

// Strip all pill markers (including Publisher V5 ones) from the HTML
// embedded in the printed document.
export function stripCommandPills(html: string): string {
  return html
    .replace(
      /<span[^>]*data-mee-cmd="(rotate|pgnum|section|header|density)"[^>]*>[\s\S]*?<\/span>(?:&nbsp;)?/gi,
      "",
    )
    // Any remaining footnote sup pills (edge case where renderFootnotes
    // didn't catch them — e.g. they lived inside a nested structure).
    .replace(
      /<sup[^>]*data-mee-cmd="footnote"[^>]*>[\s\S]*?<\/sup>/gi,
      "",
    );
}

// Emit the CSS + body wrappers for a print job.
export function buildPrintCss(params: {
  pageSize: string; // "A4" | "Letter" | ...
  defaultRotation: Rotation;
  hasMixedRotation: boolean;
  pageNumbers: boolean;
  pageNumLocation: string; // one of writer-prefs PageNumLocation
  pageNumConfig: PageNumConfig | null;
  margins: number; // px
  // Publisher sections — one named @page per section when we need to
  // switch numbering style.
  pubSections: PubSection[];
}): { css: string; showNumbers: boolean } {
  const {
    pageSize,
    defaultRotation,
    hasMixedRotation,
    pageNumbers,
    pageNumLocation,
    pageNumConfig,
    margins,
    pubSections,
  } = params;

  const style = pageNumConfig?.style ?? "1";
  const cssStyle = STYLE_TO_CSS[style];
  const cssLocation = LOC_TO_CSS[pageNumLocation] ?? "bottom-center";
  const showNumbers = pageNumbers && !(pageNumConfig?.suppress ?? false);
  const startAt = pageNumConfig?.startAt;

  const numberedPageBlock = (counterStyle: string) =>
    showNumbers
      ? `@${cssLocation} {
      content: counter(page, ${counterStyle});
      font-size: 11px;
      color: #4D4B46;
      padding: 8px;
    }`
      : "";

  // Rotation blocks.
  const rotationBlocks = `
@page portrait {
  size: ${pageSize} portrait;
  margin: ${margins}px;
  ${numberedPageBlock(cssStyle)}
}
@page landscape {
  size: ${pageSize} landscape;
  margin: ${margins}px;
  ${numberedPageBlock(cssStyle)}
}
`;

  // Base @page rule.
  const basePage = `
@page {
  size: ${pageSize} ${defaultRotation};
  margin: ${margins}px;
  ${numberedPageBlock(cssStyle)}
}
`;

  const counterReset = startAt !== undefined
    ? `body { counter-reset: page ${Math.max(0, startAt - 1)}; }`
    : "";

  const rotationSectionCss = hasMixedRotation
    ? `
.mee-section-portrait { page: portrait; page-break-before: always; }
.mee-section-landscape { page: landscape; page-break-before: always; }
.mee-section-portrait:first-of-type,
.mee-section-landscape:first-of-type { page-break-before: auto; }
`
    : "";

  // Publisher section-level @page rules. We skip index 0 (no pill
  // preceded it — base rule applies) and emit a named @page per
  // section with its numbering style.
  const pubPageRules = pubSections
    .slice(1)
    .map((s) => {
      const counter = NUMBERING_TO_CSS[s.numbering];
      return `
@page pub-${s.index} {
  size: ${pageSize} ${defaultRotation};
  margin: ${margins}px;
  ${numberedPageBlock(counter)}
}
.mee-pub-section-${s.index} {
  page: pub-${s.index};
  page-break-before: always;
  ${s.reset ? `counter-reset: page ${Math.max(0, (s.startAt ?? 1) - 1)};` : ""}
}
.mee-pub-section-${s.index} .mee-section-running-header::after {
  /* Running header displayed once at section start. */
}
`;
    })
    .join("\n");

  // Footnote + running-header styling.
  const extras = `
.mee-section-running-header {
  margin: 0 0 1em;
  padding: 4px 8px;
  font-size: 11px;
  letter-spacing: 2px;
  text-transform: uppercase;
  color: #5B4F38;
  border-bottom: 1px solid #C9C7BE;
}
.mee-print-footnotes {
  margin-top: 2em;
  padding-top: 8px;
  border-top: 1px solid #C9C7BE;
  font-size: 11px;
  color: #4D4B46;
  line-height: 1.5;
}
.mee-print-footnotes ol { padding-left: 1.4em; margin: 0; }
sup.mee-print-fn {
  color: #5B4F38;
  font-weight: 700;
}
`;

  return {
    css: [
      basePage,
      rotationBlocks,
      counterReset,
      rotationSectionCss,
      pubPageRules,
      extras,
    ].join("\n"),
    showNumbers,
  };
}

// Wrap segments into printable sections with the correct page: property.
export function wrapSections(segments: RotationSegment[]): string {
  if (segments.length === 1) {
    // Single-rotation doc — no wrapping needed.
    return stripCommandPills(segments[0].html);
  }
  return segments
    .map((s) => {
      const cls =
        s.rotation === "landscape"
          ? "mee-section-landscape"
          : "mee-section-portrait";
      return `<section class="${cls}">${stripCommandPills(s.html)}</section>`;
    })
    .join("\n");
}

// Compose Publisher sections (numbering/header/footnotes) on top of
// the already-rotation-wrapped body. Each section receives its own
// wrapper DIV with the mee-pub-section-<i> class, so the @page rule
// kicks in. Footnotes numbered sequentially across the doc.
export function composePubBody(html: string): string {
  const sections = splitByPubSections(html);
  if (sections.length <= 1) {
    // Single section — still strip footnotes into a block at the end.
    const { html: fnHtml, notes } = renderFootnotes(html, 1);
    const body = stripCommandPills(fnHtml);
    if (notes.length === 0) return body;
    return `${body}<div class="mee-print-footnotes"><ol>${notes
      .map((n) => `<li value="${n.num}">${n.text}</li>`)
      .join("")}</ol></div>`;
  }
  // Multi-section: process each section, carrying footnote numbering
  // sequentially across sections.
  let fnStart = 1;
  const parts = sections.map((s) => {
    // Running header precedence:
    //   1. Explicit <header> pill inside the section (latest wins)
    //   2. Section pill's own title attribute
    //   3. Chapter autofill — first heading in the section
    const autofilled = s.title ? s.title : autofillHeadingTitle(s.html);
    const title = extractLatestHeader(s.html, autofilled);
    const { html: fnHtml, notes } = renderFootnotes(s.html, fnStart);
    fnStart += notes.length;
    const body = stripCommandPills(fnHtml);
    const headerBlock = title
      ? `<div class="mee-section-running-header">${title}</div>`
      : "";
    const footerBlock =
      notes.length > 0
        ? `<div class="mee-print-footnotes"><ol>${notes
            .map((n) => `<li value="${n.num}">${n.text}</li>`)
            .join("")}</ol></div>`
        : "";
    // index 0 has no section pill; render without the wrapper class so
    // it uses the default @page (not pub-0).
    if (s.index === 0) {
      return `${headerBlock}${body}${footerBlock}`;
    }
    return `<section class="mee-pub-section-${s.index}">${headerBlock}${body}${footerBlock}</section>`;
  });
  return parts.join("\n");
}

export interface RenderOptions {
  html: string;
  title: string;
  fontFamily: string;
  fontSize: number;
  pageSize: string;
  defaultRotation: Rotation;
  pageNumbers: boolean;
  pageNumLocation: string;
  margins: number;
}

// Top-level: produce a print-ready HTML string honouring rotation,
// page-number, section, header, footnote and density pills.
export function renderPrintableHtml(opts: RenderOptions): string {
  const segments = splitByRotation(opts.html, opts.defaultRotation);
  const pageNumConfig = extractPageNumConfig(opts.html);
  const pubSections = splitByPubSections(opts.html);
  const hasMixedRotation = segments.some(
    (s) => s.rotation !== opts.defaultRotation,
  );
  const { css } = buildPrintCss({
    pageSize: opts.pageSize,
    defaultRotation: opts.defaultRotation,
    hasMixedRotation,
    pageNumbers: opts.pageNumbers,
    pageNumLocation: opts.pageNumLocation,
    pageNumConfig,
    margins: opts.margins,
    pubSections,
  });
  // Rotation wrap first; then compose Publisher sections (footnotes,
  // running headers, numbering style per section).
  const rotatedBody = wrapSections(segments);
  const body = composePubBody(rotatedBody);
  const safeFamily = opts.fontFamily.replace(/"/g, "");
  const googleFamily = safeFamily.replace(/\s+/g, "+");
  const safeTitle = opts.title.replace(/</g, "&lt;");
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${safeTitle}</title>
<link href="https://fonts.googleapis.com/css2?family=${googleFamily}:ital,wght@0,400;0,700;1,400;1,700&display=swap" rel="stylesheet" />
<style>
${css}
body {
  font-family: "${safeFamily}", -apple-system, BlinkMacSystemFont, Georgia, serif;
  font-size: ${opts.fontSize}px;
  line-height: 1.6;
  color: #1C1C1A;
  margin: 0;
}
h1, h2, h3 { color: #1C1C1A; }
h1 { font-size: ${opts.fontSize * 2.0}px; margin: 0.5em 0 0.4em; }
h1.mee-free-title { font-size: ${opts.fontSize * 2.15}px; font-weight: 800; letter-spacing: -0.02em; }
h2 { font-size: ${opts.fontSize * 1.6}px; margin: 0.5em 0 0.4em; }
h3 { font-size: ${opts.fontSize * 1.3}px; margin: 0.5em 0 0.4em; }
p { margin: 0.5em 0; }
ul, ol { padding-left: 1.4em; }
blockquote { margin: 0.5em 0; padding-left: 1em; border-left: 3px solid #C9C7BE; color: #4D4B46; }
section { break-inside: auto; }

/* Density scope classes still render in print. */
.mee-density-compact { font-size: 0.9em; line-height: 1.4; }
.mee-density-comfortable { font-size: 1em; line-height: 1.6; }
.mee-density-roomy { font-size: 1.1em; line-height: 1.8; }

/* ---------- Pagination keep-together rules ---------- */
h1, h2, h3, h4, h5, h6 {
  break-after: avoid;
  page-break-after: avoid;
  break-inside: avoid;
  page-break-inside: avoid;
}
p, li, blockquote {
  orphans: 3;
  widows: 3;
}
img, figure, figcaption {
  break-inside: avoid;
  page-break-inside: avoid;
}
tr, th, td {
  break-inside: avoid;
  page-break-inside: avoid;
}
thead { display: table-header-group; }
tfoot { display: table-footer-group; }
</style>
</head>
<body>
${body || "<p></p>"}
</body>
</html>`;
}
