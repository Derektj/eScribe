// Falls back to English when the active language profile is above
// the tier the writer owns (a refund, a restore on another store
// account, or a choice made before languages were locked to tiers).
// Renders nothing.

import { useEffect } from "react";

import { setAppLocale } from "@/src/i18n";
import { useEntitlements } from "@/src/lib/entitlements";
import {
  isLanguageUnlocked,
  languageProfileById,
  readActiveLanguageId,
  writeActiveLanguageId,
} from "@/src/lib/language-profiles";
import { setLanguage } from "@/src/lib/spellcheck";

export function LanguageTierGuard() {
  const { tier, loading } = useEntitlements();

  useEffect(() => {
    if (loading) return;
    let alive = true;
    (async () => {
      const id = await readActiveLanguageId();
      if (!alive || !id || id === "en") return;
      if (isLanguageUnlocked(languageProfileById(id), tier)) return;
      await writeActiveLanguageId("en");
      setAppLocale("en");
      await setLanguage("en");
    })();
    return () => {
      alive = false;
    };
  }, [tier, loading]);

  return null;
}
