// Stationery: the monogram papers drawn as a frame around the whole page.
//
// A paper is no longer a picture that sits above the writing. It is the
// document's own sheet: the design runs around all four edges, the writer
// types inside it, every page of the document gets the same frame, and
// the frame travels with the document into save, reopen and export.
//
// One generator draws every paper at ANY page size, so the same art is
// used by
//   • the Drive / Fonts previews (drawn natively with react-native-svg),
//   • the editor, which shows each sheet framed (CSS border-image, sliced
//     from the 816 x 1056 master below),
//   • PDF / HTML export, which draws one exact-size frame per printed page.
//
// How the art is built (so it can be sliced and stretched to any page):
//   • every motif lives in a band BAND units deep along the four edges;
//   • the four corners are BAND x BAND squares drawn once and rotated;
//   • each edge repeats a motif a whole number of times, starting and
//     ending at the same phase, so edges join their corners and repeat
//     seamlessly however long the page is.
//
// The document remembers its paper with one hidden element at the top of
// its HTML:  <div class="mee-stationery" data-mee-paper="monogram_deco_v3">
// Old documents that still hold a full-page paper section keep working.

export const STATIONERY_W = 816; // letter at 96 dpi, the master size
export const STATIONERY_H = 1056;
/** Depth of the decorated band along every edge, in master units. */
export const BAND = 104;
/** Gap between the band and the first letter, in master units. */
export const BAND_GAP = 22;

type Palette = { name: string; paper: string; deep: string; mid: string; soft: string };

// Same colour stories as backend/paper_art.py so names and swatches match.
const PALETTES: Palette[] = [
  { name: "Ivory & Gold", paper: "#FFFDF8", deep: "#7A5C3E", mid: "#B8925A", soft: "#EFE3CC" },
  { name: "Sage", paper: "#FAFCF7", deep: "#46634A", mid: "#7F9B78", soft: "#DCE8D6" },
  { name: "Lagoon", paper: "#F5FAF9", deep: "#1F5E5B", mid: "#3F8A84", soft: "#D3E8E4" },
  { name: "Terracotta", paper: "#FFFAF6", deep: "#8A3C17", mid: "#D2642D", soft: "#F6D9C8" },
  { name: "Navy & Silver", paper: "#F8F9FC", deep: "#223A63", mid: "#5D7BAA", soft: "#DCE4F1" },
  { name: "Plum", paper: "#FCF8FB", deep: "#5B2B4E", mid: "#9A5B87", soft: "#EEDDE9" },
  { name: "Charcoal", paper: "#FBFBFA", deep: "#2F2F2D", mid: "#6E6C66", soft: "#E4E2DD" },
  { name: "Rose", paper: "#FFF8F8", deep: "#8E3B4A", mid: "#D07A88", soft: "#F7DDE1" },
];

const THEME_PALETTE_START: Record<string, number> = {
  botanical: 1,
  deco: 0,
  quill: 3,
  ribbon: 2,
  swoosh: 2,
};

export type StationeryTheme = "botanical" | "deco" | "quill" | "ribbon" | "swoosh";
const THEMES: StationeryTheme[] = ["botanical", "deco", "quill", "ribbon", "swoosh"];

export function isStationeryId(id: string | null | undefined): id is string {
  return !!id && parseStationeryId(id) !== null;
}

/** monogram_deco -> {deco, 1}; monogram_deco_v3 -> {deco, 3}. */
export function parseStationeryId(id: string): { theme: StationeryTheme; variant: number } | null {
  if (!id || !id.startsWith("monogram_")) return null;
  let rest = id.slice("monogram_".length);
  let variant = 1;
  const m = /^(.*)_v(\d+)$/.exec(rest);
  if (m) {
    rest = m[1];
    variant = parseInt(m[2], 10);
  }
  if (!THEMES.includes(rest as StationeryTheme) || !(variant >= 1)) return null;
  return { theme: rest as StationeryTheme, variant };
}

export function stationeryPalette(id: string): Palette {
  const p = parseStationeryId(id);
  if (!p) return PALETTES[0];
  const start = THEME_PALETTE_START[p.theme] ?? 0;
  return PALETTES[(start + p.variant - 1) % PALETTES.length];
}

/** The sheet colour and a matching ink for text written on it. */
export function stationeryColors(id: string): { paper: string; ink: string; accent: string; deep: string } {
  const p = stationeryPalette(id);
  return { paper: p.paper, ink: "#1F1B18", accent: p.mid, deep: p.deep };
}

