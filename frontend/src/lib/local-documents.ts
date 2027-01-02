// On-device document store.
//
// MEE keeps every document on the writer's phone. There is no account
// and no server: documents live as JSON files in the app's private
// documents folder (expo-file-system). That folder is included in the
// phone's own iCloud / Google backup, so writing survives a new phone
// without MEE ever seeing it.
//
// Layout under <documentDirectory>/mee/:
//   index.json              list rows for the Documents screen
//   docs/<id>.json          one full document (HTML can hold photos)
//   versions/<id>.json      that document's saved versions, newest first
//
// The functions mirror the old REST API (same shapes, ISO date
// strings), so screens did not have to change.

import * as Crypto from "expo-crypto";

import type {
  DocumentFull,
  DocumentListItem,
  DocumentVersionSummary,
} from "@/src/lib/api";
import {
  createQueue,
  DamagedFileError,
  listKeys,
  readJson,
  removeKey,
  writeJson,
} from "@/src/lib/file-store";

type StoredDocument = DocumentFull;
type StoredVersion = DocumentVersionSummary & {
  content_html: string;
  content_text: string;
};

// Autosave fires often; only keep a version if the last one is older
// than this, so a burst of typing doesn't fill the list.
const VERSION_THROTTLE_MS = 60_000;
// History goes back 120 days (Carpet's window; lower tiers see less).
// Recent versions are all kept, older ones thin out to one an hour,
// then one a day, so an afternoon of writing can't push out last week.
const HISTORY_MS = 120 * 24 * 60 * 60 * 1000;
const KEEP_NEWEST = 10;
// Versions hold full HTML, photos included, and load into memory in one
// go, so a photo-heavy document keeps fewer of them.
const MAX_HISTORY_CHARS = 12_000_000;
const KEEP_ALWAYS = 2;

export class DocumentNotFoundError extends Error {
  constructor() {
    super("Document not found");
    this.name = "DocumentNotFoundError";
  }
}

// Reads and writes share one queue: a read can't land in the middle of
// a save, and two saves can't lose each other's index update.
const serial = createQueue();

// ---------- helpers

const INDEX_KEY = "index.json";
const docKey = (id: string) => `docs/${safeId(id)}.json`;
const versionsKey = (id: string) => `versions/${safeId(id)}.json`;

function safeId(id: string): string {
  return id.replace(/[^A-Za-z0-9_-]/g, "_");
}

function nowIso(): string {
  return new Date().toISOString();
}

function newId(): string {
  try {
    return Crypto.randomUUID();
  } catch {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }
}

function wordCount(text: string): number {
  const t = (text || "").trim();
  return t ? t.split(/\s+/).length : 0;
}

function previewFromHtml(html: string): string {
  if (!html) return "";
  return html.replace(/<[^>]*>/g, " ").split(/\s+/).filter(Boolean).join(" ").slice(0, 140);
}

function toListItem(d: StoredDocument): DocumentListItem {
  const text = (d.content_text || "").trim();
  return {
    id: d.id,
    title: d.title || "Untitled document",
    updated_at: d.updated_at,
    created_at: d.created_at,
    font_family: d.font_family || "Fraunces",
    content_preview: text.slice(0, 140),
    word_count: wordCount(text),
  };
}

// The list is checked against the document files once per launch. The
// files are the truth: a document missing from the list (the app was
// closed mid-save, or the list file was damaged) is added back.
let indexChecked = false;

async function readIndex(): Promise<DocumentListItem[]> {
  let rows: DocumentListItem[] = [];
  let damaged = false;
  try {
    const stored = await readJson<DocumentListItem[]>(INDEX_KEY);
    if (Array.isArray(stored)) rows = stored;
    else damaged = stored !== null;
  } catch (e) {
    if (!(e instanceof DamagedFileError)) throw e;
    damaged = true;
  }
  if (indexChecked && !damaged) return rows;

  const files = new Set(await listKeys("docs/"));
  const fixed = rows.filter((r) => files.has(docKey(r.id)));
  const listed = new Set(fixed.map((r) => docKey(r.id)));
  for (const key of files) {
    if (listed.has(key)) continue;
    try {
      const doc = await readJson<StoredDocument>(key);
      if (doc?.id) fixed.push(toListItem(doc));
    } catch {
      // One unreadable document must not hide the others.
    }
  }
  if (damaged || fixed.length !== rows.length || fixed.some((r, i) => r !== rows[i])) {
    await writeJson(INDEX_KEY, fixed);
  }
  indexChecked = true;
  return fixed;
}

async function upsertIndex(doc: StoredDocument): Promise<void> {
  const rows = (await readIndex()).filter((r) => r.id !== doc.id);
  rows.push(toListItem(doc));
  await writeJson(INDEX_KEY, rows);
}

async function readDoc(id: string): Promise<StoredDocument> {
  const doc = await readJson<StoredDocument>(docKey(id));
  if (!doc) throw new DocumentNotFoundError();
  return doc;
}

async function readVersions(id: string): Promise<StoredVersion[]> {
  try {
    const list = await readJson<StoredVersion[]>(versionsKey(id));
    return Array.isArray(list) ? list : [];
  } catch (e) {
    if (e instanceof DamagedFileError) return [];
    throw e;
  }
}

/** Which versions to keep, newest first (see HISTORY_MS above). */
export function thinVersions<
  V extends { created_at: string; content_html: string; content_text: string },
