// SALIHUB — the hub's own theme (piano and violin, original).
// -----------------------------------------------------------------
// Plays softly under the SaliHub page in a seamless loop. The file is
// two passes of a loop rendered so its end flows into its start, so
// the native loop point comes rarely and lands on matching material.
//
//   • Fades in after the hub has revealed, fades out when the page
//     loses focus (a game page has its own tune) or the app goes to
//     the background. Coming back resumes where it left off.
//   • Gentle volume; mixes with other audio, never stops it.
//   • Every call is wrapped: audio is decoration, never fatal.

import { musicOn, subscribe } from "./sound-prefs";
import { createAudioPlayer, type AudioPlayer } from "expo-audio";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect } from "react";
import { AppState } from "react-native";

const SRC = require("../../../assets/sounds/salihub/hub/theme.m4a");
const VOLUME = 0.5;
const STEP_MS = 30;

function safe<T>(fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

let player: AudioPlayer | null = null;
let fade: ReturnType<typeof setInterval> | null = null;
// True while the hub is on screen and revealed.
let onHub = false;

function get(): AudioPlayer | null {
  if (!player) {
    player = safe(() => createAudioPlayer(SRC), null);
    if (player) {
      const p = player;
      safe(() => {
        p.loop = true;
        p.volume = 0;
      }, undefined);
    }
  }
  return player;
}

function ramp(target: number, ms: number, done?: () => void) {
  const p = get();
  if (!p) return;
  if (fade) clearInterval(fade);
  let v = safe(() => p.volume, 0);
  const steps = Math.max(1, Math.round(ms / STEP_MS));
  const step = (target - v) / steps;
  let n = 0;
  fade = setInterval(() => {
    n += 1;
    v = n >= steps ? target : v + step;
    safe(() => {
      p.volume = Math.max(0, v);
    }, undefined);
    if (n >= steps) {
      if (fade) clearInterval(fade);
      fade = null;
      done?.();
    }
  }, STEP_MS);
}

function fadeIn() {
  if (!musicOn()) return;
  const p = get();
  if (!p) return;
  if (!safe(() => p.playing, false)) {
    safe(() => {
      p.volume = 0;
      p.play();
    }, undefined);
  }
  ramp(VOLUME, 2200);
}

function fadeOut(ms = 700) {
  const p = player;
  if (!p || !safe(() => p.playing, false)) return;
  ramp(0, ms, () => safe(() => p.pause(), undefined));
}

// A switch flipped while the hub is showing: follow it at once.
subscribe(() => {
  if (!onHub) return;
  if (musicOn()) fadeIn();
  else fadeOut(400);
});

/** Decode early (called when the hub mounts). */
export function warmHubTheme() {
  get();
}

/** Plays the theme while the hub is focused and `ready` (revealed). */
export function useHubTheme(ready: boolean) {
  useEffect(() => {
    warmHubTheme();
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (!ready) return undefined;
      onHub = true;
      const t = setTimeout(fadeIn, 500);
      return () => {
        onHub = false;
        clearTimeout(t);
        fadeOut();
      };
    }, [ready]),
  );

  useEffect(() => {
    const sub = AppState.addEventListener("change", (st) => {
      if (st !== "active") fadeOut(300);
      else if (onHub) fadeIn();
    });
    return () => sub.remove();
  }, []);
}
