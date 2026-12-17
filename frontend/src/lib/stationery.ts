// Stationery: the monogram papers as the document's own sheet.
//
// A paper is not a picture above the writing. It is the background of
// every page: the writer types on it, every page of the document gets
// it, and it travels with the document into save, reopen and export.
//
// The artwork is the original Botanical / Deco / Quill / Ribbon / Swoosh
// design (ported from backend/paper_art.py). One generator draws it at
// any page size, so the same art is used by
//   • the Drive / Fonts previews (react-native-svg),
//   • the editor, which draws it behind each page sheet,
//   • PDF / HTML export, one exact-size picture per printed page.
//
// The document remembers its paper with one hidden element at the top of
// its HTML:  <div class="mee-stationery" data-mee-paper="monogram_deco_v3">

export const STATIONERY_W = 816; // letter at 96 dpi, the master size
export const STATIONERY_H = 1056;
/** Where text may go on the master page: the art keeps to the margins. */
export const TEXT_INSET = { x: 96, top: 134, bottom: 130 };

type Palette = { name: string; paper: string; deep: string; mid: string; soft: string };

// Same colour stories as backend/paper_art.py so names and swatches match.
const PALETTES: Palette[] = [
  { name: "Ivory & Gold", paper: "#FFFDF8", deep: "#7A5C3E", mid: "#B8925A", soft: "#EFE3CC" },
  { name: "Sage", paper: "#FAFCF7", deep: "#46634A", mid: "#7F9B78", soft: "#DCE8D6" },
  { name: "Lagoon", paper: "#F7FBFA", deep: "#1F5E5B", mid: "#3F8A84", soft: "#D3E8E4" },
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
// The artwork: the original Botanical, Deco, Quill, Ribbon and Swoosh
// papers (a straight port of backend/paper_art.py, the designs derek
// picked), drawn on a page 816 wide and as tall as the sheet needs.
// Things drawn near the bottom of the original letter page stay pinned
// to the bottom, so a taller or shorter sheet keeps the same look.

const W = STATIONERY_W;
const f = (x: number) => {
  const r = Math.round(x * 10) / 10;
  return Object.is(r, -0) ? "0" : String(r);
};

type Pt = [number, number];
type Art = { p: Palette; H: number; Y: (y: number) => number };

function bez(p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number): [number, number, number] {
  const u = 1 - t;
  const x = u ** 3 * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t ** 3 * p3[0];
  const y = u ** 3 * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t ** 3 * p3[1];
  const dx = 3 * u * u * (p1[0] - p0[0]) + 6 * u * t * (p2[0] - p1[0]) + 3 * t * t * (p3[0] - p2[0]);
  const dy = 3 * u * u * (p1[1] - p0[1]) + 6 * u * t * (p2[1] - p1[1]) + 3 * t * t * (p3[1] - p2[1]);
  return [x, y, (Math.atan2(dy, dx) * 180) / Math.PI];
}

function leaf(x: number, y: number, angle: number, length: number, width: number, fill: string, vein: string, opacity: string) {
  const l = length;
  const w = width;
  const d = `M0 0 C ${f(l * 0.3)} ${f(-w)}, ${f(l * 0.75)} ${f(-w * 0.9)}, ${f(l)} 0 C ${f(l * 0.75)} ${f(w * 0.9)}, ${f(l * 0.3)} ${f(w)}, 0 0 Z`;
  return (
    `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(angle)})" opacity="${opacity}">` +
    `<path d="${d}" fill="${fill}"/>` +
    `<path d="M0 0 Q ${f(l * 0.5)} ${f(-w * 0.12)}, ${f(l * 0.92)} 0" stroke="${vein}" stroke-width="1.1" fill="none" opacity="0.55"/>` +
    `</g>`
  );
}

function defs(p: Palette, extra = "") {
  return (
    "<defs>" +
    `<radialGradient id="vg" cx="50%" cy="45%" r="75%"><stop offset="0.7" stop-color="${p.paper}" stop-opacity="0"/><stop offset="1" stop-color="${p.soft}" stop-opacity="0.55"/></radialGradient>` +
    `<linearGradient id="leaf" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${p.mid}"/><stop offset="1" stop-color="${p.deep}"/></linearGradient>` +
    `${extra}</defs>`
  );
}

function sheet(a: Art) {
  return `<rect x="0" y="0" width="${W}" height="${f(a.H)}" fill="${a.p.paper}"/><rect x="0" y="0" width="${W}" height="${f(a.H)}" fill="url(#vg)"/>`;
}

// ── Botanical ──
function branch(a: Art, P0: Pt, P1: Pt, P2: Pt, P3: Pt, leaves = 16, size = 34, berries = true, seed = 0) {
  const { p, Y } = a;
  const p0: Pt = [P0[0], Y(P0[1])];
  const p1: Pt = [P1[0], Y(P1[1])];
  const p2: Pt = [P2[0], Y(P2[1])];
  const p3: Pt = [P3[0], Y(P3[1])];
  const out = [
    `<path d="M${f(p0[0])} ${f(p0[1])} C ${f(p1[0])} ${f(p1[1])}, ${f(p2[0])} ${f(p2[1])}, ${f(p3[0])} ${f(p3[1])}" stroke="${p.deep}" stroke-width="2.4" fill="none" stroke-linecap="round" opacity="0.7"/>`,
  ];
  for (let i = 0; i < leaves; i++) {
    const t = 0.06 + (0.9 * i) / Math.max(1, leaves - 1);
    const [x, y, ang] = bez(p0, p1, p2, p3, t);
    const side = (i + seed) % 2 === 0 ? 1 : -1;
    const taper = 0.55 + 0.45 * Math.sin(Math.PI * Math.min(1, t * 1.1));
    const ln = size * taper;
    out.push(leaf(x, y, ang + side * 48, ln, ln * 0.34, "url(#leaf)", p.paper, i % 3 ? "0.82" : "0.62"));
  }
  if (berries) {
    for (let i = 0; i < leaves; i += 4) {
      const t = 0.12 + (0.85 * i) / Math.max(1, leaves - 1);
      const [x, y, ang] = bez(p0, p1, p2, p3, t);
      const r = ((i % 8 ? ang - 90 : ang + 90) * Math.PI) / 180;
      const bx = x + Math.cos(r) * 16;
      const by = y + Math.sin(r) * 16;
      out.push(`<circle cx="${f(bx)}" cy="${f(by)}" r="4.2" fill="${p.mid}" opacity="0.85"/>`);
      out.push(`<circle cx="${f(bx + 7)}" cy="${f(by + 3)}" r="3.2" fill="${p.deep}" opacity="0.6"/>`);
    }
  }
  return out.join("");
}

function botanical(variant: number, a: Art) {
  const layout = (variant - 1) % 4;
  const parts: string[] = [];
  if (layout === 0) {
    parts.push(branch(a, [-10, 230], [40, 120], [140, 40], [360, 30], 15, 36));
    parts.push(branch(a, [826, 820], [770, 940], [660, 1020], [440, 1030], 15, 36, true, 1));
  } else if (layout === 1) {
    parts.push(branch(a, [40, 980], [20, 700], [20, 380], [60, 60], 22, 24));
    parts.push(branch(a, [776, 60], [800, 380], [800, 700], [760, 990], 22, 24, true, 1));
    parts.push(branch(a, [120, 36], [300, 10], [520, 10], [700, 40], 12, 22, false));
    parts.push(branch(a, [700, 1022], [520, 1046], [300, 1046], [120, 1020], 12, 22, false, 1));
  } else if (layout === 2) {
    parts.push(branch(a, [790, 1060], [720, 760], [820, 360], [744, 40], 26, 40));
    parts.push(branch(a, [760, 640], [700, 600], [680, 520], [700, 450], 6, 26, false));
  } else {
    parts.push(branch(a, [-10, 70], [220, 150], [600, 150], [826, 60], 22, 30));
    parts.push(branch(a, [-10, 1000], [60, 960], [150, 980], [230, 1040], 8, 30, true, 1));
  }
  return defs(a.p) + sheet(a) + parts.join("");
}

// ── Deco ──
function fan(cx: number, cy: number, r: number, rays: number, p: Palette, flip = false, rings = 4) {
  const s = flip ? -1 : 1;
  const out = [`<g transform="translate(${f(cx)} ${f(cy)}) scale(1 ${s})">`];
  for (let k = 0; k < rings; k++) {
    const rr = r - k * (r / (rings + 1.4));
    out.push(`<path d="M${f(-rr)} 0 A ${f(rr)} ${f(rr)} 0 0 1 ${f(rr)} 0" stroke="${p.mid}" stroke-width="${k === 0 ? 2.2 : 1.3}" fill="none" opacity="${(0.9 - k * 0.15).toFixed(2)}"/>`);
  }
  for (let i = 0; i <= rays; i++) {
    const ang = Math.PI + (Math.PI * i) / rays;
    out.push(`<line x1="${f(Math.cos(ang) * r * 0.22)}" y1="${f(Math.sin(ang) * r * 0.22)}" x2="${f(Math.cos(ang) * r * 0.92)}" y2="${f(Math.sin(ang) * r * 0.92)}" stroke="${p.mid}" stroke-width="1.2" opacity="0.6"/>`);
  }
  out.splice(1, 0, `<path d="M${f(-r)} 0 A ${f(r)} ${f(r)} 0 0 1 ${f(r)} 0 Z" fill="${p.soft}" opacity="0.45"/>`);
  out.push(`<path d="M${f(-r * 0.2)} 0 A ${f(r * 0.2)} ${f(r * 0.2)} 0 0 1 ${f(r * 0.2)} 0 Z" fill="url(#gold)" opacity="0.9"/>`);
  out.push("</g>");
  return out.join("");
}

function decoFrame(a: Art, inset: number, step = 22, width = 1.4, opacity = 0.85) {
  const i = inset;
  const s = step;
  const [x0, y0, x1, y1] = [i, i, W - i, a.H - i];
  const d =
    `M${f(x0 + s)} ${f(y0)} L${f(x1 - s)} ${f(y0)} L${f(x1 - s)} ${f(y0 + s)} L${f(x1)} ${f(y0 + s)} L${f(x1)} ${f(y1 - s)} L${f(x1 - s)} ${f(y1 - s)} L${f(x1 - s)} ${f(y1)} ` +
    `L${f(x0 + s)} ${f(y1)} L${f(x0 + s)} ${f(y1 - s)} L${f(x0)} ${f(y1 - s)} L${f(x0)} ${f(y0 + s)} L${f(x0 + s)} ${f(y0 + s)} Z`;
  return `<path d="${d}" stroke="${a.p.mid}" stroke-width="${width}" fill="none" opacity="${opacity}"/>`;
}

function deco(variant: number, a: Art) {
  const { p, H } = a;
  const layout = (variant - 1) % 4;
  const gold = `<linearGradient id="gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.mid}"/><stop offset="1" stop-color="${p.deep}"/></linearGradient>`;
  const parts = [decoFrame(a, 30, 24, 2.4), decoFrame(a, 44, 18, 1.1, 0.65)];
  if (layout === 0 || layout === 2) {
    parts.push(fan(W / 2, 128, 118, 20, p));
    parts.push(fan(W / 2, H - 128, 118, 20, p, true));
  }
  if (layout === 1 || layout === 2) {
    for (const [cx, cy, sx, sy] of [
      [42, 42, 1, 1],
      [W - 42, 42, -1, 1],
      [42, H - 42, 1, -1],
      [W - 42, H - 42, -1, -1],
    ]) {
      parts.push(`<g transform="translate(${f(cx)} ${f(cy)}) scale(${sx} ${sy})">`);
      for (let k = 0; k < 5; k++) {
        const rr = 30 + k * 16;
        parts.push(`<path d="M${rr} 0 A ${rr} ${rr} 0 0 1 0 ${rr}" stroke="${p.mid}" stroke-width="1" fill="none" opacity="${(0.75 - k * 0.11).toFixed(2)}"/>`);
      }
      parts.push(`<path d="M0 0 L22 0 L0 22 Z" fill="url(#gold)" opacity="0.9"/></g>`);
    }
  }
  if (layout === 3) {
    parts.push(fan(W / 2, 130, 110, 24, p));
    [70, 110, 150, 110, 70].forEach((h, k) => {
      const x = W / 2 - 150 + k * 60;
      parts.push(`<rect x="${f(x + 12)}" y="${f(H - 42 - h)}" width="36" height="${h}" fill="none" stroke="${p.mid}" stroke-width="1" opacity="0.7"/>`);
      parts.push(`<line x1="${f(x + 30)}" y1="${f(H - 42 - h + 10)}" x2="${f(x + 30)}" y2="${f(H - 52)}" stroke="${p.mid}" stroke-width="0.8" opacity="0.5"/>`);
    });
  }
  for (const [cx, cy] of [
    [30, H / 2],
    [W - 30, H / 2],
    [W / 2, 30],
    [W / 2, H - 30],
  ]) {
    parts.push(`<path d="M${f(cx)} ${f(cy - 9)} L${f(cx + 9)} ${f(cy)} L${f(cx)} ${f(cy + 9)} L${f(cx - 9)} ${f(cy)} Z" fill="${p.paper}" stroke="${p.mid}" stroke-width="1.2"/>`);
    parts.push(`<circle cx="${f(cx)}" cy="${f(cy)}" r="2.6" fill="${p.deep}"/>`);
  }
  return defs(p, gold) + sheet(a) + parts.join("");
}

// ── Quill ──
function feather(x: number, y: number, angle: number, length: number, p: Palette, opacity = 0.85) {
  const out = [`<g transform="translate(${f(x)} ${f(y)}) rotate(${f(angle)})" opacity="${opacity}">`];
  const vane: string[] = [];
  const n = 46;
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const sx = length * (0.18 + 0.82 * t);
    const reach = length * 0.16 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.05)), 0.8);
    if (!(reach >= 2)) continue;
    for (const side of [1, -1]) {
      const r = reach * (side > 0 ? 1 : 0.82);
      if ((i % 11 === 7 && side > 0) || (i % 13 === 5 && side < 0)) continue;
      vane.push(`<path d="M${f(sx)} 0 Q ${f(sx + r * 0.35)} ${f(side * r * 0.55)}, ${f(sx + r * 0.75)} ${f(side * r)}" stroke="url(#vane)" stroke-width="1.5" fill="none" stroke-linecap="round"/>`);
    }
  }
  const L = length;
  out.push(`<path d="M${f(L * 0.18)} 0 C ${f(L * 0.5)} ${f(-L * 0.13)}, ${f(L * 0.9)} ${f(-L * 0.12)}, ${f(L * 1.02)} 0 C ${f(L * 0.9)} ${f(L * 0.1)}, ${f(L * 0.5)} ${f(L * 0.11)}, ${f(L * 0.18)} 0 Z" fill="${p.soft}" opacity="0.7"/>`);
  out.push(...vane);
  out.push(`<path d="M0 0 L${f(L * 1.04)} 0" stroke="${p.deep}" stroke-width="2.6" stroke-linecap="round"/>`);
  out.push(`<path d="M-14 0 L0 -3.5 L0 3.5 Z" fill="${p.deep}"/>`);
  out.push("</g>");
  return out.join("");
}

