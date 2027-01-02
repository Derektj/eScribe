// i18n — app-wide translation runtime.
// -----------------------------------------------------------------
// Minimal wrapper over `i18n-js` that:
//   • Loads the 8 live locale JSON catalogs at bundle time (Metro
//     resolves every require, so the catalogs ride offline inside
//     the app — no network reads at runtime).
//   • Exposes a `useT()` hook that re-renders consumers whenever
//     the active language profile changes.
//   • Falls back to English for any missing key so a half-
//     translated catalog still renders usable copy.
//
// Catalog shape:
//   /app/frontend/src/i18n/locales/<code>.json   (nested keyed JSON)
//
// Writing a new string:
//   1. Add the key under `en.json` with the English copy.
//   2. Reference it in the UI as `t("ns.key")` via `useT()`.
//   3. Re-run `/app/scripts/translate_strings.py` to populate the
//      other 7 catalogs via the Emergent LLM key.

import { I18n } from "i18n-js";
import { useEffect, useMemo, useState } from "react";
import { Platform } from "react-native";

import en from "./locales/en.json";

// Supported locale codes. The two reserved slots do not have
// catalogs — they fall back to English until a dictionary + a
// translation pass lands.
export const SUPPORTED_LOCALES = [
  "en",
  "es",
  "fr",
  "de",
  "pt",
  "ru",
  "hi",
  "zh",
] as const;

export type Locale = (typeof SUPPORTED_LOCALES)[number];

// English ships in the startup bundle. The other catalogs load the
// first time their language is picked (a dynamic import: a separate
// file on the web, still inside the app offline on phones), so
// startup doesn't parse seven languages nobody is using.
export const i18n = new I18n({ en });

type Catalog = Record<string, unknown>;
const CATALOGS: Record<Exclude<Locale, "en">, () => Promise<{ default: Catalog } | Catalog>> = {
  es: () => import("./locales/es.json"),
  fr: () => import("./locales/fr.json"),
  de: () => import("./locales/de.json"),
  pt: () => import("./locales/pt.json"),
  ru: () => import("./locales/ru.json"),
  hi: () => import("./locales/hi.json"),
  zh: () => import("./locales/zh.json"),
};
const loaded = new Set<Locale>(["en"]);

async function ensureCatalog(code: Locale): Promise<void> {
  if (loaded.has(code)) return;
  const m = await CATALOGS[code as Exclude<Locale, "en">]();
  const cat = ((m as { default?: Catalog }).default ?? m) as Catalog;
  i18n.store({ [code]: cat });
  loaded.add(code);
}

i18n.defaultLocale = "en";
i18n.enableFallback = true; // missing keys fall back to English
i18n.locale = "en";

// -----------------------------------------------------------
// Subscription — single source of truth so every consumer of
// useT() re-renders in lock-step when the locale flips.
// -----------------------------------------------------------
type Listener = () => void;
const listeners = new Set<Listener>();

// Remembers the latest pick so a slow catalog load can't override a
// newer choice.
let wanted: Locale = "en";

export function setAppLocale(code: Locale) {
  wanted = code;
  if (i18n.locale === code) return;
  if (!loaded.has(code)) {
    ensureCatalog(code)
      .then(() => {
        if (wanted === code) setAppLocale(code);
      })
      .catch(() => {
        // Catalog failed to load: stay on the current language.
      });
    return;
  }
  i18n.locale = code;
  for (const fn of listeners) {
    try {
      fn();
    } catch {
      // isolated per-listener failures don't bring down the rest
    }
  }
}

export function getAppLocale(): Locale {
  return (i18n.locale as Locale) ?? "en";
}

// Texts that name Google Play or Android have an iPhone/iPad version
// under "<key>_ios": Apple rejects apps that mention other mobile
// platforms (Guideline 2.3.10). Keep both versions in every catalog.
const IOS_TEXTS = new Set([
  "settings.restore.subtitle",
  "versions.restoreExplainerBody",
  "versions.alerts.storeUnavailable",
  "languages.cantOpenSettingsBody",
]);

// ---------- Hook ----------

export function useT() {
  const [, bump] = useState(0);
  useEffect(() => {
    const fn = () => bump((n) => n + 1);
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  return useMemo(() => {
    // Bind so callers can do `const t = useT(); t("home.title")`.
    const t = (key: string, options?: object) =>
      i18n.t(Platform.OS === "ios" && IOS_TEXTS.has(key) ? `${key}_ios` : key, options as any);
    return t;
  }, []);
}

// Subscribes to locale changes and returns the active locale code.
// Use this when a screen needs to pick between fully-translated bodies
// (e.g. the EULA screen's English vs translated prose) — a plain
// `useT()` call rebuilds strings via i18n keys but doesn't expose the
// current locale value itself.
export function useLocale(): Locale {
  const [locale, setLocale] = useState<Locale>(getAppLocale());
  useEffect(() => {
    const fn = () => setLocale(getAppLocale());
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  return locale;
}
