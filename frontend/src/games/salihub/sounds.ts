// SALIHUB — spin-wheel sound effects hook.
// -----------------------------------------------------------------
// Two WAVs synth'd offline (see /app/scripts/generate_salihub_sfx.py).
//
//   • click   — ~40ms wooden tick, fired once per peg as it passes
//               the top marker. Rapid retriggers are round-robined
//               across 3 pre-loaded players so a still-ringing tick
//               isn't cut off by the next.
//   • launch  — ~460ms soft whoosh with a low release thunk, played
//               as the wheel is let go after its wind-up.
//   • landed  — ~850ms ascending major chime played once when the
//               wheel settles on a slice.
//
// Shape mirrors `useBBGSounds`: `play("click" | "landed")` returns
// nothing and never throws. Haptics pair with each cue on native
// so the feel comes through even with the device muted.

import { soundOn } from "./sound-prefs";
import { useAudioPlayer } from "expo-audio";
import { useCallback, useRef } from "react";

import { haptic, hapticSelection } from "@/src/games/space/haptics";

const clickSrc = require("../../../assets/sounds/salihub/peg-click.wav");
const landedSrc = require("../../../assets/sounds/salihub/landed-chime.wav");
const launchSrc = require("../../../assets/sounds/salihub/spin-whoosh.wav");

export type SalihubSoundName = "click" | "launch" | "landed";

export function useSalihubSounds() {
  // Pool 3 click players so fast ticks don't chop each other off.
  // expo-audio recycles underlying native players so this is cheap.
  const click0 = useAudioPlayer(clickSrc);
  const click1 = useAudioPlayer(clickSrc);
  const click2 = useAudioPlayer(clickSrc);
  const landed = useAudioPlayer(landedSrc);
  const launch = useAudioPlayer(launchSrc);

  const nextClickIdx = useRef(0);

  const play = useCallback(
    (name: SalihubSoundName) => {
      try {
        if (name === "click") {
          const pool = [click0, click1, click2];
          const p = pool[nextClickIdx.current];
          nextClickIdx.current = (nextClickIdx.current + 1) % pool.length;
          // seekTo() returns a Promise and rejects async if the
          // player is still loading. Silently swallow so the first
          // few peg-clicks on a cold spin never crash the app.
          p.seekTo(0).catch(() => {});
          if (soundOn()) p.play();
          // Light tick haptic — intentionally very subtle so a
          // long spin doesn't feel like a drumroll in the palm.
          hapticSelection();
        } else if (name === "launch") {
          launch.seekTo(0).catch(() => {});
          if (soundOn()) launch.play();
          haptic("medium");
        } else {
          landed.seekTo(0).catch(() => {});
          if (soundOn()) landed.play();
          haptic("success");
        }
      } catch {
        // swallow — audio failures are never fatal
      }
    },
    [click0, click1, click2, landed, launch],
  );

  return { play };
}
