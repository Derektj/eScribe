// .docx → HTML parser (Studio+ tier feature).
//
// A .docx file is a zip archive containing `word/document.xml`. We load the
// archive with jszip, grab the document XML, then walk `<w:p>`, `<w:r>` and
// `<w:tbl>` nodes to rebuild the writer's content as clean HTML.
//
// Scope: paragraphs, headings, runs with bold / italic / underline / strike,
// bullet & numbered lists (with real numFmt fidelity), line breaks, basic
// tables, embedded images (encoded as data URIs), and hyperlinks with their
// actual targets resolved from `_rels/document.xml.rels`.

import type JSZip from "jszip";

// jszip is only needed when someone imports a .docx, so it loads then
// instead of at app start.
async function zipLib(): Promise<typeof JSZip> {
  const m = (await import("jszip")) as unknown as { default?: typeof JSZip };
  return (m.default ?? m) as typeof JSZip;
}
import { File, Paths } from "expo-file-system";
import * as FileSystem from "expo-file-system/legacy";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import { Platform } from "react-native";

// ---------- Public API ----------

export interface DocxParseResult {
  html: string;
  text: string;
  paragraphCount: number;
  imageCount: number;
  linkCount: number;
}

// Load a .docx from an app-local file URI (as returned by
// `expo-document-picker` on native) or an object URL / blob URL (web).
export async function parseDocxFromUri(uri: string): Promise<DocxParseResult> {
  const zip = await loadZip(uri);
  return parseZip(zip);
}

// Parse a .docx already in memory. Handy for tests + future paste-import.
export async function parseDocxFromArrayBuffer(
  buf: ArrayBuffer,
): Promise<DocxParseResult> {
  const zip = await (await zipLib()).loadAsync(buf);
  return parseZip(zip);
}

// ---------- Loaders ----------

async function loadZip(uri: string): Promise<JSZip> {
  if (Platform.OS === "web") {
    const res = await fetch(uri);
    const buf = await res.arrayBuffer();
    return (await zipLib()).loadAsync(buf);
  }
  // Native: read the raw bytes natively. This used to read the file as
  // one giant base64 string and make jszip decode it in JavaScript,
  // which was the bulk of the 30-second wait on larger .docx files.
  try {
    const bytes = await new File(uri).bytes();
    return (await zipLib()).loadAsync(bytes);
  } catch {
    const base64 = await FileSystem.readAsStringAsync(uri, {
      encoding: FileSystem.EncodingType.Base64,
    });
    return (await zipLib()).loadAsync(base64, { base64: true });
  }
}

// Ordered numbering format supported by the parser. Anything we don't
// recognise falls back to `bullet` visually.
type NumFmt =
  | "bullet"
  | "decimal"
  | "lowerRoman"
  | "upperRoman"
  | "lowerLetter"
  | "upperLetter";

interface ParseCtx {
  // rId → hyperlink target URL
  hyperlinks: Map<string, string>;
  // rId → image data URI (data:image/png;base64,...)
  media: Map<string, string>;
  // numId → { level → NumFmt } (we key by "numId:ilvl"; ilvl defaults to 0)
  numbering: Map<string, NumFmt>;
}

