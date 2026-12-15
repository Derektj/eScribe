// User-owned templates (Author+ feature). Writers can save any doc
// they've written as a starter template, then reuse it via the
// Templates picker on the Home tab. Import lets them turn any local
// .txt / .md / .rtf / .html into a template without having to open
// it as a document first.
//
// Persistence is device-local (AsyncStorage). Cloud sync of user
// templates is a future feature — Studio tier already syncs regular
// documents, we'd fold this in there when we build it.

import AsyncStorage from "@react-native-async-storage/async-storage";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import { Platform } from "react-native";

import { parseDocxFromUri } from "@/src/lib/docx-import";
import { htmlToText } from "@/src/lib/exporters";
import {
  looksLikeMarkdown,
  markdownToHtml,
  plainTextToHtml,
} from "@/src/lib/markdown";

const STORAGE_KEY = "mee.user_templates.v1";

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

async function readAll(): Promise<UserTemplate[]> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed;
  } catch {
    return [];
  }
}

async function writeAll(list: UserTemplate[]): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  emit();
}

// ---------- Public API ----------

export async function listUserTemplates(): Promise<UserTemplate[]> {
  const all = await readAll();
  // Newest first.
  return [...all].sort((a, b) => b.createdAt - a.createdAt);
}

export async function saveDocAsUserTemplate(input: {
  name: string;
  description?: string;
  html: string;
  category?: string;
}): Promise<UserTemplate> {
  const list = await readAll();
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
  await writeAll([tpl, ...list]);
  return tpl;
}

export async function deleteUserTemplate(id: string): Promise<void> {
  const list = await readAll();
  await writeAll(list.filter((t) => t.id !== id));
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
  let text = "";
  let imageCount = 0;
  let linkCount = 0;

  if (isDocx) {
    try {
      const r = await parseDocxFromUri(asset.uri);
      if (!r.html.trim()) return { ok: false, reason: "empty-file" };
      html = r.html;
      text = r.text;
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
    } else if (lower.endsWith(".md") || looksLikeMarkdown(raw)) {
      html = markdownToHtml(raw);
    } else if (lower.endsWith(".rtf")) {
      const stripped = raw
        .replace(/\\'[0-9a-f]{2}/gi, "")
        .replace(/\\[a-zA-Z]+-?\d*\s?/g, "")
        .replace(/[{}]/g, "")
        .replace(/\r?\n/g, "\n");
      html = plainTextToHtml(stripped);
    } else {
      html = plainTextToHtml(raw);
    }
    text = htmlToText(html);
  }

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
