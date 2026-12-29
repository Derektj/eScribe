// UNDERWATER — the nine dive levels the console shows (three dives of
// three). The scene keeps the matching geometry and hazards in its own
// LEVELS table (./scene.html): keep the two in step.

export type DiveLevel = {
  n: number;
  name: string;
  /** Objective pill: "Reach the coral garden". */
  goal: string;
  /** Narration while diving, cycled. */
  lines: string[];
};

export const DIVE_LEVELS: readonly DiveLevel[] = [
  {
    n: 1,
    name: "Off the Cradle",
    goal: "Reach the coral garden",
    lines: ["Clear of the ship. Throttle up and follow the reef.", "Glowing pearls score. Bubble rings refill oxygen."],
  },
  {
    n: 2,
    name: "Surface Shakedown",
    goal: "Follow the reef to the drop-off",
    lines: ["Jellyfish sting the hull. Ease around them.", "Sunlight all the way down here. Enjoy it."],
  },
  {
    n: 3,
    name: "Shallow Valleys",
    goal: "Reach the reef arch",
    lines: ["The floor rises and falls. Stay off the rock.", "Release the stick and the sub holds its height."],
  },
  {
    n: 4,
    name: "Shadowed Canyon",
    goal: "Reach the canyon floor",
    lines: ["Lights on. Sharks cross the canyon.", "Keep to the middle. The walls scrape the hull."],
  },
  {
    n: 5,
    name: "Squid Pin",
    goal: "Escape the squid's lair",
    lines: ["Tentacles strike from the walls. Dodge to the far side.", "You can't fight back. Just keep moving."],
  },
  {
    n: 6,
    name: "Deep Chase",
    goal: "Reach the wreck",
    lines: ["Mines on tethers. Their red lights blink.", "Stalagmites ahead. Thread the gaps."],
  },
  {
    n: 7,
    name: "Pike Siege",
    goal: "Reach the trench wall",
    lines: ["Your lights draw the pike. They dart across your path.", "Oxygen goes faster down here. Grab every bubble ring."],
  },
  {
    n: 8,
    name: "Emergency Ascent",
    goal: "Rush to the light",
    lines: ["Blow ballast. Climb with the floor.", "The water's getting brighter. Keep going."],
  },
  {
    n: 9,
    name: "Drift Net",
    goal: "Break through the trawler's net",
    lines: ["Find the gold ring in each net and slip through.", "Hit the net and it drags you to a crawl."],
  },
];

export function diveLevel(n: number): DiveLevel {
  return DIVE_LEVELS[Math.max(1, Math.min(9, Math.floor(n))) - 1];
}

/** Score rules, shown on the dive card. */
export const PEARL_POINTS = 10;
export const LEVEL_POINTS = 50;
