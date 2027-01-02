// User-owned templates (Author+ feature). Writers can save any doc
// they've written as a starter template, then reuse it via the
// Templates picker on the Home tab. Import lets them turn any local
// .txt / .md / .rtf / .html into a template without having to open
// it as a document first.
//
// Kept on the phone as a file next to the documents. They used to sit
// in AsyncStorage, where one photo could push the list over Android's
// row limit; readAll moves an old list across once.

import AsyncStorage from "@react-native-async-storage/async-storage";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import { Platform } from "react-native";

import { parseDocxFromUri } from "@/src/lib/docx-import";
import { htmlToText } from "@/src/lib/exporters";
import { createQueue, readJson, writeJson } from "@/src/lib/file-store";
import {
  looksLikeMarkdown,
  markdownToHtml,
  plainTextToHtml,
} from "@/src/lib/markdown";
import { sanitizeImportedHtml } from "@/src/lib/sanitize-html";

const FILE_KEY = "templates.json";
const OLD_STORAGE_KEY = "mee.user_templates.v1";
const serial = createQueue();

export interface UserTemplate {
  id: string;
  name: string;
  description: string;
  html: string;
  text: string;
  category: string;
  createdAt: number;
  wordCount: number;
}

function genId() {
  return (
    "ut_" +
    Date.now().toString(36) +
    "_" +
    Math.random().toString(36).slice(2, 8)
  );
}

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

// Throws if the list can't be read, so a save never replaces the
// writer's templates with a list of one.
async function readAll(): Promise<UserTemplate[]> {
  const stored = await readJson<UserTemplate[]>(FILE_KEY);
  if (stored) return Array.isArray(stored) ? stored : [];
  const old = await AsyncStorage.getItem(OLD_STORAGE_KEY).catch(() => null);
  if (!old) return [];
  let list: unknown;
  try {
    list = JSON.parse(old);
  } catch {
    return [];
  }
  if (!Array.isArray(list)) return [];
  await writeJson(FILE_KEY, list);
  await AsyncStorage.removeItem(OLD_STORAGE_KEY).catch(() => undefined);
  return list;
}

// ---------- Public API ----------

export async function listUserTemplates(): Promise<UserTemplate[]> {
  const all = await serial(readAll).catch((): UserTemplate[] => []);
  // Newest first.
  return [...all].sort((a, b) => b.createdAt - a.createdAt);
}

export async function saveDocAsUserTemplate(input: {
  name: string;
  description?: string;
  html: string;
  category?: string;
}): Promise<UserTemplate> {
  const text = htmlToText(input.html);
  const tpl: UserTemplate = {
    id: genId(),
    name: input.name.trim().slice(0, 80) || "Untitled template",
    description:
      input.description?.trim().slice(0, 140) ||
      "Custom template saved from a document.",
    html: input.html,
    text,
    category: input.category ?? "My Templates",
    createdAt: Date.now(),
    wordCount: countWords(text),
  };
  await serial(async () => writeJson(FILE_KEY, [tpl, ...(await readAll())]));
  emit();
  return tpl;
}

export async function deleteUserTemplate(id: string): Promise<void> {
  await serial(async () =>
    writeJson(FILE_KEY, (await readAll()).filter((t) => t.id !== id)),
  );
  emit();
}

// Pick a text-based file and drop it into the user-templates store.
// Returns null when the writer cancels the picker — the caller
// distinguishes cancel from error via the union type.
export async function importFileAsUserTemplate(options?: {
  allowDocx?: boolean;
}): Promise<
  { ok: true; tpl: UserTemplate } | { ok: false; reason: string }
> {
  const parsed = await pickAndParseImportableFile(options);
  if (!parsed.ok) return parsed;
  const tpl = await saveDocAsUserTemplate({
    name: parsed.name,
    description: "Imported from " + parsed.originalName,
    html: parsed.html,
  });
  return { ok: true, tpl };
}

// Pick a file and parse it to HTML *without* saving it anywhere. Handy
// for flows where the writer chooses (template vs. new document) after
// the parse, so we don't create an orphan template if they cancel.
export type PickedDocument = {
  name: string;
  originalName: string;
  html: string;
  text: string;
  wordCount: number;
  imageCount: number;
  linkCount: number;
  fromDocx: boolean;
};