async function parseZip(zip: JSZip): Promise<DocxParseResult> {
  const docFile = zip.file("word/document.xml");
  if (!docFile) {
    throw new Error("not-a-docx");
  }
  const xml = await docFile.async("string");

  const ctx: ParseCtx = {
    hyperlinks: new Map(),
    media: new Map(),
    numbering: new Map(),
  };

  // ---- Relationships (hyperlinks + image ids) ----
  const relsFile = zip.file("word/_rels/document.xml.rels");
  const relsXml = relsFile ? await relsFile.async("string") : "";
  const imageRels = new Map<string, string>(); // rId → target path (e.g. "media/image1.png")
  if (relsXml) {
    const relRe = /<Relationship\s+([^>]+)\/>/g;
    let m: RegExpExecArray | null;
    while ((m = relRe.exec(relsXml)) !== null) {
      const attrs = m[1];
      const idM = attrs.match(/Id="([^"]+)"/);
      const typeM = attrs.match(/Type="([^"]+)"/);
      const targetM = attrs.match(/Target="([^"]+)"/);
      if (!idM || !typeM || !targetM) continue;
      const type = typeM[1];
      if (type.endsWith("/hyperlink")) {
        ctx.hyperlinks.set(idM[1], decodeXmlEntities(targetM[1]));
      } else if (type.endsWith("/image")) {
        imageRels.set(idM[1], targetM[1]);
      }
    }
  }

  // ---- Media → data URIs ----
  // All images are converted in parallel, natively where possible
  // (see imageToDataUri). Phone photos inside Word files are often
  // 3–5 MB each; shrinking them keeps the document light enough to
  // open, save and sync quickly.
  const mediaJobs: Promise<void>[] = [];
  for (const [rId, target] of imageRels) {
    // Target is usually "media/image1.png"; resolve relative to word/.
    const path = target.startsWith("/")
      ? target.slice(1)
      : `word/${target.replace(/^\.\//, "")}`;
    const file = zip.file(path);
    if (!file) continue;
    mediaJobs.push(
      imageToDataUri(file, path).then((uri) => {
        if (uri) ctx.media.set(rId, uri);
      }),
    );
  }
  await Promise.all(mediaJobs);

  // ---- Numbering ----
  const numFile = zip.file("word/numbering.xml");
  if (numFile) {
    const numXml = await numFile.async("string");
    // Parse abstractNum: abstractNumId → { level → numFmt }
    const abstractMap = new Map<string, Map<string, NumFmt>>();
    const absRe =
      /<w:abstractNum\s+w:abstractNumId="([^"]+)"[^>]*>([\s\S]*?)<\/w:abstractNum>/g;
    let am: RegExpExecArray | null;
    while ((am = absRe.exec(numXml)) !== null) {
      const absId = am[1];
      const inner = am[2];
      const lvlMap = new Map<string, NumFmt>();
      const lvlRe =
        /<w:lvl\s+w:ilvl="([^"]+)"[^>]*>([\s\S]*?)<\/w:lvl>/g;
      let lm: RegExpExecArray | null;
      while ((lm = lvlRe.exec(inner)) !== null) {
        const ilvl = lm[1];
        const lvlXml = lm[2];
        const fmtM = lvlXml.match(/<w:numFmt\s+w:val="([^"]+)"/i);
        const fmt = fmtM ? normaliseFmt(fmtM[1]) : "bullet";
        lvlMap.set(ilvl, fmt);
      }
      abstractMap.set(absId, lvlMap);
    }
    // Parse num: numId → abstractNumId, then resolve.
    const numRe =
      /<w:num\s+w:numId="([^"]+)"[^>]*>([\s\S]*?)<\/w:num>/g;
    let nm: RegExpExecArray | null;
    while ((nm = numRe.exec(numXml)) !== null) {
      const numId = nm[1];
      const inner = nm[2];
      const absM = inner.match(/<w:abstractNumId\s+w:val="([^"]+)"/i);
      if (!absM) continue;
      const abs = abstractMap.get(absM[1]);
      if (!abs) continue;
      // Store per-level in the map with composite key "numId:ilvl".
      for (const [ilvl, fmt] of abs) {
        ctx.numbering.set(`${numId}:${ilvl}`, fmt);
      }
      // Also default lookup by numId → level 0.
      if (abs.get("0")) ctx.numbering.set(numId, abs.get("0")!);
    }
  }

  return xmlToHtml(xml, ctx);
}

function normaliseFmt(v: string): NumFmt {
  const s = v.toLowerCase();
  if (s === "decimal") return "decimal";
  if (s === "lowerroman") return "lowerRoman";
  if (s === "upperroman") return "upperRoman";
  if (s === "lowerletter") return "lowerLetter";
  if (s === "upperletter") return "upperLetter";
  return "bullet";
}

function mimeFromExt(path: string): string {
  const ext = path.toLowerCase().split(".").pop() ?? "";
  switch (ext) {
    case "png":
      return "image/png";
    case "jpg":
    case "jpeg":
      return "image/jpeg";
    case "gif":
      return "image/gif";
    case "webp":
      return "image/webp";
    case "svg":
      return "image/svg+xml";
    case "bmp":
      return "image/bmp";
    case "tif":
    case "tiff":
      return "image/tiff";
    default:
      return "application/octet-stream";
  }
}

