// Space — Level script.
// -----------------------------------------------------------------
// Single source of truth for per-level configuration. Keeping the
// gameplay surface dumb and letting this table drive what spawns
// means balance tweaks don't require code edits.
//
// Scoring philosophy (per spec):
//   • Each level has a *floor* throttle. New level starts at the
//     level's `startThrottle`, which also becomes the floor for
//     every subsequent level. The player can push the throttle
//     higher — faster speed = more score per tick on this level —
//     but trying to drag below the floor triggers an audible alert
//     and the throttle sticks.
//   • Level 9 awards a bonus for *time survived* in the gravity
//     well on top of the per-second score.

export type LevelTheme =
  | "launch"      // L1 — countdown + ascent to orbit
  | "earth-orbit" // L2 — earth below, familiarise controls, coord lock
  | "asteroids-large" // L3 — static large asteroids
  | "satellites"  // L4 — moving satellites
  | "creature-1"  // L5 — tagon creature drills, oxygen leak
  | "creature-2"  // L6 — debris + two tagon creatures
  | "quasar"      // L7 — pulsing quasar with energy bursts
  | "wreckage"    // L8 — travelling asteroid field w/ shipwrecks
  | "black-hole"  // L9 — near a black hole
  | "long-dark"   // L10 — ELITE — past the heliosphere, sound-only threats
  | "tagon-hive"  // L11 — ELITE — stealth through a dormant nest
  | "home-coords"; // L12 — ELITE — re-entry, Level-2 payoff

export type LevelSpec = {
  n: number;              // 1..12 (L10-L12 are the ELU-gated Elite tier)
  theme: LevelTheme;
  name: string;           // short caption shown in HUD
  blurb: string;          // long-form, shown in the brief overlay
  // Throttle floor — this level's start speed, which also bounds
  // every following level. Floor is enforced after the level's
  // initial "arrive" moment (so L1's launch animation isn't
  // throttle-controlled).
  startThrottle: number;  // 0..1
  // Score-rate multiplier. Later levels pay more per tick.
  scoreRate: number;      // points/sec at full throttle
  // World theme colours
  skyTop: string;
  skyMid: string;
  skyBottom: string;
  // What streams through the play field. Density numbers are a
  // sprite-per-second budget; collide types cost LIVES.
  sprites?: {
    asteroidLarge?: number;
    asteroidSmall?: number;
    satellite?: number;
    debris?: number;
    inkwell?: number;
  };
  // Narration shown by the ship's AI each time a level starts.
  // Kept short so it doesn't swallow the screen.
  intro: string;
};

