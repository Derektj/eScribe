// SALIHUB living heroes — the animated scenes at the top of each
// game's start page. Games without a living scene yet return null,
// and the page falls back to its still artwork.

import type { ComponentType } from "react";

import AirScene from "./air-scene";
import LandScene from "./land-scene";
import SeaScene from "./sea-scene";
import type { SceneProps } from "./motion";

export type { SceneProps } from "./motion";

export const LIVING_HEROES: Partial<Record<string, ComponentType<SceneProps>>> =
  {
    air: AirScene,
    land: LandScene,
    "high-seas": SeaScene,
  };
