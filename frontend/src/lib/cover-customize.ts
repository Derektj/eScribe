// Cover Options customisation helpers.
//
// The eight bundled Cover Options each ship with a `--mee-bg / --mee-ink
// / --mee-accent / --mee-muted` CSS variable block at the top of their
// HTML. A CoverConfig from writer-prefs lets us rewrite:
//   * background / ink / accent / muted colours (variable rewrite)
//   * the H1's font-family (targeted replacement)
//   * portrait ⇄ landscape (@page rule wrapper)
//   * placeholder text ([Book Title] → whatever the writer typed)
//
// The public entry point `customiseCoverHtml(html, config)` returns the
// final HTML block ready to drop into the editor / print pipeline.

import type { CoverConfig, CoverOrientation } from "@/src/lib/writer-prefs";

// Curated colour palettes surfaced in the Cover Options tab. Each row
// is [background, ink, accent, muted]. Everything is picked so that
// contrast between bg and ink stays legible.
export const COVER_PALETTES: {
  key: string;
  label: string;
  bg: string;
  ink: string;
  accent: string;
  muted: string;
}[] = [
  { key: "cream",    label: "Cream",      bg: "#FBF6EA", ink: "#1B0F02", accent: "#3D2817", muted: "#7A4B21" },
  { key: "paper",    label: "Paper",      bg: "#FFFDF7", ink: "#1C1C1A", accent: "#8A3B2E", muted: "#4D4B46" },
  { key: "sepia",    label: "Sepia",      bg: "#F5EBD9", ink: "#3D2817", accent: "#8A3B2E", muted: "#7A6448" },
  { key: "midnight", label: "Midnight",   bg: "#111318", ink: "#FFFDF7", accent: "#F7F2E4", muted: "#B9AF97" },
  { key: "forest",   label: "Forest",     bg: "#0F1B18", ink: "#F7F2E4", accent: "#7EE0B7", muted: "#B9AF97" },
  { key: "ocean",    label: "Ocean",      bg: "#0F2A3A", ink: "#F1F7FA", accent: "#7EC0DE", muted: "#A7BBC8" },
  { key: "linen",    label: "Linen",      bg: "#EFE8DC", ink: "#1C1C1A", accent: "#A44D33", muted: "#4D4B46" },
  { key: "ivory",    label: "Ivory",      bg: "#F7F2E4", ink: "#1C1C1A", accent: "#8A3B2E", muted: "#4D4B46" },
  { key: "rose",     label: "Dusk Rose",  bg: "#F4E4E2", ink: "#241416", accent: "#8A3B2E", muted: "#7A5257" },
  { key: "sage",     label: "Sage",       bg: "#E6ECDC", ink: "#1B231A", accent: "#3E6649", muted: "#5C6650" },
];

// Font families surfaced in the Cover Options font strip. All open-source
// (OFL / Apache / Ubuntu / MIT / Public Domain) so we can bundle them.
export const COVER_FONTS = [
  "Fraunces",
  "Playfair Display",
  "EB Garamond",
  "Libre Baskerville",
  "Merriweather",
  "Cormorant Garamond",
  "Abril Fatface",
  "Inter",
  "Work Sans",
  "IBM Plex Sans",
  "Bebas Neue",
  "Oswald",
  "Bitter",
  "Caveat",
] as const;

const VAR_KEYS = ["--mee-bg", "--mee-ink", "--mee-accent", "--mee-muted"] as const;
type VarKey = typeof VAR_KEYS[number];

const KEY_TO_CFG: Record<VarKey, keyof Pick<CoverConfig, "bg" | "ink" | "accent" | "muted">> = {
  "--mee-bg": "bg",
  "--mee-ink": "ink",
  "--mee-accent": "accent",
  "--mee-muted": "muted",
};

// Extract every `[Placeholder Text]` token from raw cover HTML so the
// Cover Options panel can render a form with one row per token. Returns
// them in first-occurrence order and de-duplicates.
export function extractPlaceholders(html: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const re = /\[([^\[\]<>]{1,80})\]/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const token = `[${m[1]}]`;
    if (!seen.has(token)) {
      seen.add(token);
      out.push(token);
    }
  }
  return out;
}

function escHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function replaceCssVar(css: string, key: VarKey, value: string): string {
  // Rewrite `--mee-bg:#FBF6EA;` to `--mee-bg:<value>;` if present,
  // otherwise append it inside the same declaration block.
  const re = new RegExp(`(${key}\\s*:\\s*)[^;"']+(\\s*;)`, "i");
  if (re.test(css)) return css.replace(re, `$1${value}$2`);
  return `${key}:${value};${css}`;
}

