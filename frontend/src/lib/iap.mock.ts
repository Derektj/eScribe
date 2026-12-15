// In-App Purchase wrapper. In production this delegates to RevenueCat
// (react-native-purchases). In preview / Expo Go / web the SDK is not
// available, so we fall back to a local-storage-backed mock so the UI
// (paywall, tier badges, feature locks, trial CTA) can be built and
// tested end-to-end.
//
// SWAP FOR REAL REVENUECAT (production, once eas build is running):
//   1. yarn expo install react-native-purchases
//   2. Uncomment the `import Purchases` block below.
//   3. Fill in EXPO_PUBLIC_RC_IOS_KEY / EXPO_PUBLIC_RC_ANDROID_KEY.
//   4. In `getPaidTier` return the highest active entitlement from
//      `Purchases.getCustomerInfo().entitlements.active`.
//   5. In `purchaseTier` call `Purchases.purchasePackage(pkg)` — the
//      "mock unlock" branch below is only reached in dev preview.

import { api } from "./api";
import { storage } from "@/src/utils/storage";

export { TIER_ORDER } from "./tier";
export type { Tier } from "./tier";
import { TIER_ORDER, type Tier } from "./tier";

export const TIER_INFO: Record<Tier, { name: string; priceUSD: number | null; productId: string | null }> = {
  blueprint: { name: "Blueprint", priceUSD: 9.99, productId: "my_escribe_engine_blueprint" },
  author: { name: "Author", priceUSD: 19.99, productId: "my_escribe_engine_author" },
  studio: { name: "Studio", priceUSD: 29.99, productId: "my_escribe_engine_studio" },
  carpet: { name: "Carpet", priceUSD: 39.99, productId: "my_escribe_engine_carpet" },
  // extant: { name: "Extant", priceUSD: 59.99, productId: "my_escribe_engine_extant" },  // ← v5 lands here.
};

const PAID_TIER_KEY = "iap.paid_tier";
const TRIAL_TIER_KEY = "iap.trial_tier";
const TRIAL_STARTED_KEY = "iap.trial_started";
const DEVICE_ID_KEY = "device.id";
// "Active tier" override — set when a writer who owns multiple
// versions (e.g. Carpet) wants to preview the app as if they were
// on a lower tier (Blueprint/Author/Studio). Purely cosmetic: the
// paid tier never changes, but `effectiveTier` resolves to this
// instead when it's set AND it isn't higher than the highest
// tier they actually own/trial. `null` = no override.
const ACTIVE_TIER_KEY = "iap.active_tier_override";

// Blueprint tier: 10-day trial. Upgrade tiers (author/studio/carpet):
// same 10-day gift so writers can genuinely stress-test them.
const TRIAL_MS = 10 * 24 * 60 * 60 * 1000; // 10 days

