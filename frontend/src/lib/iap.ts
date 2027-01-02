// In-App Purchase wrapper — dispatches to real RevenueCat on native
// production/development builds, or to the local mock in Expo Go / web
// preview / when RevenueCat keys aren't configured.
//
// Consumers keep using `iap.getPaidTier()`, `iap.purchaseTier()`, etc.
// The dispatch is transparent.
//
// Configuration (production builds only):
//   1. Add products in App Store Connect + Google Play Console with IDs
//      my_escribe_engine_blueprint / my_escribe_engine_author /
//      my_escribe_engine_studio / my_escribe_engine_carpet
//   2. In RevenueCat, create matching entitlements (blueprint_access,
//      author_access, studio_access, carpet_access) and add all four
//      products to the "default" offering.
//   3. Set EXPO_PUBLIC_RC_IOS_KEY + EXPO_PUBLIC_RC_ANDROID_KEY (public
//      SDK keys) in frontend/.env, then rebuild via EAS.

import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";
import { useEffect, useState } from "react";
import { Alert, Platform } from "react-native";

import { SALIHUB_GAMES } from "@/src/games/registry";
import {
  ELU_PRICE_BUNDLE_USD,
  ELU_PRICE_SINGLE_USD,
  ELU_PRODUCT_BUNDLE,
  ELU_PRODUCT_SINGLE_PREFIX,
  grantEluSlugs,
  readEluUnlocks,
} from "./elu";
import { iap as mockIap, PRETEND_PURCHASES, STORE_UNAVAILABLE, TIER_ORDER, type Tier } from "./iap.mock";
import {
  ASG_PRICE_SINGLE_USD,
  ASG_PRODUCT_BUNDLE,
  ASG_PRODUCT_SINGLE_PREFIX,
  grantAsgSlugs,
  readAsgUnlocks,
} from "./slot-unlock";
import { highestActiveTier, BASELINE_TIER } from "./tier";

export { STORE_UNAVAILABLE, TIER_INFO, TIER_ORDER } from "./iap.mock";
export type { Tier } from "./iap.mock";

// ─────────────────────────────────────────────────────────────────────
// ADDING A NEW TIER (v5+)
// ─────────────────────────────────────────────────────────────────────
// Only two maps in this file need a new row: ENTITLEMENTS and
// PRODUCT_TO_TIER. `tierFromCustomerInfo` scans TIER_ORDER in reverse
// via `highestActiveTier`, so it picks up the new tier automatically.
// Remember to also register the SKU in App Store Connect + Google Play
// Console and hook the entitlement in RevenueCat's dashboard.

const ENTITLEMENTS: Record<Tier, string> = {
  blueprint: "blueprint_access",
  author: "author_access",
  studio: "studio_access",
  carpet: "carpet_access",
  // extant: "extant_access",  // ← v5 lands here (Extant · $59.99).
};

const PRODUCT_TO_TIER: Record<string, Tier> = {
  my_escribe_engine_blueprint: "blueprint",
  my_escribe_engine_author: "author",
  my_escribe_engine_studio: "studio",
  my_escribe_engine_carpet: "carpet",
  // my_escribe_engine_extant: "extant",  // ← v5 lands here (Extant · $59.99).
};

// Runtime state ---------------------------------------------------------------

type Listener = () => void;
const listeners = new Set<Listener>();
function emit() {
  for (const l of listeners) l();
}

let rcEnabled = false;
let rcInitPromise: Promise<boolean> | undefined;
// Lazily-imported SDK — never imported on web to keep bundler happy.
let Purchases: any = null;

function isExpoGo(): boolean {
  return Constants.appOwnership === "expo";
}

function shouldTryRC(): boolean {
  if (Platform.OS === "web") return false;
  if (isExpoGo()) return false;
  const key =
    Platform.OS === "ios"
      ? process.env.EXPO_PUBLIC_RC_IOS_KEY
      : process.env.EXPO_PUBLIC_RC_ANDROID_KEY;
  return !!key && key.length > 0;
}

/**
 * Initialise RevenueCat if this is a native build with valid keys.
 * Safe to call multiple times; resolves to `true` when RC is active.
 * Call once from the root layout.
 */
