// AIR — layered flight sound.
// -----------------------------------------------------------------
// Four loops mixed live, plus short cues for the big moments:
//
//   airport  apron ambience while parked and rolling; fades out as
//            the jet climbs away (crossfades into the wind)
//   engine   turbofan roar + whine; its pitch and level follow the
//            throttle (spool-up is the engine itself winding up)
//   rumble   tyres on concrete, faster and louder with ground speed;
//            gone the moment the wheels leave the runway
//   wind     airflow over the canopy, rises with airspeed
//   cues     radio clearance and "rotate" (the game's own ATC voice,
//            through a headset radio), brakes off, gear up, clouds,
//            caution chime, hit
//
// Placeholder sounds are original (numpy, project files
// salihub/air/sound/air.py). Jovic can drop licensed recordings in
// with the same names (see salihub/air/sound/README.md).
//
// Obeys the SaliHub Games sound switch and Air's own mute + volume
// (Pause). All level changes are smoothed, so nothing ever clicks.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { createAudioPlayer, type AudioPlayer } from "expo-audio";
import { useSyncExternalStore } from "react";

import { gamesOn, subscribe as subscribeGames } from "@/src/games/salihub/sound-prefs";
import { onAirEvent, readAirLive, type AirEvent } from "./bus";

// ---------------------------------------------------------------- prefs
export type AirSoundPrefs = { muted: boolean; volume: number };
const KEY = "mee.air.sound.v1";
let prefs: AirSoundPrefs = { muted: false, volume: 0.8 };
const prefListeners = new Set<() => void>();
let prefsLoaded = false;
function loadPrefs() {
  if (prefsLoaded) return;
  prefsLoaded = true;
  AsyncStorage.getItem(KEY)
    .then((v) => {
      if (v) setAirSound({ ...prefs, ...(JSON.parse(v) as Partial<AirSoundPrefs>) }, false);
    })
    .catch(() => {});
}
export function setAirSound(next: AirSoundPrefs, save = true) {
  prefs = { muted: !!next.muted, volume: Math.max(0, Math.min(1, next.volume)) };
  if (save) AsyncStorage.setItem(KEY, JSON.stringify(prefs)).catch(() => {});
  prefListeners.forEach((l) => l());
}
export function useAirSoundPrefs(): AirSoundPrefs {
  return useSyncExternalStore(
    (l) => {
      prefListeners.add(l);
      return () => {
        prefListeners.delete(l);
      };
    },
    () => prefs,
    () => prefs,
  );
}
/** True when Air may make any sound at all. */
export function airSoundOn() {
  return gamesOn() && !prefs.muted && prefs.volume > 0;
}
const master = () => (airSoundOn() ? prefs.volume : 0);

// ---------------------------------------------------------------- players
type Loop = "airport" | "engine" | "rumble" | "wind";
type Cue = "radioCleared" | "radioRotate" | "brakes" | "gear" | "clouds" | "warn" | "hit";

const LOOP_SRC: Record<Loop, number> = {
  airport: require("@/assets/sounds/salihub/air/airport.wav"),
  engine: require("@/assets/sounds/salihub/air/engine.wav"),
  rumble: require("@/assets/sounds/salihub/air/rumble.wav"),
  wind: require("@/assets/sounds/salihub/air/wind.wav"),
};
const CUE_SRC: Record<Cue, number> = {
  radioCleared: require("@/assets/sounds/salihub/air/radio-cleared.m4a"),
  radioRotate: require("@/assets/sounds/salihub/air/radio-rotate.m4a"),
  brakes: require("@/assets/sounds/salihub/air/brakes.m4a"),
  gear: require("@/assets/sounds/salihub/air/gear.m4a"),
  clouds: require("@/assets/sounds/salihub/air/clouds.m4a"),
  warn: require("@/assets/sounds/salihub/air/warn.m4a"),
  hit: require("@/assets/sounds/salihub/air/hit.m4a"),
};
const CUE_VOL: Record<Cue, number> = {
  radioCleared: 0.8,
  radioRotate: 0.8,
  brakes: 0.45,
  gear: 0.6,
  clouds: 0.5,
  warn: 0.45,
  hit: 0.6,
};

const loops: Partial<Record<Loop, AudioPlayer>> = {};
const cues: Partial<Record<Cue, AudioPlayer>> = {};
const level: Record<Loop, number> = { airport: 0, engine: 0, rumble: 0, wind: 0 };
const rate: Record<Loop, number> = { airport: 1, engine: 1, rumble: 1, wind: 1 };