function swash(x: number, y: number, w: number, flip = false, opacity = 0.75) {
  const s = flip ? -1 : 1;
  const d =
    `M0 0 C ${f(w * 0.18)} ${f(-28 * s)}, ${f(w * 0.38)} ${f(26 * s)}, ${f(w * 0.56)} ${f(-4 * s)} ` +
    `C ${f(w * 0.7)} ${f(-26 * s)}, ${f(w * 0.86)} ${f(-10 * s)}, ${f(w)} ${f(-22 * s)} ` +
    `C ${f(w * 0.86)} ${f(-4 * s)}, ${f(w * 0.7)} ${f(-18 * s)}, ${f(w * 0.56)} ${f(4 * s)} ` +
    `C ${f(w * 0.38)} ${f(34 * s)}, ${f(w * 0.18)} ${f(-18 * s)}, 0 0 Z`;
  return `<g transform="translate(${f(x)} ${f(y)})" opacity="${opacity}"><path d="${d}" fill="url(#ink)"/></g>`;
}

function quill(variant: number, a: Art) {
  const { p, H, Y } = a;
  const layout = (variant - 1) % 4;
  const grads =
    `<linearGradient id="vane" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${p.deep}" stop-opacity="0.9"/><stop offset="1" stop-color="${p.mid}" stop-opacity="0.55"/></linearGradient>` +
    `<linearGradient id="ink" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${p.deep}"/><stop offset="1" stop-color="${p.mid}"/></linearGradient>`;
  const parts: string[] = [];
  let dots: [number, number, number][] = [];
  if (layout === 0) {
    parts.push(feather(470, Y(1012), -50, 390, p));
    parts.push(swash(96, 78, 300));
    dots = [[452, Y(1024), 5], [432, Y(1032), 3], [480, Y(1036), 2.5], [418, Y(1016), 2]];
  } else if (layout === 1) {
    parts.push(feather(330, 330, -132, 330, p));
    parts.push(swash(W - 96 - 320, H - 70, 320, true));
    dots = [[342, 344, 4], [358, 352, 2.5], [322, 352, 2]];
  } else if (layout === 2) {
    parts.push(feather(W - 70, 470, -96, 420, p, 0.75));
    parts.push(swash(96, 70, 260));
    parts.push(swash(96, H - 64, 260, true));
  } else {
    parts.push(feather(80, Y(1010), -62, 330, p));
    parts.push(feather(W - 80, Y(1010), -118, 330, p));
    parts.push(swash(W / 2 - 170, 76, 340));
    dots = [[76, Y(1022), 4], [W - 76, Y(1022), 4]];
  }
  for (const [x, y, r] of dots) parts.push(`<circle cx="${f(x)}" cy="${f(y)}" r="${r}" fill="${p.deep}" opacity="0.7"/>`);
  parts.push(`<line x1="96" y1="118" x2="${W - 96}" y2="118" stroke="${p.mid}" stroke-width="0.8" opacity="0.35"/>`);
  return defs(p, grads) + sheet(a) + parts.join("");
}

