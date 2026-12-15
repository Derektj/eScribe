// Single source of truth for tier gating.
// A feature key resolves to the MINIMUM tier that unlocks it. `hasFeature`
// takes the user's current effective tier (paid or trial) and returns
// true if it's greater-or-equal to the required one.
//
// Tier layout (Sep 2026 offline-first cleanup):
//   Blueprint ($9.99)— English writer, Paper theme, no lock. Fully local.
//   Author  ($19.99) — +French/Spanish/Portuguese, +Blue/Dark theme,
//                      PIN/Passcode + Biometric, Tables, RTF, Sepia,
//                      Multilingual UI, User Templates library
//   Studio  ($29.99) — +Russian/Hindi, +Yellow/Green/Red theme,
//                      Distraction Timer, Backup Recovery Code,
//                      Device Cover Presets, .docx import,
//                      print-ready PDF, Focus theme
//   Carpet  ($39.99) — +German/Chinese (Mandarin), +Indigo/Violet/B&W theme,
//                      Auto-lock + Locked Recents mask, Cover Preset
//                      backup/restore (local JSON only),
//                      Handwriting-to-text, Custom-font upload
//
// NOTE: cloud sync + Google Sign-in and .docx export were retired
// from the tier ladder in Sep 2026 to keep the "fully offline, no
// host required" marketing promise honest. `cloud_sync` and
// `docx_export` keys are dropped from FeatureKey — anything that
// imported them will now surface a type error and can be pointed at
// the equivalent local feature or removed.

import { useEffect, useRef, useState, useCallback } from "react";

import { iap, type Tier } from "./iap";
import { nextTier, tierMeets, tierRank } from "./tier";
import { clearPreviewUsedTemplate } from "./preview-limit";

export type FeatureKey =
  // Author
  | "sepia_theme"
  | "themes_author" // Blue + Dark mode
  | "tables"
  | "rtf"
  | "expanded_fonts"
  | "templates_author"
  | "multilingual_ui"
  | "user_templates" // Save-as-template / Import-as-template
  | "app_lock" // PIN / Passcode / Biometric
  | "spellcheck_author" // adds FR/ES/PT
  // Studio
  | "focus_theme"
  | "themes_studio" // Yellow, Green, Red
  | "distraction_timer"
  | "snippet_presets"
  | "recovery_code"
  | "cover_presets_device"
  | "version_history_studio"
  | "docx_import"
  | "templates_studio"
  | "print_ready_pdf"
  | "spellcheck_studio" // adds RU/HI
  | "handwriting_raw" // Studio: rough handwriting → text, no cleanup
  // Carpet
  | "themes_carpet" // Indigo, Violet, B&W
  | "custom_font_upload"
  | "version_history_carpet"
  | "templates_carpet"
  | "advanced_snippets"
  | "handwriting"
  | "auto_lock"
  | "locked_recents_mask"
  | "cover_preset_backup"
  | "spellcheck_carpet"; // adds DE/ZH

// Feature → minimum tier that unlocks it.
export const FEATURE_TIER: Record<FeatureKey, Tier> = {
  // Author (v2.00) — old "Studio"
  sepia_theme: "author",
  themes_author: "author",
  tables: "author",
  rtf: "author",
  expanded_fonts: "author",
  templates_author: "author",
  multilingual_ui: "author",
  user_templates: "author",
  app_lock: "author",
  spellcheck_author: "author",
  // Studio (v3.00)
  focus_theme: "studio",
  themes_studio: "studio",
  distraction_timer: "studio",
  snippet_presets: "studio",
  recovery_code: "studio",
  cover_presets_device: "studio",
  version_history_studio: "studio",
  docx_import: "studio",
  templates_studio: "studio",
  print_ready_pdf: "studio",
  spellcheck_studio: "studio",
  handwriting_raw: "studio",
  // Carpet (v4.00)
  themes_carpet: "carpet",
  custom_font_upload: "carpet",
  version_history_carpet: "carpet",
  templates_carpet: "carpet",
  advanced_snippets: "carpet",
  handwriting: "carpet",
  auto_lock: "carpet",
  locked_recents_mask: "carpet",
  cover_preset_backup: "carpet",
  spellcheck_carpet: "carpet",
};

