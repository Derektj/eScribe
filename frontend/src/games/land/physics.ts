// LAND — car-to-car contact.
// -----------------------------------------------------------------
// Every car on the road is a solid box in the game's own space:
//   x  0..1 across the road (road edges near 0.14 and 0.86)
//   y  0..1 down the road (0 = horizon, PLAYER_Y = our rear axle)
// Cars can never overlap. When two boxes touch they are pushed apart
// and their speeds are traded like two real bodies: a rear-end slows
// the car behind and shoves the one in front, a side swipe throws
// both cars sideways. The size of the hit is returned so the race
// can turn it into damage, sparks, a camera shake and haptics.

/** Half a car's width, in road units (cars are ~0.19 wide). */
export const CAR_HW = 0.095;
/** A car's length, in road-depth units at the player's row. */
export const CAR_LEN = 0.07;
/** How fast a speed gap turns into depth movement (y per second). */
export const REL = 1.4;
/** Three racing lanes. */
export const LANES = [0.27, 0.5, 0.73] as const;

export type Body = {
  x: number;
  y: number;
  /** Forward speed, the game's 0..1.25. */
  spd: number;
  /** Sideways velocity, road units per second. */
  vx: number;
};

export type Contact = {
  /** rear: we ran into the car ahead. tail: a car hit us from behind.
   *  side: door to door. */
  kind: "rear" | "tail" | "side";
  /** 0..~1 how hard it was. */
  severity: number;
  /** Which side of us the other car was on (-1 left, 1 right). */
  side: -1 | 1;
  /** Contact point, for sparks. */
  x: number;
  y: number;
};

/** Pushes two overlapping cars apart and trades their speeds.
 *  `p` is the player, `r` the other car. Mutates both. */
export function resolveContact(p: Body, r: Body): Contact | null {
  const dx = r.x - p.x;
  const dy = r.y - p.y;
  const ox = 2 * CAR_HW - Math.abs(dx);
  const oy = CAR_LEN - Math.abs(dy);
  if (ox <= 0 || oy <= 0) return null;
  const side: -1 | 1 = dx < 0 ? -1 : 1;
  // Restitution: how bouncy a hit is.
  const e = 0.45;
  if (oy / CAR_LEN < ox / (2 * CAR_HW)) {
    // Nose to tail.
    const ahead = dy < 0 ? r : p;
    const behind = dy < 0 ? p : r;
    const closing = Math.max(0, behind.spd - ahead.spd);
    const sum = behind.spd + ahead.spd;
    behind.spd = (sum - e * closing) / 2 - 0.03;
    ahead.spd = (sum + e * closing) / 2;
    // Separate: the other car moves, so the camera stays steady.
    r.y = dy < 0 ? p.y - CAR_LEN - 0.002 : p.y + CAR_LEN + 0.002;
    // A glancing nudge so the two cars slide off each other.
    const kick = 0.12 + closing * 0.5;
    const s = Math.abs(dx) > 0.01 ? side : Math.random() < 0.5 ? -1 : 1;
    p.vx -= s * kick;
    r.vx += s * kick;
    return {
      kind: dy < 0 ? "rear" : "tail",
      severity: Math.min(1, 0.15 + closing * 1.6),
      side: s as -1 | 1,
      x: (p.x + r.x) / 2,
      y: dy < 0 ? p.y - CAR_LEN * 0.5 : p.y + CAR_LEN * 0.5,
    };
  }
  // Door to door: split the overlap, then throw both cars apart.
  const push = ox / 2 + 0.002;
  p.x -= side * push;
  r.x += side * push;
  // How fast the two were closing sideways.
  const lat = Math.max(0, (p.vx - r.vx) * side);
  const imp = 0.3 + lat * 0.55;
  p.vx = -side * imp;
  r.vx = side * imp;
  p.spd *= 0.97;
  r.spd *= 0.97;
  return {
    kind: "side",
    severity: Math.min(1, 0.1 + lat * 0.6),
    side,
    x: p.x + side * CAR_HW,
    y: (p.y + r.y) / 2,
  };
}

/** Keeps two AI cars from driving through each other (no damage). */
export function separateRivals(a: Body, b: Body) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const ox = 2 * CAR_HW - Math.abs(dx);
  const oy = CAR_LEN - Math.abs(dy);
  if (ox <= 0 || oy <= 0) return false;
  if (oy / CAR_LEN < ox / (2 * CAR_HW)) {
    const ahead = dy < 0 ? b : a;
    const behind = dy < 0 ? a : b;
    const mid = (ahead.y + behind.y) / 2;
    ahead.y = mid - CAR_LEN / 2 - 0.001;
    behind.y = mid + CAR_LEN / 2 + 0.001;
    const v = (ahead.spd + behind.spd) / 2;
    ahead.spd = Math.max(ahead.spd, v);
    behind.spd = Math.min(behind.spd, v);
  } else {
    const s = dx < 0 ? -1 : 1;
    a.x -= (s * ox) / 2;
    b.x += (s * ox) / 2;
    a.vx = -s * 0.2;
    b.vx = s * 0.2;
  }
  return true;
}

/** Lane nearest to x. */
export function laneOf(x: number) {
  let best = 0;
  for (let i = 1; i < LANES.length; i++) {
    if (Math.abs(LANES[i] - x) < Math.abs(LANES[best] - x)) best = i;
  }
  return best;
}

/** Health pips for the HUD hearts: 3 = fresh car, 0 = wrecked. */
export function pipsFor(damage: number) {
  if (damage >= 1) return 0;
  if (damage > 0.66) return 1;
  if (damage > 0.33) return 2;
  return 3;
}
