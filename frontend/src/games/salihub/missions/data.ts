// SaliHub — missions for every game.
// -----------------------------------------------------------------
// Each game's levels are grouped into missions of three. A mission
// is one run: it starts at its first level and ends when its last
// level is survived (cleared) or when the run ends early (failed).
// The levels themselves are untouched: this file only decides where
// a run starts and where it stops, and what each game calls it
// (Space flies Missions, Air flies Sorties, Land races Rounds...).
//
// Names and briefs are written from each game's own level table, so
// a mission only ever promises what its levels really contain.
//
// Progress is kept on the device (offline), one key per game:
//   mee.<slug>.missions.v1 = {
//     cleared: number[]            missions cleared at least once
//     best: { [mission]: number }  best score per mission
//     coordsLocked: boolean | null an early-level choice some games
//                                  carry into their last level
//   }

import AsyncStorage from "@react-native-async-storage/async-storage";

import { airLevel } from "@/src/games/air/levels";
import { bbgLevel } from "@/src/games/bonus/levels";
import { seaLevel } from "@/src/games/high-seas/levels";
import { innardsLevel } from "@/src/games/innards/levels";
import { landLevel } from "@/src/games/land/levels";
import { level as spaceLevel } from "@/src/games/space/levels";
import { uwLevel } from "@/src/games/underwater/levels";

export type Mission = {
  n: number;
  name: string;
  /** One line for the list. */
  line: string;
  /** Two or three sentences for the briefing. */
  brief: string;
  first: number;
  last: number;
  /** 1..4 filled bars. */
  difficulty: number;
};

export type MissionSet = {
  slug: string;
  /** Singular, upper case on screen: MISSION 03, SORTIE 02, ROUND 01. */
  unit: string;
  /** Page title: Missions, Sorties, Rounds... */
  title: string;
  eyebrow: string;
  /** Shown under the title before anything is cleared. */
  intro: string;
  /** Verb for the start button: "Start mission", "Take off"... */
  start: string;
  missions: readonly Mission[];
  levelName: (n: number) => string;
  /** Mission whose run decides the carried coordinate choice. */
  coordsFrom?: number;
  /** Mission that uses it, and how the briefing words it. */
  coordsFor?: {
    mission: number;
    locked: string;
    open: string;
    unknown: string;
  };
};

const set = (s: MissionSet) => s;

