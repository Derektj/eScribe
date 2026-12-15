// SALIHUB — game artwork, shared by the hub and the game start pages.
// -----------------------------------------------------------------
// One place that knows how each game's hero art is drawn and which
// soft colours sit around it, so the hub cards and the start pages
// always show the same picture.

import { LinearGradient } from "expo-linear-gradient";
import { memo } from "react";
import { StyleSheet, View } from "react-native";

import type { SaliGame } from "@/src/games/registry";
import ShipLaunchpad from "@/src/games/space/ship-launchpad";
import JetHero from "@/src/games/air/jet-hero";
import RacecarHero from "@/src/games/land/racecar-hero";
import SubmersibleHero from "@/src/games/innards/submersible-hero";
import BoatHero from "@/src/games/high-seas/boat-hero";
import SubHeroExterior from "@/src/games/underwater/sub-hero-exterior";
import BabyHero from "@/src/games/bonus/baby-hero";

// ---- Hero art -------------------------------------------------------------
// "scene" art is a full picture (sky, sea, room) and covers the hero.
// "object" art is a vehicle on its own; it floats on a soft stage
// gradient tinted to the game's world.
export type HeroSpec = {
  kind: "scene" | "object";
  /** viewBox aspect (w / h) of the art component. */
  aspect: number;
  /** Colour behind the status bar / at the art's top edge. */
  top: string;
  /** Light status-bar text over dark art. */
  dark?: boolean;
  /** Object art only: stage gradient and size. */
  stage?: [string, string, string];
  scale?: number;
  nudge?: number;
  /** Per-game accents for the sheet. */
  iconTop: string;
  ink: string;
  wash: string;
};

export const HERO: Record<string, HeroSpec> = {
  space: {
    kind: "scene",
    aspect: 280 / 220,
    top: "#06020F",
    dark: true,
    iconTop: "#4B46A8",
    ink: "#3B358F",
    wash: "#E6E5F5",
  },
  air: {
    kind: "object",
    aspect: 320 / 200,
    top: "#BFE1F7",
    stage: ["#BFE1F7", "#DDEFFA", "#F4F1EA"],
    scale: 0.92,
    nudge: 0,
    iconTop: "#38A3DA",
    ink: "#0369A1",
    wash: "#E0F0FA",
  },
  land: {
    kind: "object",
    aspect: 1000 / 560,
    top: "#DCEEDD",
    stage: ["#DCEEDD", "#ECF3E3", "#F3EEE2"],
    scale: 1.12,
    nudge: 0,
    iconTop: "#4CB36E",
    ink: "#15803D",
    wash: "#E2F3E7",
  },
  innards: {
    kind: "object",
    aspect: 280 / 160,
    top: "#F8DEC0",
    stage: ["#F8DEC0", "#FAE9D4", "#F6EEE3"],
    scale: 0.9,
    nudge: 0,
    iconTop: "#E08A3C",
    ink: "#A44D08",
    wash: "#FBEBD8",
  },
  "high-seas": {
    kind: "scene",
    aspect: 280 / 160,
    top: "#DFF2FE",
    iconTop: "#3AA89E",
    ink: "#0F766E",
    wash: "#DDF3F0",
  },
  underwater: {
    kind: "scene",
    aspect: 280 / 160,
    top: "#5FA4F9",
    dark: true,
    iconTop: "#5B8CF0",
    ink: "#1D4ED8",
    wash: "#E1E9FB",
  },
  bonus: {
    kind: "scene",
    aspect: 280 / 160,
    top: "#FEF3C6",
    iconTop: "#A879F5",
    ink: "#6D28D9",
    wash: "#EFE7FD",
  },
};

export function HeroArt({
  game,
  width,
  height,
  still = false,
}: {
  game: SaliGame;
  width: number;
  height: number;
  /** Hub cards: no engine flame, nothing animating. */
  still?: boolean;
}) {
  switch (game.slug) {
    case "space":
      return <ShipLaunchpad width={width} height={height} igniting={!still} />;
    case "air":
      return <JetHero width={width} height={height} accent={game.accent} />;
    case "land":
      return <RacecarHero width={width} height={height} accent={game.accent} />;
    case "innards":
      return (
        <SubmersibleHero width={width} height={height} accent={game.accent} />
      );
    case "high-seas":
      return <BoatHero width={width} height={height} accent={game.accent} />;
    case "underwater":
      return (
        <SubHeroExterior width={width} height={height} accent={game.accent} />
      );
    case "bonus":
      return <BabyHero width={width} height={height} accent={game.accent} />;
    default:
      return null;
  }
}

/**
 * The game's art framed for a card: scene art fills the frame,
 * object art floats on its soft stage gradient. Never animates, so a
 * row of these stays cheap to draw. `fit` scales the art (object
 * art only); `pad` grows the art past the frame so a parent can
 * slide it for parallax without showing an edge.
 */
export const ArtStage = memo(function ArtStage({
  game,
  width,
  height,
  fit = 0.78,
  pad = 0,
}: {
  game: SaliGame;
  width: number;
  height: number;
  fit?: number;
  pad?: number;
}) {
  const spec = HERO[game.slug] ?? HERO.bonus;
  const boxW = width + pad * 2;
  const boxH = height + pad * 2;
  let w: number;
  let h: number;
  if (spec.kind === "scene") {
    // cover
    w = Math.max(boxW, boxH * spec.aspect);
    h = w / spec.aspect;
  } else {
    // contain, then scale down to sit on the stage
    const k = fit * (spec.scale ?? 1);
    w = Math.min(boxW, boxH * spec.aspect) * k;
    h = w / spec.aspect;
  }
  return (
    <View
      pointerEvents="none"
      style={{ width, height, overflow: "hidden", backgroundColor: spec.top }}
    >
      {spec.kind === "object" ? (
        <LinearGradient
          colors={spec.stage ?? [spec.top, spec.top, spec.wash]}
          locations={[0, 0.6, 1]}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      <View
        style={{
          position: "absolute",
          left: (width - w) / 2,
          top: (height - h) / 2,
          width: w,
          height: h,
        }}
      >
        <HeroArt game={game} width={w} height={h} still />
      </View>
    </View>
  );
});