export async function initIAP(): Promise<boolean> {
  // Everyone waits for the same start-up. Answering early would make a
  // paid writer look unpaid while RevenueCat is still loading.
  if (rcInitPromise) return rcInitPromise;

  rcInitPromise = (async () => {
    if (!shouldTryRC()) return false;

    try {
      // Dynamic import so the web bundle never touches the native module.
      const mod = await import("react-native-purchases");
      Purchases = mod.default ?? mod;
      const key =
        Platform.OS === "ios"
          ? process.env.EXPO_PUBLIC_RC_IOS_KEY
          : process.env.EXPO_PUBLIC_RC_ANDROID_KEY;
      if (!key) return false;

      Purchases.setLogLevel(
        __DEV__ ? mod.LOG_LEVEL.DEBUG : mod.LOG_LEVEL.ERROR,
      );
      Purchases.configure({ apiKey: key });
      rcEnabled = true;

      // Push entitlement changes into our listeners so React re-renders.
      Purchases.addCustomerInfoUpdateListener(() => emit());
      return true;
    } catch (err) {
      // Bundled without the native module (Expo Go, web fallback path).
      // Fall back to the mock silently.
      console.warn("[iap] RevenueCat unavailable — using mock IAP.", err);
      rcEnabled = false;
      return false;
    }
  })();
  return rcInitPromise;
}

async function rcActive(): Promise<boolean> {
  return (await initIAP()) && rcEnabled;
}

function tierFromCustomerInfo(info: any): Tier {
  const active = info?.entitlements?.active ?? {};
  // Scans TIER_ORDER top-down so the highest paid entitlement wins.
  // Adding a new tier to TIER_ORDER + ENTITLEMENTS is enough — no
  // extra branch here.
  return highestActiveTier((t) => !!active[ENTITLEMENTS[t]]?.isActive);
}

// The last answer the store gave, kept in the phone's secure store. If
// the store can't be asked (no network on a fresh phone, an outage) the
// writer keeps what they bought instead of being locked out.
// undefined = never asked, null = owns nothing.
const OWNED_KEY = "mee.iap.owned";
let owned: Tier | null | undefined;

function ownedFromInfo(info: any): Tier | null {
  const active = info?.entitlements?.active ?? {};
  const any = TIER_ORDER.some((t) => !!active[ENTITLEMENTS[t]]?.isActive);
  return any ? tierFromCustomerInfo(info) : null;
}

async function rememberOwned(info: any): Promise<Tier | null> {
  const now = ownedFromInfo(info);
  if (now !== owned) {
    owned = now;
    await SecureStore.setItemAsync(OWNED_KEY, now ?? "none").catch(() => undefined);
  }
  return now;
}

async function ownedTier(): Promise<Tier | null> {
  try {
    return await rememberOwned(await Purchases.getCustomerInfo());
  } catch {
    if (owned === undefined) {
      const saved = await SecureStore.getItemAsync(OWNED_KEY).catch(() => null);
      owned = TIER_ORDER.includes(saved as Tier) ? (saved as Tier) : null;
    }
    return owned;
  }
}

// Store prices in the writer's own currency, by product id.
let prices: Record<string, string> = {};
async function loadPrices(): Promise<Record<string, string>> {
  if (Object.keys(prices).length || !(await rcActive())) return prices;
  try {
    const offering = (await Purchases.getOfferings()).current;
    const next: Record<string, string> = {};
    for (const p of offering?.availablePackages ?? []) {
      if (p?.product?.identifier && p.product.priceString) {
        next[p.product.identifier] = p.product.priceString;
      }
    }
    prices = next;
  } catch {
    // Offline: the US prices stay on screen until the store answers.
  }
  return prices;
}

/** priceOf(productId, usd): the store's own price, or the US price until it is known. */
export function useStorePrices(): (productId: string | null, usd: number | null) => string {
  const [known, setKnown] = useState(prices);
  useEffect(() => {
    let alive = true;
    void loadPrices().then((p) => alive && setKnown(p));
    return () => {
      alive = false;
    };
  }, []);
  return (productId, usd) =>
    (productId && known[productId]) || (usd === null ? "" : `$${usd.toFixed(2)}`);
}