export const MISSION_SETS: Record<string, MissionSet> = {
  space: set({
    slug: "space",
    unit: "Mission",
    title: "Missions",
    eyebrow: "SPACE · ZERO-GRAVITY ADVENTURE",
    intro: "Four missions, three levels each.",
    start: "Start mission",
    levelName: (n) => spaceLevel(n).name,
    coordsFrom: 1,
    coordsFor: {
      mission: 4,
      locked: "Earth's coordinates: locked in Mission 01. Clear re-entry.",
      open: "Earth's coordinates: not locked in Mission 01. Blind re-entry.",
      unknown: "Earth's coordinates: not on file yet. Blind re-entry.",
    },
    missions: [
      {
        n: 1,
        name: "The Launch",
        line: "Lift off, settle into orbit and meet your first asteroid belt.",
        brief:
          "Open the throttle to leave the pad, then learn the controls in low orbit. Lock Earth's coordinates when asked: you will need them on the way home.",
        first: 1,
        last: 3,
        difficulty: 1,
      },
      {
        n: 2,
        name: "Close Encounters",
        line: "Moving satellites, then tagons that ride on your hull.",
        brief:
          "Satellites cross your corridor first. Then a tagon drops onto the canopy and your oxygen starts leaking: rock pitch and bank to shake it loose.",
        first: 4,
        last: 6,
        difficulty: 2,
      },
      {
        n: 3,
        name: "Deep Field",
        line: "A quasar, a wreckage belt and the pull of a black hole.",
        brief:
          "Dodge the quasar's bursts, thread a belt full of wrecks, then hold your throttle against the black hole. The longer you resist, the more it pays.",
        first: 7,
        last: 9,
        difficulty: 3,
      },
      {
        n: 4,
        name: "The Final Frontier",
        line: "Past the heliosphere and home again.",
        brief:
          "Fly the Long Dark by sound, slip past a sleeping tagon hive, then re-enter. The coordinates you locked in Mission 01 decide how clear the way home is.",
        first: 10,
        last: 12,
        difficulty: 4,
      },
    ],
  }),

  air: set({
    slug: "air",
    unit: "Sortie",
    title: "Sorties",
    eyebrow: "AIR · SINGLE-SEAT JET",
    intro: "Four sorties, three levels each.",
    start: "Take off",
    levelName: (n) => airLevel(n).name,
    coordsFrom: 1,
    coordsFor: {
      mission: 4,
      locked: "Field coordinates: locked in Sortie 01. Clean corridor home.",
      open: "Field coordinates: not locked in Sortie 01. Hazy corridor home.",
      unknown: "Field coordinates: not on file yet. Hazy corridor home.",
    },
    missions: [
      {
        n: 1,
        name: "Wheels Up",
        line: "Tower clearance, the circuit, then low through the valley.",
        brief:
          "Roll on the tower's call and lift the nose. Fly the airfield circuit and lock the field's coordinates in five seconds. Then hug the valley floor: the lower you fly, the more it pays.",
        first: 1,
        last: 3,
        difficulty: 1,
      },
      {
        n: 2,
        name: "Low and Fast",
        line: "A tight canyon, a jamming drone and a flock in the intake.",
        brief:
          "Thread the canyon close to the walls. A drone tags on and tries to jam your avionics. Then a sudden flock fouls the intake and the engine starts to limp.",
        first: 4,
        last: 6,
        difficulty: 2,
      },
      {
        n: 3,
        name: "Mayday",
        line: "One drone, then two, then the whole swarm.",
        brief:
          "A drone shadows you with lasers and guns. A second one joins and you call mayday. Then the full swarm arrives: survive as long as you can.",
        first: 7,
        last: 9,
        difficulty: 3,
      },
      {
        n: 4,
        name: "Coming Home",
        line: "A ruined engine, the jam map and the corridor home.",
        brief:
          "Fly a dead engine through lag and flickering avionics. Read the swarm's jam map and keep to the quiet bands. Then the re-entry corridor, clean only if you locked the field in Sortie 01.",
        first: 10,
        last: 12,
        difficulty: 4,
      },
    ],
  }),

  land: set({
    slug: "land",
    unit: "Round",
    title: "The Season",
    eyebrow: "LAND · PEN-SKETCH F1",
    intro: "Four rounds, three levels each.",
    start: "To the grid",
    levelName: (n) => landLevel(n).name,
    missions: [
      {
        n: 1,
        name: "Grid Walk",
        line: "Warm up, five red lights, then three chicanes.",
        brief:
          "Warm the car, test the pedals and roll to the grid. Red, yellow, green: launch. Then three chicanes back to back while you find your line.",
        first: 1,
        last: 3,
        difficulty: 1,
      },
      {
        n: 2,
        name: "Air and Elbows",
        line: "Water jumps, dirty rivals and the banked velodrome.",
        brief:
          "Hit the water spots fast enough to fly and stick the landing. Rivals turn dirty, so your mirrors matter now. Then hold the top of the banking against two bullies.",
        first: 4,
        last: 6,
        difficulty: 2,
      },
      {
        n: 3,
        name: "Mirrors Off",
        line: "Boxed in, bumped hard, then the last lap.",
        brief:
          "Lose a side mirror and get boxed in by two rivals. Dirty bumping at speed takes the other one. Then the last lap: best lap, best average and lowest total all score.",
        first: 7,
        last: 9,
        difficulty: 3,
      },
      {
        n: 4,
        name: "The Title",
        line: "Blind, the grudge, and the championship.",
        brief:
          "A 21-lap sprint with no mirrors: trust the sound and the arc. A one-on-one with a rival who copies your overtakes. Then the eight-lap finale with points, a pit stop and tyre choice.",
        first: 10,
        last: 12,
        difficulty: 4,
      },
    ],
  }),

  innards: set({
    slug: "innards",
    unit: "Passage",
    title: "Passages",
    eyebrow: "INNARDS · PILL-CAM EXPEDITION",
    intro: "Four passages, three levels each.",
    start: "Swallow the pill",
    levelName: (n) => innardsLevel(n).name,
    missions: [
      {
        n: 1,
        name: "Swallowed",
        line: "The plate, the pill and the long drop down.",
        brief:
          "Two men, a glass of water, a green pill and a grey one. Ride the swallow down the esophagus and drop a homing beacon if you can. In the stomach, grab the sample pods for the archive.",
        first: 1,
        last: 3,
        difficulty: 1,
      },
      {
        n: 2,
        name: "Through the Gate",
        line: "Acid in the stomach, a ledge, then the flush.",
        brief:
          "Stomach acid eats the hull: rev out before it melts through. Sit it out on the ledge past the stomach gate. Then fresh water flushes you deep into the small intestine.",
        first: 4,
        last: 6,
        difficulty: 2,
      },
      {
        n: 3,
        name: "Breach",
        line: "Through the gut wall, and the fork that decides your fate.",
        brief:
          "Stab through the villi into the submucosa. Rev before the wave to enter the bloodstream, or idle and ride the gut. Then the immune swarm comes for the hull, or a worm spits you free.",
        first: 7,
        last: 9,
        difficulty: 3,
      },
      {
        n: 4,
        name: "The Other Side",
        line: "Go back in, guard the grey pill, face the mirror.",
        brief:
          "Re-enter the body knowing what you know now. Meet the grey pill's craft and brace to shield it through three hazards. Then the mirror flips: the other man is awake too.",
        first: 10,
        last: 12,
        difficulty: 4,
      },
    ],
  }),

  "high-seas": set({
    slug: "high-seas",
    unit: "Leg",
    title: "Race legs",
    eyebrow: "HIGH SEAS · WATERCOLOUR SPEEDBOAT",
    intro: "Four legs, three levels each.",
    start: "Cast off",
    levelName: (n) => seaLevel(n).name,
    missions: [
      {
        n: 1,
        name: "Out of the Marina",
        line: "A warm-up lap, the air horn, then open water.",
        brief:
          "Idle out of the marina on quad outboards for one warm-up lap. The start-line horn sounds. Then a wide channel with sparse buoys: find your lane.",
        first: 1,
        last: 3,
        difficulty: 1,
      },
      {
        n: 2,
        name: "Rough Water",
        line: "A buoy chicane, dirty rivals and the ocean swell.",
        brief:
          "Chop builds and the buoys zig-zag: thread the gaps. Rivals start blocking, so all four motors matter. Then big swells and no rivals, just the buoys at speed.",
        first: 4,
        last: 6,
        difficulty: 2,
      },
      {
        n: 3,
        name: "Storm Leg",
        line: "The narrows, a squall and the chequered buoy.",
        brief:
          "Lanes shrink and two rivals try to box you in. Driving spray and wave-bumps shove you sideways. Then the final sprint: all four motors, full throttle, home.",
        first: 7,
        last: 9,
        difficulty: 3,
      },
      {
        n: 4,
        name: "The Long Way Back",
        line: "Blind water, the grudge and a fuel-clock run home.",
        brief:
          "A dark leg with no mirrors: sonar is your only read on the pack. Three laps against one rival who has been watching you. Then fuel is the clock and the course is yours to find.",
        first: 10,
        last: 12,
        difficulty: 4,
      },
    ],
  }),

  underwater: set({
    slug: "underwater",
    unit: "Dive",
    title: "Dives",
    eyebrow: "UNDERWATER · MINI-SUB DESCENT",
    intro: "Three dives, three levels each.",
    start: "Dive",
    levelName: (n) => uwLevel(n).name,
    missions: [
      {
        n: 1,
        name: "Shakedown",
        line: "Off the cradle, a surface test, then the shallows.",
        brief:
          "The cradle lowers and the sub detaches. Get a feel for the controls on the surface and lock the mothership's beacon. Then descend past friendly schools as the floor rises and falls.",
        first: 1,
        last: 3,
        difficulty: 1,
      },
      {
        n: 2,
        name: "Into the Dark",
        line: "Sharks in the canyon, a giant squid, a deep chase.",
        brief:
          "Lights on, sharks shadowing: keep the line. A giant squid locks on and you can't fight back, only weave. Then full thrust into the canyon, dodging rock and watching the mirror.",
        first: 4,
        last: 6,
        difficulty: 2,
      },
      {
        n: 3,
        name: "Breaking Surface",
        line: "A pike siege, an emergency ascent and a trawler's net.",
        brief:
          "Your lights draw a pike school and the canopy begins to crack. Rush up fast as the pike fall away with the pressure. Surface in a trawler's net and torch through before enforcement closes in.",
        first: 7,
        last: 9,
        difficulty: 4,
      },
    ],
  }),

  bonus: set({
    slug: "bonus",
    unit: "Room",
    title: "Room by room",
    eyebrow: "BABY BASHA GERM · HYGIENE OFFICER",
    intro: "Four rooms, three levels each, a boss in every one.",
    start: "Grab the rattle",
    levelName: (n) => bbgLevel(n).name,
    missions: [
      {
        n: 1,
        name: "The Nursery",
        line: "Playmat, crib rails and the Dust Bunny King.",
        brief:
          "Learn the rattle swing on the foam playmat. Jump the crib rails for the drool blobs. Then the changing-table showdown: pop his minions and wait for the Dust Bunny King's sneeze.",
        first: 1,
        last: 3,
        difficulty: 1,
      },
      {
        n: 2,
        name: "The Kitchen",
        line: "Highchair, countertop and Sir Spills-a-Lot.",
        brief:
          "Climb the highchair rungs under falling cheerios. On the slick granite, spills split when bashed: double-tap fast. Then smash Sir Spills-a-Lot's crumbs before he reabsorbs them.",
        first: 4,
        last: 6,
        difficulty: 2,
      },
      {
        n: 3,
        name: "The Bathroom",
        line: "Bathmat, towel rack and the Grime Reaper.",
        brief:
          "Skate past soap-scum germs among the floating ducks. Crack armoured mould spores with three quick taps. Then break the Grime Reaper's bubble shield and climb the shower curtain to crown him.",
        first: 7,
        last: 9,
        difficulty: 3,
      },
      {
        n: 4,
        name: "The Backyard",
        line: "Sandbox, patio jungle and Lord Influenza.",
        brief:
          "Sandcastles crumble under your feet as mutant fleas leap in. Climb the patio while sneeze clouds dodge your cursor. Then shatter Lord Influenza's armour with a Naptime Rush.",
        first: 10,
        last: 12,
        difficulty: 4,
      },
    ],
  }),
};