export const LEVELS: readonly LevelSpec[] = [
  {
    n: 1,
    theme: "launch",
    name: "Launch",
    blurb: "Countdown, ignition, climb to orbit.",
    startThrottle: 0.3,
    scoreRate: 0,
    skyTop: "#4F3BFF",
    skyMid: "#1E1452",
    skyBottom: "#050017",
    intro: "Launch sequence engaged. Hold tight.",
  },
  {
    n: 2,
    theme: "earth-orbit",
    name: "Orbit",
    blurb: "Low orbit. Get a feel for the controls — and lock your way home.",
    startThrottle: 0.35,
    scoreRate: 2,
    // Same deep navy the launch climb ends on, so orbit follows on.
    skyTop: "#04061A",
    skyMid: "#060A26",
    skyBottom: "#0B1038",
    sprites: { inkwell: 1.1 },
    intro: "Orbit acquired. Try PITCH, BANK, THROTTLE. Lock Earth's coords within 15 s — ignore it and it will go fatal later.",
  },
  {
    n: 3,
    theme: "asteroids-large",
    name: "Asteroid Field",
    blurb: "A dense belt of static asteroids. Thread it clean.",
    startThrottle: 0.4,
    scoreRate: 4,
    skyTop: "#050017",
    skyMid: "#0B0236",
    skyBottom: "#1A0944",
    sprites: { asteroidLarge: 0.6, inkwell: 0.8 },
    intro: "Large asteroids ahead. Reduce drift, hold your line.",
  },
  {
    n: 4,
    theme: "satellites",
    name: "Satellites",
    blurb: "A graveyard orbit full of moving satellites.",
    startThrottle: 0.45,
    scoreRate: 5,
    skyTop: "#050017",
    skyMid: "#06163F",
    skyBottom: "#0A2259",
    sprites: { satellite: 0.8, inkwell: 0.6 },
    intro: "Active satellites in your corridor. Expect movement.",
  },
  {
    n: 5,
    theme: "creature-1",
    name: "Hitchhiker",
    blurb: "A tagon creature drops on the hull. Shake it loose.",
    startThrottle: 0.5,
    scoreRate: 6,
    skyTop: "#050017",
    skyMid: "#0B0236",
    skyBottom: "#260946",
    sprites: { inkwell: 0.4, asteroidSmall: 0.3 },
    intro: "Contact on hull! Oxygen leak. Evasive maneuvers, now.",
  },
  {
    n: 6,
    theme: "creature-2",
    name: "Twin Tagons",
    blurb: "Debris field. Then two tagons dig into both sides.",
    startThrottle: 0.55,
    scoreRate: 7,
    skyTop: "#050017",
    skyMid: "#1A0944",
    skyBottom: "#260946",
    sprites: { asteroidSmall: 0.9, debris: 0.4 },
    intro: "Hull repaired. Debris field inbound — stay sharp.",
  },
  {
    n: 7,
    theme: "quasar",
    name: "Quasar Pass",
    blurb: "A pulsing quasar hurls random energy bursts.",
    startThrottle: 0.6,
    scoreRate: 8,
    skyTop: "#0B0236",
    skyMid: "#4C1D95",
    skyBottom: "#1E1B4B",
    sprites: { inkwell: 0.5 },
    intro: "Quasar at 2 o'clock. Expect random radiation bursts.",
  },
  {
    n: 8,
    theme: "wreckage",
    name: "Wreckage Field",
    blurb: "A traveling asteroid belt choked with shipwrecks.",
    startThrottle: 0.7,
    scoreRate: 10,
    skyTop: "#050017",
    skyMid: "#140C2E",
    skyBottom: "#1A0944",
    sprites: { asteroidLarge: 0.5, asteroidSmall: 0.6, debris: 0.8 },
    intro: "Wreckage field. Many have ended here. Proceed carefully.",
  },
  {
    n: 9,
    theme: "black-hole",
    name: "Event Horizon",
    blurb: "The gravity well pulls hard. Outrun it to score.",
    startThrottle: 0.8,
    scoreRate: 14,
    skyTop: "#000000",
    skyMid: "#1A0944",
    skyBottom: "#4C1D95",
    sprites: { debris: 0.5 },
    intro: "Black hole on heading. Hold throttle. Fight the pull.",
  },
  {
    n: 10,
    theme: "long-dark",
    name: "The Long Dark",
    blurb:
      "Past the heliosphere. No sun. Fly on instruments. Micrometeorites "
      + "ping the hull — bank on sound alone.",
    startThrottle: 0.55,
    scoreRate: 10,
    skyTop: "#000000",
    skyMid: "#02020A",
    skyBottom: "#050017",
    // Sparse drift field only — the point is low visibility and long
    // stretches of nothing. Threat comes from the audio cue.
    sprites: { debris: 0.18 },
    intro: "Signal lost. Nav by star fix only. Bank on sound alone.",
  },
  {
    n: 11,
    theme: "tagon-hive",
    name: "The Tagon Hive",
    blurb:
      "A nest clinging to derelict hulls. Cut running lights, coast on "
      + "momentum, don't wake the cluster.",
    startThrottle: 0.3,
    scoreRate: 11,
    skyTop: "#050017",
    skyMid: "#140C2E",
    skyBottom: "#1A0944",
    sprites: { debris: 0.3 },
    intro: "Nest ahead. Engine signature wakes them. Go quiet.",
  },
  {
    n: 12,
    theme: "home-coords",
    name: "Home Coordinates",
    blurb:
      "Re-entry corridor. The Level-2 fix decides how blind this run gets. "
      + "A tagon rides along for the plasma sheath.",
    startThrottle: 0.6,
    scoreRate: 18,
    skyTop: "#1D4ED8",
    skyMid: "#F97316",
    skyBottom: "#0B0236",
    sprites: { debris: 0.4 },
    intro: "Earth below. Requesting the fix you saved in Orbit.",
  },
] as const;

export function level(n: number): LevelSpec {
  const i = Math.max(1, Math.min(LEVELS.length, Math.floor(n)));
  return LEVELS[i - 1];
}

// Floor is the previous level's start throttle (L1 floor is its own
// start throttle).
export function throttleFloor(n: number): number {
  if (n <= 1) return LEVELS[0].startThrottle;
  return LEVELS[n - 2].startThrottle;
}
