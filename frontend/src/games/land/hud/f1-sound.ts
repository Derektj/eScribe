// LAND — F1 sound.
// -----------------------------------------------------------------
// One engine loop (a V6 turbo-hybrid buzz with half-order harmonics
// and a faint turbo whistle) whose pitch climbs through each gear and
// drops on every upshift, the way an F1 car sounds from the cockpit.
// Short cues on top: upshift cut + crackle, downshift blip, ERS
// boost whine, horn. All original, synthesised in numpy (project
// files salihub/land/sound/f1.py). The loop is a WAV so it repeats
// without a gap.
//
// Obeys the in-app Games sound switch; the phone's silent switch is
// respected by the system audio mode.

import { createAudioPlayer, type AudioPlayer } from "expo-audio";

import { createSoundStore } from "@/src/games/salihub/console-kit/theme";
import { gamesOn, subscribe } from "@/src/games/salihub/sound-prefs";

/** Land's own mute + volume (pause menu), on top of the Games switch. */
export const landSound = createSoundStore("mee.land.sound.v1");
const master = () => landSound.master();
landSound.subscribe(() => {
  if (running) volTarget = ENGINE_VOL * master();
});
const ENGINE_VOL = 0.42;

type Cue = "upshift" | "downshift" | "boost" | "horn";

let engine: AudioPlayer | null = null;
const cues: Partial<Record<Cue, AudioPlayer>> = {};
const CUE_VOL: Record<Cue, number> = {
  upshift: 0.38,
  downshift: 0.3,
  boost: 0.5,
  horn: 0.55,
};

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
    engine = make(require("@/assets/sounds/salihub/land/engine.wav"), 0, true);
  if (!cues.upshift)
    cues.upshift = make(
      require("@/assets/sounds/salihub/land/upshift.m4a"),
      CUE_VOL.upshift,
    ) ?? undefined;
  if (!cues.downshift)
    cues.downshift = make(
      require("@/assets/sounds/salihub/land/downshift.m4a"),
      CUE_VOL.downshift,
    ) ?? undefined;
  if (!cues.boost)
    cues.boost = make(
      require("@/assets/sounds/salihub/land/boost.m4a"),
      CUE_VOL.boost,
    ) ?? undefined;
  if (!cues.horn)
    cues.horn = make(
      require("@/assets/sounds/salihub/land/horn.m4a"),
      CUE_VOL.horn,
    ) ?? undefined;
}

let running = false;
let vol = 0;
let volTarget = 0;
let rate = 1;
let tickId: ReturnType<typeof setInterval> | null = null;
let rpmFn: () => number = () => 0.2;
let unsub: (() => void) | null = null;

function tick() {
  const p = engine;
  if (!p) return;
  vol += (volTarget - vol) * 0.2;
  if (Math.abs(volTarget - vol) < 0.004) vol = volTarget;
  // rpm 0..1 -> playback rate. The loop is tuned near mid revs.
  const rpm = Math.max(0, Math.min(1, rpmFn()));
  const nextRate = Math.round((0.62 + 0.93 * rpm) * 40) / 40;
  try {
    p.volume = vol;
    if (nextRate !== rate) {
      rate = nextRate;
      p.setPlaybackRate(rate);
    }
    if (vol === 0 && volTarget === 0) {
      p.pause();
      if (tickId != null) clearInterval(tickId);
      tickId = null;
    }
  } catch {}
}

function loop() {
  if (tickId == null) tickId = setInterval(tick, 50);
}

/** Start the engine; `rpm` is polled 20 times a second. */
export function startF1(rpm: () => number) {
  players();
  rpmFn = rpm;
  if (!unsub)
    unsub = subscribe(() => {
      if (!gamesOn()) stopF1();
      else if (running) startF1(rpmFn);
    });
  if (!gamesOn() || !engine) return;
  running = true;
  volTarget = ENGINE_VOL * master();
  try {
    if (!engine.playing) engine.play();
  } catch {}
  loop();
}

/** Fade the engine out (pause, exit, game over). */
export function stopF1() {
  running = false;
  volTarget = 0;
  loop();
}

/** Play a short cue. */
export function f1Cue(c: Cue) {
  if (!gamesOn() || master() <= 0) return;
  players();
  const p = cues[c];
  if (!p) return;
  try {
    p.volume = CUE_VOL[c] * master();
    p.seekTo(0);
    p.play();
  } catch {}
}

/** Load ahead so the first sound is on time. */
export function warmF1() {
  players();
}
