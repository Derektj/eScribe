// Small JSON store in the app's private documents folder.
//
// Used for everything the writer makes (documents, versions, their own
// templates). AsyncStorage is only for small settings: on Android it
// refuses rows above about 2 MB, which one photo can exceed.
//
// Files live under <documentDirectory>/mee/. On web (dev preview only)
// the same keys go to AsyncStorage.

import AsyncStorage from "@react-native-async-storage/async-storage";
import * as FileSystem from "expo-file-system/legacy";
import { Platform } from "react-native";

const IS_WEB = Platform.OS === "web";
const ROOT = `${FileSystem.documentDirectory ?? ""}mee/`;
const WEB_PREFIX = "mee.fs.";
let dirsReady: Promise<void> | null = null;

/** The file is there but its contents can't be understood. */
export class DamagedFileError extends Error {
  constructor(key: string) {
    super(`Damaged file: ${key}`);
    this.name = "DamagedFileError";
  }
}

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

function parse<T>(key: string, raw: string): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new DamagedFileError(key);
  }
}

/**
 * Reads a file. `null` means it was never written. Throws
 * DamagedFileError if it can't be parsed, or the system's own error if
 * it can't be read, so callers never mistake a failure for "empty" and
 * overwrite the writer's work.
 */
export async function readJson<T>(key: string): Promise<T | null> {
  if (IS_WEB) {
    const raw = await AsyncStorage.getItem(WEB_PREFIX + key);
    return raw === null ? null : parse<T>(key, raw);
  }
  await ensureDirs();
  const path = ROOT + key;
  if ((await FileSystem.getInfoAsync(path)).exists) {
    return parse<T>(key, await FileSystem.readAsStringAsync(path));
  }
  // writeJson was cut off between removing the old file and renaming
  // the new one: the finished new copy is still in the .tmp file.
  const tmp = `${path}.tmp`;
  if ((await FileSystem.getInfoAsync(tmp)).exists) {
    return parse<T>(key, await FileSystem.readAsStringAsync(tmp));
  }
  return null;
}

export async function writeJson(key: string, value: unknown): Promise<void> {
  const body = JSON.stringify(value);
  if (IS_WEB) {
    await AsyncStorage.setItem(WEB_PREFIX + key, body);
    return;
  }
  await ensureDirs();
  // Write next to the target, then swap. If the app dies part way,
  // either the old file or the finished .tmp is intact (see readJson).
  const path = ROOT + key;
  const tmp = `${path}.tmp`;
  const old = await FileSystem.getInfoAsync(path);
  if (!old.exists && (await FileSystem.getInfoAsync(tmp)).exists) {
    // A cut-off swap left the only good copy in .tmp: put it in place
    // before reusing that name.
    await FileSystem.moveAsync({ from: tmp, to: path });
  }
  await FileSystem.writeAsStringAsync(tmp, body);
  await FileSystem.deleteAsync(path, { idempotent: true });
  await FileSystem.moveAsync({ from: tmp, to: path });
}

export async function removeKey(key: string): Promise<void> {
  if (IS_WEB) {
    await AsyncStorage.removeItem(WEB_PREFIX + key);
    return;
  }
  await FileSystem.deleteAsync(`${ROOT}${key}.tmp`, { idempotent: true });
  await FileSystem.deleteAsync(ROOT + key, { idempotent: true });
}

/** Keys stored in a sub-folder, e.g. listKeys("docs/") → ["docs/a.json"]. */
export async function listKeys(folder: "docs/" | "versions/"): Promise<string[]> {
  if (IS_WEB) {
    const all = await AsyncStorage.getAllKeys();
    return all
      .filter((k) => k.startsWith(WEB_PREFIX + folder))
      .map((k) => k.slice(WEB_PREFIX.length));
  }
  await ensureDirs();
  const names = await FileSystem.readDirectoryAsync(ROOT + folder);
  const keys = names
    .filter((n) => /\.json(\.tmp)?$/.test(n))
    .map((n) => folder + n.replace(/\.tmp$/, ""));
  return Array.from(new Set(keys));
}

/** One queue for all writes, so two saves can't lose each other's changes. */
export function createQueue() {
  let queue: Promise<unknown> = Promise.resolve();
  return function serial<T>(task: () => Promise<T>): Promise<T> {
    const run = queue.then(task, task);
    queue = run.catch(() => undefined);
    return run;
  };
}
