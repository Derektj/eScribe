// Air — Level script.
// -----------------------------------------------------------------
// 9 scripted levels for the SALIHUB Air game. Same spec shape as
// Space's levels.ts: each level declares a base throttle (which
// doubles as the floor for every subsequent level), a score rate,
// and short intro + blurb lines surfaced by the ATC / cockpit AI.
//
// Scoring philosophy (per the owner spec):
//   • Each new level starts at an increased base speed. Writer may
//     throttle up for more score per tick; dragging below the
//     prior level's start speed triggers an audible "throttle
//     stuck" alert and clamps the slider.
//   • L3 pays a per-tick ground-proximity bonus when the writer
//     flies near the valley floor.
//   • L4 pays a bonus for each close, clean pass by a desert spire.
//   • L9 pays a time-survived bonus against the drone swarm.

export type AirTheme =
  | "takeoff"        // L1 ATC clearance + takeoff roll
  | "circuit"        // L2 Airfield circuits + coord lock
  | "valley"         // L3 Hug the ground
  | "canyon"         // L4 Desert spires (open desert)
  | "ewar"           // L5 Drone latches → jamming
  | "birdstrike"     // L6 Engine damage + flock
  | "dogfight-1"     // L7 Single drone dogfight
  | "dogfight-2"     // L8 Two drones + mayday
  | "swarm"          // L9 Drone swarm
  | "deadstick"      // L10 ELITE — engine ruined, control lag + restarts
  | "swarm-song"     // L11 ELITE — e-warfare reading-comprehension (stub)
  | "locked-coords"; // L12 ELITE — re-entry payoff for the L2 coord-lock

export type AirLevelSpec = {
  n: number;
  theme: AirTheme;
  name: string;
  blurb: string;
  // Throttle floor — this level's starting throttle, and the floor
  // for every level after. First level's "floor" doesn't kick in
  // until the takeoff roll has completed.
  startThrottle: number;
  // Score rate at full throttle (points per sec at throttle = 1).
  scoreRate: number;
  // World theme — SVG sky colours top → bottom.
  skyTop: string;
  skyMid: string;
  skyBottom: string;
  // Named hazard density, per second, consumed by the canvas.
  sprites?: {
    bird?: number;
    drone?: number;
    jammer?: number;
    tracer?: number;
    ground?: boolean;    // valley ground band renders
    spires?: boolean;    // L4 desert rock spires to weave through
  };
  intro: string;  // Cockpit AI / ATC line shown in the brief banner.
};

