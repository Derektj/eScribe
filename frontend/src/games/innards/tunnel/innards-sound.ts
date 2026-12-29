// INNARDS — layered body sound.
// -----------------------------------------------------------------
// Five loops mixed live, plus short cues for the moments:
//
//   room       clinic room tone, only during the hospital intro
//   body       wet low ambience inside the body
//   heartCalm  Sali's heartbeat at 72 bpm
//   heartFast  the same heart at 112 bpm; the throttle crossfades
//              the two, so the pulse "rises" without changing
//              playback speed (speed changes warble on phones)
//   thrust     the capsule's hiss, rising with speed
//   cues       monitor beep, gulp, nutrient collect, pathogen hit,
//              chamber reached, REV click
//
// Placeholder sounds are original (numpy, project files
// salihub/innards/sound/innards.py). Licensed recordings can replace
// them file for file under assets/sounds/salihub/innards/.
//
// Obeys the SaliHub Games sound switch and Innards' own mute and
// volume (Pause). Every level change is smoothed, so nothing clicks.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { createAudioPlayer, type AudioPlayer } from "expo-audio";
import { useSyncExternalStore } from "react";

import { gamesOn, subscribe as subscribeGames } from "@/src/games/salihub/sound-prefs";
import { onInnardsEvent, readInnards, readInnardsInput, type InnardsEvent } from "./bus";

// ---------------------------------------------------------------- prefs
export type InnardsSoundPrefs = { muted: boolean; volume: number };
const KEY = "mee.innards.sound.v1";
let prefs: InnardsSoundPrefs = { muted: false, volume: 0.8 };
const prefListeners = new Set<() => void>();
let prefsLoaded = false;
function loadPrefs() {
  if (prefsLoaded) return;
  prefsLoaded = true;
  AsyncStorage.getItem(KEY)
    .then((v) => {
      if (v) setInnardsSound({ ...prefs, ...(JSON.parse(v) as Partial<InnardsSoundPrefs>) }, false);
    })
    .catch(() => {});
}
export function setInnardsSound(next: InnardsSoundPrefs, save = true) {
  prefs = { muted: !!next.muted, volume: Math.max(0, Math.min(1, next.volume)) };
  if (save) AsyncStorage.setItem(KEY, JSON.stringify(prefs)).catch(() => {});
  prefListeners.forEach((l) => l());
}
export function useInnardsSoundPrefs(): InnardsSoundPrefs {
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
function soundOn() {
  return gamesOn() && !prefs.muted && prefs.volume > 0;
}
const master = () => (soundOn() ? prefs.volume : 0);

// ---------------------------------------------------------------- players
type Loop = "room" | "body" | "heartCalm" | "heartFast" | "thrust";
type Cue = "beep" | "gulp" | "collect" | "hit" | "chamber" | "rev";

const LOOP_SRC: Record<Loop, number> = {
  room: require("@/assets/sounds/salihub/innards/room.wav"),
  body: require("@/assets/sounds/salihub/innards/body.wav"),
  heartCalm: require("@/assets/sounds/salihub/innards/heart-calm.wav"),
  heartFast: require("@/assets/sounds/salihub/innards/heart-fast.wav"),
  thrust: require("@/assets/sounds/salihub/innards/thrust.wav"),
};
const CUE_SRC: Record<Cue, number> = {
  beep: require("@/assets/sounds/salihub/innards/beep.wav"),
  gulp: require("@/assets/sounds/salihub/innards/gulp.wav"),
  collect: require("@/assets/sounds/salihub/innards/collect.wav"),
  hit: require("@/assets/sounds/salihub/innards/hit.wav"),
  chamber: require("@/assets/sounds/salihub/innards/chamber.wav"),
  rev: require("@/assets/sounds/salihub/innards/rev.wav"),
};
const CUE_VOL: Record<Cue, number> = {
  beep: 0.22,
  gulp: 0.8,
  collect: 0.55,
  hit: 0.75,
  chamber: 0.7,
  rev: 0.4,
};

const LOOPS: Loop[] = ["room", "body", "heartCalm", "heartFast", "thrust"];
const loops: Partial<Record<Loop, AudioPlayer>> = {};
const cues: Partial<Record<Cue, AudioPlayer>> = {};
const level = Object.fromEntries(LOOPS.map((k) => [k, 0])) as Record<Loop, number>;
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
  LOOPS.forEach((k) => {
    if (!loops[k]) loops[k] = make(LOOP_SRC[k], true) ?? undefined;
  });
  (Object.keys(CUE_SRC) as Cue[]).forEach((k) => {
    if (!cues[k]) cues[k] = make(CUE_SRC[k], false) ?? undefined;
  });
}

/** Load everything ahead. Call from a tap too: browsers only allow
 *  sound after the player touches something. */
export function warmInnardsSound() {
  loadPrefs();
  players();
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
  const m = held || !running ? 0 : master();
  const tele = readInnards();
  const inp = readInnardsInput();
  const intro = tele.phase === "intro";
  const thr = Math.max(0, Math.min(1, inp.thr));
  const k = thr * (Math.PI / 2);
  const heart = intro ? 0 : m * 0.55;
  const target: Record<Loop, number> = {
    room: intro ? m * 0.35 : 0,
    body: intro ? 0 : m * 0.42,
    heartCalm: heart * Math.cos(k),
    heartFast: heart * Math.sin(k),
    thrust: intro ? 0 : m * (0.04 + 0.3 * Math.min(1, tele.speed)),
  };
  let quiet = true;
  LOOPS.forEach((key) => {
    const p = loops[key];
    if (!p) return;
    level[key] = ease(level[key], target[key], 0.1);
    if (level[key] > 0) quiet = false;
    try {
      if (Math.abs(level[key] - sent[key]) > 0.002 || (level[key] === 0 && sent[key] !== 0)) {
        sent[key] = level[key];
        p.volume = level[key];
      }
      if (level[key] > 0 && !p.playing) p.play();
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

const EVENT_CUE: Partial<Record<InnardsEvent, Cue>> = {
  beep: "beep",
  gulp: "gulp",
  collect: "collect",
  hit: "hit",
  chamber: "chamber",
  rev: "rev",
};

export function startInnardsSound() {
  loadPrefs();
  players();
  running = true;
  held = false;
  if (!offEvents)
    offEvents = onInnardsEvent((e) => {
      const c = EVENT_CUE[e];
      if (c) cue(c);
    });
  if (!offGames) offGames = subscribeGames(() => tick());
  if (tickId == null) tickId = setInterval(tick, 40);
}

/** Pause and resume: everything glides down and back up. */
export function holdInnardsSound(h: boolean) {
  held = h;
  if (h)
    (Object.values(cues) as AudioPlayer[]).forEach((p) => {
      try {
        p.pause();
      } catch {}
    });
}

/** Leaving the game: fade out, then stop. */
export function stopInnardsSound() {
  running = false;
  offEvents?.();
  offEvents = null;
  offGames?.();
  offGames = null;
  if (tickId == null) tickId = setInterval(tick, 40);
}
