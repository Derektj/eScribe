// SALIHUB — shared tilt maths for game consoles.
// -----------------------------------------------------------------
// Same rules in every game that offers Tilt, so they all feel alike:
// the player's own hold is calibrated as level, a small dead zone
// ignores hand tremor, readings are low-pass smoothed, and a
// sensitivity setting sets how far you tip for full input.

/** Degrees of tilt that give full input, at sensitivity 0 and 1. */
export const TILT_DEG_LOW = 38;
export const TILT_DEG_HIGH = 15;
/** Dead zone, as a share of full input. */
export const TILT_DEAD = 0.06;
/** Low-pass weight per reading (about 30 readings a second). */
export const TILT_SMOOTH = 0.22;

export type TiltReading = { roll: number; pitch: number };

/** Gravity -> rotation in the screen plane (steering) and lean of
 *  the screen (pitch). Both landscape directions work, because
 *  input is measured against the calibrated hold.
 *
 *  Sign rule: expo-sensors gives accelerationIncludingGravity as the
 *  downward gravity vector on both iOS and Android, and `roll` GROWS
 *  when the phone turns clockwise. So steering right is
 *  `+wrapAngle(roll - neutral.roll)`. Never negate it. */
export function readAngles(g: { x: number; y: number; z: number }): TiltReading {
  return {
    roll: Math.atan2(g.y, g.x),
    pitch: Math.atan2(g.z, Math.hypot(g.x, g.y)),
  };
}

export function wrapAngle(a: number) {
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return a;
}

/** Dead zone, then rescale so input still reaches 1. */
export function shapeTilt(v: number) {
  const m = Math.abs(v);
  if (m < TILT_DEAD) return 0;
  return Math.sign(v) * Math.min(1, (m - TILT_DEAD) / (1 - TILT_DEAD));
}

/** Full-input angle in radians for a 0..1 sensitivity. */
export function fullTilt(sens: number) {
  return ((TILT_DEG_LOW + (TILT_DEG_HIGH - TILT_DEG_LOW) * sens) * Math.PI) / 180;
}
