// BABY BASHA GERM — layered night-house sound.
// -----------------------------------------------------------------
// Loops mixed live, plus short cues for the moments:
//
//   musicbox / rush   the lullaby; crossfades to the faster, sparkly
//                     one during a Naptime Rush
//   snore             Dad down the hall. It is the noise warning you
//                     hear: it thins as SHHH rises and stops at 80%
//   fridge            Kitchen hum and clock (louder by the fridge)
//   drip              Bathroom tap with tile echo
//   crickets / birds  Backyard; birds take over as dawn comes
//   cues              rattle squeak, plush thump, Mega whoomp, bubble
//                     pops, "uh-oh", the light switch, door creak and
//                     slippers of a Freeze, stars, combo, sneezes...
//
// All new sounds are placeholders made by
// scripts/generate_bbg_night_sfx.py; squeak, giggle and the cleanse
// chime are the original Baby Basha sounds. Licensed recordings can
// replace them file for file.
//
// Obeys the SaliHub Games sound switch and Baby Basha's own mute and
// volume (Pause). Every level change is smoothed, so nothing clicks.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { createAudioPlayer, type AudioPlayer } from "expo-audio";
import { useSyncExternalStore } from "react";

import {
  gamesOn,
  subscribe as subscribeGames,
} from "@/src/games/salihub/sound-prefs";
import { onBBGEvent, readBBG } from "./bus";

