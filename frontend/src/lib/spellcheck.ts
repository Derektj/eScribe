// Offline multilingual spellcheck.
//
// v1.00 shipped a 48k-word English wordlist. v1.x adds French,
// Spanish and Portuguese wordlists (extracted from the wooorm
// Hunspell dictionaries at build time, see
// `scripts/build-dictionaries.js`). Each language is lazily loaded
// on first use so cold boot stays instant.
//
// Public surface:
//   initSpellcheck(lang?)        — synchronous English init (v1.0 API)
//   setLanguage(lang)            — swaps to a new language, loading its
//                                  wordlist async on first call
//   getLanguage()                — currently active language code
//   supportedLanguages()         — list of language codes we can load
//   isCorrect(word, lang?)       — same as before, uses active language
//   suggest(word, limit, lang?)  — same as before
//   scanText(text, lang?)        — same as before
//
// Future-facing note: enabling multiple languages simultaneously
// (Phase 4) is a small next step — swap the single `wordSet` for a
// `Map<lang, Set<string>>` and union the check.

import type { Tier } from "./iap";

export type SpellcheckLanguage =
  | "en"
  | "fr"
  | "es"
  | "pt"
  | "de"
  | "ru"
  | "hi"
  | "zh";

interface Language {
  code: SpellcheckLanguage;
  label: string;
  // Loads the wordlist. A dynamic import() keeps the big lists out of
  // the startup bundle (a plain require() was inlined into it, about
  // 16 MB of the web bundle), so we only pay for the ones the user opens.
  load: () => Promise<string[]>;
  // Language-specific extra tokens (contractions, brand words, etc.)
  // Added on top of the loaded list so we never flag them.
  extras: string[];
}

// JSON modules arrive as `{ default: [...] }` from import(), or as the
// array itself depending on the bundler's interop.
const unwrap = (m: unknown): string[] =>
  Array.isArray(m) ? (m as string[]) : ((m as { default: string[] }).default ?? []);

// Common contractions the plain wordlists miss. Additions here are
// case-insensitive and folded into the Set at boot.
const EN_EXTRAS = [
  "i", "im", "ive", "id", "ill", "youre", "youve", "youll", "youd",
  "hes", "shes", "its", "were", "weve", "well", "wed",
  "theyre", "theyve", "theyll", "theyd",
  "dont", "cant", "wont", "isnt", "arent", "wasnt", "werent", "hasnt",
  "havent", "hadnt", "doesnt", "didnt", "wouldnt", "shouldnt", "couldnt",
  "mustnt", "mightnt",
  "lets",
  "mee", "escribe",
  // Everyday words the generated list is missing.
  "is", "has", "his", "her", "its", "into", "only", "after",
];

const FR_EXTRAS = ["l", "d", "j", "s", "n", "m", "c", "t", "y", "mee", "escribe"];
const ES_EXTRAS = ["mee", "escribe"];
const PT_EXTRAS = ["mee", "escribe"];
const DE_EXTRAS = ["mee", "escribe"];
const RU_EXTRAS = ["mee", "escribe"];
const HI_EXTRAS = ["mee", "escribe", "एमईई", "ईस्क्राइब"];
const ZH_EXTRAS = ["mee", "escribe", "编辑器"];

const LANGUAGES: Record<SpellcheckLanguage, Language> = {
  en: {
    code: "en",
    label: "English",
    load: () => import("@/assets/dictionaries/en-words.json").then(unwrap),
    extras: EN_EXTRAS,
  },
  fr: {
    code: "fr",
    label: "Français",
    load: () => import("@/assets/dictionaries/fr-words.json").then(unwrap),
    extras: FR_EXTRAS,
  },
  es: {
    code: "es",
    label: "Español",
    load: () => import("@/assets/dictionaries/es-words.json").then(unwrap),
    extras: ES_EXTRAS,
  },
  pt: {
    code: "pt",
    label: "Português",
    load: () => import("@/assets/dictionaries/pt-words.json").then(unwrap),
    extras: PT_EXTRAS,
  },
  de: {
    code: "de",
    label: "Deutsch",
    load: () => import("@/assets/dictionaries/de-words.json").then(unwrap),
    extras: DE_EXTRAS,
  },
  ru: {
    code: "ru",
    label: "Русский",
    load: () => import("@/assets/dictionaries/ru-words.json").then(unwrap),
    extras: RU_EXTRAS,
  },
  hi: {
    code: "hi",
    label: "हिन्दी",
    load: () => import("@/assets/dictionaries/hi-words.json").then(unwrap),
    extras: HI_EXTRAS,
  },
  zh: {
    code: "zh",
    label: "中文",
    load: () => import("@/assets/dictionaries/zh-words.json").then(unwrap),
    extras: ZH_EXTRAS,
  },
};

