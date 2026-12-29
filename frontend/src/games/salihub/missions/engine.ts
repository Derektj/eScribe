// Mission hooks shared by every game engine.
// -----------------------------------------------------------------
// A mission plays a slice of a game's levels (usually three). The
// play screen passes the slice to the game; the game starts on its
// first level, ends the run as a clear when the last level is
// survived, and reports the outcome here instead of drawing its own
// game-over card.

import { useEffect, useRef } from "react";

import { useEntranceActive } from "@/src/games/salihub/transition/entrance";

export type MissionSpan = { first: number; last: number };

export type MissionRun = {
  cleared: boolean;
  reason: string;
  score: number;
  /** Highest level reached in this run. */
  maxLevel: number;
  /** Space only: ink collected, shown on the result. */
  ink?: number;
  /** Set only when the run went through the coordinate prompt. */
  coordsLocked?: boolean | null;
};

/** Props every mission-aware game accepts. */
export type MissionProps = {
  mission?: MissionSpan;
  /** Carried choice from an earlier run (Space and Air, Level 2). */
  coordsLocked?: boolean | null;
  onMissionEnd?: (run: MissionRun) => void;
};

/** Reason used when a mission's last level is survived. */
export const MISSION_CLEARED = "Mission cleared.";

/**
 * Reports a finished run once, as soon as the game has its recap.
 * `isWin` tells the game's own winning endings (its final level)
 * apart from failures.
 */
export function useMissionReport(opts: {
  mission?: MissionSpan;
  onMissionEnd?: (run: MissionRun) => void;
  reason: string | null;
  recap: { finalScore: number; maxLevel: number } | null;
  isWin?: (reason: string) => boolean;
  coordsLocked?: () => boolean | null | undefined;
}) {
  const { mission, onMissionEnd, reason, recap, isWin, coordsLocked } = opts;
  const done = useRef(false);
  useEffect(() => {
    if (!mission || !onMissionEnd || !reason || !recap || done.current) return;
    done.current = true;
    const cleared =
      reason === MISSION_CLEARED ||
      (recap.maxLevel >= mission.last && !!isWin?.(reason));
    onMissionEnd({
      cleared,
      reason,
      score: recap.finalScore,
      maxLevel: recap.maxLevel,
      coordsLocked:
        coordsLocked && mission.first <= 2 && recap.maxLevel >= 2
          ? coordsLocked()
          : undefined,
    });
  }, [mission, onMissionEnd, reason, recap, isWin, coordsLocked]);
}

/**
 * Starts the run on the mission's first level, once, after the
 * game's own reset. `jumpTo` puts the game on that level the same
 * way its normal progression would.
 */
export function useMissionStart(
  mission: MissionSpan | undefined,
  jumpTo: (level: number) => void,
) {
  const done = useRef(false);
  useEffect(() => {
    if (done.current || !mission || mission.first <= 1) return;
    done.current = true;
    jumpTo(mission.first);
  }, [mission, jumpTo]);
}

/**
 * True while the play screen's entrance (letter, 3-2-1) is showing.
 * Game loops read it to hold still until the countdown ends, so no
 * run loses time or a life before the player can touch anything.
 */
export function useEntranceHold() {
  const entering = useEntranceActive();
  const ref = useRef(entering);
  useEffect(() => {
    ref.current = entering;
  }, [entering]);
  return ref;
}
