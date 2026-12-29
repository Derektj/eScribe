// Air — public entry wrapper.
// Mirrors Space's shape so /salihub/[slug]/play can switch on
// game.slug and mount us uniformly.

import type { MissionProps } from "@/src/games/salihub/missions/engine";
import AirCanvas from "./air-canvas";
import type { MGCControlState } from "@/src/games/mgc/console";

type AirGameProps = {
  state: MGCControlState | null;
  externalHud?: boolean;
};

export default function AirGame(props: AirGameProps & MissionProps) {
  return <AirCanvas {...props} />;
}
