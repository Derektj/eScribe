// Language Profiles — 10-slot registry wrapping the spellcheck engine.
// -----------------------------------------------------------------
// The dedicated /languages screen renders these 10 cards. Eight are
// "live" — they load a bundled offline dictionary and switch the
// spellchecker. Two are "blank" placeholders ("Reserved A", "Reserved
// B") held for future languages so the grid always reads as a full
// set of ten.
//
// Each profile opens with its tier (client decision, Dec 2026):
//   Blueprint: English · Author: +French, Spanish, Portuguese
//   Studio: +Russian, Hindi · Carpet: +German, Chinese
// `setActive` refuses a profile above the tier the writer bought, and
// LanguageTierGuard (root layout) falls back to English if the active
// profile stops being covered (refund, restore on another account).
//
// The active profile persists via AsyncStorage (`mee.language.v1`)
// so a cold reboot restores the writer's choice. On activation we
// also call `setLanguage` from the spellcheck module so document
// scanning switches dictionaries in lock-step.

import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Localization from "expo-localization";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AppState } from "react-native";

import { Locale, setAppLocale, SUPPORTED_LOCALES } from "../i18n";
import { useEntitlements } from "./entitlements";
import { ensureScriptFontForLocale } from "./script-fonts";
import {
  setLanguage,
  SpellcheckLanguage,
  SPELLCHECK_LANGUAGE_TIER,
} from "./spellcheck";
import { tierMeets, type Tier } from "./tier";

export type LanguageProfileStatus = "live" | "blank";
export type LanguageScript =
  | "latin"
  | "cyrillic"
  | "devanagari"
  | "han"
  | "pending";

export type LanguageProfile = {
  // Stable id. For live profiles this is the SpellcheckLanguage
  // code; for blank slots it's "__A" / "__B" so the registry never
  // collides with a live code.
  id: string;
  // English display name ("English", "Spanish", …).
  name: string;
  // Endonym — how the language names itself ("Español", "日本語"…).
  // For blank slots we just show the slot number.
  endonym: string;
  status: LanguageProfileStatus;
  // Live profiles only — the SpellcheckLanguage the engine should
  // flip to when this profile is activated.
  spellcheckCode?: SpellcheckLanguage;
  // The tier this profile opens with. Enforced: see isLanguageUnlocked.
  slatedTier: Tier;
  script: LanguageScript;
  // A small emoji / glyph used as the card badge. Flags doubled
  // so a single-flag language doesn't look naked next to CJK.
  glyph: string;
  // True for scripts that usually need a specialized OS keyboard
  // (Devanagari, Han, Cyrillic). The screen surfaces an "Open
  // device settings" row for these.
  needsSpecialKeyboard: boolean;
  // Plain-English keyboard hint shown under the card.
  keyboardHint?: string;
};

