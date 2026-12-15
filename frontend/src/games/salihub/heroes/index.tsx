// SALIHUB living heroes — the animated scenes at the top of each
// game's start page. Games without a living scene yet return null,
// and the page falls back to its still artwork.

import { memo, type ComponentType } from "react";

import AirScene from "./air-scene";
import BonusScene from "./bonus-scene";
import InnardsScene from "./innards-scene";
import LandScene from "./land-scene";
import SeaScene from "./sea-scene";
import SpaceScene from "./space-scene";
import UnderwaterScene from "./underwater-scene";
import type { SceneProps } from "./motion";

export type { SceneProps } from "./motion";

// Memoised: a scene only re-renders when its own props change, so
// page updates (scores loading, forgiveness toggles) never rebuild
// the animated graph mid-loop.
export const LIVING_HEROES: Partial<Record<string, ComponentType<SceneProps>>> =
  {
    air: memo(AirScene),
    land: memo(LandScene),
    "high-seas": memo(SeaScene),
    space: memo(SpaceScene),
    underwater: memo(UnderwaterScene),
    innards: memo(InnardsScene),
    bonus: memo(BonusScene),
  };
