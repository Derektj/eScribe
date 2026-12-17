// Land — public entry wrapper.
// Mirrors Space/Air's shape so /salihub/[slug]/play can switch on
// game.slug and mount us uniformly.

import type { MissionProps } from "@/src/games/salihub/missions/engine";
import LandCanvas from "./land-canvas";
import type { MGCControlState } from "@/src/games/mgc/console";

type LandGameProps = {
  state: MGCControlState | null;
  /** Land console owns HUD + controls (see ./hud/land-console). */
  externalHud?: boolean;
};

export default function LandGame(props: LandGameProps & MissionProps) {
  return <LandCanvas {...props} />;
}
