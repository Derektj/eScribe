// Brand Kit (Logo) — pick, persist, and inject a logo onto any cover
// or any page in the editor.
//
// Design goals
// ------------
// * 100% offline — the picked image is copied into the app documents
//   directory via `expo-file-system`, then inlined as a base64 data
//   URI when generating the HTML snippet that is inserted into the
//   RichEditor WebView. This avoids `file://` access restrictions
//   that vary across iOS/Android/web and keeps the saved document
//   self-contained.
// * Both-mode — one slot can be the "brand kit default" (persists
//   across documents) and a separate ad-hoc insertion can override
//   position/size for a single page without touching the default.
// * Lightweight — no backend, no network. Everything persists via
//   AsyncStorage + the app's document directory.
//
// What this module does NOT do:
// * Insert the HTML into the editor itself — call `logoHtml(entry)`
//   and hand the result to the editor's existing `insertHTML` plumbing.
// * Resize the actual image bytes — we only tag the <img> with a width.

import * as FileSystem from "expo-file-system/legacy";
import * as ImagePicker from "expo-image-picker";

import { currentFileUri } from "@/src/lib/app-file-uri";
import { storage } from "@/src/utils/storage";

export type LogoPosition = "top-left" | "top-center" | "top-right";
export type LogoSize = "small" | "medium" | "large";

export type BrandKitLogo = {
  uri: string;        // file:// URI inside the app documents dir.
  filename: string;   // Original filename (purely for display).
  mime: string;       // image/png · image/jpeg · image/webp · image/heic
  position: LogoPosition;
  size: LogoSize;
  addedAt: number;
};

const STORAGE_KEY = "writer.brand_kit";
const LOGO_SUBDIR = "brand_kit";

// Target pixel widths for the three size presets. Heights follow the
// natural aspect ratio of the uploaded image.
export const LOGO_SIZE_PX: Record<LogoSize, number> = {
  small: 80,
  medium: 120,
  large: 180,
};

// Human-readable labels used by the picker UI.
export const LOGO_POSITION_LABEL: Record<LogoPosition, string> = {
  "top-left":   "Top-left",
  "top-center": "Top-center",
  "top-right":  "Top-right",
};

export const LOGO_SIZE_LABEL: Record<LogoSize, string> = {
  small:  "Small",
  medium: "Medium",
  large:  "Large",
};

async function ensureDir(): Promise<string> {
  const base = FileSystem.documentDirectory ?? "";
  const dir = `${base}${LOGO_SUBDIR}`;
  try {
    const info = await FileSystem.getInfoAsync(dir);
    if (!info.exists) {
      await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
    }
  } catch {
    // Non-fatal.
  }
  return dir;
}

function mimeFromExt(uri: string): string {
  const lower = uri.toLowerCase();
  if (lower.endsWith(".png"))  return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".heic") || lower.endsWith(".heif")) return "image/heic";
  if (lower.endsWith(".gif"))  return "image/gif";
  return "image/jpeg";
}

/**
 * Launch the native image picker and persist the chosen image into
 * the app's documents directory. The returned entry has NO position
 * or size set — those are chosen in the picker modal before insert.
 *
 * Returns `null` if the user cancels. Caller can show a toast on
 * platform-level errors (we rethrow them unchanged).
 */
export async function pickLogo(): Promise<BrandKitLogo | null> {
  // Permission handling: image library access is required on iOS/
  // Android. We request contextually — the user has just tapped a
  // "Choose logo" action, so this is a well-timed ask.
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    // Caller decides whether to show an "Open settings" affordance.
    const err: Error & { permissionDenied?: boolean } = new Error(
      "Photo library permission not granted",
    );
    err.permissionDenied = true;
    throw err;
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsEditing: false,
    allowsMultipleSelection: false,
    quality: 1,
  });
  if (result.canceled || !result.assets?.length) return null;
  const asset = result.assets[0];
  const srcUri = asset.uri;
  const dir = await ensureDir();
  const filename = asset.fileName ?? `logo_${Date.now()}.png`;
  const dest = `${dir}/${filename}`;
  try {
    // Overwrite any previous logo at the same filename to keep the
    // dir tidy — we only ever maintain the current logo.
    const existing = await FileSystem.getInfoAsync(dest);
    if (existing.exists) {
      await FileSystem.deleteAsync(dest, { idempotent: true });
    }
    await FileSystem.copyAsync({ from: srcUri, to: dest });
  } catch (e) {
    throw new Error(`Could not save logo: ${(e as Error).message ?? e}`);
  }
  return {
    uri: dest,
    filename,
    mime: asset.mimeType ?? mimeFromExt(filename),
    position: "top-left",
    size: "medium",
    addedAt: Date.now(),
  };
}

/** Load the brand-kit default (if any) from AsyncStorage. */
export async function getBrandKit(): Promise<BrandKitLogo | null> {
  try {
    const raw = await storage.getItem<string>(STORAGE_KEY, "");
    if (!raw || typeof raw !== "string") return null;
    const parsed = JSON.parse(raw) as BrandKitLogo;
    parsed.uri = currentFileUri(parsed.uri, LOGO_SUBDIR);
    // Validate the file still exists — users can clear app data.
    const info = await FileSystem.getInfoAsync(parsed.uri);
    if (!info.exists) {
      await storage.removeItem(STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/** Save the brand-kit default. */
export async function setBrandKit(logo: BrandKitLogo | null): Promise<void> {
  if (!logo) {
    await storage.removeItem(STORAGE_KEY);
    return;
  }
  await storage.setItem(STORAGE_KEY, JSON.stringify(logo));
}

/** Remove the saved brand-kit logo + its on-disk file. */
export async function clearBrandKit(): Promise<void> {
  const current = await getBrandKit();
  if (current) {
    try {
      await FileSystem.deleteAsync(current.uri, { idempotent: true });
    } catch {
      // Non-fatal.
    }
  }
  await storage.removeItem(STORAGE_KEY);
}

/**
 * Read the logo file and return a self-contained <div><img/></div>
 * HTML snippet positioned according to `logo.position` and `logo.size`.
 *
 * The image is inlined as a base64 data URI so the resulting document
 * remains portable (DOCX export, PDF export, cross-device sync) and
 * so the WebView does not need `file://` access.
 */
export async function logoHtml(logo: BrandKitLogo): Promise<string> {
  let dataUri = "";
  try {
    const b64 = await FileSystem.readAsStringAsync(logo.uri, {
      encoding: FileSystem.EncodingType.Base64,
    });
    dataUri = `data:${logo.mime};base64,${b64}`;
  } catch {
    // If reading fails, return an empty wrapper rather than crashing;
    // the editor will simply insert nothing visible.
    return "<div></div>";
  }
  const width = LOGO_SIZE_PX[logo.size];
  const horizontalCss =
    logo.position === "top-left"
      ? "left:24px;"
      : logo.position === "top-right"
        ? "right:24px;"
        : "left:50%;transform:translateX(-50%);";
  // Use display:block + max-width to keep the natural aspect ratio.
  return (
    `<div class="mee-logo" contenteditable="false" style="position:absolute;` +
    `top:24px;${horizontalCss}z-index:20;pointer-events:none;` +
    `width:${width}px;max-width:50%;">` +
    `<img src="${dataUri}" alt="logo" style="width:100%;height:auto;` +
    `display:block;border:0;" draggable="false"/></div>`
  );
}