// ---------------------------------------------------------------------
// Drawing helpers. Everything is drawn in "band space": u runs along an
// edge, v runs inward from the outer edge (0 = paper edge, BAND = inner
// side of the band).

const f = (x: number) => {
  const r = Math.round(x * 10) / 10;
  return Object.is(r, -0) ? "0" : String(r);
};

type Ctx = { p: Palette; pre: string; style: number };

/** An almond leaf whose base sits at (x, y), pointing along `deg`. */
function leaf(x: number, y: number, deg: number, len: number, wid: number, fill: string, vein: string, op = 0.9) {
  const l = len;
  const w = wid;
  return (
    `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(deg)})" opacity="${op}">` +
    `<path d="M0 0 C ${f(l * 0.3)} ${f(-w)}, ${f(l * 0.75)} ${f(-w * 0.9)}, ${f(l)} 0 C ${f(l * 0.75)} ${f(w * 0.9)}, ${f(l * 0.3)} ${f(w)}, 0 0 Z" fill="${fill}"/>` +
    `<path d="M${f(l * 0.08)} 0 Q ${f(l * 0.5)} ${f(-w * 0.12)}, ${f(l * 0.9)} 0" stroke="${vein}" stroke-width="0.9" fill="none" opacity="0.55"/>` +
    `</g>`
  );
}

/** A wavy line along an edge: v = base + amp * sin(2πu/P). */
function wavePath(L: number, n: number, base: number, amp: number, phase = 0) {
  const P = L / n;
  const steps = Math.max(8, n * 12);
  let d = "";
  for (let i = 0; i <= steps; i++) {
    const u = (L * i) / steps;
    const v = base + amp * Math.sin((2 * Math.PI * u) / P + phase);
    d += (i === 0 ? "M" : " L") + f(u) + " " + f(v);
  }
  return d;
}

// Each theme gives: defs, the edge band for a length L with n repeats,
// and one corner (top-left, outer corner at 0,0) that is mirrored round.
type ThemeArt = {
  defs: (c: Ctx) => string;
  edge: (c: Ctx, L: number, n: number) => string;
  corner: (c: Ctx) => string;
  /** Preferred motif length along an edge, in master units. */
  period: (c: Ctx) => number;
};

