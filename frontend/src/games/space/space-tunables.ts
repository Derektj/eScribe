// Space — all numeric tunables for the SALIHUB cockpit game.
// Lifted verbatim out of space-canvas.tsx so the big file can
// focus on game logic. Values and semantics are identical to
// the pre-refactor constants. If you re-tune a level feel, do
// it here and nowhere else.

export const STAR_LAYERS = [
  { count: 30, speed: 0.08, size: 0.8 },
  { count: 22, speed: 0.18, size: 1.3 },
  { count: 12, speed: 0.32, size: 2.0 },
] as const;

export const LEVEL_DURATION = 22;    // seconds per level before auto-advance
export const SHIP_RADIUS = 14;       // central reticle (collision origin)
export const INVULN_SECONDS = 2.0;   // blink-shield after a hit

// Rumble envelope: first 2s of the 5s launch window gets the full
// shake, then it decays over the remaining 3s so the ride smooths
// out before orbit.
export const RUMBLE_FULL = 2.0;      // seconds of full-amp rumble
export const RUMBLE_TOTAL = 4.5;     // rumble tail length
export const RUMBLE_AMP_PX = 6;      // peak translate in pixels

// Coord-lock prompt — bumped from 5s to 15s so writers actually
// have a chance to notice and tap LOCK IT before the window
// closes. The L8 fatal still fires if the window elapses without
// a lock, keeping the gameplay stakes intact.
export const COORD_WINDOW_SEC = 15;
export const COORD_FATAL_LEVEL = 8;  // when the ignored coord fault triggers

// L5 / L6 creature drill
export const OXYGEN_LEAK_PER_SEC = 0.055; // ~18s to full depletion w/ 1 creature
export const OXYGEN_REFILL_PER_SEC = 0.22;
export const SHAKE_THRESHOLD_L5 = 1.0;
export const SHAKE_THRESHOLD_L6 = 1.6;
export const SHAKE_DECAY_PER_SEC = 0.35;  // meter leaks if you stop moving
export const SHAKE_GAIN = 2.6;            // multiplier on |Δpitch| + |Δbank|

// L7 quasar
export const QUASAR_BURST_EVERY = 3.5;
export const QUASAR_PROJECTILES_PER_BURST = 3;
export const QUASAR_RUMBLE_AMP = 3;

// L9 gravity
export const BH_GRAV_STRENGTH = 0.025;
export const BH_PULL_MAX = 0.2;          // cap on gravity pull magnitude (units/s)
export const BH_RESIST_STRENGTH = 0.26;  // throttle push-back magnitude (units/s)
export const BH_RAMP_SEC = 10;           // seconds for pull to ramp from 0 → full
export const BH_CENTER_NX = 0.72;
export const BH_CENTER_NY = 0.5;
export const L9_START_SHIP_X = 0.2;
export const L9_START_SHIP_Y = 0.35;
export const L9_HORIZON_RADIUS = 0.08;
export const L9_BONUS_PER_SEC = 6;

// --- L10 "The Long Dark" ----------------------------------------- //
// Audio-only micrometeorite swarms. We randomize when the next
// swarm fires, telegraph it with a `warn` beep, and the player has
// L10_TELEGRAPH_SEC to bank AWAY (opposite sign) from the incoming
// side. Overcorrecting (big bank in the wrong direction or outside
// the window) hurts the score multiplier.
export const L10_SWARM_EVERY_MIN = 3.4;
export const L10_SWARM_EVERY_MAX = 5.2;
export const L10_TELEGRAPH_SEC = 1.1;      // bank window after the beep
export const L10_SWARM_DISPLACE = 0.32;    // how much ship X is yanked on a miss
export const L10_SWARM_LIFE_COST = 1;
export const L10_DIM_BASE = 0.40;          // base red-dim alpha
export const L10_DIM_PULSE = 0.18;         // extra when a swarm is active

// --- L11 "The Tagon Hive" ---------------------------------------- //
// Heat/noise meter replaces the collision warning. Throttle above
// the level floor builds heat; sustained heat above the wake
// threshold wakes the cluster and we start dropping tagons on the
// canopy. A single slingshot window late in the level rewards one
// loud committed burn — exit speed drives the bonus.
export const L11_HEAT_IDLE_DECAY = 0.08;    // /sec while coasting (passive cooling)
export const L11_HEAT_GAIN_K = 0.35;        // (throttle-floor) * k = heat/sec
export const L11_HEAT_WAKE = 0.85;          // wake cluster above this
export const L11_HEAT_ALERT = 0.55;         // start pulsing the meter
export const L11_WAKE_LINGER = 5.5;         // seconds cluster stays angry
export const L11_WAKE_DROP_EVERY = 2.6;     // seconds between drill drops once woken
export const L11_SLINGSHOT_AT = 14;         // seconds into the level
export const L11_SLINGSHOT_WINDOW = 4;      // seconds the window stays open
export const L11_SLINGSHOT_TARGET = 0.9;    // throttle needed for a clean exit

// --- L12 "Home Coordinates" -------------------------------------- //
// Re-entry corridor. Width + HUD visibility depend on whether the
// writer locked Earth's coords in L2. A tagon rides along for the
// plasma sheath — HUD goes black, 12 seconds to shake it off on
// feel alone. Fuel burns the whole run; what's left scales the end
// bonus. Debug / preview toggle flips the branch without playing
// through L2 first.
export const L12_PLASMA_AT = 10;            // seconds into the level
export const L12_PLASMA_DURATION = 5.5;     // seconds HUD stays occluded
// Burn is RATE * (0.5 + throttle). At 0.045 the default 55% throttle
// emptied the tank at ~21 s, before the 22 s level (longer with the
// plasma tagon) could finish, so Level 12 could not be won.
// 0.03: ~22 s at full throttle, ~32 s at 55%.
export const L12_FUEL_BURN_PER_SEC = 0.03;
export const L12_SHAKE_WINDOW = 12;         // seconds to shake the plasma-tagon
export const L12_SHAKE_THRESHOLD = 1.8;     // tougher than L5/L6 — you're flying blind
export const L12_CORRIDOR_WIDTH_LOCKED = 0.26;
export const L12_CORRIDOR_WIDTH_UNLOCKED = 0.14;
export const L12_CORRIDOR_DRIFT_HZ = 0.18;  // how often the corridor target moves
export const L12_SCAN_TARGET_WINDOW = 0.12; // how tight the scan "sweet spot" is
export const L12_SCAN_NEEDED = 1.0;         // scan progress required when unlocked

// Length of the cinematic star-trails flourish shown when the
// writer touches down on L12. During this window the Mission
// Replay card is withheld, the ship streaks forward, and star
// lines elongate toward the player.
export const TOUCHDOWN_FLOURISH_SEC = 2.2;
