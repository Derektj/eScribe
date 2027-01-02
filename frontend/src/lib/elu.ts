// Elite Level Unlock (ELU) — tier-agnostic one-time add-on that opens
// the three "Elite" rooms (L10, L11, L12) of a SALIHUB game. Two SKUs:
//
//   • Per-game ELU         ($2.50)   → unlocks L10-L12 for one slug
//   • 7-game ELU bundle    ($12.25)  → unlocks L10-L12 for every slug
//                                      ($1.75 per game, discounted)
//
// Unlock state lives in AsyncStorage and syncs across the hub + each
// game's level ladder. The purchase itself is dispatched through the
// shared IAP wrapper (RevenueCat on native builds, mock in Expo Go /
// web preview), but the entitlement bookkeeping is local to the
// device — a restore-purchases call rehydrates it on reinstall.
//
// Pricing is the single source of truth for the SALIHUB debrief UI.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useState } from "react";

import { SALIHUB_GAMES } from "@/src/games/registry";

const STORAGE_KEY = "salihub.elu.v1";

// Elite is off sale: levels 10 to 12 open for everyone through the
// missions (and Underwater doesn't have them yet), so a buyer would get
// nothing for their money. Turn this on once the levels check useElu().
export const ELITE_ON_SALE = false;

export const ELU_PRICE_SINGLE_USD = 2.5;
export const ELU_PRICE_BUNDLE_USD = 12.25;
export const ELU_BUNDLE_PER_GAME_USD =
  Math.round((ELU_PRICE_BUNDLE_USD / 7) * 100) / 100; // $1.75

export const ELU_PRODUCT_SINGLE_PREFIX = "my_escribe_engine_elu_";
export const ELU_PRODUCT_BUNDLE = "my_escribe_engine_elu_bundle";

type EluDisk = { v: 1; slugs: string[] };

async function loadFromDisk(): Promise<Set<string>> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as Partial<EluDisk> | null;
    if (!parsed || !Array.isArray(parsed.slugs)) return new Set();
    const known = new Set(SALIHUB_GAMES.map((g) => g.slug));
    return new Set(parsed.slugs.filter((s) => typeof s === "string" && known.has(s)));
  } catch {
    return new Set();
  }
}

async function saveToDisk(slugs: Set<string>): Promise<void> {
  const payload: EluDisk = { v: 1, slugs: Array.from(slugs) };
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Non-fatal — in-memory copy still serves this session.
  }
}

// ─────────────────────────────────────────────────────────────────────
// Shared in-memory cache so every mounted hook stays in sync without
// re-reading AsyncStorage on each render.
// ─────────────────────────────────────────────────────────────────────

let cache: Set<string> | null = null;
let cacheLoaded = false;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

async function ensureLoaded(): Promise<void> {
  if (cacheLoaded) return;
  cache = await loadFromDisk();
  cacheLoaded = true;
  emit();
}

async function grantInternal(slugs: readonly string[]): Promise<void> {
  if (!cache) cache = new Set();
  for (const s of slugs) cache.add(s);
  await saveToDisk(cache);
  emit();
}

// ─────────────────────────────────────────────────────────────────────
// Public API
// ─────────────────────────────────────────────────────────────────────

export type EluApi = {
  loaded: boolean;
  unlocks: readonly string[];
  has: (slug: string) => boolean;
  /** Grant a single slug (idempotent). Called after a successful IAP. */
  grant: (slug: string) => Promise<void>;
  /** Grant every slug in the registry. Called after a bundle purchase. */
  grantAll: () => Promise<void>;
  /** Local-only reset for QA. Not surfaced in production UI. */
  reset: () => Promise<void>;
};

export function useElu(): EluApi {
  const [, bump] = useState(0);
  const [loaded, setLoaded] = useState(cacheLoaded);

  useEffect(() => {
    const listener = () => {
      bump((n) => n + 1);
      setLoaded(cacheLoaded);
    };
    listeners.add(listener);
    ensureLoaded();
    return () => {
      listeners.delete(listener);
    };
  }, []);

  // Snapshot of the live cache on every render — the module-level
  // `cache` Set is mutated by `grantInternal`/`ensureLoaded`, and
  // the `bump()` listener triggers a re-render whenever it changes.
  // Memoising on `[]` would freeze this array at its first value
  // (empty, before async load resolved), so we deliberately recompute
  // on each render. Cheap: usually 0-7 entries.
  const unlocks = cache ? Array.from(cache) : [];

  const has = useCallback((slug: string) => !!cache?.has(slug), []);

  const grant = useCallback(async (slug: string) => {
    await grantInternal([slug]);
  }, []);

  const grantAll = useCallback(async () => {
    await grantInternal(SALIHUB_GAMES.map((g) => g.slug));
  }, []);

  const reset = useCallback(async () => {
    cache = new Set();
    await saveToDisk(cache);
    emit();
  }, []);

  return { loaded, unlocks, has, grant, grantAll, reset };
}

/** Non-hook accessor for places outside React (e.g. level gate guards). */
export async function readEluUnlocks(): Promise<readonly string[]> {
  await ensureLoaded();
  return cache ? Array.from(cache) : [];
}

/**
 * Non-hook granter. Called from `iap.restoreUnlocks()` after
 * RevenueCat replays the writer's non-consumable entitlements on a
 * reinstall / new device. Idempotent — granting an already-owned
 * slug is a no-op. Emits the shared listener bus so every mounted
 * `useElu` consumer re-renders.
 */
export async function grantEluSlugs(slugs: readonly string[]): Promise<void> {
  await ensureLoaded();
  if (slugs.length === 0) return;
  await grantInternal(slugs);
}
