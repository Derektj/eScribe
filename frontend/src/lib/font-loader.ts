// Loads a font family at runtime.
//
// Catalogue fonts ship inside the app (assets/fonts, see
// scripts/export-offline-data.py) and load with no internet. The
// Google Fonts download below is only a fallback for any family that
// is not bundled.
//
// IMPORTANT: Google Fonts rotates the version-pinned .ttf URLs on their
// gstatic CDN. Any URL we hard-code (`.../v39/....ttf`) can 404 months
// later and silently break the font picker (every row then falls back
// to the system font — see Nov 2026 bug). So instead of trusting a
// stored URL, we resolve the CURRENT font URL at runtime by calling
// the Google Fonts CSS API with an old User-Agent that forces a plain
// TTF response, parsing the `url(...)` out of the stylesheet, and
// downloading that fresh URL into the app sandbox. This is self-
// healing: it keeps working as Google rotates versions.
//
// On web, we just inject a `<link>` tag to the standard CSS2 endpoint
// and let the browser do the rest.

import * as FileSystem from "expo-file-system/legacy";
import { BUNDLED_FONTS } from "@/src/data/bundled-fonts";
import * as Font from "expo-font";
import { Platform } from "react-native";

const loaded = new Set<string>();
const inflight = new Map<string, Promise<boolean>>();

// Mac OS X 10.5 Safari User-Agent — Google Fonts serves plain TTF (not
// EOT or WOFF) to this UA. An IE-era UA returns EOT which Android
// cannot parse; a modern UA returns WOFF2 which Android expo-font
// cannot parse. Safari 4 lands right in the sweet spot.
const LEGACY_UA =
  "Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10_5_7; en-us) AppleWebKit/530.19 (KHTML, like Gecko) Version/4.0.2 Safari/530.19";

function safeFilename(family: string): string {
  return family.replace(/[^A-Za-z0-9_-]/g, "_");
}

function localPathFor(family: string): string {
  // v3 — bumped again when we moved to the backend-proxied TTF stream
  // to guarantee every device re-downloads through the new path.
  return `${FileSystem.documentDirectory ?? ""}fonts_v3/${safeFilename(family)}.ttf`;
}

async function ensureFontDir() {
  const dir = `${FileSystem.documentDirectory ?? ""}fonts_v3`;
  try {
    const info = await FileSystem.getInfoAsync(dir);
    if (!info.exists) {
      await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
    }
  } catch {
    // Non-fatal — the Font.loadAsync step will surface any real error.
  }
}

// Peeks at the first few bytes of a cached font file to confirm it's
// a real TrueType / OpenType. A valid TTF starts with `\x00\x01\x00\x00`
// (`0x00010000`) and an OTF starts with `OTTO` (`0x4F54544F`). Anything
// else (EOT, WOFF, HTML error page) is treated as corrupt.
async function fileLooksLikeTtf(uri: string): Promise<boolean> {
  try {
    const head = await FileSystem.readAsStringAsync(uri, {
      encoding: FileSystem.EncodingType.Base64,
      length: 4,
      position: 0,
    });
    // Base64 of first 4 bytes. TTF magic `0x00010000` -> "AAEAAA==".
    // OTF magic `OTTO` -> "T1RUTw==".
    return head.startsWith("AAEAAA") || head.startsWith("T1RUTw");
  } catch {
    return false;
  }
}