// Longest edge we keep for embedded photos: sharp on A4/Letter print.
const MAX_IMAGE_EDGE = 1600;
// Images smaller than this are embedded as-is (no re-encode needed).
const SMALL_IMAGE_BYTES = 250 * 1024;
const RESIZABLE = new Set(["png", "jpg", "jpeg", "webp", "heic", "heif"]);

let tmpCounter = 0;

async function imageToDataUri(
  file: JSZip.JSZipObject,
  path: string,
): Promise<string | null> {
  const ext = path.toLowerCase().split(".").pop() ?? "";
  const mime = mimeFromExt(path);
  if (Platform.OS === "web") {
    const b64 = await file.async("base64");
    return `data:${mime};base64,${b64}`;
  }
  let tmp: File | null = null;
  try {
    const bytes = await file.async("uint8array");
    tmp = new File(
      Paths.cache,
      `docx-img-${Date.now()}-${tmpCounter++}.${ext || "bin"}`,
    );
    await tmp.write(bytes);
    if (RESIZABLE.has(ext) && bytes.length > SMALL_IMAGE_BYTES) {
      const probe = await manipulateAsync(tmp.uri, []);
      const longest = Math.max(probe.width, probe.height);
      const actions =
        longest > MAX_IMAGE_EDGE
          ? [
              {
                resize:
                  probe.width >= probe.height
                    ? { width: MAX_IMAGE_EDGE }
                    : { height: MAX_IMAGE_EDGE },
              },
            ]
          : [];
      // PNGs may be transparent (logos, signatures), so keep them PNG;
      // photos become JPEG, which is a fraction of the size.
      const keepPng = ext === "png";
      const out = await manipulateAsync(tmp.uri, actions, {
        compress: 0.78,
        format: keepPng ? SaveFormat.PNG : SaveFormat.JPEG,
        base64: true,
      });
      if (out.base64) {
        return `data:${keepPng ? "image/png" : "image/jpeg"};base64,${out.base64}`;
      }
    }
    // Native base64 encode is far quicker than jszip's JS encoder.
    const b64 = await tmp.base64();
    return `data:${mime};base64,${b64}`;
  } catch {
    try {
      const b64 = await file.async("base64");
      return `data:${mime};base64,${b64}`;
    } catch {
      return null;
    }
  } finally {
    try {
      tmp?.delete();
    } catch {
      /* temp file already gone */
    }
  }
}

// ---------- XML → HTML ----------

// Decode XML entities used inside w:t nodes.
function decodeXmlEntities(s: string): string {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

// HTML-escape user content going *out* to the editor.
function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

// Extract inner content of the first matching tag. Returns "" when
// not found. Uses a greedy match anchored to the outer tag name.
function innerOfFirst(xml: string, tagLocal: string): string {
  const re = new RegExp(
    `<w:${tagLocal}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/w:${tagLocal}>`,
    "i",
  );
  const m = xml.match(re);
  return m ? m[1] : "";
}

// Split a chunk of XML into an ordered list of `<w:p>` and `<w:tbl>`
// blocks. We only match at the top level of the given chunk so nested
// tables (inside a cell) are handled by recursion in the caller.
function splitTopLevelBlocks(xml: string): { kind: "p" | "tbl"; raw: string }[] {
  const out: { kind: "p" | "tbl"; raw: string }[] = [];
  // Empty paragraphs are often self-closing (<w:p w:rsidR="…"/>). The
  // old pattern treated them as an opening tag and swallowed the next
  // paragraph into them, so text could vanish from imports.
  const re = /<w:(p|tbl)(?:\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/w:\1>)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) {
    out.push({ kind: m[1] as "p" | "tbl", raw: m[0] });
  }
  return out;
}

// Find any embedded image in a <w:r> node (via <w:drawing> → <a:blip r:embed>
// or the older <w:pict>/<v:imagedata r:id>). Returns the first image data
// URI it can resolve, else null.
function extractRunImage(runXml: string, ctx: ParseCtx): string | null {
  const blip = runXml.match(/<a:blip\s+[^>]*r:embed="([^"]+)"/i);
  if (blip) {
    const uri = ctx.media.get(blip[1]);
    if (uri) return uri;
  }
  const vim = runXml.match(/<v:imagedata\s+[^>]*r:id="([^"]+)"/i);
  if (vim) {
    const uri = ctx.media.get(vim[1]);
    if (uri) return uri;
  }
  return null;
}

