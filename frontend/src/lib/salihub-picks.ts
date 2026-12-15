// SALIHUB — permanent game-pick persistence.
// -----------------------------------------------------------------
// Writers hand-pick which SALIHUB doodles they want to "live with"
// — 2 at Blueprint, +1 per paid tier thereafter — and those picks
// are permanent once confirmed (per the product spec). We persist
// them offline via AsyncStorage keyed by a single JSON blob so a
// write is one atomic setItem; reads hydrate once on mount.
//
// Shape on disk:
//   {
//     "v": 1,
//     "picks": ["space", "innards"]  // SALIHUB game slugs, in pick order
//   }
//
// The hook exposes:
//   • picks           — ordered array of slug picks
//   • slotCount       — how many slots are available for this tier
//   • canPick(slug)   — boolean, true if slug is a valid new pick
//   • lockIn(slug)    — appends slug to picks (idempotent on dup)
//   • isPicked(slug)  — convenience boolean
//   • loaded          — true once initial AsyncStorage read resolves
//
// Note: we intentionally don't expose a "clear" or "replace" API.
// The product rule is "truly permanent once set"; keeping the API
// surface small prevents any accidental revert path via dev tools.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useMemo, useState } from "react";

import type { Tier } from "./tier";
import { tierRank } from "./tier";

const STORAGE_KEY = "salihub.picks.v1";

type PicksDisk = {
  v: 1;
  picks: string[];
};

// Blueprint = 2 slots. +1 for each tier above.
// author=3, studio=4, carpet=5, (extant=6, terra=7 when they land).
export function slotCountForTier(tier: Tier): number {
  return 2 + tierRank(tier);
}

async function loadFromDisk(): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Partial<PicksDisk> | null;
    if (!parsed || !Array.isArray(parsed.picks)) return [];
    // Defensive: strings only, de-duped, max 7.
    const seen = new Set<string>();
    const clean: string[] = [];
    for (const slug of parsed.picks) {
      if (typeof slug !== "string") continue;
      if (seen.has(slug)) continue;
      seen.add(slug);
      clean.push(slug);
      if (clean.length >= 7) break;
    }
    return clean;
  } catch {
    return [];
  }
}

async function saveToDisk(picks: string[]): Promise<void> {
  const payload: PicksDisk = { v: 1, picks };
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Non-fatal — the UI still has the in-memory copy for this
    // session. A failing AsyncStorage write on device is rare and
    // we'd rather not block the UX on it.
  }
}

export type SalihubPicksApi = {
  picks: readonly string[];
  slotCount: number;
  loaded: boolean;
  isPicked: (slug: string) => boolean;
  canPick: (slug: string) => boolean;
  lockIn: (slug: string) => Promise<void>;
};

import { useSlotUnlock } from "./slot-unlock";

// Last known picks, kept for the app session so coming back to the
// hub draws the real picks at once instead of an empty grid first.
let sessionPicks: string[] | null = null;

export function useSalihubPicks(effectiveTier: Tier): SalihubPicksApi {
  const [picks, setPicks] = useState<string[]>(() => sessionPicks ?? []);
  const [diskLoaded, setDiskLoaded] = useState(sessionPicks != null);
  const { extraCount, loaded: extraLoaded } = useSlotUnlock();

  useEffect(() => {
    let alive = true;
    loadFromDisk().then((p) => {
      if (!alive) return;
      sessionPicks = p;
      setPicks(p);
      setDiskLoaded(true);
    });
    return () => {
      alive = false;
    };
  }, []);

  // Ready only once both the picks and any bought extra slots are
  // known, so the slot count never jumps after the first draw.
  const loaded = diskLoaded && extraLoaded;

  // Effective cap = tier baseline + extra slots the writer bought
  // through the SALIHUB Slot Unlock add-on, hard-capped at 7 slugs
  // so the hub never exceeds the games it owns.
  const slotCount = useMemo(
    () => Math.min(7, slotCountForTier(effectiveTier) + extraCount),
    [effectiveTier, extraCount],
  );

  const isPicked = useCallback(
    (slug: string) => picks.includes(slug),
    [picks],
  );

  const canPick = useCallback(
    (slug: string) => {
      if (picks.includes(slug)) return false;
      if (picks.length >= slotCount) return false;
      return true;
    },
    [picks, slotCount],
  );

  const lockIn = useCallback(
    async (slug: string) => {
      if (picks.includes(slug)) return;
      if (picks.length >= slotCount) return;
      const next = [...picks, slug];
      sessionPicks = next;
      setPicks(next);
      await saveToDisk(next);
    },
    [picks, slotCount],
  );

  return { picks, slotCount, loaded, isPicked, canPick, lockIn };
}
