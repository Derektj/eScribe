// Digital-ink recognition adapter (v1 — English only).
//
// Delegates stroke recognition to a **local Expo native module**
// (`expo-digital-ink`) that wraps Google ML Kit's Digital Ink Recognition
// on iOS and Android. Both are on-device, offline and free — no API key,
// no Firebase, no accounts.
//
// The native module is packaged under `modules/expo-digital-ink/`.
// It only activates in an EAS-built binary (Publish → Generate iOS/Android
// build). In Expo Go, the browser preview and any dev environment where
// the native module is not linked, this adapter reports
// `available() === false` and every entry point resolves to
// {ok:false, reason:"native-module-unavailable"} — the UI then shows the
// "Available in the mobile build" placeholder card.

import { Platform } from "react-native";

import type { FeatureKey } from "./entitlements";

export type InkPoint = { x: number; y: number; t: number };
export type InkStroke = { points: InkPoint[] };

// ---------------------------------------------------------------------------
// Supported languages
// ---------------------------------------------------------------------------
// Handwriting shares its language ladder with spellcheck. Each language
// requires BOTH the handwriting feature (Studio+) AND the specific language
// spellcheck entitlement — so a Studio writer sees English + French unlocked
// and German / Mandarin as padlocked chips; a Carpet writer unlocks all four.

export type HandwritingLangTag = "en-US" | "fr-FR" | "de-DE" | "zh-Hani";

export type HandwritingLang = {
  tag: HandwritingLangTag;
  /** Display name shown in the chip. */
  label: string;
  /** Native / autonym label — shown as a subtitle on the chip. */
  native: string;
  /**
   * Spellcheck feature key that must be unlocked for this language to be
   * available (in addition to `handwriting_raw` / `handwriting`).
   */
  languageGate: FeatureKey | null;
};

export const HANDWRITING_LANGS: readonly HandwritingLang[] = [
  { tag: "en-US", label: "English", native: "English", languageGate: null },
  { tag: "fr-FR", label: "French", native: "Français", languageGate: "spellcheck_author" },
  { tag: "de-DE", label: "German", native: "Deutsch", languageGate: "spellcheck_carpet" },
  { tag: "zh-Hani", label: "Mandarin", native: "中文", languageGate: "spellcheck_carpet" },
] as const;

export type RecognizeResult =
  | { ok: true; text: string; candidates: string[] }
  | { ok: false; reason: RecognizeError };

export type RecognizeError =
  | "native-module-unavailable"
  | "model-not-ready"
  | "model-download-failed"
  | "no-strokes"
  | "recognition-failed";

type DigitalInkNativeModule = {
  isModelDownloaded(languageTag: string): Promise<boolean>;
  downloadModel(languageTag: string): Promise<void>;
  recognize(
    strokes: InkStroke[],
    languageTag: string,
  ): Promise<{ text: string; score?: number }[]>;
};

let cachedModule: DigitalInkNativeModule | null | undefined = undefined;

function loadNative(): DigitalInkNativeModule | null {
  if (cachedModule !== undefined) return cachedModule;
  if (Platform.OS === "web") {
    cachedModule = null;
    return null;
  }
  try {
    // The local module lives under `modules/expo-digital-ink`. If EAS
    // hasn't compiled it (Expo Go, ejected native project without the
    // module, etc.), the require throws and we degrade gracefully.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("@/modules/expo-digital-ink");
    cachedModule = (mod?.default ?? mod) as DigitalInkNativeModule;
  } catch {
    cachedModule = null;
  }
  return cachedModule;
}

/** True when the native module is loaded and callable. */
export function isDigitalInkAvailable(): boolean {
  return loadNative() !== null;
}

export async function isModelReady(languageTag: string = "en-US"): Promise<boolean> {
  const n = loadNative();
  if (!n) return false;
  try {
    return await n.isModelDownloaded(languageTag);
  } catch {
    return false;
  }
}

export async function downloadModel(languageTag: string = "en-US"): Promise<boolean> {
  const n = loadNative();
  if (!n) return false;
  try {
    await n.downloadModel(languageTag);
    return true;
  } catch {
    return false;
  }
}