// Parse a single <w:r> node into HTML.
function runToHtml(
  runXml: string,
  ctx: ParseCtx,
): { html: string; text: string; imageCount: number } {
  const rPr = innerOfFirst(runXml, "rPr");
  const bold = /<w:b(\s|\/|>)/.test(rPr) && !/<w:b\s+w:val="(0|false)"/.test(rPr);
  const italic =
    /<w:i(\s|\/|>)/.test(rPr) && !/<w:i\s+w:val="(0|false)"/.test(rPr);
  const under = /<w:u\s/.test(rPr) && !/<w:u\s+w:val="none"/.test(rPr);
  const strike =
    /<w:strike(\s|\/|>)/.test(rPr) &&
    !/<w:strike\s+w:val="(0|false)"/.test(rPr);

  // Image runs — return the <img> directly, no text formatting.
  const img = extractRunImage(runXml, ctx);
  if (img) {
    return {
      html: `<img src="${img}" alt="" style="max-width:100%;height:auto;" />`,
      text: "",
      imageCount: 1,
    };
  }

  // Concatenate every <w:t> + <w:tab/> + <w:br/> inside the run.
  let text = "";
  const partRe =
    /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\s*\/>|<w:br(?:\s[^>]*)?\s*\/>/g;
  let m: RegExpExecArray | null;
  while ((m = partRe.exec(runXml)) !== null) {
    if (m[0].startsWith("<w:tab")) {
      text += "\t";
    } else if (m[0].startsWith("<w:br")) {
      text += "\n<br/>\n";
    } else {
      text += decodeXmlEntities(m[1]);
    }
  }
  if (!text) return { html: "", text: "", imageCount: 0 };

  // Escape everything but the <br/> placeholders we inserted above.
  let safe = text
    .split("\n<br/>\n")
    .map((chunk) => esc(chunk).replace(/\t/g, "&emsp;"))
    .join("<br/>");

  if (bold) safe = `<strong>${safe}</strong>`;
  if (italic) safe = `<em>${safe}</em>`;
  if (under) safe = `<u>${safe}</u>`;
  if (strike) safe = `<s>${safe}</s>`;

  return {
    html: safe,
    text: text.replace(/<br\/>/g, "\n"),
    imageCount: 0,
  };
}

interface ParaOut {
  tag: "p" | "h1" | "h2" | "h3" | "h4" | "li";
  listType?: "ul" | "ol";
  numFmt?: NumFmt;
  align?: "left" | "center" | "right" | "justify";
  html: string;
  text: string;
  imageCount: number;
  linkCount: number;
}