// Which tier unlocks each language. Consumers pass the writer's
// effective tier and get back the set they're allowed to toggle.
export const SPELLCHECK_LANGUAGE_TIER: Record<SpellcheckLanguage, Tier> = {
  en: "blueprint",
  fr: "author",
  es: "author",
  pt: "author",
  ru: "studio",
  hi: "studio",
  de: "carpet",
  zh: "carpet",
};

// Cached loaded sets keyed by language.
const loadedSets: Partial<Record<SpellcheckLanguage, Set<string>>> = {};
let activeLang: SpellcheckLanguage = "en";
// When true, `isCorrect`/`scanText` accept a word if it exists in ANY
// of the currently *loaded* language sets (a union check). This is the
// "All-languages Mode" — surfaced in the Spellcheck modal as an "All"
// chip. Loading each language on toggle keeps cold boot fast.
let combinedMode = false;
// Optional whitelist for combined mode. When null every loaded
// language contributes; when an array, only those consult.
let combinedAllowed: SpellcheckLanguage[] | null = null;

export interface SpellcheckState {
  ready: boolean;
  size: number;
  language: SpellcheckLanguage;
  label: string;
}

const pending: Partial<Record<SpellcheckLanguage, Promise<Set<string>>>> = {};

function loadLang(lang: SpellcheckLanguage): Promise<Set<string>> {
  const cached = loadedSets[lang];
  if (cached) return Promise.resolve(cached);
  const inflight = pending[lang];
  if (inflight) return inflight;
  const meta = LANGUAGES[lang];
  const p = meta
    .load()
    .then((words) => {
      const set = new Set<string>(words);
      for (const w of meta.extras) set.add(w);
      loadedSets[lang] = set;
      return set;
    })
    .finally(() => {
      delete pending[lang];
    });
  pending[lang] = p;
  return p;
}

// v1.0 compat — pass the language you want to boot with. English by
// default so existing call sites keep behaving.
// The wordlist now loads in the background: `ready` is false until it
// arrives. Await `setLanguage` when you need it loaded.
export function initSpellcheck(lang: SpellcheckLanguage = "en"): SpellcheckState {
  activeLang = lang;
  const set = loadedSets[lang];
  if (!set) void loadLang(lang);
  const meta = LANGUAGES[lang];
  return { ready: !!set, size: set?.size ?? 0, language: lang, label: meta.label };
}

// Async switch — same as init but keeps the door open for languages
// we might download at runtime later (Phase 3+).
export async function setLanguage(
  lang: SpellcheckLanguage,
): Promise<SpellcheckState> {
  activeLang = lang;
  const set = await loadLang(lang);
  const meta = LANGUAGES[lang];
  return { ready: true, size: set.size, language: lang, label: meta.label };
}

export function getLanguage(): SpellcheckLanguage {
  return activeLang;
}

export function isCombinedMode(): boolean {
  return combinedMode;
}

// Enable / disable the All-languages spellcheck union. Passing `true`
// eagerly loads every supported language wordlist so subsequent checks
// stay synchronous. When `allowed` is provided we only union the
// languages the caller passes — used by the modal to respect the
// tier gate so a Basic user's combined mode doesn't secretly consult
// Premium-only wordlists.
export async function setCombinedMode(
  on: boolean,
  allowed?: SpellcheckLanguage[],
): Promise<void> {
  combinedMode = on;
  combinedAllowed = allowed ?? null;
  if (on) {
    const codes = allowed ?? (Object.keys(LANGUAGES) as SpellcheckLanguage[]);
    await Promise.all(codes.map((code) => loadLang(code)));
  }
}