export async function recognizeInk(
  strokes: InkStroke[],
  languageTag: string = "en-US",
): Promise<RecognizeResult> {
  const n = loadNative();
  if (!n) return { ok: false, reason: "native-module-unavailable" };
  if (!strokes.length) return { ok: false, reason: "no-strokes" };
  try {
    if (!(await n.isModelDownloaded(languageTag))) {
      try {
        await n.downloadModel(languageTag);
      } catch {
        return { ok: false, reason: "model-download-failed" };
      }
      if (!(await n.isModelDownloaded(languageTag))) {
        return { ok: false, reason: "model-not-ready" };
      }
    }
    const candidates = await n.recognize(strokes, languageTag);
    const text = candidates[0]?.text?.trim() ?? "";
    return {
      ok: true,
      text,
      candidates: candidates.map((c) => c.text?.trim() ?? "").filter(Boolean),
    };
  } catch {
    return { ok: false, reason: "recognition-failed" };
  }
}

/** Turn a recognizer-friendly stroke list back into an HTML string suitable
 * for pell-rich-editor / WebEditor `insertHtmlAtCaret`. Newlines become <br>. */
export function textToInsertableHtml(text: string): string {
  const escaped = text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  return escaped.replace(/\n/g, "<br/>");
}

// ---------------------------------------------------------------------------
// Polish pipeline (Carpet tier only)
// ---------------------------------------------------------------------------
// Raw ML Kit output tends to be lower-case, comma-heavy and missing sentence
// caps. The polish pipeline is a set of light, deterministic transforms that
// bring it a bit closer to "typed" text. It intentionally does NOT rewrite
// content — no grammar model, no LLM — because privacy is the whole point
// of on-device recognition.
//
// Passes (in order):
//   1. Normalise whitespace (collapse runs, trim per-line)
//   2. Add missing spaces after ,;:.!? that hug a following word
//   3. Straight → smart quotes (' → ' ' / " → " ")
//   4. Capitalise the first letter of the string and of every sentence
//      (defined as "letter after . ! ? \n followed by whitespace")
//   5. Merge single line-breaks inside a paragraph into spaces; keep blank
//      lines as paragraph breaks.

function normaliseWhitespace(s: string): string {
  return s
    .replace(/[ \t]+/g, " ")
    .split(/\n/)
    .map((l) => l.trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n");
}

function spaceAfterPunctuation(s: string): string {
  return s.replace(/([,;:.!?])(\S)/g, "$1 $2");
}

function smartQuotes(s: string): string {
  // Very light — no lookbehind for context, just alternate open/close.
  let out = "";
  let inDouble = false;
  let inSingle = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '"') {
      out += inDouble ? "\u201D" : "\u201C";
      inDouble = !inDouble;
    } else if (ch === "'") {
      // Treat apostrophes-inside-word as such, curly-quote at boundaries.
      const prev = s[i - 1];
      const next = s[i + 1];
      if (prev && next && /\w/.test(prev) && /\w/.test(next)) {
        out += "\u2019";
      } else {
        out += inSingle ? "\u2019" : "\u2018";
        inSingle = !inSingle;
      }
    } else {
      out += ch;
    }
  }
  return out;
}

function capitalizeSentences(s: string): string {
  // First non-space char
  let out = s.replace(/^(\s*)([a-z])/, (_, ws, ch) => ws + ch.toUpperCase());
  // After sentence-ending punctuation + space(s)
  out = out.replace(/([.!?]\s+)([a-z])/g, (_, p, ch) => p + ch.toUpperCase());
  // After a newline
  out = out.replace(/(\n\s*)([a-z])/g, (_, p, ch) => p + ch.toUpperCase());
  return out;
}

function paragraphMerge(s: string): string {
  // Split on blank lines. Within each paragraph, join single line breaks
  // with a single space.
  return s
    .split(/\n{2,}/)
    .map((para) => para.replace(/\s*\n\s*/g, " ").trim())
    .filter(Boolean)
    .join("\n\n");
}

/** Deterministic, offline polish. Safe on any language — punctuation +
 * capitalisation only. Consumers that want fully raw output should skip. */
export function polishText(raw: string): string {
  let out = raw;
  out = normaliseWhitespace(out);
  out = spaceAfterPunctuation(out);
  out = smartQuotes(out);
  out = capitalizeSentences(out);
  out = paragraphMerge(out);
  return out.trim();
}