// ── Botanical: a leafy vine all the way round (or a laurel garland) ───
const botanical: ThemeArt = {
  period: (c) => (c.style === 0 ? 76 : 60),
  defs: (c) =>
    `<linearGradient id="${c.pre}leaf" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c.p.mid}"/><stop offset="1" stop-color="${c.p.deep}"/></linearGradient>`,
  edge: (c, L, n) => {
    const P = L / n;
    const { p } = c;
    const out: string[] = [];
    if (c.style === 0) {
      // Vine: a gently waving stem with leaves on alternate sides.
      const base = 40;
      const amp = 6;
      out.push(`<path d="${wavePath(L, n, base, amp)}" stroke="${p.deep}" stroke-width="2" fill="none" stroke-linecap="round" opacity="0.75"/>`);
      for (let k = 0; k < n; k++) {
        const u0 = k * P;
        // Outward leaf on the crest, inward leaf in the trough.
        const ua = u0 + P * 0.25;
        const ub = u0 + P * 0.75;
        out.push(leaf(ua, base + amp, -38, 25, 8.5, `url(#${c.pre}leaf)`, p.paper, 0.88));
        out.push(leaf(ub, base - amp, 38, 25, 8.5, `url(#${c.pre}leaf)`, p.paper, 0.88));
        // A pair of small buds on a twig between them.
        const ut = u0 + P * 0.5;
        out.push(`<path d="M${f(ut)} ${f(base)} Q ${f(ut + 4)} ${f(base + 9)}, ${f(ut + 10)} ${f(base + 13)}" stroke="${p.deep}" stroke-width="1.1" fill="none" opacity="0.6"/>`);
        out.push(`<circle cx="${f(ut + 11)}" cy="${f(base + 14)}" r="2.8" fill="${p.mid}" opacity="0.8"/>`);
      }
    } else {
      // Laurel: a straight stem with leaves sweeping one way, as on a
      // wreath, and a hairline inside it.
      const base = 36;
      out.push(`<path d="M0 ${base} L${f(L)} ${base}" stroke="${p.deep}" stroke-width="1.4" opacity="0.7"/>`);
      out.push(`<path d="M0 70 L${f(L)} 70" stroke="${p.mid}" stroke-width="0.8" opacity="0.45"/>`);
      for (let k = 0; k < n; k++) {
        const u0 = k * P;
        for (const t of [0.18, 0.58]) {
          const u = u0 + P * t;
          out.push(leaf(u, base, -150, 22, 7, `url(#${c.pre}leaf)`, p.paper, 0.85));
          out.push(leaf(u + P * 0.1, base, 150, 22, 7, `url(#${c.pre}leaf)`, p.paper, 0.85));
        }
        out.push(`<circle cx="${f(u0 + P * 0.92)}" cy="70" r="1.6" fill="${p.mid}" opacity="0.6"/>`);
      }
    }
    return out.join("");
  },
  corner: (c) => {
    const { p } = c;
    const out: string[] = [];
    if (c.style === 0) {
      // The stem rounds the corner and curls; a spray of leaves and
      // berries sits on the bend.
      const r = BAND - 40;
      out.push(`<path d="M${BAND} 40 A ${r} ${r} 0 0 0 40 ${BAND}" stroke="${p.deep}" stroke-width="2" fill="none" stroke-linecap="round" opacity="0.75"/>`);
      out.push(`<path d="M58 58 C 44 44, 30 40, 24 30 C 19 22, 26 14, 33 19 C 38 23, 33 29, 29 26" stroke="${p.deep}" stroke-width="1.4" fill="none" stroke-linecap="round" opacity="0.7"/>`);
      out.push(leaf(84, 44, -150, 24, 8.5, `url(#${c.pre}leaf)`, p.paper, 0.9));
      out.push(leaf(44, 84, -120, 24, 8.5, `url(#${c.pre}leaf)`, p.paper, 0.9));
      out.push(leaf(58, 58, -135, 30, 10, `url(#${c.pre}leaf)`, p.paper, 0.92));
      out.push(leaf(66, 50, -95, 20, 7, `url(#${c.pre}leaf)`, p.paper, 0.8));
      out.push(leaf(50, 66, -175, 20, 7, `url(#${c.pre}leaf)`, p.paper, 0.8));
      out.push(`<circle cx="72" cy="70" r="4" fill="${p.mid}" opacity="0.85"/><circle cx="79" cy="74" r="3" fill="${p.deep}" opacity="0.65"/><circle cx="70" cy="79" r="2.6" fill="${p.mid}" opacity="0.7"/>`);
    } else {
      // Laurel: the two stems meet in a small wreath knot.
      out.push(`<path d="M${BAND} 36 L52 36 Q 36 36, 36 52 L36 ${BAND}" stroke="${p.deep}" stroke-width="1.4" fill="none" opacity="0.7"/>`);
      out.push(`<path d="M${BAND} 70 L76 70 Q 70 70, 70 76 L70 ${BAND}" stroke="${p.mid}" stroke-width="0.8" fill="none" opacity="0.45"/>`);
      out.push(`<circle cx="40" cy="40" r="15" fill="${p.soft}" opacity="0.8"/>`);
      for (let i = 0; i < 8; i++) {
        const a = (i * 45 * Math.PI) / 180;
        out.push(leaf(40 + Math.cos(a) * 8, 40 + Math.sin(a) * 8, i * 45 + 20, 17, 5.5, `url(#${c.pre}leaf)`, p.paper, 0.85));
      }
      out.push(`<circle cx="40" cy="40" r="4" fill="${p.deep}" opacity="0.8"/>`);
    }
    return out.join("");
  },
};

