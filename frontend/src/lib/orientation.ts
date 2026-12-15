// Document orientation helpers — pairs the backend `orientation` field
// on templates with a persistent HTML marker on documents, plus a small
// wrapper around `expo-screen-orientation` for the one-time rotate prompt.
//
// Contract
// --------
// • Templates declare `orientation: "portrait" | "landscape"` in the API.
// • When the writer opens a landscape template, we inject an invisible
//   marker at the top of the document HTML so the doc "remembers" its
//   preferred orientation across reopens and future export/print flows:
//       <!-- mee-orientation: landscape -->
// • The one-time prompt only fires at open time on the home screen; it
//   never re-fires on subsequent opens of the same doc (kept simple —
//   writers can rotate the device themselves after that).

import * as ScreenOrientation from "expo-screen-orientation";
import { useFocusEffect } from "expo-router";
import { useCallback } from "react";
import { Alert, Platform } from "react-native";

// Set whenever we force landscape, so the app knows it owes the writer
// a trip back to portrait once they leave the landscape document.
// Before this flag existed the lock was never released, and the phone
// stayed sideways after the Daily & Weekly Planner was closed.
let landscapeForced = false;

export type DocOrientation = "portrait" | "landscape";

const MARKER_RE = /<!--\s*mee-orientation:\s*(portrait|landscape)\s*-->/i;

// Add the marker if not already present. Idempotent.
export function withOrientationMarker(html: string, orientation: DocOrientation): string {
  if (MARKER_RE.test(html)) return html;
  return `<!-- mee-orientation: ${orientation} -->\n${html}`;
}

// Read the doc's preferred orientation from its HTML marker.
// Returns "portrait" by default when no marker is present.
export function readDocOrientation(html: string): DocOrientation {
  const m = html.match(MARKER_RE);
  if (!m) return "portrait";
  return (m[1].toLowerCase() as DocOrientation) === "landscape"
    ? "landscape"
    : "portrait";
}

// Show a one-shot Alert asking the writer whether to rotate the device
// into landscape. Called at template-open time when the picked template
// declares `orientation: "landscape"`.
//
// Resolves after the writer picks an option so the caller can proceed
// with navigation. Never throws — a failed lock (e.g. web preview) is
// silently swallowed since screen-orientation is best-effort.
export function promptRotateForLandscape(templateName: string): Promise<void> {
  return new Promise((resolve) => {
    Alert.alert(
      "Best in landscape",
      `“${templateName}” is wider than a phone screen in portrait. Rotate now so the whole layout fits, or keep portrait and scroll sideways. The app goes back to portrait when you leave the document.`,
      [
        {
          text: "Keep portrait",
          style: "cancel",
          onPress: () => resolve(),
        },
        {
          text: "Rotate now",
          onPress: async () => {
            try {
              await ScreenOrientation.lockAsync(
                ScreenOrientation.OrientationLock.LANDSCAPE,
              );
              landscapeForced = true;
            } catch {
              // No-op on web / when the lock isn't supported.
            }
            resolve();
          },
        },
      ],
      { cancelable: false },
    );
  });
}

// Release any previous lock — safe to call any time (e.g. when the
// writer leaves the editor / opens a portrait doc). Never throws.
export async function unlockOrientation(): Promise<void> {
  try {
    await ScreenOrientation.unlockAsync();
  } catch {
    /* no-op */
  }
}

// Best-effort landscape lock without a prompt. Useful when the writer
// explicitly asks (via slash command / planner controls) rather than
// through the auto-prompt path above.
export async function lockLandscape(): Promise<boolean> {
  try {
    await ScreenOrientation.lockAsync(
      ScreenOrientation.OrientationLock.LANDSCAPE,
    );
    landscapeForced = true;
    return true;
  } catch {
    return false;
  }
}

// Whether screen-orientation locks work on the current platform.
// Web preview & some tablets in split-screen ignore lock requests, so
// we only trust the prompt path — this helper is exported for callers
// that want to hide UI when the underlying capability is missing.
export const canLockOrientation: boolean = Platform.OS !== "web";

// Undo a landscape lock we applied: snap back to upright portrait, then
// hand rotation back to the device so the writer can still turn the
// phone freely. Only acts when we forced landscape, so a writer who
// rotated the phone themselves is left alone. Never throws.
export async function restorePortraitIfForced(): Promise<void> {
  if (!landscapeForced || Platform.OS === "web") return;
  landscapeForced = false;
  try {
    await ScreenOrientation.lockAsync(
      ScreenOrientation.OrientationLock.PORTRAIT_UP,
    );
    // Give the rotation animation time to finish before unlocking,
    // otherwise iOS can bounce straight back to landscape.
    setTimeout(() => {
      ScreenOrientation.unlockAsync().catch(() => {});
    }, 900);
  } catch {
    /* no-op */
  }
}

// Drop into any tab screen: whenever the screen comes back into view
// (for example after closing a landscape planner), portrait returns.
export function useRestorePortraitOnFocus(): void {
  useFocusEffect(
    useCallback(() => {
      void restorePortraitIfForced();
    }, []),
  );
}
