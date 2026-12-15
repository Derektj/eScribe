// SALIHUB — haptic vocabulary.
// -----------------------------------------------------------------
// One small set of feels used across the hub, the game start pages,
// the MGC console and the in-game cards, so every tap in SaliHub
// speaks the same language:
//
//   tap      — light impact: ordinary buttons, rows, closing things
//   select   — selection tick: toggles, segments, steppers, slices
//   commit   — medium impact: starting a game, big decisions
//   success  — notification: something good was confirmed
//   alert    — warning notification: a run ended, a prompt appeared
//
// Built on the shared helper, which is a silent no-op on web and on
// phones without a haptic motor, and never throws.

import { useEffect } from "react";

import { haptic, hapticSelection } from "@/src/games/space/haptics";

export type Feel = "tap" | "select" | "commit" | "success" | "alert";

export function feel(kind: Feel = "tap") {
  switch (kind) {
    case "tap":
      haptic("light");
      break;
    case "select":
      hapticSelection();
      break;
    case "commit":
      haptic("medium");
      break;
    case "success":
      haptic("success");
      break;
    case "alert":
      haptic("warn");
      break;
  }
}

/** Wrap a press handler so it fires a haptic first. */
export function withFeel<A extends unknown[]>(
  fn: ((...args: A) => void) | undefined,
  kind: Feel = "tap",
): (...args: A) => void {
  return (...args: A) => {
    feel(kind);
    fn?.(...args);
  };
}

/** Fire a haptic once each time `shown` turns true (e.g. a card opens). */
export function useFeelOnShow(shown: boolean, kind: Feel = "alert") {
  useEffect(() => {
    if (shown) feel(kind);
  }, [shown, kind]);
}