// ── Deco: stepped double frame with fans and diamonds ────────────────
const deco: ThemeArt = {
  period: (c) => (c.style === 0 ? 76 : 96),
  defs: (c) =>
    `<linearGradient id="${c.pre}gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c.p.mid}"/><stop offset="1" stop-color="${c.p.deep}"/></linearGradient>`,
  edge: (c, L, n) => {
    const P = L / n;
    const { p } = c;
    const out: string[] = [];
    out.push(`<path d="M0 30 L${f(L)} 30" stroke="${p.mid}" stroke-width="2.4" opacity="0.9"/>`);
    out.push(`<path d="M0 44 L${f(L)} 44" stroke="${p.mid}" stroke-width="1.1" opacity="0.65"/>`);
    for (let k = 0; k < n; k++) {
      const cx = k * P + P / 2;
      if (c.style === 0) {
        // A tiny diamond riding the gap between the rules.
        out.push(`<path d="M${f(cx)} 31 L${f(cx + 6)} 37 L${f(cx)} 43 L${f(cx - 6)} 37 Z" fill="url(#${c.pre}gold)" opacity="0.9"/>`);
        out.push(`<path d="M${f(cx - P / 2 + 3)} 52 L${f(cx + P / 2 - 3)} 52" stroke="${p.mid}" stroke-width="0.6" opacity="0.35" stroke-dasharray="2 4"/>`);
      } else {
        // Small sunrise fans hanging off the inner rule.
        for (let ring = 0; ring < 3; ring++) {
          const r = 16 - ring * 5;
          out.push(`<path d="M${f(cx - r)} 44 A ${r} ${r} 0 0 0 ${f(cx + r)} 44" stroke="${p.mid}" stroke-width="${ring === 0 ? 1.2 : 0.9}" fill="none" opacity="${(0.8 - ring * 0.15).toFixed(2)}"/>`);
        }
        out.push(`<path d="M${f(cx - 4)} 44 A 4 4 0 0 0 ${f(cx + 4)} 44 Z" fill="url(#${c.pre}gold)"/>`);
      }
    }
    return out.join("");
  },
  corner: (c) => {
    const { p } = c;
    const out: string[] = [];
    // Stepped corners on both rules.
    out.push(`<path d="M${BAND} 30 L54 30 L54 54 L30 54 L30 ${BAND}" stroke="${p.mid}" stroke-width="2.4" fill="none" opacity="0.9"/>`);
    out.push(`<path d="M${BAND} 44 L68 44 L68 68 L44 68 L44 ${BAND}" stroke="${p.mid}" stroke-width="1.1" fill="none" opacity="0.65"/>`);
    // Quarter fan in the corner pocket.
    for (let k = 0; k < 4; k++) {
      const r = 20 - k * 4.5;
      out.push(`<path d="M${f(30 + r)} 30 A ${f(r)} ${f(r)} 0 0 1 30 ${f(30 + r)}" stroke="${p.mid}" stroke-width="1" fill="none" opacity="${(0.8 - k * 0.14).toFixed(2)}" transform="translate(-14 -14)"/>`);
    }
    out.push(`<path d="M8 8 L24 8 L8 24 Z" fill="url(#${c.pre}gold)" opacity="0.9"/>`);
    out.push(`<path d="M61 55 L67 61 L61 67 L55 61 Z" fill="${p.paper}" stroke="${p.mid}" stroke-width="1.2"/><circle cx="61" cy="61" r="2.2" fill="${p.deep}"/>`);
    return out.join("");
  },
};

// ── Quill: calligraphic rules, ink dots and a feather in each corner ──
function feather(x: number, y: number, deg: number, len: number, c: Ctx, op = 0.85) {
  const { p } = c;
  const out = [`<g transform="translate(${f(x)} ${f(y)}) rotate(${f(deg)})" opacity="${op}">`];
  out.push(
    `<path d="M${f(len * 0.16)} 0 C ${f(len * 0.5)} ${f(-len * 0.15)}, ${f(len * 0.9)} ${f(-len * 0.13)}, ${f(len * 1.02)} 0 C ${f(len * 0.9)} ${f(len * 0.11)}, ${f(len * 0.5)} ${f(len * 0.12)}, ${f(len * 0.16)} 0 Z" fill="${p.soft}"/>`,
  );
  const n = 22;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const sx = len * (0.2 + 0.8 * t);
    const reach = len * 0.14 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.05)), 0.8);
    if (reach < 1.5) continue;
    for (const side of [1, -1]) {
      const r = reach * (side > 0 ? 1 : 0.8);
      out.push(`<path d="M${f(sx)} 0 Q ${f(sx + r * 0.35)} ${f(side * r * 0.55)}, ${f(sx + r * 0.75)} ${f(side * r)}" stroke="url(#${c.pre}vane)" stroke-width="1.1" fill="none" stroke-linecap="round"/>`);
    }
  }
  out.push(`<path d="M0 0 L${f(len * 1.04)} 0" stroke="${p.deep}" stroke-width="1.8" stroke-linecap="round"/>`);
  out.push(`<path d="M-9 0 L0 -2.5 L0 2.5 Z" fill="${p.deep}"/>`);
  out.push("</g>");
  return out.join("");
}