// Parse a single <w:p> into either a paragraph or list-item, returning
// the intended tag + style metadata + inner HTML.
function paragraphToHtml(pXml: string, ctx: ParseCtx): ParaOut {
  const pPr = innerOfFirst(pXml, "pPr");

  // Alignment.
  let align: "left" | "center" | "right" | "justify" | undefined;
  const alignM = pPr.match(/<w:jc\s+w:val="([^"]+)"/i);
  if (alignM) {
    const v = alignM[1].toLowerCase();
    if (v === "center" || v === "right" || v === "justify" || v === "both") {
      align = v === "both" ? "justify" : (v as any);
    }
  }

  // Heading detection via pStyle referencing Heading1..Heading4. Word
  // sometimes uses "heading 1" or "Titre1" (localized) — we detect the
  // trailing digit regardless of prefix.
  const styleM = pPr.match(/<w:pStyle\s+w:val="([^"]+)"/i);
  let tag: "p" | "h1" | "h2" | "h3" | "h4" | "li" = "p";
  if (styleM) {
    const style = styleM[1].toLowerCase();
    if (/(heading|titre|título|заголовок)\s*1|title/.test(style)) tag = "h1";
    else if (/(heading|titre|título|заголовок)\s*2/.test(style)) tag = "h2";
    else if (/(heading|titre|título|заголовок)\s*3/.test(style)) tag = "h3";
    else if (/(heading|titre|título|заголовок)\s*[4-9]/.test(style)) tag = "h4";
  }

  // List detection via numPr — resolve numFmt from ctx.numbering to
  // decide bullet vs. ordered (and which OL style).
  let listType: "ul" | "ol" | undefined;
  let numFmt: NumFmt | undefined;
  const numM = pPr.match(/<w:numId\s+w:val="([^"]+)"/i);
  if (numM) {
    const numId = numM[1];
    const ilvlM = pPr.match(/<w:ilvl\s+w:val="([^"]+)"/i);
    const ilvl = ilvlM ? ilvlM[1] : "0";
    numFmt =
      ctx.numbering.get(`${numId}:${ilvl}`) ??
      ctx.numbering.get(numId) ??
      "bullet";
    listType = numFmt === "bullet" ? "ul" : "ol";
    tag = "li";
  }

  // Concatenate every run + hyperlink into html.
  let innerHtml = "";
  let plain = "";
  let imageCount = 0;
  let linkCount = 0;
  const runRe =
    /<w:r(?:\s[^>]*)?>([\s\S]*?)<\/w:r>|<w:hyperlink(?:\s[^>]*)?>([\s\S]*?)<\/w:hyperlink>/g;
  let m: RegExpExecArray | null;
  while ((m = runRe.exec(pXml)) !== null) {
    if (m[0].startsWith("<w:hyperlink")) {
      // Resolve target from the r:id attribute → rels map. Anchor-only
      // links carry w:anchor instead; we prefix with # for those.
      const rIdM = m[0].match(/r:id="([^"]+)"/);
      const anchorM = m[0].match(/w:anchor="([^"]+)"/);
      let href: string | null = null;
      if (rIdM && ctx.hyperlinks.has(rIdM[1])) {
        href = ctx.hyperlinks.get(rIdM[1])!;
      } else if (anchorM) {
        href = `#${anchorM[1]}`;
      }
      const innerRuns = m[2];
      let linkHtml = "";
      let linkText = "";
      const innerRunRe =
        /<w:r(?:\s[^>]*)?>([\s\S]*?)<\/w:r>/g;
      let rm: RegExpExecArray | null;
      while ((rm = innerRunRe.exec(innerRuns)) !== null) {
        const { html: h, text: t, imageCount: ic } = runToHtml(rm[0], ctx);
        linkHtml += h;
        linkText += t;
        imageCount += ic;
      }
      if (linkHtml) {
        if (href) {
          const safeHref = esc(href);
          innerHtml += `<a href="${safeHref}" target="_blank" rel="noopener">${linkHtml}</a>`;
          linkCount += 1;
          plain += `${linkText} (${href})`;
        } else {
          innerHtml += `<a href="#">${linkHtml}</a>`;
          plain += linkText;
        }
      }
    } else {
      const { html: h, text: t, imageCount: ic } = runToHtml(m[0], ctx);
      innerHtml += h;
      plain += t;
      imageCount += ic;
    }
  }

  return {
    tag,
    listType,
    numFmt,
    align,
    html: innerHtml,
    text: plain,
    imageCount,
    linkCount,
  };
}

// Convert a <w:tbl> block into a basic HTML table.
function tableToHtml(
  tblXml: string,
  ctx: ParseCtx,
): { html: string; text: string; imageCount: number; linkCount: number } {
  const rows: { html: string; text: string }[] = [];
  let imageCount = 0;
  let linkCount = 0;
  const rowRe = /<w:tr(?:\s[^>]*)?>([\s\S]*?)<\/w:tr>/g;
  let rm: RegExpExecArray | null;
  while ((rm = rowRe.exec(tblXml)) !== null) {
    const rowInner = rm[1];
    const cells: string[] = [];
    const cellTexts: string[] = [];
    const cellRe = /<w:tc(?:\s[^>]*)?>([\s\S]*?)<\/w:tc>/g;
    let cm: RegExpExecArray | null;
    while ((cm = cellRe.exec(rowInner)) !== null) {
      const cellBlocks = splitTopLevelBlocks(cm[1]);
      let cellHtml = "";
      let cellText = "";
      for (const b of cellBlocks) {
        if (b.kind === "tbl") {
          const t = tableToHtml(b.raw, ctx);
          cellHtml += t.html;
          cellText += t.text + "\n";
          imageCount += t.imageCount;
          linkCount += t.linkCount;
        } else {
          const p = paragraphToHtml(b.raw, ctx);
          if (p.html) {
            cellHtml += `<p>${p.html}</p>`;
            cellText += p.text + "\n";
            imageCount += p.imageCount;
            linkCount += p.linkCount;
          }
        }
      }
      if (!cellHtml) cellHtml = "&nbsp;";
      cells.push(`<td>${cellHtml}</td>`);
      cellTexts.push(cellText.trim());
    }
    rows.push({
      html: `<tr>${cells.join("")}</tr>`,
      text: cellTexts.join(" | "),
    });
  }
  if (rows.length === 0) {
    return { html: "", text: "", imageCount, linkCount };
  }
  return {
    html: `<table border="1" cellpadding="6" cellspacing="0" style="border-collapse:collapse;width:100%;">${rows
      .map((r) => r.html)
      .join("")}</table>`,
    text: rows.map((r) => r.text).join("\n"),
    imageCount,
    linkCount,
  };
}

