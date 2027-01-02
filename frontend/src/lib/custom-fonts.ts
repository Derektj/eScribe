// Custom-font upload — Carpet-tier feature.
//
// Users with Carpet-tier entitlement can bring their own licensed .ttf
// or .otf font files. We copy the picked file into the app's document
// directory, register it with `expo-font`, and persist the mapping
// `{ family, uri }` in AsyncStorage so the font survives app restarts.
//
// On every app boot we call `ensureCustomFontsLoaded()` so stored
// families are re-registered with expo-font before any screen tries
// to render them.
//
// The in-editor WebView (RichEditor) is a separate rendering context
// and cannot see the fonts we register with expo-font, so the editor
// separately puts the font file into the page (see font-embed.ts).
//
// Everything is 100% offline. No upload, no network call. The user's
// files never leave the device.

import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import * as Font from "expo-font";
import { useCallback, useEffect, useState } from "react";
import { Platform } from "react-native";

import { currentFileUri } from "@/src/lib/app-file-uri";
import { storage } from "@/src/utils/storage";

export type CustomFont = {
  family: string; // The display name the writer applies in the picker.
  uri: string;    // Local file:// URI (native) or data: URL (web).
  addedAt: number;
};

const STORAGE_KEY = "writer.custom_fonts";
const FONT_SUBDIR = "custom_fonts";

const loadedFamilies = new Set<string>();
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => {
    try { l(); } catch { /* ignore */ }
  });
}

async function ensureDir(): Promise<string> {
  const base = FileSystem.documentDirectory ?? "";
  const dir = `${base}${FONT_SUBDIR}`;
  try {
    const info = await FileSystem.getInfoAsync(dir);
    if (!info.exists) {
      await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
    }
  } catch {
    // Non-fatal — downstream calls will surface a clearer error.
  }
  return dir;
}

export async function listCustomFonts(): Promise<CustomFont[]> {
  const raw = await storage.getItem<CustomFont[]>(STORAGE_KEY, []);
  if (!Array.isArray(raw)) return [];
  return raw.map((f) => ({ ...f, uri: currentFileUri(f.uri, FONT_SUBDIR) }));
}

async function saveList(list: CustomFont[]): Promise<void> {
  await storage.setItem(STORAGE_KEY, list);
  emit();
}

// Registers every stored custom font with expo-font. Call on app boot
// (from the root layout) and whenever the list changes.
export async function ensureCustomFontsLoaded(): Promise<void> {
  const list = await listCustomFonts();
  await Promise.all(
    list.map(async (f) => {
      if (loadedFamilies.has(f.family)) return;
      try {
        await Font.loadAsync({ [f.family]: f.uri });
        loadedFamilies.add(f.family);
      } catch (e) {
        // Non-fatal — the file may have been deleted or the URI gone
        // stale. Keep the entry so the writer can delete it manually.
        if (__DEV__) {
          console.warn("[custom-fonts] load failed", f.family, e);
        }
      }
    }),
  );
}

// Opens the native document picker, lets the writer pick a .ttf/.otf
// file, copies it into the sandbox, loads it with expo-font, persists
// the entry. Returns the new CustomFont on success, or null if the
// writer cancelled.
export async function pickAndAddCustomFont(
  familyNameOverride?: string,
): Promise<CustomFont | null> {
  const picked = await DocumentPicker.getDocumentAsync({
    type: ["font/ttf", "font/otf", "application/octet-stream", "*/*"],
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (picked.canceled) return null;
  const asset = picked.assets?.[0];
  if (!asset?.uri) return null;

  // Derive a family name — strip extension, replace unsafe chars.
  const originalName = asset.name ?? "Custom Font";
  const base = originalName.replace(/\.(ttf|otf)$/i, "").replace(/_/g, " ");
  const family = (familyNameOverride?.trim() || base).replace(
    /[^A-Za-z0-9 _-]/g,
    "",
  ).trim() || `CustomFont-${Date.now()}`;

  // Guard against duplicates.
  const existing = await listCustomFonts();
  if (existing.find((e) => e.family.toLowerCase() === family.toLowerCase())) {
    throw new Error(
      `A custom font named "${family}" is already uploaded. Delete it first or pick a different name.`,
    );
  }

  // Determine extension / destination.
  const ext = (asset.name?.toLowerCase().endsWith(".otf") ? "otf" : "ttf");
  let finalUri = asset.uri;

  if (Platform.OS !== "web") {
    const dir = await ensureDir();
    const safeName = family.replace(/[^A-Za-z0-9_-]/g, "_");
    const dest = `${dir}/${safeName}-${Date.now()}.${ext}`;
    try {
      await FileSystem.copyAsync({ from: asset.uri, to: dest });
      finalUri = dest;
    } catch (e) {
      throw new Error(
        `Couldn't save font file to the app sandbox. ${(e as Error)?.message ?? ""}`.trim(),
      );
    }
  }

  // Register with expo-font so native Text renders in the family.
  try {
    await Font.loadAsync({ [family]: finalUri });
    loadedFamilies.add(family);
  } catch (e) {
    throw new Error(
      `Couldn't register "${family}" with the font engine. ${(e as Error)?.message ?? ""}`.trim(),
    );
  }

  const entry: CustomFont = { family, uri: finalUri, addedAt: Date.now() };
  const next = [...existing, entry];
  await saveList(next);
  return entry;
}

export async function removeCustomFont(family: string): Promise<void> {
  const list = await listCustomFonts();
  const match = list.find((f) => f.family === family);
  const next = list.filter((f) => f.family !== family);
  await saveList(next);
  loadedFamilies.delete(family);
  // Best-effort delete of the sandboxed file. We never block on it.
  if (match && Platform.OS !== "web" && match.uri?.startsWith("file:")) {
    try {
      await FileSystem.deleteAsync(match.uri, { idempotent: true });
    } catch { /* ignore */ }
  }
}

export function isCustomFontLoaded(family: string): boolean {
  return loadedFamilies.has(family);
}

// React hook — exposes a live-updating list of custom fonts and the
// `pick` / `remove` actions. Any screen that renders custom fonts
// should use this hook so changes anywhere propagate everywhere.
export function useCustomFonts() {
  const [fonts, setFonts] = useState<CustomFont[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    const list = await listCustomFonts();
    setFonts(list);
    setLoading(false);
  }, []);

  useEffect(() => {
    refresh();
    const listener = () => { refresh(); };
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, [refresh]);

  return {
    fonts,
    loading,
    refresh,
    pick: pickAndAddCustomFont,
    remove: removeCustomFont,
  };
}
