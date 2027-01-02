// Small AsyncStorage-backed MRU cache for the writer's most recent
// export / save-as targets. Powers the "Recent" chip strip that
// appears above the format grid in the FileOpsDropdown so a writer
// can re-run the same PDF-to-WhatsApp flow (or whatever) in one tap
// instead of walking the sub-menu again.
//
// A "destination" is intentionally represented as `{format, mode}`
// rather than the share-sheet target. iOS / Android do NOT tell us
// which app the writer picked from the share-sheet, so trying to
// store "WhatsApp" or "Mail" would be a lie. What we CAN remember is
// whether the writer launched a Save flow or an Export flow and which
// file format they chose — the share-sheet does the rest.

import AsyncStorage from "@react-native-async-storage/async-storage";

export type ExportMode = "save" | "export";
export type RecentFileFormat = "txt" | "html" | "rtf" | "pdf" | "printpdf";

export type RecentExport = {
  format: RecentFileFormat;
  mode: ExportMode;
  at: number;
};

const KEY = "mee.recent-exports.v1";
const CAP = 5;

type Listener = (items: RecentExport[]) => void;
const listeners = new Set<Listener>();

let cached: RecentExport[] | null = null;

/** Load the current recent list. Memoised in-process; still safe to
 *  call on every render — subsequent calls hit the in-memory cache. */
export async function loadRecentExports(): Promise<RecentExport[]> {
  if (cached) return cached;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    cached = raw ? (JSON.parse(raw) as RecentExport[]) : [];
  } catch {
    cached = [];
  }
  return cached;
}

/** Push a new entry to the front. Duplicates (same format+mode) are
 *  bubbled up rather than appended so the list stays short. */
export async function recordRecentExport(
  format: RecentFileFormat,
  mode: ExportMode,
): Promise<void> {
  const list = await loadRecentExports();
  const next: RecentExport[] = [
    { format, mode, at: Date.now() },
    ...list.filter((r) => !(r.format === format && r.mode === mode)),
  ].slice(0, CAP);
  cached = next;
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // best-effort — the in-memory cache keeps us consistent for this
    // session even if persistence failed.
  }
  listeners.forEach((fn) => fn(next));
}

/** Subscribe to list changes. Returns an unsubscribe function. */
export function subscribeRecentExports(cb: Listener): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

/** Clear everything — mostly for the debug/settings pane. */
export async function clearRecentExports(): Promise<void> {
  cached = [];
  try {
    await AsyncStorage.removeItem(KEY);
  } catch {
    // ignore
  }
  listeners.forEach((fn) => fn([]));
}
