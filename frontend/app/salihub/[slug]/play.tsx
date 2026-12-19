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

import { SpaceConsole } from "@/src/games/space/hud/space-console";
import { SpaceLaunch } from "@/src/games/space/launch/launch-sequence";
import { LandConsole } from "@/src/games/land/hud/land-console";
import { RaceStart } from "@/src/games/land/launch/race-start";
import { AirConsole } from "@/src/games/air/hud/air-console";
import { InnardsConsole } from "@/src/games/innards/tunnel/innards-console";
import { HighSeasConsole } from "@/src/games/high-seas/race/high-seas-console";
import { UnderwaterConsole } from "@/src/games/underwater/dive/underwater-console";
import { BBGConsole } from "@/src/games/bonus/night/bbg-console";
import { go } from "@/src/games/salihub/nav";
import Feather from "@react-native-vector-icons/feather";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { gameBySlug, SaliGame } from "@/src/games/registry";
import {
  MGCConsole,
  type MGCControlState,
  type MGCGameRef,
} from "@/src/games/mgc/console";
import SpaceGame from "@/src/games/space/space";
import type { MissionRun } from "@/src/games/salihub/missions/engine";
import {
  type Mission,
  missionByN,
  missionSet,
  pad2,
  progressNow,
  requestMissionList,
  saveOutcome,
} from "@/src/games/salihub/missions/data";
import {
  MissionPause,
  MissionResult,
  type ResultData,
} from "@/src/games/salihub/missions/ui";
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
  const {
    slug,
    mission: missionParam,
    coords,
  } = useLocalSearchParams<{
    slug: string;
    mission?: string;
    coords?: string;
  }>();
  const ent = useEntitlements();
  const game = gameBySlug(String(slug ?? ""));
  // Every game plays one mission (three levels) at a time.
  const gameSlug = String(slug ?? "") || "space";
  const set = missionSet(gameSlug);

  const [ctrl, setCtrl] = useState<MGCControlState | null>(null);
  const [leaving, setLeaving] = useState(false);
  const gameRef = useRef<MGCGameRef>(null);

  // Space runs one mission at a time. `key` remounts the console and
  // the game for a restart or the next mission, so every run starts
  // from a clean slate.
  const [run, setRun] = useState<{
    mission: Mission;
    key: number;
    coords: boolean | null;
  }>(() => ({
    mission: missionByN(gameSlug, Number(missionParam) || 1),
    key: 0,
    coords: coords === "1" ? true : coords === "0" ? false : null,
  }));
  const [result, setResult] = useState<ResultData | null>(null);

  const onMissionEnd = useCallback(
    (r: MissionRun) => {
      const m = run.mission;
      saveOutcome(gameSlug, {
        mission: m.n,
        cleared: r.cleared,
        score: r.score,
        coordsLocked: r.coordsLocked,
      }).then(({ newBest, best }) => {
        setResult({
          cleared: r.cleared,
          reason: r.reason,
          score: r.score,
          levelsCleared: r.cleared
            ? m.last - m.first + 1
            : Math.max(0, Math.min(m.last - m.first + 1, r.maxLevel - m.first)),
          extra:
            r.ink !== undefined
              ? { label: "Ink", value: String(r.ink) }
              : undefined,
          best,
          newBest,
        });
      });
    },
    [run.mission, gameSlug],
  );

  const startMission = (n: number) => {
    setResult(null);
    setCtrl(null);
    setRun((prev) => ({
      mission: missionByN(gameSlug, n),
      key: prev.key + 1,
      coords: progressNow(gameSlug)?.coordsLocked ?? prev.coords,
    }));
  };

  const toMissions = () => {
    requestMissionList();
    setLeaving(true);
  };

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

  const isMission = !!set;
  const unit = (set?.unit ?? "Mission").toUpperCase();
  const span = run.mission.last - run.mission.first + 1;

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
          // The start page's scene covers the hand-off, so no slide,
          // and the screen behind it is the scene's own solid colour.
          animation: "none",
          contentStyle: { backgroundColor: sceneBase(game.slug, game.accent) },
        }}
      />
      {game.slug === "space" ? (
        <SpaceConsole
          key={`${gameSlug}-${run.key}`}
          ref={gameRef}
          initialLevel={isMission ? run.mission.first : 1}
          minLevel={isMission ? run.mission.first : 1}
          maxLevel={isMission ? run.mission.last : 12}
          levelLabel={
            isMission
              ? (lvl) =>
                  `${unit} ${pad2(run.mission.n)} · LEVEL ${Math.min(span, Math.max(1, lvl - run.mission.first + 1))} OF ${span}`
              : undefined
          }
          onControlChange={setCtrl}
          throttleFloor={spaceThrottleFloor}
          onBack={() => setLeaving(true)}
          onRestart={isMission ? () => startMission(run.mission.n) : undefined}
          onMissions={isMission ? toMissions : undefined}
        >
          <SpaceGame
            state={ctrl}
            mission={run.mission}
            coordsLocked={run.coords}
            onMissionEnd={onMissionEnd}
            externalHud
            onExit={() =>
              go(() => router.replace(`/salihub/${game.slug}` as any))
            }
          />
        </SpaceConsole>
      ) : game.slug === "air" ? (
        <AirConsole
          key={`${gameSlug}-${run.key}`}
          ref={gameRef}
          initialLevel={isMission ? run.mission.first : 1}
          minLevel={isMission ? run.mission.first : 1}
          maxLevel={isMission ? run.mission.last : 12}
          levelLabel={(lvl) =>
            isMission
              ? `Air · ${unit.charAt(0)}${unit.slice(1).toLowerCase()} ${pad2(run.mission.n)} · Level ${Math.min(span, Math.max(1, lvl - run.mission.first + 1))} / ${span}`
              : `Air · Level ${lvl} / 9`
          }
          onControlChange={setCtrl}
          onBack={() => setLeaving(true)}
          onRestart={isMission ? () => startMission(run.mission.n) : undefined}
          onMissions={isMission ? toMissions : undefined}
        >
          <AirGame
            state={ctrl}
            mission={run.mission}
            coordsLocked={run.coords}
            onMissionEnd={onMissionEnd}
            externalHud
          />
        </AirConsole>
      ) : game.slug === "land" ? (
        <LandConsole
          key={`${gameSlug}-${run.key}`}
          ref={gameRef}
          initialLevel={isMission ? run.mission.first : 1}
          minLevel={isMission ? run.mission.first : 1}
          maxLevel={isMission ? run.mission.last : 12}
          levelLabel={
            isMission
              ? (lvl) =>
                  `${unit} ${pad2(run.mission.n)} · LEVEL ${Math.min(span, Math.max(1, lvl - run.mission.first + 1))} OF ${span}`
              : undefined
          }
          onControlChange={setCtrl}
          onBack={() => setLeaving(true)}
          onRestart={isMission ? () => startMission(run.mission.n) : undefined}
          onMissions={isMission ? toMissions : undefined}
        >
          <LandGame
            state={ctrl}
            mission={run.mission}
            coordsLocked={run.coords}
            onMissionEnd={onMissionEnd}
            externalHud
          />
        </LandConsole>
      ) : game.slug === "innards" ? (
        // Innards: pill-cam tunnel with the hospital intro as its
        // entrance (see src/games/innards/tunnel/).
        <InnardsConsole
          key={`${gameSlug}-${run.key}`}
          ref={gameRef}
          initialLevel={isMission ? run.mission.first : 1}
          minLevel={isMission ? run.mission.first : 1}
          maxLevel={isMission ? run.mission.last : 12}
          levelLabel={
            isMission
              ? (lvl) =>
                  `${unit} ${pad2(run.mission.n)} · LEVEL ${Math.min(span, Math.max(1, lvl - run.mission.first + 1))} OF ${span}`
              : undefined
          }
          mission={isMission ? run.mission : undefined}
          onMissionEnd={onMissionEnd}
          onControlChange={setCtrl}
          onBack={() => setLeaving(true)}
          onRestart={isMission ? () => startMission(run.mission.n) : undefined}
          onMissions={isMission ? toMissions : undefined}
        />
      ) : game.slug === "high-seas" ? (
        // High Seas: 21-lap buoy race on a WebGL ocean, ported from
        // hanmackay's approved highseas-ui.html (see
        // src/games/high-seas/race/). One leg = one race = three levels.
        <HighSeasConsole
          key={`${gameSlug}-${run.key}`}
          ref={gameRef}
          initialLevel={isMission ? run.mission.first : 1}
          minLevel={isMission ? run.mission.first : 1}
          maxLevel={isMission ? run.mission.last : 3}
          leg={isMission ? run.mission.n : 1}
          levelLabel={
            isMission
              ? (lvl) =>
                  `${unit} ${pad2(run.mission.n)} · LEVEL ${Math.min(span, Math.max(1, lvl - run.mission.first + 1))} OF ${span}`
              : undefined
          }
          mission={isMission ? run.mission : undefined}
          onMissionEnd={onMissionEnd}
          onControlChange={setCtrl}
          onBack={() => setLeaving(true)}
          onRestart={isMission ? () => startMission(run.mission.n) : undefined}
          onMissions={isMission ? toMissions : undefined}
        />
      ) : game.slug === "underwater" ? (
        // Underwater: ship-side launch, then a WebGL dive in the SALI-1
        // sub, from hanmackay's approved redesign (see
        // src/games/underwater/dive/). One dive = three levels.
        <UnderwaterConsole
          key={`${gameSlug}-${run.key}`}
          ref={gameRef}
          initialLevel={isMission ? run.mission.first : 1}
          minLevel={isMission ? run.mission.first : 1}
          maxLevel={isMission ? run.mission.last : 3}
          levelLabel={
            isMission
              ? (lvl) =>
                  `${unit} ${pad2(run.mission.n)} · LEVEL ${Math.min(span, Math.max(1, lvl - run.mission.first + 1))} OF ${span}`
              : undefined
          }
          mission={isMission ? run.mission : undefined}
          onMissionEnd={onMissionEnd}
          onControlChange={setCtrl}
          onBack={() => setLeaving(true)}
          onRestart={isMission ? () => startMission(run.mission.n) : undefined}
          onMissions={isMission ? toMissions : undefined}
        />
      ) : game.slug === "bonus" ? (
        // Baby Basha Germ: Officer BB's night watch through the house,
        // with the 2:14 AM wake-up as its entrance (see
        // src/games/bonus/night/). One room = three levels.
        <BBGConsole
          key={`${gameSlug}-${run.key}`}
          ref={gameRef}
          initialLevel={isMission ? run.mission.first : 1}
          minLevel={isMission ? run.mission.first : 1}
          maxLevel={isMission ? run.mission.last : 12}
          levelLabel={
            isMission
              ? (lvl) =>
                  `${unit} ${pad2(run.mission.n)} · LEVEL ${Math.min(span, Math.max(1, lvl - run.mission.first + 1))} OF ${span}`
              : undefined
          }
          mission={isMission ? run.mission : undefined}
          onMissionEnd={onMissionEnd}
          onControlChange={setCtrl}
          onBack={() => setLeaving(true)}
          onRestart={isMission ? () => startMission(run.mission.n) : undefined}
          onMissions={isMission ? toMissions : undefined}
        />
      ) : (
        <MGCConsole
          key={`${gameSlug}-${run.key}`}
          ref={gameRef}
          title={game.title}
          letter={game.letter}
          initialLevel={isMission ? run.mission.first : 1}
          minLevel={isMission ? run.mission.first : 1}
          levelLabel={
            isMission
              ? (lvl) =>
                  `${unit} ${pad2(run.mission.n)} · LEVEL ${Math.min(span, Math.max(1, lvl - run.mission.first + 1))} OF ${span}`
              : undefined
          }
          renderPause={
            isMission && !result
              ? ({ resume, hud, level }) => (
                  <MissionPause
                    slug={gameSlug}
                    mission={run.mission}
                    level={level}
                    hud={hud}
                    onResume={resume}
                    onRestart={() => startMission(run.mission.n)}
                    onMissions={toMissions}
                  />
                )
              : undefined
          }
          maxLevel={
            isMission
              ? run.mission.last /* one mission: three of the game's levels */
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
          onBack={() => {
            setLeaving(true);
          }}
          throttleFloor={game.slug === "space" ? spaceThrottleFloor : undefined}
        >
          {game.slug === "space" ? (
            // First shipped doodle. Tech-demo surface; see
            // src/games/space/space.tsx for what each control drives.
            <SpaceGame
              state={ctrl}
              mission={run.mission}
              coordsLocked={run.coords}
              onMissionEnd={onMissionEnd}
              onExit={() =>
                go(() => router.replace(`/salihub/${game.slug}` as any))
              }
            />
          ) : game.slug === "air" ? (
            // Second shipped doodle. Cockpit-first flight sim.
            <AirGame
              state={ctrl}
              mission={run.mission}
              coordsLocked={run.coords}
              onMissionEnd={onMissionEnd}
            />
          ) : game.slug === "land" ? (
            // Third shipped doodle. Graph-paper landspeed F1.
            <LandGame
              state={ctrl}
              mission={run.mission}
              coordsLocked={run.coords}
              onMissionEnd={onMissionEnd}
            />
          ) : game.slug === "innards" ? (
            // Fourth shipped doodle. Pill-cam submersible expedition
            // through the human body — hand-drawn SVG throughout.
            <InnardsGame
              state={ctrl}
              mission={run.mission}
              coordsLocked={run.coords}
              onMissionEnd={onMissionEnd}
            />
          ) : game.slug === "high-seas" ? (
            // Fifth shipped doodle. Cigar-boat racing on a watercolour
            // sea — quad outboards, buoys, aggressive rivals, 9 levels
            // and 21 laps with the throttle-floor race rule.
            <HighSeasGame
              state={ctrl}
              mission={run.mission}
              coordsLocked={run.coords}
              onMissionEnd={onMissionEnd}
            />
          ) : game.slug === "underwater" ? (
            // Sixth shipped doodle. Single-seat deep-sea submersible
            // with a 9-level scripted descent (launch → beacon lock →
            // shallow valleys → shadowed canyon → squid pin → deep
            // chase with rearview mirror → pike siege → emergency
            // ascent → drift-net escape with the torch arm).
            <UnderwaterGame
              state={ctrl}
              mission={run.mission}
              coordsLocked={run.coords}
              onMissionEnd={onMissionEnd}
            />
          ) : game.slug === "bonus" ? (
            // Seventh (and final) SALIHUB doodle. Toddler vs. germs
            // platformer-basher. BANK aims a bash crosshair, THROTTLE
            // winds the plush rattle (bash fires above the trigger
            // threshold), PITCH jumps between crib tiers. Nursery
            // zone (L1-L3) ships fully playable; Kitchen & Bathroom
            // zones scaffold the same loop for now.
            <BonusGame
              state={ctrl}
              mission={run.mission}
              coordsLocked={run.coords}
              onMissionEnd={onMissionEnd}
            />
          ) : (
            <DebugSurface game={game} state={ctrl} />
          )}
        </MGCConsole>
      )}
      {isMission && result ? (
        <MissionResult
          slug={gameSlug}
          mission={run.mission}
          data={result}
          onNext={() => startMission(run.mission.n + 1)}
          onReplay={() => startMission(run.mission.n)}
          onMissions={toMissions}
        />
      ) : null}
      {game.slug === "space" ? (
        <SpaceLaunch key={`entrance-${run.key}`} accent={game.accent} />
      ) : game.slug === "land" ? (
        <RaceStart key={`entrance-${run.key}`} />
      ) : game.slug === "air" ? null /* the takeoff is Air's entrance (AirConsole) */ : game.slug ===
        "innards" ? null /* the hospital intro is Innards' entrance (InnardsConsole) */ : game.slug ===
        "high-seas" ? null /* the race rules card and start lights are High Seas' entrance */ : game.slug ===
        "underwater" ? null /* the ship-side launch is Underwater's entrance (UnderwaterConsole) */ : game.slug ===
        "bonus" ? null /* the 2:14 AM wake-up is Baby Basha Germ's entrance (BBGConsole) */ : (
        <PlayEntrance
          key={`entrance-${run.key}`}
          slug={game.slug}
          accent={game.accent}
          letter={game.letter}
          title={game.title}
        />
      )}
      {leaving ? (
        <PlayExit
          slug={game.slug}
          accent={game.accent}
          onDone={() =>
            go(() => router.dismissTo(`/salihub/${game.slug}` as never))
          }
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
        <DebugStat
          label="Throttle"
          value={state ? state.throttle.toFixed(2) : "—"}
        />
        <DebugStat label="Direction" value={state ? state.direction : "—"} />
        <DebugStat label="Level" value={state ? String(state.level) : "—"} />
        <DebugStat label="Hand" value={state ? state.handedness : "—"} />
      </View>

      <Text style={styles.debugHint}>
        Move any slider, tap any round button — the values update live.
        Double-tap both bank bars together, twice within 1.5s, to invert the
        control clusters.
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