// Map numFmt to a CSS list-style-type for <ol>.
function olListStyle(f: NumFmt): string {
  switch (f) {
    case "decimal":
      return "decimal";
    case "lowerRoman":
      return "lower-roman";
    case "upperRoman":
      return "upper-roman";
    case "lowerLetter":
      return "lower-alpha";
    case "upperLetter":
      return "upper-alpha";
    default:
      return "decimal";
  }
}

// Top-level XML → HTML walker.
function xmlToHtml(xml: string, ctx: ParseCtx): DocxParseResult {
  const bodyInner = innerOfFirst(xml, "body") || xml;
  const blocks = splitTopLevelBlocks(bodyInner);

  const htmlOut: string[] = [];
  const textOut: string[] = [];
  let paragraphCount = 0;
  let imageCount = 0;
  let linkCount = 0;

  // Group consecutive list-items into a single <ul>/<ol>. Track the
  // numFmt so a change of format (e.g. bullets → decimals in a row)
  // closes and re-opens the list with the right style.
  let listOpen: "ul" | "ol" | null = null;
  let listFmt: NumFmt | null = null;
  const closeList = () => {
    if (listOpen) {
      htmlOut.push(`</${listOpen}>`);
      listOpen = null;
      listFmt = null;
    }
  };

  for (const b of blocks) {
    if (b.kind === "tbl") {
      closeList();
      const t = tableToHtml(b.raw, ctx);
      if (t.html) {
        htmlOut.push(t.html);
        textOut.push(t.text);
        imageCount += t.imageCount;
        linkCount += t.linkCount;
      }
      continue;
    }
    const p = paragraphToHtml(b.raw, ctx);
    if (p.tag === "li") {
      const desired = p.listType ?? "ul";
      const fmt = p.numFmt ?? (desired === "ul" ? "bullet" : "decimal");
      // Close & re-open when the list *kind* OR its number format changes.
      if (listOpen && (listOpen !== desired || listFmt !== fmt)) {
        closeList();
      }
      if (!listOpen) {
        listOpen = desired;
        listFmt = fmt;
        if (desired === "ol" && fmt !== "decimal") {
          htmlOut.push(
            `<ol style="list-style-type:${olListStyle(fmt)};">`,
          );
        } else {
          htmlOut.push(`<${desired}>`);
        }
      }
      const inner = p.html || "&nbsp;";
      htmlOut.push(`<li>${inner}</li>`);
      if (p.text) textOut.push((desired === "ol" ? "1. " : "• ") + p.text);
      imageCount += p.imageCount;
      linkCount += p.linkCount;
      paragraphCount += 1;
      continue;
    }
    closeList();
    if (!p.html) {
      // Blank paragraph — preserve the visual gap.
      htmlOut.push("<p><br/></p>");
      continue;
    }
    const styleAttr = p.align ? ` style="text-align:${p.align};"` : "";
    htmlOut.push(`<${p.tag}${styleAttr}>${p.html}</${p.tag}>`);
    if (p.text) textOut.push(p.text);
    imageCount += p.imageCount;
    linkCount += p.linkCount;
    paragraphCount += 1;
  }
  closeList();

  return {
    html: htmlOut.join("\n"),
    text: textOut.join("\n"),
    paragraphCount,
    imageCount,
    linkCount,
  };
}
