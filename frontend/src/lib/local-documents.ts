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
// On web (dev preview only) the same keys go to AsyncStorage.
//
// The functions mirror the old REST API (same shapes, ISO date
// strings), so screens did not have to change.

import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Crypto from "expo-crypto";
import * as FileSystem from "expo-file-system/legacy";
import { Platform } from "react-native";

import type {
  DocumentFull,
  DocumentListItem,
  DocumentVersionSummary,
} from "@/src/lib/api";

type StoredDocument = DocumentFull;
type StoredVersion = DocumentVersionSummary & {
  content_html: string;
  content_text: string;
};

// Autosave fires often; only keep a version if the last one is older
// than this, so a burst of typing doesn't fill the list.
const VERSION_THROTTLE_MS = 60_000;
// Versions hold full HTML (photos included), so cap them per document.
const MAX_VERSIONS = 50;

export class DocumentNotFoundError extends Error {
  constructor() {
    super("Document not found");
    this.name = "DocumentNotFoundError";
  }
}

// ---------- tiny key/value layer: files on native, AsyncStorage on web

const IS_WEB = Platform.OS === "web";
const ROOT = `${FileSystem.documentDirectory ?? ""}mee/`;
let dirsReady: Promise<void> | null = null;

function ensureDirs(): Promise<void> {
  if (IS_WEB) return Promise.resolve();
  if (!dirsReady) {
    dirsReady = (async () => {
      for (const sub of ["", "docs/", "versions/"]) {
        const info = await FileSystem.getInfoAsync(ROOT + sub);
        if (!info.exists) {
          await FileSystem.makeDirectoryAsync(ROOT + sub, { intermediates: true });
        }
      }
    })().catch((e) => {
      dirsReady = null;
      throw e;
    });
  }
  return dirsReady;
}

async function readJson<T>(key: string, fallback: T): Promise<T> {
  try {
    if (IS_WEB) {
      const raw = await AsyncStorage.getItem(`mee.fs.${key}`);
      return raw ? (JSON.parse(raw) as T) : fallback;
    }
    await ensureDirs();
    const path = ROOT + key;
    const info = await FileSystem.getInfoAsync(path);
    if (!info.exists) return fallback;
    return JSON.parse(await FileSystem.readAsStringAsync(path)) as T;
  } catch {
    return fallback;
  }
}

async function writeJson(key: string, value: unknown): Promise<void> {
  const body = JSON.stringify(value);
  if (IS_WEB) {
    await AsyncStorage.setItem(`mee.fs.${key}`, body);
    return;
  }
  await ensureDirs();
  // Write next to the target, then swap, so a crash mid-write never
  // leaves a half-written document behind.
  const path = ROOT + key;
  const tmp = `${path}.tmp`;
  await FileSystem.writeAsStringAsync(tmp, body);
  await FileSystem.deleteAsync(path, { idempotent: true });
  await FileSystem.moveAsync({ from: tmp, to: path });
}

async function removeKey(key: string): Promise<void> {
  if (IS_WEB) {
    await AsyncStorage.removeItem(`mee.fs.${key}`);
    return;
  }
  await FileSystem.deleteAsync(ROOT + key, { idempotent: true });
}

// All writes go through one queue so two saves can't interleave and
// lose each other's index update.
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task);
  queue = run.catch(() => undefined);
  return run;
}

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

async function readIndex(): Promise<DocumentListItem[]> {
  const rows = await readJson<DocumentListItem[]>(INDEX_KEY, []);
  return Array.isArray(rows) ? rows : [];
}

async function upsertIndex(doc: StoredDocument): Promise<void> {
  const rows = (await readIndex()).filter((r) => r.id !== doc.id);
  rows.push(toListItem(doc));
  await writeJson(INDEX_KEY, rows);
}

async function readDoc(id: string): Promise<StoredDocument> {
  const doc = await readJson<StoredDocument | null>(docKey(id), null);
  if (!doc) throw new DocumentNotFoundError();
  return doc;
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
  const versions = await readJson<StoredVersion[]>(versionsKey(doc.id), []);
  const latest = versions[0];
  if (
    throttle &&
    latest &&
    Date.now() - new Date(latest.created_at).getTime() < VERSION_THROTTLE_MS
  ) {
    return;
  }
  versions.unshift(snapshotOf(doc));
  await writeJson(versionsKey(doc.id), versions.slice(0, MAX_VERSIONS));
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
  async listDocuments(): Promise<DocumentListItem[]> {
    const rows = await readIndex();
    return rows.sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1));
  },

  async getDocument(id: string): Promise<DocumentFull> {
    return readDoc(id);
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
        await pushVersion(existing, true);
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
      await writeJson(INDEX_KEY, rows.filter((r) => r.id !== id));
      await removeKey(docKey(id));
      await removeKey(versionsKey(id));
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

  async listVersions(id: string): Promise<DocumentVersionSummary[]> {
    await readDoc(id);
    const versions = await readJson<StoredVersion[]>(versionsKey(id), []);
    return versions.map(({ content_html: _h, content_text: _t, ...summary }) => summary);
  },

  restoreVersion(docId: string, versionId: string): Promise<DocumentFull> {
    return serial(async () => {
      const doc = await readDoc(docId);
      const versions = await readJson<StoredVersion[]>(versionsKey(docId), []);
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