// Escape RegExp special chars in a string literal.
function reEsc(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Landscape flips the page dimensions and swaps padding so the artwork
// still fills the page. Portrait is a no-op.
const ORIENTATION_META: Record<CoverOrientation, string> = {
  portrait: "",
  landscape:
    '<style>@page{size:A4 landscape;}@media print{.mee-cover-option{aspect-ratio:1.414/1;}}</style>',
};

// Rewrites EVERY `font-family:` declaration inside the cover so the
// chosen heading font rules the whole composition — subtitle, kicker,
// recipient, author, dateline, footer all follow the H1 instead of
// defaulting to their template-specific body/meta families (Inter,
// EB Garamond, etc.). The original fallback (serif / sans-serif) is
// preserved at the end of each stack so missing-font degradation
// still produces a category-appropriate face.
function rewriteAllFonts(html: string, family: string): string {
  return html.replace(
    /font-family:\s*('[^']+'|"[^"]+"|[^;"]+?)(,\s*[^;"]+)?(?=[;"])/gi,
    (_match, _primary, fallback) => {
      const tail = (fallback ?? "").toString();
      return `font-family:'${family}'${tail}`;
    },
  );
}

// Public — apply a CoverConfig to a raw cover template HTML block.
export function customiseCoverHtml(html: string, config: CoverConfig): string {
  if (!html) return html;

  let out = html;

  // 1. Placeholder text replacements.
  for (const [token, replacement] of Object.entries(config.overrides ?? {})) {
    if (!replacement || replacement === token) continue;
    const re = new RegExp(reEsc(token), "g");
    out = out.replace(re, escHtml(replacement));
  }

  // 2. Rewrite CSS variables at the top of the section.
  //    The wrapper looks like  style="--mee-bg:#..;...--mee-muted:#..;background:var(--mee-bg);...".
  //    We rewrite each variable if its config value is non-empty.
  out = out.replace(
    /(<section[^>]*style=")([^"]*)(")/i,
    (match, pre, css, post) => {
      let newCss = css;
      for (const key of VAR_KEYS) {
        const value = config[KEY_TO_CFG[key]];
        if (value) newCss = replaceCssVar(newCss, key, value);
      }
      return `${pre}${newCss}${post}`;
    },
  );

  // 3. Rewrite every font-family so the picked font rules the entire
  //    cover (subtitle, meta rows, footer) — not just the H1.
  if (config.fontFamily) out = rewriteAllFonts(out, config.fontFamily);

  // 4. Add orientation meta and mark section with a class so print CSS
  //    can flip the aspect ratio in preview.
  //    Landscape also gets a class so the document editor can draw the
  //    cover as a landscape page (see cover-page-fit.ts).
  const optionClass =
    config.orientation === "landscape"
      ? "mee-cover mee-cover-option mee-cover-landscape"
      : "mee-cover mee-cover-option";
  out = out.replace(/<section class="mee-cover"/i, `<section class="${optionClass}"`);
  const meta = ORIENTATION_META[config.orientation] ?? "";
  return meta + out;
}

// Helper for building a preview snapshot (used inside the customise UI).
// Wraps the customised block in a scaled sandbox so it renders inside a
// phone-width preview card without distortion.
export function buildCoverPreviewHtml(
  html: string,
  config: CoverConfig,
): string {
  const body = customiseCoverHtml(html, config);
  const isLandscape = config.orientation === "landscape";
  // Inject Google Fonts stylesheet so the WebView actually loads
  // the chosen heading face. Without this, the preview silently
  // falls back to the system font and selecting "Libre Baskerville"
  // or "Playfair Display" looks identical to picking "Fraunces".
  const family = (config.fontFamily || "").trim();
  const fontLink = family
    ? `<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=${family.replace(
        /\s+/g,
        "+",
      )}:ital,wght@0,400;0,700;1,400;1,700&display=swap" rel="stylesheet">`
    : "";
  return `<!doctype html><html><head><meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
${fontLink}
<style>
  html,body{margin:0;padding:0;background:#EEE9DE;}
  .stage{width:100%;display:flex;justify-content:center;padding:16px;}
  .paper{
    width:${isLandscape ? "460px" : "320px"};
    height:${isLandscape ? "320px" : "460px"};
    box-shadow:0 6px 20px rgba(0,0,0,0.18);
    overflow:hidden;
    position:relative;
  }
  .paper .mee-cover{
    position:absolute;inset:0;
    padding:24px !important;
    min-height:0 !important;
    transform:scale(${isLandscape ? "0.42" : "0.34"});
    transform-origin:top left;
    width:${isLandscape ? "1100px" : "940px"};
    height:${isLandscape ? "760px" : "1350px"};
  }
</style></head><body><div class="stage"><div class="paper">${body}</div></div></body></html>`;
}