const quill: ThemeArt = {
  period: (c) => (c.style === 0 ? 76 : 40),
  defs: (c) =>
    `<linearGradient id="${c.pre}vane" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${c.p.deep}" stop-opacity="0.9"/><stop offset="1" stop-color="${c.p.mid}" stop-opacity="0.55"/></linearGradient>`,
  edge: (c, L, n) => {
    const P = L / n;
    const { p } = c;
    const out: string[] = [];
    if (c.style === 0) {
      // A thick-and-thin pen rule with an ink dot between swells.
      out.push(`<path d="M0 34 L${f(L)} 34" stroke="${p.deep}" stroke-width="1.6" opacity="0.8"/>`);
      out.push(`<path d="${wavePath(L, n, 42, 2.4)}" stroke="${p.mid}" stroke-width="0.9" fill="none" opacity="0.7"/>`);
      for (let k = 0; k < n; k++) {
        out.push(`<circle cx="${f(k * P + P / 2)}" cy="54" r="1.8" fill="${p.deep}" opacity="0.55"/>`);
      }
    } else {
      // Stitched: a dashed thread between two hairlines.
      out.push(`<path d="M0 30 L${f(L)} 30" stroke="${p.mid}" stroke-width="0.8" opacity="0.6"/>`);
      out.push(`<path d="M0 48 L${f(L)} 48" stroke="${p.mid}" stroke-width="0.8" opacity="0.6"/>`);
      for (let k = 0; k < n; k++) {
        const u = k * P;
        out.push(`<path d="M${f(u + P * 0.2)} 39 L${f(u + P * 0.8)} 39" stroke="${p.deep}" stroke-width="1.8" stroke-linecap="round" opacity="0.75"/>`);
      }
    }
    return out.join("");
  },
  corner: (c) => {
    const { p } = c;
    const out: string[] = [];
    if (c.style === 0) {
      out.push(`<path d="M${BAND} 34 L56 34 Q 34 34, 34 56 L34 ${BAND}" stroke="${p.deep}" stroke-width="1.6" fill="none" opacity="0.8"/>`);
      out.push(`<path d="M${BAND} 42 L62 42 Q 42 42, 42 62 L42 ${BAND}" stroke="${p.mid}" stroke-width="0.9" fill="none" opacity="0.7"/>`);
    } else {
      out.push(`<path d="M${BAND} 30 L30 30 L30 ${BAND}" stroke="${p.mid}" stroke-width="0.8" fill="none" opacity="0.6"/>`);
      out.push(`<path d="M${BAND} 48 L48 48 L48 ${BAND}" stroke="${p.mid}" stroke-width="0.8" fill="none" opacity="0.6"/>`);
      out.push(`<path d="M${BAND - 8} 39 L39 39 L39 ${BAND - 8}" stroke="${p.deep}" stroke-width="1.8" stroke-linecap="round" fill="none" opacity="0.75" stroke-dasharray="20 10"/>`);
    }
    // A feather laid across the corner, nib toward the page.
    out.push(feather(84, 84, -135, 86, c, 0.9));
    out.push(`<circle cx="90" cy="90" r="3" fill="${p.deep}" opacity="0.7"/><circle cx="97" cy="86" r="1.8" fill="${p.deep}" opacity="0.5"/>`);
    return out.join("");
  },
};

// ── Ribbon: a silk ribbon running round the page, twisting as it goes ─
function ribbonBand(L: number, n: number, base: number, width: number, fill: string) {
  const P = L / n;
  const steps = Math.max(16, n * 16);
  const top: string[] = [];
  const bot: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const u = (L * i) / steps;
    const ph = (Math.PI * u) / P;
    const w = width * (0.45 + 0.55 * Math.abs(Math.cos(ph)));
    const v = base + 3 * Math.sin(2 * ph);
    top.push(`${f(u)} ${f(v - w / 2)}`);
    bot.push(`${f(u)} ${f(v + w / 2)}`);
  }
  return `<path d="M${top.join(" L")} L${bot.reverse().join(" L")} Z" fill="${fill}" opacity="0.9"/>`;
}

