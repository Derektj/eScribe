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

type Cue =
  | "upshift"
  | "downshift"
  | "boost"
  | "horn"
  | "crash"
  | "bump"
  | "pass"
  | "chime"
  | "alert"
  | "warn"
  | "launch";

let engine: AudioPlayer | null = null;
const cues: Partial<Record<Cue, AudioPlayer>> = {};
const CUE_VOL: Record<Cue, number> = {
  upshift: 0.38,
  downshift: 0.3,
  boost: 0.5,
  horn: 0.55,
  crash: 0.75,
  bump: 0.6,
  pass: 0.45,
  chime: 0.4,
  alert: 0.4,
  warn: 0.4,
  launch: 0.45,
};

// Sources, created on first use. Race beeps (lap chime, warnings,
// lights) come through here too, so Land's mute and volume in Pause
// and the Games switch silence every sound in the race.
const SRC: Record<Cue, () => number> = {
  upshift: () => require("@/assets/sounds/salihub/land/upshift.m4a"),
  downshift: () => require("@/assets/sounds/salihub/land/downshift.m4a"),
  boost: () => require("@/assets/sounds/salihub/land/boost.m4a"),
  horn: () => require("@/assets/sounds/salihub/land/horn.m4a"),
  crash: () => require("@/assets/sounds/salihub/land/crash.m4a"),
  bump: () => require("@/assets/sounds/salihub/land/bump.m4a"),
  pass: () => require("@/assets/sounds/salihub/land/pass.m4a"),
  chime: () => require("@/assets/sounds/beep-chime.wav"),
  alert: () => require("@/assets/sounds/beep-alert.wav"),
  warn: () => require("@/assets/sounds/beep-warn.wav"),
  launch: () => require("@/assets/sounds/beep-launch.wav"),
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
  for (const c of Object.keys(SRC) as Cue[]) {
    if (!cues[c]) cues[c] = make(SRC[c](), CUE_VOL[c]) ?? undefined;
  }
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
export type LandCue = Cue;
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