// Full registry — order IS the display order on the screen.
// Tier assignments mirror the mapping already baked into the
// spellcheck module so the two never drift out of sync.
export const LANGUAGE_PROFILES: readonly LanguageProfile[] = [
  {
    id: "en",
    name: "English",
    endonym: "English",
    status: "live",
    spellcheckCode: "en",
    slatedTier: SPELLCHECK_LANGUAGE_TIER.en,
    script: "latin",
    glyph: "🇬🇧",
    needsSpecialKeyboard: false,
  },
  {
    id: "es",
    name: "Spanish",
    endonym: "Español",
    status: "live",
    spellcheckCode: "es",
    slatedTier: SPELLCHECK_LANGUAGE_TIER.es,
    script: "latin",
    glyph: "🇪🇸",
    needsSpecialKeyboard: false,
    keyboardHint:
      "Your default Latin keyboard works. Switch to a Spanish layout if you want ñ and accented vowels under a long-press.",
  },
  {
    id: "fr",
    name: "French",
    endonym: "Français",
    status: "live",
    spellcheckCode: "fr",
    slatedTier: SPELLCHECK_LANGUAGE_TIER.fr,
    script: "latin",
    glyph: "🇫🇷",
    needsSpecialKeyboard: false,
    keyboardHint:
      "Your default Latin keyboard works. A French (AZERTY) layout speeds up ç, œ and the accent grave.",
  },
  {
    id: "de",
    name: "German",
    endonym: "Deutsch",
    status: "live",
    spellcheckCode: "de",
    slatedTier: SPELLCHECK_LANGUAGE_TIER.de,
    script: "latin",
    glyph: "🇩🇪",
    needsSpecialKeyboard: false,
    keyboardHint:
      "Your default Latin keyboard works. A German (QWERTZ) layout puts ä, ö, ü and ß on the top row.",
  },
  {
    id: "pt",
    name: "Portuguese",
    endonym: "Português",
    status: "live",
    spellcheckCode: "pt",
    slatedTier: SPELLCHECK_LANGUAGE_TIER.pt,
    script: "latin",
    glyph: "🇵🇹",
    needsSpecialKeyboard: false,
    keyboardHint:
      "Your default Latin keyboard works. A Portuguese layout surfaces ã, ç and the acute accent directly.",
  },
  {
    id: "ru",
    name: "Russian",
    endonym: "Русский",
    status: "live",
    spellcheckCode: "ru",
    slatedTier: SPELLCHECK_LANGUAGE_TIER.ru,
    script: "cyrillic",
    glyph: "🇷🇺",
    needsSpecialKeyboard: true,
    keyboardHint:
      "Russian uses Cyrillic. Add the free \"Russian\" keyboard from your device's Language & Input settings, then switch to it when you write.",
  },
  {
    id: "hi",
    name: "Hindi",
    endonym: "हिन्दी",
    status: "live",
    spellcheckCode: "hi",
    slatedTier: SPELLCHECK_LANGUAGE_TIER.hi,
    script: "devanagari",
    glyph: "🇮🇳",
    needsSpecialKeyboard: true,
    keyboardHint:
      "Hindi uses the Devanagari script. Add the free \"Hindi\" keyboard (iOS and Google Gboard both ship one) from your device's Language & Input settings.",
  },
  {
    id: "zh",
    name: "Chinese",
    endonym: "中文",
    status: "live",
    spellcheckCode: "zh",
    slatedTier: SPELLCHECK_LANGUAGE_TIER.zh,
    script: "han",
    glyph: "🇨🇳",
    needsSpecialKeyboard: true,
    keyboardHint:
      "Chinese uses Han characters. Add a free Pinyin or Zhuyin keyboard from your device's Language & Input settings and switch to it to type.",
  },
  // Two reserved blanks — displayed anonymously until a future
  // dictionary lands and promotes them to "live".
  {
    id: "__A",
    name: "Reserved A",
    endonym: "—",
    status: "blank",
    slatedTier: "carpet",
    script: "pending",
    glyph: "🔒",
    needsSpecialKeyboard: false,
  },
  {
    id: "__B",
    name: "Reserved B",
    endonym: "—",
    status: "blank",
    slatedTier: "carpet",
    script: "pending",
    glyph: "🔒",
    needsSpecialKeyboard: false,
  },
] as const;

/** True when `ownedTier` covers this profile. Blank slots never unlock. */
export function isLanguageUnlocked(profile: LanguageProfile | undefined, ownedTier: Tier): boolean {
  if (!profile || profile.status !== "live") return false;
  return tierMeets(ownedTier, profile.slatedTier);
}

export function languageProfileById(id: string | null | undefined): LanguageProfile | undefined {
  return LANGUAGE_PROFILES.find((p) => p.id === id);
}

// ------------------------------------------------------------
// Active-profile persistence.
// ------------------------------------------------------------

export const LANGUAGE_STORAGE_KEY = "mee.language.v1";
const STORAGE_KEY = LANGUAGE_STORAGE_KEY;

type DiskShape = {
  v: 1;
  id: string;
};

export async function readActiveLanguageId(): Promise<string | null> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DiskShape> | null;
    if (!parsed || typeof parsed.id !== "string") return null;
    const match = LANGUAGE_PROFILES.find((p) => p.id === parsed.id);
    if (!match || match.status !== "live") return null;
    return match.id;
  } catch {
    return null;
  }
}

export async function writeActiveLanguageId(id: string): Promise<void> {
  const payload: DiskShape = { v: 1, id };
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Non-fatal — the in-memory copy still drives this session.
  }
}

export type ActiveLanguageApi = {
  // Currently active profile id. null until the on-disk value is
  // hydrated. Blank profiles can't be active, so this is always
  // either null or a live profile id.
  activeId: string | null;
  loaded: boolean;
  // Live profile for the active id, or null while hydrating /
  // when nothing is set yet.
  activeProfile: LanguageProfile | null;
  // Set the active profile. Blank profiles, and profiles above the
  // writer's tier, are rejected (returns false). Also kicks the
  // spellcheck engine so document scanning swaps.
  setActive: (id: string) => Promise<boolean>;
  // The tier the writer owns, for showing locks.
  ownedTier: Tier;
  isUnlocked: (id: string) => boolean;
};