// ── Ribbon ──
function ribbonPath(x: number, top: number, bottom: number, amp: number, width: number, waves: number, horizontal = false) {
  const l: Pt[] = [];
  const r: Pt[] = [];
  const n = 80;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const y = top + (bottom - top) * t;
    const cx = x + amp * Math.sin(t * Math.PI * waves);
    const tw = width * (0.55 + 0.45 * Math.abs(Math.cos(t * Math.PI * waves)));
    l.push([cx - tw / 2, y]);
    r.push([cx + tw / 2, y]);
  }
  let poly = l.concat(r.reverse());
  if (horizontal) poly = poly.map(([px, py]) => [py, px] as Pt);
  return "M" + poly.map(([u, v]) => `${f(u)} ${f(v)}`).join(" L") + " Z";
}

function ribbon(variant: number, a: Art) {
  const { p, H } = a;
  const layout = (variant - 1) % 4;
  const stops = `<stop offset="0" stop-color="${p.deep}"/><stop offset="0.45" stop-color="${p.mid}"/><stop offset="0.6" stop-color="${p.soft}"/><stop offset="1" stop-color="${p.mid}"/>`;
  const grads =
    `<linearGradient id="silk" x1="0" y1="0" x2="1" y2="0">${stops}</linearGradient>` +
    `<linearGradient id="silkH" x1="0" y1="0" x2="0" y2="1">${stops}</linearGradient>`;
  const parts: string[] = [];
  const vertical = (x: number, flip = false) => {
    const d = ribbonPath(x, -10, H - 120, 14, 34, 3.5 * (H / 1056));
    const g = flip ? `<g transform="translate(${W} 0) scale(-1 1)">` : "<g>";
    const ty = H - 120;
    const tail = `<path d="M${x - 17} ${f(ty - 4)} L${x + 17} ${f(ty - 4)} L${x + 20} ${f(ty + 90)} L${x} ${f(ty + 62)} L${x - 20} ${f(ty + 90)} Z" fill="url(#silk)" opacity="0.9"/>`;
    const hair = `<path d="M${x + 34} 0 L${x + 34} ${f(H)}" stroke="${p.mid}" stroke-width="0.8" opacity="0.4"/>`;
    return g + `<path d="${d}" fill="url(#silk)" opacity="0.9"/>` + tail + hair + "</g>";
  };
  if (layout === 0) parts.push(vertical(46));
  else if (layout === 1) parts.push(vertical(46, true));
  else if (layout === 2) {
    parts.push(vertical(40));
    parts.push(vertical(40, true));
  } else {
    parts.push(`<path d="${ribbonPath(54, -10, W + 10, 12, 30, 3, true)}" fill="url(#silkH)" opacity="0.9"/>`);
    parts.push(`<path d="M0 92 L${W} 92" stroke="${p.mid}" stroke-width="0.8" opacity="0.4"/>`);
    const cx = W / 2;
    const cy = 54;
    parts.push(`<path d="M${cx} ${cy} C ${cx - 60} ${cy - 46}, ${cx - 74} ${cy + 40}, ${cx} ${cy} Z" fill="url(#silk)" opacity="0.95"/>`);
    parts.push(`<path d="M${cx} ${cy} C ${cx + 60} ${cy - 46}, ${cx + 74} ${cy + 40}, ${cx} ${cy} Z" fill="url(#silk)" opacity="0.95"/>`);
    parts.push(`<path d="M${cx - 6} ${cy} L${cx - 30} ${cy + 80} L${cx - 16} ${cy + 70} L${cx - 8} ${cy + 86} Z" fill="url(#silk)" opacity="0.9"/>`);
    parts.push(`<path d="M${cx + 6} ${cy} L${cx + 30} ${cy + 80} L${cx + 16} ${cy + 70} L${cx + 8} ${cy + 86} Z" fill="url(#silk)" opacity="0.9"/>`);
    parts.push(`<circle cx="${cx}" cy="${cy}" r="9" fill="${p.deep}"/>`);
  }
  return defs(p, grads) + sheet(a) + parts.join("");
}