const ribbon: ThemeArt = {
  period: (c) => (c.style === 0 ? 110 : 80),
  defs: (c) => {
    const wide = c.style === 0;
    const base = wide ? 40 : 36;
    const w = wide ? 20 : 12;
    const stops = `<stop offset="0" stop-color="${c.p.deep}"/><stop offset="0.45" stop-color="${c.p.mid}"/><stop offset="0.62" stop-color="${c.p.soft}"/><stop offset="1" stop-color="${c.p.mid}"/>`;
    // Shading runs ACROSS the ribbon: down for the horizontal arm (and
    // every edge, drawn in band space), sideways for the corner's
    // vertical arm.
    return (
      `<linearGradient id="${c.pre}silk" gradientUnits="userSpaceOnUse" x1="0" y1="${base - w / 2 - 3}" x2="0" y2="${base + w / 2 + 3}">${stops}</linearGradient>` +
      `<linearGradient id="${c.pre}silkv" gradientUnits="userSpaceOnUse" x1="${base - w / 2 - 3}" y1="0" x2="${base + w / 2 + 3}" y2="0">${stops}</linearGradient>` +
      `<radialGradient id="${c.pre}knot" cx="50%" cy="40%" r="60%"><stop offset="0" stop-color="${c.p.mid}"/><stop offset="1" stop-color="${c.p.deep}"/></radialGradient>`
    );
  },
  edge: (c, L, n) => {
    const { p } = c;
    const wide = c.style === 0;
    return (
      ribbonBand(L, n, wide ? 40 : 36, wide ? 20 : 12, `url(#${c.pre}silk)`) +
      `<path d="M0 ${wide ? 66 : 56} L${f(L)} ${wide ? 66 : 56}" stroke="${p.mid}" stroke-width="0.8" opacity="0.45"/>`
    );
  },
  corner: (c) => {
    const { p } = c;
    const wide = c.style === 0;
    const b = wide ? 40 : 36;
    const h = (wide ? 20 : 12) / 2;
    const hair = wide ? 66 : 56;
    const out: string[] = [];
    // The ribbon turns the corner with a mitred fold.
    out.push(`<path d="M${b - h} ${b - h} L${BAND} ${b - h} L${BAND} ${b + h} L${b + h} ${b + h} Z" fill="url(#${c.pre}silk)" opacity="0.9"/>`);
    out.push(`<path d="M${b - h} ${b - h} L${b + h} ${b + h} L${b + h} ${BAND} L${b - h} ${BAND} Z" fill="url(#${c.pre}silkv)" opacity="0.9"/>`);
    out.push(`<path d="M${b - h} ${b - h} L${b + h} ${b + h}" stroke="${p.deep}" stroke-width="0.9" opacity="0.55"/>`);
    out.push(`<path d="M${BAND} ${hair} L${hair} ${hair} L${hair} ${BAND}" stroke="${p.mid}" stroke-width="0.8" fill="none" opacity="0.45"/>`);
    // A pinned rosette where it folds.
    const cx = b - h - 6;
    const cy = b - h - 6;
    for (let i = 0; i < 6; i++) {
      const a = (i * 60 * Math.PI) / 180;
      out.push(`<circle cx="${f(cx + Math.cos(a) * 6)}" cy="${f(cy + Math.sin(a) * 6)}" r="4.6" fill="${p.soft}" stroke="${p.mid}" stroke-width="0.8"/>`);
    }
    out.push(`<circle cx="${f(cx)}" cy="${f(cy)}" r="4.4" fill="url(#${c.pre}knot)"/>`);
    return out.join("");
  },
};

