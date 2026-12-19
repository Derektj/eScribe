// UNDERWATER — layered dive sound.
// -----------------------------------------------------------------
// Loops mixed live, plus short cues for the moments:
//
//   sea                     waves on the hull, only above water (launch)
//   deep                    deep-water room tone once under
//   idle / low / mid / high the thruster, crossfaded by speed
//   cues                    checklist beeps, winch, splash, release
//                           clunk, countdown, pearl chime, air bubbles,
//                           impacts, hull groan, low-oxygen warning,
//                           sonar ping, goal and victory
//
// Thruster and most cues are the original Underwater placeholders
// (assets/sounds/underwater). Ambience, winch, release and ping are
// new placeholders (scripts/underwater-dive-sfx.py); sea and splash
// come from High Seas. Licensed recordings can replace any file.
//
// Obeys the SaliHub Games sound switch and Underwater's own mute and
// volume (Pause). Every level change is smoothed, so nothing clicks.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { createAudioPlayer, type AudioPlayer } from "expo-audio";
import { useSyncExternalStore } from "react";

import { gamesOn, subscribe as subscribeGames } from "@/src/games/salihub/sound-prefs";
import { onDiveEvent, readDive, readDiveInput, type DiveEvent } from "./bus";

// ---------------------------------------------------------------- prefs
export type DiveSoundPrefs = { muted: boolean; volume: number };
const KEY = "mee.underwater.sound.v1";
let prefs: DiveSoundPrefs = { muted: false, volume: 0.8 };
const prefListeners = new Set<() => void>();
let prefsLoaded = false;
function loadPrefs() {
  if (prefsLoaded) return;
  prefsLoaded = true;
  AsyncStorage.getItem(KEY)
    .then((v) => {
      if (v) setDiveSound({ ...prefs, ...(JSON.parse(v) as Partial<DiveSoundPrefs>) }, false);
    })
    .catch(() => {});
}
export function setDiveSound(next: DiveSoundPrefs, save = true) {
  prefs = { muted: !!next.muted, volume: Math.max(0, Math.min(1, next.volume)) };
  if (save) AsyncStorage.setItem(KEY, JSON.stringify(prefs)).catch(() => {});
  prefListeners.forEach((l) => l());
}
export function useDiveSoundPrefs(): DiveSoundPrefs {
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
type Loop = "sea" | "deep" | "idle" | "low" | "mid" | "high";
type Cue = "beep" | "winch" | "splash" | "release" | "count" | "go" | "chime" | "bubble" | "impact" | "groan" | "warning" | "ping" | "victory";

const LOOP_SRC: Record<Loop, number> = {
  sea: require("@/assets/sounds/high-seas/race/sea.wav"),
  deep: require("@/assets/sounds/underwater/dive/ambience.wav"),
  idle: require("@/assets/sounds/underwater/idle.wav"),
  low: require("@/assets/sounds/underwater/thruster-low.wav"),
  mid: require("@/assets/sounds/underwater/thruster-mid.wav"),
  high: require("@/assets/sounds/underwater/thruster-high.wav"),
};
const CUE_SRC: Record<Cue, number> = {
  beep: require("@/assets/sounds/salihub/innards/beep.wav"),
  winch: require("@/assets/sounds/underwater/dive/winch.wav"),
  splash: require("@/assets/sounds/high-seas/splash.wav"),
  release: require("@/assets/sounds/underwater/dive/release.wav"),
  count: require("@/assets/sounds/underwater/chime.wav"),
  go: require("@/assets/sounds/underwater/bubble-rush.wav"),
  chime: require("@/assets/sounds/underwater/chime.wav"),
  bubble: require("@/assets/sounds/underwater/bubble.wav"),
  impact: require("@/assets/sounds/underwater/impact.wav"),
  groan: require("@/assets/sounds/underwater/groan.wav"),
  warning: require("@/assets/sounds/underwater/warning.wav"),
  ping: require("@/assets/sounds/underwater/dive/ping.wav"),
  victory: require("@/assets/sounds/underwater/victory.wav"),
};
const CUE_VOL: Record<Cue, number> = {
  beep: 0.4,
  winch: 0.55,
  splash: 0.7,
  release: 0.6,
  count: 0.45,
  go: 0.55,
  chime: 0.5,
  bubble: 0.55,
  impact: 0.75,
  groan: 0.6,
  warning: 0.5,
  ping: 0.28,
  victory: 0.7,
};

const LOOPS: Loop[] = ["sea", "deep", "idle", "low", "mid", "high"];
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
export function warmDiveSound() {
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
let above = true;
let tickId: ReturnType<typeof setInterval> | null = null;
let offEvents: (() => void) | null = null;
let offGames: (() => void) | null = null;

const ease = (cur: number, to: number, k: number) => {
  const v = cur + (to - cur) * k;
  return Math.abs(to - v) < 0.003 ? to : v;
};
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** The launch tells the mixer when the sub goes under. */
export function setDiveAbove(v: boolean) {
  above = v;
}

function tick() {
  const m = held || !running ? 0 : master();
  const tele = readDive();
  const inp = readDiveInput();
  const diving = tele.phase === "dive";
  const s = diving ? clamp01(tele.speed / 13.5) : 0;
  const rev = inp.rev ? 0.85 : 1;
  const target: Record<Loop, number> = {
    sea: above ? m * 0.5 : 0,
    deep: above ? 0 : m * 0.55,
    idle: diving ? m * clamp01(1 - s * 1.5) * 0.45 : 0,
    low: diving ? m * clamp01(1 - Math.abs(s - 0.3) * 3) * 0.55 * rev : 0,
    mid: diving ? m * clamp01(1 - Math.abs(s - 0.62) * 3) * 0.6 * rev : 0,
    high: diving ? m * clamp01(1 - Math.abs(s - 0.95) * 3) * 0.62 : 0,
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

const EVENT_CUE: Partial<Record<DiveEvent, Cue>> = {
  check: "beep",
  winch: "winch",
  splash: "splash",
  release: "release",
  count: "count",
  go: "go",
  pearl: "chime",
  air: "bubble",
  hit: "impact",
  breach: "groan",
  scrape: "groan",
  warn: "warning",
  goal: "chime",
  finish: "victory",
  rev: "beep",
  ping: "ping",
};

export function startDiveSound() {
  loadPrefs();
  players();
  running = true;
  held = false;
  if (!offEvents)
    offEvents = onDiveEvent((e, v) => {
      const c = EVENT_CUE[e];
      if (c) cue(c, typeof v === "number" ? v : 1);
    });
  if (!offGames) offGames = subscribeGames(() => tick());
  if (tickId == null) tickId = setInterval(tick, 40);
}

/** Pause and resume: everything glides down and back up. */
export function holdDiveSound(h: boolean) {
  held = h;
  if (h)
    (Object.values(cues) as AudioPlayer[]).forEach((p) => {
      try {
        p.pause();
      } catch {}
    });
}

/** Leaving the game: fade out, then stop. */
export function stopDiveSound() {
  running = false;
  above = true;
  offEvents?.();
  offEvents = null;
  offGames?.();
  offGames = null;
  if (tickId == null) tickId = setInterval(tick, 40);
}
