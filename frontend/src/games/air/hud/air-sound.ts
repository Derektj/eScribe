// AIR — layered flight sound.
// -----------------------------------------------------------------
// Seven loops mixed live, plus short cues for the big moments:
//
//   airport  apron ambience while parked and rolling; fades out as
//            the jet climbs away (crossfades into the wind)
//   engine   turbofan recorded at idle, mid and full power; the
//            throttle crossfades between the three (spool-up is the
//            engine itself winding up). Playback speed never changes:
//            speed changes step and warble on phones.
//   rumble   tyres on concrete at a slow roll and at speed,
//            crossfaded with ground speed; gone the moment the wheels
//            leave the runway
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
type Loop = "airport" | "engineIdle" | "engineMid" | "engineFull" | "rumbleSlow" | "rumbleFast" | "wind";
type Cue = "radioCleared" | "radioRotate" | "brakes" | "gear" | "clouds" | "warn" | "hit";

const LOOP_SRC: Record<Loop, number> = {
  airport: require("@/assets/sounds/salihub/air/airport.wav"),
  engineIdle: require("@/assets/sounds/salihub/air/engine-idle.wav"),
  engineMid: require("@/assets/sounds/salihub/air/engine-mid.wav"),
  engineFull: require("@/assets/sounds/salihub/air/engine-full.wav"),
  rumbleSlow: require("@/assets/sounds/salihub/air/rumble-slow.wav"),
  rumbleFast: require("@/assets/sounds/salihub/air/rumble-fast.wav"),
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
const LOOPS: Loop[] = ["airport", "engineIdle", "engineMid", "engineFull", "rumbleSlow", "rumbleFast", "wind"];
const level = Object.fromEntries(LOOPS.map((k) => [k, 0])) as Record<Loop, number>;
// Last volume actually sent to each player (writes only on a real change).
const sent = Object.fromEntries(LOOPS.map((k) => [k, -1])) as Record<Loop, number>;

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

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
/** Equal-power weights for a 0..1 position across three layers. */
function three(u: number): [number, number, number] {
  if (u <= 0.5) {
    const k = (u / 0.5) * (Math.PI / 2);
    return [Math.cos(k), Math.sin(k), 0];
  }
  const k = ((u - 0.5) / 0.5) * (Math.PI / 2);
  return [0, Math.cos(k), Math.sin(k)];
}

function tick() {
  const live = readAirLive();
  const m = held || !running ? 0 : master();
  const thrust = clamp01(live.thrust);
  const speed = Math.max(0, Math.min(1.2, live.speed));
  const eng = m * (0.12 + 0.3 * thrust);
  const [ei, em, ef] = three(thrust);
  const roll = live.ground ? m * 0.55 * Math.min(1, speed * 2.2) : 0;
  const fast = clamp01(speed * 1.6) * (Math.PI / 2);
  const target: Record<Loop, number> = {
    airport: m * 0.38 * live.airport,
    engineIdle: eng * ei,
    engineMid: eng * em,
    engineFull: eng * ef,
    rumbleSlow: roll * Math.cos(fast),
    rumbleFast: roll * Math.sin(fast),
    wind: m * (0.05 + 0.26 * Math.min(1, speed)) * (1 - live.airport * 0.85),
  };
  let quiet = true;
  LOOPS.forEach((k) => {
    const p = loops[k];
    if (!p) return;
    // Rumble cuts quicker at liftoff; everything else glides.
    const off = !live.ground && (k === "rumbleSlow" || k === "rumbleFast");
    level[k] = ease(level[k], target[k], off ? 0.2 : 0.1);
    if (level[k] > 0) quiet = false;
    try {
      // Tiny steps are inaudible; skipping them keeps the native
      // player from being poked 25 times a second for nothing.
      if (Math.abs(level[k] - sent[k]) > 0.002 || (level[k] === 0 && sent[k] !== 0)) {
        sent[k] = level[k];
        p.volume = level[k];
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
  if (tickId == null) tickId = setInterval(tick, 40);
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
  if (tickId == null) tickId = setInterval(tick, 40);
}
