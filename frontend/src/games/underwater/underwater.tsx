// Underwater — public entry wrapper.
// Mirrors Space/Air/Land/Innards/High Seas shape so
// /salihub/[slug]/play can switch on game.slug and mount us
// uniformly through the MGC console.

import type { MissionProps } from "@/src/games/salihub/missions/engine";
import UnderwaterCanvas from "./underwater-canvas";
import type { MGCControlState } from "@/src/games/mgc/console";

type UnderwaterGameProps = {
  state: MGCControlState | null;
};

export default function UnderwaterGame(props: UnderwaterGameProps & MissionProps) {
  return <UnderwaterCanvas {...props} />;
}