// ── Swoosh ──
function waves(a: Art, top = true, depth = 150, seed = 0) {
  const { p, H } = a;
  const out: string[] = [];
  const layers: [number, number, string][] = [
    [1.0, 0.22, "url(#wa)"],
    [0.78, 0.35, "url(#wb)"],
    [0.55, 0.85, "url(#wc)"],
  ];
  layers.forEach(([scale, op, fill], k) => {
    const dep = depth * scale;
    const ph = (k + seed) * 0.9;
    const pts: Pt[] = [];
    for (let i = 0; i <= 40; i++) {
      const x = (W * i) / 40;
      pts.push([x, dep * (0.62 + 0.38 * Math.sin((x / W) * Math.PI * 2.2 + ph))]);
    }
    const line = "M" + pts.map(([x, y]) => `${f(x)} ${f(y)}`).join(" L");
    const d = "M0 0 L" + pts.map(([x, y]) => `${f(x)} ${f(y)}`).join(" L") + ` L${W} 0 Z`;
    out.push((top ? "<g>" : `<g transform="translate(${W} ${f(H)}) rotate(180)">`) + `<path d="${d}" fill="${fill}" opacity="${op}"/>`);
    if (k === 2) out.push(`<path d="${line}" stroke="${p.deep}" stroke-width="1.2" fill="none" opacity="0.5"/>`);
    out.push("</g>");
  });
  return out.join("");
}