async function getOrCreateDeviceId(): Promise<string> {
  const existing = await storage.getItem<string>(DEVICE_ID_KEY, "");
  if (existing) return existing;
  const gen =
    (globalThis.crypto as any)?.randomUUID?.() ??
    `d_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  await storage.setItem(DEVICE_ID_KEY, gen);
  return gen;
}

type Listener = () => void;
const listeners = new Set<Listener>();

function emit() {
  for (const l of listeners) l();
}

async function getStoredTier(): Promise<Tier> {
  // Default tier for a fresh install. Blueprint is the free entry
  // tier — writers can upgrade to Author/Studio/Carpet in-app.
  // (A previous QA session temporarily hard-coded "carpet" here to
  // speed up High Seas E2E testing; that override has been
  // reverted so the Writer / Tier chooser actually sticks.)
  const DEFAULT_TIER: Tier = "blueprint";
  const v = (await storage.getItem<string>(PAID_TIER_KEY, DEFAULT_TIER)) as Tier | null;
  if (v && TIER_ORDER.includes(v)) return v;
  return DEFAULT_TIER;
}

async function setStoredTier(t: Tier): Promise<void> {
  await storage.setItem(PAID_TIER_KEY, t);
}

async function getStoredActiveTier(): Promise<Tier | null> {
  const v = (await storage.getItem<string>(ACTIVE_TIER_KEY, "")) as Tier | "" | null;
  if (v && TIER_ORDER.includes(v as Tier)) return v as Tier;
  return null;
}

async function setStoredActiveTier(t: Tier | null): Promise<void> {
  if (t === null) {
    await storage.removeItem(ACTIVE_TIER_KEY);
  } else {
    await storage.setItem(ACTIVE_TIER_KEY, t);
  }
}

// Shared trial lookup state (see getActiveTrial).
const TRIAL_CACHE_MS = 60_000;
const TRIAL_REMOTE_TIMEOUT_MS = 4_000;
let trialCache: { at: number; value: { tier: Tier; endsAt: number } | null } | null = null;
let trialInFlight: Promise<{ tier: Tier; endsAt: number } | null> | null = null;

function invalidateTrialCache() {
  trialCache = null;
}

async function readLocalTrial(): Promise<{ tier: Tier; endsAt: number } | null> {
  const tier = (await storage.getItem<string>(TRIAL_TIER_KEY, "")) as Tier | null;
  const started = await storage.getItem<number>(TRIAL_STARTED_KEY, 0);
  if (!tier || !started) return null;
  const endsAt = started + TRIAL_MS;
  if (Date.now() > endsAt) return null;
  return { tier, endsAt };
}

async function resolveActiveTrial(): Promise<{ tier: Tier; endsAt: number } | null> {
  // Prefer server truth so trials survive reinstall. Fall back to local
  // (in case the network is down, slow, or the endpoint isn't reachable).
  try {
    const deviceId = await getOrCreateDeviceId();
    const remote = await Promise.race([
      api.getMyTrial(deviceId),
      new Promise<"timeout">((resolve) =>
        setTimeout(() => resolve("timeout"), TRIAL_REMOTE_TIMEOUT_MS),
      ),
    ]);
    if (remote && remote !== "timeout") {
      const started = new Date(remote.started_at).getTime();
      const ends = started + TRIAL_MS;
      // Cache locally too.
      await storage.setItem(TRIAL_TIER_KEY, remote.tier);
      await storage.setItem(TRIAL_STARTED_KEY, started);
      if (Date.now() > ends) return null;
      return { tier: remote.tier as Tier, endsAt: ends };
    }
  } catch {
    // fall through to local cache
  }
  return readLocalTrial();
}

// ---------- Public API ----------

export const iap = {
  onChange(listener: Listener): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },

  async getPaidTier(): Promise<Tier> {
    // TODO: real RevenueCat:
    //   const info = await Purchases.getCustomerInfo();
    //   if (info.entitlements.active["carpet_access"]?.isActive) return "carpet";
    //   if (info.entitlements.active["studio_access"]?.isActive) return "studio";
    //   if (info.entitlements.active["author_access"]?.isActive) return "author";
    //   return "blueprint";
    return getStoredTier();
  },

  async getActiveTrial(): Promise<{ tier: Tier; endsAt: number } | null> {
    // Every themed component runs useEntitlements, and every one of
    // them refreshes on each IAP change. Without sharing, picking a
    // plan fired dozens of identical /trials/mine calls through the
    // tunnel, and the Drive list waited on all of them. Now: one
    // request in flight at a time, a short-lived cache, and a hard
    // timeout that falls back to the local mirror.
    if (trialCache && Date.now() - trialCache.at < TRIAL_CACHE_MS) {
      return trialCache.value;
    }
    if (!trialInFlight) {
      trialInFlight = resolveActiveTrial()
        .then((value) => {
          trialCache = { at: Date.now(), value };
          return value;
        })
        .finally(() => {
          trialInFlight = null;
        });
    }
    return trialInFlight;
  },

  // Kick off the 10-day trial of a specific tier. Only allowed once per
  // device per tier (server-side); the local flag is a mirror.
  async startTrial(tier: Tier): Promise<{ ok: boolean; reason?: string; endsAt?: number }> {
    if (!TIER_ORDER.includes(tier)) return { ok: false, reason: "invalid_tier" };
    const deviceId = await getOrCreateDeviceId();
    try {
      const resp = await api.startTrial(deviceId, tier);
      const started = new Date(resp.started_at).getTime();
      await storage.setItem(TRIAL_TIER_KEY, resp.tier);
      await storage.setItem(TRIAL_STARTED_KEY, started);
      invalidateTrialCache();
      emit();
      if (resp.already_used && resp.tier !== tier) {
        return { ok: false, reason: "already_used" };
      }
      return { ok: !resp.already_used, reason: resp.already_used ? "already_used" : undefined, endsAt: started + TRIAL_MS };
    } catch {
      // Server unavailable — fall back to local trial so preview still works.
      const existing = await storage.getItem<string>(TRIAL_TIER_KEY, "");
      if (existing) return { ok: false, reason: "already_used" };
      const now = Date.now();
      await storage.setItem(TRIAL_TIER_KEY, tier);
      await storage.setItem(TRIAL_STARTED_KEY, now);
      invalidateTrialCache();
      emit();
      return { ok: true, endsAt: now + TRIAL_MS };
    }
  },

  async isTrialAvailable(): Promise<boolean> {
    const trial = await this.getActiveTrial();
    return !trial;
  },

  // Purchase a tier. In dev preview this always succeeds and locally
  // stores the tier. In production this will call
  // Purchases.purchasePackage() and read the resulting entitlement.
  async purchaseTier(tier: Tier): Promise<{ ok: boolean; reason?: string }> {
    if (!TIER_ORDER.includes(tier)) return { ok: false, reason: "invalid_tier" };
    // TODO: real RevenueCat:
    //   const offerings = await Purchases.getOfferings();
    //   const pkg = offerings.current?.availablePackages.find(p => p.identifier === tier);
    //   if (!pkg) return { ok: false, reason: "product_unavailable" };
    //   const { customerInfo } = await Purchases.purchasePackage(pkg);
    //   const key = tier === "carpet" ? "carpet_access" : tier === "studio" ? "studio_access" : "author_access";
    //   if (!customerInfo.entitlements.active[key]?.isActive) return { ok: false, reason: "entitlement_missing" };

    // Preview / mock: always keep the highest tier the user has bought.
    const current = await getStoredTier();
    const next = TIER_ORDER.indexOf(tier) > TIER_ORDER.indexOf(current) ? tier : current;
    await setStoredTier(next);
    emit();
    return { ok: true };
  },

  async restorePurchases(): Promise<{ ok: boolean; tier: Tier }> {
    // TODO: real RevenueCat:
    //   const info = await Purchases.restorePurchases();
    //   return highest active entitlement -> tier.
    const t = await getStoredTier();
    emit();
    return { ok: true, tier: t };
  },

  // Preview-only "active tier" override. A writer who owns Carpet
  // can tap Blueprint on the versions screen and have the whole UI
  // repaint as Blueprint without losing their purchase. The paid
  // tier stays put; only the cosmetic effective tier shifts.
  async getActiveTierOverride(): Promise<Tier | null> {
    return getStoredActiveTier();
  },

  async setActiveTierOverride(tier: Tier | null): Promise<void> {
    await setStoredActiveTier(tier);
    emit();
  },

  // Dev-only helper to reset local state so the paywall demo can be
  // replayed. Wired to a hidden button in Settings when __DEV__.
  async _devReset(): Promise<void> {
    await storage.removeItem(PAID_TIER_KEY);
    await storage.removeItem(TRIAL_TIER_KEY);
    await storage.removeItem(TRIAL_STARTED_KEY);
    invalidateTrialCache();
    await storage.removeItem(ACTIVE_TIER_KEY);
    emit();
  },
};