export function useActiveLanguageProfile(): ActiveLanguageApi {
  const { tier: ownedTier } = useEntitlements();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let alive = true;
    readActiveLanguageId().then((id) => {
      if (!alive) return;
      setActiveId(id);
      setLoaded(true);
      // Mirror the on-disk choice into the spellcheck engine so a
      // writer who sets Spanish, kills the app, and relaunches
      // immediately gets Spanish checking on their next scan.
      if (id) {
        const match = LANGUAGE_PROFILES.find((p) => p.id === id);
        if (match && match.spellcheckCode) {
          void setLanguage(match.spellcheckCode);
          // Also swap the app-wide UI locale if we have a catalog
          // for this language. Reserved profiles never reach this
          // branch because they are filtered out by readActiveLanguageId.
          if (SUPPORTED_LOCALES.includes(match.spellcheckCode as Locale)) {
            setAppLocale(match.spellcheckCode as Locale);
          }
          // Kick off the Devanagari / CJK font download if needed.
          // Fire-and-forget — the OS fallback renders in the
          // meantime, and the font swap settles in a tick.
          ensureScriptFontForLocale(match.spellcheckCode);
        }
      }
    });
    return () => {
      alive = false;
    };
  }, []);

  const activeProfile = useMemo(() => {
    if (!activeId) return null;
    return LANGUAGE_PROFILES.find((p) => p.id === activeId) ?? null;
  }, [activeId]);

  const isUnlocked = useCallback(
    (id: string) => isLanguageUnlocked(languageProfileById(id), ownedTier),
    [ownedTier],
  );

  const setActive = useCallback(async (id: string) => {
    const match = LANGUAGE_PROFILES.find((p) => p.id === id);
    if (!match || match.status !== "live") return false;
    if (!isLanguageUnlocked(match, ownedTier)) return false;
    setActiveId(match.id);
    await writeActiveLanguageId(match.id);
    if (match.spellcheckCode) {
      await setLanguage(match.spellcheckCode);
      // Flip the app-wide UI locale so every consumer of useT()
      // re-renders in the new language in lock-step.
      if (SUPPORTED_LOCALES.includes(match.spellcheckCode as Locale)) {
        setAppLocale(match.spellcheckCode as Locale);
      }
      // Kick off the Devanagari / CJK font download if the new
      // profile needs one. Fire-and-forget.
      ensureScriptFontForLocale(match.spellcheckCode);
    }
    return true;
  }, [ownedTier]);

  return { activeId, loaded, activeProfile, setActive, ownedTier, isUnlocked };
}

// ------------------------------------------------------------
// Keyboard-availability detector.
// ------------------------------------------------------------
// Returns the lowercase set of two-letter language codes the user
// currently has enabled on their device (via Localization.getLocales).
// This is a cross-platform proxy for "the user has an OS keyboard
// for this language installed" — mobile OSes don't give us a direct
// API to read the installed-keyboards list without a native module,
// but the enabled-locale list correlates tightly in practice.
//
// Re-reads when the app returns to the foreground so the chip
// flips to "Ready" automatically after the writer taps "Open
// device settings", enables a keyboard, and comes back.
export function useKeyboardAvailability(): {
  detected: Set<string>;
  refresh: () => void;
} {
  const [detected, setDetected] = useState<Set<string>>(() => readLocales());

  const refresh = useCallback(() => {
    setDetected(readLocales());
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh();
    });
    return () => {
      sub.remove();
    };
  }, [refresh]);

  return { detected, refresh };
}

function readLocales(): Set<string> {
  const codes = new Set<string>();
  try {
    const locales = Localization.getLocales?.() ?? [];
    for (const loc of locales) {
      if (loc.languageCode) codes.add(loc.languageCode.toLowerCase());
    }
  } catch {
    // Keep empty set.
  }
  // Web fallback — navigator.language exposes a single tag. Not as
  // good as the native OS list, but prevents the web preview from
  // showing a permanently stale "Special keyboard" chip.
  if (codes.size === 0) {
    try {
      const nav =
        typeof navigator !== "undefined" ? navigator.language : "";
      const base = nav?.split("-")[0]?.toLowerCase();
      if (base) codes.add(base);
      // Also read navigator.languages if present (array).
      const list =
        typeof navigator !== "undefined"
          ? (navigator as any).languages
          : null;
      if (Array.isArray(list)) {
        for (const entry of list) {
          const code = typeof entry === "string" ? entry.split("-")[0] : "";
          if (code) codes.add(code.toLowerCase());
        }
      }
    } catch {
      // ignore
    }
  }
  return codes;
}
