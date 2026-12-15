// SALIHUB /salihub/:slug/play
// -----------------------------------------------------------------
// Scaffold route: mounts the MGC console around a *debug* play
// surface that just pretty-prints every control value in real time.
// Once a real game surface lands (first candidate: Space), we'll
// swap the debug surface for the game module reading the same
// MGCControlState.
//
// Access rules:
//   • Opens only if the writer's tier meets the game's gate AND the
//     game is marked `status: "ready"` in the registry.
//   • Everything else lands here briefly, sees the "coming soon"
//     block, and is pushed back to the game's start screen.

import Feather from "@react-native-vector-icons/feather";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { gameBySlug, SaliGame } from "@/src/games/registry";
import { MGCConsole, type MGCControlState, type MGCGameRef } from "@/src/games/mgc/console";
import SpaceGame from "@/src/games/space/space";
import { throttleFloor as spaceThrottleFloor } from "@/src/games/space/levels";
import AirGame from "@/src/games/air/air";
import LandGame from "@/src/games/land/land";
import InnardsGame from "@/src/games/innards/innards";
import HighSeasGame from "@/src/games/high-seas/high-seas";
import UnderwaterGame from "@/src/games/underwater/underwater";
import BonusGame from "@/src/games/bonus/bonus";
import {
  PlayEntrance,
  PlayExit,
  sceneBase,
} from "@/src/games/salihub/transition/entrance";
import { useEntitlements } from "@/src/lib/entitlements";
import type { Tier } from "@/src/lib/tier";
import { tierMeets } from "@/src/lib/tier";
import { colors } from "@/src/theme";

const SHIPPING_TIERS: ReadonlySet<string> = new Set([
  "blueprint",
  "author",
  "studio",
  "carpet",
  // v5 "extant" doesn't yet exist in Tier[], so tierMeets casts to
  // Tier and tierRank("extant") = -1 — meaning every writer passes
  // the gate during preview. Flip this out once the v5 product ships.
  "extant",
  // v6 "terra" — same preview-mode allow-through as extant.
  "terra",
]);

export default function SaliPlayScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const ent = useEntitlements();
  const game = gameBySlug(String(slug ?? ""));

  const [ctrl, setCtrl] = useState<MGCControlState | null>(null);
  const [leaving, setLeaving] = useState(false);
  const gameRef = useRef<MGCGameRef>(null);

  // Bounce back to start screen only if the writer's tier doesn't
  // own this game. Reserved-but-tier-owned games are allowed in so
  // writers can play with the MGC debug surface.
  useEffect(() => {
    if (!game || ent.loading) return;
    const unlocked =
      SHIPPING_TIERS.has(game.tier) &&
      tierMeets(ent.effectiveTier, game.tier as Tier);
    if (!unlocked) {
      router.replace(`/salihub/${game.slug}` as any);
    }
  }, [game, ent.effectiveTier, ent.loading]);

  if (!game) {
    return (
      <View style={styles.missing}>
        <Stack.Screen options={{ title: "Not found" }} />
        <Feather name="help-circle" size={28} color={colors.muted} />
        <Text style={styles.missingText}>Unknown game slot.</Text>
      </View>
    );
  }

  // MGC skeleton + a debug surface that live-prints the controls.
  return (
    <>
      <Stack.Screen
        options={{
          headerShown: false,
          title: game.title,
          orientation: "landscape",
          // The start page's scene covers the hand-off, so no slide,
          // and the screen behind it is the scene's own solid colour.
          animation: "none",
          contentStyle: { backgroundColor: sceneBase(game.slug, game.accent) },
        }}
      />
      <MGCConsole
        ref={gameRef}
        title={game.title}
        letter={game.letter}
        maxLevel={
          game.slug === "space"
            ? 12 /* Space has Elite L10-L12 */
            : game.slug === "air"
              ? 12 /* Air Elite L10/L11/L12 shipped (L11 placeholder) */
              : game.slug === "land"
                ? 12 /* Land Elite L10/L11/L12 shipping */
                : game.slug === "innards"
                  ? 12 /* Innards ships Flashback L10 + Escort L11 + Mirror L12 */
                  : game.slug === "high-seas"
                    ? 12 /* High Seas home leg L10-L12 */
                    : game.slug === "bonus"
                      ? 12 /* Baby Basha Germ Backyard L10 Sandbox Siege + L11 Patio Jungle + L12 Lord Influenza */
                      : 9 /* Others cap at 9 */
        }
        onControlChange={setCtrl}
        onBack={() => setLeaving(true)}
        throttleFloor={
          game.slug === "space" ? spaceThrottleFloor : undefined
        }
      >
        {game.slug === "space" ? (
          // First shipped doodle. Tech-demo surface; see
          // src/games/space/space.tsx for what each control drives.
          <SpaceGame
            state={ctrl}
            onExit={() => router.replace(`/salihub/${game.slug}` as any)}
          />
        ) : game.slug === "air" ? (
          // Second shipped doodle. Cockpit-first flight sim.
          <AirGame state={ctrl} />
        ) : game.slug === "land" ? (
          // Third shipped doodle. Graph-paper landspeed F1.
          <LandGame state={ctrl} />
        ) : game.slug === "innards" ? (
          // Fourth shipped doodle. Pill-cam submersible expedition
          // through the human body — hand-drawn SVG throughout.
          <InnardsGame state={ctrl} />
        ) : game.slug === "high-seas" ? (
          // Fifth shipped doodle. Cigar-boat racing on a watercolour
          // sea — quad outboards, buoys, aggressive rivals, 9 levels
          // and 21 laps with the throttle-floor race rule.
          <HighSeasGame state={ctrl} />
        ) : game.slug === "underwater" ? (
          // Sixth shipped doodle. Single-seat deep-sea submersible
          // with a 9-level scripted descent (launch → beacon lock →
          // shallow valleys → shadowed canyon → squid pin → deep
          // chase with rearview mirror → pike siege → emergency
          // ascent → drift-net escape with the torch arm).
          <UnderwaterGame state={ctrl} />
        ) : game.slug === "bonus" ? (
          // Seventh (and final) SALIHUB doodle. Toddler vs. germs
          // platformer-basher. BANK aims a bash crosshair, THROTTLE
          // winds the plush rattle (bash fires above the trigger
          // threshold), PITCH jumps between crib tiers. Nursery
          // zone (L1-L3) ships fully playable; Kitchen & Bathroom
          // zones scaffold the same loop for now.
          <BonusGame state={ctrl} />
        ) : (
          <DebugSurface game={game} state={ctrl} />
        )}
      </MGCConsole>
      <PlayEntrance
        slug={game.slug}
        accent={game.accent}
        letter={game.letter}
        title={game.title}
      />
      {leaving ? (
        <PlayExit
          slug={game.slug}
          accent={game.accent}
          onDone={() => router.dismissTo("/salihub" as never)}
        />
      ) : null}
    </>
  );
}

