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

import { Platform } from "react-native";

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
// "Active tier" override — set when a writer who owns multiple
// versions (e.g. Carpet) wants to preview the app as if they were
// on a lower tier (Blueprint/Author/Studio). Purely cosmetic: the
// paid tier never changes, but `effectiveTier` resolves to this
// instead when it's set AND it isn't higher than the highest
// tier they actually own/trial. `null` = no override.
const ACTIVE_TIER_KEY = "iap.active_tier_override";

// Lowest version. Not free: having it still needs a purchase marker
// (see hasAnyPurchase); this is only the tier a fresh install reports.
const DEFAULT_TIER: Tier = "blueprint";

type Listener = () => void;
const listeners = new Set<Listener>();

function emit() {
  for (const l of listeners) l();
}

async function getStoredTier(): Promise<Tier> {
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

// Pretend purchases run in development, and in the "preview" demo
// build (eas.json sets EXPO_PUBLIC_DEMO_PURCHASES=1 there only) so a
// demo APK can be walked through before the store products exist.
// Production builds never set it.
export const PRETEND_PURCHASES =
  __DEV__ || process.env.EXPO_PUBLIC_DEMO_PURCHASES === "1";

export const STORE_UNAVAILABLE = `${
  Platform.OS === "ios" ? "The App Store" : "Google Play"
} isn't reachable right now. Check your connection and try again.`;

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

  // MEE has no free trial: the client wants every writer to buy a
  // version before using the app. These stay so callers compile.
  async getActiveTrial(): Promise<{ tier: Tier; endsAt: number } | null> {
    return null;
  },

  async startTrial(_tier: Tier): Promise<{ ok: boolean; reason?: string; endsAt?: number }> {
    return { ok: false, reason: "no_trial" };
  },

  async isTrialAvailable(): Promise<boolean> {
    return false;
  },

  // True once a version has been bought (the mock's purchase marker).
  async hasAnyPurchase(): Promise<boolean> {
    const stored = await storage.getItem<string>(PAID_TIER_KEY, "");
    return !!stored;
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

    // The pretend purchase only exists in development. A store build
    // without RevenueCat keys must never hand out the app for free.
    if (!PRETEND_PURCHASES) return { ok: false, reason: STORE_UNAVAILABLE };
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
    if (!PRETEND_PURCHASES) return { ok: false, tier: DEFAULT_TIER };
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
    await storage.removeItem(ACTIVE_TIER_KEY);
    emit();
  },
};
