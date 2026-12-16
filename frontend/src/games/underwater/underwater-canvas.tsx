// Underwater — the SALIHUB mini-submersible game.
// -----------------------------------------------------------------
// Cockpit-first: the writer sits inside a single-seat deep-sea
// submersible looking out through a panoramic bubble canopy. The
// water column scrolls past as the sub descends; hazards and
// creatures come down the lanes toward us. The writer steers with
// the BANK bars and modulates the throttle; the thruster floor
// rule from High Seas / Land / Air applies (can never drop below
// the prior level's start throttle — audible alert if attempted).
//
// Scripted 9-level descent (21 beats):
//   L1 Launch Cradle            beat 1    (10s countdown + release)
//   L2 Surface Shakedown        beat 2    (5s beacon prompt)
//   L3 Shallow Valleys          beats 3-4 (friendly fish schools)
//   L4 Shadowed Canyon          beats 5-6 (sharks shadowing)
//   L5 Squid Pin                beats 7-8 (focused-pressure attack)
//   L6 Deep Chase               beats 9-11 (stalagmites + mirror)
//   L7 Pike Siege               beats 12-14 (canopy cracks)
//   L8 Emergency Ascent         beats 15-17 (rush to surface)
//   L9 The Drift Net            beats 18-21 (torch through cells)
//
// Fatal error: if the L2 beacon prompt was NOT locked within 5
// seconds, L9 triggers the trawler-net sequence; if L9 is reached
// at all without a beacon lock, the writer still has to burn
// through the net BUT the enforcement pull accelerates faster.
// (Design flavour — beacon lock gives you a little more time.)

