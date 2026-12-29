// HIGH SEAS — race rules from the approved rules card.
// -----------------------------------------------------------------
// 21 laps, 4 marks (M1-M4) a lap. Each gate passed scores +10, each
// gate missed costs one of three hearts. The race's three levels are
// laps 1-7 (dawn), 8-14 (midday) and 15-21 (storm at dusk); reaching
// a new level gives one heart back.
//
// At the finish:
//   podium        30 / 20 / 10 for 1st / 2nd / 3rd
//   lap speed     +30 fastest lap of the race, +20 second-fastest
//   every 7 laps  the average knots over those laps, as raw points
//
// The three rival boats race out of sight: their lap times come from
// the leg's pace and a seeded wobble, so a race can be won, lost or
// replayed fairly.

export const LAPS = 21;
export const MARKS = 4;
export const LAPS_PER_LEVEL = 7;
export const GATE_POINTS = 10;
export const PODIUM = [30, 20, 10];
export const FASTEST = [30, 20];

export function levelOfLap(lap: number) {
  return Math.max(1, Math.min(3, Math.floor((lap - 1) / LAPS_PER_LEVEL) + 1));
}
export function firstLapOf(level: number) {
  return (Math.max(1, Math.min(3, level)) - 1) * LAPS_PER_LEVEL + 1;
}

/** Rival base lap times (s) per leg. A clean full-throttle lap on leg 1
 *  is about 12.5 s, so the leader needs a tidy line to beat. */
const RIVAL_PACE: number[][] = [
  [13.7, 14.3, 15.0],
  [13.3, 13.8, 14.4],
  [12.9, 13.4, 13.9],
  [12.6, 13.0, 13.5],
];
export const RIVAL_NAMES = ["Marlin", "Tern", "Kestrel"];

function seeded(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 100000) / 100000;
  };
}

/** Lap times for each rival over laps fromLap..LAPS. */
export function rivalLaps(leg: number, fromLap: number): number[][] {
  const pace = RIVAL_PACE[Math.max(0, Math.min(3, leg - 1))];
  const r = seeded(leg * 7919 + fromLap * 31);
  return pace.map((base) => {
    const laps: number[] = [];
    for (let lap = fromLap; lap <= LAPS; lap++) {
      let t = base + (r() - 0.5) * 0.7;
      if (lap === fromLap) t += 1.2; // standing start
      if (levelOfLap(lap) === 3) t += 0.25; // the storm slows everyone
      laps.push(t);
    }
    return laps;
  });
}

export type RaceResult = {
  position: number; // 1..4
  podium: number;
  fastestRank: number; // 1..4 by best lap
  fastest: number;
};

export function settleRace(leg: number, fromLap: number, playerLaps: number[]): RaceResult {
  const rivals = rivalLaps(leg, fromLap);
  const sum = (a: number[]) => a.reduce((s, v) => s + v, 0);
  const mine = sum(playerLaps);
  const position = 1 + rivals.filter((l) => sum(l) < mine).length;
  const myBest = playerLaps.length ? Math.min(...playerLaps) : Infinity;
  const fastestRank = 1 + rivals.filter((l) => Math.min(...l) < myBest).length;
  return {
    position,
    podium: PODIUM[position - 1] ?? 0,
    fastestRank,
    fastest: FASTEST[fastestRank - 1] ?? 0,
  };
}

export function fmtLap(t: number) {
  const m = Math.floor(t / 60);
  const s = t % 60;
  return `${m}:${s < 10 ? "0" : ""}${s.toFixed(1)}`;
}

export function ordinal(n: number) {
  return n === 1 ? "1st" : n === 2 ? "2nd" : n === 3 ? "3rd" : `${n}th`;
}
