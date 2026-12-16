// SaliHub sound settings: two switches, remembered on the device.
// -----------------------------------------------------------------
//   music  The SaliHub page's own theme (piano and violin).
//   games  Each game's theme (start page intro, missions-list loop).
//   all    Every SaliHub sound: game themes, the missions-list loop,
//          pick and spin sounds, tilt sounds, and the page theme.
//
// "all" off silences everything, whatever "music" says. Players read
// these with soundOn()/musicOn() before they play, and subscribe()
// lets a playing loop fade out the moment a switch flips.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";

const KEY = "salihub.sound.v1";

export type SoundPrefs = { music: boolean; games: boolean; all: boolean };

let prefs: SoundPrefs = { music: true, games: true, all: true };
const subs = new Set<() => void>();

function emit() {
  subs.forEach((f) => f());
}

// Load once at import; defaults stay on until storage answers.
AsyncStorage.getItem(KEY)
  .then((raw) => {
    if (!raw) return;
    const v = JSON.parse(raw) as Partial<SoundPrefs>;
    prefs = { music: v.music !== false, games: v.games !== false, all: v.all !== false };
    emit();
  })
  .catch(() => {});

export function subscribe(f: () => void): () => void {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
}

export function getSoundPrefs(): SoundPrefs {
  return prefs;
}

/** Any SaliHub sound may play. */
export function soundOn(): boolean {
  return prefs.all;
}

/** Game themes may play. */
export function gamesOn(): boolean {
  return prefs.all && prefs.games;
}

/** The SaliHub page's theme may play. */
export function musicOn(): boolean {
  return prefs.all && prefs.music;
}

export function setSoundPrefs(next: Partial<SoundPrefs>) {
  prefs = { ...prefs, ...next };
  emit();
  AsyncStorage.setItem(KEY, JSON.stringify(prefs)).catch(() => {});
}

export function useSoundPrefs(): SoundPrefs {
  return useSyncExternalStore(subscribe, getSoundPrefs, getSoundPrefs);
}