export function missionSet(slug: string): MissionSet | null {
  return MISSION_SETS[slug] ?? null;
}

export function missionByN(slug: string, n: number): Mission {
  const ms = MISSION_SETS[slug].missions;
  return ms[Math.max(1, Math.min(ms.length, Math.floor(n))) - 1];
}

/** Names of the levels inside a mission, in order. */
export function missionLevels(set: MissionSet, m: Mission): string[] {
  const out: string[] = [];
  for (let i = m.first; i <= m.last; i++) out.push(set.levelName(i));
  return out;
}

export const pad2 = (n: number) => (n < 10 ? `0${n}` : String(n));

// ----------------------------------------------------------------- //
// Progress                                                           //
// ----------------------------------------------------------------- //

export type MissionProgress = {
  cleared: number[];
  best: Record<string, number>;
  coordsLocked: boolean | null;
};

const keyOf = (slug: string) => `mee.${slug}.missions.v1`;
const cache: Record<string, MissionProgress> = {};

export async function loadProgress(slug: string): Promise<MissionProgress> {
  if (cache[slug]) return cache[slug];
  let p: MissionProgress;
  try {
    const raw = await AsyncStorage.getItem(keyOf(slug));
    const j = raw ? JSON.parse(raw) : null;
    p = {
      cleared: Array.isArray(j?.cleared)
        ? j.cleared.filter((x: unknown) => typeof x === "number")
        : [],
      best: j && typeof j.best === "object" && j.best ? j.best : {},
      coordsLocked: typeof j?.coordsLocked === "boolean" ? j.coordsLocked : null,
    };
  } catch {
    p = { cleared: [], best: {}, coordsLocked: null };
  }
  cache[slug] = p;
  return p;
}