function swoosh(variant: number, a: Art) {
  const { p, H } = a;
  const layout = (variant - 1) % 4;
  const grads =
    `<linearGradient id="wa" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${p.soft}"/><stop offset="1" stop-color="${p.mid}"/></linearGradient>` +
    `<linearGradient id="wb" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="${p.mid}"/><stop offset="1" stop-color="${p.soft}"/></linearGradient>` +
    `<linearGradient id="wc" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${p.mid}"/><stop offset="1" stop-color="${p.deep}"/></linearGradient>`;
  const parts: string[] = [];
  if (layout === 0) {
    parts.push(waves(a, true, 150));
    parts.push(waves(a, false, 120, 2));
  } else if (layout === 1) parts.push(waves(a, false, 190, 1));
  else if (layout === 2) parts.push(waves(a, true, 200, 3));
  else {
    parts.push(waves(a, true, 110, 1));
    parts.push(waves(a, false, 110, 1));
    parts.push(`<path d="M-10 ${f(H * 0.62)} C ${f(W * 0.2)} ${f(H * 0.5)}, ${f(W * 0.1)} ${f(H * 0.85)}, 70 ${f(H + 10)}" stroke="url(#wc)" stroke-width="3" fill="none" opacity="0.45"/>`);
  }
  return defs(p, grads) + sheet(a) + parts.join("");
}