export const AIR_LEVELS: readonly AirLevelSpec[] = [
  {
    n: 1,
    theme: "takeoff",
    name: "Takeoff",
    blurb: "Tower clearance, five-second roll, nose up.",
    startThrottle: 0.3,
    scoreRate: 1,
    skyTop: "#60A5FA",
    skyMid: "#93C5FD",
    skyBottom: "#DBEAFE",
    intro: "Tower clears Alpha-One for takeoff. Hold the roll.",
  },
  {
    n: 2,
    theme: "circuit",
    name: "Airfield Circuits",
    blurb: "Fly the pattern. Lock field coordinates in five seconds.",
    startThrottle: 0.4,
    scoreRate: 2,
    skyTop: "#38BDF8",
    skyMid: "#7DD3FC",
    skyBottom: "#DBEAFE",
    intro: "Familiarise the controls. Shall we lock field coords?",
  },
  {
    n: 3,
    theme: "valley",
    name: "Valley Run",
    blurb: "Hug the ground. Closer to the floor pays more.",
    startThrottle: 0.5,
    scoreRate: 4,
    skyTop: "#0EA5E9",
    skyMid: "#38BDF8",
    skyBottom: "#CFFAFE",
    sprites: { ground: true, bird: 0.15 },
    intro: "Valleys ahead. Lower your altitude for a better score.",
  },
  {
    n: 4,
    theme: "canyon",
    name: "Desert Spires",
    blurb: "Weave between the rock spires. Close passes pay.",
    startThrottle: 0.55,
    scoreRate: 5,
    skyTop: "#B45309",
    skyMid: "#F59E0B",
    skyBottom: "#FEF3C7",
    sprites: { spires: true, bird: 0.12 },
    intro: "Open desert. Slip between the spires: close, but clean.",
  },
  {
    n: 5,
    theme: "ewar",
    name: "eWar Lockon",
    blurb: "A drone tags on and tries to jam the avionics.",
    startThrottle: 0.6,
    scoreRate: 6,
    skyTop: "#1E1B4B",
    skyMid: "#4C1D95",
    skyBottom: "#312E81",
    sprites: { jammer: 1 },
    intro: "Contact! Hostile drone latched. Shake it loose.",
  },
  {
    n: 6,
    theme: "birdstrike",
    name: "Bird Strike",
    blurb: "Engine limping. A sudden flock fouls the intake.",
    startThrottle: 0.65,
    scoreRate: 7,
    skyTop: "#0F172A",
    skyMid: "#1E293B",
    skyBottom: "#334155",
    sprites: { bird: 1.3 },
    intro: "Auto-repair in progress. Flock inbound! Climb away.",
  },
  {
    n: 7,
    theme: "dogfight-1",
    name: "Dogfight",
    blurb: "A drone shadows you. Lasers and guns.",
    startThrottle: 0.7,
    scoreRate: 9,
    skyTop: "#0F172A",
    skyMid: "#1E1B4B",
    skyBottom: "#312E81",
    sprites: { drone: 0.45, tracer: 0.5 },
    intro: "Bandit six o'clock, closing. Weapons free, evade.",
  },
  {
    n: 8,
    theme: "dogfight-2",
    name: "Tag Team",
    blurb: "Second drone joins. Mayday, mayday — RTB.",
    startThrottle: 0.75,
    scoreRate: 11,
    skyTop: "#0B1120",
    skyMid: "#1E1B4B",
    skyBottom: "#4C1D95",
    sprites: { drone: 0.65, tracer: 0.95 },
    intro: "Second bandit. Declare mayday, head for base.",
  },
  {
    n: 9,
    theme: "swarm",
    name: "Swarm",
    blurb: "A full drone swarm. Survive as long as you can.",
    startThrottle: 0.85,
    scoreRate: 16,
    skyTop: "#000000",
    skyMid: "#1E1B4B",
    skyBottom: "#7C2D12",
    sprites: { drone: 1.0, tracer: 1.3 },
    intro: "Swarm inbound. Fly for your life — every second scores.",
  },
  {
    n: 10,
    theme: "deadstick",
    name: "Deadstick",
    blurb: "Engine ruined. Control lag, flickering avionics, hot restarts.",
    startThrottle: 0.6,
    scoreRate: 12,
    skyTop: "#1C1917",
    skyMid: "#292524",
    skyBottom: "#44403C",
    intro: "She's torn up bad. Fly on nerve. Restart when she quits.",
  },
  {
    // L11 — the real e-warfare "reading comprehension" level. A
    // sector map lives at the bottom of the HUD; drift the plane
    // laterally into the green bands to build SILENT PASSAGE while
    // dodging tracers spat by red sectors. Clearing the meter
    // early earns a bonus; running the clock still auto-hands off
    // to L12 so the elite ladder stays reachable.
    n: 11,
    theme: "swarm-song",
    name: "The Swarm's Own Song",
    blurb: "Read the jam map. Fly the quiet bands, dodge the red.",
    startThrottle: 0.65,
    scoreRate: 10,
    skyTop: "#020617",
    skyMid: "#0F172A",
    skyBottom: "#1E1B4B",
    intro: "Receiver's listening. Pick the quiet sectors — fly them home.",
  },
  {
    n: 12,
    theme: "locked-coords",
    name: "The Locked Coordinates",
    blurb: "Re-entry corridor. Clean lane if you locked L2, haze if not.",
    startThrottle: 0.55,
    scoreRate: 10,
    skyTop: "#7C2D12",
    skyMid: "#B45309",
    skyBottom: "#FBBF24",
    intro: "Home field on glide. Hold the lane — bring her down safe.",
  },
] as const;

export function airLevel(n: number): AirLevelSpec {
  const i = Math.max(1, Math.min(AIR_LEVELS.length, Math.floor(n)));
  return AIR_LEVELS[i - 1];
}

// Floor for a level is the previous level's starting throttle. L1
// floor is its own start throttle (and isn't enforced during the
// takeoff animation itself).
export function airThrottleFloor(n: number): number {
  if (n <= 1) return AIR_LEVELS[0].startThrottle;
  return AIR_LEVELS[n - 2].startThrottle;
}