// ---------------------------------------------------------------- prefs
export type BBGSoundPrefs = { muted: boolean; volume: number };
const KEY = "mee.bbg.sound.v1";
let prefs: BBGSoundPrefs = { muted: false, volume: 0.8 };
const prefListeners = new Set<() => void>();
let prefsLoaded = false;
function loadPrefs() {
  if (prefsLoaded) return;
  prefsLoaded = true;
  AsyncStorage.getItem(KEY)
    .then((v) => {
      if (v)
        setBBGSound(
          { ...prefs, ...(JSON.parse(v) as Partial<BBGSoundPrefs>) },
          false,
        );
    })
    .catch(() => {});
}
export function setBBGSound(next: BBGSoundPrefs, save = true) {
  prefs = {
    muted: !!next.muted,
    volume: Math.max(0, Math.min(1, next.volume)),
  };
  if (save) AsyncStorage.setItem(KEY, JSON.stringify(prefs)).catch(() => {});
  prefListeners.forEach((l) => l());
}
export function useBBGSoundPrefs(): BBGSoundPrefs {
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

// ---------------------------------------------------------------- room
export type BBGRoom = "nursery" | "kitchen" | "bathroom" | "backyard";
let room: BBGRoom = "nursery";
export function setBBGRoom(r: BBGRoom) {
  room = r;
}

// ---------------------------------------------------------------- players
type Loop =
  | "musicbox"
  | "rushbox"
  | "snore"
  | "fridge"
  | "drip"
  | "crickets"
  | "birds";
export type BBGCue =
  | "squeak"
  | "giggle"
  | "cleanse"
  | "tick"
  | "notch"
  | "thump"
  | "whoomp"
  | "pop"
  | "uhoh"
  | "boing"
  | "step"
  | "stepTile"
  | "splash"
  | "switch"
  | "creak"
  | "slippers"
  | "safe"
  | "caught"
  | "star"
  | "combo"
  | "rush"
  | "sneeze"
  | "poof"
  | "clang"
  | "chime"
  | "alarm"
  | "crumble"
  | "beep"
  | "go"
  | "inhale";

const LOOP_SRC: Record<Loop, number> = {
  musicbox: require("@/assets/sounds/bonus/night/musicbox.wav"),
  rushbox: require("@/assets/sounds/bonus/night/musicbox-rush.wav"),
  snore: require("@/assets/sounds/bonus/night/snore.wav"),
  fridge: require("@/assets/sounds/bonus/night/fridge.wav"),
  drip: require("@/assets/sounds/bonus/night/drip.wav"),
  crickets: require("@/assets/sounds/bonus/night/crickets.wav"),
  birds: require("@/assets/sounds/bonus/night/birds.wav"),
};
const CUE_SRC: Record<BBGCue, number> = {
  squeak: require("@/assets/sounds/bonus/rattle-squeak.wav"),
  giggle: require("@/assets/sounds/bonus/giggle.wav"),
  cleanse: require("@/assets/sounds/bonus/cleanse-chime.wav"),
  tick: require("@/assets/sounds/bonus/night/tick.wav"),
  notch: require("@/assets/sounds/bonus/night/notch.wav"),
  thump: require("@/assets/sounds/bonus/night/thump.wav"),
  whoomp: require("@/assets/sounds/bonus/night/whoomp.wav"),
  pop: require("@/assets/sounds/bonus/night/pop.wav"),
  uhoh: require("@/assets/sounds/bonus/night/uhoh.wav"),
  boing: require("@/assets/sounds/bonus/night/boing.wav"),
  step: require("@/assets/sounds/bonus/night/step.wav"),
  stepTile: require("@/assets/sounds/bonus/night/step-tile.wav"),
  splash: require("@/assets/sounds/bonus/night/splash.wav"),
  switch: require("@/assets/sounds/bonus/night/switch.wav"),
  creak: require("@/assets/sounds/bonus/night/creak.wav"),
  slippers: require("@/assets/sounds/bonus/night/slippers.wav"),
  safe: require("@/assets/sounds/bonus/night/safe.wav"),
  caught: require("@/assets/sounds/bonus/night/caught.wav"),
  star: require("@/assets/sounds/bonus/night/star.wav"),
  combo: require("@/assets/sounds/bonus/night/combo.wav"),
  rush: require("@/assets/sounds/bonus/night/rush.wav"),
  sneeze: require("@/assets/sounds/bonus/night/sneeze.wav"),
  poof: require("@/assets/sounds/bonus/night/poof.wav"),
  clang: require("@/assets/sounds/bonus/night/clang.wav"),
  chime: require("@/assets/sounds/bonus/night/chime.wav"),
  alarm: require("@/assets/sounds/bonus/night/alarm.wav"),
  crumble: require("@/assets/sounds/bonus/night/crumble.wav"),
  beep: require("@/assets/sounds/bonus/night/beep.wav"),
  go: require("@/assets/sounds/bonus/night/go.wav"),
  inhale: require("@/assets/sounds/bonus/night/inhale.wav"),
};
const CUE_VOL: Record<BBGCue, number> = {
  squeak: 0.55,
  giggle: 0.6,
  cleanse: 0.6,
  tick: 0.25,
  notch: 0.4,
  thump: 0.7,
  whoomp: 0.8,
  pop: 0.45,
  uhoh: 0.6,
  boing: 0.55,
  step: 0.22,
  stepTile: 0.2,
  splash: 0.45,
  switch: 0.7,
  creak: 0.55,
  slippers: 0.6,
  safe: 0.55,
  caught: 0.6,
  star: 0.45,
  combo: 0.4,
  rush: 0.6,
  sneeze: 0.6,
  poof: 0.45,
  clang: 0.45,
  chime: 0.6,
  alarm: 0.55,
  crumble: 0.5,
  beep: 0.45,
  go: 0.55,
  inhale: 0.45,
};

const LOOPS: Loop[] = [
  "musicbox",
  "rushbox",
  "snore",
  "fridge",
  "drip",
  "crickets",
  "birds",
];
const loops: Partial<Record<Loop, AudioPlayer>> = {};
const cues: Partial<Record<BBGCue, AudioPlayer>> = {};
const level = Object.fromEntries(LOOPS.map((k) => [k, 0])) as Record<
  Loop,
  number
>;
const sent = Object.fromEntries(LOOPS.map((k) => [k, -1])) as Record<
  Loop,
  number
>;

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
  (Object.keys(CUE_SRC) as BBGCue[]).forEach((k) => {
    if (!cues[k]) cues[k] = make(CUE_SRC[k], false) ?? undefined;
  });
}

/** Load everything ahead. Call from a tap too: browsers only allow
 *  sound after the player touches something. */
