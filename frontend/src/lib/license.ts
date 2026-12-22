// License gate.
//
// MEE has no free version and no trial (client decision, Dec 2026):
// a writer must buy a version (Blueprint $9.99 or higher) before the
// app opens. `hasLicense` is false until then, and LicenseGuard in the
// root layout keeps unlicensed writers on Start / Versions / EULA.
//
// The "basic trial" helpers below are legacy and never started.
//
// This is intentionally decoupled from `iap.startTrial()` /
// `getActiveTrial()` — that slot is reserved for tier-*upgrade*
// trials (Blueprint → Author, Author → Studio, etc.) so the writer isn't
// out of trial slots the moment they open the app. Two trials, two
// storage keys, two independent lifecycles.

import { useEffect, useState } from "react";

import { iap, type Tier } from "@/src/lib/iap";
import { storage } from "@/src/utils/storage";

// 10 days, matching the tier-upgrade trial window.
export const BASIC_TRIAL_MS = 10 * 24 * 60 * 60 * 1000;

const BASIC_TRIAL_STARTED_KEY = "license.basic_trial_started";

export interface BasicTrialState {
  startedAt: number;
  endsAt: number;
  active: boolean; // false once expired
  remainingMs: number;
}

async function readBasicTrial(): Promise<BasicTrialState | null> {
  const started = await storage.getItem<number>(BASIC_TRIAL_STARTED_KEY, 0);
  if (!started) return null;
  const endsAt = started + BASIC_TRIAL_MS;
  const remainingMs = Math.max(0, endsAt - Date.now());
  return {
    startedAt: started,
    endsAt,
    active: Date.now() < endsAt,
    remainingMs,
  };
}

// Kick off the Basic trial. Idempotent — a second call is a no-op so
// the writer can't "reset" the countdown just by re-accepting the EULA.
export async function startBasicTrialIfNeeded(): Promise<BasicTrialState> {
  const existing = await readBasicTrial();
  if (existing) return existing;
  const now = Date.now();
  await storage.setItem(BASIC_TRIAL_STARTED_KEY, now);
  const state: BasicTrialState = {
    startedAt: now,
    endsAt: now + BASIC_TRIAL_MS,
    active: true,
    remainingMs: BASIC_TRIAL_MS,
  };
  emit();
  return state;
}

// Dev / testing helper — reset the trial so we can replay first-run.
export async function resetBasicTrial(): Promise<void> {
  await storage.removeItem(BASIC_TRIAL_STARTED_KEY);
  emit();
}

// Dev / testing helper — pretend the trial started 11 days ago so the
// gate lights up immediately. Used from the Settings dev row so QA
// can verify the paywall lock without waiting 10 days.
export async function expireBasicTrialNow(): Promise<void> {
  const elevenDaysAgo = Date.now() - BASIC_TRIAL_MS - 24 * 60 * 60 * 1000;
  await storage.setItem(BASIC_TRIAL_STARTED_KEY, elevenDaysAgo);
  emit();
}

// Simple pub/sub so the TrialGate re-renders when the trial state
// changes without polling.
type Listener = () => void;
const listeners = new Set<Listener>();
function emit() {
  for (const l of listeners) l();
}
function subscribe(fn: Listener) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export interface LicenseSnapshot {
  loading: boolean;
  hasLicense: boolean;
  paidTier: Tier;
  basicTrial: BasicTrialState | null;
  // Which state got us here — useful for the gate UI copy.
  reason:
    | "loading"
    | "paid" // user has bought at least Blueprint
    | "no_license" // first launch / EULA accepted / no purchase yet
    | "basic_trial_active" // legacy — kept for any old installs mid-trial
    | "basic_trial_expired"; // legacy — same
}

async function computeSnapshot(): Promise<LicenseSnapshot> {
  const ownedTier = await iap.getPaidTier();
  const override = await iap.getActiveTierOverride();
  const basicTrial = await readBasicTrial();

  // The displayed "paid tier" tracks the writer's active-tier
  // override when it's set to an owned tier — same clamping rule as
  // `useEntitlements`. The underlying purchase is untouched; the
  // chip + version label on /start simply follow the preview.
  const paidTier: Tier =
    override &&
    OWNED_RANK[override] <= OWNED_RANK[ownedTier]
      ? override
      : ownedTier;

  // Any paid tier — Blueprint through Carpet — counts as a valid licence.
  const hasPurchased = ownedTier && (await hasAnyPurchase());
  if (hasPurchased) {
    return {
      loading: false,
      hasLicense: true,
      paidTier,
      basicTrial,
      reason: "paid",
    };
  }
  // No purchase → hard paywall. The 10-day Blueprint trial has been retired
  // (June 2026 — writers were spooked by the "docs / words written" counter
  // on their own devices). First-launch is now: EULA → paywall → in.
  return {
    loading: false,
    hasLicense: false,
    paidTier,
    basicTrial,
    reason: "no_license",
  };
}

// Tier ranking table mirrored locally to keep this module from
// pulling in the `./tier` import cycle. Kept in sync with
// `TIER_ORDER` — add new tiers here when the ladder grows.
const OWNED_RANK: Record<Tier, number> = {
  blueprint: 0,
  author: 1,
  studio: 2,
  carpet: 3,
};

// "Owns Blueprint" and "owns nothing" both report tier "blueprint", so
// ask the store layer whether any version was actually bought: an
// active RevenueCat entitlement in store builds, the purchase marker
// in development.
async function hasAnyPurchase(): Promise<boolean> {
  return iap.hasAnyPurchase();
}

export function useLicense(): LicenseSnapshot {
  const [snap, setSnap] = useState<LicenseSnapshot>({
    loading: true,
    hasLicense: false,
    paidTier: "blueprint",
    basicTrial: null,
    reason: "loading",
  });

  useEffect(() => {
    let cancelled = false;
    const refresh = async () => {
      const s = await computeSnapshot();
      if (!cancelled) setSnap(s);
    };

    void refresh();

    // Re-poll on our own changes + on iap changes.
    const unsubLocal = subscribe(refresh);
    const unsubIap = iap.onChange(refresh);

    // Also re-check every 60s so the trial expiry flip lands even if
    // the writer just leaves the app open on the editor for 10 days.
    const timer = setInterval(refresh, 60_000);

    return () => {
      cancelled = true;
      unsubLocal();
      unsubIap();
      clearInterval(timer);
    };
  }, []);

  return snap;
}