export function supportedLanguages(): { code: SpellcheckLanguage; label: string }[] {
  return (Object.keys(LANGUAGES) as SpellcheckLanguage[]).map((code) => ({
    code,
    label: LANGUAGES[code].label,
  }));
}

// A word is "correct" if the lower-cased form (with straight apostrophes
// and stripped surrounding punctuation) is in the active language's set.
// Numeric-only or very short tokens are considered correct so we don't
// flag single letters, initials, or acronyms.
function normalise(word: string): string {
  return word
    .toLowerCase()
    .replace(/[\u2018\u2019\u02BC]/g, "'")
    .replace(/^['".,;:!?()\[\]<>«»]+|['".,;:!?()\[\]<>«»]+$/g, "")
    .trim();
}

function isNumericLike(w: string): boolean {
  return /^[0-9,.:$%€£\-]+$/.test(w);
}

// A list that hasn't loaded yet is started in the background and
// skipped, so nothing is flagged as misspelt while it downloads.
function loadedOrStart(code: SpellcheckLanguage): Set<string> | null {
  const set = loadedSets[code];
  if (!set) void loadLang(code);
  return set ?? null;
}

// Returns every set to consult when checking a word. In combined mode
// we union everything already loaded (or the caller-provided
// whitelist); otherwise the active language.
function getConsultSets(lang?: SpellcheckLanguage): Set<string>[] {
  if (combinedMode && !lang) {
    const codes = combinedAllowed ?? (Object.keys(LANGUAGES) as SpellcheckLanguage[]);
    const out: Set<string>[] = [];
    for (const code of codes) {
      const set = loadedOrStart(code);
      if (set) out.push(set);
    }
    return out;
  }
  const set = loadedOrStart(lang ?? activeLang);
  return set ? [set] : [];
}

// German compounds. The German list (scripts/build-de-dictionary.py)
// drops words that are two listed words joined, optionally with a
// linking s / es / n / en, so a word is also correct when it splits
// into known parts. Keep these in step with the build script.
const GERMAN_LINKS = ["", "s", "es", "n", "en"];
const GERMAN_MIN_PART = 3;
const GERMAN_MAX_DEPTH = 6;

function isGermanCompound(word: string, set: Set<string>, depth: number): boolean {
  if (depth > GERMAN_MAX_DEPTH || word.length < GERMAN_MIN_PART * 2) return false;
  for (let i = GERMAN_MIN_PART; i <= word.length - GERMAN_MIN_PART; i++) {
    const head = word.slice(0, i);
    if (!set.has(head) && !(head.length >= 8 && isGermanCompound(head, set, depth + 1))) continue;
    const rest = word.slice(i);
    for (const link of GERMAN_LINKS) {
      if (!rest.startsWith(link)) continue;
      const tail = rest.slice(link.length);
      if (tail.length < GERMAN_MIN_PART) continue;
      if (set.has(tail) || isGermanCompound(tail, set, depth + 1)) return true;
    }
  }
  return false;
}

export function isCorrect(word: string, lang?: SpellcheckLanguage): boolean {
  const sets = getConsultSets(lang);
  // Wordlist still loading: don't flag anything yet.
  if (sets.length === 0) return true;
  const n = normalise(word);
  if (n.length < 2) return true;
  if (isNumericLike(n)) return true;
  if (/^[A-Z]{2,}$/.test(word.replace(/[^A-Za-z]/g, ""))) return true;
  const stripped = n.replace(/'/g, "");
  for (const s of sets) {
    if (s.has(n)) return true;
    if (s.has(stripped)) return true;
    // Plurals and "-s" verbs ("tells", "boxes") the list leaves out.
    if (stripped.length > 3 && stripped.endsWith("s")) {
      if (s.has(stripped.slice(0, -1))) return true;
      if (stripped.endsWith("es") && s.has(stripped.slice(0, -2))) return true;
    }
    // German compounds ("Haustür") are left out of the list and
    // rebuilt here from their parts. See scripts/build-de-dictionary.py.
    if (s === loadedSets.de && isGermanCompound(stripped, s, 0)) return true;
  }
  // CJK fallback: writing has no whitespace between "words", so the
  // tokeniser matches whole runs of Han characters as a single
  // token. If the run isn't in the set, split into individual
  // characters and accept as long as EVERY character is in the set.
  // Missing a rare compound is far less noisy than flagging every
  // paragraph a Chinese writer produces.
  if (/^[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]+$/.test(word)) {
    for (const s of sets) {
      let allKnown = true;
      for (const ch of word) {
        if (!s.has(ch)) {
          allKnown = false;
          break;
        }
      }
      if (allKnown) return true;
    }
  }
  return false;
}

function distance(a: string, b: string, maxD: number): number {
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > maxD) return maxD + 1;
  const dp: number[][] = Array.from({ length: la + 1 }, () =>
    new Array(lb + 1).fill(0),
  );
  for (let i = 0; i <= la; i++) dp[i][0] = i;
  for (let j = 0; j <= lb; j++) dp[0][j] = j;
  for (let i = 1; i <= la; i++) {
    let row = Infinity;
    for (let j = 1; j <= lb; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + cost,
      );
      if (
        i > 1 &&
        j > 1 &&
        a[i - 1] === b[j - 2] &&
        a[i - 2] === b[j - 1]
      ) {
        dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + 1);
      }
      if (dp[i][j] < row) row = dp[i][j];
    }
    if (row > maxD) return maxD + 1;
  }
  return dp[la][lb];
}

