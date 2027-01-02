// Shared photo-import helpers for MEE.
//
// * `pickAndProcessPhotos()` - Wraps expo-image-picker's multi-select
//   flow and downsizes anything with a longer edge > 1600px through
//   expo-image-manipulator so a 4K portrait doesn't bloat the doc to
//   megabytes. Rejects HEIC/BMP/TIFF/etc. up front.
//
// * `buildFigureHtml()` / `buildCoverHtml()` — render one or more
//   processed photos into HTML for the editor. Cover-style adds a
//   full-page break so the image sits by itself on page one.

import * as ImagePicker from "expo-image-picker";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import { Alert } from "react-native";

export interface ProcessedPhoto {
  dataUri: string;
  width: number;
  height: number;
  caption: string;
  originalMime: string;
}

const SAFE_MIMES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/gif",
  "image/webp",
]);

const MAX_EDGE = 1600; // px — sharp on screen and for everyday printing
// Studio keeps enough pixels to fill the text area of an A4 or Letter
// page at 300 dots per inch.
const PRINT_BOX = { width: 2200, height: 3000 };

async function requestPerm(): Promise<boolean> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    if (!perm.canAskAgain) {
      Alert.alert(
        "Photos permission needed",
        "Open Settings to allow access so we can import photos.",
      );
    } else {
      Alert.alert(
        "Photos access needed",
        "We need permission to your photo library to import a photo.",
      );
    }
    return false;
  }
  return true;
}

export interface PickOptions {
  multiple: boolean;
  selectionLimit?: number;
  /** Keep enough pixels for a 300 dpi print. */
  printQuality?: boolean;
}

export async function pickAndProcessPhotos(
  opts: PickOptions,
): Promise<ProcessedPhoto[] | null> {
  const ok = await requestPerm();
  if (!ok) return null;

  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsMultipleSelection: opts.multiple,
    selectionLimit: opts.multiple ? (opts.selectionLimit ?? 20) : 1,
    base64: false,
    quality: 1,
  });
  if (res.canceled || !res.assets?.length) return null;

  const out: ProcessedPhoto[] = [];
  let skipped = 0;

  for (const asset of res.assets) {
    const mime = (asset.mimeType || "").toLowerCase();
    if (mime && !SAFE_MIMES.has(mime)) {
      skipped += 1;
      continue;
    }
    // Decide the output format. Keep PNG for transparent sources,
    // otherwise downsize to JPEG which is much smaller and universally
    // renderable in print PDF.
    const wantPng = mime === "image/png";
    const wantGif = mime === "image/gif";
    // We don't touch GIFs (would lose animation and expo doesn't have a
    // safe re-encoder). Import them as-is with a smaller preview.
    if (wantGif) {
      // Read a base64 straight from disk without re-encoding.
      try {
        const { readAsStringAsync, EncodingType } = await import(
          "expo-file-system/legacy"
        );
        const b64 = await readAsStringAsync(asset.uri, {
          encoding: (EncodingType as any)?.Base64 ?? "base64",
        });
        out.push({
          dataUri: `data:image/gif;base64,${b64}`,
          width: asset.width ?? 0,
          height: asset.height ?? 0,
          caption:
            (asset.fileName ?? "").replace(/\.[^.]+$/, "").slice(0, 80) ||
            "Photo",
          originalMime: "image/gif",
        });
      } catch {
        skipped += 1;
      }
      continue;
    }

    const longestEdge = Math.max(asset.width ?? 0, asset.height ?? 0);
    const w = asset.width ?? 0;
    const h = asset.height ?? 0;
    const byHeight = opts.printQuality
      ? h / PRINT_BOX.height > w / PRINT_BOX.width
      : h > w;
    const needsResize = opts.printQuality
      ? w > PRINT_BOX.width || h > PRINT_BOX.height
      : longestEdge > MAX_EDGE;
    const resizeSpec = needsResize
      ? [
          {
            resize: byHeight
              ? { height: opts.printQuality ? PRINT_BOX.height : MAX_EDGE }
              : { width: opts.printQuality ? PRINT_BOX.width : MAX_EDGE },
          },
        ]
      : [];
    try {
      const result = await manipulateAsync(asset.uri, resizeSpec, {
        compress: wantPng ? 1 : 0.85,
        format: wantPng ? SaveFormat.PNG : SaveFormat.JPEG,
        base64: true,
      });
      const finalMime = wantPng ? "image/png" : "image/jpeg";
      const dataUri = result.base64
        ? `data:${finalMime};base64,${result.base64}`
        : result.uri;
      out.push({
        dataUri,
        width: result.width ?? asset.width ?? 0,
        height: result.height ?? asset.height ?? 0,
        caption:
          (asset.fileName ?? "").replace(/\.[^.]+$/, "").slice(0, 80) ||
          "Photo",
        originalMime: mime || finalMime,
      });
    } catch {
      skipped += 1;
    }
  }

  if (skipped > 0) {
    Alert.alert(
      "Some photos were skipped",
      `${skipped} image${skipped === 1 ? " was" : "s were"} not in a supported format. Only JPG, PNG, GIF and WebP images can be imported.`,
    );
  }
  return out;
}

