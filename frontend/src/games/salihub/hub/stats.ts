// SALIHUB hub — what you've played, read from each game's local
// high-score store.
// -----------------------------------------------------------------
// Feeds the pick tiles ("Best 7,240"), the "Jump back in" card and
// the game sheet. Every game already keeps its runs on the phone, so
// nothing new is stored. Refreshed each time the hub regains focus,
// so a run that just ended shows up on the way back.

import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";

import { getRuns as getAirRuns } from "@/src/games/air/highscores";
import { getRuns as getBonusRuns } from "@/src/games/bonus/highscores";
import { getRuns as getHighSeasRuns } from "@/src/games/high-seas/highscores";
import { getRuns as getInnardsRuns } from "@/src/games/innards/highscores";
import { getRuns as getLandRuns } from "@/src/games/land/highscores";
import { getRuns as getSpaceRuns } from "@/src/games/space/highscores";
import { getRuns as getUnderwaterRuns } from "@/src/games/underwater/highscores";

type Run = { score: number; maxLevel: number; endedAt: string };

const LOADERS: Record<string, () => Promise<Run[]>> = {
  space: getSpaceRuns as () => Promise<Run[]>,
  air: getAirRuns as () => Promise<Run[]>,
  land: getLandRuns as () => Promise<Run[]>,
  innards: getInnardsRuns as () => Promise<Run[]>,
  "high-seas": getHighSeasRuns as () => Promise<Run[]>,
  underwater: getUnderwaterRuns as () => Promise<Run[]>,
  bonus: getBonusRuns as () => Promise<Run[]>,
};

export type GameStat = {
  /** Highest score on this phone, or null before the first run. */
  best: number | null;
  /** Highest level ever reached. */
  topLevel: number;
  /** When the latest run ended (ms), or 0. */
  lastAt: number;
  /** Level reached on the latest run. */
  lastLevel: number;
};

export type HubStats = {
  bySlug: Record<string, GameStat>;
  /** The game played most recently, if any. */
  last: { slug: string; level: number; at: number } | null;
  /** False until the first read finishes. */
  loaded: boolean;
};

const EMPTY: HubStats = { bySlug: {}, last: null, loaded: false };
// Last read, kept for the app session so returning to the hub draws
// the real numbers at once; a fresh read replaces it on focus.
let sessionStats: HubStats | null = null;

async function loadAll(): Promise<HubStats> {
  const entries = await Promise.all(
    Object.entries(LOADERS).map(async ([slug, load]) => {
      const runs = await load().catch(() => [] as Run[]);
      let best: number | null = null;
      let topLevel = 0;
      let lastAt = 0;
      let lastLevel = 0;
      for (const r of runs) {
        if (best == null || r.score > best) best = r.score;
        if (r.maxLevel > topLevel) topLevel = r.maxLevel;
        const at = Date.parse(r.endedAt);
        if (!Number.isNaN(at) && at > lastAt) {
          lastAt = at;
          lastLevel = r.maxLevel;
        }
      }
      return [slug, { best, topLevel, lastAt, lastLevel }] as const;
    }),
  );
  const bySlug: Record<string, GameStat> = {};
  let last: HubStats["last"] = null;
  for (const [slug, stat] of entries) {
    bySlug[slug] = stat;
    if (stat.lastAt > 0 && (!last || stat.lastAt > last.at)) {
      last = { slug, level: Math.max(1, stat.lastLevel), at: stat.lastAt };
    }
  }
  return { bySlug, last, loaded: true };
}

export function useHubStats(): HubStats {
  const [stats, setStats] = useState<HubStats>(() => sessionStats ?? EMPTY);
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      loadAll()
        .then((s) => {
          sessionStats = s;
          if (alive) setStats(s);
        })
        .catch(() => {
          if (alive) setStats((prev) => ({ ...prev, loaded: true }));
        });
      return () => {
        alive = false;
      };
    }, []),
  );
  return stats;
}

/** "Best 7,240", or null before the first run. */
export function bestLabel(stat: GameStat | undefined): string | null {
  return stat?.best != null ? stat.best.toLocaleString() : null;
}

/** Short "1h ago" style label. */
export function agoLabel(at: number): string {
  const s = Math.max(1, Math.floor((Date.now() - at) / 1000));
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d}d ago`;
  return new Date(at).toLocaleDateString();
}