export function suggest(
  word: string,
  limit = 5,
  lang?: SpellcheckLanguage,
): string[] {
  const sets = getConsultSets(lang);
  const n = normalise(word);
  if (n.length === 0) return [];
  const maxD = n.length <= 4 ? 1 : 2;
  const candidates: { w: string; d: number }[] = [];
  for (const set of sets) {
    for (const w of set) {
      if (Math.abs(w.length - n.length) > maxD) continue;
      if (w[0] !== n[0] && distance(w[0] ?? "", n[0] ?? "", 1) > 1) continue;
      const d = distance(w, n, maxD);
      if (d <= maxD) {
        candidates.push({ w, d });
        if (candidates.length > limit * 12) break;
      }
    }
    if (candidates.length > limit * 12) break;
  }
  candidates.sort(
    (a, b) =>
      a.d - b.d ||
      Math.abs(a.w.length - n.length) - Math.abs(b.w.length - n.length),
  );
  const seen = new Set<string>();
  const picks: string[] = [];
  for (const c of candidates) {
    if (seen.has(c.w)) continue;
    seen.add(c.w);
    picks.push(c.w);
    if (picks.length >= limit) break;
  }
  return picks;
}

export interface TextToken {
  text: string;
  start: number;
  end: number;
}

// Character ranges we tokenise:
//   * Latin + extended (A-Za-z + accents)
//   * German ß, French œ/Œ
//   * Cyrillic (0400-04FF)
//   * Devanagari (0900-097F) — Hindi
//   * CJK Unified Ideographs (4E00-9FFF) — Chinese
//   * CJK compatibility (3400-4DBF, F900-FAFF) — extended CJK
const TOKEN_RE =
  /[A-Za-zÀ-ÖØ-öø-ÿŒœß\u0400-\u04FF\u0900-\u097F\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF][A-Za-zÀ-ÖØ-öø-ÿŒœß\u0400-\u04FF\u0900-\u097F\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF'\u2019\-]*/g;

export function tokenise(text: string): TextToken[] {
  const out: TextToken[] = [];
  let m: RegExpExecArray | null;
  while ((m = TOKEN_RE.exec(text)) !== null) {
    out.push({ text: m[0], start: m.index, end: m.index + m[0].length });
  }
  return out;
}

export interface Misspell {
  word: string;
  suggestions: string[];
  count: number;
}

export function scanText(text: string, lang?: SpellcheckLanguage): Misspell[] {
  const tokens = tokenise(text);
  const seen = new Map<string, Misspell>();
  for (const t of tokens) {
    if (isCorrect(t.text, lang)) continue;
    const key = normalise(t.text);
    if (!key) continue;
    const existing = seen.get(key);
    if (existing) {
      existing.count += 1;
      continue;
    }
    seen.set(key, {
      word: t.text,
      suggestions: suggest(t.text, 5, lang),
      count: 1,
    });
  }
  return Array.from(seen.values()).sort((a, b) => b.count - a.count);
}
