// Tiny colour helpers for the living heroes.

function clamp(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function parse(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  const full =
    h.length === 3
      ? h
          .split("")
          .map((c) => c + c)
          .join("")
      : h.slice(0, 6);
  const n = parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Mix a colour toward white (amt > 0) or black (amt < 0), -1..1. */
export function shade(hex: string, amt: number): string {
  const [r, g, b] = parse(hex);
  const t = amt < 0 ? 0 : 255;
  const p = Math.abs(amt);
  const out = [r, g, b].map((c) => clamp(c + (t - c) * p));
  return `#${out.map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}