// ----------------------------------------------------------------- //
// Debug play surface — a temporary stand-in so we can validate      //
// every control is wired. It just pretty-prints MGCControlState.    //
// ----------------------------------------------------------------- //

function DebugSurface({
  game,
  state,
}: {
  game: SaliGame;
  state: MGCControlState | null;
}) {
  return (
    <View style={[styles.debug, { backgroundColor: game.accentSoft }]}>
      <View style={styles.debugHeader}>
        <View style={[styles.letterChip, { backgroundColor: game.accent }]}>
          <Text style={styles.letterChipText}>{game.letter}</Text>
        </View>
        <View>
          <Text style={[styles.debugTitle, { color: game.accent }]}>
            {game.title}
          </Text>
          <Text style={styles.debugTag}>{game.tagline}</Text>
        </View>
      </View>

      <Text style={styles.debugBanner}>
        🔧 MGC DEBUG SURFACE — real game surface arrives later
      </Text>

      <View style={styles.debugGrid}>
        <DebugStat label="Pitch" value={state ? state.pitch.toFixed(2) : "—"} />
        <DebugStat label="Bank" value={state ? state.bank.toFixed(2) : "—"} />
        <DebugStat label="Throttle" value={state ? state.throttle.toFixed(2) : "—"} />
        <DebugStat label="Direction" value={state ? state.direction : "—"} />
        <DebugStat label="Level" value={state ? String(state.level) : "—"} />
        <DebugStat label="Hand" value={state ? state.handedness : "—"} />
      </View>

      <Text style={styles.debugHint}>
        Move any slider, tap any round button — the values update
        live. Double-tap both bank bars together, twice within 1.5s,
        to invert the control clusters.
      </Text>
    </View>
  );
}

function DebugStat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.statChip}>
      <Text style={styles.statLabel}>{label.toUpperCase()}</Text>
      <Text style={styles.statValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  missing: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: colors.background,
  },
  missingText: {
    color: colors.muted,
    fontSize: 13,
  },
  debug: {
    flex: 1,
    padding: 18,
    gap: 14,
  },
  debugHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  letterChip: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  letterChipText: {
    color: "#fff",
    fontSize: 18,
    fontWeight: "900",
  },
  debugTitle: {
    fontSize: 18,
    fontWeight: "800",
    letterSpacing: -0.3,
  },
  debugTag: {
    color: colors.muted,
    fontSize: 12,
  },
  debugBanner: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.6,
    marginTop: -4,
  },
  debugGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  statChip: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: colors.surface,
    minWidth: 100,
    borderWidth: 1,
    borderColor: colors.border,
  },
  statLabel: {
    color: colors.muted,
    fontSize: 9,
    letterSpacing: 1.4,
    fontWeight: "800",
  },
  statValue: {
    color: colors.onSurface,
    fontSize: 15,
    fontWeight: "800",
    letterSpacing: -0.2,
    marginTop: 2,
  },
  debugHint: {
    color: colors.muted,
    fontSize: 11,
    lineHeight: 15,
    fontStyle: "italic",
    marginTop: "auto",
  },
});