export function warmBBGSound() {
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
  const t = readBBG();
  const rush = t.rush > 0 ? 1 : 0;
  const indoor = room !== "backyard";
  const freeze = t.freeze !== 0;
  const box =
    (indoor ? (room === "nursery" ? 0.5 : 0.34) : 0.22) * (freeze ? 0.25 : 1);
  const target: Record<Loop, number> = {
    musicbox: m * box * (1 - rush),
    rushbox: m * 0.55 * rush,
    // The snore thins as the house gets noisy and stops at 80%.
    snore: indoor && !freeze ? m * 0.32 * clamp01((80 - t.shhh) / 50) : 0,
    fridge: room === "kitchen" ? m * (t.hidden ? 0.55 : 0.22) : 0,
    drip: room === "bathroom" ? m * 0.35 : 0,
    crickets: room === "backyard" ? m * 0.4 * clamp01(1 - t.dawn * 1.2) : 0,
    birds: room === "backyard" ? m * 0.45 * clamp01((t.dawn - 0.45) * 2) : 0,
  };
  let quiet = true;
  LOOPS.forEach((key) => {
    const p = loops[key];
    if (!p) return;
    level[key] = ease(level[key], target[key], 0.1);
    if (level[key] > 0) quiet = false;
    try {
      if (
        Math.abs(level[key] - sent[key]) > 0.002 ||
        (level[key] === 0 && sent[key] !== 0)
      ) {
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

/** Play one cue now. */
export function bbgCue(c: BBGCue, gain = 1) {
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

const timers: ReturnType<typeof setTimeout>[] = [];
function later(ms: number, f: () => void) {
  timers.push(setTimeout(f, ms));
}

function onEvent(e: string, v?: number | string) {
  switch (e) {
    case "bash":
      if (v === 3) bbgCue("whoomp");
      else if (v === 2) {
        bbgCue("thump");
        bbgCue("squeak", 0.6);
      } else bbgCue("squeak");
      break;
    case "pop":
    case "eye":
    case "shieldHit":
      bbgCue("pop");
      break;
    case "crack":
    case "bonk":
      bbgCue("tick", 2);
      break;
    case "hit":
      bbgCue("uhoh");
      break;
    case "freeze":
      bbgCue("switch");
      later(450, () => bbgCue("slippers"));
      later(1000, () => bbgCue("creak"));
      break;
    case "caught":
      bbgCue("caught");
      break;
    case "safe":
      bbgCue("safe");
      break;
    case "star":
      bbgCue("star");
      break;
    case "combo":
      bbgCue("combo");
      break;
    case "rush":
      bbgCue("rush");
      later(250, () => bbgCue("giggle"));
      break;
    case "step":
      if (v === "water") bbgCue("splash", 0.35);
      else if (
        v === "kitchen" ||
        v === "bathroom" ||
        v === "counter" ||
        v === "tub" ||
        v === "rack" ||
        v === "ring"
      )
        bbgCue("stepTile");
      else bbgCue("step");
      break;
    case "splash":
    case "splat":
      bbgCue("splash");
      break;
    case "land":
    case "climb":
      bbgCue("step", 1.6);
      break;
    case "sneeze":
      bbgCue("sneeze", v === 2 ? 1.3 : 0.7);
      break;
    case "inhale":
    case "shield":
      bbgCue("inhale");
      break;
    case "poof":
    case "cough":
    case "dodge":
      bbgCue("poof");
      break;
    case "clang":
      bbgCue("clang");
      break;
    case "bossHit":
      bbgCue("thump");
      bbgCue("pop", 0.7);
      break;
    case "shieldPop":
      bbgCue("whoomp");
      break;
    case "heal":
      bbgCue("combo", 0.7);
      break;
    case "crumble":
      bbgCue("crumble");
      break;
    case "squeak":
      bbgCue("squeak", 0.6);
      break;
    case "clear":
      bbgCue("cleanse");
      break;
    case "chime":
      bbgCue("chime");
      break;
    case "alarm":
      bbgCue("alarm");
      break;
    case "count":
      bbgCue("beep");
      break;
    case "go":
      bbgCue("go");
      break;
    case "intro":
      if (v === "wake") bbgCue("giggle");
      else if (v === "check") bbgCue("tick", 2);
      else if (v === "climb") bbgCue("step", 1.5);
      else if (v === "land") bbgCue("boing");
      else if (v === "light") bbgCue("switch", 0.6);
      break;
  }
}

export function startBBGSound() {
  loadPrefs();
  players();
  running = true;
  held = false;
  if (!offEvents) offEvents = onBBGEvent(onEvent);
  if (!offGames) offGames = subscribeGames(() => tick());
  if (tickId == null) tickId = setInterval(tick, 40);
}

/** Pause and resume: everything glides down and back up. */
export function holdBBGSound(h: boolean) {
  held = h;
  if (h)
    (Object.values(cues) as AudioPlayer[]).forEach((p) => {
      try {
        p.pause();
      } catch {}
    });
}

/** Leaving the game: fade out, then stop. */
export function stopBBGSound() {
  running = false;
  offEvents?.();
  offEvents = null;
  offGames?.();
  offGames = null;
  timers.splice(0).forEach(clearTimeout);
  if (tickId == null) tickId = setInterval(tick, 40);
}