>(versions: V[], now: number): V[] {
  const hour = 60 * 60 * 1000;
  const day = 24 * hour;
  const seen = new Set<string>();
  const out: V[] = [];
  let chars = 0;
  for (const v of versions) {
    const at = new Date(v.created_at).getTime();
    const age = now - at;
    if (out.length >= KEEP_NEWEST) {
      if (age > HISTORY_MS) continue;
      const slot = age < day ? `h${Math.floor(at / hour)}` : `d${Math.floor(at / day)}`;
      if (seen.has(slot)) continue;
      seen.add(slot);
    }
    chars += v.content_html.length + v.content_text.length;
    if (out.length >= KEEP_ALWAYS && chars > MAX_HISTORY_CHARS) break;
    out.push(v);
  }
  return out;
}

function snapshotOf(doc: StoredDocument): StoredVersion {
  return {
    id: newId(),
    document_id: doc.id,
    title: doc.title || "",
    font_family: doc.font_family || "Fraunces",
    content_preview: previewFromHtml(doc.content_html || ""),
    word_count: wordCount(doc.content_text || ""),
    created_at: nowIso(),
    content_html: doc.content_html || "",
    content_text: doc.content_text || "",
  };
}

async function pushVersion(doc: StoredDocument, throttle: boolean): Promise<void> {
  const versions = await readVersions(doc.id);
  const latest = versions[0];
  if (
    throttle &&
    latest &&
    Date.now() - new Date(latest.created_at).getTime() < VERSION_THROTTLE_MS
  ) {
    return;
  }
  versions.unshift(snapshotOf(doc));
  await writeJson(versionsKey(doc.id), thinVersions(versions, Date.now()));
}

function newDocument(payload: Partial<DocumentFull>): StoredDocument {
  const now = nowIso();
  return {
    id: newId(),
    title: payload.title ?? "Untitled document",
    content_html: payload.content_html ?? "",
    content_text: payload.content_text ?? "",
    font_family: payload.font_family ?? "Fraunces",
    font_size: payload.font_size ?? 16,
    created_at: now,
    updated_at: now,
  };
}

// ---------- public API (same shapes as the old server routes)

export const localDocuments = {
  listDocuments(): Promise<DocumentListItem[]> {
    return serial(async () => {
      const rows = await readIndex();
      return rows.sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1));
    });
  },

  getDocument(id: string): Promise<DocumentFull> {
    return serial(() => readDoc(id));
  },

  createDocument(payload: Partial<DocumentFull>): Promise<DocumentFull> {
    return serial(async () => {
      const doc = newDocument(payload);
      await writeJson(docKey(doc.id), doc);
      await upsertIndex(doc);
      return doc;
    });
  },

  updateDocument(id: string, payload: Partial<DocumentFull>): Promise<DocumentFull> {
    return serial(async () => {
      const existing = await readDoc(id);
      const updates: Partial<DocumentFull> = {};
      for (const k of ["title", "content_html", "content_text", "font_family", "font_size"] as const) {
        if (payload[k] !== undefined && payload[k] !== null) {
          (updates as Record<string, unknown>)[k] = payload[k];
        }
      }
      const contentChanging =
        (updates.content_html !== undefined && updates.content_html !== existing.content_html) ||
        (updates.title !== undefined && updates.title !== existing.title);
      if (contentChanging) {
        // History is a safety net: if it can't be written, the save
        // itself must still go through.
        await pushVersion(existing, true).catch(() => undefined);
      }
      const next: StoredDocument = { ...existing, ...updates, updated_at: nowIso() };
      await writeJson(docKey(id), next);
      await upsertIndex(next);
      return next;
    });
  },

  deleteDocument(id: string): Promise<{ success: boolean }> {
    return serial(async () => {
      const rows = await readIndex();
      if (!rows.some((r) => r.id === id)) throw new DocumentNotFoundError();
      // Document first: if the app closes part way, the next launch
      // drops the leftover list row instead of bringing the text back.
      await removeKey(docKey(id));
      await removeKey(versionsKey(id));
      await writeJson(INDEX_KEY, rows.filter((r) => r.id !== id));
      return { success: true };
    });
  },

  duplicateDocument(id: string, title?: string): Promise<DocumentFull> {
    return serial(async () => {
      const existing = await readDoc(id);
      const newTitle = (title || `Copy of ${existing.title || "Untitled"}`).slice(0, 120);
      const clone = newDocument({
        title: newTitle,
        content_html: existing.content_html,
        content_text: existing.content_text,
        font_family: existing.font_family,
        font_size: existing.font_size,
      });
      await writeJson(docKey(clone.id), clone);
      await upsertIndex(clone);
      return clone;
    });
  },

  listVersions(id: string): Promise<DocumentVersionSummary[]> {
    return serial(async () => {
      const versions = await readVersions(id);
      return versions.map(({ content_html: _h, content_text: _t, ...summary }) => summary);
    });
  },

  restoreVersion(docId: string, versionId: string): Promise<DocumentFull> {
    return serial(async () => {
      const doc = await readDoc(docId);
      const versions = await readVersions(docId);
      const v = versions.find((x) => x.id === versionId);
      if (!v) throw new Error("Version not found");
      // Keep the current text as a version first, so a wrong restore
      // can itself be undone.
      await pushVersion(doc, false);
      const next: StoredDocument = {
        ...doc,
        title: v.title || doc.title,
        content_html: v.content_html,
        content_text: v.content_text,
        font_family: v.font_family || doc.font_family,
        updated_at: nowIso(),
      };
      await writeJson(docKey(docId), next);
      await upsertIndex(next);
      return next;
    });
  },
};