function make(src: number, loop: boolean): AudioPlayer | null {
  try {
    const p = createAudioPlayer(src);
    p.loop = loop;
    p.volume = 0;
    return p;
  } catch {
    return null;
  }
}
function players() {
  (Object.keys(LOOP_SRC) as Loop[]).forEach((k) => {
    if (!loops[k]) loops[k] = make(LOOP_SRC[k], true) ?? undefined;
  });
  (Object.keys(CUE_SRC) as Cue[]).forEach((k) => {
    if (!cues[k]) cues[k] = make(CUE_SRC[k], false) ?? undefined;
  });
}

/** Load everything ahead (call from a tap: it also unlocks audio on
 *  browsers, which only allow sound after the player touches). */
export function warmAirSound() {
  loadPrefs();
  players();
  // A silent play inside the tap unlocks each player; the mixer takes
  // over (or pauses them) on its next tick.
  (Object.values(loops) as AudioPlayer[]).forEach((p) => {
    try {
      p.volume = 0;
      if (!p.playing) {
        p.play();
        if (!running) p.pause();
      }
    } catch {}
  });
}

// ---------------------------------------------------------------- mixer
let running = false;
let held = false;
let tickId: ReturnType<typeof setInterval> | null = null;
let offEvents: (() => void) | null = null;
let offGames: (() => void) | null = null;

const ease = (cur: number, to: number, k: number) => {
  const v = cur + (to - cur) * k;
  return Math.abs(to - v) < 0.003 ? to : v;
};

function tick() {
  const live = readAirLive();
  const m = held || !running ? 0 : master();
  const thrust = Math.max(0, Math.min(1, live.thrust));
  const speed = Math.max(0, Math.min(1.2, live.speed));
  const target: Record<Loop, number> = {
    airport: m * 0.38 * live.airport,
    engine: m * (0.1 + 0.32 * thrust),
    rumble: live.ground ? m * 0.55 * Math.min(1, speed * 2.2) : 0,
    wind: m * (0.05 + 0.26 * Math.min(1, speed)) * (1 - live.airport * 0.85),
  };
  const nextRate: Record<Loop, number> = {
    airport: 1,
    engine: 0.72 + 0.55 * thrust + 0.08 * Math.min(1, speed),
    rumble: 0.7 + 0.9 * Math.min(1, speed * 1.6),
    wind: 0.85 + 0.35 * Math.min(1, speed),
  };
  let quiet = true;
  (Object.keys(loops) as Loop[]).forEach((k) => {
    const p = loops[k];
    if (!p) return;
    // Rumble cuts quicker at liftoff; everything else glides.
    level[k] = ease(level[k], target[k], k === "rumble" && !live.ground ? 0.25 : 0.12);
    if (level[k] > 0) quiet = false;
    try {
      p.volume = level[k];
      const r = Math.round(nextRate[k] * 40) / 40;
      if (r !== rate[k]) {
        rate[k] = r;
        p.setPlaybackRate(r);
      }
      if (level[k] > 0 && !p.playing) p.play();
    } catch {}
  });
  if (quiet && !running) {
    (Object.values(loops) as AudioPlayer[]).forEach((p) => {
      try {
        p.pause();
      } catch {}
    });
    if (tickId != null) clearInterval(tickId);
    tickId = null;
  }
}

function cue(c: Cue) {
  const m = master();
  if (!m || held) return;
  const p = cues[c];
  if (!p) return;
  try {
    p.volume = CUE_VOL[c] * m;
    p.seekTo(0);
    p.play();
  } catch {}
}

const EVENT_CUE: Partial<Record<AirEvent, Cue>> = {
  clearance: "radioCleared",
  rotate: "radioRotate",
  brakes: "brakes",
  gear: "gear",
  clouds: "clouds",
  warn: "warn",
  hit: "hit",
};

/** Start the mix for a flight (takeoff included). */
export function startAirSound() {
  loadPrefs();
  players();
  running = true;
  held = false;
  if (!offEvents)
    offEvents = onAirEvent((e) => {
      const c = EVENT_CUE[e];
      if (c) cue(c);
    });
  if (!offGames) offGames = subscribeGames(() => tick());
  if (tickId == null) tickId = setInterval(tick, 50);
}

/** Pause / resume: everything glides down and back up. */
export function holdAirSound(h: boolean) {
  held = h;
  if (h)
    (Object.values(cues) as AudioPlayer[]).forEach((p) => {
      try {
        p.pause();
      } catch {}
    });
}

/** Leaving the game: fade out, then stop. */
export function stopAirSound() {
  running = false;
  offEvents?.();
  offEvents = null;
  offGames?.();
  offGames = null;
  if (tickId == null) tickId = setInterval(tick, 50);
}
