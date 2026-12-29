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

import { gamesOn, subscribe } from "./sound-prefs";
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
  if (!gamesOn()) return;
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
  stopListLoop(slug);
}

export function useGameIntro(slug: string | undefined) {
  // Make sure this page's player exists (and starts decoding) now.
  useEffect(() => {
    if (slug) {
      slotFor(slug);
      warmListLoop(slug);
    }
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
      if (st !== "active") {
        fadeIntro(slug);
        stopListLoop(slug, 300);
      }
    });
    return () => sub.remove();
  }, [slug]);
}

// ---------------------------------------------------------------- list loop
// On the missions list the game's theme keeps playing until Start.
// The loop files are the same themes, cut and cross-faded so their
// end flows into their start (no fade, no gap), eight passes long, so
// the native loop point is rare and inaudible. Changing between the
// one-shot intro and the loop is a cross-fade, never a cut.

const LOOPS: Record<string, number> = {
  space: require("../../../assets/sounds/salihub/loop/space.m4a"),
  air: require("../../../assets/sounds/salihub/loop/air.m4a"),
  land: require("../../../assets/sounds/salihub/loop/land.m4a"),
  innards: require("../../../assets/sounds/salihub/loop/innards.m4a"),
  "high-seas": require("../../../assets/sounds/salihub/loop/high-seas.m4a"),
  underwater: require("../../../assets/sounds/salihub/loop/underwater.m4a"),
  bonus: require("../../../assets/sounds/salihub/loop/bonus.m4a"),
};
const LOOP_VOLUME = 0.62;
// The missions list currently open (its loop follows the switch).
let listSlug: string | null = null;

// "All of SaliHub" flipped: fade every game theme out, or bring the
// open list's loop back in.
subscribe(() => {
  if (!gamesOn()) {
    Object.keys(slots).forEach((k) => fadeIntro(k));
    Object.keys(loopSlots).forEach((k) => {
      const keep = listSlug;
      stopListLoop(k, 400);
      listSlug = keep;
    });
  } else if (listSlug) {
    startListLoop(listSlug);
  }
});
const loopSlots: Record<string, Slot> = {};

function loopSlot(slug: string): Slot | null {
  const src = LOOPS[slug];
  if (!src) return null;
  if (!loopSlots[slug]) {
    const player = safe(() => createAudioPlayer(src), null);
    if (!player) return null;
    safe(() => {
      player.loop = true;
      player.volume = 0;
    }, undefined);
    loopSlots[slug] = { player, fade: null };
  }
  return loopSlots[slug];
}

function rampTo(s: Slot, target: number, ms: number, done?: () => void) {
  stopFade(s);
  let v = safe(() => s.player.volume, 0);
  const steps = Math.max(1, Math.round(ms / FADE_STEP_MS));
  const step = (target - v) / steps;
  let n = 0;
  s.fade = setInterval(() => {
    n += 1;
    v = n >= steps ? target : v + step;
    safe(() => {
      s.player.volume = Math.max(0, v);
    }, undefined);
    if (n >= steps) {
      stopFade(s);
      done?.();
    }
  }, FADE_STEP_MS);
}

/** Warm the list loop early (start page open) so it starts at once. */
export function warmListLoop(slug: string) {
  loopSlot(slug);
}

/**
 * Missions list opened: the theme's loop fades in under (and the
 * one-shot intro fades out of) the page, and keeps going until
 * stopListLoop.
 */
export function startListLoop(slug: string) {
  listSlug = slug;
  if (!gamesOn()) return;
  const s = loopSlot(slug);
  if (!s) return;
  const playing = safe(() => s.player.playing, false);
  if (!playing) {
    const ok = safe(() => {
      s.player.volume = 0;
      s.player.play();
      return true;
    }, false);
    if (!ok) return;
  }
  rampTo(s, LOOP_VOLUME, 1400);
  const intro = slots[slug];
  if (intro && safe(() => intro.player.playing, false)) {
    rampTo(intro, 0, 1400, () =>
      safe(() => {
        intro.player.pause();
        intro.player.volume = VOLUME;
      }, undefined),
    );
  }
}

/** Start pressed or list closed: fade the loop out, then pause it. */
export function stopListLoop(slug: string, ms = 700) {
  if (listSlug === slug) listSlug = null;
  const s = loopSlots[slug];
  if (!s || !safe(() => s.player.playing, false)) return;
  rampTo(s, 0, ms, () =>
    safe(() => {
      s.player.pause();
      s.player.seekTo(0).catch(() => {});
    }, undefined),
  );
}