export type PurchaseResult = {
  ok: boolean;
  /** cancelled: say nothing. pending: waiting for approval or payment. */
  reason?: "cancelled" | "pending" | "owned" | "not_unlocked" | "unavailable" | string;
};

// RevenueCat error codes: 1 cancelled, 6 already bought, 20 pending.
function purchaseProblem(err: any): string {
  const code = String(err?.code ?? "");
  if (err?.userCancelled || code === "1") return "cancelled";
  if (code === "20") return "pending";
  if (code === "6") return "owned";
  return "failed";
}

// ---------- Public API (matches iap.mock.ts exactly) ----------

export const iap = {
  onChange(listener: Listener): () => void {
    listeners.add(listener);
    const off = mockIap.onChange(listener);
    return () => {
      listeners.delete(listener);
      off();
    };
  },

  async getPaidTier(): Promise<Tier> {
    if (!(await rcActive())) return mockIap.getPaidTier();
    return (await ownedTier()) ?? BASELINE_TIER;
  },

  /** True once the writer has bought any version (Blueprint or higher). */
  async hasAnyPurchase(): Promise<boolean> {
    if (!(await rcActive())) return mockIap.hasAnyPurchase();
    return (await ownedTier()) !== null;
  },

  async getActiveTrial(): ReturnType<typeof mockIap.getActiveTrial> {
    // Trials are server-side (see backend /api/trials/*), so the mock
    // handles this even when RC is live.
    return mockIap.getActiveTrial();
  },

  async startTrial(tier: Tier) {
    return mockIap.startTrial(tier);
  },

  async isTrialAvailable(): Promise<boolean> {
    return mockIap.isTrialAvailable();
  },

  async purchaseTier(tier: Tier): Promise<PurchaseResult> {
    if (!TIER_ORDER.includes(tier)) return { ok: false, reason: "invalid_tier" };
    if (!(await rcActive())) return mockIap.purchaseTier(tier);

    try {
      const offerings = await Purchases.getOfferings();
      const offering = offerings.current;
      if (!offering) return { ok: false, reason: "unavailable" };
      const pkg = offering.availablePackages.find(
        (p: any) => PRODUCT_TO_TIER[p.product.identifier] === tier,
      );
      if (!pkg) return { ok: false, reason: "unavailable" };

      const { customerInfo } = await Purchases.purchasePackage(pkg);
      const gotTier = await rememberOwned(customerInfo);
      const gotRank = gotTier ? TIER_ORDER.indexOf(gotTier) : -1;
      const wantRank = TIER_ORDER.indexOf(tier);
      emit();
      if (gotRank < wantRank) return { ok: false, reason: "not_unlocked" };
      return { ok: true };
    } catch (err: any) {
      return { ok: false, reason: purchaseProblem(err) };
    }
  },

  async restorePurchases(): Promise<{ ok: boolean; tier: Tier }> {
    if (!(await rcActive())) return mockIap.restorePurchases();
    try {
      const info = await Purchases.restorePurchases();
      await rememberOwned(info);
      // One Restore button brings back everything, game slots included.
      await grantUnlocksFrom(info);
      emit();
      return { ok: true, tier: tierFromCustomerInfo(info) };
    } catch {
      return { ok: false, tier: BASELINE_TIER };
    }
  },

  // Preview-only "active tier" override. Always device-local — the
  // real RevenueCat entitlement never changes, we just paint the UI
  // as if the writer were on the chosen owned tier. Routes through
  // the mock in every build so the override survives Expo Go, web
  // preview, and real native builds alike.
  async getActiveTierOverride(): Promise<Tier | null> {
    return mockIap.getActiveTierOverride();
  },

  async setActiveTierOverride(tier: Tier | null): Promise<void> {
    await mockIap.setActiveTierOverride(tier);
    emit();
  },

  async _devReset(): Promise<void> {
    return mockIap._devReset();
  },
};

