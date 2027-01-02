// Offline document exporters. Convert the editor's HTML output to plain
// text, RTF, and PDF and share them via the OS share sheet. .html and .txt
// are the two mainstream, universally readable formats; MS Word, Pages,
// Google Docs, LibreOffice and Corel WordPerfect can all open them natively.
// RTF is the classic interchange format between word processors. PDF is a
// final delivery format.

import * as FileSystem from "expo-file-system/legacy";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";

import { withEmbeddedFonts } from "./font-embed";
import { decodeEntities } from "./html-entities";
import { renderPrintableHtml, stripCommandPills } from "./print-renderer";
import { stripStationery } from "./stationery";

export type ExportFormat = "html" | "txt" | "rtf" | "pdf" | "printpdf";

const documentsDir = (): string => {
  // Scoped cacheDirectory is the only path Expo Go lets us write to AND
  // share from — anything outside the current experience's sandbox
  // gets rejected by Sharing.shareAsync at runtime. documentDirectory
  // works too but survives app restarts, so it's a nicer default for
  // exports the writer might want to keep.
  return FileSystem.documentDirectory ?? FileSystem.cacheDirectory ?? "";
};

// Normalise a base64 string produced by expo-print or react-native-view-shot:
// strip any `data:…;base64,` prefix, drop whitespace that long payloads
// sometimes carry, and pad with "=" to a multiple of 4 so the native
// decoder doesn't throw "not a valid base64 encoded string length".
const normaliseB64 = (raw: string): string => {
  let b = raw.replace(/^data:[^;]+;base64,/i, "").replace(/\s+/g, "");
  const mod = b.length % 4;
  if (mod === 2) b += "==";
  else if (mod === 3) b += "=";
  else if (mod === 1) b = b.slice(0, -1);
  return b;
};

// Keeps letters of every language; only removes what file systems and
// web addresses can't hold, and half characters left by a cut emoji.
const sanitize = (name: string) =>
  Array.from(name.replace(/[\u0000-\u001f\u007f/\\:*?"<>|#%&]/g, ""))
    .filter((ch) => !/^[\ud800-\udfff]$/.test(ch))
    .slice(0, 60)
    .join("")
    .trim()
    .replace(/\s+/g, "_")
    .replace(/^\.+/, "") || "document";

const mimeFor = (format: ExportFormat): string => {
  switch (format) {
    case "html":
      return "text/html";
    case "txt":
      return "text/plain";
    case "rtf":
      return "application/rtf";
    case "pdf":
    case "printpdf":
      return "application/pdf";
  }
};

/**
 * Triggers an in-browser download when running on web. Expo's
 * FileSystem.writeAsStringAsync is a no-op there (no filesystem),
 * so we build a `Blob`, mint an object URL, and dispatch a
 * synthetic anchor click. Returns the display filename so the
 * caller can surface it in a toast.
 */
function webDownload(filename: string, content: string, mime: string): string {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // Release the URL on the next tick — the download has already started.
  setTimeout(() => URL.revokeObjectURL(url), 1500);
  return filename;
}

// ---------- HTML → plain text ----------
export function htmlToText(html: string): string {
  const plain = html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|h[1-6]|li|blockquote)>/gi, "\n")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, "");
  return decodeEntities(plain)
    .replace(/\u00a0/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// ---------- HTML → RTF ----------
// A small hand-rolled HTML→RTF converter. Covers the formatting our editor
// produces: bold, italic, underline, strike, headings, paragraphs, lists,
// alignment. RTF that any word processor can open.
const RTF_INLINE: Record<string, string> = {
  b: "b", strong: "b", i: "i", em: "i", u: "ul", ins: "ul", s: "strike", strike: "strike", del: "strike",
};
const RTF_HEADING_SIZE: Record<string, number> = { h1: 40, h2: 32, h3: 28, h4: 26, h5: 24, h6: 24 };
const RTF_ALIGN: Record<string, string> = { center: "qc", right: "qr", justify: "qj" };

function rtfText(text: string): string {
  return decodeEntities(text)
    .replace(/[\\{}]/g, "\\$&")
    .replace(/\u00a0/g, "\\~")
    // RTF takes characters as signed 16-bit numbers.
    .replace(/[\u0080-\uffff]/g, (ch) => {
      const n = ch.charCodeAt(0);
      return `\\u${n > 32767 ? n - 65536 : n}?`;
    });
}

export function htmlToRtf(html: string, fontFamily: string): string {
  const clean = html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(style|script|title)\b[\s\S]*?<\/\1\s*>/gi, "");

  let out = "";
  // True while nothing has been written in the current paragraph.
  let fresh = true;
  const on: Record<string, number> = { b: 0, i: 0, ul: 0, strike: 0 };
  const lists: { ordered: boolean; n: number }[] = [];
  const aligns: string[] = [];

  const endParagraph = () => {
    if (!fresh) out += "\\par\n";
    fresh = true;
  };
  const startParagraph = (extra = "") => {
    endParagraph();
    const align = [...aligns].reverse().find(Boolean) ?? "ql";
    out += `\\pard\\${align}${extra} `;
  };

  for (const part of clean.match(/<(?:"[^"]*"|'[^']*'|[^'">]+)*>|[^<]+|</g) ?? []) {
    const m = /^<(\/?)([a-z][a-z0-9]*)/i.exec(part);
    if (!m) {
      if (part.startsWith("<!")) continue;
      let text = part.replace(/[ \t\r\n]+/g, " ");
      if (fresh) text = text.replace(/^ /, "");
      if (!text) continue;
      out += rtfText(text);
      fresh = false;
      continue;
    }
    const closing = !!m[1];
    const tag = m[2].toLowerCase();
    const word = RTF_INLINE[tag];
    if (word) {
      on[word] = Math.max(0, on[word] + (closing ? -1 : 1));
      if (on[word] === (closing ? 0 : 1)) out += `\\${word}${closing ? "0" : ""} `;
      continue;
    }
    switch (tag) {
      case "br":
        out += "\\line ";
        fresh = false;
        break;
      case "hr":
        endParagraph();
        break;
      case "ul":
      case "ol":
        endParagraph();
        if (closing) lists.pop();
        else lists.push({ ordered: tag === "ol", n: 0 });
        if (closing && !lists.length) out += "\\pard ";
        break;
      case "li": {
        if (closing) {
          endParagraph();
          break;
        }
        const list = lists[lists.length - 1];
        const indent = 360 * Math.max(1, lists.length);
        startParagraph(`\\fi-360\\li${indent + 360}\\tx${indent + 360}`);
        out += list?.ordered ? `${++list.n}.\\tab ` : "\\bullet\\tab ";
        break;
      }
      case "td":
      case "th":
        if (closing) {
          out += "\\tab ";
          fresh = false;
        }
        break;
      case "tr":
        if (closing) endParagraph();
        else startParagraph();
        break;
      case "p":
      case "div":
      case "section":
      case "blockquote":
      case "pre":
      case "h1":
      case "h2":
      case "h3":
      case "h4":
      case "h5":
      case "h6": {
        const size = RTF_HEADING_SIZE[tag];
        if (closing) {
          if (size) out += "\\b0\\fs24 ";
          if (size) on.b = 0;
          endParagraph();
          aligns.pop();
          break;
        }
        const align = /text-align:\s*(center|right|justify)/i.exec(part)?.[1].toLowerCase();
        aligns.push(align ? RTF_ALIGN[align] : "");
        // A paragraph inside a list item or a table cell stays on its line.
        if (!size && (lists.length || /\\tab $/.test(out))) break;
        startParagraph(tag === "blockquote" ? "\\li360" : "");
        if (size) {
          out += `\\fs${size}\\b `;
          on.b = 1;
        }
        break;
      }
    }
  }
  endParagraph();

  const font = rtfText(fontFamily.replace(/;/g, ""));
  return `{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0\\fnil ${font};}}\\viewkind4\\uc1\\pard\\f0\\fs24 ${out}}`;
}

