// Space — what each level asks of you, shown as a card when the
// level starts (new HUD). One goal line and one "how" line, written
// for a first-time player. Keep these in step with the mechanics in
// space-canvas.tsx.

export type StageCard = { goal: string; how: string };

export const STAGES: Record<number, StageCard> = {
  1: {
    goal: "Climb to orbit",
    how: "Sit tight while the rocket clears the pad.",
  },
  2: {
    goal: "Lock Earth's coordinates",
    how: "Tap LOCK EARTH by the throttle before the timer runs out. Practise steering with the pad and grab the cyan ink.",
  },
  3: {
    goal: "Thread the asteroid belt",
    how: "Steer into the gaps between rocks. Every 8 ink you grab repairs one life.",
  },
  4: {
    goal: "Dodge the satellites",
    how: "Satellites drift up or down as they pass. Watch where they're heading, not where they are.",
  },
  5: {
    goal: "Shake off the tagon",
    how: "Wiggle the pad (or the phone) fast, side to side and up and down, to fill the shake meter before your oxygen runs out.",
  },
  6: {
    goal: "Survive the debris, then the twin tagons",
    how: "Dodge the debris first. When two tagons land, keep wiggling until both let go.",
  },
  7: {
    goal: "Ride out the quasar bursts",
    how: "Bursts fly in from the top right. Move away the moment you hear the warning.",
  },
  8: {
    goal: "Cross the wreckage field",
    how: "Rocks and wrecks in every lane. Make small moves and keep a gap in sight.",
  },
  9: {
    goal: "Fight the black hole's pull",
    how: "It drags you toward it. Keep the throttle high and steer away. The longer you hold out, the bigger the bonus.",
  },
  10: {
    goal: "Dodge the micrometeorite swarms",
    how: "When the red warning flashes, steer the way it says within about a second.",
  },
  11: {
    goal: "Slip past the hive quietly",
    how: "Keep the throttle low so the heat meter stays out of the red. When SLINGSHOT shows, push to full.",
  },
  12: {
    goal: "Re-enter on your saved fix",
    how: "Keep the rocket inside the glowing corridor. If a tagon lands during the plasma, wiggle it off.",
  },
};

/** Seconds the card stays up at the start of a level. */
export const STAGE_CARD_SEC = 5;