// ── Swoosh: layered waves washing round the page ─────────────────────
// [outer edge, inner edge, swell, opacity, gradient]
const SWOOSH_LAYERS: [number, number, number, number, "a" | "b"][] = [
  [10, 22, 5, 0.8, "b"],
  [26, 38, 6, 0.55, "a"],
  [42, 47, 4, 0.4, "a"],
];
const swoosh: ThemeArt = {
  period: (c) => (c.style === 0 ? 150 : 100),
  defs: (c) => {
    // Shading depends only on depth into the band, so the corner
    // (radial, centred on the inner corner) matches the edges exactly.
    const a = `<stop offset="0" stop-color="${c.p.mid}"/><stop offset="1" stop-color="${c.p.soft}"/>`;
    const b = `<stop offset="0" stop-color="${c.p.deep}"/><stop offset="1" stop-color="${c.p.mid}"/>`;
    const ra = `<stop offset="0.5" stop-color="${c.p.soft}"/><stop offset="1" stop-color="${c.p.mid}"/>`;
    const rb = `<stop offset="0.5" stop-color="${c.p.mid}"/><stop offset="1" stop-color="${c.p.deep}"/>`;
    return (
      `<linearGradient id="${c.pre}wa" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="${BAND / 2}">${a}</linearGradient>` +
      `<linearGradient id="${c.pre}wb" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="${BAND / 2}">${b}</linearGradient>` +
      `<radialGradient id="${c.pre}ra" gradientUnits="userSpaceOnUse" cx="${BAND}" cy="${BAND}" r="${BAND}">${ra}</radialGradient>` +
      `<radialGradient id="${c.pre}rb" gradientUnits="userSpaceOnUse" cx="${BAND}" cy="${BAND}" r="${BAND}">${rb}</radialGradient>`
    );
  },
  edge: (c, L, n) => {
    const { p } = c;
    const out: string[] = [];
    if (c.style === 0) {
      // Three silk waves floating along the edge; each is the space
      // between two curves that swell against each other.
      for (const [a, b, amp, op, fill] of SWOOSH_LAYERS) {
        const top = wavePath(L, n, a, amp);
        const bot = wavePath(L, n, b, amp * 0.5, Math.PI);
        const back = bot.replace(/^M/, "").split(" L").reverse().join(" L");
        out.push(`<path d="${top} L${back} Z" fill="${fill === "a" ? `url(#${c.pre}wa)` : `url(#${c.pre}wb)`}" opacity="${op}"/>`);
      }
      out.push(`<path d="${wavePath(L, n, 52, 4)}" stroke="${p.deep}" stroke-width="0.9" fill="none" opacity="0.4"/>`);
    } else {
      // Two lines braiding along the edge.
      out.push(`<path d="${wavePath(L, n, 38, 9)}" stroke="${p.mid}" stroke-width="2.2" fill="none" opacity="0.8"/>`);
      out.push(`<path d="${wavePath(L, n, 38, 9, Math.PI)}" stroke="${p.deep}" stroke-width="1.2" fill="none" opacity="0.6"/>`);
      out.push(`<path d="M0 16 L${f(L)} 16" stroke="${p.soft}" stroke-width="10" opacity="0.8"/>`);
    }
    return out.join("");
  },
  corner: (c) => {
    const { p } = c;
    const out: string[] = [];
    if (c.style === 0) {
      // The waves sweep round the corner as quarter rings.
      const ring = (a: number, b: number) => {
        const ra = BAND - a;
        const rb = BAND - b;
        return `M${BAND} ${a} A ${ra} ${ra} 0 0 0 ${a} ${BAND} L${b} ${BAND} A ${rb} ${rb} 0 0 1 ${BAND} ${b} Z`;
      };
      for (const [a, b, , op, fill] of SWOOSH_LAYERS) {
        out.push(`<path d="${ring(a, b)}" fill="${fill === "a" ? `url(#${c.pre}ra)` : `url(#${c.pre}rb)`}" opacity="${op}"/>`);
      }
      out.push(`<path d="M${BAND} 52 A ${BAND - 52} ${BAND - 52} 0 0 0 52 ${BAND}" stroke="${p.deep}" stroke-width="0.9" fill="none" opacity="0.4"/>`);
      out.push(`<circle cx="22" cy="22" r="6" fill="${p.mid}" opacity="0.55"/><circle cx="34" cy="14" r="2.6" fill="${p.deep}" opacity="0.45"/><circle cx="14" cy="34" r="2.6" fill="${p.deep}" opacity="0.45"/>`);
    } else {
      out.push(`<path d="M0 16 L${BAND} 16 M16 16 L16 ${BAND}" stroke="${p.soft}" stroke-width="10" opacity="0.8"/>`);
      const r = BAND - 38;
      out.push(`<path d="M${BAND} 38 A ${r} ${r} 0 0 0 38 ${BAND}" stroke="${p.mid}" stroke-width="2.2" fill="none" opacity="0.8"/>`);
      out.push(`<path d="M${BAND} 38 A ${r} ${r} 0 0 0 38 ${BAND}" stroke="${p.deep}" stroke-width="1.2" fill="none" opacity="0.6"/>`);
      out.push(`<circle cx="46" cy="46" r="7" fill="none" stroke="${p.mid}" stroke-width="1.6" opacity="0.8"/><circle cx="46" cy="46" r="2.4" fill="${p.deep}" opacity="0.7"/>`);
    }
    return out.join("");
  },
};

const ART: Record<StationeryTheme, ThemeArt> = { botanical, deco, quill, ribbon, swoosh };

export type StationeryOptions = {
  /** Output width / height (any units the consumer likes). */
  width?: number;
  height?: number;
  /**
   * Depth of the band in OUTPUT units. Defaults to the master
   * proportion (BAND / 816 of the width), so small tiles look like
   * shrunken pages and a printed page matches the editor.
   */
  band?: number;
  /** Leave the inside of the sheet transparent (paper colour off). */
  transparentInside?: boolean;
};

/**
 * Full SVG for a paper at any size. With no options this is the
 * 816 x 1056 master that the editor slices for border-image.
 */
export function stationerySvg(id: string, opts: StationeryOptions = {}): string {
  const parsed = parseStationeryId(id);
  const width = opts.width ?? STATIONERY_W;
  const height = opts.height ?? STATIONERY_H;
  const band = opts.band ?? (width * BAND) / STATIONERY_W;
  if (!parsed) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${f(width)}" height="${f(height)}" viewBox="0 0 ${f(width)} ${f(height)}"><rect width="100%" height="100%" fill="#FFFFFF"/></svg>`;
  }
  const art = ART[parsed.theme];
  const p = stationeryPalette(id);
  const c: Ctx = { p, pre: `st${parsed.theme.slice(0, 3)}${parsed.variant}`, style: (parsed.variant - 1) % 2 };
  // Draw in band space: the band is always BAND units deep, the page is
  // scaled so it maps to `band` output units.
  const s = band / BAND;
  const W = width / s;
  const H = height / s;
  const Lx = Math.max(1, W - 2 * BAND);
  const Ly = Math.max(1, H - 2 * BAND);
  const per = art.period(c);
  const nx = Math.max(1, Math.round(Lx / per));
  const ny = Math.max(1, Math.round(Ly / per));
  const topEdge = art.edge(c, Lx, nx);
  const sideEdge = art.edge(c, Ly, ny);
  const corner = art.corner(c);
  const clipX = `<clipPath id="${c.pre}cx"><rect x="0" y="-2" width="${f(Lx)}" height="${BAND + 2}"/></clipPath>`;
  const clipY = `<clipPath id="${c.pre}cy"><rect x="0" y="-2" width="${f(Ly)}" height="${BAND + 2}"/></clipPath>`;
  const clipC = `<clipPath id="${c.pre}cc"><rect x="-2" y="-2" width="${BAND + 2}" height="${BAND + 2}"/></clipPath>`;
  const edgeX = `<g clip-path="url(#${c.pre}cx)">${topEdge}</g>`;
  const edgeY = `<g clip-path="url(#${c.pre}cy)">${sideEdge}</g>`;
  const cornerG = `<g clip-path="url(#${c.pre}cc)">${corner}</g>`;
  const body = [
    opts.transparentInside ? "" : `<rect x="0" y="0" width="${f(W)}" height="${f(H)}" fill="${p.paper}"/>`,
    // Edges, clockwise: top, right, bottom, left.
    `<g transform="translate(${BAND} 0)">${edgeX}</g>`,
    `<g transform="translate(${f(W)} ${BAND}) rotate(90)">${edgeY}</g>`,
    `<g transform="translate(${f(W - BAND)} ${f(H)}) rotate(180)">${edgeX}</g>`,
    `<g transform="translate(0 ${f(H - BAND)}) rotate(270)">${edgeY}</g>`,
    // Corners: top-left drawn once, turned for the other three.
    cornerG,
    `<g transform="translate(${f(W)} 0) rotate(90)">${cornerG}</g>`,
    `<g transform="translate(${f(W)} ${f(H)}) rotate(180)">${cornerG}</g>`,
    `<g transform="translate(0 ${f(H)}) rotate(270)">${cornerG}</g>`,
  ].join("");
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${f(width)}" height="${f(height)}" viewBox="0 0 ${f(W)} ${f(H)}" preserveAspectRatio="none">` +
    `<defs>${art.defs(c)}${clipX}${clipY}${clipC}</defs>${body}</svg>`
  );
}

/** The master SVG as a CSS url(...) value, for border-image. */
export function stationeryCssUrl(id: string): string {
  const svg = stationerySvg(id, { transparentInside: true });
  return `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}")`;
}

// ---------------------------------------------------------------------
// Where the document keeps its paper.

const MARKER_RE = /<div[^>]*class="[^"]*\bmee-stationery\b[^"]*"[^>]*>[\s\S]*?<\/div>/gi;
const ID_RE = /data-mee-paper="([^"]+)"/i;

export function stationeryMarker(id: string): string {
  const safe = id.replace(/[^a-z0-9_]/gi, "");
  return `<div class="mee-stationery" data-mee-paper="${safe}" contenteditable="false" style="display:none"></div>`;
}

/** The paper a document is written on, or null for plain paper. */
export function readStationery(html: string | null | undefined): string | null {
  if (!html || html.indexOf("mee-stationery") === -1) return null;
  MARKER_RE.lastIndex = 0;
  const m = MARKER_RE.exec(html);
  if (!m) return null;
  const id = ID_RE.exec(m[0])?.[1] ?? null;
  return isStationeryId(id) ? id : null;
}

/** Puts exactly one marker for `id` at the top (or removes it for null). */
export function withStationery(html: string, id: string | null): string {
  const clean = (html || "").replace(MARKER_RE, "");
  return id && isStationeryId(id) ? stationeryMarker(id) + clean : clean;
}

/** Removes the marker (for formats that cannot carry a frame). */
export function stripStationery(html: string): string {
  return (html || "").replace(MARKER_RE, "");
}
