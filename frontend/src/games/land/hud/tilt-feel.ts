// LAND — how tilting the phone turns into steering.
// -----------------------------------------------------------------
// The shared SaliHub tilt maths (salihub/controls/tilt) gives the
// angle against the player's calibrated hold. Land adds its own feel
// on top, so a car on a narrow road is easy to place:
//
//   • Adaptive smoothing. Small, slow wobbles of the hand are filtered
//     hard (no jitter on a straight); a deliberate tip passes almost
//     straight through (no lag into a corner). Time-based, so it feels
//     the same whatever rate the sensor reports at.
//   • A soft centre. A small dead zone, then an expo curve: the first
//     degrees give fine, gentle corrections and full lock still comes
//     at the same angle as before.
//   • Flat-phone guard. When the phone is laid nearly flat the roll
//     angle turns to noise, so the last good reading is held instead
//     of letting the car twitch.
//   • Flip-proof. Turning the phone round to the other landscape side
//     keeps steering the right way without recalibrating.
//   • Rate limit. Steering can't swing from full left to full right in
//     one reading, so a bump of the hand never jerks the car.

import { readAngles, wrapAngle } from "@/src/games/salihub/controls/tilt";

/** Share of full input ignored around the centre. */
const DEAD = 0.05;
/** Expo curve: 0 = linear, 1 = fully cubic. */
const EXPO = 0.4;
/** Smoothing time constants (s): steady hand vs. a quick tip. */
const TAU_SLOW = 0.16;
const TAU_FAST = 0.045;
/** Most the steer value may change per second (full range is 2). */
const MAX_RATE = 7;

export function shapeLandTilt(v: number) {
  const m = Math.abs(v);
  if (m <= DEAD) return 0;
  const u = Math.min(1, (m - DEAD) / (1 - DEAD));
  return Math.sign(v) * ((1 - EXPO) * u + EXPO * u * u * u);
}

export class LandTiltFilter {
  private angle = 0;
  private steer = 0;
  private lastMs = 0;
  private primed = false;

  reset() {
    this.angle = 0;
    this.steer = 0;
    this.lastMs = 0;
    this.primed = false;
  }

  /** One sensor reading -> steering -1..1.
   *  `full` is the angle (radians) that gives full lock. */
  update(
    g: { x: number; y: number; z: number },
    neutralRoll: number,
    full: number,
    nowMs: number,
  ): number {
    const dt = this.lastMs ? Math.min(0.1, Math.max(0.005, (nowMs - this.lastMs) / 1000)) : 0.033;
    this.lastMs = nowMs;
    const mag = Math.hypot(g.x, g.y, g.z) || 1;
    // Phone nearly flat: hold the last good angle.
    if (Math.hypot(g.x, g.y) / mag > 0.3) {
      let raw = wrapAngle(readAngles(g).roll - neutralRoll);
      // Phone flipped to the other landscape side since calibrating:
      // the hold is now half a turn away, so measure from there.
      if (Math.abs(raw) > 1.9) raw = wrapAngle(raw - Math.PI);
      if (!this.primed) {
        this.angle = raw;
        this.primed = true;
      } else {
        // Faster change of angle -> lighter smoothing.
        const speed = Math.abs(raw - this.angle) / full / dt; // full-locks per second
        const k = Math.min(1, speed / 3);
        const tau = TAU_SLOW + (TAU_FAST - TAU_SLOW) * k;
        this.angle += (raw - this.angle) * (1 - Math.exp(-dt / tau));
      }
    }
    const target = shapeLandTilt(this.angle / full);
    const step = MAX_RATE * dt;
    this.steer += Math.max(-step, Math.min(step, target - this.steer));
    return this.steer;
  }
}