// ---------- Build a printable HTML shell ----------
function buildPrintableHtml(title: string, html: string, fontFamily: string, fontSize: number): string {
  // Strip any command pills so plain HTML export is clean too.
  return renderPrintableHtml({
    html: stripCommandPills(html),
    title,
    fontFamily,
    fontSize,
    pageSize: "A4",
    defaultRotation: "portrait",
    pageNumbers: false,
    pageNumLocation: "bottomCenter",
    margins: 40,
  });
}

async function writeFile(filename: string, content: string, mime: string): Promise<string> {
  // On web there is no filesystem, so hand the writer a plain
  // browser download instead. `webDownload` returns the display
  // filename as the "uri" so the caller's toast still has a name
  // to surface.
  if (Platform.OS === "web") {
    return webDownload(filename, content, mime);
  }
  const uri = documentsDir() + encodeURIComponent(filename);
  try { await FileSystem.deleteAsync(uri, { idempotent: true }); } catch {}
  await FileSystem.writeAsStringAsync(uri, content, {
    encoding: FileSystem.EncodingType.UTF8,
  });
  return uri;
}

// Write a base64-encoded binary payload into scoped cacheDirectory
// with the native `{encoding: Base64}` decode. This is the proven
// pattern used across the app (feature-card, snippet-composer,
// save-as PDF). Writing to anywhere outside the experience sandbox
// — or passing a base64 string to legacy writeAsStringAsync against
// a `content://` URI — produces a 120-byte stub instead of the real
// binary.
async function writeBinary(filename: string, base64: string): Promise<string> {
  const uri = documentsDir() + encodeURIComponent(filename);
  try { await FileSystem.deleteAsync(uri, { idempotent: true }); } catch {}
  await FileSystem.writeAsStringAsync(uri, normaliseB64(base64), {
    encoding: FileSystem.EncodingType.Base64,
  });
  return uri;
}

export interface PrintSettings {
  pageSize?: string; // "A4" | "Letter" | ...
  defaultRotation?: "portrait" | "landscape";
  pageNumbers?: boolean;
  pageNumLocation?: string;
  margins?: number;
}

