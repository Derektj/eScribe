// INNARDS — the twelve chambers of the pill-cam's journey.
// -----------------------------------------------------------------
// Four passages of three levels (one mission each, see
// salihub/missions/data.ts). Every level is one run of 400 cm to the
// next chamber. The numbers here go straight to the scene
// (./scene.html, setLevel): how often things appear, how many of them
// are nutrients, how much the tunnel bends, top speed and how fast the
// pathogens circle.

export type TunnelLevel = {
  n: number;
  name: string;
  /** Where in the body we are (the stats pill shows its pH). */
  region: string;
  ph: number;
  /** World units to the chamber (10 cm each). */
  goal: number;
  spawnGap: number;
  nutrient: number;
  bend: number;
  maxSpeed: number;
  pathSpin: number;
  /** Narration that cycles above the stats while flying. */
  lines: string[];
};

const L = (
  n: number,
  name: string,
  region: string,
  ph: number,
  spawnGap: number,
  nutrient: number,
  bend: number,
  maxSpeed: number,
  pathSpin: number,
  lines: string[],
): TunnelLevel => ({ n, name, region, ph, goal: 40, spawnGap, nutrient, bend, maxSpeed, pathSpin, lines });

export const TUNNEL_LEVELS: TunnelLevel[] = [
  L(1, "Down the hatch", "Throat", 6.9, 2.6, 0.68, 0.35, 1.5, 0, [
    "Pill-cam is live. Sali is doing great.",
    "Steer with the left stick. Throttle on the right.",
    "Teal cells are nutrients. Sweep them up.",
  ]),
  L(2, "Esophagus run", "Esophagus", 6.8, 2.3, 0.62, 0.5, 1.55, 0, [
    "Peristalsis ahead. Ride the waves.",
    "Green spiky ones are pathogens. Steer clear.",
    "Tap REV to back off a little.",
  ]),
  L(3, "Stomach gate", "Lower esophagus", 5.5, 2.1, 0.58, 0.6, 1.6, 0.15, [
    "The stomach gate is close.",
    "Acid levels rising. Stay sharp.",
  ]),
  L(4, "Acid bath", "Stomach", 2.0, 2.0, 0.55, 0.65, 1.6, 0.25, [
    "pH 2. The walls are wet with acid.",
    "Pathogens hide in the folds here.",
  ]),
  L(5, "The churn", "Stomach", 1.8, 1.9, 0.52, 0.8, 1.65, 0.35, [
    "The stomach is churning. Hold your line.",
    "Nutrient trails curve with the folds.",
  ]),
  L(6, "Pyloric gate", "Pylorus", 3.2, 1.8, 0.5, 0.85, 1.65, 0.4, [
    "A narrow gate into the small intestine.",
    "Easy on the throttle through the bends.",
  ]),
  L(7, "Duodenum", "Small intestine", 6.2, 1.8, 0.52, 0.9, 1.7, 0.4, [
    "Bile joins the stream. Visibility is good.",
    "Long corridor ahead. Build some speed.",
  ]),
  L(8, "Villi forest", "Small intestine", 7.0, 1.7, 0.5, 0.95, 1.7, 0.5, [
    "Millions of villi wave around you.",
    "Pathogens are circling now. Watch their spin.",
  ]),
  L(9, "Ileum", "Small intestine", 7.4, 1.65, 0.48, 1.0, 1.75, 0.55, [
    "The far end of the small intestine.",
    "One more chamber to the big bend.",
  ]),
  L(10, "Colon", "Large intestine", 6.6, 1.6, 0.47, 1.0, 1.75, 0.55, [
    "Wider walls, slower flow.",
    "Sweep the cells, dodge the spikes.",
  ]),
  L(11, "The bends", "Large intestine", 6.8, 1.55, 0.46, 1.1, 1.8, 0.6, [
    "Hard bends ahead. Steer early.",
    "Throttle down if it gets crowded.",
  ]),
  L(12, "Last chamber", "Large intestine", 7.0, 1.5, 0.45, 1.1, 1.8, 0.65, [
    "The final chamber. Bring the footage home.",
    "Sali's doctor is watching the feed.",
  ]),
];

export function tunnelLevel(n: number): TunnelLevel {
  const i = Math.max(1, Math.min(TUNNEL_LEVELS.length, Math.floor(n))) - 1;
  return TUNNEL_LEVELS[i];
}

/** What the scene needs for a level. */
export function sceneLevel(n: number) {
  const l = tunnelLevel(n);
  return {
    n: l.n,
    goal: l.goal,
    spawnGap: l.spawnGap,
    nutrient: l.nutrient,
    bend: l.bend,
    maxSpeed: l.maxSpeed,
    ph: l.ph,
    pathSpin: l.pathSpin,
    // share of pathogens placed where the capsule can reach them
    aim: Math.min(0.9, 0.45 + (l.n - 1) * 0.045),
  };
}

/** Centimetres in one level (goal x 10). */
export const CHAMBER_CM = 400;