export async function pickAndParseImportableFile(options?: {
  allowDocx?: boolean;
  /** Fires the moment the writer has chosen a file, before parsing
   *  starts, so the caller can show a "Reading your file…" state
   *  instead of a frozen screen. */
  onPicked?: (fileName: string) => void;
}): Promise<{ ok: true } & PickedDocument | { ok: false; reason: string }> {
  const allowDocx = options?.allowDocx ?? false;
  const types = allowDocx
    ? [
        "text/*",
        "application/rtf",
        "text/html",
        "application/json",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        // Some Android pickers report .docx as octet-stream; the wildcard
        // helps but we also keep the specific mime above to hint UIs that
        // support it.
      ]
    : ["text/*", "application/rtf", "text/html", "application/json"];
  let pick;
  try {
    pick = await DocumentPicker.getDocumentAsync({
      type: types,
      copyToCacheDirectory: true,
    });
  } catch (e: any) {
    return { ok: false, reason: e?.message ?? "picker-failed" };
  }
  if (pick.canceled) return { ok: false, reason: "cancelled" };
  const asset = pick.assets?.[0];
  if (!asset?.uri) return { ok: false, reason: "no-file" };

  const originalName = asset.name ?? "Imported file";
  options?.onPicked?.(originalName);
  // Let React paint the loading state before the CPU-heavy parse.
  await new Promise((r) => setTimeout(r, 16));
  const lower = originalName.toLowerCase();
  const isDocx =
    lower.endsWith(".docx") ||
    asset.mimeType ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

  if (isDocx && !allowDocx) {
    return { ok: false, reason: "docx-not-allowed" };
  }

  let html = "";
  let imageCount = 0;
  let linkCount = 0;

  if (isDocx) {
    try {
      const r = await parseDocxFromUri(asset.uri);
      if (!r.html.trim()) return { ok: false, reason: "empty-file" };
      html = r.html;
      imageCount = r.imageCount;
      linkCount = r.linkCount;
    } catch (e: any) {
      return {
        ok: false,
        reason:
          e?.message === "not-a-docx"
            ? "That file didn't look like a valid .docx. Try re-saving it from Word."
            : `docx-parse-failed: ${e?.message ?? e}`,
      };
    }
  } else {
    let raw = "";
    try {
      if (Platform.OS === "web") {
        const res = await fetch(asset.uri);
        raw = await res.text();
      } else {
        raw = await FileSystem.readAsStringAsync(asset.uri, {
          encoding: FileSystem.EncodingType.UTF8,
        });
      }
    } catch (e: any) {
      return { ok: false, reason: `read-failed: ${e?.message ?? e}` };
    }
    if (!raw.trim()) return { ok: false, reason: "empty-file" };

    if (lower.endsWith(".html") || lower.endsWith(".htm")) {
      html = raw;
    } else if (lower.endsWith(".rtf") || raw.startsWith("{\\rtf")) {
      html = plainTextToHtml(rtfToText(raw));
    } else if (lower.endsWith(".md") || looksLikeMarkdown(raw)) {
      html = markdownToHtml(raw);
    } else {
      html = plainTextToHtml(raw);
    }
  }
  html = sanitizeImportedHtml(html);
  if (!html) return { ok: false, reason: "empty-file" };
  const text = htmlToText(html);

  const cleanName =
    originalName.replace(/\.[^.]+$/, "").slice(0, 80) || "Imported document";

  return {
    ok: true,
    name: cleanName,
    originalName,
    html,
    text,
    wordCount: countWords(text),
    imageCount,
    linkCount,
    fromDocx: isDocx,
  };
}

// Words only: no fonts, sizes or pictures.
const RTF_SKIP =
  /^(fonttbl|colortbl|stylesheet|info|pict|object|header|footer|headerl|headerr|footerl|footerr|listtable|listoverridetable|rsidtbl|generator|themedata|colorschememapping|latentstyles|datastore|xmlnstbl|fldinst|pntext)$/;
const RTF_BREAKS: Record<string, string> = {
  par: "\n\n", line: "\n", tab: "\t", row: "\n\n", cell: "\t", sect: "\n\n", page: "\n\n",
  emdash: "—", endash: "–", bullet: "•", lquote: "‘", rquote: "’", ldblquote: "“", rdblquote: "”",
};
// Windows-1252 letters that differ from Unicode (0x80 to 0x9F).
const CP1252 = "€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ";

export function rtfToText(rtf: string): string {
  let out = "";
  let skipChars = 0;
  let state = { skip: false, uc: 1 };
  const stack: { skip: boolean; uc: number }[] = [];
  const put = (s: string) => {
    if (state.skip) return;
    if (skipChars > 0) skipChars -= 1;
    else out += s;
  };
  const re = /\\([a-zA-Z]+)(-?\d+)? ?|\\'([0-9a-fA-F]{2})|\\([\s\S])|([{}])|[\r\n]+|([^\\{}\r\n])/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(rtf))) {
    if (m[5] === "{") {
      stack.push({ ...state });
    } else if (m[5] === "}") {
      state = stack.pop() ?? state;
      skipChars = 0;
    } else if (m[1]) {
      const word = m[1];
      if (RTF_SKIP.test(word)) state.skip = true;
      else if (word === "uc") state.uc = Number(m[2] ?? 1);
      else if (word === "u" && m[2]) {
        skipChars = 0;
        const n = Number(m[2]);
        put(String.fromCharCode(n < 0 ? n + 65536 : n));
        skipChars = state.uc;
      } else if (RTF_BREAKS[word] && !state.skip) out += RTF_BREAKS[word];
    } else if (m[3]) {
      const code = parseInt(m[3], 16);
      put(code >= 0x80 && code <= 0x9f ? CP1252[code - 0x80] : String.fromCharCode(code));
    } else if (m[4]) {
      if (m[4] === "*") state.skip = true;
      else if (m[4] === "~") put("\u00a0");
      else if (m[4] === "\n" || m[4] === "\r") out += state.skip ? "" : "\n\n";
      else if (/[\\{}]/.test(m[4])) put(m[4]);
    } else if (m[6]) {
      put(m[6]);
    }
  }
  return out.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

// ---------- pub/sub ----------
type Listener = () => void;
const listeners = new Set<Listener>();
function emit() {
  for (const l of listeners) l();
}
export function subscribeUserTemplates(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