const ART: Record<StationeryTheme, (variant: number, a: Art) => string> = { botanical, deco, quill, ribbon, swoosh };

export type StationeryOptions = {
  /** Output width / height (any units the consumer likes). */
  width?: number;
  height?: number;
  /** Colour wash mixed into the sheet colour (Aa > Paper tint). */
  tint?: PaperTint | null;
};

/**
 * A paper as SVG at any size. The art keeps its proportions: it is
 * drawn on a page 816 wide and (816 * height / width) tall.
 */
export function stationerySvg(id: string, opts: StationeryOptions = {}): string {
  const parsed = parseStationeryId(id);
  const width = opts.width ?? STATIONERY_W;
  const height = opts.height ?? STATIONERY_H;
  if (!parsed) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${f(width)}" height="${f(height)}" viewBox="0 0 ${f(width)} ${f(height)}"><rect width="100%" height="100%" fill="#FFFFFF"/></svg>`;
  }
  const H = Math.max(200, (W * height) / width);
  const dH = H - STATIONERY_H;
  const a: Art = { p: stationeryPalette(id), H, Y: (y) => (y <= STATIONERY_H / 2 ? y : y + dH) };
  let body = ART[parsed.theme](parsed.variant, a);
  // Unique gradient ids, so two papers on one screen never share them.
  const pre = `${parsed.theme.slice(0, 3)}${parsed.variant}`;
  body = body.replace(/id="([a-zA-Z]+)"/g, (_m, g) => `id="${pre}${g}"`).replace(/url\(#([a-zA-Z]+)\)/g, (_m, g) => `url(#${pre}${g})`);
  if (opts.tint) {
    // The sheet colour is the first full-page rect: wash it with the tint.
    const fill = `fill="${a.p.paper}"`;
    const at = body.indexOf(fill);
    if (at >= 0) body = body.slice(0, at) + `fill="${tintedPaper(a.p.paper, opts.tint)}"` + body.slice(at + fill.length);
  }
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${f(width)}" height="${f(height)}" viewBox="0 0 ${W} ${f(H)}" preserveAspectRatio="none">` +
    `${body}</svg>`
  );
}

