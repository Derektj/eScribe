// Space — thin haptics helper.
// -----------------------------------------------------------------
// Tiny wrapper over `expo-haptics` that is a no-op on web (haptics
// aren't available in the browser) and silently swallows errors on
// native. Keeping it dumb so call sites can fire haptics without
// needing try/catch at every site.

import { Platform } from "react-native";
import * as Haptics from "expo-haptics";

export type HapticKind =
  | "light"
  | "medium"
  | "heavy"
  | "warn"
  | "error"
  | "success";

// Player setting (Space pause panel): haptics on or off.
let enabled = true;
export function setHapticsEnabled(v: boolean) {
  enabled = v;
}
export function hapticsEnabled(): boolean {
  return enabled;
}

export function haptic(kind: HapticKind) {
  if (Platform.OS === "web" || !enabled) return;
  try {
    switch (kind) {
      case "light":
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        break;
      case "medium":
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        break;
      case "heavy":
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
        break;
      case "warn":
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        break;
      case "error":
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        break;
      case "success":
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        break;
    }
  } catch {
    // never fatal
  }
}

// Selection-style nudge; used for the launch rumble ticks on
// native so the pod feels like it's shaking.
export function hapticSelection() {
  if (Platform.OS === "web" || !enabled) return;
  try {
    Haptics.selectionAsync();
  } catch {
    // never fatal
  }
}

// Car-horn double-tap: two medium impacts with a ~110 ms gap so the
// pattern reads as the classic "beep-beep" of a toot on a steering
// wheel. Used by the retro-car Start pill on the Home gateway to
// carry the engine metaphor into the fingertips.
//
// Why not a custom vibration pattern?
// `expo-haptics` doesn't expose custom-waveform APIs on either
// platform — we only get the system impact/notification/selection
// primitives. Stacking two Medium impacts with a short delay is
// the closest we can get to a horn feel without pulling in a
// heavier native library. On iOS the Taptic Engine renders it
// cleanly; on Android the Vibrator echoes each impact as a short
// buzz. On web it's a silent no-op (handled by the early return).
export function hapticHorn() {
  if (Platform.OS === "web") return;
  try {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    // 110 ms matches the human ear's two-tap threshold — close
    // enough to feel linked, far enough that it doesn't blur
    // into a single long buzz.
    setTimeout(() => {
      try {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      } catch {
        // never fatal
      }
    }, 110);
  } catch {
    // never fatal
  }
}
