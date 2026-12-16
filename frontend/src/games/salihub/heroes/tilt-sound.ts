// SALIHUB living heroes — tilt sounds.
// -----------------------------------------------------------------
// Each game answers a deliberate tilt with its own short, soft sound
// and a light haptic, every single time, so the gesture always feels
// the same:
//
//   land        tilt right → engine revs up · tilt left → it eases off
//   high-seas   a water swish as the boat heels
//   air         a soft rush of wind as the jet banks
//   space       a low ignition rumble as the rocket wakes
//   underwater  a sonar ping with a few bubbles
//   innards     a soft squishy bloop
//   bonus       a wobbly little boing as the germ slides
//
// Two players per sound alternate, so a quick tilt back and forth
// never cuts the previous sound off mid-way.

import { soundOn } from "../sound-prefs";
import { createAudioPlayer, type AudioPlayer } from "expo-audio";
import { useCallback, useEffect } from "react";

import { feel } from "../feel";

const S = {
  surge: require("../../../../assets/sounds/salihub/tilt/tilt-land-surge.m4a"),
  ease: require("../../../../assets/sounds/salihub/tilt/tilt-land-ease.m4a"),
  sea: require("../../../../assets/sounds/salihub/tilt/tilt-sea.m4a"),
  air: require("../../../../assets/sounds/salihub/tilt/tilt-air.m4a"),
  space: require("../../../../assets/sounds/salihub/tilt/tilt-space.m4a"),
  underwater: require("../../../../assets/sounds/salihub/tilt/tilt-underwater.m4a"),
  innards: require("../../../../assets/sounds/salihub/tilt/tilt-innards.m4a"),
  bonus: require("../../../../assets/sounds/salihub/tilt/tilt-bonus.m4a"),
} as const;

const SOUNDS: Record<string, { pos: number; neg: number }> = {
  land: { pos: S.surge, neg: S.ease },
  "high-seas": { pos: S.sea, neg: S.sea },
  air: { pos: S.air, neg: S.air },
  space: { pos: S.space, neg: S.space },
  underwater: { pos: S.underwater, neg: S.underwater },
  innards: { pos: S.innards, neg: S.innards },
  bonus: { pos: S.bonus, neg: S.bonus },
};

const VOLUME = 0.75;

// Players live outside React (created once per sound, kept for the
// session) so they are already decoded the second time you visit.
const pools = new Map<number, AudioPlayer[]>();
function pool(src: number): AudioPlayer[] {
  let p = pools.get(src);
  if (!p) {
    p = [];
    for (let i = 0; i < 2; i++) {
      try {
        const pl = createAudioPlayer(src);
        pl.volume = VOLUME;
        p.push(pl);
      } catch {
        // never fatal
      }
    }
    pools.set(src, p);
  }
  return p;
}
let flip = 0;

function play(src: number) {
  if (!soundOn()) return;
  const p = pool(src);
  if (p.length === 0) return;
  flip = (flip + 1) % p.length;
  const pl = p[flip];
  try {
    if (!pl.isLoaded) return;
    pl.seekTo(0).catch(() => {});
    pl.play();
  } catch {
    // never fatal
  }
}

/** Returns a stable `(dir) => void` that plays the game's tilt cue. */
export function useTiltSound(slug: string): (dir: -1 | 1) => void {
  const set = SOUNDS[slug] ?? SOUNDS.air;
  // Warm this game's players as soon as the scene mounts.
  useEffect(() => {
    pool(set.pos);
    pool(set.neg);
  }, [set]);
  return useCallback(
    (dir: -1 | 1) => {
      feel("select");
      play(dir > 0 ? set.pos : set.neg);
    },
    [set],
  );
}