export async function exportDocument(params: {
  title: string;
  html: string;
  fontFamily: string;
  fontSize: number;
  format: ExportFormat;
  print?: PrintSettings;
  /**
   * A finished printable page to use for PDF / HTML instead of laying
   * the document out here (documents on stationery: every page framed).
   * Page size in points for expo-print.
   */
  prebuilt?: { html: string; pointsW: number; pointsH: number };
}): Promise<string> {
  const { title, fontFamily, fontSize, format, print, prebuilt } = params;
  // Plain-text style formats cannot carry the paper; drop its marker.
  const html = stripStationery(params.html);
  const base = sanitize(title);

  let uri = "";
  let mime = mimeFor(format);

  switch (format) {
    case "html": {
      uri = await writeFile(
        `${base}.html`,
        await withEmbeddedFonts(
          prebuilt ? prebuilt.html : buildPrintableHtml(title, html, fontFamily, fontSize),
        ),
        mime,
      );
      break;
    }
    case "txt": {
      // Strip command pills so exported text is clean.
      uri = await writeFile(`${base}.txt`, htmlToText(stripCommandPills(html)), mime);
      break;
    }
    case "rtf": {
      uri = await writeFile(`${base}.rtf`, htmlToRtf(stripCommandPills(html), fontFamily), mime);
      break;
    }
    case "printpdf":
      // Laid out by the editor, with bleed and crop marks.
      if (!prebuilt) throw new Error("The pages could not be laid out for print. Please try again.");
    // falls through
    case "pdf": {
      // Honour rotation + numbering pill markers when producing the PDF.
      const printable = await withEmbeddedFonts(prebuilt ? prebuilt.html : renderPrintableHtml({
        html,
        title,
        fontFamily,
        fontSize,
        pageSize: print?.pageSize ?? "A4",
        defaultRotation: print?.defaultRotation ?? "portrait",
        pageNumbers: print?.pageNumbers ?? false,
        pageNumLocation: print?.pageNumLocation ?? "bottomCenter",
        margins: print?.margins ?? 40,
      }));
      if (Platform.OS === "web") {
        // expo-print has no PDF renderer on web; the pragmatic
        // fallback is to open the printable HTML in a new window and
        // trigger the browser's print dialog so the writer can
        // "Save as PDF" from there.
        try {
          const w = window.open("", "_blank");
          if (w) {
            w.document.write(printable);
            w.document.close();
            // Give layout a frame before invoking print; some
            // browsers no-op if print is called synchronously.
            setTimeout(() => w.print(), 300);
          }
        } catch {
          // ignore — the caller will fall back to the toast with just
          // the filename.
        }
        uri = `${base}.pdf`;
      } else {
        // PROVEN PATTERN — see feature-card.tsx / snippet-composer.tsx.
        // 1. `Print.printToFileAsync({base64: true})` — base64 bytes
        //    bypass the "Print sandbox path isn't readable" Expo Go
        //    rejection we hit when trying to copy result.uri.
        // 2. `writeAsStringAsync` into scoped cache with `{encoding:
        //    Base64}` — native decode produces a real binary PDF
        //    with the friendly filename.
        // 3. The downstream `Sharing.shareAsync` call just works.
        const result = await Print.printToFileAsync({
          html: printable,
          base64: true,
          ...(prebuilt ? { width: prebuilt.pointsW, height: prebuilt.pointsH } : {}),
        });
        if (!result?.base64) throw new Error("PDF generation returned no base64");
        uri = await writeBinary(`${base}${format === "printpdf" ? "-print-ready" : ""}.pdf`, result.base64);
      }
      break;
    }
  }

  // After the file is written, go straight to the app picker (Mail,
  // WhatsApp, Files, AirDrop, …). On iOS the format menu is a Modal
  // that is still sliding away at this point, and UIKit silently
  // refuses to present the share sheet over a dismissing view. That
  // is why picking a format used to do nothing visible. Wait for the
  // menu to finish closing, and retry once if iOS still says no.
  if (Platform.OS !== "web") {
    await openShareSheet(uri, mime, title);
  }
  return uri;
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function openShareSheet(uri: string, mime: string, title: string) {
  let canShare = false;
  try {
    canShare = await Sharing.isAvailableAsync();
  } catch {
    canShare = false;
  }
  if (!canShare) return;
  const opts = {
    mimeType: mime,
    dialogTitle: `Send ${title} to…`,
    UTI: utiFor(mime),
  };
  // Let the format picker's close animation finish (~300ms on iOS).
  if (Platform.OS === "ios") await wait(450);
  try {
    await Sharing.shareAsync(uri, opts);
  } catch {
    try {
      await wait(600);
      await Sharing.shareAsync(uri, opts);
    } catch {
      // best-effort — the file is already written.
    }
  }
}

// iOS picks share targets by UTI; without it some apps don't offer
// themselves for .rtf / .txt files.
function utiFor(mime: string): string | undefined {
  switch (mime) {
    case "application/pdf":
      return "com.adobe.pdf";
    case "text/html":
      return "public.html";
    case "text/plain":
      return "public.plain-text";
    case "application/rtf":
    case "text/rtf":
      return "public.rtf";
    default:
      return undefined;
  }
}
