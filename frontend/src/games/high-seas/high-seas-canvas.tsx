// High Seas — the SALIHUB watercolour speedboat game.
// -----------------------------------------------------------------
// Cockpit-first by default: driver's POV from behind the wheel of
// a cigar boat with four outboards on the transom. The horizon
// slides past as the boat scrolls down the course. Buoys and rival
// boats come down the lanes toward us; the writer steers with the
// BANK bars and modulates the throttle.
//
// Scripted 9-level race (21 laps):
//   L1 Harbor Burble           lap 1  (idle, no hazards)
//   L2 Air Horn                lap 2  (start horn, sparse buoys)
//   L3 Open Water              laps 3-4
//   L4 Buoy Chicane            laps 5-6
//   L5 Dirty Rivals            laps 7-8
//   L6 Ocean Swell             laps 9-11
//   L7 The Narrows             laps 12-14 (box-in attempt)
//   L8 Squall                  laps 15-17 (wave bumps)
//   L9 Chequered Buoy          laps 18-21
//
// Stuck throttle: every level after L1 has a floor equal to the
// previous level's start throttle. Trying to pull below it clamps
// the throttle and plays the "alert" beep.
//
// The ship-in-a-bottle on the dashboard furls → full canvas when
// the writer holds top speed on a clear stretch (passed to
// CockpitView via the `sailFurl` prop, 0..1).