/** Cached copy for a first paint without waiting on storage. */
export function progressNow(slug: string): MissionProgress | null {
  return cache[slug] ?? null;
}

export function isUnlocked(p: MissionProgress | null, n: number): boolean {
  if (n <= 1) return true;
  return !!p && p.cleared.includes(n - 1);
}

/** The first mission not cleared yet (the last one once all are). */
export function upNext(set: MissionSet, p: MissionProgress | null): number {
  for (const m of set.missions) if (!p || !p.cleared.includes(m.n)) return m.n;
  return set.missions.length;
}

export type MissionOutcome = {
  mission: number;
  cleared: boolean;
  score: number;
  /** Only set when the run went through the coordinate prompt. */
  coordsLocked?: boolean | null;
};

/** Saves a finished run. Returns whether it beat the mission's best. */
export async function saveOutcome(
  slug: string,
  o: MissionOutcome,
): Promise<{ newBest: boolean; best: number }> {
  const p = await loadProgress(slug);
  const key = String(o.mission);
  const prev = p.best[key] ?? 0;
  const newBest = o.score > prev;
  const next: MissionProgress = {
    cleared:
      o.cleared && !p.cleared.includes(o.mission)
        ? [...p.cleared, o.mission].sort((a, b) => a - b)
        : p.cleared,
    best: newBest ? { ...p.best, [key]: o.score } : p.best,
    coordsLocked:
      o.coordsLocked === undefined ? p.coordsLocked : o.coordsLocked,
  };
  cache[slug] = next;
  try {
    await AsyncStorage.setItem(keyOf(slug), JSON.stringify(next));
  } catch {
    // Storage failure keeps the in-memory copy for this session.
  }
  return { newBest, best: Math.max(prev, o.score) };
}

// ----------------------------------------------------------------- //
// "Open the mission list" hand-off                                   //
// ----------------------------------------------------------------- //
// The play screen's Missions buttons go back to the start page and
// ask it to open the list straight away.

let openListOnReturn = false;
export function requestMissionList() {
  openListOnReturn = true;
}
export function takeMissionListRequest(): boolean {
  const v = openListOnReturn;
  openListOnReturn = false;
  return v;
}
