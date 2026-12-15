// Space — missions.
// -----------------------------------------------------------------
// The twelve levels in ./levels.ts are grouped into four missions of
// three levels each. A mission is one run: it starts at its first
// level and ends either when its last level is survived (cleared) or
// when the run ends early (failed). Nothing about the levels
// themselves changes; this file only decides where a run starts and
// where it stops.
//
// Progress is kept on the device (offline):
//   mee.space.missions.v1 = {
//     cleared: number[]            missions cleared at least once
//     best: { [mission]: number }  best score per mission
//     coordsLocked: boolean | null the Level 2 choice, carried into
//                                  Mission 04's re-entry
//   }

import AsyncStorage from "@react-native-async-storage/async-storage";

import { level } from "./levels";

export type Mission = {
  n: 1 | 2 | 3 | 4;
  name: string;
  /** One line for the mission list. */
  line: string;
  /** Two sentences for the briefing. */
  brief: string;
  first: number;
  last: number;
  /** 1..4 filled bars on the briefing. */
  difficulty: number;
};

export const MISSIONS: readonly Mission[] = [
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
] as const;

export function missionByN(n: number): Mission {
  return MISSIONS[Math.max(1, Math.min(MISSIONS.length, Math.floor(n))) - 1];
}

export function missionForLevel(lvl: number): Mission {
  return MISSIONS.find((m) => lvl >= m.first && lvl <= m.last) ?? MISSIONS[0];
}

/** Names of the three levels inside a mission, in order. */
export function missionLevels(m: Mission): string[] {
  const out: string[] = [];
  for (let i = m.first; i <= m.last; i++) out.push(level(i).name);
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

const KEY = "mee.space.missions.v1";
const EMPTY: MissionProgress = { cleared: [], best: {}, coordsLocked: null };

let cache: MissionProgress | null = null;

export async function loadProgress(): Promise<MissionProgress> {
  if (cache) return cache;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const p = raw ? JSON.parse(raw) : null;
    cache = {
      cleared: Array.isArray(p?.cleared)
        ? p.cleared.filter((x: unknown) => typeof x === "number")
        : [],
      best: p && typeof p.best === "object" && p.best ? p.best : {},
      coordsLocked: typeof p?.coordsLocked === "boolean" ? p.coordsLocked : null,
    };
  } catch {
    cache = { ...EMPTY };
  }
  return cache;
}

/** Cached copy for a first paint without waiting on storage. */
export function progressNow(): MissionProgress | null {
  return cache;
}

export function isUnlocked(p: MissionProgress | null, n: number): boolean {
  if (n <= 1) return true;
  return !!p && p.cleared.includes(n - 1);
}

/** The first mission not cleared yet (4 once all are cleared). */
export function upNext(p: MissionProgress | null): number {
  for (const m of MISSIONS) if (!p || !p.cleared.includes(m.n)) return m.n;
  return 4;
}

export type MissionOutcome = {
  mission: number;
  cleared: boolean;
  score: number;
  /** Only set when the run went through Level 2's coordinate prompt. */
  coordsLocked?: boolean | null;
};

/** Saves a finished run. Returns whether it beat the mission's best. */
export async function saveOutcome(o: MissionOutcome): Promise<{
  newBest: boolean;
  best: number;
}> {
  const p = await loadProgress();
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
  cache = next;
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Storage failure keeps the in-memory copy for this session.
  }
  return { newBest, best: Math.max(prev, o.score) };
}

// ----------------------------------------------------------------- //
// "Open the mission list" hand-off                                   //
// ----------------------------------------------------------------- //
// The play screen's Missions buttons go back to the start page and
// ask it to open the mission list straight away.

let openMissionsOnReturn = false;
export function requestMissionList() {
  openMissionsOnReturn = true;
}
export function takeMissionListRequest(): boolean {
  const v = openMissionsOnReturn;
  openMissionsOnReturn = false;
  return v;
}
