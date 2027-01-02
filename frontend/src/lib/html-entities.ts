// Decoding and escaping HTML entities, shared by exports, find and
// replace, and imports.

const NAMED: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0",
  ndash: "–", mdash: "—", hellip: "…", bull: "•", middot: "·", copy: "©",
  reg: "®", trade: "™", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”",
  euro: "€", pound: "£", times: "×", deg: "°",
};

export const ENTITY = /&(#\d{1,7}|#[xX][0-9a-fA-F]{1,6}|[a-zA-Z]{2,8});/g;

function decodeOne(whole: string, body: string): string {
  if (body[0] !== "#") return NAMED[body] ?? whole;
  const hex = body[1] === "x" || body[1] === "X";
  const code = parseInt(body.slice(hex ? 2 : 1), hex ? 16 : 10);
  if (!code || code > 0x10ffff) return whole;
  return String.fromCodePoint(code);
}

/** One pass, so "&amp;lt;" gives "&lt;" and not "<". */
export function decodeEntities(s: string): string {
  return s.indexOf("&") === -1 ? s : s.replace(ENTITY, decodeOne);
}

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