// ─────────────────────────────────────────────────────────────────────
// ELU / ASG one-time purchases (non-consumable)
// ─────────────────────────────────────────────────────────────────────
// These SKUs sit outside the tier ladder — they don't bump the
// writer's paid tier, they just flip a per-slug entitlement on the
// device (see `src/lib/elu.ts` and `src/lib/slot-unlock.ts`).
//
// Products to register in App Store Connect + Google Play Console
// (and add to the "default" offering in RevenueCat):
//
//   Elite single, per slug     my_escribe_engine_elu_{slug}       $2.50
//   Elite bundle (all 7)       my_escribe_engine_elu_bundle      $12.25
//   Slot single, per slug      my_escribe_engine_asg_{slug}       $4.25
//   Slot bundle (remaining)    my_escribe_engine_asg_bundle      variable
//
// In preview / Expo Go / web we route through a simulated confirmation
// (see `simulateOneTimePurchase`) so the UX is end-to-end exercisable
// without the storefront.

async function simulateOneTimePurchase(label: string, priceUsd: number): Promise<boolean> {
  // Pretend purchases only in development and the preview demo build;
  // store builds go through RevenueCat.
  if (!PRETEND_PURCHASES) {
    Alert.alert(STORE_UNAVAILABLE);
    return false;
  }
  // On react-native-web, `Alert.alert`'s button callbacks are never
  // invoked (RN-Web stubs them), so we route the preview path
  // through the browser's native `window.confirm` which actually
  // resolves. Native (iOS/Android) keeps the proper Alert dialog.
  if (Platform.OS === "web") {
    const message = `${label}\n\nSimulated purchase for preview — nothing will be charged.\nPrice: $${priceUsd.toFixed(
      2,
    )}`;
    const ok =
      typeof globalThis !== "undefined" &&
      typeof (globalThis as any).confirm === "function"
        ? (globalThis as any).confirm(message)
        : true;
    return Promise.resolve(Boolean(ok));
  }
  return new Promise((resolve) => {
    Alert.alert(
      `Confirm: ${label}`,
      `Simulated purchase for preview — nothing will be charged.\n\nPrice: $${priceUsd.toFixed(
        2,
      )}`,
      [
        { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
        { text: "Buy", style: "default", onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}

/** False when the writer backed out. Throws with a readable message otherwise. */
async function purchaseProductId(productId: string): Promise<boolean> {
  try {
    const offerings = await Purchases.getOfferings();
    const offering = offerings.current;
    if (!offering) throw new Error(STORE_UNAVAILABLE);
    const pkg = offering.availablePackages.find(
      (p: any) => p.product.identifier === productId,
    );
    if (!pkg) throw new Error("This item is not on sale right now. Nothing was charged.");
    await Purchases.purchasePackage(pkg);
    emit();
    return true;
  } catch (err: any) {
    const problem = purchaseProblem(err);
    if (problem === "cancelled") return false;
    if (problem === "pending") {
      throw new Error("Your payment is waiting for approval. Tap Restore once it has gone through.");
    }
    if (problem === "owned") throw new Error("You already bought this. Tap Restore to get it back.");
    throw err;
  }
}

/** Unlock L10-L12 for a single SALIHUB game. $2.50 one-time. */
export async function purchaseEluSingle(slug: string): Promise<boolean> {
  const productId = `${ELU_PRODUCT_SINGLE_PREFIX}${slug.replace(/-/g, "_")}`;
  if (await rcActive()) return purchaseProductId(productId);
  return simulateOneTimePurchase(`Elite Unlock · ${slug}`, ELU_PRICE_SINGLE_USD);
}

/** Unlock L10-L12 for every SALIHUB game. $12.25 one-time. */
export async function purchaseEluBundle(): Promise<boolean> {
  if (await rcActive()) return purchaseProductId(ELU_PRODUCT_BUNDLE);
  return simulateOneTimePurchase("Elite Bundle · all 7 games", ELU_PRICE_BUNDLE_USD);
}

/** Unlock a single extra SALIHUB pick slot for the writer. $4.25 one-time. */
export async function purchaseAsgSingle(slug: string): Promise<boolean> {
  const productId = `${ASG_PRODUCT_SINGLE_PREFIX}${slug.replace(/-/g, "_")}`;
  if (await rcActive()) return purchaseProductId(productId);
  return simulateOneTimePurchase(`SALIHUB Slot · ${slug}`, ASG_PRICE_SINGLE_USD);
}

/** Unlock every remaining SALIHUB pick slot in one go. */
export async function purchaseAsgBundle(): Promise<boolean> {
  if (await rcActive()) return purchaseProductId(ASG_PRODUCT_BUNDLE);
  // Bundle price is variable (depends on current tier) — the modal
  // displays the exact total from `asgTopUpCostUsd`. In simulated
  // mode we show "variable" since the IAP wrapper doesn't know the
  // writer's current slot count.
  return simulateOneTimePurchase("SALIHUB Slot Top-Up", ASG_PRICE_SINGLE_USD * 5);
}

// ─────────────────────────────────────────────────────────────────────
// Restore ELU / ASG unlocks
// ─────────────────────────────────────────────────────────────────────
// Writers who reinstall on a new device (or wipe the app) can pull
// their non-consumable ELU / ASG purchases back by tapping "Restore
// purchases" in the Debrief footer. On native, we ask RevenueCat to
// replay the receipts and then grant the matching slug entitlements
// locally. On web / Expo Go / mock, entitlements already live in
// AsyncStorage on this device, so the call simply reloads the local
// cache and reports whatever is already active.
//
// Returned shape: { elu, asg } = count of currently-held unlocks of
// each kind after the restore completes. The modal uses these to
// render a success toast like "Restored 7 Elite + 3 Slot unlocks".

export type RestoreUnlocksResult = {
  elu: number;
  asg: number;
};

// Hands back the game slots (and Elite rooms) found in a restored receipt.
async function grantUnlocksFrom(info: any): Promise<void> {
  // RevenueCat returns every product the user has ever purchased
  // on this Apple ID / Google account. We only care about the
  // ELU / ASG SKUs defined above — anything else (tier SKUs) is
  // handled by the `iap.restorePurchases` path.
  const purchased: string[] =
    info?.allPurchasedProductIdentifiers ??
    info?.allPurchasedProductIds ??
    [];
  const eluSlugs: string[] = [];
  const asgSlugs: string[] = [];
  let eluBundle = false;
  let asgBundle = false;
  for (const pid of purchased) {
    if (pid === ELU_PRODUCT_BUNDLE) {
      eluBundle = true;
    } else if (pid === ASG_PRODUCT_BUNDLE) {
      asgBundle = true;
    } else if (pid.startsWith(ELU_PRODUCT_SINGLE_PREFIX)) {
      eluSlugs.push(
        pid.slice(ELU_PRODUCT_SINGLE_PREFIX.length).replace(/_/g, "-"),
      );
    } else if (pid.startsWith(ASG_PRODUCT_SINGLE_PREFIX)) {
      asgSlugs.push(
        pid.slice(ASG_PRODUCT_SINGLE_PREFIX.length).replace(/_/g, "-"),
      );
    }
  }
  const allSlugs = SALIHUB_GAMES.map((g) => g.slug);
  if (eluBundle) {
    await grantEluSlugs(allSlugs);
  } else if (eluSlugs.length) {
    await grantEluSlugs(eluSlugs);
  }
  if (asgBundle) {
    await grantAsgSlugs(allSlugs);
  } else if (asgSlugs.length) {
    await grantAsgSlugs(asgSlugs);
  }
}

export async function restoreUnlocks(): Promise<RestoreUnlocksResult> {
  if (await rcActive()) {
    try {
      const info = await Purchases.restorePurchases();
      await grantUnlocksFrom(info);
      emit();
    } catch {
      throw new Error(STORE_UNAVAILABLE);
    }
  }
  // Mock / web preview path, and after a native restore:
  // reload the AsyncStorage-backed caches so any mounted hooks
  // re-render against the freshly-rehydrated set.
  const [elu, asg] = await Promise.all([readEluUnlocks(), readAsgUnlocks()]);
  return { elu: elu.length, asg: asg.length };
}