import { go } from "@/src/games/salihub/nav";
import { useCallback, useEffect, useRef, useState } from "react";
import { router } from "expo-router";
import {
  LayoutChangeEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Svg, {
  Defs,
  Ellipse,
  G,
  Line,
  LinearGradient,
  Path,
  Rect,
  Stop,
} from "react-native-svg";

import { useMGC, type MGCControlState } from "@/src/games/mgc/console";
import { readForgivenessFor, livesForMode } from "@/src/lib/forgiveness";
import { SEA_LEVELS, seaLevel, seaThrottleFloor, TOTAL_LAPS, MAIN_RACE_END_LAP } from "./levels";
import { recordRun } from "./highscores";
import SeaGameOverCard, {
  fmtLap,
  type SeaLevelStat,
  type SeaLocalRank,
  type SeaRecap,
} from "./game-over-card";
import CockpitView from "./cockpit-view";
import ThrottleFloorBrief from "@/src/games/common/throttle-floor-brief";
import { useBoatSounds } from "./sounds";
import RulesCard from "./rules-card";
import CoordLockPrompt from "./coord-lock-prompt";
import RadioBanner from "./radio-banner";
import FuelGauge from "./fuel-gauge";
import type { SonarBoat } from "./sonar";
import {
  loadTelemetry,
  setCoordLocked,
  setLastRunBuoyHits,
  pushOvertake,
  type OvertakeSide,
} from "./telemetry";
import {
  BASE_LAP_SEC,
  HIT_RADIUS,
  INVULN_SEC,
  TOP_SPEED_THRESHOLD,
  SAIL_UNFURL_SEC,
  DODGE_SEC,
  BUOY_PENALTY,
  KNOTS_FULL_THROTTLE,
  ts,
  mixColor,
  rollLapSec,
  computeStandings,
  type StandingsFinisher,
} from "./helpers";
import {
  MISSION_CLEARED,
  type MissionProps,
  useEntranceHold,
  useMissionReport,
  useMissionStart,
} from "@/src/games/salihub/missions/engine";

// ----------------------------------------------------------------- //
// Local types + rival seed data                                     //
// ----------------------------------------------------------------- //

type Buoy = {
  id: number;
  x: number;     // 0..1 lateral
  y: number;     // 0..1 depth (0 = far, 1 = at us)
  vy: number;    // extra vertical speed on top of boat speed
  kind: "orange" | "yellow" | "chequered";
};

type Rival = {
  id: number;
  x: number;
  y: number;
  vy: number;
  color: string;
  aggressive: boolean;
};

type BoxEvent = {
  id: number;
  expiresAt: number;
  initialBank: number;
  initialThrottle: number;
  leftId: number;
  rightId: number;
};

// Named lead rivals — three leaderboard contenders simulated for
// the whole 21-lap race. Each has a base lap time, a noise band,
// a visible colour on sonar, and a lateral lane for the sonar
// bearing calc (0 = left of player, 1 = right).
type RivalRacer = {
  id: string;
  name: string;
  tag: string;           // two-char sonar label
  color: string;
  baseLapSec: number;    // ideal lap time
  noiseSec: number;      // random band added each lap
  laneX: number;         // 0..1, lateral position for sonar
  // Live state —
  lapsDone: number;
  lapProgress: number;   // 0..1
  rolledLapSec: number;  // sampled lap time for the current lap
  lapTimesMs: number[];
  finishMs: number | null;
  totalRaceMs: number;   // accumulates until finish
};

const RIVAL_SEED: readonly Omit<
  RivalRacer,
  "lapsDone" | "lapProgress" | "rolledLapSec" | "lapTimesMs" | "finishMs" | "totalRaceMs"
>[] = [
  {
    id: "ming",
    name: "Ming",
    tag: "MG",
    color: "#DC2626",
    baseLapSec: 10.6,
    noiseSec: 0.9,
    laneX: 0.28,
  },
  {
    id: "singh",
    name: "Singh",
    tag: "SG",
    color: "#F59E0B",
    baseLapSec: 11.0,
    noiseSec: 1.0,
    laneX: 0.5,
  },
  {
    id: "king",
    name: "King",
    tag: "KG",
    color: "#2563EB",
    baseLapSec: 11.4,
    noiseSec: 1.2,
    laneX: 0.72,
  },
];

export type HSFinalStanding = {
  rank: number;          // 1-based
  name: string;
  isPlayer: boolean;
  totalRaceMs: number | null;
  bestLapMs: number | null;
  podiumBonus: number;
  fastestLapBonus: number;
  laps?: number;         // Laps completed at race end (for DNF labels)
};

type Props = MissionProps & {
  state: MGCControlState | null;
};

export default function HighSeasCanvas({ state, mission, onMissionEnd }: Props) {
  // Mission mode: one race leg of three levels (see salihub/missions).
  const [leg] = useState(mission);
  // Whether the run ended on a winning finish (set by triggerGameOver).
  const victoryRef = useRef(false);
  const mgc = useMGC();
  // Hold the run still while the entrance countdown shows.
  const entranceHold = useEntranceHold();
  const mgcRef = useRef(mgc);
  mgcRef.current = mgc;
  const sounds = useBoatSounds();

  const [box, setBox] = useState({ w: 320, h: 180 });
  const boxRef = useRef(box);
  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    const next = { w: width, h: height };
    boxRef.current = next;
    setBox(next);
  }, []);

  // Core state
  const levelRef = useRef(1);
  const levelElapsedRef = useRef(0);
  const scoreRef = useRef(0);
  const maxLivesRef = useRef(3);
  const livesRef = useRef(3);
  const boatXRef = useRef(0.5);
  const speedRef = useRef(0);
  const rpmRef = useRef(0);
  const scrollRef = useRef(0);
  const enginesRef = useRef<[boolean, boolean, boolean, boolean]>([
    true,
    true,
    true,
    true,
  ]);

  // Race timing
  const lapRef = useRef(0);
  const lapStartMsRef = useRef<number>(0);
  const lapTimesRef = useRef<number[]>([]);
  const bestLapMsRef = useRef<number | null>(null);
  const raceStartMsRef = useRef<number | null>(null);
  const lapAccumRef = useRef(0);

  // Hazards
  const buoysRef = useRef<Buoy[]>([]);
  const rivalsRef = useRef<Rival[]>([]);
  const nextIdRef = useRef(1);
  const invulnUntilRef = useRef(0);
  const buoyTimerRef = useRef(0);
  const rivalTimerRef = useRef(0);
  const bumpTimerRef = useRef(0);
  const boxEventRef = useRef<BoxEvent | null>(null);
  const l7BoxFiredRef = useRef(false);
  const hornFiredRef = useRef(false);

  // Scoring accumulators
  const statsRef = useRef<Map<number, SeaLevelStat>>(new Map());
  const levelScoreStartRef = useRef<Map<number, number>>(new Map());
  const floorStuckRef = useRef(false);
  const [, setFloorStuck] = useState(false);

  // Rival field + race scoring
  const rivalsFieldRef = useRef<RivalRacer[]>([]);
  const buoyHitsRef = useRef(0);
  const sevenLapStartLapRef = useRef(0);              // lap index boundary for the 7-lap avg
  const sevenLapSpeedSumRef = useRef(0);              // sum of per-lap avg speeds since boundary
  const perLapAvgSpeedRef = useRef<number[]>([]);     // list of player per-lap avg speeds
  const currentLapSpeedSumRef = useRef(0);            // sum of instantaneous speed * dt since lap start
  const currentLapTimeSumRef = useRef(0);             // sum of dt since lap start
  const sevenLapBonusesRef = useRef<{ atLap: number; knots: number }[]>([]);
  const playerFinishMsRef = useRef<number | null>(null);
  const finalStandingsRef = useRef<HSFinalStanding[] | null>(null);
  const [latestBonus, setLatestBonus] = useState<string | null>(null);

  // Sail unfurl state — accumulates seconds held above threshold
  const sailHoldRef = useRef(0);

  // Wake trail — rolling buffer of recent boat positions; renders
  // as foam puffs behind the player on the sea surface.
  const wakeTrailRef = useRef<{ x: number; y: number; age: number }[]>([]);
  const wakeSampleAccumRef = useRef(0);

  // UI state
  const [, setTick] = useState(0);
  const [brief, setBrief] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [gameOverReason, setGameOverReason] = useState<string | null>(null);
  const gameOverReasonRef = useRef<string | null>(null);
  const [recap, setRecap] = useState<SeaRecap | null>(null);

  // Pre-launch throttle-floor brief — holds the loop at zero until
  // the writer dismisses it the first time they open this doodle.
  const briefingPendingRef = useRef(true);
  const [briefingPending, setBriefingPending] = useState(true);
  // Rules card — shown after the throttle brief, before the race.
  const rulesPendingRef = useRef(true);
  const [rulesPending, setRulesPending] = useState(true);
  // L2 coord-lock prompt — shown ONCE at the start of L2. While
  // pending we don't pause the whole loop; the race just rolls on
  // and the writer either taps LOCK or lets the window close.
  const [coordPrompt, setCoordPrompt] = useState(false);
  const coordPromptShownRef = useRef(false);
  const coordLockedRef = useRef(false);

  // Whether the writer debug-jumped at any point in this run. The
  // podium + fastest-lap bonus pays out when the player crosses
  // lap 21; if they teleported there via long-press, the "race"
  // was never actually run, and the rivals are seeded in sync. Do
  // NOT pay the bonus in that case — it would otherwise auto-win
  // every debug QA session.
  const debugJumpedRef = useRef(false);
  // ---------- L10 / L11 / L12 state ----------
  // Track the previous frame's delta (ahead/behind) for each named
  // rival so we can detect lead-changes → overtakes.
  const prevDeltasRef = useRef<Record<string, number>>({});
  // Per-rival cooldown on L10 blind-spot calls so the same voice
  // doesn't repeat the same line every 3.5s. Rivals get a ~6s
  // gap between their own transmissions; the blindspot pool also
  // rotates lines so even back-to-back calls read as varied.
  const lastRadioByRivalRef = useRef<Record<string, number>>({});
  const nextBlindspotIdxRef = useRef<Record<string, number>>({});
  // Silent-overtake bonus counter (L10) — pass a rival while at
  // low throttle (<0.6) and we award +40 points.
  const silentOvertakesRef = useRef(0);
  // Hull damage 0..1 — rises with rival hits on L11. 0.5 = −10%
  // top speed; 1.0 = −35% top speed.
  const hullDamageRef = useRef(0);
  // Fuel 0..1 — L12 drains this at a throttle-scaled rate.
  const fuelRef = useRef(1);
  const fuelDrainedRef = useRef(false);
  const fuelBonusRef = useRef(0);
  // Radio message queue — shows one at a time, auto-dismisses.
  const [radio, setRadio] = useState<
    | { from: string; line: string; color: string; expiresAt: number }
    | null
  >(null);
  // Mirror of radio in a ref so the game loop (closed over the
  // initial `radio` value) can still check expiry each tick.
  const radioRef = useRef<typeof radio>(null);
  // Final L12 ending key so the debrief card can bind narrative.
  const endingRef = useRef<
    "guided-clean" | "guided-battered" | "found-clean" | "found-battered" | "ran-out" | null
  >(null);

  // Rival callout palette — keyed by rival id → the chip colour on
  // the radio banner mirrors the sonar tag.
  const RIVAL_META: Record<string, { name: string; color: string }> = {
    ming: { name: "MING", color: "#FCA5A5" },
    singh: { name: "SINGH", color: "#FCD34D" },
    king: { name: "KING", color: "#93C5FD" },
  };

  // Latest MGC state in a ref
  const stateRef = useRef<MGCControlState | null>(state);
  stateRef.current = state;

  // Player's historical overtake side preference (loaded once from
  // telemetry at mount). L11's grudge rival defends this side.
  const preferredSideRef = useRef<OvertakeSide>("outside");
  // Whether the grudge rival has been spawned on L11 this run.
  const grudgeSpawnedRef = useRef(false);
  // Did the player lead the grudge rival at the end of L11's three
  // laps? Used to fire the win/loss radio callout.
  const grudgeResultRef = useRef<"won" | "lost" | null>(null);

  // Forgiveness → lives. Loads once per mount.
  useEffect(() => {
    let alive = true;
    void readForgivenessFor("high-seas").then((mode) => {
      if (!alive) return;
      const lv = livesForMode(mode);
      maxLivesRef.current = lv;
      livesRef.current = lv;
      mgcRef.current.setHud({ score: 0, lives: lv });
    });
    // Preload persisted coord-lock. The L2 prompt still fires once
    // per run so the writer can CHANGE their mind for this race;
    // we only use the stored value to seed the game-over card's
    // "coord-lock status" readout if they never actually reached L2.
    void loadTelemetry().then((t) => {
      if (!alive) return;
      coordLockedRef.current = !!t.coordLocked;
      // Majority side across the last few overtakes determines what
      // L11's grudge rival will defend. Default "outside".
      const insideCount = t.overtakes.filter((o) => o.side === "inside").length;
      const outsideCount = t.overtakes.filter((o) => o.side === "outside").length;
      preferredSideRef.current =
        insideCount > outsideCount ? "inside" : "outside";
    });
    return () => {
      alive = false;
    };
  }, []);

  // Reset / replay
  const resetRun = useCallback(() => {
    levelRef.current = 1;
    levelElapsedRef.current = 0;
    scoreRef.current = 0;
    livesRef.current = maxLivesRef.current;
    boatXRef.current = 0.5;
    speedRef.current = 0;
    rpmRef.current = 0;
    scrollRef.current = 0;
    enginesRef.current = [true, true, true, true];
    lapRef.current = 0;
    lapStartMsRef.current = 0;
    lapTimesRef.current = [];
    bestLapMsRef.current = null;
    raceStartMsRef.current = null;
    lapAccumRef.current = 0;
    buoysRef.current = [];
    rivalsRef.current = [];
    nextIdRef.current = 1;
    invulnUntilRef.current = 0;
    buoyTimerRef.current = 0;
    rivalTimerRef.current = 0;
    bumpTimerRef.current = 0;
    boxEventRef.current = null;
    l7BoxFiredRef.current = false;
    hornFiredRef.current = false;
    // Reset L11 grudge spawn flag
    grudgeSpawnedRef.current = false;
    grudgeResultRef.current = null;
    statsRef.current = new Map();
    levelScoreStartRef.current = new Map();
    floorStuckRef.current = false;
    sailHoldRef.current = 0;
    wakeTrailRef.current = [];
    wakeSampleAccumRef.current = 0;
    debugJumpedRef.current = false;
    // Rival field reset
    rivalsFieldRef.current = RIVAL_SEED.map((r) => ({
      ...r,
      lapsDone: 0,
      lapProgress: 0,
      rolledLapSec: rollLapSec(r),
      lapTimesMs: [],
      finishMs: null,
      totalRaceMs: 0,
    }));
    buoyHitsRef.current = 0;
    sevenLapStartLapRef.current = 0;
    sevenLapSpeedSumRef.current = 0;
    perLapAvgSpeedRef.current = [];
    currentLapSpeedSumRef.current = 0;
    currentLapTimeSumRef.current = 0;
    sevenLapBonusesRef.current = [];
    playerFinishMsRef.current = null;
    finalStandingsRef.current = null;
    setLatestBonus(null);
    // L2 prompt state
    setCoordPrompt(false);
    coordPromptShownRef.current = false;
    // Persistent coord-lock: once it's EVER been locked (any prior
    // session) we keep it locked on subsequent runs. The L2 prompt
    // still fires per-run so the writer can re-affirm; dismissing
    // without tapping LOCK does NOT clear a prior lock.
    // (coordLockedRef is seeded from loadTelemetry in mount effect.)
    // L10/11/12 state
    prevDeltasRef.current = {};
    lastRadioByRivalRef.current = {};
    nextBlindspotIdxRef.current = {};
    silentOvertakesRef.current = 0;
    hullDamageRef.current = 0;
    fuelRef.current = 1;
    fuelDrainedRef.current = false;
    fuelBonusRef.current = 0;
    endingRef.current = null;
    radioRef.current = null;
    setRadio(null);
    setFloorStuck(false);
    setBrief(seaLevel(1).intro);
    setWarning(null);
    gameOverReasonRef.current = null;
    setGameOverReason(null);
    setRecap(null);
    mgcRef.current.setHud({ score: 0, lives: livesRef.current });
    mgcRef.current.setLevel(1);
  }, []);

  useEffect(() => {
    resetRun();
    const t = setTimeout(() => setBrief(null), 3500);
    return () => clearTimeout(t);
  }, [resetRun]);

  // Warning auto-dismiss
  useEffect(() => {
    if (!warning) return;
    const t = setTimeout(() => setWarning(null), 2600);
    return () => clearTimeout(t);
  }, [warning]);

  const touchStat = useCallback(
    (n: number, mutate: (s: SeaLevelStat) => void) => {
      const m = statsRef.current;
      const prev = m.get(n) ?? {
        level: n,
        score: 0,
        lapsInLevel: 0,
        bestLapMs: null,
        reached: seaLevel(n).name,
      };
      mutate(prev);
      m.set(n, prev);
    },
    [],
  );

  // advanceLevel (declared below) ends a cleared leg through this.
  const triggerGameOverRef = useRef<
    ((reason: string, victory: boolean) => Promise<void>) | null
  >(null);
  const triggerGameOver = useCallback(
    async (reason: string, victory: boolean) => {
      if (gameOverReasonRef.current) return;
      gameOverReasonRef.current = reason;
      victoryRef.current = victory;
      setGameOverReason(reason);
      setWarning(null);
      sounds.silence();
      if (victory) sounds.play("victory");

      // Standings may already have been computed at lap 21 (end of
      // main race). If so, we reuse them. Otherwise — player died
      // early — we compute DNF standings now using the shared
      // helper so the player-DNF-last + DNF-pad rules match the
      // podium-at-lap-21 path exactly.
      let standings: HSFinalStanding[];
      if (finalStandingsRef.current) {
        standings = finalStandingsRef.current;
      } else {
        const playerFinish = playerFinishMsRef.current;
        const allTotalRace = raceStartMsRef.current ? ts() - raceStartMsRef.current : 0;
        const rivals = rivalsFieldRef.current;
        const finishers: StandingsFinisher[] = [
          {
            key: "player",
            name: "You",
            isPlayer: true,
            // Debug-jumped runs never produce a real finish time —
            // the first few levels weren't actually played — so null
            // the player's total out so the debrief reads
            // "DNF · lap N" instead of a phony finish.
            total: debugJumpedRef.current ? null : playerFinish,
            best: bestLapMsRef.current,
            laps: Math.min(MAIN_RACE_END_LAP, lapRef.current),
          },
          ...rivals.map((r) => ({
            key: r.id,
            name: r.name,
            isPlayer: false,
            total: r.finishMs,
            best: r.lapTimesMs.length > 0 ? Math.min(...r.lapTimesMs) : null,
            laps: r.lapsDone,
          })),
        ];
        const result = computeStandings(
          finishers,
          allTotalRace,
          debugJumpedRef.current,
        );
        scoreRef.current += result.playerPodiumBonus + result.playerFastestBonus;
        standings = result.rows;
      }
      const allTotalRace = raceStartMsRef.current
        ? ts() - raceStartMsRef.current
        : 0;

      // Persist last-run buoy hits for the next session's debrief
      void setLastRunBuoyHits(buoyHitsRef.current);

      const stats = Array.from(statsRef.current.values()).sort(
        (a, b) => a.level - b.level,
      );
      const finalScore = Math.max(0, Math.round(scoreRef.current));
      const maxLevel = levelRef.current;
      const totalMs = allTotalRace;
      const rankResp = await recordRun({
        score: finalScore,
        maxLevel,
        lapsCompleted: lapRef.current,
        bestLapMs: bestLapMsRef.current,
        totalRaceMs: totalMs,
        reason,
      }).catch(() => null);
      const rank: SeaLocalRank | null = rankResp
        ? {
            slot: rankResp.slot,
            isNewRecord: rankResp.isNewRecord,
            previousBest: rankResp.previousBest?.score ?? null,
            // Thread the saved run's timestamp through so the
            // debrief card can call renameRun(endedAt, …) once the
            // writer types a name.
            endedAt: rankResp.endedAt,
          }
        : null;
      setRecap({
        stats,
        finalScore,
        maxLevel,
        lapsCompleted: lapRef.current,
        totalRaceMs: totalMs,
        bestLapMs: bestLapMsRef.current,
        rank,
        standings,
        buoyHits: buoyHitsRef.current,
        sevenLapBonuses: [...sevenLapBonusesRef.current],
        coordLocked: coordLockedRef.current,
        silentOvertakes: silentOvertakesRef.current,
        hullDamage: hullDamageRef.current,
        ending: endingRef.current,
        fuelBonus: fuelBonusRef.current,
        fuelRemaining: fuelRef.current,
      });
    },
    [sounds],
  );
  useEffect(() => {
    triggerGameOverRef.current = triggerGameOver;
  }, [triggerGameOver]);

  // ----- Game loop -----
  const rafRef = useRef<number | null>(null);
  const lastTimeRef = useRef(0);
  useEffect(() => {
    const loop = (t: number) => {
      const last = lastTimeRef.current || t;
      const dtMs = Math.min(64, t - last);
      const dt = dtMs / 1000;
      lastTimeRef.current = t;
      if (
        !gameOverReasonRef.current &&
        !entranceHold.current && !briefingPendingRef.current &&
        !rulesPendingRef.current
      ) {
        tickGame(dt);
      }
      setTick((n) => (n + 1) % 1_000_000);
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const tickGame = (dt: number) => {
    const n = levelRef.current;
    const spec = seaLevel(n);
    const s = stateRef.current;
    if (!s) return;

    levelElapsedRef.current += dt;

    // Throttle floor (except L1 which is the idle lap)
    const noFloor = n === 1 && levelElapsedRef.current < 2.5;
    const floor = seaThrottleFloor(n);
    let effThrottle = s.throttle;
    if (!noFloor && effThrottle < floor) {
      effThrottle = floor;
      if (!floorStuckRef.current) {
        floorStuckRef.current = true;
        setFloorStuck(true);
        setWarning("THROTTLE FLOOR · STUCK AT LEVEL MINIMUM");
        sounds.play("buoy");
      }
    } else if (floorStuckRef.current && s.throttle >= floor) {
      floorStuckRef.current = false;
      setFloorStuck(false);
    }

    // Engines-out penalty — speed caps at liveCount/4
    const liveCount = enginesRef.current.filter(Boolean).length;
    const engineCap = Math.max(0.25, liveCount / 4);
    // L11 hull damage — each hit chips a bit off top speed.
    // damage=0 → 1.0 cap, damage=1 → 0.65 cap.
    const damageCap = 1 - hullDamageRef.current * 0.35;
    // L12 fuel-out — if the tank is dry, speed decays to a limp
    // but we still crawl to the dock within a reasonable window.
    const fuelCap = n === 12 && fuelRef.current <= 0 ? 0.22 : 1;
    const targetSpeed = Math.min(effThrottle, engineCap, damageCap, fuelCap);
    speedRef.current += (targetSpeed - speedRef.current) * dt * 1.7;
    rpmRef.current = Math.max(
      0,
      Math.min(1, speedRef.current * 0.9 + Math.abs(s.bank) * 0.1),
    );

    // Audio mix
    sounds.setThrottleMix(speedRef.current);

    // Steering — bank nudges lateral position
    boatXRef.current = Math.max(
      0.08,
      Math.min(0.92, boatXRef.current + s.bank * 0.85 * dt),
    );

    // World scroll
    scrollRef.current = (scrollRef.current + speedRef.current * 360 * dt) % 1000;

    // Wake trail — age existing puffs, drop a fresh one every ~55ms
    // while we're moving. Puffs live ~1.1s before fading away.
    const trail = wakeTrailRef.current;
    for (const w of trail) w.age += dt;
    const filtered = trail.filter((w) => w.age < 1.1);
    wakeSampleAccumRef.current += dt;
    if (speedRef.current > 0.08 && wakeSampleAccumRef.current > 0.055) {
      wakeSampleAccumRef.current = 0;
      filtered.push({
        x: boatXRef.current,
        y: 0.84 + (Math.random() - 0.5) * 0.015,
        age: 0,
      });
    }
    // Keep bounded for perf
    wakeTrailRef.current =
      filtered.length > 24 ? filtered.slice(filtered.length - 24) : filtered;

    // L2 air-horn one-shot — fire ONCE per run at level start
    if (n === 2 && !hornFiredRef.current) {
      hornFiredRef.current = true;
      sounds.play("horn");
    }

    // L2 coord-lock — a FIVE-SECOND prompt the moment the writer
    // steps into Level 2. Not a fail state; a locked flag just
    // unlocks the guided "Long Way Back" nav on L12.
    if (n === 2 && !coordPromptShownRef.current && levelElapsedRef.current > 0.2) {
      coordPromptShownRef.current = true;
      setCoordPrompt(true);
    }

    // L12 — fuel drains with throttle. Base drain 0.017/s at idle
    // plus 0.022/s × speed so a wide-open throttle burns ~0.039/s.
    // A clean full-throttle run (22 s for 2 laps) leaves ~14% in the
    // tank. Cruising on the 0.45 floor WITH coord-lock drains ~0.023/s
    // → the tank runs dry a couple of seconds before the dock,
    // unlocking the "ran-out" ending for coord-locked writers too.
    // Coord-locked guided route still shaves 15% off drain, so the
    // writer gets credit for the L2 lock on the home leg.
    if (n === 12) {
      const drain =
        (0.017 + speedRef.current * 0.022) *
        (coordLockedRef.current ? 0.85 : 1) *
        dt;
      fuelRef.current = Math.max(0, fuelRef.current - drain);
      if (fuelRef.current <= 0 && !fuelDrainedRef.current) {
        fuelDrainedRef.current = true;
        setWarning("FUEL DRY · DRIFTING TO DOCK");
        sounds.play("splash");
      }
    }

    // Dismiss expired radio banners.
    if (radioRef.current && ts() > radioRef.current.expiresAt) {
      radioRef.current = null;
      setRadio(null);
    }

    // Lap counter advances outside idle lap
    const lapProgressPerSec = speedRef.current / BASE_LAP_SEC;
    if (lapRef.current < TOTAL_LAPS) {
      lapAccumRef.current += lapProgressPerSec * dt;
      while (lapAccumRef.current >= 1 && lapRef.current < TOTAL_LAPS) {
        lapAccumRef.current -= 1;
        onLapComplete(n);
      }
    }

    // Per-tick score
    const baseline = levelScoreStartRef.current.get(n) ?? 0;
    scoreRef.current += spec.scoreRate * speedRef.current * dt;
    // Per-lap speed accumulator — we need the average knots across
    // the current lap for the 7-lap bonus + the standings panel.
    currentLapSpeedSumRef.current += speedRef.current * dt;
    currentLapTimeSumRef.current += dt;
    touchStat(n, (st) => {
      st.score = Math.round(scoreRef.current - baseline);
      st.bestLapMs = bestLapMsRef.current;
    });

    // Level-specific logic
    runLevelLogic(n, spec, s, dt);

    // Step sprites + collisions
    stepBuoys(dt);
    stepRivals(dt);
    stepBoxEvent(s);
    stepRivalField(dt);
    if (ts() > invulnUntilRef.current) {
      checkCollisions();
    }

    if (gameOverReasonRef.current) {
      mgc.setHud({
        score: Math.max(0, Math.round(scoreRef.current)),
        lives: livesRef.current,
      });
      return;
    }

    // Sail unfurl state — count seconds held above threshold.
    if (speedRef.current >= TOP_SPEED_THRESHOLD && Math.abs(s.bank) < 0.25) {
      sailHoldRef.current = Math.min(
        SAIL_UNFURL_SEC,
        sailHoldRef.current + dt,
      );
    } else {
      sailHoldRef.current = Math.max(0, sailHoldRef.current - dt * 0.8);
    }

    // Advance to next level
    const readyToAdvance = lapRef.current >= spec.endLap && n < SEA_LEVELS.length;
    if (readyToAdvance) {
      advanceLevel();
    }

    // Race complete — landed at the dock. Pick the ending based on
    // L2 coord-lock + L11 hull damage + L12 fuel.
    if (lapRef.current >= TOTAL_LAPS && !gameOverReasonRef.current) {
      mgc.setHud({
        score: Math.max(0, Math.round(scoreRef.current)),
        lives: livesRef.current,
      });
      const locked = coordLockedRef.current;
      const battered = hullDamageRef.current >= 0.4;
      const outOfFuel = fuelDrainedRef.current;
      let ending:
        | "guided-clean"
        | "guided-battered"
        | "found-clean"
        | "found-battered"
        | "ran-out";
      let msg: string;
      let fuelBonus = 0;
      if (outOfFuel) {
        ending = "ran-out";
        msg =
          "Ran dry mid-channel. Coasted in on momentum and reputation alone.";
      } else if (locked && !battered) {
        ending = "guided-clean";
        msg =
          "Guided homecoming. Course plotted, hull clean. Hero's welcome at the dock.";
        fuelBonus = Math.round(fuelRef.current * 60);
      } else if (locked && battered) {
        ending = "guided-battered";
        msg =
          "Limped home with the map. The course saved you — the hull didn't.";
        fuelBonus = Math.round(fuelRef.current * 30);
      } else if (!locked && !battered) {
        ending = "found-clean";
        msg =
          "Found your own way back. Longer route, but you handled it clean.";
        fuelBonus = Math.round(fuelRef.current * 25);
      } else {
        ending = "found-battered";
        msg =
          "Scraped home on fumes. No map, bent hull, pure stubbornness.";
        fuelBonus = Math.round(fuelRef.current * 10);
      }
      endingRef.current = ending;
      fuelBonusRef.current = fuelBonus;
      scoreRef.current += fuelBonus;
      void triggerGameOver(msg, ending !== "ran-out");
      return;
    }

    mgc.setHud({
      score: Math.max(0, Math.round(scoreRef.current)),
      lives: livesRef.current,
    });
  };

  const onLapComplete = (n: number) => {
    const nowMs = ts();
    if (lapStartMsRef.current > 0) {
      const lapMs = nowMs - lapStartMsRef.current;
      lapTimesRef.current.push(lapMs);
      if (bestLapMsRef.current === null || lapMs < bestLapMsRef.current) {
        bestLapMsRef.current = lapMs;
      }
    } else {
      // First lap starts now
      if (raceStartMsRef.current === null) {
        raceStartMsRef.current = nowMs;
      }
    }
    lapStartMsRef.current = nowMs;
    lapRef.current += 1;
    touchStat(n, (st) => {
      st.lapsInLevel += 1;
    });
    sounds.play("buoy");

    // ---- Per-lap average speed bookkeeping ----
    const lapTimeSum = Math.max(0.0001, currentLapTimeSumRef.current);
    const lapAvgSpeed = currentLapSpeedSumRef.current / lapTimeSum; // 0..1
    perLapAvgSpeedRef.current.push(lapAvgSpeed);
    sevenLapSpeedSumRef.current += lapAvgSpeed;
    currentLapSpeedSumRef.current = 0;
    currentLapTimeSumRef.current = 0;

    // ---- 7-lap bonus (laps 7, 14, 21) ----
    const lapsSinceBoundary = lapRef.current - sevenLapStartLapRef.current;
    if (lapsSinceBoundary >= 7) {
      const avg = sevenLapSpeedSumRef.current / lapsSinceBoundary; // 0..1
      const knots = Math.round(avg * KNOTS_FULL_THROTTLE);
      scoreRef.current += knots;
      sevenLapBonusesRef.current.push({ atLap: lapRef.current, knots });
      sevenLapStartLapRef.current = lapRef.current;
      sevenLapSpeedSumRef.current = 0;
      setLatestBonus(`+${knots} · 7-LAP AVG ${knots} KTS`);
      setTimeout(() => setLatestBonus(null), 2400);
    }

    // ---- Player finished the MAIN race (L1-L9 = lap 21)?
    // Freeze the main-race finish time so podium + fastest-lap
    // bonuses can be awarded regardless of what happens after
    // in the home leg (L10-12).
    if (
      lapRef.current >= MAIN_RACE_END_LAP &&
      playerFinishMsRef.current === null
    ) {
      playerFinishMsRef.current =
        raceStartMsRef.current !== null ? nowMs - raceStartMsRef.current : 0;
      // Award podium + fastest-lap bonuses mid-flight so the score
      // shown on the HUD reflects the writer's achievement BEFORE
      // L10-12 add their own fallout. We still show the full
      // standings on the debrief card at the end.
      awardPodiumBonuses();
      setBrief("Chequered buoy cleared. Home leg begins.");
      setTimeout(() => setBrief(null), 2800);
    }
  };

  // Compute podium standings against the main race, award player's
  // bonuses into the running score, and stash the standings for
  // the debrief card. Called once when lap 21 is reached — unless
  // the writer debug-jumped at any point, in which case the "race"
  // wasn't actually run and the podium bonus must NOT pay out.
  const awardPodiumBonuses = () => {
    const playerFinish = playerFinishMsRef.current;
    const rivals = rivalsFieldRef.current;
    const allTotalRace = raceStartMsRef.current ? ts() - raceStartMsRef.current : 0;
    const finishers: StandingsFinisher[] = [
      {
        key: "player",
        name: "You",
        // Debug-jumped runs never produce a real total race time —
        // the player teleported past L2-L9 — so we store the total
        // as null so the debrief shows "DNF · lap N" instead of a
        // phony finish time, and computeStandings sorts the row
        // below every rival.
        isPlayer: true,
        total: debugJumpedRef.current ? null : playerFinish,
        best: bestLapMsRef.current,
        laps: Math.min(MAIN_RACE_END_LAP, lapRef.current),
      },
      ...rivals.map((r) => ({
        key: r.id,
        name: r.name,
        isPlayer: false,
        total: r.finishMs,
        best: r.lapTimesMs.length > 0 ? Math.min(...r.lapTimesMs) : null,
        laps: r.lapsDone,
      })),
    ];
    // Shared helper enforces the player-DNF-last rule, the DNF
    // padding, and the debug-jump / DNF bonus-zeroing. We just add
    // the player's bonuses to the running score and stash the
    // standings for the debrief card.
    const result = computeStandings(
      finishers,
      allTotalRace,
      debugJumpedRef.current,
    );
    scoreRef.current += result.playerPodiumBonus + result.playerFastestBonus;
    finalStandingsRef.current = result.rows;
    if (result.playerPodiumBonus > 0) {
      setLatestBonus(
        `PODIUM +${result.playerPodiumBonus}${
          result.playerFastestBonus ? ` · FL +${result.playerFastestBonus}` : ""
        }`,
      );
      setTimeout(() => setLatestBonus(null), 2800);
    }
  };

  const runLevelLogic = (
    n: number,
    spec: ReturnType<typeof seaLevel>,
    s: MGCControlState,
    dt: number,
  ) => {
    // Buoy spawning
    const buoyRate = spec.sprites?.buoy ?? 0;
    if (buoyRate > 0) {
      buoyTimerRef.current += dt;
      const interval = 1 / buoyRate;
      while (buoyTimerRef.current >= interval) {
        buoyTimerRef.current -= interval;
        const isFinalFlag =
          n === 9 && lapRef.current >= 20 && Math.random() < 0.15;
        buoysRef.current.push({
          id: nextIdRef.current++,
          x: 0.15 + Math.random() * 0.7,
          y: -0.05,
          vy: 0.1 + Math.random() * 0.1,
          kind: isFinalFlag
            ? "chequered"
            : Math.random() < 0.7
              ? "orange"
              : "yellow",
        });
      }
    }

    // Rival spawning
    const rivalRate = spec.sprites?.rival ?? 0;
    if (rivalRate > 0) {
      rivalTimerRef.current += dt;
      const interval = 1 / rivalRate;
      while (rivalTimerRef.current >= interval) {
        rivalTimerRef.current -= interval;
        const aggressive = n >= 5;
        rivalsRef.current.push({
          id: nextIdRef.current++,
          x: 0.15 + Math.random() * 0.7,
          y: -0.05,
          vy: 0.06 + Math.random() * 0.12,
          color: n >= 7 ? "#7F1D1D" : n >= 5 ? "#B91C1C" : "#475569",
          aggressive,
        });
      }
    }

    // L7 box-in (one scripted attempt)
    if (spec.sprites?.box && !l7BoxFiredRef.current && levelElapsedRef.current > 4) {
      l7BoxFiredRef.current = true;
      setWarning("BOX-IN! Steer OR throttle — don't hold!");
      sounds.play("buoy");
      const leftR: Rival = {
        id: nextIdRef.current++,
        x: Math.max(0.12, boatXRef.current - 0.18),
        y: 0.7,
        vy: 0.08,
        color: "#991B1B",
        aggressive: true,
      };
      const rightR: Rival = {
        id: nextIdRef.current++,
        x: Math.min(0.88, boatXRef.current + 0.18),
        y: 0.7,
        vy: 0.08,
        color: "#991B1B",
        aggressive: true,
      };
      rivalsRef.current.push(leftR, rightR);
      boxEventRef.current = {
        id: nextIdRef.current++,
        expiresAt: ts() + DODGE_SEC * 1000,
        initialBank: s.bank,
        initialThrottle: s.throttle,
        leftId: leftR.id,
        rightId: rightR.id,
      };
    }

    // L8 wave bumps — periodic sideways shove
    if (spec.sprites?.bump) {
      bumpTimerRef.current += dt;
      if (bumpTimerRef.current > 2.4) {
        bumpTimerRef.current = 0;
        const shove = (Math.random() < 0.5 ? -1 : 1) * 0.07;
        boatXRef.current = Math.max(
          0.1,
          Math.min(0.9, boatXRef.current + shove),
        );
        setWarning("WAVE-BUMP!");
        sounds.play("splash");
      }
    }

    // L10 Blind Water — periodic blind-spot radio calls from the
    // nearest rival. Fire every ~3.5s but enforce a ~6s per-rival
    // cooldown so the same voice doesn't stack. Rotates among a
    // small pool of lines per rival so even consecutive calls from
    // the same voice read as varied. Range widened to 0.6 laps so
    // the call fires reliably even if the pack is spread out.
    if (n === 10) {
      bumpTimerRef.current += dt;
      if (bumpTimerRef.current > 3.5) {
        bumpTimerRef.current = 0;
        const nowMs = ts();
        const nearby = [...rivalsFieldRef.current]
          .map((r) => ({
            id: r.id,
            d: Math.abs(
              r.lapsDone + r.lapProgress - (lapRef.current + lapAccumRef.current),
            ),
          }))
          .filter((x) => x.d < 0.6)
          .sort((a, b) => a.d - b.d);
        // Walk the nearby list and take the first rival that's off
        // their 6s cooldown. If everyone is on cooldown, skip this
        // tick — silence is better than spam.
        const pick = nearby.find(
          (x) => nowMs - (lastRadioByRivalRef.current[x.id] ?? 0) > 6000,
        );
        if (pick) {
          lastRadioByRivalRef.current[pick.id] = nowMs;
          pushRadioBlindspot(pick.id);
        }
      }
    }

    // L11 The Grudge — spawn ONE persistent rival boat that mirrors
    // the player's saved overtake style. Appears at the start and
    // sticks to the preferred side.
    if (n === 11 && !grudgeSpawnedRef.current && levelElapsedRef.current > 0.6) {
      grudgeSpawnedRef.current = true;
      const side = preferredSideRef.current;
      // "Inside" = same lateral side as the player's majority pass.
      // Place him on the opposite side initially so he can defend.
      const startX = side === "inside"
        ? Math.max(0.12, boatXRef.current - 0.22)
        : Math.min(0.88, boatXRef.current + 0.22);
      rivalsRef.current.push({
        id: nextIdRef.current++,
        x: startX,
        y: 0.58,
        vy: 0.03,
        color: "#991B1B",
        aggressive: true,
      });
      // Opening taunt — pick a random rival voice.
      const voices = ["ming", "singh", "king"] as const;
      pushRadio(voices[Math.floor(Math.random() * voices.length)], "grudge");
    }
  };

  const stepBuoys = (dt: number) => {
    const next: Buoy[] = [];
    const playerY = 0.78;
    for (const b of buoysRef.current) {
      const ny = b.y + (b.vy + speedRef.current * 0.3) * dt;
      // Score for buoys that passed the player without hitting
      if (ny > playerY + 0.1 && b.y <= playerY + 0.1) {
        scoreRef.current += 15;
      }
      if (ny < 1.15) next.push({ ...b, y: ny });
    }
    buoysRef.current = next;
  };

  const stepRivals = (dt: number) => {
    const next: Rival[] = [];
    for (const r of rivalsRef.current) {
      const ny = r.y + (r.vy + speedRef.current * 0.25) * dt;
      let nx = r.x;
      if (r.aggressive) {
        const toPlayer = boatXRef.current - r.x;
        nx = r.x + Math.sign(toPlayer) * Math.min(Math.abs(toPlayer), 0.05) * dt;
      }
      if (ny < 1.15) next.push({ ...r, x: nx, y: ny });
    }
    rivalsRef.current = next;
  };

  const stepBoxEvent = (s: MGCControlState) => {
    const d = boxEventRef.current;
    if (!d) return;
    const now = ts();
    const bankDelta = Math.abs(s.bank - d.initialBank);
    const throttleDelta = Math.abs(s.throttle - d.initialThrottle);
    if (bankDelta > 0.3 || throttleDelta > 0.3) {
      // Dodged
      boxEventRef.current = null;
      scoreRef.current += 80;
      setBrief("Slipped the squeeze!");
      setTimeout(() => setBrief(null), 1500);
      const { leftId, rightId } = d;
      rivalsRef.current = rivalsRef.current.filter(
        (r) => r.id !== leftId && r.id !== rightId,
      );
      sounds.play("buoy");
      return;
    }
    if (now > d.expiresAt) {
      boxEventRef.current = null;
      hitPlayer(`L7 — boxed in and rammed.`);
    }
  };

  // ---- Rival field — three named leaderboard contenders that
  // race the full 21 laps alongside the player. We don't draw them
  // on the water; they live on the sonar ring and surface on the
  // final standings card.
  const stepRivalField = (dt: number) => {
    if (raceStartMsRef.current === null) return;
    const field = rivalsFieldRef.current;
    const nowMs = ts();
    const s = stateRef.current;
    const playerTotal = lapRef.current + lapAccumRef.current;
    for (const r of field) {
      const prevLapsDone = r.lapsDone;
      if (r.finishMs === null) {
        r.totalRaceMs = nowMs - raceStartMsRef.current;
        // Progress per second = 1 / lapSec (lap units per second).
        const rate = 1 / r.rolledLapSec;
        r.lapProgress += rate * dt;
        while (r.lapProgress >= 1) {
          r.lapProgress -= 1;
          // The lap time for the one just completed is the ROLLED
          // value (± tiny jitter). Store as ms.
          const lapMs = r.rolledLapSec * 1000;
          r.lapTimesMs.push(lapMs);
          r.lapsDone += 1;
          // On L10+ the "main race" is done and we're now in the
          // home-leg scenarios. Let rivals keep racing past lap 21
          // so sonar + overtake flips still work. Normal race (L1-L9)
          // keeps the lap-21 finish cap for the standings panel.
          if (r.lapsDone >= MAIN_RACE_END_LAP && levelRef.current < 10) {
            r.finishMs = nowMs - raceStartMsRef.current!;
            r.lapProgress = 0;
            break;
          }
          // Reroll for the new lap
          r.rolledLapSec = rollLapSec(r);
        }
      }

      // ---- Overtake detection — lead flip sign change.
      const rivalTotal = r.lapsDone + r.lapProgress;
      const delta = rivalTotal - playerTotal; // + = rival ahead
      const prev = prevDeltasRef.current[r.id];
      if (typeof prev === "number") {
        const flippedToBehind = prev > 0.02 && delta < -0.02;
        const flippedToAhead = prev < -0.02 && delta > 0.02;
        if (flippedToBehind) {
          // PLAYER overtook this rival.
          const throttleAtPass = s?.throttle ?? 0;
          const bankAtPass = s?.bank ?? 0;
          const side: OvertakeSide = bankAtPass < 0 ? "inside" : "outside";
          void pushOvertake({
            lap: Math.max(1, lapRef.current),
            side,
            throttleOn: throttleAtPass,
            throttleOff: throttleAtPass,
          });
          // L10 silent-overtake bonus — pass with throttle < 0.6
          if (levelRef.current === 10 && throttleAtPass < 0.6) {
            silentOvertakesRef.current += 1;
            scoreRef.current += 40;
            pushRadio(r.id, "silent-pass");
          } else {
            pushRadio(r.id, "passed");
          }
        } else if (flippedToAhead) {
          // Rival overtook the player.
          pushRadio(r.id, "overtook");
        }
      }
      prevDeltasRef.current[r.id] = delta;

      void prevLapsDone;
    }
  };

  // Short radio phrasebook — three rivals × three situations.
  const radioLines = useRef({
    ming: {
      passed: "Clean pass. Didn't see the line.",
      overtook: "That's how it's done, mate.",
      "silent-pass": "Where'd you come from?",
      blindspot: "Watch your port quarter — I'm close.",
      grudge: "Been waiting for this one.",
      "grudge-lost": "You won it. This time.",
    },
    singh: {
      passed: "Nice work. That lane was mine.",
      overtook: "Keep up or go home.",
      "silent-pass": "Ghost on the water, you.",
      blindspot: "On your starboard — don't close.",
      grudge: "You and me, three laps.",
      "grudge-lost": "Respect. Properly beaten.",
    },
    king: {
      passed: "Taken. Won't happen twice.",
      overtook: "Say goodnight.",
      "silent-pass": "Who switched off the engines?",
      blindspot: "Astern — brake and I ram you.",
      grudge: "This buoy's got your name on it.",
      "grudge-lost": "Earned it. Beers at the dock.",
    },
  }).current;

  // Rotating blind-spot line pool for L10. Each rival has a short
  // deck of 3 lines that cycles every call so the same voice doesn't
  // repeat verbatim when it fires back-to-back. Kept separate from
  // `radioLines` so the rest of the phrasebook stays single-line.
  const blindspotPool = useRef<Record<string, readonly string[]>>({
    ming: [
      "Watch your port quarter — I'm close.",
      "Hugging your wake. Don't lift.",
      "Right behind you. Hold your line.",
    ],
    singh: [
      "On your starboard — don't close.",
      "Three boat-lengths back. Steady.",
      "Shadow on your right. Keep it clean.",
    ],
    king: [
      "Astern — brake and I ram you.",
      "On your six. Don't blink.",
      "Breathing down your exhaust.",
    ],
  }).current;

  const pushRadio = (rivalId: string, situation: keyof typeof radioLines.ming) => {
    const meta = RIVAL_META[rivalId];
    const pack = (radioLines as any)[rivalId];
    if (!meta || !pack) return;
    const line = pack[situation];
    if (!line) return;
    const payload = {
      from: meta.name,
      line,
      color: meta.color,
      expiresAt: ts() + 2400,
    };
    radioRef.current = payload;
    setRadio(payload);
  };

  // L10 blind-spot helper — picks the next line out of the rival's
  // rotating pool so the same voice never says the same line twice
  // in a row. Falls back to the stock `blindspot` string if the
  // rival isn't in the pool.
  const pushRadioBlindspot = (rivalId: string) => {
    const meta = RIVAL_META[rivalId];
    const pool = blindspotPool[rivalId];
    if (!meta) return;
    let line: string;
    if (pool && pool.length > 0) {
      const idx = (nextBlindspotIdxRef.current[rivalId] ?? 0) % pool.length;
      line = pool[idx];
      nextBlindspotIdxRef.current[rivalId] = idx + 1;
    } else {
      const pack = (radioLines as any)[rivalId];
      line = pack?.blindspot;
    }
    if (!line) return;
    const payload = {
      from: meta.name,
      line,
      color: meta.color,
      expiresAt: ts() + 2400,
    };
    radioRef.current = payload;
    setRadio(payload);
  };

  const checkCollisions = () => {
    const b = boxRef.current;
    const px = boatXRef.current * b.w;
    const py = b.h * 0.78;
    // Buoys
    for (const buoy of buoysRef.current) {
      const bx = buoy.x * b.w;
      const by = buoy.y * b.h;
      if (by < b.h * 0.65 || by > b.h * 0.9) continue;
      if (Math.hypot(bx - px, by - py) < HIT_RADIUS * 1.5) {
        if (buoy.kind === "chequered") {
          // Chequered buoy — bonus, no damage
          scoreRef.current += 75;
          sounds.play("buoy");
          buoysRef.current = buoysRef.current.filter((x) => x.id !== buoy.id);
          continue;
        }
        buoysRef.current = buoysRef.current.filter((x) => x.id !== buoy.id);
        sounds.play("splash");
        // Hard scoring penalty per the race rules — stacks with
        // the life-loss. Track the count so the debrief can
        // surface "clipped N buoys · −N × 25".
        buoyHitsRef.current += 1;
        scoreRef.current = Math.max(0, scoreRef.current - BUOY_PENALTY);
        hitPlayer(`Clipped a buoy at lap ${Math.max(1, lapRef.current)}. −${BUOY_PENALTY}.`);
        return;
      }
    }
    // Rivals
    for (const r of rivalsRef.current) {
      const rx = r.x * b.w;
      const ry = r.y * b.h;
      if (ry < b.h * 0.6 || ry > b.h * 0.9) continue;
      if (Math.hypot(rx - px, ry - py) < HIT_RADIUS * 1.6) {
        rivalsRef.current = rivalsRef.current.filter((x) => x.id !== r.id);
        sounds.play("crash");
        hitPlayer(`Rammed a rival at lap ${Math.max(1, lapRef.current)}.`);
        return;
      }
    }
  };

  const hitPlayer = (reason: string) => {
    if (ts() < invulnUntilRef.current) return;
    // L11 — the Grudge mechanic replaces life-loss with hull damage.
    // Each hit adds 25% to the hull (capped at 1). At 100% the race
    // ends with a DNF. No life is consumed and no engine is killed.
    if (levelRef.current === 11) {
      invulnUntilRef.current = ts() + INVULN_SEC * 1000;
      hullDamageRef.current = Math.min(1, hullDamageRef.current + 0.25);
      if (hullDamageRef.current >= 1) {
        void triggerGameOver(
          `DNF — hull breach. Grudge wins.`,
          false,
        );
      } else {
        const pct = Math.round(hullDamageRef.current * 100);
        setWarning(`HULL ${pct}% · ${reason.toUpperCase()}`);
      }
      return;
    }
    livesRef.current -= 1;
    invulnUntilRef.current = ts() + INVULN_SEC * 1000;
    // Kill a random live engine on each hit for visual damage
    const liveIdx = enginesRef.current
      .map((e, i) => (e ? i : -1))
      .filter((i) => i >= 0);
    if (liveIdx.length > 1) {
      const k = liveIdx[Math.floor(Math.random() * liveIdx.length)];
      const next = enginesRef.current.slice() as [
        boolean,
        boolean,
        boolean,
        boolean,
      ];
      next[k] = false;
      enginesRef.current = next;
    }
    if (livesRef.current <= 0) {
      void triggerGameOver(`Debrief: ${reason}`, false);
    } else {
      setWarning(`CRASH · ${reason.toUpperCase()}`);
    }
  };

  const advanceLevel = useCallback((force = false) => {
    const prev = levelRef.current;
    // Mission mode: finishing the leg's last level clears it.
    if (leg && prev >= leg.last && leg.last < SEA_LEVELS.length) {
      void triggerGameOverRef.current?.(MISSION_CLEARED, true);
      return;
    }
    const next = Math.min(SEA_LEVELS.length, prev + 1);
    if (next === prev) return;
    levelRef.current = next;
    levelElapsedRef.current = 0;
    invulnUntilRef.current = ts() + INVULN_SEC * 1000;
    // When force-jumping via debug long-press, bump the lap counter
    // to the entry lap of the new level so lap-indexed scripts +
    // chequered-flag detection line up with the jumped-to level.
    if (force) {
      debugJumpedRef.current = true;
      const prevSpec = seaLevel(prev);
      lapRef.current = Math.max(lapRef.current, prevSpec.endLap);
      lapAccumRef.current = 0;
      // On a debug jump before the first natural lap, `raceStartMsRef`
      // is still null — which keeps `stepRivalField` returning early
      // and freezes rivals on the sonar. Seed it now so QA can see
      // rival behaviour (overtakes, sonar bearings) from the jumped
      // level onward.
      if (raceStartMsRef.current === null) {
        raceStartMsRef.current = ts();
        lapStartMsRef.current = ts();
      }
    }
    // Entering L10: re-seed rivals so they're near the player and
    // reset prevDeltasRef so the teleport can't fake a lead-flip on
    // the next tick. Prior implementation re-seeded on EVERY level
    // ≥10, which clobbered the home-leg race state between L11 and
    // L12. L10 is the only boundary where rivals may have frozen at
    // the lap-21 finish cap (L1–L9) and need to resume racing.
    if (next === 10) {
      const playerTotal = lapRef.current + lapAccumRef.current;
      for (const r of rivalsFieldRef.current) {
        r.finishMs = null;
        // Scatter a bit: ±0.4 laps around player so overtake flips
        // actually happen while on L10-L12.
        const offset = (Math.random() - 0.5) * 0.8;
        const target = Math.max(0, playerTotal + offset);
        r.lapsDone = Math.floor(target);
        r.lapProgress = target - r.lapsDone;
        r.rolledLapSec = rollLapSec(r);
      }
      // Without this, the first stepRivalField tick after the teleport
      // reads the old delta and fires a spurious "passed"/"overtook"
      // radio call (polluting the grudge's preferredSide data too).
      prevDeltasRef.current = {};
    }
    // Repair ONE dead engine on level-up so the writer isn't
    // compounding damage across 9 levels.
    const next4 = enginesRef.current.slice() as [
      boolean,
      boolean,
      boolean,
      boolean,
    ];
    const dead = next4.findIndex((e) => !e);
    if (dead >= 0) next4[dead] = true;
    enginesRef.current = next4;
    // Clear buoys + rivals so a stale spawn can't collide on frame 1
    buoysRef.current = [];
    rivalsRef.current = [];
    boxEventRef.current = null;
    l7BoxFiredRef.current = false;
    const spec = seaLevel(next);
    levelScoreStartRef.current.set(next, scoreRef.current);
    mgcRef.current.setLevel(next);
    setBrief(spec.intro);
    setTimeout(() => setBrief(null), 3000);
  }, [leg]);

  // --- Mission hand-off --------------------------------------------
  // Enter the leg's first level the way the lap counter would have
  // it, and report the run to the play screen when it ends.
  const jumpTo = useCallback(
    (lvl: number) => {
      levelRef.current = lvl - 1;
      advanceLevel(true);
    },
    [advanceLevel],
  );
  useMissionStart(leg, jumpTo);
  useMissionReport({
    mission: leg,
    onMissionEnd,
    reason: gameOverReason,
    recap,
    isWin: () => victoryRef.current,
  });

  // ----- Render -----
  const spec = seaLevel(levelRef.current);
  const horizonY = box.h * 0.32;
  const sailFurl = Math.max(0, Math.min(1, sailHoldRef.current / SAIL_UNFURL_SEC));

  // ----- Windshield remap -----
  // The cockpit paints a dashboard across the bottom half of the
  // screen. Its top edge is a quadratic curve
  // (M 0 0.5h · Q 0.5w 0.36h · 1w 0.5h) whose actual visual peak at
  // mid-width lands at y ≈ 0.43h. So gameplay must stay ABOVE that
  // peak at centre-screen. We compress logical y 0..1 into screen y
  // 0.32..0.42 (horizon → just above the dash curve), leaving a
  // narrow but fully visible windshield band for hazards. Collision
  // math still uses logical y, so nothing downstream has to change.
  const WIND_TOP = 0.32;
  const WIND_BOT = 0.42;
  const toScreenY = (logicalY: number) =>
    (WIND_TOP + logicalY * (WIND_BOT - WIND_TOP)) * box.h;

  // ----- Sonar contacts — computed each render -----
  // We pin rivals to their LANE X (0..1) around the player on the
  // sonar ring, and encode the delta in laps-completed as range.
  // Range is clamped to [0.1 .. 1.0] so a half-lap lead still
  // reads as "close ahead" rather than "right on top of you".
  const playerTotal = lapRef.current + lapAccumRef.current;
  const sonarContacts: SonarBoat[] = rivalsFieldRef.current.map((r) => {
    const rivalTotal = r.lapsDone + r.lapProgress;
    const delta = rivalTotal - playerTotal; // + = ahead
    // Lane X determines left/right of centre. Map to bearing
    // slightly offset from dead ahead / dead astern.
    const lateralOffset = (r.laneX - 0.5) * 1.2; // ±0.6 rad
    const bearing = delta >= 0 ? lateralOffset : Math.PI + lateralOffset;
    const magnitude = Math.min(1, Math.abs(delta) * 2.5);
    return {
      id: r.id,
      bearing,
      range: Math.max(0.12, magnitude),
      tag: r.tag,
      lead: true,
    };
  });

  const knotsNumeric = Math.round(speedRef.current * KNOTS_FULL_THROTTLE);

  return (
    <View style={styles.wrap} onLayout={onLayout}>
      <Svg width="100%" height="100%" viewBox={`0 0 ${box.w} ${box.h}`}>
        <Defs>
          <LinearGradient id="hs-sky-bg" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={spec.skyTop} />
            <Stop offset="1" stopColor={spec.seaTop} />
          </LinearGradient>
          <LinearGradient id="hs-sea-bg" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={spec.seaTop} />
            <Stop
              offset="0.45"
              stopColor={mixColor(spec.seaTop, spec.seaBottom, 0.45)}
            />
            <Stop
              offset="0.8"
              stopColor={mixColor(spec.seaTop, spec.seaBottom, 0.82)}
            />
            <Stop offset="1" stopColor={spec.seaBottom} />
          </LinearGradient>
          <LinearGradient id="hs-sea-sheen" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#F8FAFC" stopOpacity="0.22" />
            <Stop offset="1" stopColor="#F8FAFC" stopOpacity="0" />
          </LinearGradient>
          <LinearGradient id="hs-horizon-glow" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#F8FAFC" stopOpacity="0.35" />
            <Stop offset="1" stopColor="#F8FAFC" stopOpacity="0" />
          </LinearGradient>
          {/* Sun glint — a soft golden band on the horizon that
              catches the eye and sells "light on water". */}
          <LinearGradient id="hs-sun-glint" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#FEF3C7" stopOpacity="0.9" />
            <Stop offset="0.5" stopColor="#FBBF24" stopOpacity="0.55" />
            <Stop offset="1" stopColor="#FBBF24" stopOpacity="0" />
          </LinearGradient>
          {/* Hull shadow at the very foreground — a subtle dark band
              that reads as "the boat's shadow on the water right in
              front of us". Pulls the eye forward and adds depth. */}
          <LinearGradient id="hs-hull-shadow" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#020617" stopOpacity="0" />
            <Stop offset="1" stopColor="#020617" stopOpacity="0.35" />
          </LinearGradient>
        </Defs>

        {/* Sky */}
        <Rect x={0} y={0} width={box.w} height={horizonY} fill="url(#hs-sky-bg)" />
        {/* Sea — multi-stop depth gradient */}
        <Rect
          x={0}
          y={horizonY}
          width={box.w}
          height={box.h - horizonY}
          fill="url(#hs-sea-bg)"
        />
        {/* Shimmer sheen on the top of the sea */}
        <Rect
          x={0}
          y={horizonY}
          width={box.w}
          height={(box.h - horizonY) * 0.5}
          fill="url(#hs-sea-sheen)"
          pointerEvents="none"
        />
        {/* Soft glow right under the horizon so it reads like light */}
        <Rect
          x={0}
          y={horizonY}
          width={box.w}
          height={14}
          fill="url(#hs-horizon-glow)"
          pointerEvents="none"
        />

        {/* Sun glint — a soft golden band that sits just under the
             horizon and pulses with the scroll. Width breathes so it
             looks like sunlight catching the swell. */}
        {(() => {
          const pulse = 0.5 + 0.5 * Math.sin(scrollRef.current * 0.008);
          const bandW = box.w * (0.48 + 0.08 * pulse);
          const bandH = 10 + 4 * pulse;
          const bandX = (box.w - bandW) / 2;
          return (
            <Rect
              x={bandX}
              y={horizonY + 1}
              width={bandW}
              height={bandH}
              fill="url(#hs-sun-glint)"
              opacity={0.7 + 0.2 * pulse}
              pointerEvents="none"
            />
          );
        })()}

        {/* Horizon line */}
        <Line
          x1={0}
          y1={horizonY}
          x2={box.w}
          y2={horizonY}
          stroke="#0F172A"
          strokeOpacity={0.4}
          strokeWidth={1}
        />

        {/* Distant whitecaps (small, soft) */}
        {Array.from({ length: 5 }).map((_, i) => {
          const phase = scrollRef.current * 0.004 + i;
          const cx = ((i + 0.5) / 5 + Math.sin(phase) * 0.02) * box.w;
          return (
            <Ellipse
              key={`wc-${i}`}
              cx={cx}
              cy={horizonY + 4 + Math.sin(phase * 1.3) * 1.5}
              rx={8 + (i % 2) * 4}
              ry={1.2}
              fill="#F8FAFC"
              opacity={0.65}
            />
          );
        })}

        {/* Animated swells — wavy sine paths, denser & bigger closer
             to the camera. Phase is driven by scrollRef so swells
             crawl at the right speed. The nearest two bands also get
             breaking white crests drawn as short filled slabs on the
             upward peaks — reads as whitecaps collapsing toward us. */}
        {(() => {
          const seaH = box.h - horizonY;
          const BANDS = 6;
          const nodes = [] as React.ReactNode[];
          for (let i = 0; i < BANDS; i++) {
            const t = (i + 0.5) / BANDS;                     // 0..1
            const bandSpacing = seaH / BANDS;
            // Base Y crawls down with scroll, wraps so the band
            // supply is endless.
            const crawl = (scrollRef.current * (0.5 + t * 2.2)) % bandSpacing;
            const baseY = horizonY + i * bandSpacing + crawl;
            if (baseY < horizonY - 2 || baseY > box.h + 8) continue;
            const depth = t;
            const amp = 2 + depth * 7;
            const wl = Math.max(28, box.w * 0.18 - depth * 50);
            const phase = scrollRef.current * 0.022 + i * 0.75;
            const SAMPLES = 16;
            let d = "";
            for (let sIdx = 0; sIdx <= SAMPLES; sIdx++) {
              const x = (sIdx / SAMPLES) * box.w;
              const y = baseY + Math.sin(x / wl + phase) * amp;
              d += sIdx === 0 ? `M ${x.toFixed(1)} ${y.toFixed(1)}` : ` L ${x.toFixed(1)} ${y.toFixed(1)}`;
            }
            nodes.push(
              <Path
                key={`sw-${i}`}
                d={d}
                fill="none"
                stroke="#F8FAFC"
                strokeOpacity={0.2 + depth * 0.55}
                strokeWidth={0.9 + depth * 1.6}
                strokeLinecap="round"
              />,
            );
            // Breaking crests — on the nearest three bands, sample the
            // wave and paint little white slabs where the sine is near
            // its peak. These read as foaming whitecaps instead of
            // just bright strokes.
            if (depth > 0.45) {
              const CRESTS = 7;
              for (let k = 0; k < CRESTS; k++) {
                const x = ((k + 0.5) / CRESTS + Math.sin(phase + k) * 0.03) * box.w;
                const wave = Math.sin(x / wl + phase);
                // Only crest the upper 25% of the sine
                if (wave < 0.72) continue;
                const y = baseY + wave * amp;
                const crestW = 6 + depth * 10;
                const crestH = 1.4 + depth * 1.6;
                nodes.push(
                  <Ellipse
                    key={`cr-${i}-${k}`}
                    cx={x}
                    cy={y - crestH * 0.4}
                    rx={crestW}
                    ry={crestH}
                    fill="#F8FAFC"
                    opacity={0.55 + depth * 0.4}
                  />,
                );
              }
            }
          }
          return nodes;
        })()}

        {/* Foam flecks — drift down with the scroll. Deterministic
             seeds so they feel like real whitecaps rather than
             random noise every frame. */}
        {Array.from({ length: 22 }).map((_, i) => {
          const seaH = box.h - horizonY;
          const seedX = ((i * 73) % 100) / 100;
          const seedY = (i * 137) % 200;
          const speed = 1.0 + (i % 4) * 0.4;
          const yRaw =
            (scrollRef.current * speed + seedY * 7) % (seaH + 40);
          const y = horizonY + yRaw;
          if (y < horizonY + 6 || y > box.h - 2) return null;
          const t = (y - horizonY) / seaH;
          const wobble = Math.sin(scrollRef.current * 0.012 + i * 1.7) * 4;
          const x = seedX * box.w + wobble;
          const rx = 1.6 + t * 5.5;
          const ry = 0.7 + t * 1.8;
          return (
            <Ellipse
              key={`fm-${i}`}
              cx={x}
              cy={y}
              rx={rx}
              ry={ry}
              fill="#F8FAFC"
              opacity={0.35 + t * 0.55}
            />
          );
        })}

        {/* Buoys */}
        {buoysRef.current.map((b) => {
          const cx = b.x * box.w;
          const cy = toScreenY(b.y);
          const scale = 0.55 + b.y * 0.9;
          const fill =
            b.kind === "chequered"
              ? "#F8FAFC"
              : b.kind === "yellow"
                ? "#FBBF24"
                : "#F97316";
          return (
            <G key={`bu-${b.id}`} transform={`translate(${cx} ${cy}) scale(${scale})`}>
              {b.kind === "chequered" ? (
                <>
                  <Rect x={-8} y={-10} width={16} height={6} fill="#F8FAFC" />
                  <Rect x={-8} y={-10} width={4} height={6} fill="#0F172A" />
                  <Rect x={0} y={-10} width={4} height={6} fill="#0F172A" />
                  <Rect x={-4} y={-10} width={4} height={3} fill="#0F172A" />
                  <Rect x={4} y={-10} width={4} height={3} fill="#0F172A" />
                </>
              ) : null}
              <Path
                d="M -9 -2 L 9 -2 L 6 10 L -6 10 Z"
                fill={fill}
                stroke="#0F172A"
                strokeWidth={1.2}
              />
              <Line x1={-9} y1={2} x2={9} y2={2} stroke="#0F172A" strokeWidth={1} />
              {/* Water ring */}
              <Ellipse cx={0} cy={11} rx={13} ry={2} fill="#F8FAFC" opacity={0.6} />
            </G>
          );
        })}

        {/* Rivals */}
        {rivalsRef.current.map((r) => {
          const cx = r.x * box.w;
          const cy = toScreenY(r.y);
          const scale = 0.6 + r.y * 0.8;
          return (
            <G key={`rv-${r.id}`} transform={`translate(${cx} ${cy}) scale(${scale})`}>
              {/* Cigar hull from above */}
              <Path
                d="M -22 6 Q -16 -4 0 -6 Q 16 -4 22 6 L 18 10 L -18 10 Z"
                fill={r.color}
                stroke="#0F172A"
                strokeWidth={1.2}
              />
              {/* Cockpit opening */}
              <Rect x={-6} y={-2} width={12} height={5} fill="#0F172A" />
              {/* Wake */}
              <G opacity={0.6}>
                <Line x1={-10} y1={12} x2={-14} y2={18} stroke="#F8FAFC" strokeWidth={1.4} />
                <Line x1={10} y1={12} x2={14} y2={18} stroke="#F8FAFC" strokeWidth={1.4} />
              </G>
            </G>
          );
        })}

        {/* Player wake trail — foam puffs that age out. Rendered
             before the boat silhouette so the hull sits on top. */}
        {wakeTrailRef.current.map((w, i) => {
          const a = Math.max(0, 1 - w.age / 1.1);
          const rx = 4 + (1 - a) * 14 + speedRef.current * 4;
          const ry = (rx * 0.42) * a + 1;
          return (
            <Ellipse
              key={`wk-${i}`}
              cx={w.x * box.w}
              cy={toScreenY(w.y + (1 - a) * 0.09)}
              rx={rx}
              ry={ry}
              fill="#F8FAFC"
              opacity={a * 0.65}
            />
          );
        })}

        {/* Player wake (close spray + twin V-streaks behind the boat) */}
        <G opacity={0.9} transform={`translate(${boatXRef.current * box.w} ${toScreenY(0.84)})`}>
          {/* Twin V-streaks trailing from the nose — classic planing
              hull signature. Width grows with speed, so flat-out reads
              as "throwing a big wake". */}
          {(() => {
            const sp = speedRef.current;
            const streakLen = 36 + sp * 44;
            const streakSpread = 14 + sp * 10;
            return (
              <G opacity={0.55 + sp * 0.3}>
                <Path
                  d={`M -8 0 L ${-streakSpread} ${streakLen}`}
                  stroke="#F8FAFC"
                  strokeOpacity={0.8}
                  strokeWidth={2.4}
                  strokeLinecap="round"
                />
                <Path
                  d={`M 8 0 L ${streakSpread} ${streakLen}`}
                  stroke="#F8FAFC"
                  strokeOpacity={0.8}
                  strokeWidth={2.4}
                  strokeLinecap="round"
                />
                {/* Inner softer streaks for layered foam */}
                <Path
                  d={`M -4 2 L ${-streakSpread * 0.55} ${streakLen * 0.75}`}
                  stroke="#F8FAFC"
                  strokeOpacity={0.45}
                  strokeWidth={1.4}
                  strokeLinecap="round"
                />
                <Path
                  d={`M 4 2 L ${streakSpread * 0.55} ${streakLen * 0.75}`}
                  stroke="#F8FAFC"
                  strokeOpacity={0.45}
                  strokeWidth={1.4}
                  strokeLinecap="round"
                />
              </G>
            );
          })()}
          <Path
            d={`M -22 0 Q 0 ${10 + speedRef.current * 12} 22 0`}
            fill="none"
            stroke="#F8FAFC"
            strokeWidth={2.2}
          />
          <Path
            d={`M -14 4 Q 0 ${14 + speedRef.current * 9} 14 4`}
            fill="none"
            stroke="#F8FAFC"
            strokeOpacity={0.7}
            strokeWidth={1.4}
          />
        </G>

        {/* Hull shadow — dark band at the very bottom of the sea
             that reads as "the boat's shadow on the water right in
             front of us". Deepens the depth gradient without
             fighting the swells. Sits at the base of the windshield
             gameplay band (just above the dash cowl) so it's
             actually visible to the writer. */}
        <Rect
          x={0}
          y={toScreenY(0.95)}
          width={box.w}
          height={Math.max(4, box.h * (WIND_BOT - WIND_TOP) * 0.08)}
          fill="url(#hs-hull-shadow)"
          pointerEvents="none"
        />

        {/* Nose silhouette of the player's boat (cockpit view's floor).
             Scaled up ~1.6× so the hull reads clearly in the newly
             compressed gameplay band (previously drawn 190px further
             down, hidden behind the dashboard cowl). */}
        <G transform={`translate(${boatXRef.current * box.w} ${toScreenY(0.78)}) scale(1.6)`}>
          <Path
            d="M -16 0 Q -12 -8 0 -10 Q 12 -8 16 0 L 14 4 L -14 4 Z"
            fill="#0F766E"
            stroke="#0F172A"
            strokeWidth={1.5}
            opacity={ts() < invulnUntilRef.current ? 0.55 : 1}
          />
        </G>
      </Svg>

      {/* Cockpit chrome overlay (always on) */}
      <CockpitView
        width={box.w}
        height={box.h}
        state={state}
        speed={speedRef.current}
        rpm={rpmRef.current}
        lap={Math.max(1, lapRef.current)}
        totalLaps={TOTAL_LAPS}
        bestLapText={fmtLap(bestLapMsRef.current)}
        warning={null /* hoisted below so it's not clipped by SVG */}
        engines={enginesRef.current}
        lives={livesRef.current}
        maxLives={maxLivesRef.current}
        sailFurl={sailFurl}
        knotsNumeric={knotsNumeric}
        scroll={scrollRef.current}
        sonarContacts={sonarContacts}
        sonarBlind={levelRef.current === 10}
        hullDamage={hullDamageRef.current}
      />

      {/* Brief banner */}
      {brief ? (
        <View style={styles.briefBanner} pointerEvents="none" testID="hs-brief">
          <Text
            style={styles.briefBannerText}
            numberOfLines={2}
            ellipsizeMode="tail"
          >
            {brief}
          </Text>
        </View>
      ) : null}

      {/* Warning banner */}
      {warning ? (
        <View style={styles.warnBanner} pointerEvents="none" testID="hs-warn">
          <Text style={styles.warnBannerText}>{warning}</Text>
        </View>
      ) : null}

      {/* Box-in dodge pill */}
      {boxEventRef.current ? (
        <View style={styles.dodgePill} pointerEvents="none">
          <Text style={styles.dodgePillText}>BOX-IN — DODGE NOW!</Text>
          <View style={styles.dodgeBarTrack}>
            <View
              style={[
                styles.dodgeBarFill,
                {
                  width: `${Math.round(
                    Math.max(
                      0,
                      ((boxEventRef.current.expiresAt - ts()) /
                        (DODGE_SEC * 1000)) *
                        100,
                    ),
                  )}%`,
                },
              ]}
            />
          </View>
        </View>
      ) : null}

      {leg ? null : <SeaGameOverCard
        reason={gameOverReason}
        recap={recap}
        fallbackLevel={levelRef.current}
        fallbackLevelName={spec.name}
        fallbackScore={Math.round(scoreRef.current)}
        viewportH={box.h}
        onReplay={resetRun}
        onExit={() => {
          if (router.canGoBack()) {
            go(() => router.back());
          } else {
            go(() => router.replace("/salihub/high-seas" as any));
          }
        }}
      />}

      {briefingPending ? (
        <ThrottleFloorBrief
          slug="high-seas"
          accent="#0F766E"
          vehicle="boat"
          cta="CAST OFF"
          onReady={() => {
            briefingPendingRef.current = false;
            setBriefingPending(false);
          }}
        />
      ) : rulesPending ? (
        <RulesCard
          onReady={() => {
            rulesPendingRef.current = false;
            setRulesPending(false);
          }}
        />
      ) : null}

      {coordPrompt ? (
        <CoordLockPrompt
          onLock={() => {
            coordLockedRef.current = true;
            setCoordPrompt(false);
            void setCoordLocked(true);
            setBrief("HOME COURSE LOCKED.");
            setTimeout(() => setBrief(null), 1800);
          }}
          onExpire={() => {
            coordLockedRef.current = false;
            setCoordPrompt(false);
            setBrief("No lock. You'll find your own way back.");
            setTimeout(() => setBrief(null), 2000);
          }}
        />
      ) : null}

      {latestBonus ? (
        <View style={styles.bonusPill} pointerEvents="none" testID="hs-bonus">
          <Text style={styles.bonusPillText}>{latestBonus}</Text>
        </View>
      ) : null}

      {/* Fuel gauge — only visible on L12 "The Long Way Back". */}
      {levelRef.current === 12 ? <FuelGauge fuel={fuelRef.current} /> : null}

      {/* Radio banner — a single-line transmission from a named
          rival. Auto-dismisses once its expiry passes (see tickGame). */}
      {radio ? (
        <RadioBanner from={radio.from} line={radio.line} color={radio.color} />
      ) : null}

      {/* Debug-next long-press — QA / testing helper. Long-press
          (600ms) to jump to the next level, bumping the lap counter
          so lap-indexed scripts for the new level are reachable.
          DEV-only: React Native's __DEV__ global is `true` in Metro /
          Expo Go sessions and `false` in a production build, so this
          pill ships invisible to real writers. The underlying
          debugJumpedRef guard stays wired so any QA run that lands
          in prod via a side-door can't cheat the podium. */}
      {__DEV__ && !gameOverReasonRef.current && levelRef.current < SEA_LEVELS.length ? (
        <Pressable
          style={styles.debugJump}
          onLongPress={() => advanceLevel(true)}
          delayLongPress={600}
          hitSlop={8}
          testID="hs-debug-next"
        >
          <Text style={styles.debugJumpText}>
            DBG ▸ L{Math.min(SEA_LEVELS.length, levelRef.current + 1)}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, overflow: "hidden", position: "relative" },
  briefBanner: {
    position: "absolute",
    // Sits ABOVE the fuel pill (top:44) and ABOVE the warn banner
    // (top:76). With numberOfLines=2 and font 11, the banner is
    // ~34px tall so it ends around y 42 — a 2px gap above FUEL.
    // The LAP / BEST LAP chips get briefly covered during the 2.8s
    // level intro, which is an acceptable trade for keeping the
    // writer's eyes near the horizon when a new level starts.
    top: 8,
    alignSelf: "center",
    paddingHorizontal: 12,
    paddingVertical: 5,
    backgroundColor: "rgba(15,23,42,0.82)",
    borderRadius: 8,
    maxWidth: "94%",
    zIndex: 18,
  },
  briefBannerText: {
    color: "#CCFBF1",
    fontWeight: "900",
    letterSpacing: 0.3,
    // Slightly tighter than the 12pt we had before so a full-width
    // brief (up to about 90 chars across two lines) fits without
    // getting truncated to "…".
    fontSize: 11,
    lineHeight: 15,
    textAlign: "center",
  },
  warnBanner: {
    position: "absolute",
    // Sits BELOW the fuel pill (which lives at top:44, height ~23 →
    // ends around y 67). A ~10px gap keeps the red warning readable
    // without the pill clipping its upper border.
    top: 76,
    alignSelf: "center",
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: "rgba(127,29,29,0.92)",
    borderWidth: 1,
    borderColor: "#FBBF24",
    maxWidth: "88%",
    zIndex: 18,
  },
  warnBannerText: {
    color: "#FEF3C7",
    fontWeight: "900",
    letterSpacing: 1.1,
    fontSize: 11,
    textAlign: "center",
  },
  dodgePill: {
    position: "absolute",
    top: 48,
    alignSelf: "center",
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: "rgba(127,29,29,0.92)",
    borderWidth: 1.5,
    borderColor: "#FBBF24",
    minWidth: 180,
    zIndex: 25,
  },
  dodgePillText: {
    color: "#FEF3C7",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1.3,
    textAlign: "center",
  },
  dodgeBarTrack: {
    marginTop: 4,
    height: 4,
    backgroundColor: "rgba(0,0,0,0.35)",
    borderRadius: 2,
    overflow: "hidden",
  },
  dodgeBarFill: {
    height: "100%",
    backgroundColor: "#FBBF24",
  },
  bonusPill: {
    position: "absolute",
    bottom: 72,
    alignSelf: "center",
    paddingHorizontal: 14,
    paddingVertical: 6,
    backgroundColor: "rgba(15,118,110,0.92)",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#CCFBF1",
    zIndex: 24,
  },
  bonusPillText: {
    color: "#CCFBF1",
    fontWeight: "900",
    letterSpacing: 1.2,
    fontSize: 11,
    textAlign: "center",
  },
  debugJump: {
    position: "absolute",
    top: 42,
    left: 10,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: "rgba(15,23,42,0.85)",
    borderWidth: 1,
    borderColor: "#38BDF8",
    zIndex: 40,
  },
  debugJumpText: {
    color: "#38BDF8",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.1,
  },
});