export const FEATURE_LABEL: Record<FeatureKey, string> = {
  // Studio
  sepia_theme: "Sepia reading theme",
  themes_author: "Blue + Dark mode themes",
  tables: "Tables in the editor",
  rtf: "RTF import & export",
  expanded_fonts: "Expanded fonts (44 total)",
  templates_author: "Author templates library",
  multilingual_ui: "Multilingual UI (7 locales)",
  user_templates: "Save & import your own templates",
  app_lock: "App lock (PIN, Passcode, Biometric)",
  spellcheck_author: "Spellcheck +French, Spanish, Portuguese",
  // Plus
  focus_theme: "Focus reading theme",
  themes_studio: "Yellow, Green, Red themes",
  distraction_timer: "Distraction timer + streaks",
  snippet_presets: "Snippet presets",
  recovery_code: "Backup Recovery Code",
  cover_presets_device: "Device-local Cover Presets",
  version_history_studio: "90-day version history",
  docx_import: ".docx import",
  templates_studio: "Studio templates library",
  print_ready_pdf: "300 dpi print-ready PDF",
  spellcheck_studio: "Spellcheck +Russian, Hindi",
  handwriting_raw: "Handwriting → text (raw)",
  // Carpet
  themes_carpet: "Indigo, Violet, Black-and-White themes",
  custom_font_upload: "Custom-font upload (BYO licensed)",
  version_history_carpet: "120-day version history",
  templates_carpet: "Carpet templates library",
  advanced_snippets: "Advanced snippet exports",
  handwriting: "Handwriting → text (polished, candidate picker)",
  auto_lock: "Auto-lock on inactivity",
  locked_recents_mask: "Locked Recents preview mask",
  cover_preset_backup: "Cover Preset backup / restore",
  spellcheck_carpet: "Spellcheck +German, Chinese",
};

// tierRank, nextTier, tierMeets, TIER_ORDER re-exported for backwards
// compat (they moved to `./tier` to break a require cycle).
export {
  TIER_ORDER,
  tierRank,
  nextTier,
  tierMeets,
  tierVersion,
  BASELINE_TIER,
  PAID_TIERS,
} from "./tier";

export function hasFeature(current: Tier, feature: FeatureKey): boolean {
  return tierMeets(current, FEATURE_TIER[feature]);
}

// React hook — subscribes to IAP state and exposes the effective tier
// (paid tier OR active trial tier, whichever is higher). When the
// writer has set a preview "active tier" override (used so Carpet
// owners can preview Blueprint/Author/Studio UI without losing
// their purchase), the override wins — but only if it's <= the
// highest tier they actually own, so the override can never
// unlock features the writer hasn't paid for.
export function useEntitlements() {
  const [tier, setTier] = useState<Tier>("blueprint");
  const [trialTier, setTrialTier] = useState<Tier | null>(null);
  const [trialEndsAt, setTrialEndsAt] = useState<number | null>(null);
  const [activeOverride, setActiveOverride] = useState<Tier | null>(null);
  const [loading, setLoading] = useState(true);
  const prevPaidRef = useRef<Tier | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      // Local reads first and painted straight away, so a fresh purchase
      // or version switch repaints the app instantly. The trial lookup
      // can touch the network, so it lands a moment later.
      const [paid, override] = await Promise.all([
        iap.getPaidTier(),
        iap.getActiveTierOverride(),
      ]);
      setTier(paid);
      setActiveOverride(override);
      const trial = await iap.getActiveTrial();
      // Reset preview slot when paid tier upgrades (so the newly-paid
      // tier's templates aren't gated by the old preview slot and the
      // slot is refreshed for future trial-tier previews).
      const prevPaid = prevPaidRef.current;
      if (prevPaid !== null && tierRank(paid) > tierRank(prevPaid)) {
        clearPreviewUsedTemplate().catch(() => {});
      }
      prevPaidRef.current = paid;
      setTier(paid);
      setTrialTier(trial?.tier ?? null);
      setTrialEndsAt(trial?.endsAt ?? null);
      setActiveOverride(override);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    const unsub = iap.onChange(() => refresh());
    return unsub;
  }, [refresh]);

  // Highest tier the writer has access to (paid or currently-running
  // trial). The override is clamped against this so it can never
  // escalate — a Blueprint writer setting override=carpet still
  // resolves to Blueprint.
  const highestOwned: Tier = (() => {
    if (!trialTier || !trialEndsAt) return tier;
    if (Date.now() > trialEndsAt) return tier;
    return tierRank(trialTier) > tierRank(tier) ? trialTier : tier;
  })();

  const effectiveTier: Tier =
    activeOverride && tierRank(activeOverride) <= tierRank(highestOwned)
      ? activeOverride
      : highestOwned;

  const setActiveTier = useCallback(
    async (next: Tier | null) => {
      // A `null` or same-as-highest value clears the override — we
      // never want a sticky override when the writer is already on
      // their highest tier.
      if (next === null || next === highestOwned) {
        await iap.setActiveTierOverride(null);
      } else {
        await iap.setActiveTierOverride(next);
      }
    },
    [highestOwned],
  );

  return {
    tier,
    trialTier,
    trialEndsAt,
    effectiveTier,
    activeOverride,
    highestOwned,
    setActiveTier,
    loading,
    refresh,
    has: (feature: FeatureKey) => hasFeature(effectiveTier, feature),
    // Handy computed values
    nextTier: nextTier(tier),
    isTrialActive: !!trialTier && !!trialEndsAt && Date.now() < trialEndsAt,
  };
}