/** A paper as a data: URL, ready for an <img> or a CSS background. */
export function stationeryDataUrl(id: string, width: number, height: number, tint?: PaperTint | null): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(stationerySvg(id, { width, height, tint }))}`;
}

// ---------------------------------------------------------------------
// Where the document keeps its paper.

const MARKER_RE = /<div[^>]*class="[^"]*\bmee-stationery\b[^"]*"[^>]*>[\s\S]*?<\/div>/gi;
const ID_RE = /data-mee-paper="([^"]+)"/i;

/** A colour wash over the paper: "#RRGGBB" at strength 0.05–1. */
export type PaperTint = { color: string; strength: number };

const TINT_RE = /data-mee-tint="(#[0-9a-f]{6})@([0-9.]+)"/i;

export function stationeryMarker(id: string, tint?: PaperTint | null): string {
  const safe = id.replace(/[^a-z0-9_]/gi, "");
  const t =
    tint && /^#[0-9a-f]{6}$/i.test(tint.color)
      ? ` data-mee-tint="${tint.color}@${Math.max(0.05, Math.min(1, tint.strength)).toFixed(2)}"`
      : "";
  return `<div class="mee-stationery" data-mee-paper="${safe}"${t} contenteditable="false" style="display:none"></div>`;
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

/** The tint saved on the document's paper, if any. */
export function readPaperTint(html: string | null | undefined): PaperTint | null {
  if (!html || html.indexOf("mee-stationery") === -1) return null;
  MARKER_RE.lastIndex = 0;
  const m = MARKER_RE.exec(html);
  const t = m ? TINT_RE.exec(m[0]) : null;
  return t ? { color: t[1].toUpperCase(), strength: Number(t[2]) || 0.45 } : null;
}

/** Puts exactly one marker for `id` at the top (or removes it for null). */
export function withStationery(html: string, id: string | null, tint?: PaperTint | null): string {
  const clean = (html || "").replace(MARKER_RE, "");
  return id && isStationeryId(id) ? stationeryMarker(id, tint) + clean : clean;
}

/** The paper colour with the tint mixed in (max ~45% of the tint). */
export function tintedPaper(paper: string, tint: PaperTint | null | undefined): string {
  if (!tint) return paper;
  const a = hexRgb(paper);
  const b = hexRgb(tint.color);
  if (!a || !b) return paper;
  const k = Math.max(0.05, Math.min(1, tint.strength)) * 0.45;
  const mix = a.map((v, i) => Math.round(v + (b[i] - v) * k));
  return "#" + mix.map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase();
}

function hexRgb(h: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(h.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Removes the marker (for formats that cannot carry a frame). */
export function stripStationery(html: string): string {
  return (html || "").replace(MARKER_RE, "");
}
