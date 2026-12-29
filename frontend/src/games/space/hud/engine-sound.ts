// SPACE — in-flight sound.
// -----------------------------------------------------------------
// One soft engine loop whose loudness and pitch follow the throttle,
// plus two short cues: a swell when you push the throttle up and a
// sigh when you pull it back. All original (composed in numpy, see
// project files salihub/space/ingame/eng.py), kept quiet and low so
// it sits under the game, never on top of it.
//
// Obeys the in-app Games sound switch; the phone's silent switch is
// respected by the system audio mode.

import { createAudioPlayer, type AudioPlayer } from "expo-audio";

import { createSoundStore } from "@/src/games/salihub/console-kit/theme";
import { gamesOn, subscribe } from "@/src/games/salihub/sound-prefs";

/** Space's own mute + volume (pause menu), on top of the Games switch. */
export const spaceSound = createSoundStore("mee.space.sound.v1");
const master = () => spaceSound.master();
spaceSound.subscribe(() => {
  if (!running) return;
  target = levelFor(lastThrottle < 0 ? 0.5 : lastThrottle);
  ease();
});

let engine: AudioPlayer | null = null;
let up: AudioPlayer | null = null;
let down: AudioPlayer | null = null;

function make(src: number, vol: number, loop = false): AudioPlayer | null {
  try {
    const p = createAudioPlayer(src);
    p.volume = vol;
    p.loop = loop;
    return p;
  } catch {
    return null;
  }
}

function players() {
  if (!engine)
    engine = make(require("@/assets/sounds/salihub/space/engine.m4a"), 0, true);
  if (!up)
    up = make(require("@/assets/sounds/salihub/space/throttle-up.m4a"), 0.5);
  if (!down)
    down = make(
      require("@/assets/sounds/salihub/space/throttle-down.m4a"),
      0.5,
    );
}

let running = false;
let current = 0; // volume actually set
let target = 0; // volume we are easing to
let rate = 1;
let easeId: ReturnType<typeof setInterval> | null = null;
let lastThrottle = -1;
let lastCue = 0;
let anchor = -1; // throttle where the current move began
let lastMove = 0;
let unsub: (() => void) | null = null;

function ease() {
  if (easeId != null) return;
  easeId = setInterval(() => {
    const p = engine;
    if (!p) return;
    current += (target - current) * 0.18;
    if (Math.abs(target - current) < 0.004) current = target;
    try {
      p.volume = current;
      if (current === 0 && target === 0) {
        p.pause();
        if (easeId != null) clearInterval(easeId);
        easeId = null;
      }
    } catch {}
  }, 40);
}

function levelFor(throttle: number) {
  return (0.1 + 0.4 * Math.max(0, Math.min(1, throttle))) * master();
}

/** Start (or resume) the engine at this throttle. */
export function startEngine(throttle: number) {
  players();
  if (!unsub)
    unsub = subscribe(() => {
      if (!gamesOn()) stopEngine();
      else if (running) startEngine(lastThrottle < 0 ? 0.5 : lastThrottle);
    });
  if (!gamesOn() || !engine) return;
  running = true;
  lastThrottle = throttle;
  anchor = throttle;
  target = levelFor(throttle);
  try {
    if (!engine.playing) engine.play();
  } catch {}
  setRate(throttle);
  ease();
}

function setRate(throttle: number) {
  const next = Math.round((0.82 + 0.36 * throttle) * 50) / 50;
  if (next === rate || !engine) return;
  rate = next;
  try {
    engine.setPlaybackRate(rate);
  } catch {}
}

/** Follow the throttle while flying; plays a cue on a clear change. */
export function engineThrottle(throttle: number) {
  if (!running || !gamesOn()) return;
  const lastThrottleBefore = lastThrottle < 0 ? throttle : lastThrottle;
  lastThrottle = throttle;
  target = levelFor(throttle);
  setRate(throttle);
  ease();
  const now = Date.now();
  // A new move (after a short rest) measures from where it began.
  if (anchor < 0 || now - lastMove > 350) anchor = lastThrottleBefore;
  lastMove = now;
  const d = throttle - anchor;
  if (Math.abs(d) < 0.15 || now - lastCue < 600) return;
  lastCue = now;
  anchor = throttle;
  const cue = d > 0 ? up : down;
  if (!cue || master() <= 0) return;
  try {
    cue.volume = 0.5 * master();
    cue.seekTo(0);
    cue.play();
  } catch {}
}

/** Fade the engine out (pause, exit, game over). */
export function stopEngine() {
  running = false;
  target = 0;
  ease();
}

/** Load the sounds ahead so the first play is on time. */
export function warmEngine() {
  players();
}