import { go } from "@/src/games/salihub/nav";
import { useCallback, useEffect, useRef, useState } from "react";
import { router } from "expo-router";
import {
  LayoutChangeEvent,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import Svg, {
  Circle,
  Defs,
  G,
  Line,
  LinearGradient,
  Path,
  Rect,
  Stop,
} from "react-native-svg";

import { useMGC, type MGCControlState } from "@/src/games/mgc/console";
import { readForgivenessFor, livesForMode } from "@/src/lib/forgiveness";
import {
  UW_LEVELS,
  uwLevel,
  uwThrottleFloor,
  TOTAL_BEATS,
} from "./levels";
import { recordRun } from "./highscores";
import UWGameOverCard, {
  type UWLevelStat,
  type UWLocalRank,
  type UWRecap,
} from "./game-over-card";
import UWInteriorView from "./interior-view";
import ThrottleFloorBrief from "@/src/games/common/throttle-floor-brief";
import { useSubSounds } from "./sounds";
import { feel } from "@/src/games/salihub/feel";
import {
  MISSION_CLEARED,
  type MissionProps,
  useEntranceHold,
  useMissionReport,
  useMissionStart,
} from "@/src/games/salihub/missions/engine";

// ----------------------------------------------------------------- //
// Tunables                                                          //
// ----------------------------------------------------------------- //

const BASE_BEAT_SEC = 8;
const HIT_RADIUS = 20;
const INVULN_SEC = 1.4;
const BEACON_PROMPT_SEC = 5.0;
const CRADLE_COUNTDOWN_SEC = 10.0;
// L9 net cells the writer has to burn through before enforcement
// pulls the sub into the hold.
const L9_NET_CELLS = 8;

type Hazard = {
  id: number;
  x: number;         // 0..1 lateral
  y: number;         // 0..1 depth (0 = far, 1 = at us)
  vy: number;
  kind:
    | "fish"
    | "shark"
    | "rock-up"      // stalagmite (floor)
    | "rock-down"    // stalactite (ceiling)
    | "pike";
};

type Props = {
  state: MGCControlState | null;
};

function ts() {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

export default function UnderwaterCanvas({
  state,
  mission,
  onMissionEnd,
}: Props & MissionProps) {
  // Mission mode: one dive of three levels (see salihub/missions).
  const [dive] = useState(mission);
  // Whether the run ended on a winning surface (set by triggerGameOver).
  const victoryRef = useRef(false);
  const mgc = useMGC();
  // Hold the run still while the entrance countdown shows.
  const entranceHold = useEntranceHold();
  const mgcRef = useRef(mgc);
  mgcRef.current = mgc;
  const sounds = useSubSounds();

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
  const subXRef = useRef(0.5);
  const speedRef = useRef(0);
  const scrollRef = useRef(0);
  const integrityRef = useRef(1.0);   // 0..1 hull integrity
  const depthRef = useRef(0);          // 0..1 visual depth gauge
  const oxygenRef = useRef(1);         // 0..1 (slowly ticks down)

  // L1 cradle countdown (10 seconds). Game loop still runs but the
  // player has no control until cradle releases.
  const cradleReleasedRef = useRef(false);

  // L2 beacon lock
  const beaconLockedRef = useRef(false);
  const beaconExpiresAtRef = useRef<number | null>(null);
  const beaconPromptShownRef = useRef(false);

  // L5 squid pin
  const squidPinUntilRef = useRef(0);
  const squidPinSideRef = useRef<-1 | 1>(-1);

  // L6 chase rearview mirror — 0 = right behind us, 1 = gave up.
  const mirrorSquidDistRef = useRef(0);

  // L7 canopy cracks (0..3)
  const canopyCracksRef = useRef(0);

  // L9 net burn
  const netCellsLeftRef = useRef(L9_NET_CELLS);
  const netBurnProgressRef = useRef(0); // 0..1
  const netPullRef = useRef(0);          // 0..1 — reaches 1 at the hold
  const enforcementStartedAtRef = useRef<number | null>(null);

  // Progress / timing
  const beatRef = useRef(0);
  const beatAccumRef = useRef(0);
  const diveStartMsRef = useRef<number | null>(null);

  // Hazards
  const hazardsRef = useRef<Hazard[]>([]);
  const nextIdRef = useRef(1);
  const invulnUntilRef = useRef(0);
  const spawnTimerRef = useRef(0);

  // Scoring accumulators
  const statsRef = useRef<Map<number, UWLevelStat>>(new Map());
  const levelScoreStartRef = useRef<Map<number, number>>(new Map());
  const floorStuckRef = useRef(false);
  const [, setFloorStuck] = useState(false);

  // UI state
  const [, setTick] = useState(0);
  const [brief, setBrief] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [gameOverReason, setGameOverReason] = useState<string | null>(null);
  const gameOverReasonRef = useRef<string | null>(null);
  const [recap, setRecap] = useState<UWRecap | null>(null);
  // Beacon prompt visible (triggers a button in React land because
  // we don't have a tappable zone inside the SVG)
  const [beaconPromptLive, setBeaconPromptLive] = useState(false);

  // Pre-dive briefing gate — holds the game loop at zero while the
  // writer reads the throttle-floor explainer on first launch. Ref
  // keeps tickGame from re-rendering on every set.
  const briefingPendingRef = useRef(true);
  const [briefingPending, setBriefingPending] = useState(true);

  // Latest MGC state in a ref
  const stateRef = useRef<MGCControlState | null>(state);
  stateRef.current = state;

  // Forgiveness → lives. Loads once per mount.
  useEffect(() => {
    let alive = true;
    void readForgivenessFor("underwater").then((mode) => {
      if (!alive) return;
      const lv = livesForMode(mode);
      maxLivesRef.current = lv;
      livesRef.current = lv;
      mgcRef.current.setHud({ score: 0, lives: lv });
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
    subXRef.current = 0.5;
    speedRef.current = 0;
    scrollRef.current = 0;
    integrityRef.current = 1.0;
    depthRef.current = 0;
    oxygenRef.current = 1;
    cradleReleasedRef.current = false;
    beaconLockedRef.current = false;
    beaconExpiresAtRef.current = null;
    beaconPromptShownRef.current = false;
    squidPinUntilRef.current = 0;
    mirrorSquidDistRef.current = 0;
    canopyCracksRef.current = 0;
    netCellsLeftRef.current = L9_NET_CELLS;
    netBurnProgressRef.current = 0;
    netPullRef.current = 0;
    enforcementStartedAtRef.current = null;
    beatRef.current = 0;
    beatAccumRef.current = 0;
    diveStartMsRef.current = null;
    hazardsRef.current = [];
    nextIdRef.current = 1;
    invulnUntilRef.current = 0;
    spawnTimerRef.current = 0;
    statsRef.current = new Map();
    levelScoreStartRef.current = new Map();
    floorStuckRef.current = false;
    setFloorStuck(false);
    setBrief(uwLevel(1).intro);
    setWarning(null);
    setBeaconPromptLive(false);
    gameOverReasonRef.current = null;
    setGameOverReason(null);
    setRecap(null);
    mgcRef.current.setHud({ score: 0, lives: livesRef.current });
    mgcRef.current.setLevel(1);
    sounds.setTorch(false);
  }, [sounds]);

  useEffect(() => {
    resetRun();
    const t = setTimeout(() => setBrief(null), 4000);
    return () => clearTimeout(t);
  }, [resetRun]);

  // Warning auto-dismiss
  useEffect(() => {
    if (!warning) return;
    const t = setTimeout(() => setWarning(null), 2600);
    return () => clearTimeout(t);
  }, [warning]);

  const touchStat = useCallback(
    (n: number, mutate: (s: UWLevelStat) => void) => {
      const m = statsRef.current;
      const prev = m.get(n) ?? {
        level: n,
        score: 0,
        beatsInLevel: 0,
        reached: uwLevel(n).name,
      };
      mutate(prev);
      m.set(n, prev);
    },
    [],
  );

  const triggerGameOver = useCallback(
    async (reason: string, victory: boolean) => {
      if (gameOverReasonRef.current) return;
      gameOverReasonRef.current = reason;
      victoryRef.current = victory;
      setGameOverReason(reason);
      setWarning(null);
      setBeaconPromptLive(false);
      sounds.silence();
      if (victory) {
        sounds.play("victory");
      } else {
        sounds.play("implosion");
      }
      const stats = Array.from(statsRef.current.values()).sort(
        (a, b) => a.level - b.level,
      );
      const finalScore = Math.max(0, Math.round(scoreRef.current));
      const maxLevel = levelRef.current;
      const totalMs = diveStartMsRef.current
        ? ts() - diveStartMsRef.current
        : 0;
      const rankResp = await recordRun({
        score: finalScore,
        maxLevel,
        beatsCompleted: beatRef.current,
        beaconLocked: beaconLockedRef.current,
        totalDiveMs: totalMs,
        reason,
      }).catch(() => null);
      const rank: UWLocalRank | null = rankResp
        ? {
            slot: rankResp.slot,
            isNewRecord: rankResp.isNewRecord,
            previousBest: rankResp.previousBest?.score ?? null,
          }
        : null;
      setRecap({
        stats,
        finalScore,
        maxLevel,
        beatsCompleted: beatRef.current,
        totalDiveMs: totalMs,
        beaconLocked: beaconLockedRef.current,
        rank,
      });
    },
    [sounds],
  );

  // Writer taps LOCK BEACON on L2
  const onLockBeacon = useCallback(() => {
    if (beaconLockedRef.current) return;
    if (levelRef.current !== 2) return;
    beaconLockedRef.current = true;
    setBeaconPromptLive(false);
    setBrief("Mothership beacon locked. You can find your way back.");
    sounds.play("chime");
    scoreRef.current += 200; // reward for engaging
    setTimeout(() => setBrief(null), 2200);
  }, [sounds]);

  // Writer taps TORCH on L9 to burn a net cell
  const onTorch = useCallback(() => {
    if (levelRef.current !== 9) return;
    if (netCellsLeftRef.current <= 0) return;
    // Each tap bumps burn progress; completing a cell removes one.
    netBurnProgressRef.current += 0.35;
    sounds.setTorch(true);
    sounds.play("bubble");
    if (netBurnProgressRef.current >= 1) {
      netBurnProgressRef.current = 0;
      netCellsLeftRef.current -= 1;
      scoreRef.current += 120;
      // Each cell cleared advances the dive beat — the writer wins
      // by cutting through all 8 cells before the pull fills.
      beatAccumRef.current += 1;
      // A brief respite on the pull: kick the enforcement winch back
      // a touch so each successful cell actively earns time. Scaled
      // small so sitting idle isn't a viable strategy.
      netPullRef.current = Math.max(0, netPullRef.current - 0.06);
      setBrief(`Cell cut — ${netCellsLeftRef.current} to go`);
      setTimeout(() => setBrief(null), 1200);
      // If this was the final cell, trigger the victory debrief
      // immediately (the beat loop would also fire it on the next
      // tick, but doing it here keeps the win moment punchy).
      if (netCellsLeftRef.current <= 0) {
        // Flush the final cell's 120 points to the top bar BEFORE
        // the debrief captures the score — otherwise the HUD and
        // the debrief card disagree (HUD lags by one frame).
        mgcRef.current.setHud({
          score: Math.max(0, Math.round(scoreRef.current)),
          lives: livesRef.current,
        });
        void triggerGameOver(
          beaconLockedRef.current
            ? "Breakthrough! You cleared the drift net and surfaced clean."
            : "Breakthrough! You cleared the drift net just in time.",
          true,
        );
      }
    }
    // Torch sound sustains ~400ms per tap — kick off a shut-off
    setTimeout(() => sounds.setTorch(false), 400);
  }, [sounds, triggerGameOver]);

  // ----- Game loop -----
  const rafRef = useRef<number | null>(null);
  const lastTimeRef = useRef(0);
  useEffect(() => {
    const loop = (t: number) => {
      const last = lastTimeRef.current || t;
      const dtMs = Math.min(64, t - last);
      const dt = dtMs / 1000;
      lastTimeRef.current = t;
      if (!gameOverReasonRef.current && !entranceHold.current && !briefingPendingRef.current) tickGame(dt);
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
    const spec = uwLevel(n);
    const s = stateRef.current;
    if (!s) return;

    levelElapsedRef.current += dt;

    // L1 cradle countdown — no throttle, no steering. Release at 10s.
    if (n === 1) {
      depthRef.current = 0;
      if (!cradleReleasedRef.current) {
        if (levelElapsedRef.current >= CRADLE_COUNTDOWN_SEC) {
          cradleReleasedRef.current = true;
          setBrief("Cradle released. You're flying.");
          sounds.play("chime");
          setTimeout(() => setBrief(null), 2000);
          beatAccumRef.current = 1.0; // force L1 beat complete
        } else {
          // Hold at idle, no scroll.
          sounds.setThrottleMix(0);
          mgc.setHud({ score: 0, lives: livesRef.current });
          return;
        }
      }
    }

    // Throttle floor (except the pre-release L1 window)
    const floor = uwThrottleFloor(n);
    let effThrottle = s.throttle;
    if (n > 1 && effThrottle < floor) {
      effThrottle = floor;
      if (!floorStuckRef.current) {
        floorStuckRef.current = true;
        setFloorStuck(true);
        setWarning("THROTTLE FLOOR · STUCK AT LEVEL MINIMUM");
        sounds.play("warning");
      }
    } else if (floorStuckRef.current && s.throttle >= floor) {
      floorStuckRef.current = false;
      setFloorStuck(false);
    }

    // Smooth speed
    speedRef.current += (effThrottle - speedRef.current) * dt * 1.6;

    // Steering — bank nudges lateral position. Squid pin on L5 drags
    // the sub toward one side, forcing the writer to counter.
    const squidPinActive = ts() < squidPinUntilRef.current;
    let bank = s.bank;
    if (squidPinActive) {
      bank += squidPinSideRef.current * 0.6;
    }
    subXRef.current = Math.max(
      0.08,
      Math.min(0.92, subXRef.current + bank * 0.85 * dt),
    );

    // World scroll (down, so hazards come toward us)
    scrollRef.current = (scrollRef.current + speedRef.current * 360 * dt) % 1000;

    // Audio mix
    sounds.setThrottleMix(speedRef.current);

    // Depth gauge visual — ramps with level (L1 = 0, L8 = 1, L9 = 0.1)
    const depthByLevel = [0, 0.08, 0.2, 0.35, 0.5, 0.65, 0.8, 0.95, 0.1][n - 1] ?? 0;
    depthRef.current += (depthByLevel - depthRef.current) * dt * 0.8;

    // Oxygen drifts down slowly over the whole dive; purely cosmetic
    oxygenRef.current = Math.max(0.2, oxygenRef.current - dt * 0.012);

    // Beat counter advances with speed (except L1 which is fixed above).
    // L9 is survival-only: beats come exclusively from torch burns, so
    // we hold the beat clock steady here and let the burn handler nudge
    // the final beat forward in onNetCellBurned.
    if (n > 1 && n < 9 && beatRef.current < TOTAL_BEATS) {
      const beatPerSec = speedRef.current / BASE_BEAT_SEC;
      beatAccumRef.current += beatPerSec * dt;
    }
    while (beatAccumRef.current >= 1 && beatRef.current < TOTAL_BEATS) {
      beatAccumRef.current -= 1;
      onBeatComplete(n);
    }

    // Per-tick score
    const baseline = levelScoreStartRef.current.get(n) ?? 0;
    scoreRef.current += spec.scoreRate * speedRef.current * dt;
    touchStat(n, (st) => {
      st.score = Math.round(scoreRef.current - baseline);
    });

    // Level-specific logic
    runLevelLogic(n, dt);

    // Step hazards + collisions
    stepHazards(dt);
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

    // Advance to next level when beat threshold reached
    const readyToAdvance = beatRef.current >= spec.endLap && n < UW_LEVELS.length;
    if (readyToAdvance) {
      advanceLevel();
    }

    // Dive complete — entire campaign finished.
    // Special-case L9: victory on L9 is driven by the torch arm
    // (onTorch) once the last net cell is burned — beats on L9 are
    // just a HUD representation of cells cleared, NOT a win trigger.
    // Without this guard a 4-cell burn would flip beats to 21 and
    // fire the breakthrough card with half the net intact.
    const l9CellsRemain = levelRef.current === 9 && netCellsLeftRef.current > 0;
    if (
      beatRef.current >= TOTAL_BEATS &&
      !gameOverReasonRef.current &&
      !l9CellsRemain
    ) {
      mgc.setHud({
        score: Math.max(0, Math.round(scoreRef.current)),
        lives: livesRef.current,
      });
      void triggerGameOver(
        beaconLockedRef.current
          ? "Breakthrough! You cleared the drift net and surfaced clean."
          : "Breakthrough! You cleared the drift net just in time.",
        true,
      );
      return;
    }

    mgc.setHud({
      score: Math.max(0, Math.round(scoreRef.current)),
      lives: livesRef.current,
    });
  };

  const onBeatComplete = (n: number) => {
    if (diveStartMsRef.current === null) {
      diveStartMsRef.current = ts();
    }
    beatRef.current += 1;
    touchStat(n, (st) => {
      st.beatsInLevel += 1;
    });
    sounds.play("sonar");
  };

  const runLevelLogic = (n: number, dt: number) => {
    const spec = uwLevel(n);

    // L2 beacon prompt — fire ONCE 1.2s after entering L2
    if (n === 2 && !beaconPromptShownRef.current && levelElapsedRef.current > 1.2) {
      beaconPromptShownRef.current = true;
      beaconExpiresAtRef.current = ts() + BEACON_PROMPT_SEC * 1000;
      setBeaconPromptLive(true);
      sounds.play("warning");
    }
    // Close the beacon prompt if it expires
    if (
      beaconExpiresAtRef.current !== null &&
      !beaconLockedRef.current &&
      ts() >= beaconExpiresAtRef.current
    ) {
      beaconExpiresAtRef.current = null;
      setBeaconPromptLive(false);
      setBrief("Beacon prompt missed. Fatal error armed.");
      sounds.play("warning");
      setTimeout(() => setBrief(null), 2200);
    }

    // L5 squid pin — fire ONCE 2s after entering L5
    if (n === 5 && spec.sprites?.boxIn && squidPinUntilRef.current === 0 && levelElapsedRef.current > 2) {
      squidPinUntilRef.current = ts() + 6000;
      squidPinSideRef.current = Math.random() < 0.5 ? -1 : 1;
      integrityRef.current = Math.max(0.5, integrityRef.current - 0.15);
      setWarning("SQUID! Weave hard — integrity falling.");
      sounds.play("impact");
      sounds.play("groan");
    }
    if (n === 5 && ts() < squidPinUntilRef.current) {
      // Steady integrity drain while pinned
      integrityRef.current = Math.max(0.3, integrityRef.current - dt * 0.03);
    }

    // L6 chase mirror — squid distance advances with speed; when
    // mirror is full (gave up) and writer still has speed, bonus.
    if (n === 6) {
      // Start close, grow to 1 over ~16 seconds at full throttle.
      const giveUpRate = 0.07 * speedRef.current;
      mirrorSquidDistRef.current = Math.min(
        1,
        mirrorSquidDistRef.current + giveUpRate * dt,
      );
      if (mirrorSquidDistRef.current >= 1 && Math.random() < 0.004) {
        scoreRef.current += 2;
      }
    }

    // L7 pike siege — periodic canopy cracking
    if (n === 7) {
      // 25% chance per second when at least one pike is on screen
      const pikeOnScreen = hazardsRef.current.some((h) => h.kind === "pike");
      if (pikeOnScreen && Math.random() < dt * 0.4 && canopyCracksRef.current < 3) {
        canopyCracksRef.current += 1;
        integrityRef.current = Math.max(0.15, integrityRef.current - 0.12);
        setWarning(`CANOPY CRACKED · ${Math.round(integrityRef.current * 100)}%`);
        sounds.play("groan");
      }
    }

    // L8 emergency ascent — bubble rush on entry, and L7 pike that
    // are still alive drift away once we're in the ascent.
    if (n === 8 && levelElapsedRef.current < 0.4) {
      sounds.play("bubble-rush");
    }
    if (n === 8) {
      // Pike drop off over time
      if (Math.random() < dt * 0.6) {
        const pikeIdx = hazardsRef.current.findIndex((h) => h.kind === "pike");
        if (pikeIdx >= 0) {
          hazardsRef.current = hazardsRef.current.filter(
            (_, i) => i !== pikeIdx,
          );
        }
      }
    }

    // L9 trawler net — the enforcement winch tightens the net over
    // time. Beacon lock slows the pull (you phoned home early so the
    // mothership is already homing in). Burning net cells doesn't
    // slow the pull, but each successful burn gives a brief respite
    // (handled in onTorchBurn) AND advances the dive beat — the
    // writer wins by burning through ALL cells before the pull fills.
    if (n === 9) {
      // Enforcement starts closing in after ~6 seconds
      if (enforcementStartedAtRef.current === null && levelElapsedRef.current > 6) {
        enforcementStartedAtRef.current = ts();
        setWarning("ENFORCEMENT CLOSING · NET TIGHTENING");
        sounds.play("warning");
      }
      const enforcementDt =
        enforcementStartedAtRef.current !== null
          ? (ts() - enforcementStartedAtRef.current) / 1000
          : 0;
      // Beacon-locked writers earn a slower pull (0.65x); otherwise
      // the pull ramps on the default rate. Tuned so an un-beaconed
      // L9 reaches the hold in ~35s and a beacon-locked L9 in ~45s
      // — giving the writer enough clock to burn through 8 cells
      // if they tap TORCH on a steady cadence.
      const beaconPullScale = beaconLockedRef.current ? 0.65 : 1.0;
      const pullRate = (0.012 + enforcementDt * 0.0015) * beaconPullScale;
      netPullRef.current = Math.min(1, netPullRef.current + pullRate * dt);
      if (netPullRef.current >= 1 && netCellsLeftRef.current > 0) {
        void triggerGameOver(
          beaconLockedRef.current
            ? "Pulled into the hold with the day's catch."
            : "No beacon, no luck. Pulled into the hold.",
          false,
        );
      }
    }

    // Spawn hazards (shared timer across kinds)
    const fishRate = spec.sprites?.fish ?? 0;
    const sharkRate = spec.sprites?.shark ?? 0;
    const rockRate = spec.sprites?.buoyRock ?? 0;
    const pikeRate = spec.sprites?.pike ?? 0;
    const totalRate = fishRate + sharkRate + rockRate + pikeRate;
    if (totalRate > 0) {
      spawnTimerRef.current += dt;
      const interval = 1 / totalRate;
      while (spawnTimerRef.current >= interval) {
        spawnTimerRef.current -= interval;
        const r = Math.random() * totalRate;
        let kind: Hazard["kind"] = "fish";
        let acc = fishRate;
        if (r < acc) kind = "fish";
        else if (r < (acc += sharkRate)) kind = "shark";
        else if (r < (acc += rockRate)) kind = Math.random() < 0.5 ? "rock-up" : "rock-down";
        else kind = "pike";
        hazardsRef.current.push({
          id: nextIdRef.current++,
          x: 0.15 + Math.random() * 0.7,
          y: -0.05,
          vy: 0.06 + Math.random() * 0.14,
          kind,
        });
      }
    }
  };

  const stepHazards = (dt: number) => {
    const next: Hazard[] = [];
    for (const h of hazardsRef.current) {
      const ny = h.y + (h.vy + speedRef.current * 0.3) * dt;
      // Sharks shadow — they drift sideways toward us instead of
      // straight down, so lateral speed scales with (x - 0.5) sign.
      let nx = h.x;
      if (h.kind === "shark") {
        const toPlayer = subXRef.current - h.x;
        nx = h.x + Math.sign(toPlayer) * 0.04 * dt;
      }
      if (h.kind === "pike") {
        // Pike snap sideways in short bursts
        if (Math.random() < 0.02) {
          nx = Math.max(0.1, Math.min(0.9, h.x + (Math.random() - 0.5) * 0.1));
        }
      }
      if (ny < 1.2) next.push({ ...h, x: nx, y: ny });
    }
    hazardsRef.current = next;
  };

  const checkCollisions = () => {
    const b = boxRef.current;
    const px = subXRef.current * b.w;
    const py = b.h * 0.72;
    for (const h of hazardsRef.current) {
      const hx = h.x * b.w;
      const hy = h.y * b.h;
      if (hy < b.h * 0.6 || hy > b.h * 0.9) continue;
      const dist = Math.hypot(hx - px, hy - py);
      const threshold =
        h.kind === "fish"
          ? 0 // fish are friendly — no hit
          : h.kind === "shark"
            ? HIT_RADIUS * 1.5
            : h.kind === "pike"
              ? HIT_RADIUS * 1.2
              : HIT_RADIUS * 1.4;
      if (threshold > 0 && dist < threshold) {
        hazardsRef.current = hazardsRef.current.filter((x) => x.id !== h.id);
        if (h.kind === "shark") {
          sounds.play("impact");
          hitPlayer(`Shark glanced you at L${levelRef.current}.`);
        } else if (h.kind === "pike") {
          sounds.play("impact");
          hitPlayer(`Pike bash at L${levelRef.current}.`);
        } else {
          sounds.play("impact");
          hitPlayer(`Rock strike at L${levelRef.current}.`);
        }
        return;
      }
      // Fish give small score if close but not colliding
      if (h.kind === "fish" && dist < HIT_RADIUS * 2) {
        hazardsRef.current = hazardsRef.current.filter((x) => x.id !== h.id);
        scoreRef.current += 8;
      }
    }
  };

  const hitPlayer = (reason: string) => {
    if (ts() < invulnUntilRef.current) return;
    livesRef.current -= 1;
    integrityRef.current = Math.max(0, integrityRef.current - 0.22);
    invulnUntilRef.current = ts() + INVULN_SEC * 1000;
    if (livesRef.current <= 0 || integrityRef.current <= 0.05) {
      void triggerGameOver(`Debrief: ${reason}`, false);
    } else {
      setWarning(`HULL · ${reason.toUpperCase()}`);
    }
  };

  const advanceLevel = useCallback(() => {
    const prev = levelRef.current;
    // Mission mode: getting through the dive's last level clears it.
    if (dive && prev >= dive.last && dive.last < UW_LEVELS.length) {
      void triggerGameOver(MISSION_CLEARED, true);
      return;
    }
    const next = Math.min(UW_LEVELS.length, prev + 1);
    if (next === prev) return;
    levelRef.current = next;
    levelElapsedRef.current = 0;
    invulnUntilRef.current = ts() + INVULN_SEC * 1000;
    // Repair a little integrity on level-up so the writer isn't
    // compounding damage across 9 levels (but keep L7 cracks).
    integrityRef.current = Math.min(1, integrityRef.current + 0.15);
    // Clear hazards so a stale spawn can't collide on frame 1
    hazardsRef.current = [];
    squidPinUntilRef.current = 0;
    const spec = uwLevel(next);
    levelScoreStartRef.current.set(next, scoreRef.current);
    mgcRef.current.setLevel(next);
    setBrief(spec.intro);
    sounds.play("chime");
    setTimeout(() => setBrief(null), 2800);
  }, [sounds, dive, triggerGameOver]);

  // --- Mission hand-off --------------------------------------------
  // Enter the dive's first level at the beat the descent would have
  // reached, and report the run to the play screen when it ends.
  const jumpTo = useCallback(
    (lvl: number) => {
      levelRef.current = lvl - 1;
      beatRef.current = Math.max(beatRef.current, uwLevel(lvl - 1).endLap);
      advanceLevel();
    },
    [advanceLevel],
  );
  useMissionStart(dive, jumpTo);
  useMissionReport({
    mission: dive,
    onMissionEnd,
    reason: gameOverReason,
    recap,
    isWin: () => victoryRef.current,
  });

  // ----- Render -----
  const spec = uwLevel(levelRef.current);
  const stripeOffset = scrollRef.current % 40;
  const beaconTimeLeft = beaconExpiresAtRef.current
    ? Math.max(0, beaconExpiresAtRef.current - ts()) / 1000
    : 0;

  return (
    <View style={styles.wrap} onLayout={onLayout}>
      {/* --- Scrolling water + hazards --- */}
      <Svg width="100%" height="100%" viewBox={`0 0 ${box.w} ${box.h}`}>
        <Defs>
          <LinearGradient id="uwc-water" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={spec.waterTop} />
            <Stop offset="1" stopColor={spec.waterBottom} />
          </LinearGradient>
        </Defs>

        {/* Water column */}
        <Rect x={0} y={0} width={box.w} height={box.h} fill="url(#uwc-water)" />

        {/* L9 only — the trawler hull overhead */}
        {levelRef.current === 9 ? (
          <G>
            <Rect x={0} y={0} width={box.w} height={box.h * 0.12} fill="#1F2937" />
            <Path
              d={`M 0 ${box.h * 0.12} Q ${box.w / 2} ${box.h * 0.18} ${box.w} ${box.h * 0.12}`}
              stroke="#0B1220"
              strokeWidth={2}
              fill="none"
            />
            {/* Net below the trawler */}
            <G opacity={0.75}>
              {Array.from({ length: 10 }).map((_, i) => (
                <Line
                  key={`nv-${i}`}
                  x1={(i / 9) * box.w}
                  y1={box.h * 0.12}
                  x2={(i / 9) * box.w + (box.w / 2 - (i / 9) * box.w) * netPullRef.current * 0.6}
                  y2={box.h * 0.88 - netPullRef.current * box.h * 0.2}
                  stroke="#F0F9FF"
                  strokeWidth={0.8}
                />
              ))}
              {Array.from({ length: 7 }).map((_, i) => (
                <Line
                  key={`nh-${i}`}
                  x1={0}
                  y1={box.h * 0.2 + i * (box.h * 0.68) / 7}
                  x2={box.w}
                  y2={box.h * 0.2 + i * (box.h * 0.68) / 7}
                  stroke="#F0F9FF"
                  strokeWidth={0.6}
                />
              ))}
            </G>
          </G>
        ) : null}

        {/* Scrolling parallax streaks for motion */}
        {Array.from({ length: Math.ceil(box.h / 40) + 2 }).map((_, i) => {
          const y = 20 + i * 40 - stripeOffset;
          if (y > box.h || y < -10) return null;
          return (
            <Line
              key={`str-${i}`}
              x1={box.w * 0.15 + Math.sin(i * 1.3) * 10}
              y1={y}
              x2={box.w * 0.85 + Math.cos(i * 0.9) * 10}
              y2={y + 1}
              stroke="#F8FAFC"
              strokeOpacity={0.12}
              strokeWidth={0.8}
            />
          );
        })}

        {/* Hazards */}
        {hazardsRef.current.map((h) => {
          const cx = h.x * box.w;
          const cy = h.y * box.h;
          const scale = 0.55 + h.y * 0.9;
          switch (h.kind) {
            case "fish":
              return (
                <G key={`h-${h.id}`} transform={`translate(${cx} ${cy}) scale(${scale})`}>
                  <Path d="M -8 0 Q 0 -4 8 0 Q 0 4 -8 0 Z" fill="#FCD34D" stroke="#78350F" strokeWidth={0.6} />
                  <Path d="M -11 0 L -8 -3 L -8 3 Z" fill="#FCD34D" stroke="#78350F" strokeWidth={0.6} />
                  <Circle cx={5} cy={-1} r={0.6} fill="#0B1220" />
                </G>
              );
            case "shark":
              return (
                <G key={`h-${h.id}`} transform={`translate(${cx} ${cy}) scale(${scale})`}>
                  <Path d="M -18 0 Q -6 -8 10 -5 L 18 0 L 10 5 Q -6 8 -18 0 Z" fill="#374151" stroke="#0B1220" strokeWidth={0.8} />
                  <Path d="M -2 -6 L -6 -10 L 2 -8 Z" fill="#374151" stroke="#0B1220" strokeWidth={0.5} />
                  <Circle cx={8} cy={-1} r={0.9} fill="#0B1220" />
                  <Path d="M 4 1 L 10 1" stroke="#0B1220" strokeWidth={0.5} />
                </G>
              );
            case "pike":
              return (
                <G key={`h-${h.id}`} transform={`translate(${cx} ${cy}) scale(${scale})`}>
                  <Path d="M -14 0 Q -4 -5 10 -3 L 14 0 L 10 3 Q -4 5 -14 0 Z" fill="#064E3B" stroke="#0B1220" strokeWidth={0.6} />
                  <Path d="M -4 -2 L 10 -2" stroke="#86EFAC" strokeWidth={0.4} opacity={0.8} />
                  <Circle cx={7} cy={-1} r={0.8} fill="#FEF3C7" />
                  <Path d="M 11 -2 L 13 -1 L 11 0 Z" fill="#F8FAFC" />
                </G>
              );
            case "rock-up":
              return (
                <G key={`h-${h.id}`} transform={`translate(${cx} ${cy + 20}) scale(${scale})`}>
                  <Path d="M -10 20 L 0 -8 L 10 20 Z" fill="#1F2937" stroke="#0B1220" strokeWidth={0.8} />
                  <Path d="M -4 10 L 0 0" stroke="#F8FAFC" strokeWidth={0.4} opacity={0.4} />
                </G>
              );
            case "rock-down":
              return (
                <G key={`h-${h.id}`} transform={`translate(${cx} ${cy - 20}) scale(${scale})`}>
                  <Path d="M -10 -20 L 0 8 L 10 -20 Z" fill="#1F2937" stroke="#0B1220" strokeWidth={0.8} />
                  <Path d="M -4 -10 L 0 0" stroke="#F8FAFC" strokeWidth={0.4} opacity={0.4} />
                </G>
              );
            default:
              return null;
          }
        })}

        {/* Sub's own nose silhouette at the bottom of the viewport */}
        <G transform={`translate(${subXRef.current * box.w} ${box.h * 0.78})`}>
          <Path
            d="M -22 0 Q -18 -10 0 -12 Q 18 -10 22 0 L 20 6 L -20 6 Z"
            fill="#E5E7EB"
            stroke="#0F172A"
            strokeWidth={1.5}
            opacity={ts() < invulnUntilRef.current ? 0.55 : 1}
          />
          {/* Signature accent stripe */}
          <Path
            d="M -18 -2 L 18 -2"
            stroke={spec.n <= 2 ? "#60A5FA" : "#1D4ED8"}
            strokeWidth={1.2}
          />
          {/* Two headlight ports */}
          <Circle cx={-10} cy={-8} r={1.6} fill="#FEF3C7" stroke="#0F172A" strokeWidth={0.5} />
          <Circle cx={10} cy={-8} r={1.6} fill="#FEF3C7" stroke="#0F172A" strokeWidth={0.5} />
        </G>
      </Svg>

      {/* Interior cockpit chrome overlay */}
      <UWInteriorView
        width={box.w}
        height={box.h}
        state={state}
        speed={speedRef.current}
        depth={depthRef.current}
        oxygen={oxygenRef.current}
        integrity={integrityRef.current}
        beat={beatRef.current}
        totalBeats={TOTAL_BEATS}
        lives={livesRef.current}
        maxLives={maxLivesRef.current}
        beaconLocked={beaconLockedRef.current}
        mirrorSquidDist={levelRef.current === 6 ? mirrorSquidDistRef.current : null}
        canopyCracks={canopyCracksRef.current}
        emergencyAscent={levelRef.current === 8}
      />

      {/* Brief banner */}
      {brief ? (
        <View style={styles.briefBanner} pointerEvents="none" testID="uw-brief">
          <Text style={styles.briefBannerText}>{brief}</Text>
        </View>
      ) : null}

      {/* Warning banner */}
      {warning ? (
        <View style={styles.warnBanner} pointerEvents="none" testID="uw-warn">
          <Text style={styles.warnBannerText}>{warning}</Text>
        </View>
      ) : null}

      {/* L1 cradle countdown overlay */}
      {levelRef.current === 1 && !cradleReleasedRef.current ? (
        <View style={styles.cradleWrap} pointerEvents="none">
          <Text style={styles.cradleLabel}>CRADLE COUNTDOWN</Text>
          <Text style={styles.cradleBig}>
            T−{Math.max(
              0,
              Math.ceil(CRADLE_COUNTDOWN_SEC - levelElapsedRef.current),
            )}
          </Text>
          <Text style={styles.cradleSub}>Stand by. Thrusters cold.</Text>
        </View>
      ) : null}

      {/* L2 beacon prompt */}
      {beaconPromptLive ? (
        <View style={styles.beaconWrap} testID="uw-beacon-prompt">
          <Text style={styles.beaconLabel}>LOCK MOTHERSHIP BEACON</Text>
          <Text style={styles.beaconCountdown}>
            {beaconTimeLeft.toFixed(1)}s
          </Text>
          <TouchableOpacity
            style={styles.beaconBtn}
            onPress={() => { feel("commit"); onLockBeacon(); }}
            testID="uw-beacon-lock"
          >
            <Text style={styles.beaconBtnText}>LOCK</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {/* L9 torch button */}
      {levelRef.current === 9 && netCellsLeftRef.current > 0 ? (
        <View style={styles.torchWrap} testID="uw-torch-wrap">
          <Text style={styles.torchLabel}>
            TORCH-ARM · {netCellsLeftRef.current} CELLS
          </Text>
          <View style={styles.torchBarTrack}>
            <View
              style={[
                styles.torchBarFill,
                { width: `${Math.round(netBurnProgressRef.current * 100)}%` },
              ]}
            />
          </View>
          <View style={styles.pullBarTrack}>
            <View
              style={[
                styles.pullBarFill,
                { width: `${Math.round(netPullRef.current * 100)}%` },
              ]}
            />
          </View>
          <Text style={styles.pullBarLabel}>NET PULL</Text>
          <TouchableOpacity
            style={styles.torchBtn}
            onPress={() => { feel("tap"); onTorch(); }}
            testID="uw-torch-btn"
          >
            <Text style={styles.torchBtnText}>BURN</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {dive ? null : <UWGameOverCard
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
            go(() => router.replace("/salihub/underwater" as any));
          }
        }}
      />}

      {briefingPending ? (
        <ThrottleFloorBrief
          slug="underwater"
          accent="#0EA5E9"
          vehicle="sub"
          cta="DIVE"
          onReady={() => {
            // Reset L1 elapsed so the 10s cradle countdown starts
            // fresh once the writer actually sees the controls.
            levelElapsedRef.current = 0;
            briefingPendingRef.current = false;
            setBriefingPending(false);
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, overflow: "hidden", position: "relative" },
  briefBanner: {
    position: "absolute",
    top: 22,
    alignSelf: "center",
    paddingHorizontal: 14,
    paddingVertical: 6,
    backgroundColor: "rgba(15,23,42,0.78)",
    borderRadius: 8,
    maxWidth: "80%",
    zIndex: 18,
  },
  briefBannerText: {
    color: "#BAE6FD",
    fontWeight: "900",
    letterSpacing: 0.4,
    fontSize: 12,
    textAlign: "center",
  },
  warnBanner: {
    position: "absolute",
    top: 58,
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
  cradleWrap: {
    position: "absolute",
    left: 60,
    right: 60,
    top: "22%",
    alignItems: "center",
    zIndex: 20,
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 14,
    backgroundColor: "rgba(15,23,42,0.72)",
    borderWidth: 1,
    borderColor: "rgba(186,230,253,0.35)",
  },
  cradleLabel: {
    color: "#BAE6FD",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 2,
  },
  cradleBig: {
    color: "#FEF3C7",
    fontSize: 48,
    fontWeight: "900",
    letterSpacing: 2,
    marginVertical: 4,
  },
  cradleSub: {
    color: "#E2E8F0",
    fontSize: 11,
    fontStyle: "italic",
  },
  beaconWrap: {
    position: "absolute",
    top: 58,
    alignSelf: "center",
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: "rgba(15,23,42,0.92)",
    borderWidth: 1.5,
    borderColor: "#38BDF8",
    alignItems: "center",
    zIndex: 25,
    gap: 4,
  },
  beaconLabel: {
    color: "#BAE6FD",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1.3,
  },
  beaconCountdown: {
    color: "#FEF3C7",
    fontSize: 20,
    fontWeight: "900",
    letterSpacing: 0.5,
  },
  beaconBtn: {
    marginTop: 2,
    backgroundColor: "#38BDF8",
    paddingHorizontal: 24,
    // 44pt tall — meets iOS touch-target guideline. Was 7+text (~28pt)
    // which the QA pass flagged as sub-44.
    minHeight: 44,
    paddingVertical: 10,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
  },
  beaconBtnText: {
    color: "#0F172A",
    fontSize: 13,
    fontWeight: "900",
    letterSpacing: 1.2,
  },
  torchWrap: {
    position: "absolute",
    bottom: 100,
    alignSelf: "center",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: "rgba(15,23,42,0.88)",
    borderWidth: 1,
    borderColor: "#F97316",
    alignItems: "center",
    gap: 4,
    zIndex: 24,
  },
  torchLabel: {
    color: "#FDBA74",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.2,
  },
  torchBarTrack: {
    width: 180,
    height: 5,
    backgroundColor: "rgba(0,0,0,0.5)",
    borderRadius: 2.5,
    overflow: "hidden",
  },
  torchBarFill: {
    height: "100%",
    backgroundColor: "#F97316",
  },
  pullBarTrack: {
    width: 180,
    height: 4,
    backgroundColor: "rgba(0,0,0,0.5)",
    borderRadius: 2,
    overflow: "hidden",
    marginTop: 2,
  },
  pullBarFill: {
    height: "100%",
    backgroundColor: "#EF4444",
  },
  pullBarLabel: {
    color: "#FCA5A5",
    fontSize: 8,
    fontWeight: "900",
    letterSpacing: 1.3,
  },
  torchBtn: {
    marginTop: 4,
    backgroundColor: "#F97316",
    paddingHorizontal: 28,
    // 44pt tall — QA flagged 84x26 as sub-44.
    minHeight: 44,
    minWidth: 96,
    paddingVertical: 10,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
  },
  torchBtnText: {
    color: "#0F172A",
    fontSize: 12,
    fontWeight: "900",
    letterSpacing: 1.3,
  },
});
