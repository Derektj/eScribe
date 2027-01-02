// Photo insertion for the rich editor — extracted from
// `app/editor/[id].tsx` so the screen stays focused on document
// state and doesn't also own three modals + two `useState` slots.
//
// Usage in the editor:
//
//   const insertPhoto = usePhotoInsertion({ insertHtmlAtCaret });
//   ...
//   <ToolbarButton onPress={insertPhoto.pickAndInsertImage} />
//   <ToolbarButton onPress={insertPhoto.pickAndInsertLogo} />
//   ...
//   {insertPhoto.overlays}
//
// One hook call, one JSX fragment. All the pending-photo state,
// framing and page-break stitching lives here.

import React, { useCallback, useState } from "react";
import { Alert } from "react-native";

import {
  PhotoInsertOptions,
  type PhotoInsertStyle,
} from "@/src/components/photo-insert-options";
import { PhotoMultiReview } from "@/src/components/photo-multi-review";
import { useEntitlements } from "@/src/lib/entitlements";
import {
  buildCoverHtml,
  buildFiguresHtml,
  buildLogoHtml,
  pickAndProcessPhotos,
  type ProcessedPhoto,
} from "@/src/lib/photo-import";
import {
  buildFramedFigureHtml,
  type PhotoFrame,
} from "@/src/lib/photo-suite";

const PAGE_BREAK_HTML = `<div class="mee-page-break" style="page-break-after:always;border-top:1px dashed #C7BFAE;margin:1em 0;"></div>`;

function buildFigureHtml(photo: ProcessedPhoto, frame: PhotoFrame): string {
  if (frame === "none") return buildFiguresHtml([photo]);
  return buildFramedFigureHtml(photo, frame, photo.caption);
}

export interface UsePhotoInsertionOptions {
  // Called with the resulting HTML fragment — the hook doesn't know
  // whether it's a WebView bridge or a native contenteditable.
  insertHtmlAtCaret: (html: string) => void;
  // Optional callback fired right before the picker opens; the
  // editor uses it to close any "more" tray it might have open.
  onBeforePick?: () => void;
}

export interface PhotoInsertionApi {
  pickAndInsertImage: () => Promise<void>;
  pickAndInsertLogo: () => Promise<void>;
  overlays: React.ReactElement;
}

export function usePhotoInsertion(
  opts: UsePhotoInsertionOptions,
): PhotoInsertionApi {
  const { insertHtmlAtCaret, onBeforePick } = opts;

  const printQuality = useEntitlements().has("print_ready_pdf");

  const [pendingSingle, setPendingSingle] = useState<ProcessedPhoto | null>(
    null,
  );
  const [pendingMulti, setPendingMulti] = useState<ProcessedPhoto[]>([]);

  const pickAndInsertImage = useCallback(async () => {
    onBeforePick?.();
    try {
      const photos = await pickAndProcessPhotos({ multiple: true, printQuality });
      if (!photos || photos.length === 0) return;
      if (photos.length === 1) {
        // Show the Figure vs Cover chooser for a single photo.
        setPendingSingle(photos[0]);
        return;
      }
      // Multi-photo insert — show the review sheet so writers can
      // reorder, rotate, rename or remove before commit.
      setPendingMulti(photos);
    } catch (e) {
      Alert.alert(
        "Insert failed",
        e instanceof Error ? e.message : "Please try again.",
      );
    }
  }, [onBeforePick, printQuality]);

  const pickAndInsertLogo = useCallback(async () => {
    onBeforePick?.();
    try {
      const photos = await pickAndProcessPhotos({ multiple: false });
      if (!photos || photos.length === 0) return;
      insertHtmlAtCaret(buildLogoHtml(photos[0], "medium"));
    } catch (e) {
      Alert.alert(
        "Insert failed",
        e instanceof Error ? e.message : "Please try again.",
      );
    }
  }, [insertHtmlAtCaret, onBeforePick]);

  const commitSingle = useCallback(
    (photo: ProcessedPhoto, style: PhotoInsertStyle, frame: PhotoFrame) => {
      setPendingSingle(null);
      if (style === "cover") {
        insertHtmlAtCaret(buildCoverHtml(photo));
        return;
      }
      insertHtmlAtCaret(buildFigureHtml(photo, frame));
    },
    [insertHtmlAtCaret],
  );

  const commitMulti = useCallback(
    (final: ProcessedPhoto[], frame: PhotoFrame) => {
      setPendingMulti([]);
      const html = final
        .map((p) => buildFigureHtml(p, frame))
        // Hard page-break between images so each lands on its own
        // page when the writer prints or exports.
        .join(PAGE_BREAK_HTML);
      insertHtmlAtCaret(html);
    },
    [insertHtmlAtCaret],
  );

  const overlays = (
    <>
      <PhotoInsertOptions
        visible={pendingSingle !== null}
        photo={pendingSingle}
        onClose={() => setPendingSingle(null)}
        onConfirm={commitSingle}
      />
      <PhotoMultiReview
        visible={pendingMulti.length > 0}
        photos={pendingMulti}
        onClose={() => setPendingMulti([])}
        onConfirm={commitMulti}
      />
    </>
  );

  return { pickAndInsertImage, pickAndInsertLogo, overlays };
}
