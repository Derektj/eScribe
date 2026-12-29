// High Seas — public entry wrapper.
// Mirrors Space/Air/Land/Innards shape so /salihub/[slug]/play
// can switch on game.slug and mount us uniformly.

import type { MissionProps } from "@/src/games/salihub/missions/engine";
import HighSeasCanvas from "./high-seas-canvas";
import type { MGCControlState } from "@/src/games/mgc/console";

type HighSeasGameProps = {
  state: MGCControlState | null;
};

export default function HighSeasGame(props: HighSeasGameProps & MissionProps) {
  return <HighSeasCanvas {...props} />;
}
