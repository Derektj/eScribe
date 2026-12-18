// HIGH SEAS — layered race sound.
// -----------------------------------------------------------------
// Loops mixed live, plus short cues for the moments:
//
//   idle / low / mid / high   the quad outboards, crossfaded by speed
//                             (same weights as the original High Seas)
//   sea                       wash and hull slap, rising with speed
//   rain                      only in the storm (level 3)
//   cues                      start lights, horn on GO, buoy ding on a
//                             gate, crash on a missed gate, bow splash,
//                             thunder, REV click, finish chime
//
// Engine and cue sounds are the original High Seas placeholders
// (scripts/generate_high_seas_sfx.py). Sea, rain and thunder are new
// placeholders (scripts/generate_high_seas_race_sfx.py). Licensed
// recordings can replace them file for file.
//
// Obeys the SaliHub Games sound switch and High Seas' own mute and
// volume (Pause). Every level change is smoothed, so nothing clicks.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { createAudioPlayer, type AudioPlayer } from "expo-audio";
import { useSyncExternalStore } from "react";

import { gamesOn, subscribe as subscribeGames } from "@/src/games/salihub/sound-prefs";
import { onSeasEvent, readSeas, readSeasInput, type SeasEvent } from "./bus";

// ---------------------------------------------------------------- prefs
export type SeasSoundPrefs = { muted: boolean; volume: number };
const KEY = "mee.highseas.sound.v1";
let prefs: SeasSoundPrefs = { muted: false, volume: 0.8 };
const prefListeners = new Set<() => void>();
let prefsLoaded = false;
function loadPrefs() {
  if (prefsLoaded) return;
  prefsLoaded = true;
  AsyncStorage.getItem(KEY)
    .then((v) => {
      if (v) setSeasSound({ ...prefs, ...(JSON.parse(v) as Partial<SeasSoundPrefs>) }, false);
    })
    .catch(() => {});
}
export function setSeasSound(next: SeasSoundPrefs, save = true) {
  prefs = { muted: !!next.muted, volume: Math.max(0, Math.min(1, next.volume)) };
  if (save) AsyncStorage.setItem(KEY, JSON.stringify(prefs)).catch(() => {});
  prefListeners.forEach((l) => l());
}
export function useSeasSoundPrefs(): SeasSoundPrefs {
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
type Loop = "idle" | "low" | "mid" | "high" | "sea" | "rain";
type Cue = "light" | "horn" | "buoy" | "crash" | "splash" | "thunder" | "rev" | "victory";

const LOOP_SRC: Record<Loop, number> = {
  idle: require("@/assets/sounds/high-seas/idle.wav"),
  low: require("@/assets/sounds/high-seas/outboards-low.wav"),
  mid: require("@/assets/sounds/high-seas/outboards-mid.wav"),
  high: require("@/assets/sounds/high-seas/outboards-high.wav"),
  sea: require("@/assets/sounds/high-seas/race/sea.wav"),
  rain: require("@/assets/sounds/high-seas/race/rain.wav"),
};
const CUE_SRC: Record<Cue, number> = {
  light: require("@/assets/sounds/salihub/innards/beep.wav"),
  horn: require("@/assets/sounds/high-seas/horn.wav"),
  buoy: require("@/assets/sounds/high-seas/buoy-ding.wav"),
  crash: require("@/assets/sounds/high-seas/crash.wav"),
  splash: require("@/assets/sounds/high-seas/splash.wav"),
  thunder: require("@/assets/sounds/high-seas/race/thunder.wav"),
  rev: require("@/assets/sounds/salihub/innards/rev.wav"),
  victory: require("@/assets/sounds/high-seas/victory.wav"),
};
const CUE_VOL: Record<Cue, number> = {
  light: 0.5,
  horn: 0.7,
  buoy: 0.5,
  crash: 0.7,
  splash: 0.45,
  thunder: 0.85,
  rev: 0.4,
  victory: 0.7,
};

const LOOPS: Loop[] = ["idle", "low", "mid", "high", "sea", "rain"];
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
export function warmSeasSound() {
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
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

function tick() {
  const m = held || !running ? 0 : master();
  const tele = readSeas();
  const inp = readSeasInput();
  const s = clamp01(tele.knots / 42);
  const rev = inp.rev ? 0.85 : 1;
  const target: Record<Loop, number> = {
    idle: m * clamp01(1 - s * 1.6) * 0.5,
    low: m * clamp01(1 - Math.abs(s - 0.3) * 3) * 0.65 * rev,
    mid: m * clamp01(1 - Math.abs(s - 0.6) * 3) * 0.7 * rev,
    high: m * clamp01(1 - Math.abs(s - 0.95) * 3) * 0.75,
    sea: m * (0.16 + 0.34 * s + (tele.level === 3 ? 0.12 : 0)),
    rain: tele.level === 3 ? m * 0.42 : 0,
  };
  let quiet = true;
  LOOPS.forEach((key) => {
    const p = loops[key];
    if (!p) return;
    level[key] = ease(level[key], target[key], 0.12);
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

function cue(c: Cue, gain = 1) {
  const m = master();
  if (!m || held) return;
  const p = cues[c];
  if (!p) return;
  try {
    p.volume = Math.min(1, CUE_VOL[c] * m * gain);
    p.seekTo(0);
    p.play();
  } catch {}
}

const EVENT_CUE: Partial<Record<SeasEvent, Cue>> = {
  light: "light",
  go: "horn",
  gate: "buoy",
  miss: "crash",
  splash: "splash",
  thunder: "thunder",
  rev: "rev",
  finish: "victory",
};

export function startSeasSound() {
  loadPrefs();
  players();
  running = true;
  held = false;
  if (!offEvents)
    offEvents = onSeasEvent((e, v) => {
      const c = EVENT_CUE[e];
      if (c) cue(c, typeof v === "number" ? v : 1);
    });
  if (!offGames) offGames = subscribeGames(() => tick());
  if (tickId == null) tickId = setInterval(tick, 40);
}

/** Pause and resume: everything glides down and back up. */
export function holdSeasSound(h: boolean) {
  held = h;
  if (h)
    (Object.values(cues) as AudioPlayer[]).forEach((p) => {
      try {
        p.pause();
      } catch {}
    });
}

/** Leaving the game: fade out, then stop. */
export function stopSeasSound() {
  running = false;
  offEvents?.();
  offEvents = null;
  offGames?.();
  offGames = null;
  if (tickId == null) tickId = setInterval(tick, 40);
}