// Style for the editable caption. The dashed underline makes it look
// like a form field so writers know they can tap and rename it. The
// class is picked up by the print-CSS to hide the guideline.
const CAPTION_STYLE =
  "display:inline-block;color:#4D4B46;font-size:12px;margin-top:6px;" +
  "border-bottom:1px dashed rgba(0,0,0,0.18);padding:2px 6px;min-width:80px;";

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function buildFigureHtml(photo: ProcessedPhoto): string {
  const alt = esc(photo.caption);
  return (
    `<figure class="mee-photo" style="text-align:center;margin:0 0 1em 0;">` +
    `<img src="${photo.dataUri}" style="max-width:100%;height:auto;" alt="${alt}" />` +
    `<figcaption class="mee-photo-caption" style="${CAPTION_STYLE}">${alt}</figcaption>` +
    `</figure>`
  );
}

// Multiple photos: each one becomes its own figure separated by a hard
// page break so it prints on its own page. Web/preview reads that as a
// horizontal rule.
export function buildFiguresHtml(photos: ProcessedPhoto[]): string {
  if (photos.length === 1) return buildFigureHtml(photos[0]);
  return photos
    .map(buildFigureHtml)
    .join(
      `<div class="mee-page-break" style="page-break-after:always;border-top:1px dashed #C7BFAE;margin:1em 0;"></div>`,
    );
}

export function buildCoverHtml(photo: ProcessedPhoto): string {
  const alt = esc(photo.caption);
  return (
    `<section class="mee-photo-cover" style="page-break-after:always;text-align:center;padding:60px 0;">` +
    `<img src="${photo.dataUri}" style="max-width:88%;max-height:78vh;height:auto;box-shadow:0 6px 20px rgba(0,0,0,0.18);" alt="${alt}" />` +
    `<div class="mee-photo-caption" style="${CAPTION_STYLE}margin-top:16px;font-size:14px;">${alt}</div>` +
    `</section>`
  );
}

// Logo insertion — smaller inline image sized like a wordmark, no
// caption, kept editable so writers can align it (left/centre/right)
// via the toolbar. Uses the same safe-format guardrails.
export type LogoSize = "small" | "medium" | "large";

const LOGO_MAX: Record<LogoSize, number> = {
  small: 96,
  medium: 160,
  large: 240,
};

export function buildLogoHtml(
  photo: ProcessedPhoto,
  size: LogoSize = "medium",
): string {
  const maxWidth = LOGO_MAX[size];
  return (
    `<span class="mee-logo" style="display:inline-block;vertical-align:middle;line-height:0;">` +
    `<img src="${photo.dataUri}" alt="logo" style="max-width:${maxWidth}px;max-height:${Math.round(maxWidth * 0.6)}px;width:auto;height:auto;" />` +
    `</span>&nbsp;`
  );
}