// Asks Google Fonts for the current TTF URL for `family`. Returns null
// if the family isn't on Google Fonts (e.g. custom-bundled family) or
// the request fails.
async function resolveCurrentTtfUrl(family: string): Promise<string | null> {
  try {
    const cssUrl = `https://fonts.googleapis.com/css?family=${encodeURIComponent(
      family,
    )}`;
    const res = await fetch(cssUrl, {
      headers: { "User-Agent": LEGACY_UA },
    });
    if (!res.ok) return null;
    const css = await res.text();
    // Grab the first `url(...)` inside the stylesheet.
    const match = css.match(/url\(([^)]+)\)/);
    if (!match) return null;
    return match[1].trim().replace(/^['"]|['"]$/g, "");
  } catch {
    return null;
  }
}

async function downloadThenLoad(
  family: string,
  fallbackUrl?: string,
): Promise<boolean> {
  try {
    await ensureFontDir();
    const dest = localPathFor(family);
    const info = await FileSystem.getInfoAsync(dest);
    // Treat obviously-corrupt cached files (0-byte or tiny) as missing,
    // and verify the magic bytes so we don't trust an EOT/WOFF/HTML-error
    // file that an older build may have saved under a `.ttf` name.
    const bigEnough =
      info.exists &&
      typeof (info as { size?: number }).size === "number" &&
      ((info as { size?: number }).size ?? 0) > 2048;
    const existsAndSane = bigEnough && (await fileLooksLikeTtf(dest));
    if (!existsAndSane) {
      if (info.exists) {
        try {
          await FileSystem.deleteAsync(dest, { idempotent: true });
        } catch { /* ignore */ }
      }
      // Not bundled (e.g. a family added later): fetch it straight from
      // Google Fonts once and keep it on the phone.
      const resolveOrder: string[] = [];
      const resolved = await resolveCurrentTtfUrl(family);
      if (resolved) resolveOrder.push(resolved);
      if (fallbackUrl && !resolveOrder.includes(fallbackUrl)) {
        resolveOrder.push(fallbackUrl);
      }
      if (resolveOrder.length === 0) {
        if (__DEV__) {
          console.warn("[fonts] no URL could be resolved for", family);
        }
        return false;
      }
      let gotTtf = false;
      for (const url of resolveOrder) {
        try {
          const dl = await FileSystem.downloadAsync(url, dest);
          if (dl.status < 200 || dl.status >= 300) {
            if (__DEV__) {
              console.warn("[fonts] download failed", family, dl.status, url);
            }
            continue;
          }
          if (await fileLooksLikeTtf(dest)) {
            gotTtf = true;
            break;
          }
          if (__DEV__) {
            console.warn("[fonts] not a TTF, trying next", family, url);
          }
          try {
            await FileSystem.deleteAsync(dest, { idempotent: true });
          } catch { /* ignore */ }
        } catch (e) {
          if (__DEV__) {
            console.warn("[fonts] fetch error", family, url, e);
          }
        }
      }
      if (!gotTtf) return false;
    }
    // Use the `{ uri }` object form — most reliable on Expo Go Android.
    await Font.loadAsync({ [family]: { uri: dest } });
    loaded.add(family);
    return true;
  } catch (e) {
    if (__DEV__) {
      console.warn("[fonts] failed to load", family, e);
    }
    return false;
  }
}

export async function loadGoogleFont(
  family: string,
  ttfUrl?: string,
): Promise<boolean> {
  if (loaded.has(family)) return true;
  // Every catalogue font ships inside the app, so it works offline.
  const bundled = BUNDLED_FONTS[family];
  if (bundled) {
    try {
      await Font.loadAsync({ [family]: bundled });
      loaded.add(family);
      return true;
    } catch (e) {
      if (__DEV__) console.warn("[fonts] bundled load failed", family, e);
    }
  }
  if (Platform.OS === "web") {
    ensureWebFontLink(family);
    loaded.add(family);
    return true;
  }
  if (inflight.has(family)) return inflight.get(family)!;

  const promise = downloadThenLoad(family, ttfUrl);
  inflight.set(family, promise);
  try {
    return await promise;
  } finally {
    inflight.delete(family);
  }
}

export function isFontLoaded(family: string): boolean {
  return loaded.has(family);
}

// Web: inject Google Fonts stylesheet so RN Web can render the family.
function ensureWebFontLink(family: string) {
  if (typeof document === "undefined") return;
  const id = `gf-${family.replace(/\s+/g, "-")}`;
  if (document.getElementById(id)) return;
  const link = document.createElement("link");
  link.id = id;
  link.rel = "stylesheet";
  link.href = `https://fonts.googleapis.com/css2?family=${family.replace(
    /\s+/g,
    "+",
  )}:ital,wght@0,400;0,700;1,400;1,700&display=swap`;
  document.head.appendChild(link);
}

export async function loadFontsBatch(
  items: { family: string; ttf: string }[],
): Promise<void> {
  await Promise.all(items.map((i) => loadGoogleFont(i.family, i.ttf)));
}
