// SALIHUB — the sound a game makes when it is picked.
// -----------------------------------------------------------------
// One short (~2 s) real-world sound per game, fired with the confetti
// when a pick is locked in: a whoosh for Air, a deeper launch whoosh
// for Space, an engine for Land, a heartbeat for Innards, a wave for
// High Seas, bubbles for Underwater and a baby's giggle for Baby
// Basha Germ. Each ends on two soft kalimba notes (the opening of the
// SaliHub signature) so the seven feel like one family.
//
// The recordings came from royalty-free libraries (Pixabay / Freesound
// community), trimmed, high-cut and levelled to the intro tunes.
// Bundled with the app, so they work offline. Players are created
// once, ahead of time, and every call is wrapped so audio can never
// crash the hub.

import { soundOn } from "./sound-prefs";
import { createAudioPlayer, type AudioPlayer } from "expo-audio";

const PICKS: Record<string, number> = {
  space: require("../../../assets/sounds/salihub/pick/space.m4a"),
  air: require("../../../assets/sounds/salihub/pick/air.m4a"),
  land: require("../../../assets/sounds/salihub/pick/land.m4a"),
  innards: require("../../../assets/sounds/salihub/pick/innards.m4a"),
  "high-seas": require("../../../assets/sounds/salihub/pick/high-seas.m4a"),
  underwater: require("../../../assets/sounds/salihub/pick/underwater.m4a"),
  bonus: require("../../../assets/sounds/salihub/pick/bonus.m4a"),
};

const VOLUME = 0.75;
const players: Record<string, AudioPlayer | null> = {};

function playerFor(slug: string): AudioPlayer | null {
  if (!(slug in PICKS)) return null;
  if (players[slug] === undefined) {
    try {
      const p = createAudioPlayer(PICKS[slug]);
      p.volume = VOLUME;
      players[slug] = p;
    } catch {
      players[slug] = null;
    }
  }
  return players[slug];
}

/** Decode all seven in the background (called once from the hub). */
export function warmPickSounds() {
  Object.keys(PICKS).forEach((slug, i) =>
    setTimeout(() => playerFor(slug), 900 + i * 200),
  );
}

/** Play a game's pick sound. Never throws. */
export function playPickSound(slug: string) {
  if (!soundOn()) return;
  const p = playerFor(slug);
  if (!p) return;
  try {
    p.volume = VOLUME;
    p.seekTo(0).catch(() => {});
    p.play();
  } catch {
    // audio is decoration: never fatal
  }
}
