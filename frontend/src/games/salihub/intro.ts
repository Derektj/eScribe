// SALIHUB — game intro tunes.
// -----------------------------------------------------------------
// Each game has a soft 7-second theme (assets/sounds/salihub/intro).
// It plays once each time the writer enters a game's start page from
// the hub, and never again while they stay there.
//
// Smoothness rules:
//   • The files are bundled with the app (no network). The hub warms
//     all seven players in the background, so by the time a start
//     page opens its tune is already decoded and starts instantly.
//   • A tune only starts once fully loaded, a beat after the page
//     transition settles, so it never stutters or jumps.
//   • Leaving the page, starting the game, or the app going to the
//     background fades it out over ~0.4 s instead of cutting it off.
//     Players live outside the page, so the fade survives navigation.
//   • Coming back from a game run does NOT replay it.
//   • Volume is gentle, and it mixes with (never stops) any music the
//     writer already has playing.
//   • Every call is wrapped so an audio hiccup can never crash a page.

import { createAudioPlayer, type AudioPlayer } from "expo-audio";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect } from "react";
import { AppState } from "react-native";

const INTROS: Record<string, number> = {
  space: require("../../../assets/sounds/salihub/intro/space.m4a"),
  air: require("../../../assets/sounds/salihub/intro/air.m4a"),
  land: require("../../../assets/sounds/salihub/intro/land.m4a"),
  innards: require("../../../assets/sounds/salihub/intro/innards.m4a"),
  "high-seas": require("../../../assets/sounds/salihub/intro/high-seas.m4a"),
  underwater: require("../../../assets/sounds/salihub/intro/underwater.m4a"),
  bonus: require("../../../assets/sounds/salihub/intro/bonus.m4a"),
};

const VOLUME = 0.8;
// Let the push transition finish before the first note.
const START_DELAY_MS = 380;
const FADE_MS = 420;
const FADE_STEP_MS = 30;

function safe<T>(fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch {
    return fallback; // audio is decoration: never fatal
  }
}

type Slot = {
  player: AudioPlayer;
  fade: ReturnType<typeof setInterval> | null;
};
const slots: Record<string, Slot> = {};

function slotFor(slug: string): Slot | null {
  const src = INTROS[slug];
  if (!src) return null;
  if (!slots[slug]) {
    const player = safe(() => createAudioPlayer(src), null);
    if (!player) return null;
    safe(() => {
      player.volume = VOLUME;
    }, undefined);
    slots[slug] = { player, fade: null };
  }
  return slots[slug];
}

/** Decode every intro in the background (called from the hub). */
export function warmIntros() {
  Object.keys(INTROS).forEach((slug, i) => {
    setTimeout(() => slotFor(slug), 600 + i * 250);
  });
}

function stopFade(s: Slot) {
  if (s.fade) clearInterval(s.fade);
  s.fade = null;
}

function startIntro(slug: string) {
  const s = slotFor(slug);
  if (!s) return;
  stopFade(s);
  safe(() => {
    s.player.volume = VOLUME;
    s.player.seekTo(0).catch(() => {});
    s.player.play();
  }, undefined);
}

function fadeIntro(slug: string) {
  const s = slots[slug];
  if (!s) return;
  stopFade(s);
  if (!safe(() => s.player.playing, false)) return;
  let v = safe(() => s.player.volume, VOLUME);
  const step = VOLUME / (FADE_MS / FADE_STEP_MS);
  s.fade = setInterval(() => {
    v -= step;
    if (v <= 0) {
      stopFade(s);
      safe(() => {
        s.player.pause();
        s.player.volume = VOLUME;
      }, undefined);
      return;
    }
    safe(() => {
      s.player.volume = v;
    }, undefined);
  }, FADE_STEP_MS);
}

// Set when the writer leaves a start page *into* the game, so the
// tune doesn't restart when they come back from a run.
let returningFromGame = false;

/** Call when the writer taps Play / Preview on a start page. */
export function markEnteringGame(slug: string) {
  returningFromGame = true;
  fadeIntro(slug);
}

export function useGameIntro(slug: string | undefined) {
  // Make sure this page's player exists (and starts decoding) now.
  useEffect(() => {
    if (slug) slotFor(slug);
  }, [slug]);

  useFocusEffect(
    useCallback(() => {
      if (!slug || !INTROS[slug]) return undefined;
      if (returningFromGame) {
        returningFromGame = false;
        return undefined;
      }
      let cancelled = false;
      let delayDone = false;
      let started = false;
      const s = slotFor(slug);
      const tryStart = () => {
        if (cancelled || started || !delayDone || !s) return;
        if (!safe(() => s.player.isLoaded, false)) return;
        started = true;
        startIntro(slug);
      };
      const timer = setTimeout(() => {
        delayDone = true;
        tryStart();
      }, START_DELAY_MS);
      const sub = s
        ? safe(
            () =>
              s.player.addListener("playbackStatusUpdate", (st) => {
                if (st.isLoaded) tryStart();
              }),
            null,
          )
        : null;
      // Give up quietly if loading takes unusually long; a late tune
      // would feel like a glitch.
      const giveUp = setTimeout(() => {
        started = true;
      }, 2500);
      return () => {
        cancelled = true;
        clearTimeout(timer);
        clearTimeout(giveUp);
        safe(() => sub?.remove(), undefined);
        fadeIntro(slug);
      };
    }, [slug]),
  );

  // Fade out if the app goes to the background mid-tune.
  useEffect(() => {
    if (!slug) return undefined;
    const sub = AppState.addEventListener("change", (st) => {
      if (st !== "active") fadeIntro(slug);
    });
    return () => sub.remove();
  }, [slug]);
}

const FADE_IN_MS = 1100;

/**
 * Plays the game's theme with a slow fade-in (mission list). Does
 * nothing if it is already playing, so it never restarts mid-tune.
 */
export function playIntroSoft(slug: string) {
  const s = slotFor(slug);
  if (!s) return;
  if (safe(() => s.player.playing, false) && !s.fade) return;
  stopFade(s);
  let v = 0;
  const begin = () =>
    safe(() => {
      s.player.volume = 0;
      s.player.seekTo(0).catch(() => {});
      s.player.play();
      return true;
    }, false);
  if (!safe(() => s.player.isLoaded, false) || !begin()) return;
  const step = VOLUME / (FADE_IN_MS / FADE_STEP_MS);
  s.fade = setInterval(() => {
    v = Math.min(VOLUME, v + step);
    safe(() => {
      s.player.volume = v;
    }, undefined);
    if (v >= VOLUME) stopFade(s);
  }, FADE_STEP_MS);
}
