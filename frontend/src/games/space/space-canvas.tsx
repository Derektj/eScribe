// Space — the SALIHUB cockpit game (Round 2).
// -----------------------------------------------------------------
// Adds the scripted mechanics on top of the Round-1 scaffolding:
//   • Launch rumble — the whole cockpit frame shakes for the first
//     ~2s of ignition (before the capsule clears the gantry).
//   • L2 coord lock — 5-second AI prompt to pin Earth's position.
//     Decision persists and becomes load-bearing at L12 "Home
//     Coordinates" (see Elite tier below). L8 no longer fires a
//     navigation-loss game over on an unset fix — the punishment
//     was removed so the tutorial choice could become a reward.
//   • L5 "Hitchhiker" — a tagon creature drops on the canopy, O₂
//     starts leaking. Player must wiggle PITCH + BANK fast enough
//     to build a shake-loose meter before the tank runs out.
//   • L6 "Twin Tagons" — two creatures (left + right), harder
//     shake threshold, debris still spawning.
//   • L7 "Quasar" — random bright bursts from upper-right hurl
//     energy projectiles that cost lives on contact.
//   • L9 "Event Horizon" — the black hole pulls the ship X toward
//     the well; score bonus scales with time-survived × throttle.
//   • L10 "The Long Dark" — ELITE. Past the heliosphere. Red
//     cockpit, sparse drift field, periodic micrometeorite swarms
//     telegraphed by a sound cue only (0.6s bank window). Score:
//     distance × no-overcorrection multiplier.
//   • L11 "The Tagon Hive" — ELITE. Heat/noise meter replaces the
//     collision warning. Throttle high = wake dormant tagons.
//     Mid-level slingshot requires one loud committed burn.
//     Score: silence seconds + slingshot exit speed.
//   • L12 "Home Coordinates" — ELITE. Re-entry corridor that
//     branches on the L2 coord-lock decision (clean vs. degraded).
//     Plasma sheath occludes HUD, one tagon drill mid-re-entry,
//     12s to shake. Score weighted by corridor accuracy × fuel
//     remaining × L2-lock bonus.

import {
  onAction,
  publishTelemetry,
  readStick,
  resetTelemetry,
} from "./hud/bus";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  LayoutChangeEvent,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import Svg, {
  Circle,
  Defs,
  Ellipse,
  G,
  LinearGradient,
  Path,
  Polygon,
  RadialGradient,
  Rect,
  Stop,
  Text as SvgText,
} from "react-native-svg";

import { useMGC, type MGCControlState } from "@/src/games/mgc/console";
import Cockpit from "./cockpit";
import { LEVELS, level as levelSpec, throttleFloor } from "./levels";
import { useBeeps } from "./beeps";
import { hapticSelection, haptic } from "./haptics";
import { recordRun } from "./highscores";
import GameOverCard, {
  type BestMoment,
  type LevelStat,
  type LocalRank,
} from "./game-over-card";
import ThrottleFloorBrief from "@/src/games/common/throttle-floor-brief";
import type { Mission } from "@/src/games/salihub/missions/data";
import { useEntranceActive } from "@/src/games/salihub/transition/entrance";
import CreatureSprite from "./creature-sprite";
import { STAGES, STAGE_CARD_SEC } from "./space-stages";
import { clamp, clamp01, pseudo, nowSeconds } from "./space-math";

// New-HUD steering feel: screen fractions per second at full stick,
// and how fast the rocket eases into that speed (per second).
// Flight model (new HUD): top speeds in screen fractions per second,
// thrust and brake in screen fractions per second squared, a small
// dead zone, a response curve, and the box the rocket flies in
// (kept clear of the pad and throttle) with a soft edge cushion.
const FLY_MAX_X = 0.78;
const FLY_MAX_Y = 0.75;
const FLY_ACCEL = 3.6;
const FLY_BRAKE = 6.0;
const FLY_DEAD = 0.06;
const FLY_CURVE = 1.45;
const FLY_X_MIN = 0.2;
const FLY_X_MAX = 0.8;
const FLY_Y_MIN = 0.2;
const FLY_Y_MAX = 0.82;
const FLY_CUSHION = 0.06;
import { styles } from "./space-canvas.styles";
import type { Sprite, Burst, Creature } from "./space-types";
import {
  STAR_LAYERS,
  LEVEL_DURATION,
  SHIP_RADIUS,
  INVULN_SECONDS,
  RUMBLE_FULL,
  RUMBLE_TOTAL,
  RUMBLE_AMP_PX,
  COORD_WINDOW_SEC,
  COORD_FATAL_LEVEL,
  OXYGEN_LEAK_PER_SEC,
  OXYGEN_REFILL_PER_SEC,
  SHAKE_THRESHOLD_L5,
  SHAKE_THRESHOLD_L6,
  SHAKE_DECAY_PER_SEC,
  SHAKE_GAIN,
  QUASAR_BURST_EVERY,
  QUASAR_PROJECTILES_PER_BURST,
  QUASAR_RUMBLE_AMP,
  BH_GRAV_STRENGTH,
  BH_PULL_MAX,
  BH_RESIST_STRENGTH,
  BH_RAMP_SEC,
  BH_CENTER_NX,
  BH_CENTER_NY,
  L9_START_SHIP_X,
  L9_START_SHIP_Y,
  L9_HORIZON_RADIUS,
  L9_BONUS_PER_SEC,
  L10_SWARM_EVERY_MIN,
  L10_SWARM_EVERY_MAX,
  L10_TELEGRAPH_SEC,
  L10_SWARM_DISPLACE,
  L10_SWARM_LIFE_COST,
  L10_DIM_BASE,
  L10_DIM_PULSE,
  L11_HEAT_IDLE_DECAY,
  L11_HEAT_GAIN_K,
  L11_HEAT_WAKE,
  L11_HEAT_ALERT,
  L11_WAKE_LINGER,
  L11_WAKE_DROP_EVERY,
  L11_SLINGSHOT_AT,
  L11_SLINGSHOT_WINDOW,
  L11_SLINGSHOT_TARGET,
  L12_PLASMA_AT,
  L12_PLASMA_DURATION,
  L12_FUEL_BURN_PER_SEC,
  L12_SHAKE_WINDOW,
  L12_SHAKE_THRESHOLD,
  L12_CORRIDOR_WIDTH_LOCKED,
  L12_CORRIDOR_WIDTH_UNLOCKED,
  L12_CORRIDOR_DRIFT_HZ,
  L12_SCAN_TARGET_WINDOW,
  L12_SCAN_NEEDED,
  TOUCHDOWN_FLOURISH_SEC,
} from "./space-tunables";

// Per-level statistics kept across the whole run so the mission
// replay card can show a line per level reached. All numbers are
// cumulative *inside* that level — no cross-level math on this.
// (type lives in ./game-over-card.tsx — re-exported via import)

// "Best moment" one-liner surfaced at the top of the recap card so
// the writer gets a story moment to remember the run by.
// (type lives in ./game-over-card.tsx — re-exported via import)

// ----------------------------------------------------------------- //
// Component                                                         //
// ----------------------------------------------------------------- //

export type SpaceCanvasProps = {
  state: MGCControlState | null;
  // Called when the writer taps EXIT on the Mission Replay card.
  // Optional: when absent the EXIT button is hidden.
  onExit?: () => void;
  // Mission mode (see ./missions.ts). The run starts at the
  // mission's first level and stops after its last one. When set,
  // the Mission Replay card is not drawn: the run's result goes to
  // `onMissionEnd` and the play screen shows the mission result.
  mission?: Mission;
  // The Level 2 coordinate choice saved from an earlier Mission 01,
  // so Mission 04's re-entry branches on what the writer really did.
  coordsLocked?: boolean | null;
  onMissionEnd?: (run: MissionRun) => void;
  // The new landscape HUD (src/games/space/hud) draws the controls,
  // readouts and Lock Earth button, and the launch is played before
  // the game by SpaceLaunch. When set: no in-game launch pad, no
  // cockpit frame, no coord-lock card, and readouts go to the HUD bus.
  externalHud?: boolean;
};

export type MissionRun = {
  cleared: boolean;
  reason: string;
  score: number;
  /** Highest level reached in this run. */
  maxLevel: number;
  ink: number;
  /** Set only when the run went through Level 2. */
  coordsLocked?: boolean | null;
};

// Reason text used when a mission's last level is survived.
export const MISSION_CLEARED = "Mission cleared.";
// One short objective per level for the HUD's mission line.
const MISSION_LINES: Record<number, string> = {
  1: "Clear the launch",
  2: "Lock Earth's coordinates",
  3: "Hold your line through the rocks",
  4: "Dodge the satellites",
  5: "Shake off the hitchhiker",
  6: "Clear the debris field",
  7: "Ride out the quasar bursts",
  8: "Thread the wreckage",
  9: "Fight the black hole's pull",
  10: "Fly the dark by sound",
  11: "Slip past the hive, quietly",
  12: "Re-enter on your saved fix",
};
const TOUCHDOWN = "Touchdown. Home coordinates matched.";
// Shield given when a mission starts past Level 1 (seconds).
const START_SHIELD_SEC = 3;
// How long the ship's explosion plays before the result screen.
const CRASH_SEC = 1.9;
// No hazards spawn for this long after a level starts, so every
// level opens with a breath instead of a rock in your face.
const LEVEL_GRACE_SEC = 2.2;
// Ink drops collected for one hull repair (+1 life, up to MAX_LIVES).
const INK_PER_REPAIR = 8;
const MAX_LIVES = 3;
// Hit radius per hazard, as a share of its drawn size. Tighter than
// the art so a near miss reads as a near miss, not a hit.
const HIT_SHARE: Record<string, number> = {
  "rock-l": 0.78,
  "rock-s": 0.8,
  sat: 0.55,
  debris: 0.68,
};
const SHIP_HIT_R = 11;

type Boom = {
  id: number;
  x: number; // px
  y: number; // px
  born: number; // elapsed seconds
  big: boolean;
  tint: string;
};

export default function SpaceCanvas({
  state,
  onExit,
  mission,
  coordsLocked,
  onMissionEnd,
  externalHud = false,
}: SpaceCanvasProps) {
  // With the external launch, Level 1 (the launch) has already been
  // flown by the time the game shows, so a run from L1 opens in orbit.
  const firstLevel =
    externalHud && (mission?.first ?? 1) === 1 ? 2 : (mission?.first ?? 1);
  const mgc = useMGC();
  const beeps = useBeeps();

  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  // The game loop's step() is captured once when play starts, so it
  // must read the live size through this ref. Reading `size` there
  // froze the first layout (e.g. portrait before the landscape lock),
  // and hits were then judged against a different picture than the
  // one on screen.
  const sizeRef = useRef<{ w: number; h: number } | null>(null);
  useEffect(() => {
    sizeRef.current = size;
  }, [size]);
  const [levelN, setLevelN] = useState(firstLevel);
  // Mirror `levelN` in a ref so the long-lived `step()` closure
  // (which only re-binds on `phase` change) always reads the
  // current level. Without this the game loop stays stuck on L1
  // forever — asteroids never spawn past 1, scores freeze, L9
  // gravity never activates, so the recap card can only ever
  // come from the Level 8 "Navigation lost" ending.
  const levelNRef = useRef(firstLevel);
  useEffect(() => {
    levelNRef.current = levelN;
  }, [levelN]);
  // A mission that starts past Level 1 skips the launch pad.
  const [phase, setPhase] = useState<"launch" | "play">(
    firstLevel > 1 ? "play" : "launch",
  );
  // Tell the console the run starts in orbit (L2) after the launch.
  useEffect(() => {
    if (externalHud && firstLevel === 2 && (mission?.first ?? 1) === 1) {
      mgc.setLevel(2);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [countdown, setCountdown] = useState(5);
  const [, setFrame] = useState(0);

  // --- Launch engagement gate --------------------------------------
  // The underground launchpad scene stays STATIC until the writer
  // opens the throttle (first time it crosses ~10%). Only then does
  // the countdown begin ticking and the structures begin scrolling
  // past as the ship climbs through the pad shaft.
  const launchArmedRef = useRef(false);
  const [launchArmed, setLaunchArmed] = useState(false);

  // Pre-launch throttle-floor brief — DEPRECATED. The new T-5 HOLD
  // engage prompt + underground pad vignette teaches the throttle
  // control in context (and does it every launch, not just once),
  // so we start with briefingPending=false and skip the modal
  // entirely. Writers who already saw the brief on older builds
  // won't notice, and anyone whose AsyncStorage was hanging (which
  // used to leave the countdown permanently suppressed) now sees
  // the engage prompt immediately.
  const briefingPendingRef = useRef(false);
  const [briefingPending, setBriefingPending] = useState(false);

  // Scripted UI state that needs to drive React re-renders.
  const [coordPromptOpen, setCoordPromptOpen] = useState(false);
  const [coordTimerLeft, setCoordTimerLeft] = useState(COORD_WINDOW_SEC);
  const [evasiveActive, setEvasiveActive] = useState(false);
  const [gameOver, setGameOver] = useState<string | null>(null);
  // Short banner that flashes when a new mechanic kicks in.
  const [mechanicBanner, setMechanicBanner] = useState<string | null>(null);
  const mechanicBannerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );

  // Life-loss banner — flashes "-1 LIFE" with the hit kind the
  // instant anything shaves a life off the HUD. Kept for ~1.4s then
  // cleared so the next hit can re-trigger cleanly.
  const [lifeLoss, setLifeLoss] = useState<{ id: number; kind: string } | null>(
    null,
  );
  const lifeLossTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const triggerLifeLoss = useCallback((kind: string) => {
    if (lifeLossTimerRef.current) clearTimeout(lifeLossTimerRef.current);
    setLifeLoss({ id: Date.now(), kind });
    // Stamp the physics hit clock so the rumble envelope + red
    // cockpit flash in the render path can pulse for 400 ms.
    lastHitAtRef.current = elapsedRef.current;
    // Extra heavy haptic — the regular "warn" beep's haptic fires
    // alongside this via the HUD delta logic, so this stacks on top
    // for a sharper "you felt that" kick on device.
    try {
      haptic("heavy");
    } catch {}
    lifeLossTimerRef.current = setTimeout(() => {
      setLifeLoss(null);
      lifeLossTimerRef.current = null;
    }, 1400);
  }, []);
  useEffect(() => {
    return () => {
      if (lifeLossTimerRef.current) clearTimeout(lifeLossTimerRef.current);
    };
  }, []);

  // Flash a label (e.g. "COORD LOCK", "GRAVITY PULL") for ~1.6s.
  const flashMechanicBanner = useCallback((label: string) => {
    if (mechanicBannerTimerRef.current) {
      clearTimeout(mechanicBannerTimerRef.current);
    }
    setMechanicBanner(label);
    mechanicBannerTimerRef.current = setTimeout(() => {
      setMechanicBanner(null);
      mechanicBannerTimerRef.current = null;
    }, 1600);
  }, []);

  // Clean up the banner timer if the component unmounts mid-flash.
  useEffect(() => {
    return () => {
      if (mechanicBannerTimerRef.current) {
        clearTimeout(mechanicBannerTimerRef.current);
      }
    };
  }, []);

  // --- Latest control snapshot --------------------------------------
  const ctrlRef = useRef<MGCControlState | null>(state);
  ctrlRef.current = state;
  // Tracks the last `c.level` value the console actually emitted so
  // the game loop's level-sync only fires on real player taps, not
  // every frame the console lags behind our launch-tick's
  // `mgc.setLevel(2)` round-trip.
  const lastConsoleLevelRef = useRef<number>(state?.level ?? firstLevel);

  // --- Core world refs ----------------------------------------------
  const shipYRef = useRef(0.5);
  const shipRotRef = useRef(0);
  const shipXRef = useRef(0.5);
  // Rocket speed for the analog-stick model (new HUD only).
  const velXRef = useRef(0);
  const velYRef = useRef(0);
  const scrollRef = useRef(0);
  const scoreRef = useRef(0);
  const livesRef = useRef(3);
  const invulnRef = useRef(0);
  // Impact explosions (hazard bursting on the hull) and the final
  // ship explosion. While `crashRef` is set the ship is gone, the
  // world drifts on, and the result screen waits for CRASH_SEC.
  const boomsRef = useRef<Boom[]>([]);
  const crashRef = useRef<{ at: number; msg: string; x: number; y: number } | null>(null);
  const inkSinceRepairRef = useRef(0);
  const repairAtRef = useRef(-10);
  const spritesRef = useRef<Sprite[]>([]);
  const burstsRef = useRef<Burst[]>([]);
  const nextSpriteIdRef = useRef(1);
  const spawnTimersRef = useRef<Record<string, number>>({});
  const elapsedRef = useRef(0);
  const levelTimerRef = useRef(0);
  const launchProgressRef = useRef(0);
  const stuckRef = useRef({ last: 0 });
  const [stuckFlash, setStuckFlash] = useState(0);

  // --- Scripted mechanic refs ---------------------------------------
  // null = untouched, true = player locked it, false = ignored (arm
  // the fatal error for level 8).
  const coordsLockedRef = useRef<boolean | null>(
    firstLevel > 2 ? (coordsLocked ?? null) : null,
  );
  const coordPromptStartRef = useRef(0);
  const coordPromptActiveRef = useRef(false);
  // Last integer-second value we pushed into `coordTimerLeft` state.
  // Used to gate the per-frame setter inside step() so we only
  // trigger a React re-render when the displayed countdown
  // (ceil'd) actually ticks — not on every RAF frame.
  const lastCoordDisplayedRef = useRef<number>(COORD_WINDOW_SEC);
  const oxygenRef = useRef(1);
  const creaturesRef = useRef<Creature[]>([]);
  const shakeEnergyRef = useRef(0);
  const shakeNeededRef = useRef(SHAKE_THRESHOLD_L5);
  const lastCtrlRef = useRef({ pitch: 0, bank: 0 });
  const quasarTimerRef = useRef(0);
  const l9SurvivedRef = useRef(0);
  const l9BonusRef = useRef(0);
  const fatalMsgRef = useRef<string | null>(null);

  // --- Run stats ----------------------------------------------------
  // Cumulative stats per level reached, rebuilt on every `reset`.
  // The recap card, highscores, and the "best moment" line all read
  // from here when the mission ends.
  const statsRef = useRef<Map<number, LevelStat>>(new Map());
  // Per-level score baseline so `score accrued on this level` doesn't
  // bleed over from earlier levels.
  const levelScoreStartRef = useRef(0);
  // Oxygen hysteresis — only count a new incident after O₂ has
  // climbed back above 70% so we don't tick for every 1Hz blip.
  const o2IncidentArmedRef = useRef(true);
  // Peak score delta in a short window — drives the "Hot Streak"
  // best-moment line.
  const peakStreakRef = useRef(0);
  const streakWindowRef = useRef({ start: 0, score: 0 });
  // Tracks the longest no-hit streak (seconds since last life lost).
  const lastHitAtRef = useRef(0);
  const longestNoHitRef = useRef(0);
  // L9: closest approach to the event horizon (lower = closer).
  const bhClosestXRef = useRef(1);

  // --- L10 "The Long Dark" ------------------------------------------
  const l10NextSwarmAtRef = useRef(0);
  // active swarm state: dir is +1 if coming from the left (player
  // must bank RIGHT to dodge → bank sign negative), -1 the other way.
  const l10SwarmRef = useRef<{
    active: boolean;
    firedAt: number;
    dir: 1 | -1;
    resolved: boolean;
    outcome: "miss" | "dodged" | "overcorrect" | null;
  }>({ active: false, firedAt: 0, dir: 1, resolved: true, outcome: null });
  const l10DodgedRef = useRef(0);
  // Best committed bank toward safety seen during the current
  // swarm's window (a dodge counts if you committed at any point).
  const l10BestBankRef = useRef(0);
  const l10HitRef = useRef(0);
  const l10OvercorrectsRef = useRef(0);
  const l10DistanceRef = useRef(0);
  const [l10SwarmFlash, setL10SwarmFlash] = useState(0);
  const [l10SwarmDir, setL10SwarmDir] = useState<1 | -1>(1);
  // Mirror for render reads without triggering re-renders every frame
  const l10SwarmActiveRef = useRef(false);

  // --- L11 "The Tagon Hive" -----------------------------------------
  const heatRef = useRef(0);
  const l11WokeAtRef = useRef<number | null>(null);
  const l11NextDrillAtRef = useRef(0);
  const l11SilenceSecondsRef = useRef(0);
  const l11SlingshotStartRef = useRef<number | null>(null);
  const l11SlingshotPeakRef = useRef(0);
  const l11SlingshotResultRef = useRef<null | "clean" | "late" | "weak">(null);

  // --- L12 "Home Coordinates" ---------------------------------------
  // Per-session debug branch override — null means "use the real
  // coordsLockedRef state from the L2 drill"; true/false forces
  // either branch for testing. Set via the preview toggle on the
  // L12 level-select / start screen.
  const l12BranchOverrideRef = useRef<boolean | null>(null);
  const [l12BranchModalOpen, setL12BranchModalOpen] = useState(false);
  // Mirrors the modal state inside refs so the RAF loop can gate
  // itself without re-subscribing — otherwise L11 would keep
  // advancing behind the branch picker.
  const l12BranchModalOpenRef = useRef(false);
  // Mirror of `coordPromptOpen` state as a ref — used by the game-
  // loop tick (which runs outside React render) to freeze physics
  // while the L2 coord-lock card is open.
  const coordPromptOpenRef = useRef(false);
  // Touchdown flourish — a short cinematic star-trails window shown
  // when the mission ends on "Touchdown. Home coordinates matched.".
  // Delays the recap card so the ending lands with more weight.
  const touchdownFlourishRef = useRef(0);
  const [touchdownFlourish, setTouchdownFlourish] = useState(0);
  const l12FuelRef = useRef(1);
  const l12CorridorYRef = useRef(0.5);
  const l12AccuracySumRef = useRef(0);
  const l12AccuracyTicksRef = useRef(0);
  const l12PlasmaActiveRef = useRef(false);
  const l12PlasmaStartedAtRef = useRef(0);
  const l12TagonBoardedAtRef = useRef<number | null>(null);
  // Fire-once latch so the plasma sheath only runs once per L12
  // entry — without this, every shaken-off tagon immediately
  // triggered a brand new plasma (regression caught in testing).
  const l12PlasmaFiredRef = useRef(false);
  // Seconds spent fully outside the L12 corridor (grace before a life is lost).
  const l12OutOfCorridorRef = useRef(0);
  // One-shot guard so the elite L10/L11/L12 bonus is only credited
  // once per level per run, no matter how many places call into
  // applyEliteLevelEndBonus (auto-advance, debug jump, death,
  // L12 touchdown).
  const eliteBonusAppliedRef = useRef<Set<number>>(new Set());
  const l12ScanProgressRef = useRef(0);
  const l12ScanTargetRef = useRef(0.5);
  const l12ScanTargetTimerRef = useRef(0);
  const [l12PlasmaOn, setL12PlasmaOn] = useState(false);
  // True once the branch has been resolved for this session's L12
  // entry, so we don't flip branches mid-level.
  const l12BranchActiveRef = useRef<boolean | null>(null);

  // Keep the branch-modal ref synced with state (used by the RAF
  // loop to pause the game while the picker is open).
  useEffect(() => {
    l12BranchModalOpenRef.current = l12BranchModalOpen;
  }, [l12BranchModalOpen]);
  // Same pattern for the coord-lock card — the RAF loop uses this
  // ref to freeze physics while the writer decides.
  useEffect(() => {
    coordPromptOpenRef.current = coordPromptOpen;
  }, [coordPromptOpen]);
  // Drive the touchdown flourish timer in React state so we can
  // trigger the recap card once it elapses. We only need rough
  // (~15 fps) resolution because the visual tween is already
  // handled by the RAF loop via the ref.
  useEffect(() => {
    if (touchdownFlourish <= 0) return;
    const start = nowSeconds();
    const i = setInterval(() => {
      const remaining = Math.max(
        0,
        TOUCHDOWN_FLOURISH_SEC - (nowSeconds() - start),
      );
      setTouchdownFlourish(remaining);
      if (remaining <= 0) {
        clearInterval(i);
        // Reveal the Mission Replay card now that the flourish is done.
        if (fatalMsgRef.current) {
          setGameOver(fatalMsgRef.current);
        }
      }
    }, 66);
    return () => clearInterval(i);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [touchdownFlourish > 0]);

  // Snapshot of the completed run surfaced on the Game-Over card.
  const [recap, setRecap] = useState<{
    stats: LevelStat[];
    moments: BestMoment[];
    finalScore: number;
    maxLevel: number;
    rank: LocalRank | null;
  } | null>(null);

  // --- Starfield (one-time) -----------------------------------------
  const stars = useMemo(() => {
    const out: { x: number; y: number; layer: number }[] = [];
    STAR_LAYERS.forEach((layer, li) => {
      for (let i = 0; i < layer.count; i++) {
        out.push({
          x: pseudo(li * 1000 + i * 2),
          y: pseudo(li * 1000 + i * 2 + 1),
          layer: li,
        });
      }
    });
    return out;
  }, []);

  // --- Push current level to MGC HUD --------------------------------
  // We only push when the game's own `levelN` state genuinely changes
  // — NOT every time the `mgc` context object identity changes
  // (which happens on every control tick because `ctxValue` is a
  // useMemo with `pitch/bank/throttle/level/...` deps). The previous
  // `[levelN, mgc]` dep array fired this effect on every single
  // control update and overwrote the user's own `+ / –` taps the
  // same frame they landed, stranding the HUD at Level 1 forever.
  const mgcRef = useRef(mgc);
  mgcRef.current = mgc;
  useEffect(() => {
    mgcRef.current.setLevel(levelN);
  }, [levelN]);

  // --- Level-start banner flash ------------------------------------
  // Flashes "LEVEL N" three times centre-screen whenever a new level
  // starts (or when the writer jumps via +/-). We track the last
  // flashed level in a ref so switching levels mid-flash cleanly
  // restarts the sequence without React re-entry loops.
  const [levelFlash, setLevelFlash] = useState<{
    n: number;
    step: number;
  } | null>(null);
  const lastFlashedLevelRef = useRef(0);
  useEffect(() => {
    if (phase !== "play") return;
    if (lastFlashedLevelRef.current === levelN) return;
    lastFlashedLevelRef.current = levelN;
    let cancelled = false;
    let i = 0;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const tick = () => {
      if (cancelled) return;
      setLevelFlash({ n: levelN, step: i });
      i++;
      if (i < 6) timers.push(setTimeout(tick, 260));
      else
        timers.push(setTimeout(() => !cancelled && setLevelFlash(null), 300));
    };
    tick();
    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
    };
  }, [levelN, phase]);

  // --- Level-entry scripting ---------------------------------------
  // Runs whenever we land on a new level. Each case sets up the
  // scripted mechanic and wires beeps + UI.
  useEffect(() => {
    if (phase !== "play") return;

    // Initialise or extend this level's stat row and reset the
    // per-level score baseline so "score on this level" is clean.
    if (!statsRef.current.has(levelN)) {
      statsRef.current.set(levelN, {
        level: levelN,
        score: 0,
        livesLost: 0,
        o2Low: false,
        o2Incidents: 0,
        creaturesShaken: 0,
        inkCollected: 0,
        reached: new Date().toISOString(),
      });
    }
    levelScoreStartRef.current = scoreRef.current;
    o2IncidentArmedRef.current = true;
    // Reset streak window — hot streaks are per-level so we don't
    // credit a L2 blip to L9's bh survival.
    streakWindowRef.current = {
      start: elapsedRef.current,
      score: scoreRef.current,
    };

    if (levelN === 2) {
      coordPromptActiveRef.current = true;
      coordPromptStartRef.current = elapsedRef.current;
      lastCoordDisplayedRef.current = COORD_WINDOW_SEC;
      setCoordPromptOpen(true);
      setCoordTimerLeft(COORD_WINDOW_SEC);
      beeps.play("warn");
      flashMechanicBanner("COORD LOCK");
    }

    if (levelN === 5) {
      creaturesRef.current = [
        {
          id: nextSpriteIdRef.current++,
          side: "top",
          born: elapsedRef.current,
        },
      ];
      shakeEnergyRef.current = 0;
      shakeNeededRef.current = SHAKE_THRESHOLD_L5;
      setEvasiveActive(true);
      beeps.play("warn");
      flashMechanicBanner("OXYGEN LEAK");
    }

    if (levelN === 6) {
      // L6 starts with the debris field; a few seconds in, two tagons
      // drop on the hull. We schedule that via a timeout so writers
      // still get the "navigating debris, feeling confident…" moment.
      const t = setTimeout(() => {
        creaturesRef.current = [
          {
            id: nextSpriteIdRef.current++,
            side: "left",
            born: elapsedRef.current,
          },
          {
            id: nextSpriteIdRef.current++,
            side: "right",
            born: elapsedRef.current,
          },
        ];
        shakeEnergyRef.current = 0;
        shakeNeededRef.current = SHAKE_THRESHOLD_L6;
        setEvasiveActive(true);
        beeps.play("warn");
        flashMechanicBanner("TWIN HITCHHIKERS");
      }, 6000);
      return () => clearTimeout(t);
    }

    if (levelN === 7) {
      quasarTimerRef.current = elapsedRef.current + 1.2; // first burst
      flashMechanicBanner("QUASAR");
    }

    if (levelN === 9) {
      // Position the ship far from the BH so the player has breathing
      // room and actual agency (pitch away, throttle to resist). BH
      // sits at (0.72, 0.5); start them on the left and slightly up.
      shipXRef.current = L9_START_SHIP_X;
      shipYRef.current = L9_START_SHIP_Y;
      bhClosestXRef.current = 1;
      l9SurvivedRef.current = 0;
      l9BonusRef.current = 0;
      flashMechanicBanner("GRAVITY PULL");
    }

    if (levelN === COORD_FATAL_LEVEL) {
      // Fatal error arms the moment we hit L8 if Earth coords were
      // never locked. We fire the game-over immediately so a stray
      // asteroid hit on L8 entry doesn't mask the real cause (nav
      // lock missing) with "Hull breach — mission end."
      if (coordsLockedRef.current === false) {
        flashMechanicBanner("NAV LOCK MISSING · MISSION ABORT");
        beeps.play("warn");
        triggerGameOver(
          "Mission end — you dismissed the Earth-coordinate lock at L2, " +
            "so by L8 the home vector is unreachable and the ship cannot " +
            "navigate the Wreckage Field. Replay from L1 and tap LOCK IT " +
            "when the orange card appears at orbit to unlock L9 and beyond.",
        );
      }
    }

    if (levelN === 10) {
      // L10 "The Long Dark" — reset swarm cadence and tallies. First
      // swarm telegraphs 2-3s in so the writer gets a quiet "ok,
      // what's going on here" moment before the first ping.
      l10NextSwarmAtRef.current =
        elapsedRef.current + 2 + pseudo(elapsedRef.current * 1e3) * 1.0;
      l10SwarmRef.current = {
        active: false,
        firedAt: 0,
        dir: 1,
        resolved: true,
        outcome: null,
      };
      l10SwarmActiveRef.current = false;
      l10DodgedRef.current = 0;
      l10HitRef.current = 0;
      l10OvercorrectsRef.current = 0;
      l10DistanceRef.current = 0;
      flashMechanicBanner("LONG DARK");
      beeps.play("warn");
    }

    if (levelN === 11) {
      // L11 "The Tagon Hive" — start quiet. Heat begins at 0, the
      // cluster sleeps. Slingshot window arms late in the level.
      heatRef.current = 0;
      l11WokeAtRef.current = null;
      l11NextDrillAtRef.current = 0;
      l11SilenceSecondsRef.current = 0;
      l11SlingshotStartRef.current = null;
      l11SlingshotPeakRef.current = 0;
      l11SlingshotResultRef.current = null;
      flashMechanicBanner("GO QUIET");
    }

    if (levelN === 12) {
      // L12 "Home Coordinates" — lock in which branch we're playing
      // for this entry (debug override wins, otherwise the real L2
      // state). Reset corridor / fuel / plasma state.
      const branch =
        l12BranchOverrideRef.current !== null
          ? l12BranchOverrideRef.current
          : coordsLockedRef.current === true;
      l12BranchActiveRef.current = branch;
      l12FuelRef.current = 1;
      l12CorridorYRef.current = 0.5;
      l12AccuracySumRef.current = 0;
      l12AccuracyTicksRef.current = 0;
      l12PlasmaActiveRef.current = false;
      l12PlasmaStartedAtRef.current = 0;
      l12PlasmaFiredRef.current = false;
      l12OutOfCorridorRef.current = 0;
      l12TagonBoardedAtRef.current = null;
      l12ScanProgressRef.current = 0;
      l12ScanTargetRef.current = 0.5;
      l12ScanTargetTimerRef.current = 0;
      setL12PlasmaOn(false);
      flashMechanicBanner(branch ? "RE-ENTRY · LOCKED" : "RE-ENTRY · BLIND");
      beeps.play("warn");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [levelN, phase]);

  // --- Lifecycle: launch sequence -----------------------------------
  // Flow:
  //   1. phase === "launch" + briefing dismissed → wait for writer to
  //      open throttle above ~10%. Scene is STATIC on an underground
  //      launchpad (ship sits in the shaft, piping/platforms/vessels
  //      visible around it). No countdown ticks yet.
  //   2. Throttle crosses threshold → launchArmed = true, countdown
  //      5→0 over 5 seconds. Ship still underground, scene static.
  //   3. LIFTOFF → 3-second ascent cinematic. Ship climbs through the
  //      pad shaft (pipes, work platforms, dormant vessels, blast
  //      doors), emerges at the surface, blasts through the dawn sky
  //      and into orbit.
  //   4. phase → "play". Gameplay begins.
  useEffect(() => {
    if (phase !== "launch") return;
    if (briefingPending) return;
    let raf: number | null = null;
    let t0: number | null = null;
    let pausedAt: number | null = null; // wall-clock when pause began
    let totalPaused = 0; // seconds spent paused this launch
    let lastCount = 6;
    let lastHaptic = -1;
    let lastHatchHaptic = -1; // bucket index for hatch-opening grind
    let hatchStartSeen = false; // kick the grind SFX once when doors begin opening
    const COUNTDOWN_SEC = 5;
    const ASCENT_SEC = 3;
    const TOTAL_SEC = COUNTDOWN_SEC + ASCENT_SEC;
    // Hatch opens between these two ascent progress values (0..1).
    // At ascent 0.42 the hatch band (alt 920) enters frame from
    // above; by 0.50 the ship is punching through. Tighten the
    // window to match so the writer sees the grind + sparks + light
    // bleed exactly as the doors part.
    const HATCH_OPEN_START = 0.38;
    const HATCH_OPEN_END = 0.5;
    const tick = (t: number) => {
      // --- Arming gate: hold everything until the writer opens
      // the throttle. We keep calling RAF so `paused` is respected,
      // the fuel-load vignette animates, and the arm can still be
      // triggered mid-briefing-dismiss.
      if (!launchArmedRef.current) {
        // Advance a fuel-load clock so the pipes and console pulse.
        // (The game-loop effect's RAF calls setFrame every frame
        // regardless of phase, so we only need to update the ref —
        // doubling setFrame here would exhaust React's update guard
        // on slower Android devices.)
        elapsedRef.current = t / 1000;
        const c = ctrlRef.current;
        if (c && !c.paused && c.throttle > 0.1) {
          launchArmedRef.current = true;
          setLaunchArmed(true);
          beeps.play("alert");
          hapticSelection();
        }
        raf = requestAnimationFrame(tick);
        return;
      }
      if (t0 == null) t0 = t;
      // PAUSE handling: track paused duration and subtract it from
      // `elapsed` so the countdown + ascent freeze in place
      // instead of fast-forwarding when the writer resumes.
      if (ctrlRef.current?.paused) {
        if (pausedAt == null) pausedAt = t;
        raf = requestAnimationFrame(tick);
        return;
      }
      if (pausedAt != null) {
        totalPaused += (t - pausedAt) / 1000;
        pausedAt = null;
      }
      const elapsed = (t - t0) / 1000 - totalPaused;
      const left = Math.max(0, COUNTDOWN_SEC - elapsed);
      const next = Math.ceil(left);
      if (next < lastCount) {
        lastCount = next;
        if (next > 0) beeps.play("alert");
        else beeps.play("launch");
      }
      // Ascent progress (0→1) begins once the countdown hits zero.
      const ascent = Math.max(
        0,
        Math.min(1, (elapsed - COUNTDOWN_SEC) / ASCENT_SEC),
      );
      launchProgressRef.current = ascent;
      // Rumble haptics — tick ~8×/s during the first 2s after
      // ignition (i.e. elapsed >= COUNTDOWN_SEC). Gives the capsule
      // the "clearing the gantry" rattle.
      const sinceIgnition = elapsed - COUNTDOWN_SEC;
      if (sinceIgnition >= 0 && sinceIgnition < RUMBLE_FULL + 1) {
        const bucket = Math.floor(sinceIgnition * 8);
        if (bucket !== lastHaptic) {
          lastHaptic = bucket;
          hapticSelection();
        }
      }
      setCountdown(next);
      // Also keep elapsedRef ticking during ascent so the fuel-glow
      // + hatch-door animations read a monotonic clock in the
      // render path.
      elapsedRef.current = t / 1000;
      // --- Hatch grind SFX + haptic rumble ---------------------
      // As the ship approaches the surface the blast doors split
      // open. We stutter the alert beep + a heavy haptic once
      // when the doors first begin to move, then fast
      // selection-ticks for the duration so it reads as
      // scraping metal.
      if (ascent >= HATCH_OPEN_START && ascent <= HATCH_OPEN_END + 0.05) {
        if (!hatchStartSeen) {
          hatchStartSeen = true;
          beeps.play("launch"); // deep thud + heavy haptic
          hapticSelection();
        }
        // ~12 Hz grind during the open window
        const sinceStart = ascent - HATCH_OPEN_START;
        const bucket = Math.floor(sinceStart * 120);
        if (bucket !== lastHatchHaptic) {
          lastHatchHaptic = bucket;
          hapticSelection();
          // Every 3rd tick, fire an alert beep so the grind
          // reads audibly too.
          if (bucket % 3 === 0) {
            beeps.play("alert");
          }
        }
      }
      // (setFrame is driven by the pre-existing game-loop RAF — see
      // the comment above the pre-arm branch.)
      if (elapsed >= TOTAL_SEC + 0.1) {
        // Orbit reached → L1 (Launch) is purely the launch cinematic,
        // so skip straight into L2 "Orbit" where the ship can actually
        // look around. The L2 drill is the coord-lock prompt which
        // fires via the level-entry effect below.
        mgc.setLevel(2);
        // NB: don't poke `lastConsoleLevelRef` here. That ref is a
        // "last observed console level" tracker owned by the game
        // loop's level-sync logic; pre-seeding it from the launch
        // tick races with the stale `state.level=1` prop still
        // sitting on ctrlRef, which flipped `levelN` back to 1 on
        // the very first step() after orbit and crashed Android
        // with "Maximum update depth exceeded."
        setPhase("play");
        setLevelN(2);
        levelNRef.current = 2;
        levelTimerRef.current = 0;
        mgc.setHud({ score: 0, lives: 3 });
        return;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      if (raf != null) cancelAnimationFrame(raf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, briefingPending]);

  // --- Layout --------------------------------------------------------
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setSize({ w: Math.max(1, width), h: Math.max(1, height) });
  };

  // --- Reset ---------------------------------------------------------
  const reset = useCallback(() => {
    shipXRef.current = 0.5;
    shipYRef.current = 0.5;
    shipRotRef.current = 0;
    scrollRef.current = 0;
    scoreRef.current = 0;
    livesRef.current = 3;
    invulnRef.current = 0;
    spritesRef.current = [];
    burstsRef.current = [];
    creaturesRef.current = [];
    nextSpriteIdRef.current = 1;
    spawnTimersRef.current = {};
    elapsedRef.current = 0;
    levelTimerRef.current = 0;
    launchProgressRef.current = 0;
    coordsLockedRef.current = null;
    coordPromptActiveRef.current = false;
    oxygenRef.current = 1;
    shakeEnergyRef.current = 0;
    quasarTimerRef.current = 0;
    l9SurvivedRef.current = 0;
    l9BonusRef.current = 0;
    fatalMsgRef.current = null;
    statsRef.current = new Map();
    levelScoreStartRef.current = 0;
    o2IncidentArmedRef.current = true;
    peakStreakRef.current = 0;
    streakWindowRef.current = { start: 0, score: 0 };
    lastHitAtRef.current = 0;
    longestNoHitRef.current = 0;
    boomsRef.current = [];
    crashRef.current = null;
    inkSinceRepairRef.current = 0;
    repairAtRef.current = -10;
    bhClosestXRef.current = 1;
    // L10 reset
    l10NextSwarmAtRef.current = 0;
    l10SwarmRef.current = {
      active: false,
      firedAt: 0,
      dir: 1,
      resolved: true,
      outcome: null,
    };
    l10SwarmActiveRef.current = false;
    l10DodgedRef.current = 0;
    l10HitRef.current = 0;
    l10OvercorrectsRef.current = 0;
    l10DistanceRef.current = 0;
    setL10SwarmFlash(0);
    // L11 reset
    heatRef.current = 0;
    l11WokeAtRef.current = null;
    l11NextDrillAtRef.current = 0;
    l11SilenceSecondsRef.current = 0;
    l11SlingshotStartRef.current = null;
    l11SlingshotPeakRef.current = 0;
    l11SlingshotResultRef.current = null;
    // L12 reset — keep debug branch override across runs so the
    // preview can test the same branch multiple times without
    // re-toggling; clear only the per-level state.
    l12FuelRef.current = 1;
    l12CorridorYRef.current = 0.5;
    l12AccuracySumRef.current = 0;
    l12AccuracyTicksRef.current = 0;
    l12PlasmaActiveRef.current = false;
    l12PlasmaStartedAtRef.current = 0;
    l12PlasmaFiredRef.current = false;
    l12TagonBoardedAtRef.current = null;
    l12ScanProgressRef.current = 0;
    l12ScanTargetRef.current = 0.5;
    l12ScanTargetTimerRef.current = 0;
    l12BranchActiveRef.current = null;
    eliteBonusAppliedRef.current = new Set();
    touchdownFlourishRef.current = 0;
    setTouchdownFlourish(0);
    setL12PlasmaOn(false);
    setRecap(null);
    setGameOver(null);
    setCoordPromptOpen(false);
    setEvasiveActive(false);
    setLevelN(1);
    setPhase("launch");
    setCountdown(5);
    launchArmedRef.current = false;
    setLaunchArmed(false);
    mgc.setHud({ score: 0, lives: 3 });
  }, [mgc]);

  const jumpToLevel = useCallback(
    (n: number) => {
      const next = Math.max(1, Math.min(LEVELS.length, n));
      // If the writer is leaving an Elite level mid-run, credit its
      // end-of-level bonus so the Mission Replay still gets the
      // LONG DARK / TAGON HIVE line (idempotent — see applyEliteLevelEndBonus).
      const leaving = levelNRef.current;
      if (leaving === 10 || leaving === 11) {
        applyEliteLevelEndBonus(leaving);
      }
      // L12 preview-only branch picker. If the writer jumps straight
      // to L12 via debug, open the branch modal so they can pick
      // which version (locked / unlocked) to test. If they got here
      // through normal progression we skip the modal and use the
      // real coord-lock state.
      if (next === 12) {
        setL12BranchModalOpen(true);
        return;
      }
      spritesRef.current = [];
      burstsRef.current = [];
      creaturesRef.current = [];
      spawnTimersRef.current = {};
      levelTimerRef.current = 0;
      invulnRef.current = 0;
      oxygenRef.current = 1;
      shakeEnergyRef.current = 0;
      setEvasiveActive(false);
      setCoordPromptOpen(false);
      coordPromptActiveRef.current = false;
      // Reposition the ship when entering L9 so the player has
      // breathing room before the black hole's gravity dominates.
      // BH sits at (0.72, 0.5); start the ship far left + slightly
      // off-axis so there's pitch work to do, not just throttle.
      if (next === 9) {
        shipXRef.current = L9_START_SHIP_X;
        shipYRef.current = L9_START_SHIP_Y;
        bhClosestXRef.current = 1;
        l9SurvivedRef.current = 0;
        l9BonusRef.current = 0;
      }
      setLevelN(next);
      setPhase("play");
      beeps.play("chime");
    },
    [beeps],
  );

  // Finalise an L12 jump once the writer picks a branch in the modal.
  // `branch`: true = Locked, false = Unlocked, null = "use real L2".
  const confirmL12Branch = useCallback(
    (branch: null | boolean) => {
      // Credit the Elite line for whichever level we were on when
      // the writer opened the L12 branch picker, so the Mission
      // Replay still has that moment line.
      const leaving = levelNRef.current;
      if (leaving === 10 || leaving === 11) {
        applyEliteLevelEndBonus(leaving);
      }
      l12BranchOverrideRef.current = branch;
      setL12BranchModalOpen(false);
      spritesRef.current = [];
      burstsRef.current = [];
      creaturesRef.current = [];
      spawnTimersRef.current = {};
      levelTimerRef.current = 0;
      invulnRef.current = 0;
      oxygenRef.current = 1;
      shakeEnergyRef.current = 0;
      setEvasiveActive(false);
      setCoordPromptOpen(false);
      coordPromptActiveRef.current = false;
      setLevelN(12);
      setPhase("play");
      beeps.play("chime");
    },
    [beeps],
  );

  // --- Lock-success flourish ------------------------------------
  // Green "COORDS LOCKED" pulse shown briefly after the writer
  // confirms the L2 coord lock. Visible for `COORD_LOCK_FLASH_SEC`;
  // the game clock drives the opacity in render.
  const [coordLockFlash, setCoordLockFlash] = useState(false);
  const coordLockFlashStartRef = useRef(0);

  // --- Scripted-action helpers --------------------------------------
  const lockCoords = useCallback(() => {
    coordsLockedRef.current = true;
    coordPromptActiveRef.current = false;
    setCoordPromptOpen(false);
    beeps.play("chime");
    // Reward: a small score blip for finishing the drill correctly.
    scoreRef.current += 12;
    mgc.setHud({ score: Math.floor(scoreRef.current) });
    // Fire the on-screen flourish — cleared ~1.4s later by a
    // timeout so the SVG pulse clears itself without needing a
    // per-frame state check.
    coordLockFlashStartRef.current = elapsedRef.current;
    setCoordLockFlash(true);
    setTimeout(() => setCoordLockFlash(false), 1400);
    flashMechanicBanner("COORDS LOCKED");
  }, [beeps, mgc, flashMechanicBanner]);

  const dismissCoords = useCallback(() => {
    coordsLockedRef.current = false;
    coordPromptActiveRef.current = false;
    setCoordPromptOpen(false);
  }, []);

  // --- New HUD link -------------------------------------------------
  // The HUD's Lock Earth button calls the same lock as the old card.
  const lockCoordsRef = useRef(lockCoords);
  useEffect(() => {
    lockCoordsRef.current = lockCoords;
  }, [lockCoords]);
  useEffect(() => {
    if (!externalHud) return;
    resetTelemetry();
    const off = onAction((a) => {
      if (a === "lockEarth" && coordPromptActiveRef.current) {
        lockCoordsRef.current();
      }
    });
    // Readouts, five times a second (cheap; the HUD only re-renders
    // when a shown value changes).
    const id = setInterval(() => {
      const lvl = levelNRef.current;
      const lockOpen = coordPromptActiveRef.current;
      const secs = lockOpen
        ? Math.max(
            0,
            Math.ceil(
              COORD_WINDOW_SEC -
                (elapsedRef.current - coordPromptStartRef.current),
            ),
          )
        : Math.max(0, Math.ceil(LEVEL_DURATION - levelTimerRef.current));
      publishTelemetry({
        line: lockOpen
          ? "Lock Earth's coordinates"
          : (MISSION_LINES[lvl] ?? levelSpec(lvl).name),
        secs,
        urgent: lockOpen || secs <= 5,
        o2: Math.round(oxygenRef.current * 100) / 100,
        alt: Math.round(380 + (0.5 - shipYRef.current) * 120 + lvl * 18),
        lockOpen,
        progress:
          Math.round(Math.min(1, levelTimerRef.current / LEVEL_DURATION) * 50) /
          50,
      });
    }, 200);
    return () => {
      off();
      clearInterval(id);
    };
  }, [externalHud]);

  const triggerGameOver = useCallback(
    (msg: string) => {
      // Guard against re-entry — a late sprite collision landing on
      // the same frame we crossed the event horizon shouldn't
      // overwrite the recap.
      if (fatalMsgRef.current) return;
      fatalMsgRef.current = msg;
      // Starfield Finale — a successful L12 touchdown earns a short
      // cinematic star-trails window before the Mission Replay card
      // appears. Arm it here; the useEffect below will defer the
      // setGameOver call so the flourish gets stage time.
      const isTouchdown = msg === TOUCHDOWN;
      if (isTouchdown) {
        touchdownFlourishRef.current = TOUCHDOWN_FLOURISH_SEC;
        setTouchdownFlourish(TOUCHDOWN_FLOURISH_SEC);
        beeps.play("chime");
      } else {
        setGameOver(msg);
      }
      // Clear the L12 plasma veil so it can't cover the Mission
      // Replay card if the writer died during the sheath.
      l12PlasmaActiveRef.current = false;
      setL12PlasmaOn(false);
      // Clear the evasive card too, same reason — don't let any
      // mid-flight overlay sit on top of the Mission Replay card.
      setEvasiveActive(false);
      // Clear any flashing mechanic banner so it can't overlap the
      // Mission Replay recap card.
      if (mechanicBannerTimerRef.current) {
        clearTimeout(mechanicBannerTimerRef.current);
        mechanicBannerTimerRef.current = null;
      }
      setMechanicBanner(null);
      if (msg === MISSION_CLEARED) {
        beeps.play("chime");
      } else if (!isTouchdown) {
        beeps.play("warn");
      }
      hapticSelection();

      // Always read the freshest level from the ref — this callback
      // is captured by `step()` when `phase` flips to "play", so the
      // enclosed `levelN` prop would freeze at that moment.
      const curLevel = levelNRef.current;

      // Credit the elite end-of-level bonus for the level the
      // writer died on, so a mid-run death still shows the elite
      // moment line on the recap (we were only crediting it on
      // clean auto-advance before).
      if (curLevel === 10 || curLevel === 11 || curLevel === 12) {
        applyEliteLevelEndBonus(curLevel);
      }

      // Finalise the current level's score so the row isn't stale.
      const curStat = statsRef.current.get(curLevel);
      if (curStat) {
        curStat.score = Math.max(
          0,
          scoreRef.current - levelScoreStartRef.current,
        );
      }

      // Snapshot every level we touched, sorted ascending.
      const statsSnapshot = Array.from(statsRef.current.values())
        .map((s) => ({ ...s, score: Math.floor(s.score) }))
        .sort((a, b) => a.level - b.level);
      const finalScore = Math.floor(scoreRef.current);
      const maxLevel = statsSnapshot.length
        ? statsSnapshot[statsSnapshot.length - 1].level
        : curLevel;

      // Build the "best moments" list — up to 4 lines picked from
      // whatever actually happened in the run. Elite-tier moments
      // go first so a L10/L11/L12 run never loses its signature
      // line to the generic TOP LEVEL / INK / CREATURES rows.
      const moments: BestMoment[] = [];

      const l10Stat = statsRef.current.get(10) as
        | (LevelStat & {
            l10?: {
              dist: number;
              perfect: number;
              over: number;
              mult: number;
              bonus: number;
            };
          })
        | undefined;
      if (l10Stat?.l10) {
        const x = l10Stat.l10;
        moments.push({
          label: "LONG DARK",
          detail: `${x.perfect} dodged · ×${x.mult.toFixed(2)} · +${x.bonus}`,
        });
      }
      const l11Stat = statsRef.current.get(11) as
        | (LevelStat & {
            l11?: {
              silence: number;
              peak: number;
              result: string | null;
              bonus: number;
            };
          })
        | undefined;
      if (l11Stat?.l11) {
        const x = l11Stat.l11;
        const burn =
          x.result === "clean"
            ? "CLEAN"
            : x.result === "weak"
              ? "WEAK"
              : x.result === "late"
                ? "LATE"
                : "—";
        moments.push({
          label: "TAGON HIVE",
          detail: `${Math.floor(x.silence)}s silent · ${burn} burn · +${x.bonus}`,
        });
      }
      const l12Stat = statsRef.current.get(12) as
        | (LevelStat & {
            l12?: {
              accuracy: number;
              fuel: number;
              branch: boolean;
              scan: number;
              bonus: number;
            };
          })
        | undefined;
      if (l12Stat?.l12) {
        const x = l12Stat.l12;
        moments.push({
          label: x.branch ? "HOME COORDS · LOCKED" : "HOME COORDS · BLIND",
          detail: `${Math.round(x.accuracy * 100)}% corridor · ${Math.round(x.fuel * 100)}% fuel · +${x.bonus}`,
        });
      }

      const topLvl = statsSnapshot.reduce<LevelStat | null>(
        (acc, s) => (acc && acc.score >= s.score ? acc : s),
        null,
      );
      if (topLvl && topLvl.score > 0 && moments.length < 4) {
        moments.push({
          label: "TOP LEVEL",
          detail: `L${topLvl.level} · ${topLvl.score} pts`,
        });
      }
      const totalShaken = statsSnapshot.reduce(
        (n, s) => n + s.creaturesShaken,
        0,
      );
      if (totalShaken > 0 && moments.length < 4) {
        moments.push({
          label: "CREATURES SHAKEN",
          detail: `${totalShaken} wrangled`,
        });
      }
      const totalInk = statsSnapshot.reduce((n, s) => n + s.inkCollected, 0);
      if (totalInk > 0 && moments.length < 4) {
        moments.push({ label: "INK COLLECTED", detail: `${totalInk} wells` });
      }
      if (bhClosestXRef.current < 1 && moments.length < 4) {
        // Ship starts L9 at (L9_START_SHIP_X, L9_START_SHIP_Y);
        // horizon radius is L9_HORIZON_RADIUS. Normalise so
        // "100% into the well" means the ship actually crossed, 0%
        // means it never left its entry distance.
        const startDist = Math.hypot(
          BH_CENTER_NX - L9_START_SHIP_X,
          BH_CENTER_NY - L9_START_SHIP_Y,
        );
        const progress = clamp01(
          (startDist - bhClosestXRef.current) /
            Math.max(0.001, startDist - L9_HORIZON_RADIUS),
        );
        moments.push({
          label: "EVENT HORIZON",
          detail: `${Math.round(progress * 100)}% into the well`,
        });
      }
      if (l9BonusRef.current > 0 && moments.length < 4) {
        moments.push({
          label: "GRAVITY BONUS",
          detail: `+${Math.floor(l9BonusRef.current)} pts`,
        });
      }

      if (moments.length === 0) {
        moments.push({
          label: "BRIEF RUN",
          detail: "Try pushing deeper next time.",
        });
      }

      // Surface the recap immediately with `rank: null`, then fill
      // in the leaderboard slot once AsyncStorage answers. This way
      // the card never blocks on I/O.
      setRecap({
        stats: statsSnapshot,
        moments: moments.slice(0, 4),
        finalScore,
        maxLevel,
        rank: null,
      });
      recordRun({ score: finalScore, maxLevel, reason: msg })
        .then((rankInfo) => {
          setRecap((prev) =>
            prev
              ? {
                  ...prev,
                  rank: {
                    slot: rankInfo.slot,
                    isNewRecord: rankInfo.isNewRecord,
                    previousBest: rankInfo.previousBest?.score ?? null,
                  },
                }
              : prev,
          );
        })
        .catch(() => {
          // Storage failure is non-fatal; the card stays with rank
          // null and just doesn't show the leaderboard line.
        });
    },
    [beeps],
  );

  // --- Entrance hold ------------------------------------------------
  // The world stays frozen while the play screen's entrance (letter,
  // 3-2-1) is on screen. A mission that starts mid-game also gets a
  // short shield when control is handed over, so the first hazard
  // can't land before the writer has their thumbs on the controls.
  const entering = useEntranceActive();
  const enteringRef = useRef(entering);
  useEffect(() => {
    enteringRef.current = entering;
    if (!entering && firstLevel > 1) {
      invulnRef.current = Math.max(invulnRef.current, START_SHIELD_SEC);
    }
  }, [entering, firstLevel]);

  // --- Mission hand-off ---------------------------------------------
  // In mission mode the run's result goes to the play screen once the
  // recap is computed (and, for Mission 04, after the touchdown
  // flourish). Fired once per run.
  const missionReportedRef = useRef(false);
  useEffect(() => {
    if (!mission || !onMissionEnd || !gameOver || !recap) return;
    if (missionReportedRef.current) return;
    missionReportedRef.current = true;
    const cleared = gameOver === MISSION_CLEARED || gameOver === TOUCHDOWN;
    onMissionEnd({
      cleared,
      reason: gameOver,
      score: recap.finalScore,
      maxLevel: recap.maxLevel,
      ink: recap.stats.reduce((n, s) => n + s.inkCollected, 0),
      coordsLocked:
        recap.maxLevel >= 2 && mission.first <= 2
          ? coordsLockedRef.current
          : undefined,
    });
  }, [mission, onMissionEnd, gameOver, recap]);

  // --- Game loop ----------------------------------------------------
  useEffect(() => {
    let raf: number | null = null;
    let last = nowSeconds();
    const tick = () => {
      const t = nowSeconds();
      const dt = Math.min(0.05, Math.max(0, t - last));
      last = t;
      // Freeze the world (no physics, no scrolling, no spawning) when
      // the writer taps the PAUSE pill on the MGC console. The HUD +
      // SVG still render so the pause overlay sits on a static scene.
      // The L2 coord-lock prompt also freezes gameplay so the writer
      // can calmly read + tap LOCK IT without dodging simultaneously.
      const isPaused = ctrlRef.current?.paused === true;
      if (
        !fatalMsgRef.current &&
        phase === "play" &&
        !briefingPendingRef.current &&
        !l12BranchModalOpenRef.current &&
        // With the new HUD the lock is a button you press mid-flight,
        // so the world keeps moving and the 15 s window ticks down.
        (externalHud || !coordPromptOpenRef.current) &&
        !isPaused &&
        !enteringRef.current
      )
        step(dt);
      // Advance the touchdown-flourish clock regardless of pause
      // gates so the star-trails overlay animates smoothly.
      if (touchdownFlourishRef.current > 0) {
        touchdownFlourishRef.current = Math.max(
          0,
          touchdownFlourishRef.current - dt,
        );
      }
      setFrame((f) => (f + 1) & 0xffff);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      if (raf != null) cancelAnimationFrame(raf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, briefingPending]);

  function step(dt: number) {
    const base = ctrlRef.current;
    if (!base) return;
    // With the new HUD, pitch and bank come straight from the stick
    // every frame instead of through a React re-render.
    const c = externalHud ? { ...base, ...readStick() } : base;
    // Read the *current* level through the ref — the step closure
    // was captured when `phase` flipped to "play", so the enclosed
    // `levelN` prop would freeze at the value it had when gameplay
    // started (and never advance past L1). The ref is updated in
    // the useEffect tied to the `levelN` state.
    const levelN = levelNRef.current;
    elapsedRef.current += dt;
    if (crashRef.current) {
      tickCrash(dt);
      return;
    }
    levelTimerRef.current += dt;
    const spec = levelSpec(levelN);

    // --- Player-driven level change -------------------------------
    // The MGC console drives level via its +/- buttons. We mirror
    // `c.level` into `levelN` state, but ONLY when we observe a
    // genuinely NEW console value AND that value disagrees with the
    // level the game itself believes it is on. Updating
    // `lastConsoleLevelRef` even when `c.level === levelNRef.current`
    // is important so the ref catches up with our own
    // game-initiated level changes (orbit → L2, auto-advance, etc.)
    // without the next tick re-firing `setLevelN(c.level)`.
    {
      const c = ctrlRef.current;
      if (c && c.level !== lastConsoleLevelRef.current) {
        lastConsoleLevelRef.current = c.level;
        // Only sync into our own `levelN` state when this change is
        // genuinely player-initiated — i.e. the console emitted a
        // level that doesn't match what the game already tracks.
        // Otherwise we'd fight launch-tick's auto-advance and
        // thrash React's update queue (manifested as a "Maximum
        // update depth exceeded" crash at orbit on Hermes).
        if (c.level !== levelNRef.current) {
          setLevelN(c.level);
        }
      }
    }

    // --- Coord-lock countdown -------------------------------------
    // Only push a fresh state value when the DISPLAYED second changes
    // (we only render `Math.ceil(coordTimerLeft)`). Without this gate
    // the ref-float was updating React state at 60 Hz which, combined
    // with the setFrame + setLevelN scheduling, could push the
    // component past React's nested-update ceiling on Android/Hermes
    // and crash with "Maximum update depth exceeded."
    if (coordPromptActiveRef.current) {
      const left = Math.max(
        0,
        COORD_WINDOW_SEC - (elapsedRef.current - coordPromptStartRef.current),
      );
      const displayed = Math.ceil(left);
      if (displayed !== lastCoordDisplayedRef.current) {
        lastCoordDisplayedRef.current = displayed;
        setCoordTimerLeft(left);
      }
      if (left <= 0) dismissCoords();
    }

    // --- Throttle floor enforcement -------------------------------
    const floor = throttleFloor(levelN);
    let effectiveThrottle = c.throttle;
    if (c.throttle < floor - 0.01) {
      effectiveThrottle = floor;
      const now = elapsedRef.current;
      if (now - stuckRef.current.last > 0.9) {
        stuckRef.current.last = now;
        beeps.play("alert");
        setStuckFlash((v) => v + 1);
      }
    }

    // World speed from throttle + direction
    let worldDir = 1;
    if (c.direction === "neutral") worldDir = 0.3;
    if (c.direction === "reverse") worldDir = -1;
    // Per-level speed multiplier — each level climbs 10 %, so L12
    // runs ~2.1× the base pace of L1 at identical throttle. The
    // level's `startThrottle` floor already keeps slow play from
    // bottoming out at high levels, and sprite budgets scale too,
    // so the play field feels measurably faster per level.
    const levelSpeedMult = 1 + (levelNRef.current - 1) * 0.1;
    // Base scroll rate boosted to 0.95 (was 0.65) so the throttle
    // lever reads as a real accelerator — pushing full throttle
    // under forward now sends the viewport rushing visibly, which
    // was the writer's "no speedup feel" complaint.
    const worldSpeed = effectiveThrottle * 0.95 * worldDir * levelSpeedMult;
    scrollRef.current += worldSpeed * dt;

    // Pitch → vertical. LERP rate 20/s so the ship reaches ~95 %
    // of the target position within 150 ms. Writers reported a
    // perceptible lag between flicking pitch and the icon moving;
    // at this rate a short joystick nudge feels direct.
    if (externalHud) {
      // Flight model. The stick (pad or tilt) asks for a velocity;
      // thrusters accelerate the rocket toward it with a capped force,
      // so it has a little weight. Let go and the retro thrusters
      // brake it to a stop where it is. A response curve keeps small
      // inputs fine for threading gaps and full input fast for
      // dodging. Near the edges a soft cushion slows it instead of
      // a hard wall.
      let ix = c.bank;
      let iy = -c.pitch;
      const mag = Math.hypot(ix, iy);
      if (mag < FLY_DEAD) {
        ix = 0;
        iy = 0;
      } else {
        const m = Math.min(1, (mag - FLY_DEAD) / (1 - FLY_DEAD));
        const curved = Math.pow(m, FLY_CURVE) / mag;
        ix *= curved;
        iy *= curved;
      }
      const tvx = ix * FLY_MAX_X;
      const tvy = iy * FLY_MAX_Y;
      const steer = (v: number, target: number) => {
        // Braking (input released or reversing) is stronger than
        // speeding up, which is what makes a stop feel crisp.
        const braking = target === 0 || Math.sign(target) !== Math.sign(v);
        const rate = braking ? FLY_BRAKE : FLY_ACCEL;
        const dv = target - v;
        const maxStep = rate * dt;
        return v + clamp(-maxStep, dv, maxStep);
      };
      velXRef.current = steer(velXRef.current, tvx);
      velYRef.current = steer(velYRef.current, tvy);
      // Soft cushion at the edges of the flying box.
      const cushion = (pos: number, v: number, lo: number, hi: number) => {
        if (pos < lo + FLY_CUSHION && v < 0)
          return v * clamp01((pos - lo) / FLY_CUSHION);
        if (pos > hi - FLY_CUSHION && v > 0)
          return v * clamp01((hi - pos) / FLY_CUSHION);
        return v;
      };
      velXRef.current = cushion(shipXRef.current, velXRef.current, FLY_X_MIN, FLY_X_MAX);
      velYRef.current = cushion(shipYRef.current, velYRef.current, FLY_Y_MIN, FLY_Y_MAX);
      shipXRef.current = clamp(FLY_X_MIN, shipXRef.current + velXRef.current * dt, FLY_X_MAX);
      shipYRef.current = clamp(FLY_Y_MIN, shipYRef.current + velYRef.current * dt, FLY_Y_MAX);
      // Bank into sideways motion, like a real craft leaning on its
      // thrusters.
      const targetRot = (velXRef.current / FLY_MAX_X) * 22;
      shipRotRef.current += (targetRot - shipRotRef.current) * clamp01(dt * 10);
    } else {
      const targetY = 0.5 - c.pitch * 0.5;
      shipYRef.current += (targetY - shipYRef.current) * clamp01(dt * 20);

      // Bank → horizontal drift + visual rotation. Authority boost
      // + fast rotation LERP so sideways nudges dodge visibly.
      const bankDrift = c.bank * 1.4;
      shipXRef.current = clamp(0.1, shipXRef.current + bankDrift * dt, 0.9);
      const targetRot = c.bank * 28;
      shipRotRef.current += (targetRot - shipRotRef.current) * clamp01(dt * 18);
    }

    // --- L9 gravity --------------------------------------------
    if (spec.theme === "black-hole")
      tickBlackHoleGravity(dt, effectiveThrottle, floor);

    // Invuln cooldown
    if (invulnRef.current > 0)
      invulnRef.current = Math.max(0, invulnRef.current - dt);

    // Base per-level score
    scoreRef.current += spec.scoreRate * effectiveThrottle * dt;
    mgc.setHud({ score: Math.floor(scoreRef.current) });

    // --- Creature drill (L5 / L6) --------------------------------
    tickCreatureDrill(dt, c, levelN);

    // NOTE: a legacy L9 closest-approach tracker used to live here
    // and compared `shipXRef.current` against `bhClosestXRef.current`
    // — that mixed an X coordinate with a Euclidean distance and
    // corrupted the "EVENT HORIZON xx% into the well" best-moment
    // line. The proper distance-based tracking now lives inside the
    // black-hole block above (around line 729).

    // --- Quasar bursts (L7) --------------------------------------
    if (spec.theme === "quasar") tickQuasarBursts();

    // --- Per-level scripted ticks --------------------------------
    if (spec.theme === "long-dark") tickL10(dt, effectiveThrottle, c, levelN);
    if (spec.theme === "tagon-hive") tickL11(dt, effectiveThrottle, c, floor);
    if (spec.theme === "home-coords") tickL12(dt, effectiveThrottle, c, levelN);

    // --- Bursts update + cull --------------------------------
    const burstHits = updateBurstsAndCull(dt);

    // --- Spawn regular sprites -----------------------------------
    spawnRegularSprites(worldDir, effectiveThrottle, spec);

    // --- Collide + cull sprites ----------------------------------
    collideAndCullSprites(burstHits, levelN, dt);
    if (crashRef.current) return;
    cullBooms();

    // --- Rolling per-level score ----------------------------------
    updateRollingLevelScore(levelN);

    // --- Auto-advance ---------------------------------------------
    autoAdvanceLevel(levelN);
  }

  // ─────────────────────────────────────────────────────────── //
  // Stage-3 extracted frame helpers — the rest of the game loop //
  // broken out so step() reads as a pure orchestration layer.   //
  // All refs/setters are closed over from the component scope.  //
  // ─────────────────────────────────────────────────────────── //

  function tickBlackHoleGravity(
    dt: number,
    effectiveThrottle: number,
    floor: number,
  ) {
    const dx = BH_CENTER_NX - shipXRef.current;
    const dy = BH_CENTER_NY - shipYRef.current;
    // Softened squared distance (keeps pull finite near the core).
    const d2 = dx * dx + dy * dy + 0.05;
    const invD = 1 / Math.sqrt(d2);
    // Ramp the pull in over `BH_RAMP_SEC` seconds so the writer gets
    // a moment to read the field before being yanked. After ramp,
    // the pull magnitude is also capped so it can't exceed what a
    // full-throttle resist can beat.
    const l9Time = l9SurvivedRef.current;
    const ramp = clamp01(l9Time / BH_RAMP_SEC);
    const rawPull = (BH_GRAV_STRENGTH * ramp) / Math.max(d2, 0.02);
    const pullMag = Math.min(rawPull, BH_PULL_MAX);
    // Pull vector points from ship → BH center.
    const pullX = dx * invD * pullMag;
    const pullY = dy * invD * pullMag;
    // Resist points AWAY from BH. Only throttle ABOVE the level's
    // throttle floor contributes — otherwise passive players (sitting
    // at the floor) get free resist and never die.
    const throttleAboveFloor = clamp01(
      (effectiveThrottle - floor) / Math.max(0.001, 1 - floor),
    );
    const resistMag = throttleAboveFloor * BH_RESIST_STRENGTH;
    const resistX = -dx * invD * resistMag;
    const resistY = -dy * invD * resistMag;
    shipXRef.current = clamp(
      0.05,
      shipXRef.current + (pullX + resistX) * dt,
      0.95,
    );
    shipYRef.current = clamp(
      0.05,
      shipYRef.current + (pullY + resistY) * dt,
      0.95,
    );
    // Measure distance after the update for the fatal check +
    // closest-approach recap stat.
    const distFromBh = Math.hypot(
      BH_CENTER_NX - shipXRef.current,
      BH_CENTER_NY - shipYRef.current,
    );
    if (distFromBh < bhClosestXRef.current) {
      bhClosestXRef.current = distFromBh;
    }
    // Survival bonus accrues each tick we're alive on L9 (accrues
    // first so the final bonus isn't always 0 on near-instant ends).
    l9SurvivedRef.current += dt;
    const bonus = L9_BONUS_PER_SEC * effectiveThrottle * dt;
    l9BonusRef.current += bonus;
    scoreRef.current += bonus;
    if (distFromBh < L9_HORIZON_RADIUS) {
      crashShip("Crossed the event horizon.");
    }
  }

  function tickCreatureDrill(dt: number, c: MGCControlState, levelN: number) {
    if (creaturesRef.current.length > 0) {
      // Oxygen leaks faster per creature.
      const leak = OXYGEN_LEAK_PER_SEC * creaturesRef.current.length;
      oxygenRef.current = Math.max(0, oxygenRef.current - leak * dt);
      if (oxygenRef.current <= 0) {
        triggerGameOver("Oxygen depleted. Mission end.");
      }
      // Build shake-energy from control deltas.
      const dP = Math.abs(c.pitch - lastCtrlRef.current.pitch);
      const dB = Math.abs(c.bank - lastCtrlRef.current.bank);
      shakeEnergyRef.current = Math.max(
        0,
        shakeEnergyRef.current +
          (dP + dB) * SHAKE_GAIN -
          SHAKE_DECAY_PER_SEC * dt,
      );
      if (shakeEnergyRef.current >= shakeNeededRef.current) {
        // Shake the critter(s) loose.
        const shakenCount = creaturesRef.current.length;
        creaturesRef.current = [];
        shakeEnergyRef.current = 0;
        setEvasiveActive(false);
        beeps.play("chime");
        // Short recovery bonus + oxygen refill begins next frame.
        scoreRef.current += 20;
        mgc.setHud({ score: Math.floor(scoreRef.current) });
        const st = statsRef.current.get(levelN);
        if (st) st.creaturesShaken += shakenCount;
      }
    } else if (oxygenRef.current < 1) {
      // Auto-repair kicks in once no creatures remain.
      oxygenRef.current = Math.min(
        1,
        oxygenRef.current + OXYGEN_REFILL_PER_SEC * dt,
      );
    }

    // Oxygen incident tracking — a single incident is "O₂ dropped
    // below 50% then recovered above 70%", so two separate dips in
    // the same level count as two incidents.
    if (oxygenRef.current < 0.5 && o2IncidentArmedRef.current) {
      o2IncidentArmedRef.current = false;
      const st = statsRef.current.get(levelN);
      if (st) {
        st.o2Low = true;
        st.o2Incidents += 1;
      }
    } else if (oxygenRef.current > 0.7 && !o2IncidentArmedRef.current) {
      o2IncidentArmedRef.current = true;
    }

    // Closest approach to the black hole — surfaces as a best moment.
    // (moved into the gravity block; this stub remains for clarity.)

    lastCtrlRef.current = { pitch: c.pitch, bank: c.bank };
  }

  // ---- Impacts and the final crash -------------------------------
  function addBoom(x: number, y: number, big: boolean, tint: string) {
    boomsRef.current.push({
      id: nextSpriteIdRef.current++,
      x,
      y,
      born: elapsedRef.current,
      big,
      tint,
    });
  }
  function cullBooms() {
    const now = elapsedRef.current;
    if (boomsRef.current.length)
      boomsRef.current = boomsRef.current.filter(
        (b) => now - b.born < (b.big ? CRASH_SEC : 0.7),
      );
  }
  /** Knock the ship away from whatever hit it. */
  function knockBack(fromPxX: number, fromPxY: number) {
    const safe = sizeRef.current ?? { w: 1, h: 1 };
    const dx = shipXRef.current * safe.w - fromPxX;
    const dy = shipYRef.current * safe.h - fromPxY;
    const d = Math.max(1, Math.hypot(dx, dy));
    velXRef.current = (dx / d) * 0.9;
    velYRef.current = (dy / d) * 0.9;
    shipRotRef.current += (dx >= 0 ? 1 : -1) * 35;
  }
  /** The last life is gone: the ship blows up, the world drifts on
   *  for CRASH_SEC, then the result screen opens with `msg`. */
  function crashShip(msg: string) {
    if (crashRef.current || fatalMsgRef.current) return;
    const safe = sizeRef.current ?? { w: 1, h: 1 };
    const x = shipXRef.current * safe.w;
    const y = shipYRef.current * safe.h;
    crashRef.current = { at: elapsedRef.current, msg, x, y };
    livesRef.current = 0;
    mgc.setHud({ lives: 0 });
    lastHitAtRef.current = elapsedRef.current;
    addBoom(x, y, true, "#F97316");
    if (lifeLossTimerRef.current) clearTimeout(lifeLossTimerRef.current);
    setLifeLoss(null);
    setEvasiveActive(false);
    creaturesRef.current = [];
    beeps.play("warn");
    try {
      haptic("error");
    } catch {}
    setTimeout(() => {
      try {
        haptic("heavy");
      } catch {}
    }, 180);
  }
  function tickCrash(dt: number) {
    const cr = crashRef.current;
    if (!cr) return;
    // The world keeps sliding past the wreck, slowing down.
    const since = elapsedRef.current - cr.at;
    scrollRef.current += 0.35 * Math.max(0, 1 - since / CRASH_SEC) * dt;
    if (since >= CRASH_SEC) {
      cullBooms();
      triggerGameOver(cr.msg);
    }
  }

  function tickQuasarBursts() {
    // First volley waits for the level's opening breath.
    if (levelTimerRef.current < LEVEL_GRACE_SEC) return;
    if (elapsedRef.current >= quasarTimerRef.current) {
      // Spawn a cluster of projectiles from the upper-right glow.
      for (let i = 0; i < QUASAR_PROJECTILES_PER_BURST; i++) {
        const spread = (i - 1) * 0.12;
        burstsRef.current.push({
          id: nextSpriteIdRef.current++,
          x: 0.95,
          y: 0.08 + pseudo(nextSpriteIdRef.current * 7) * 0.15,
          vx: -(0.35 + pseudo(nextSpriteIdRef.current * 11) * 0.2),
          vy: 0.2 + spread + pseudo(nextSpriteIdRef.current * 13) * 0.1,
          born: elapsedRef.current,
        });
      }
      beeps.play("warn");
      quasarTimerRef.current = elapsedRef.current + QUASAR_BURST_EVERY;
    }
  }

  function updateBurstsAndCull(dt: number): number {
    const safe = sizeRef.current ?? { w: 1, h: 1 };
    const shipPxX = shipXRef.current * safe.w;
    const shipPxY = shipYRef.current * safe.h;
    const nextBursts: Burst[] = [];
    let burstHits = 0;
    for (const b of burstsRef.current) {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.x < -0.1 || b.y > 1.1 || elapsedRef.current - b.born > 6) continue;
      const bx = b.x * safe.w;
      const by = b.y * safe.h;
      const dx = bx - shipPxX;
      const dy = by - shipPxY;
      if (dx * dx + dy * dy < (SHIP_HIT_R + 7) * (SHIP_HIT_R + 7)) {
        if (invulnRef.current <= 0) {
          burstHits += 1;
          invulnRef.current = INVULN_SECONDS;
          addBoom(bx, by, false, "#FDE68A");
          knockBack(bx, by);
          if (livesRef.current > 1) triggerLifeLoss("QUASAR BURST");
          continue;
        }
      }
      nextBursts.push(b);
    }
    burstsRef.current = nextBursts;
    return burstHits;
  }

  // Step-local values are passed in: these helpers live outside
  // step(), so they cannot see its locals.
  function spawnRegularSprites(
    worldDir: number,
    effectiveThrottle: number,
    spec: ReturnType<typeof levelSpec>,
  ) {
    if (worldDir > 0 && effectiveThrottle > 0.05 && spec.sprites) {
      // GIANT sprites — these fill the viewport so the writer can
      // actually see what they're dodging: big rocks 130–180 px,
      // small rocks 65–90 px, satellites 75–105 px, debris 48–68 px.
      // Collision radii follow sp.size automatically.
      // Hazard sprite sizes reduced so no obstacle at peak scale
      // exceeds ~1/3 of the viewport height. With the perspective
      // render multiplier capped at 1.3, these mins/maxes keep
      // every asteroid / debris at <= ~110 px on a 390 px tall
      // viewport, leaving room on either side for the ship to
      // weave through.
      maybeSpawn("inkwell", spec.sprites.inkwell, 10, "ink", 18);
      maybeSpawn("asteroidLarge", spec.sprites.asteroidLarge, 65, "rock-l", 85);
      maybeSpawn("asteroidSmall", spec.sprites.asteroidSmall, 32, "rock-s", 46);
      maybeSpawn("satellite", spec.sprites.satellite, 42, "sat", 58);
      maybeSpawn("debris", spec.sprites.debris, 28, "debris", 40);
    }
  }

  function collideAndCullSprites(
    burstHits: number,
    levelN: number,
    dt: number,
  ) {
    const safe = sizeRef.current ?? { w: 1, h: 1 };
    const shipPxX = shipXRef.current * safe.w;
    const shipPxY = shipYRef.current * safe.h;
    const nextSprites: Sprite[] = [];
    let hudScoreDelta = 0;
    let hudLivesDelta = -burstHits;

    for (const sp of spritesRef.current) {
      if (sp.kind === "sat") sp.y += sp.satVy * dt;
      const screenNx = sp.wx - scrollRef.current;
      // Perspective mapping: things far ahead (screenNx near 1.6
      // at spawn) read as small specks near the horizon line; as
      // the ship closes the gap (screenNx → 0) they rush downward
      // and swell to full size. Matches the render path below so
      // collision radii line up with what the writer actually sees.
      const depth = Math.max(0, 1 - screenNx); // 0 far → 1 at ship, >1 past
      const perspY = Math.pow(Math.max(0, depth), 1.9); // non-linear rush
      const sx = sp.y * safe.w;
      const sy = perspY * safe.h;
      // Scale from a tiny speck at spawn up to full sp.size at the
      // ship, with a touch of over-shoot for sprites that drift
      // past so they look like they whooshed by.
      const scale = 0.12 + Math.min(1.3, depth * 1.25);
      if (sy < -60 || sy > safe.h + 60 || sp.y < -0.1 || sp.y > 1.1) continue;
      if (elapsedRef.current - sp.born > 14) continue;

      // Danger ping — the first time a hazard enters the visible
      // viewport fire a soft alert so the writer gets an audio
      // heads-up a beat before their eye catches the silhouette.
      // Inkwells are score pickups, not hazards; skip them.
      if (!sp.pinged && sp.kind !== "ink" && screenNx < 1.0 && screenNx > 0.6) {
        sp.pinged = true;
        beeps.play("alert");
      }

      const dx = sx - shipPxX;
      const dy = sy - shipPxY;
      const d2 = dx * dx + dy * dy;
      const onScreenR = sp.size * scale;
      // Ink is a pickup, so it stays generous; hazards use a tighter
      // radius per shape (see HIT_SHARE).
      const hitR =
        sp.kind === "ink"
          ? SHIP_RADIUS + onScreenR + 4
          : SHIP_HIT_R + onScreenR * (HIT_SHARE[sp.kind] ?? 0.7);
      if (d2 < hitR * hitR) {
        if (sp.kind === "ink") {
          hudScoreDelta += 1;
          continue;
        }
        if (invulnRef.current <= 0) {
          hudLivesDelta -= 1;
          invulnRef.current = INVULN_SECONDS;
          // The hazard bursts on the hull and the ship is knocked
          // clear of it.
          addBoom(
            sx,
            sy,
            false,
            sp.kind === "sat" ? "#93C5FD" : sp.kind === "debris" ? "#CBD5E1" : "#FDBA74",
          );
          knockBack(sx, sy);
          if (livesRef.current + hudLivesDelta > 0) triggerLifeLoss(
            sp.kind === "rock-l"
              ? "LARGE ASTEROID"
              : sp.kind === "rock-s"
                ? "ASTEROID"
                : sp.kind === "sat"
                  ? "SATELLITE"
                  : "SPACE DEBRIS",
          );
          continue;
        }
      }
      nextSprites.push(sp);
    }
    spritesRef.current = nextSprites;

    if (hudScoreDelta !== 0 || hudLivesDelta !== 0) {
      scoreRef.current += hudScoreDelta;
      livesRef.current = Math.max(0, livesRef.current + hudLivesDelta);
      // Every INK_PER_REPAIR ink drops patch one hull point.
      if (hudScoreDelta > 0 && livesRef.current > 0) {
        inkSinceRepairRef.current += hudScoreDelta;
        if (inkSinceRepairRef.current >= INK_PER_REPAIR) {
          inkSinceRepairRef.current = 0;
          if (livesRef.current < MAX_LIVES) {
            livesRef.current += 1;
            repairAtRef.current = elapsedRef.current;
            beeps.play("chime");
            try {
              haptic("success");
            } catch {}
          } else {
            scoreRef.current += 10;
          }
        }
      }
      if (hudLivesDelta < 0) beeps.play("warn");
      if (hudScoreDelta > 0) beeps.play("chime");
      mgc.setHud({
        score: Math.floor(scoreRef.current),
        lives: livesRef.current,
      });
      // Credit per-level counters so the mission replay card shows
      // accurate ink/lives numbers.
      const statHit = statsRef.current.get(levelN);
      if (statHit) {
        if (hudScoreDelta > 0) statHit.inkCollected += hudScoreDelta;
        if (hudLivesDelta < 0) statHit.livesLost += -hudLivesDelta;
      }
      if (livesRef.current <= 0) {
        crashShip("Hull breach — mission end.");
      }
    }
  }

  function updateRollingLevelScore(levelN: number) {
    // Keeps `stat.score` up-to-date each tick so if we end the run
    // mid-level the recap still shows the real value we accrued
    // inside that level (not just the levels we finished cleanly).
    const rollingStat = statsRef.current.get(levelN);
    if (rollingStat) {
      rollingStat.score = Math.max(
        0,
        scoreRef.current - levelScoreStartRef.current,
      );
    }
  }

  function autoAdvanceLevel(levelN: number) {
    // Hold the player on L5/L6/L11/L12 until creatures are gone so
    // the drill plays out before we skip forward.
    const stuckOnCreature =
      (levelN === 5 || levelN === 6 || levelN === 11 || levelN === 12) &&
      creaturesRef.current.length > 0;
    // Mission mode: surviving the mission's last level ends the run as
    // a clear. Mission 04 ends on Level 12's own touchdown below.
    if (
      mission &&
      mission.last < LEVELS.length &&
      levelN >= mission.last &&
      !stuckOnCreature &&
      levelTimerRef.current >= LEVEL_DURATION &&
      !fatalMsgRef.current
    ) {
      triggerGameOver(MISSION_CLEARED);
      return;
    }
    if (
      !stuckOnCreature &&
      levelTimerRef.current >= LEVEL_DURATION &&
      levelN < LEVELS.length
    ) {
      // Elite end-of-level bonuses — applied once, on the tick we
      // decide to advance. See the recap moments block for how they
      // surface on the Mission Replay card.
      applyEliteLevelEndBonus(levelN);
      levelTimerRef.current = 0;
      spritesRef.current = [];
      burstsRef.current = [];
      setLevelN((l) => Math.min(LEVELS.length, l + 1));
      beeps.play("chime");
    }
    // L12 is the last level — when the timer runs out and we're
    // still alive, the mission is a success. Trigger the game-over
    // path with a win-flavoured message so the recap still fires.
    if (
      levelN === 12 &&
      levelTimerRef.current >= LEVEL_DURATION &&
      creaturesRef.current.length === 0 &&
      !fatalMsgRef.current
    ) {
      applyEliteLevelEndBonus(12);
      triggerGameOver(TOUCHDOWN);
    }
  }

  // ─────────────────────────────────────────────────────────────── //
  // Per-level scripted-mechanic ticks — extracted from step() to     //
  // keep the game loop focused on universal physics. Each tick runs  //
  // only when its level's theme is active. All refs/setters/haptics  //
  // are closed over from the component scope; the caller passes just //
  // the per-frame locals that step() has already computed.           //
  // ─────────────────────────────────────────────────────────────── //

  // L10 "The Long Dark" — audio-only micrometeorite swarms
  function tickL10(
    dt: number,
    effectiveThrottle: number,
    c: MGCControlState,
    levelN: number,
  ) {
    // Accumulate distance (used for the end-of-level score). This
    // is the raw metric the recap bonus multiplies against the
    // no-overcorrect multiplier.
    l10DistanceRef.current += effectiveThrottle * dt;

    const sw = l10SwarmRef.current;
    // Schedule the next swarm when we're idle.
    if (!sw.active && elapsedRef.current >= l10NextSwarmAtRef.current) {
      const seed = nextSpriteIdRef.current++;
      const dir: 1 | -1 = pseudo(seed * 19) > 0.5 ? 1 : -1;
      sw.active = true;
      sw.firedAt = elapsedRef.current;
      sw.dir = dir;
      sw.resolved = false;
      sw.outcome = null;
      l10BestBankRef.current = 0;
      l10SwarmActiveRef.current = true;
      setL10SwarmDir(dir);
      setL10SwarmFlash((v) => v + 1);
      beeps.play("warn");
    }

    // Resolve the swarm when the telegraph window expires.
    if (sw.active && !sw.resolved) {
      const sinceFire = elapsedRef.current - sw.firedAt;
      l10BestBankRef.current = Math.max(l10BestBankRef.current, c.bank * sw.dir);
      if (sinceFire >= L10_TELEGRAPH_SEC) {
        sw.resolved = true;
        // Correct dodge: bank sign is OPPOSITE the incoming side.
        // dir=+1 means swarm from the LEFT → bank must be POSITIVE
        // (right) to dodge. Magnitude ≥ 0.35 counts as committed.
        const b = c.bank;
        const correct = l10BestBankRef.current >= 0.3;
        // Overcorrect: bank hard in the WRONG direction, or far
        // past 0.75 in either direction (writer panicked and jammed).
        const overcorrect =
          (Math.sign(b) === -sw.dir && Math.abs(b) >= 0.5) ||
          Math.abs(b) >= 0.85;
        if (correct) {
          sw.outcome = "dodged";
          l10DodgedRef.current += 1;
          // Perfect dodge pays a small bonus the recap aggregates.
          scoreRef.current += 6;
          beeps.play("chime");
        } else {
          // Took the hit. Yank the ship visually, cost a life.
          sw.outcome = "miss";
          l10HitRef.current += 1;
          shipXRef.current = clamp(
            0.08,
            shipXRef.current + sw.dir * L10_SWARM_DISPLACE,
            0.92,
          );
          if (invulnRef.current <= 0) {
            livesRef.current = Math.max(
              0,
              livesRef.current - L10_SWARM_LIFE_COST,
            );
            invulnRef.current = INVULN_SECONDS;
            beeps.play("warn");
            mgc.setHud({ lives: livesRef.current });
            if (livesRef.current > 0) triggerLifeLoss("MICROMETEORITE");
            const st = statsRef.current.get(levelN);
            if (st) st.livesLost += L10_SWARM_LIFE_COST;
            if (livesRef.current <= 0) {
              crashShip("Hull shredded in the dark.");
            }
          }
        }
        if (overcorrect) l10OvercorrectsRef.current += 1;
      }
    }

    // Close the swarm 0.35s after it resolves so the red flash
    // overlay has a visible tail.
    if (
      sw.active &&
      sw.resolved &&
      elapsedRef.current - sw.firedAt > L10_TELEGRAPH_SEC + 0.35
    ) {
      sw.active = false;
      l10SwarmActiveRef.current = false;
      l10NextSwarmAtRef.current =
        elapsedRef.current +
        L10_SWARM_EVERY_MIN +
        pseudo(elapsedRef.current * 7) *
          (L10_SWARM_EVERY_MAX - L10_SWARM_EVERY_MIN);
    }
  }

  // L11 "The Tagon Hive" — heat / wake / slingshot
  function tickL11(
    dt: number,
    effectiveThrottle: number,
    c: MGCControlState,
    floor: number,
  ) {
    // Heat accumulates when the writer burns above the floor.
    // Coasting at or below the floor bleeds heat away.
    const aboveFloor = Math.max(0, effectiveThrottle - floor);
    if (aboveFloor > 0.01) {
      heatRef.current = Math.min(
        1,
        heatRef.current + L11_HEAT_GAIN_K * aboveFloor * dt,
      );
    } else {
      heatRef.current = Math.max(0, heatRef.current - L11_HEAT_IDLE_DECAY * dt);
      // Silence seconds count only when the player is actually
      // staying quiet (throttle at the floor AND heat is calm).
      if (heatRef.current < L11_HEAT_ALERT) {
        l11SilenceSecondsRef.current += dt;
      }
    }

    // Wake the cluster when heat crosses the threshold.
    if (heatRef.current >= L11_HEAT_WAKE && l11WokeAtRef.current === null) {
      l11WokeAtRef.current = elapsedRef.current;
      l11NextDrillAtRef.current = elapsedRef.current + 0.6;
      beeps.play("warn");
      flashMechanicBanner("CLUSTER AWAKE");
    }

    // If woken, drop drill-tagons on the canopy periodically. They
    // leech lives like a mini L5/L6 drill, but shake-off is handled
    // by the existing creature code (we're borrowing that system).
    if (l11WokeAtRef.current !== null) {
      const sinceWake = elapsedRef.current - l11WokeAtRef.current;
      const stillAngry =
        sinceWake < L11_WAKE_LINGER || heatRef.current >= L11_HEAT_ALERT;
      if (
        stillAngry &&
        creaturesRef.current.length === 0 &&
        elapsedRef.current >= l11NextDrillAtRef.current
      ) {
        const side: "left" | "right" | "top" =
          pseudo(elapsedRef.current * 3) > 0.5 ? "left" : "right";
        creaturesRef.current = [
          { id: nextSpriteIdRef.current++, side, born: elapsedRef.current },
        ];
        shakeEnergyRef.current = 0;
        shakeNeededRef.current = SHAKE_THRESHOLD_L5;
        setEvasiveActive(true);
        beeps.play("warn");
        l11NextDrillAtRef.current = elapsedRef.current + L11_WAKE_DROP_EVERY;
      }
      // Once heat drops back below the alert line AND the linger
      // window has fully expired, the cluster goes dormant again.
      if (!stillAngry && heatRef.current < L11_HEAT_ALERT * 0.6) {
        l11WokeAtRef.current = null;
      }
    }

    // Slingshot window — opens once per level, late enough that
    // the player's been coasting for a while. Driven by
    // levelTimerRef so the window still opens cleanly when the
    // writer reaches L11 well after liftoff (elapsedRef would
    // already have blown past 14 by then).
    const slingshotOpen =
      levelTimerRef.current >= L11_SLINGSHOT_AT &&
      levelTimerRef.current < L11_SLINGSHOT_AT + L11_SLINGSHOT_WINDOW + 10 &&
      l11SlingshotResultRef.current === null;
    if (slingshotOpen) {
      if (
        l11SlingshotStartRef.current === null &&
        levelTimerRef.current >= L11_SLINGSHOT_AT
      ) {
        l11SlingshotStartRef.current = elapsedRef.current;
        beeps.play("alert");
        flashMechanicBanner("SLINGSHOT · BURN NOW");
      }
      if (l11SlingshotStartRef.current !== null) {
        const since = elapsedRef.current - l11SlingshotStartRef.current;
        if (c.throttle > l11SlingshotPeakRef.current) {
          l11SlingshotPeakRef.current = c.throttle;
        }
        if (since >= L11_SLINGSHOT_WINDOW) {
          // Grade the burn.
          const peak = l11SlingshotPeakRef.current;
          if (peak >= L11_SLINGSHOT_TARGET) {
            l11SlingshotResultRef.current = "clean";
            scoreRef.current +=
              60 + Math.floor((peak - L11_SLINGSHOT_TARGET) * 200);
            beeps.play("chime");
            flashMechanicBanner("CLEAN BURN");
          } else if (peak >= 0.65) {
            l11SlingshotResultRef.current = "weak";
            scoreRef.current += 18;
            flashMechanicBanner("WEAK BURN");
          } else {
            l11SlingshotResultRef.current = "late";
            flashMechanicBanner("MISSED THE WINDOW");
          }
        }
      }
    }
  }

  // L12 "Home Coordinates" — corridor / plasma / scan
  function tickL12(
    dt: number,
    effectiveThrottle: number,
    c: MGCControlState,
    levelN: number,
  ) {
    const branch = l12BranchActiveRef.current === true;
    // Fuel burns proportional to effective throttle — running the
    // corridor efficiently preserves the end bonus.
    l12FuelRef.current = Math.max(
      0,
      l12FuelRef.current -
        L12_FUEL_BURN_PER_SEC * (0.5 + effectiveThrottle) * dt,
    );
    if (l12FuelRef.current <= 0) {
      triggerGameOver("Fuel exhausted on re-entry.");
    }

    // Corridor target drifts slowly up and down. Unlocked branch
    // drifts a little faster, so the writer has to fight harder —
    // not twice as fast (that was unplayable in testing), just
    // enough to feel noticeably off.
    const driftHz = branch
      ? L12_CORRIDOR_DRIFT_HZ
      : L12_CORRIDOR_DRIFT_HZ * 1.3;
    l12CorridorYRef.current =
      0.5 + Math.sin(elapsedRef.current * driftHz * Math.PI * 2) * 0.22;

    // Accuracy tick: 1 when centered, fades to 0 outside the
    // corridor half-width.
    const halfW = branch
      ? L12_CORRIDOR_WIDTH_LOCKED
      : L12_CORRIDOR_WIDTH_UNLOCKED;
    const offset = Math.abs(shipYRef.current - l12CorridorYRef.current);
    const insideness = Math.max(0, 1 - offset / halfW);
    l12AccuracySumRef.current += insideness * dt;
    l12AccuracyTicksRef.current += dt;
    // Punish being sustainedly outside the corridor — track
    // out-of-corridor time and only bleed a life once we've
    // spent 1.5s drifted all the way out, instead of every
    // single tick below the threshold (which was killing writers
    // in 3s).
    if (insideness <= 0) {
      l12OutOfCorridorRef.current += dt;
      if (l12OutOfCorridorRef.current > 1.5 && invulnRef.current <= 0) {
        l12OutOfCorridorRef.current = 0;
        livesRef.current = Math.max(0, livesRef.current - 1);
        invulnRef.current = INVULN_SECONDS;
        beeps.play("warn");
        mgc.setHud({ lives: livesRef.current });
        if (livesRef.current > 0) triggerLifeLoss("OFF CORRIDOR");
        const st = statsRef.current.get(levelN);
        if (st) st.livesLost += 1;
        if (livesRef.current <= 0) {
          crashShip("Lost the corridor during re-entry.");
        }
      }
    } else {
      // Decay the out-of-corridor timer when we return inside so
      // repeated small excursions don't accumulate into an
      // undeserved life loss.
      l12OutOfCorridorRef.current = Math.max(
        0,
        l12OutOfCorridorRef.current - dt * 2,
      );
    }

    // Unlocked branch only: scan for the continent silhouette.
    // Writer must hold ship X near a moving target zone — simulates
    // reading the land mass below. Finishing the scan unlocks a
    // modest end bonus.
    if (!branch) {
      l12ScanTargetTimerRef.current -= dt;
      if (l12ScanTargetTimerRef.current <= 0) {
        l12ScanTargetRef.current = 0.2 + pseudo(elapsedRef.current * 11) * 0.6;
        l12ScanTargetTimerRef.current =
          2.2 + pseudo(elapsedRef.current * 13) * 1.5;
      }
      const scanOffset = Math.abs(shipXRef.current - l12ScanTargetRef.current);
      if (scanOffset < L12_SCAN_TARGET_WINDOW) {
        l12ScanProgressRef.current = Math.min(
          L12_SCAN_NEEDED,
          l12ScanProgressRef.current + dt * 0.35,
        );
      }
    }

    // Plasma sheath: once at L12_PLASMA_AT seconds into the level,
    // occlude the HUD and drop a single tagon on the canopy. Writer
    // has to shake it off on feel alone. Fire-once latched so a
    // shaken-off tagon doesn't retrigger a brand-new plasma loop.
    if (
      !l12PlasmaActiveRef.current &&
      !l12PlasmaFiredRef.current &&
      levelTimerRef.current >= L12_PLASMA_AT &&
      l12TagonBoardedAtRef.current === null
    ) {
      l12PlasmaFiredRef.current = true;
      l12PlasmaActiveRef.current = true;
      l12PlasmaStartedAtRef.current = elapsedRef.current;
      l12TagonBoardedAtRef.current = elapsedRef.current;
      setL12PlasmaOn(true);
      setEvasiveActive(true);
      creaturesRef.current = [
        {
          id: nextSpriteIdRef.current++,
          side: "top",
          born: elapsedRef.current,
        },
      ];
      shakeEnergyRef.current = 0;
      shakeNeededRef.current = L12_SHAKE_THRESHOLD;
      // Note: creature drill damage is handled by the generic
      // block above; we just skip evasiveActive to hide the HUD.
      beeps.play("warn");
      flashMechanicBanner("PLASMA SHEATH");
    }
    // End plasma sheath after duration.
    if (
      l12PlasmaActiveRef.current &&
      elapsedRef.current - l12PlasmaStartedAtRef.current > L12_PLASMA_DURATION
    ) {
      l12PlasmaActiveRef.current = false;
      setL12PlasmaOn(false);
    }
    // If the tagon is still clinging past the shake window, cost
    // a life and force it off so the run can end naturally.
    if (
      l12TagonBoardedAtRef.current !== null &&
      creaturesRef.current.length > 0 &&
      elapsedRef.current - l12TagonBoardedAtRef.current > L12_SHAKE_WINDOW
    ) {
      creaturesRef.current = [];
      setEvasiveActive(false);
      if (invulnRef.current <= 0) {
        livesRef.current = Math.max(0, livesRef.current - 1);
        invulnRef.current = INVULN_SECONDS;
        beeps.play("warn");
        if (livesRef.current <= 0) {
          crashShip("Couldn't shake the plasma rider.");
        }
      }
    }
    // If the creature is gone (player shook it loose), clear the
    // boarded marker so the shake banner closes cleanly.
    if (
      l12TagonBoardedAtRef.current !== null &&
      creaturesRef.current.length === 0
    ) {
      // Credit the writer: successful L12 shake adds to stats.
      const st = statsRef.current.get(levelN);
      if (st) st.creaturesShaken += 1;
      l12TagonBoardedAtRef.current = null;
    }
  }

  // Applies the L10/L11/L12 end-of-level bonuses described in the
  // brief. Called when the level auto-advances OR when L12 ends the
  // mission successfully. Also stashes the breakdown on the stat row
  // so the recap moments can read it.
  function applyEliteLevelEndBonus(lvl: number) {
    // Idempotent per-level — see eliteBonusAppliedRef.
    if (eliteBonusAppliedRef.current.has(lvl)) return;
    eliteBonusAppliedRef.current.add(lvl);
    const st = statsRef.current.get(lvl);
    if (lvl === 10) {
      // Distance + no-overcorrect multiplier.
      const dist = l10DistanceRef.current;
      const perfect = l10DodgedRef.current;
      const over = l10OvercorrectsRef.current;
      const mult = Math.max(0.4, 1 + perfect * 0.12 - over * 0.18);
      const bonus = Math.floor(dist * 14 * mult);
      scoreRef.current += bonus;
      if (st) {
        st.score += bonus;
        (
          st as LevelStat & {
            l10?: {
              dist: number;
              perfect: number;
              over: number;
              mult: number;
              bonus: number;
            };
          }
        ).l10 = { dist, perfect, over, mult, bonus };
      }
    }
    if (lvl === 11) {
      // Silence seconds + slingshot exit speed.
      const silence = l11SilenceSecondsRef.current;
      const peak = l11SlingshotPeakRef.current;
      const silBonus = Math.floor(silence * 5);
      const slingBonus = Math.floor(peak * 70);
      const bonus = silBonus + slingBonus;
      scoreRef.current += bonus;
      if (st) {
        st.score += bonus;
        (
          st as LevelStat & {
            l11?: {
              silence: number;
              peak: number;
              result: string | null;
              bonus: number;
            };
          }
        ).l11 = { silence, peak, result: l11SlingshotResultRef.current, bonus };
      }
    }
    if (lvl === 12) {
      // Corridor accuracy × fuel × L2-lock bonus. Scan progress
      // (unlocked branch only) gives a small side bonus for reading
      // the continent silhouette.
      const accuracy =
        l12AccuracyTicksRef.current > 0
          ? l12AccuracySumRef.current / l12AccuracyTicksRef.current
          : 0;
      const fuel = l12FuelRef.current;
      const branch = l12BranchActiveRef.current === true;
      const lockMult = branch ? 1.5 : 1.0;
      const base = Math.floor(accuracy * fuel * lockMult * 220);
      const scanBonus = !branch
        ? Math.floor(l12ScanProgressRef.current * 40)
        : 0;
      const bonus = base + scanBonus;
      scoreRef.current += bonus;
      if (st) {
        st.score += bonus;
        (
          st as LevelStat & {
            l12?: {
              accuracy: number;
              fuel: number;
              branch: boolean;
              scan: number;
              bonus: number;
            };
          }
        ).l12 = {
          accuracy,
          fuel,
          branch,
          scan: l12ScanProgressRef.current,
          bonus,
        };
      }
    }
    mgc.setHud({ score: Math.floor(scoreRef.current) });
  }

  function maybeSpawn(
    bucket: string,
    rate: number | undefined,
    sizeMin: number,
    kind: Sprite["kind"],
    sizeMax: number,
  ) {
    if (!rate) return;
    if (kind !== "ink" && levelTimerRef.current < LEVEL_GRACE_SEC) return;
    const now = elapsedRef.current;
    const last = spawnTimersRef.current[bucket] ?? 0;
    // Density ramps ~6% per level beyond L1. It was 12%, which made
    // L8's wreckage field ~4.4 hazards a second inside the narrow lane
    // the new HUD leaves the ship (x 0.24-0.78): even a perfect
    // auto-pilot could not get through it.
    const densityMult = 1 + (levelNRef.current - 1) * 0.06;
    if (now - last < 1 / (rate * densityMult)) return;
    spawnTimersRef.current[bucket] = now;
    const id = nextSpriteIdRef.current++;
    const primaryY = 0.12 + pseudo(id * 31 + bucket.length) * 0.76;
    spritesRef.current.push({
      id,
      // Spawn farther ahead so writers get a longer runway to see
      // the obstacle grow before it closes on the ship. The old 1.1
      // placed sprites barely above the viewport; 1.6 gives ~45% of
      // the screen as "approach" room before the thing even enters
      // the visible band.
      wx: scrollRef.current + 1.6,
      y: primaryY,
      born: now,
      kind,
      size: sizeMin + pseudo(id * 53) * (sizeMax - sizeMin),
      rot: pseudo(id * 17) * 360,
      satVy: kind === "sat" ? (pseudo(id * 97) - 0.5) * 0.08 : 0,
    });
    // Large asteroids are paired with a small escort in a distant
    // lane. This guarantees a navigable gap: the writer sees two
    // smaller silhouettes with clear sky between them instead of
    // one monolithic wall, which was the "wall of rock" complaint.
    if (kind === "rock-l") {
      // Pick a lane >=0.4 away from the primary, wrapping around.
      // Multiplying by 0.4 and offsetting past the primary keeps
      // the escort visually separated regardless of where the
      // large rock landed.
      const escortId = nextSpriteIdRef.current++;
      const escortY =
        primaryY > 0.5
          ? Math.max(0.12, primaryY - 0.4)
          : Math.min(0.88, primaryY + 0.4);
      spritesRef.current.push({
        id: escortId,
        wx: scrollRef.current + 1.6,
        y: escortY,
        born: now,
        kind: "rock-s",
        size: 30 + pseudo(escortId * 53) * 14, // 30-44 px
        rot: pseudo(escortId * 17) * 360,
        satVy: 0,
      });
    }
  }

  // ----------------------------------------------------------------- //
  // Render                                                            //
  // ----------------------------------------------------------------- //
  if (!size) {
    return (
      <View
        style={styles.root}
        onLayout={onLayout}
        testID="space-game-surface"
      />
    );
  }

  const W = size.w;
  const H = size.h;
  const spec = levelSpec(levelN);
  const ctrl = ctrlRef.current;
  const effectiveThrottle = ctrl
    ? Math.max(throttleFloor(levelN), ctrl.throttle)
    : 0;
  const shipX = shipXRef.current * W;
  const shipY = shipYRef.current * H;
  const scrollX = scrollRef.current;
  const invuln = invulnRef.current > 0;
  const launchZoom =
    phase === "launch" ? 1 + launchProgressRef.current * 1.1 : 1;
  const shipOpacity = invuln
    ? Math.floor(elapsedRef.current * 10) % 2 === 0
      ? 0.4
      : 1
    : 1;

  // --- Rumble envelope ---------------------------------------------
  // Launch (first 2s): full amplitude, then decays to zero by t=4.5s.
  // L7 bursts: small per-frame rumble for 0.4s after each burst.
  // Hatch unlatch: a one-shot *hard* kick (2.2× amp) that decays over
  // 0.5s starting when ascent crosses HATCH_OPEN_START (0.38). Reads
  // as the cockpit frame "popping" against the shaft walls as the
  // doors slam open above.
  let rumbleAmp = 0;
  if (phase === "launch") {
    const t = launchProgressRef.current * 5; // seconds since ignition
    if (t < RUMBLE_FULL) rumbleAmp = RUMBLE_AMP_PX;
    else if (t < RUMBLE_TOTAL) {
      rumbleAmp =
        RUMBLE_AMP_PX * (1 - (t - RUMBLE_FULL) / (RUMBLE_TOTAL - RUMBLE_FULL));
    }
    // Hatch unlatch impulse — 0.5s decay from double amplitude.
    const lp = launchProgressRef.current;
    const HATCH_START = 0.38;
    // Scale impulse window into seconds using the 3s ascent budget.
    const sinceHatch = (lp - HATCH_START) * 3; // seconds past unlatch
    if (sinceHatch >= 0 && sinceHatch < 0.5) {
      const envelope = 1 - sinceHatch / 0.5;
      rumbleAmp = Math.max(rumbleAmp, RUMBLE_AMP_PX * 2.2 * envelope);
    }
  }
  if (spec.theme === "quasar") {
    const sinceBurst =
      elapsedRef.current - (quasarTimerRef.current - QUASAR_BURST_EVERY);
    if (sinceBurst > 0 && sinceBurst < 0.4) {
      rumbleAmp = Math.max(
        rumbleAmp,
        QUASAR_RUMBLE_AMP * (1 - sinceBurst / 0.4),
      );
    }
  }
  // Impact rumble pulse — the instant a life is lost, the cockpit
  // gets a hard 2.6× amplitude kick decaying over 400 ms so the
  // hit reads physically in the writer's hands.
  const sinceHit = elapsedRef.current - lastHitAtRef.current;
  if (lastHitAtRef.current > 0 && sinceHit >= 0 && sinceHit < 0.4) {
    rumbleAmp = Math.max(rumbleAmp, RUMBLE_AMP_PX * 2.6 * (1 - sinceHit / 0.4));
  }
  // The ship blowing up: a bigger, longer shake.
  if (crashRef.current) {
    const sc = elapsedRef.current - crashRef.current.at;
    if (sc >= 0 && sc < 0.9)
      rumbleAmp = Math.max(rumbleAmp, RUMBLE_AMP_PX * 3.2 * (1 - sc / 0.9));
  }
  // Red cockpit flash — bright red tint, same 400 ms decay.
  const impactFlash =
    lastHitAtRef.current > 0 && sinceHit >= 0 && sinceHit < 0.4
      ? 0.55 * (1 - sinceHit / 0.4)
      : 0;
  const rumbleX = Math.sin(elapsedRef.current * 83) * rumbleAmp;
  const rumbleY = Math.cos(elapsedRef.current * 71) * rumbleAmp * 0.7;

  // Oxygen alarm level — drives the cockpit O₂ lamp pulse.
  const oxygenAlarm =
    creaturesRef.current.length > 0
      ? 0.4 + (1 - oxygenRef.current) * 0.6
      : oxygenRef.current < 0.6
        ? (0.6 - oxygenRef.current) * 1.2
        : 0;

  const shakeProgress = Math.min(
    1,
    shakeEnergyRef.current / shakeNeededRef.current,
  );

  return (
    <View style={styles.root} onLayout={onLayout} testID="space-game-surface">
      {/* Shaking world — everything inside rumbles together (SVG +
          cockpit overlay) so the ignition feels like one unit. */}
      <View
        style={[
          styles.rumbleHost,
          { transform: [{ translateX: rumbleX }, { translateY: rumbleY }] },
        ]}
        pointerEvents="box-none"
      >
        <Svg width={W} height={H} pointerEvents="none">
          <Defs>
            {/* Ship art, shared look with the launch scene */}
            <LinearGradient id="spBody" x1="0" x2="1" y1="0" y2="0">
              <Stop offset="0" stopColor="#B9C0EE" />
              <Stop offset="0.45" stopColor="#FFFFFF" />
              <Stop offset="1" stopColor="#9AA3DA" />
            </LinearGradient>
            <LinearGradient id="spNose" x1="0" x2="1" y1="0" y2="0">
              <Stop offset="0" stopColor="#5B43D9" />
              <Stop offset="0.5" stopColor="#7B61FF" />
              <Stop offset="1" stopColor="#4A35B8" />
            </LinearGradient>
            <LinearGradient id="spBell" x1="0" x2="1" y1="0" y2="0">
              <Stop offset="0" stopColor="#2A2F55" />
              <Stop offset="0.5" stopColor="#59608F" />
              <Stop offset="1" stopColor="#23284A" />
            </LinearGradient>
            <RadialGradient id="spEarth" cx="50%" cy="0%" rx="70%" ry="60%">
              <Stop offset="0" stopColor="#3B5BDB" />
              <Stop offset="0.5" stopColor="#1C2B8F" />
              <Stop offset="1" stopColor="#0B1250" />
            </RadialGradient>
            <LinearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={spec.skyTop} />
              <Stop offset="0.5" stopColor={spec.skyMid} />
              <Stop offset="1" stopColor={spec.skyBottom} />
            </LinearGradient>
            <RadialGradient id="earth" cx="50%" cy="120%" rx="80%" ry="80%">
              <Stop offset="0" stopColor="#1D4ED8" />
              <Stop offset="0.6" stopColor="#1E3A8A" stopOpacity="0.8" />
              <Stop offset="1" stopColor="#0B0236" stopOpacity="0" />
            </RadialGradient>
            <RadialGradient id="quasar" cx="80%" cy="20%" rx="70%" ry="70%">
              <Stop offset="0" stopColor="#FDE68A" stopOpacity="0.9" />
              <Stop offset="0.3" stopColor="#F97316" stopOpacity="0.5" />
              <Stop offset="1" stopColor="#4C1D95" stopOpacity="0" />
            </RadialGradient>
            <RadialGradient id="bh" cx="70%" cy="50%" rx="40%" ry="40%">
              <Stop offset="0" stopColor="#000000" />
              <Stop offset="0.6" stopColor="#4C1D95" stopOpacity="0.9" />
              <Stop offset="1" stopColor="#1A0944" stopOpacity="0" />
            </RadialGradient>
            <RadialGradient id="burst" cx="50%" cy="50%" rx="50%" ry="50%">
              <Stop offset="0" stopColor="#FDE68A" />
              <Stop offset="0.5" stopColor="#F97316" stopOpacity="0.7" />
              <Stop offset="1" stopColor="#F97316" stopOpacity="0" />
            </RadialGradient>
          </Defs>

          <G transform={`scale(${launchZoom})`}>
            <Rect x={0} y={0} width={W} height={H} fill="url(#sky)" />

            {/* Multi-stage launch cinematic:
                  Pre-arm & 0.00       →  underground launchpad: ship sits
                                          in the shaft, piping + work
                                          platforms + dormant vessels +
                                          blast doors stacked above.
                                          All structures static until the
                                          writer opens the throttle.
                  0.00–0.55  →  ascent through the shaft: pad floor sinks,
                                piping/work decks/vessels slide past as
                                the ship climbs 1000 ft to the surface.
                  0.45–0.75  →  through the blue: dawn sky + greenery,
                                blast doors recede below.
                  0.65–0.90  →  atmospheric blue peak.
                  0.80–1.00  →  into space: black star field above,
                                full Earth disc below with cyan limb.
                Each stage fades into the next so the ride reads as one
                continuous climb from pad to orbit. */}
            {phase === "launch"
              ? (() => {
                  const lp = launchProgressRef.current; // 0 → 1 across 3s ascent
                  // Underground visible from pre-arm through ~60% ascent
                  // (keeps the hatch + light-bleed visible as the ship
                  // punches through the surface).
                  const underOp = Math.max(
                    0,
                    1 - Math.max(0, lp - 0.45) / 0.15,
                  );
                  const groundOp =
                    Math.max(0, Math.min(1, (lp - 0.4) / 0.2)) *
                    Math.max(0, 1 - Math.max(0, lp - 0.6) / 0.2);
                  const skyOp =
                    Math.max(0, Math.min(1, (lp - 0.55) / 0.15)) *
                    Math.max(0, 1 - Math.max(0, lp - 0.8) / 0.15);
                  const spaceOp = Math.max(0, (lp - 0.78) / 0.22);
                  // 1000 ft shaft mapped to ascent 0 → 0.55.
                  const altitudeFt = (lp / 0.55) * 1000;
                  const pxPerFt = H / 420; // controls how fast layers scroll
                  // Structural bands at virtual altitudes measured in ft.
                  // Ship is at alt = 0 (screen centre) and rises. Negative
                  // altitudes sit BELOW the ship (the pad floor); positive
                  // altitudes stack ABOVE the ship (pipes, platforms,
                  // vessels, blast doors at the surface). Screen y:
                  //   y = H/2 - (bandAlt - altitudeFt) * pxPerFt
                  // So as altitudeFt grows, every band slides downward
                  // past the camera.
                  const bands = [
                    { alt: -40, key: "pad" as const },
                    { alt: 160, key: "pipes1" as const },
                    { alt: 320, key: "work" as const },
                    { alt: 500, key: "pipes2" as const },
                    { alt: 700, key: "vessels" as const },
                    { alt: 920, key: "hatch" as const },
                  ];
                  const groundShrink = 1 - Math.max(0, lp - 0.4) * 1.2;
                  const groundShiftY = Math.max(0, lp - 0.4) * H * 0.9;
                  // Fuel-load vignette is on while the ship is still on
                  // the pad — before ignition OR during the countdown
                  // top-off. At LIFTOFF (lp > 0) the umbilicals snap away
                  // from the ship and whip back toward the pad console
                  // over ~240ms, then fade out.
                  const fuelActive = lp < 0.005;
                  const umbilicalVisible = lp < 0.1;
                  const retractT = Math.max(
                    0,
                    Math.min(1, (lp - 0.005) / 0.075),
                  );
                  const te = elapsedRef.current;
                  // Beat 0..1 that drives everything: slow when not armed,
                  // faster (more urgent) once the countdown is ticking.
                  const fuelBeat = launchArmedRef.current ? 3.4 : 2.0;
                  const fuelPulse = 0.5 + 0.5 * Math.sin(te * fuelBeat);
                  const fuelGlow = launchArmedRef.current ? 0.75 : 0.5;
                  return (
                    <G>
                      {/* Stage 0 — underground shaft. Dark walls + rivet
                      rings + bands of pad machinery that slide down
                      past the camera as the ship rises. */}
                      {underOp > 0 ? (
                        <G opacity={underOp}>
                          {/* Shaft fill (overrides sky gradient) */}
                          <Rect
                            x={0}
                            y={0}
                            width={W}
                            height={H}
                            fill="#0F0806"
                          />
                          {/* Shaft walls (left/right concrete) */}
                          <Rect
                            x={0}
                            y={0}
                            width={W * 0.12}
                            height={H}
                            fill="#2B1810"
                          />
                          <Rect
                            x={W * 0.88}
                            y={0}
                            width={W * 0.12}
                            height={H}
                            fill="#2B1810"
                          />
                          <Rect
                            x={W * 0.12}
                            y={0}
                            width={4}
                            height={H}
                            fill="#F97316"
                            opacity={0.4}
                          />
                          <Rect
                            x={W * 0.88 - 4}
                            y={0}
                            width={4}
                            height={H}
                            fill="#F97316"
                            opacity={0.4}
                          />
                          {/* Depth rivet rings scrolling with altitude */}
                          {Array.from({ length: 10 }).map((_, i) => {
                            const ringAlt = 60 + i * 110;
                            const dy = (ringAlt - altitudeFt) * pxPerFt;
                            const y = H / 2 - dy;
                            if (y < -10 || y > H + 10) return null;
                            return (
                              <G key={`ring-${i}`}>
                                <Rect
                                  x={W * 0.12}
                                  y={y - 2}
                                  width={W * 0.76}
                                  height={4}
                                  fill="#4A2817"
                                />
                                <Rect
                                  x={W * 0.12}
                                  y={y}
                                  width={W * 0.76}
                                  height={1}
                                  fill="#F59E0B"
                                  opacity={0.5}
                                />
                              </G>
                            );
                          })}
                          {/* Structural bands at specific altitudes */}
                          {bands.map((b) => {
                            const dy = (b.alt - altitudeFt) * pxPerFt;
                            const y = H / 2 - dy;
                            if (y < -140 || y > H + 140) return null;
                            if (b.key === "pad") {
                              // Retract-driven bracket swing + umbilical
                              // shapes. Brackets release outward; umbilical
                              // whips right toward the console then drops.
                              const ease = 1 - (1 - retractT) * (1 - retractT);
                              const brRel = ease * 24; // bracket release px
                              const brDrop = ease * 10; // bracket drop px
                              const brRot = ease * 22; // bracket tilt deg
                              const umbEndX =
                                W * 0.5 +
                                (1 - retractT) * (-0 - 0) +
                                ease * (W * 0.2);
                              const umbLeftX = W * 0.5 - 60 + ease * 90; // left end slides right
                              const umbDrop = ease * 24; // whole whip sags down
                              const umbWhip =
                                retractT > 0 && retractT < 1
                                  ? Math.sin(retractT * Math.PI) * -10
                                  : 0;
                              return (
                                <G key="pad">
                                  {/* Launch pad deck + brace */}
                                  <Rect
                                    x={W * 0.14}
                                    y={y}
                                    width={W * 0.72}
                                    height={16}
                                    fill="#3B2415"
                                  />
                                  <Rect
                                    x={W * 0.14}
                                    y={y + 16}
                                    width={W * 0.72}
                                    height={4}
                                    fill="#F97316"
                                  />
                                  {/* Stage brackets grabbing the ship base —
                                  swing outward + tilt + drop as the ship
                                  lifts off. */}
                                  <G
                                    transform={`translate(${-brRel},${brDrop}) rotate(${-brRot},${W * 0.3 + 3},${y - 14})`}
                                  >
                                    <Rect
                                      x={W * 0.3}
                                      y={y - 30}
                                      width={6}
                                      height={32}
                                      fill="#78350F"
                                    />
                                  </G>
                                  <G
                                    transform={`translate(${brRel},${brDrop}) rotate(${brRot},${W * 0.7 - 3},${y - 14})`}
                                  >
                                    <Rect
                                      x={W * 0.7 - 6}
                                      y={y - 30}
                                      width={6}
                                      height={32}
                                      fill="#78350F"
                                    />
                                  </G>
                                  {/* Storage crates (left) */}
                                  <Rect
                                    x={W * 0.16}
                                    y={y - 26}
                                    width={32}
                                    height={26}
                                    fill="#92400E"
                                  />
                                  <Rect
                                    x={W * 0.18}
                                    y={y - 22}
                                    width={10}
                                    height={6}
                                    fill="#FBBF24"
                                    opacity={0.6}
                                  />
                                  <Rect
                                    x={W * 0.25}
                                    y={y - 20}
                                    width={24}
                                    height={20}
                                    fill="#78350F"
                                  />
                                  {/* Control console (right) */}
                                  <Rect
                                    x={W * 0.7}
                                    y={y - 24}
                                    width={38}
                                    height={24}
                                    fill="#1F2937"
                                  />
                                  <Rect
                                    x={W * 0.72}
                                    y={y - 20}
                                    width={30}
                                    height={10}
                                    fill="#0B1220"
                                  />
                                  {/* LEDs — sweep when fuel-loading is live */}
                                  <Circle
                                    cx={W * 0.74}
                                    cy={y - 8}
                                    r={3}
                                    fill="#10B981"
                                    opacity={
                                      fuelActive
                                        ? 0.3 +
                                          0.7 *
                                            ((te * fuelBeat) % 3 < 1 ? 1 : 0.2)
                                        : 1
                                    }
                                  />
                                  <Circle
                                    cx={W * 0.78}
                                    cy={y - 8}
                                    r={3}
                                    fill="#F59E0B"
                                    opacity={
                                      fuelActive
                                        ? 0.3 +
                                          0.7 *
                                            ((te * fuelBeat) % 3 >= 1 &&
                                            (te * fuelBeat) % 3 < 2
                                              ? 1
                                              : 0.2)
                                        : 1
                                    }
                                  />
                                  <Circle
                                    cx={W * 0.82}
                                    cy={y - 8}
                                    r={3}
                                    fill="#EF4444"
                                    opacity={
                                      fuelActive
                                        ? 0.3 +
                                          0.7 *
                                            ((te * fuelBeat) % 3 >= 2 ? 1 : 0.2)
                                        : 1
                                    }
                                  />
                                  {/* Fuel-load progress bar on the console face */}
                                  {fuelActive ? (
                                    <G>
                                      <Rect
                                        x={W * 0.72}
                                        y={y - 6}
                                        width={30}
                                        height={3}
                                        fill="#111827"
                                      />
                                      <Rect
                                        x={W * 0.72}
                                        y={y - 6}
                                        width={30 * (0.55 + 0.4 * fuelPulse)}
                                        height={3}
                                        fill="#10B981"
                                        opacity={0.85}
                                      />
                                    </G>
                                  ) : null}
                                  {/* Umbilical plume — connected while loading,
                                  snaps away at LIFTOFF and whips back toward
                                  the console over ~240ms, then fades out. */}
                                  {umbilicalVisible ? (
                                    <G
                                      opacity={fuelGlow * (1 - retractT * 0.6)}
                                    >
                                      <Rect
                                        x={umbLeftX}
                                        y={y - 6 + umbDrop + umbWhip}
                                        width={Math.max(0, umbEndX - umbLeftX)}
                                        height={6}
                                        fill="#F97316"
                                        opacity={0.35 + 0.35 * fuelPulse}
                                      />
                                      {/* Trailing whip line that sags more at
                                      the loose end */}
                                      {retractT > 0 && retractT < 1 ? (
                                        <Rect
                                          x={umbLeftX}
                                          y={y - 6 + umbDrop + umbWhip + 4}
                                          width={
                                            Math.max(0, umbEndX - umbLeftX) *
                                            0.6
                                          }
                                          height={2}
                                          fill="#F59E0B"
                                          opacity={0.6}
                                        />
                                      ) : null}
                                      {/* Ship-side bulb — glows while connected,
                                      dims + shrinks as it detaches. */}
                                      <Circle
                                        cx={umbLeftX - 4}
                                        cy={y - 4 + umbDrop + umbWhip}
                                        r={
                                          (14 + 6 * fuelPulse) *
                                          (1 - retractT * 0.85)
                                        }
                                        fill="#F97316"
                                        opacity={
                                          (0.25 + 0.3 * fuelPulse) *
                                          (1 - retractT)
                                        }
                                      />
                                    </G>
                                  ) : null}
                                  {/* Snap flash at the ship base — bright spark
                                  on the instant of disconnection. */}
                                  {retractT > 0 && retractT < 0.3 ? (
                                    <G opacity={1 - retractT / 0.3}>
                                      <Circle
                                        cx={W * 0.5}
                                        cy={y - 10}
                                        r={18}
                                        fill="#FDE68A"
                                        opacity={0.8}
                                      />
                                      <Circle
                                        cx={W * 0.5}
                                        cy={y - 10}
                                        r={28}
                                        fill="#F97316"
                                        opacity={0.35}
                                      />
                                      {Array.from({ length: 8 }).map((_, i) => {
                                        const ang = (i / 8) * Math.PI * 2;
                                        const r = 24;
                                        return (
                                          <Rect
                                            key={`snap-${i}`}
                                            x={W * 0.5 + Math.cos(ang) * r - 1}
                                            y={y - 10 + Math.sin(ang) * r - 1}
                                            width={2}
                                            height={10}
                                            fill="#FDE68A"
                                            transform={`rotate(${(ang * 180) / Math.PI + 90},${W * 0.5 + Math.cos(ang) * r},${y - 10 + Math.sin(ang) * r})`}
                                          />
                                        );
                                      })}
                                    </G>
                                  ) : null}
                                </G>
                              );
                            }
                            if (b.key === "pipes1") {
                              return (
                                <G key="pipes1">
                                  <Rect
                                    x={W * 0.12}
                                    y={y - 6}
                                    width={W * 0.76}
                                    height={12}
                                    fill="#64748B"
                                  />
                                  <Rect
                                    x={W * 0.12}
                                    y={y - 4}
                                    width={W * 0.76}
                                    height={2}
                                    fill="#CBD5E1"
                                    opacity={0.7}
                                  />
                                  <Rect
                                    x={W * 0.12}
                                    y={y + 3}
                                    width={W * 0.76}
                                    height={2}
                                    fill="#1E293B"
                                    opacity={0.7}
                                  />
                                  {/* Fuel glow traveling along the horizontal
                                  pipe — bright segment sweeps left → right. */}
                                  {fuelActive
                                    ? (() => {
                                        const segs = 3;
                                        const span = W * 0.76;
                                        const trav = (te * fuelBeat * 0.35) % 1;
                                        return (
                                          <G>
                                            {Array.from({ length: segs }).map(
                                              (_, i) => {
                                                const u = (trav + i / segs) % 1;
                                                const x = W * 0.12 + u * span;
                                                return (
                                                  <Circle
                                                    key={`fh-${i}`}
                                                    cx={x}
                                                    cy={y}
                                                    r={3}
                                                    fill="#FDE68A"
                                                    opacity={0.9 * fuelGlow}
                                                  />
                                                );
                                              },
                                            )}
                                          </G>
                                        );
                                      })()
                                    : null}
                                  {/* Valve wheels — pulse when loading */}
                                  <Circle
                                    cx={W * 0.26}
                                    cy={y}
                                    r={10}
                                    fill="#DC2626"
                                    opacity={
                                      fuelActive ? 0.8 + 0.2 * fuelPulse : 1
                                    }
                                  />
                                  <Circle
                                    cx={W * 0.26}
                                    cy={y}
                                    r={4}
                                    fill="#7F1D1D"
                                  />
                                  <Circle
                                    cx={W * 0.74}
                                    cy={y}
                                    r={10}
                                    fill="#DC2626"
                                    opacity={
                                      fuelActive ? 0.8 + 0.2 * fuelPulse : 1
                                    }
                                  />
                                  <Circle
                                    cx={W * 0.74}
                                    cy={y}
                                    r={4}
                                    fill="#7F1D1D"
                                  />
                                  {/* Vertical risers above — fuel bubbles
                                  travel UP toward the ship when loading. */}
                                  <Rect
                                    x={W * 0.2 - 3}
                                    y={y - 54}
                                    width={6}
                                    height={48}
                                    fill="#64748B"
                                  />
                                  <Rect
                                    x={W * 0.8 - 3}
                                    y={y - 54}
                                    width={6}
                                    height={48}
                                    fill="#64748B"
                                  />
                                  {fuelActive
                                    ? (() => {
                                        // 4 travellers per riser, phase-shifted.
                                        const travellers = 4;
                                        const bubbleSpeed = fuelBeat * 0.5;
                                        return (
                                          <G>
                                            {Array.from({
                                              length: travellers,
                                            }).map((_, i) => {
                                              const u =
                                                (-te * bubbleSpeed +
                                                  i / travellers) %
                                                1;
                                              const bubbleY =
                                                y -
                                                6 -
                                                (u < 0 ? u + 1 : u) * 48;
                                              return (
                                                <G key={`bubble-${i}`}>
                                                  <Circle
                                                    cx={W * 0.2}
                                                    cy={bubbleY}
                                                    r={2.5}
                                                    fill="#FDE68A"
                                                    opacity={0.9 * fuelGlow}
                                                  />
                                                  <Circle
                                                    cx={W * 0.8}
                                                    cy={bubbleY}
                                                    r={2.5}
                                                    fill="#FDE68A"
                                                    opacity={0.9 * fuelGlow}
                                                  />
                                                </G>
                                              );
                                            })}
                                          </G>
                                        );
                                      })()
                                    : null}
                                </G>
                              );
                            }
                            if (b.key === "work") {
                              return (
                                <G key="work">
                                  {/* Grated walkway + yellow safety stripe */}
                                  <Rect
                                    x={W * 0.12}
                                    y={y}
                                    width={W * 0.76}
                                    height={6}
                                    fill="#4B5563"
                                  />
                                  <Rect
                                    x={W * 0.12}
                                    y={y - 2}
                                    width={W * 0.76}
                                    height={2}
                                    fill="#FBBF24"
                                  />
                                  {/* Railing uprights + top rail */}
                                  {Array.from({ length: 6 }).map((_, i) => (
                                    <Rect
                                      key={`rail-${i}`}
                                      x={W * 0.16 + i * W * 0.14}
                                      y={y - 22}
                                      width={2}
                                      height={22}
                                      fill="#9CA3AF"
                                    />
                                  ))}
                                  <Rect
                                    x={W * 0.14}
                                    y={y - 22}
                                    width={W * 0.72}
                                    height={2}
                                    fill="#9CA3AF"
                                  />
                                  {/* Two worker silhouettes */}
                                  <Rect
                                    x={W * 0.34 - 3}
                                    y={y - 18}
                                    width={6}
                                    height={14}
                                    fill="#F97316"
                                  />
                                  <Circle
                                    cx={W * 0.34}
                                    cy={y - 22}
                                    r={4}
                                    fill="#FCD34D"
                                  />
                                  <Rect
                                    x={W * 0.62 - 3}
                                    y={y - 16}
                                    width={6}
                                    height={12}
                                    fill="#1E40AF"
                                  />
                                  <Circle
                                    cx={W * 0.62}
                                    cy={y - 20}
                                    r={4}
                                    fill="#FCD34D"
                                  />
                                  {/* Equipment crate */}
                                  <Rect
                                    x={W * 0.74}
                                    y={y - 20}
                                    width={22}
                                    height={20}
                                    fill="#334155"
                                  />
                                  <Rect
                                    x={W * 0.76}
                                    y={y - 16}
                                    width={6}
                                    height={4}
                                    fill="#F97316"
                                  />
                                </G>
                              );
                            }
                            if (b.key === "pipes2") {
                              return (
                                <G key="pipes2">
                                  {/* Thicker pipe bundle */}
                                  <Rect
                                    x={W * 0.12}
                                    y={y - 10}
                                    width={W * 0.76}
                                    height={20}
                                    fill="#475569"
                                  />
                                  <Rect
                                    x={W * 0.12}
                                    y={y - 8}
                                    width={W * 0.76}
                                    height={3}
                                    fill="#1E293B"
                                  />
                                  <Rect
                                    x={W * 0.12}
                                    y={y + 5}
                                    width={W * 0.76}
                                    height={3}
                                    fill="#1E293B"
                                  />
                                  {/* Exhaust vents glowing orange */}
                                  <Rect
                                    x={W * 0.28}
                                    y={y - 24}
                                    width={20}
                                    height={14}
                                    fill="#1F2937"
                                  />
                                  <Circle
                                    cx={W * 0.28 + 10}
                                    cy={y - 17}
                                    r={5}
                                    fill="#F97316"
                                    opacity={0.7}
                                  />
                                  <Rect
                                    x={W * 0.52}
                                    y={y - 24}
                                    width={20}
                                    height={14}
                                    fill="#1F2937"
                                  />
                                  <Circle
                                    cx={W * 0.52 + 10}
                                    cy={y - 17}
                                    r={5}
                                    fill="#F97316"
                                    opacity={0.7}
                                  />
                                  <Rect
                                    x={W * 0.7}
                                    y={y - 24}
                                    width={20}
                                    height={14}
                                    fill="#1F2937"
                                  />
                                  <Circle
                                    cx={W * 0.7 + 10}
                                    cy={y - 17}
                                    r={5}
                                    fill="#F97316"
                                    opacity={0.7}
                                  />
                                </G>
                              );
                            }
                            if (b.key === "vessels") {
                              return (
                                <G key="vessels">
                                  {/* Two dormant vessels in adjacent shafts */}
                                  <Rect
                                    x={W * 0.14}
                                    y={y - 70}
                                    width={38}
                                    height={90}
                                    fill="#1E3A8A"
                                    rx={8}
                                  />
                                  <Rect
                                    x={W * 0.14 + 8}
                                    y={y - 50}
                                    width={22}
                                    height={5}
                                    fill="#60A5FA"
                                    opacity={0.7}
                                  />
                                  <Rect
                                    x={W * 0.14 + 8}
                                    y={y - 38}
                                    width={22}
                                    height={5}
                                    fill="#60A5FA"
                                    opacity={0.7}
                                  />
                                  <Rect
                                    x={W * 0.14 + 8}
                                    y={y - 26}
                                    width={22}
                                    height={5}
                                    fill="#60A5FA"
                                    opacity={0.7}
                                  />
                                  {/* Vessel's engine bell */}
                                  <Rect
                                    x={W * 0.14 + 12}
                                    y={y + 20}
                                    width={14}
                                    height={16}
                                    fill="#7F3F0C"
                                  />
                                  <Polygon
                                    points={`${W * 0.14 + 10},${y + 36} ${W * 0.14 + 28},${y + 36} ${W * 0.14 + 22},${y + 48} ${W * 0.14 + 16},${y + 48}`}
                                    fill="#4A2817"
                                  />
                                  {/* Second vessel */}
                                  <Rect
                                    x={W * 0.7}
                                    y={y - 80}
                                    width={44}
                                    height={100}
                                    fill="#581C87"
                                    rx={10}
                                  />
                                  <Rect
                                    x={W * 0.7 + 10}
                                    y={y - 60}
                                    width={24}
                                    height={5}
                                    fill="#C084FC"
                                    opacity={0.7}
                                  />
                                  <Rect
                                    x={W * 0.7 + 10}
                                    y={y - 48}
                                    width={24}
                                    height={5}
                                    fill="#C084FC"
                                    opacity={0.7}
                                  />
                                  <Rect
                                    x={W * 0.7 + 10}
                                    y={y - 36}
                                    width={24}
                                    height={5}
                                    fill="#C084FC"
                                    opacity={0.7}
                                  />
                                  <Rect
                                    x={W * 0.7 + 14}
                                    y={y + 20}
                                    width={16}
                                    height={18}
                                    fill="#7F3F0C"
                                  />
                                  <Polygon
                                    points={`${W * 0.7 + 12},${y + 38} ${W * 0.7 + 32},${y + 38} ${W * 0.7 + 26},${y + 52} ${W * 0.7 + 18},${y + 52}`}
                                    fill="#4A2817"
                                  />
                                  {/* Shaft dividers */}
                                  <Rect
                                    x={W * 0.52 - 2}
                                    y={y - 90}
                                    width={4}
                                    height={140}
                                    fill="#374151"
                                  />
                                  <Rect
                                    x={W * 0.52}
                                    y={y - 90}
                                    width={1}
                                    height={140}
                                    fill="#F59E0B"
                                    opacity={0.3}
                                  />
                                </G>
                              );
                            }
                            if (b.key === "hatch") {
                              // Doors split open as the ship approaches.
                              // Match the hatch window used by the grind
                              // SFX above (ascent 0.38 → 0.50).
                              const hatchOpen = Math.max(
                                0,
                                Math.min(1, (lp - 0.38) / 0.12),
                              );
                              const halfW = W * (0.5 - hatchOpen * 0.4); // left door width
                              const rightStart = W - halfW;
                              // Mid-open shake so the slide feels mechanical.
                              const shake =
                                hatchOpen > 0 && hatchOpen < 1
                                  ? Math.sin(elapsedRef.current * 55) * 1.6
                                  : 0;
                              return (
                                <G key="hatch">
                                  {/* Blast doors */}
                                  <Rect
                                    x={0}
                                    y={y - 7 + shake}
                                    width={halfW}
                                    height={16}
                                    fill="#1F2937"
                                  />
                                  <Rect
                                    x={rightStart}
                                    y={y - 7 - shake}
                                    width={halfW}
                                    height={16}
                                    fill="#1F2937"
                                  />
                                  {/* Door edge highlights */}
                                  <Rect
                                    x={0}
                                    y={y - 5 + shake}
                                    width={halfW}
                                    height={2}
                                    fill="#FBBF24"
                                  />
                                  <Rect
                                    x={rightStart}
                                    y={y - 5 - shake}
                                    width={halfW}
                                    height={2}
                                    fill="#FBBF24"
                                  />
                                  {/* Side-rail chevrons on each door */}
                                  {Array.from({ length: 4 }).map((_, i) => (
                                    <Rect
                                      key={`cheL-${i}`}
                                      x={halfW - 24 - i * 8}
                                      y={y - 1 + shake}
                                      width={5}
                                      height={2}
                                      fill="#F59E0B"
                                      opacity={0.8}
                                    />
                                  ))}
                                  {Array.from({ length: 4 }).map((_, i) => (
                                    <Rect
                                      key={`cheR-${i}`}
                                      x={rightStart + 20 + i * 8}
                                      y={y - 1 - shake}
                                      width={5}
                                      height={2}
                                      fill="#F59E0B"
                                      opacity={0.8}
                                    />
                                  ))}
                                  {/* Sunlight bleed — grows with the gap */}
                                  {hatchOpen > 0 ? (
                                    <G opacity={0.35 + hatchOpen * 0.5}>
                                      <Rect
                                        x={halfW}
                                        y={y - 60}
                                        width={rightStart - halfW}
                                        height={60}
                                        fill="#FDE68A"
                                      />
                                      <Rect
                                        x={halfW + 6}
                                        y={y - 90}
                                        width={Math.max(
                                          0,
                                          rightStart - halfW - 12,
                                        )}
                                        height={30}
                                        fill="#FEF3C7"
                                        opacity={0.7}
                                      />
                                    </G>
                                  ) : null}
                                  {/* Spark puffs from the scraping rails */}
                                  {hatchOpen > 0 && hatchOpen < 1
                                    ? Array.from({ length: 6 }).map((_, i) => {
                                        const wobble =
                                          (Math.sin(
                                            elapsedRef.current * 24 + i,
                                          ) +
                                            1) /
                                          2;
                                        return (
                                          <Circle
                                            key={`spark-${i}`}
                                            cx={
                                              halfW -
                                              4 +
                                              (i < 3
                                                ? 0
                                                : rightStart - halfW + 8)
                                            }
                                            cy={
                                              y + ((i % 3) - 1) * 4 + wobble * 2
                                            }
                                            r={1.5 + wobble * 1.5}
                                            fill="#FDE68A"
                                            opacity={wobble}
                                          />
                                        );
                                      })
                                    : null}
                                </G>
                              );
                            }
                            return null;
                          })}
                          {/* Heat glow from the ship's thrust pooling at the
                          base of the shaft (grows once armed). */}
                          {launchArmedRef.current ? (
                            <G>
                              <Rect
                                x={W * 0.3}
                                y={H * 0.75}
                                width={W * 0.4}
                                height={H * 0.25}
                                fill="#F97316"
                                opacity={
                                  0.35 +
                                  0.35 * Math.sin(elapsedRef.current * 18)
                                }
                              />
                            </G>
                          ) : null}
                        </G>
                      ) : null}

                      {/* Stage 1 — warm dawn pad + greenery (reveals once
                      the ship clears the hatch at ~45% ascent). */}
                      {groundOp > 0 ? (
                        <G opacity={groundOp}>
                          <Rect
                            x={0}
                            y={H * 0.55}
                            width={W}
                            height={H * 0.5}
                            fill="#FBBF24"
                            opacity={0.35}
                          />
                          <Rect
                            x={0}
                            y={H * 0.72}
                            width={W}
                            height={H * 0.3}
                            fill="#7F3F0C"
                          />
                          {/* Receding trees — multiple copies shrunk and
                          nudged downward by launch progress. */}
                          {Array.from({ length: 7 }).map((_, i) => {
                            const tx = (i / 6) * W;
                            const treeScale =
                              (0.6 + pseudo(i * 11) * 0.5) * groundShrink;
                            const ty = H * 0.78 + groundShiftY * 0.4;
                            return (
                              <G
                                key={`tree-${i}`}
                                transform={`translate(${tx},${ty}) scale(${treeScale})`}
                              >
                                <Rect
                                  x={-2}
                                  y={-6}
                                  width={4}
                                  height={14}
                                  fill="#4A2C12"
                                />
                                <Circle cx={0} cy={-14} r={11} fill="#15803D" />
                                <Circle cx={-6} cy={-10} r={8} fill="#166534" />
                                <Circle cx={6} cy={-10} r={8} fill="#166534" />
                              </G>
                            );
                          })}
                        </G>
                      ) : null}

                      {/* Stage 2 — atmospheric blue layer that peaks in
                      the second half of the ascent. */}
                      {skyOp > 0 ? (
                        <Rect
                          x={0}
                          y={0}
                          width={W}
                          height={H}
                          fill="#1D4ED8"
                          opacity={skyOp * 0.55}
                        />
                      ) : null}

                      {/* Stage 3 — space + earth disc rising below */}
                      {spaceOp > 0 ? (
                        <G opacity={spaceOp}>
                          <Rect
                            x={0}
                            y={0}
                            width={W}
                            height={H}
                            fill="#030018"
                          />
                          <Rect
                            x={0}
                            y={H * 0.55}
                            width={W}
                            height={H * 0.6}
                            fill="url(#earth)"
                          />
                          {/* Atmospheric limb */}
                          <Rect
                            x={0}
                            y={H * 0.55}
                            width={W}
                            height={4}
                            fill="#67E8F9"
                            opacity={0.55}
                          />
                          {/* Green continents dimly visible through the
                          blue at full orbit. */}
                          <Circle
                            cx={W * 0.28}
                            cy={H * 0.78}
                            r={18}
                            fill="#14532D"
                            opacity={0.65}
                          />
                          <Circle
                            cx={W * 0.72}
                            cy={H * 0.86}
                            r={24}
                            fill="#14532D"
                            opacity={0.55}
                          />
                          <Circle
                            cx={W * 0.48}
                            cy={H * 0.95}
                            r={28}
                            fill="#166534"
                            opacity={0.6}
                          />
                        </G>
                      ) : null}
                    </G>
                  );
                })()
              : null}

            {phase === "launch" &&
            launchArmedRef.current &&
            launchProgressRef.current > 0
              ? Array.from({ length: 24 }).map((_, i) => {
                  const u = (i / 24 + launchProgressRef.current * 0.9) % 1;
                  const fy = u * H;
                  const fx = (pseudo(i * 7) - 0.5) * W * 0.6 + W / 2;
                  return (
                    <Circle
                      key={`flame-${i}`}
                      cx={fx}
                      cy={fy}
                      r={2 + pseudo(i * 3) * 3}
                      fill="#F97316"
                      opacity={0.8 - u * 0.7}
                    />
                  );
                })
              : null}

            {/* Standing earth-orbit backdrop — suppressed during
                the launch cinematic because our staged ground →
                sky → space sequence above is doing the work. We
                only re-enable it once launch progress is past 0.9
                so the transition into play reads continuously. */}
            {(spec.theme === "launch" || spec.theme === "earth-orbit") &&
            !(phase === "launch" && launchProgressRef.current < 0.9) ? (
              <G>
                {/* Earth's limb: the same curve the launch climb ends
                    on (top at 78% of the height, radius 0.8 x width),
                    so the hand-off into orbit is seamless. */}
                <Circle
                  cx={W * 0.5}
                  cy={H * 0.78 + W * 0.8}
                  r={W * 0.8 + 14}
                  fill="#8EA2FF"
                  opacity={0.08}
                />
                <Circle
                  cx={W * 0.5}
                  cy={H * 0.78 + W * 0.8}
                  r={W * 0.8 + 5}
                  fill="#8EA2FF"
                  opacity={0.12}
                />
                <Circle
                  cx={W * 0.5}
                  cy={H * 0.78 + W * 0.8}
                  r={W * 0.8}
                  fill="url(#spEarth)"
                  stroke="#8EA2FF"
                  strokeWidth={2}
                />
                {/* Faint cloud bands drifting along the limb */}
                {[0, 1, 2].map((k) => {
                  const x = (((elapsedRef.current * 0.012 + k * 0.37) % 1) * 1.4 - 0.2) * W;
                  return (
                    <Ellipse
                      key={`cl-${k}`}
                      cx={x}
                      cy={H * 0.78 + 14 + k * 9 + Math.pow((x - W / 2) / W, 2) * W * 0.62}
                      rx={W * 0.09}
                      ry={3 + k}
                      fill="#E0E7FF"
                      opacity={0.14}
                    />
                  );
                })}
              </G>
            ) : null}

            {spec.theme === "quasar" ? (
              <Rect x={0} y={0} width={W} height={H} fill="url(#quasar)" />
            ) : null}

            {spec.theme === "black-hole" ? (
              <G>
                <Rect x={0} y={0} width={W} height={H} fill="url(#bh)" />
                <Circle
                  cx={W * BH_CENTER_NX}
                  cy={H * BH_CENTER_NY}
                  r={Math.min(W, H) * 0.14}
                  fill="#000"
                />
                <Circle
                  cx={W * BH_CENTER_NX}
                  cy={H * BH_CENTER_NY}
                  r={Math.min(W, H) * 0.14}
                  fill="none"
                  stroke="#F97316"
                  strokeWidth={2}
                  opacity={0.6}
                />
              </G>
            ) : null}

            {/* L12 re-entry glow — warm earth-light on the lower half */}
            {spec.theme === "home-coords" ? (
              <G>
                <Rect
                  x={0}
                  y={H * 0.55}
                  width={W}
                  height={H * 0.6}
                  fill="url(#earth)"
                />
                <Circle
                  cx={W * 0.35}
                  cy={H * 0.92}
                  r={18}
                  fill="#15803D"
                  opacity={0.65}
                />
                <Circle
                  cx={W * 0.72}
                  cy={H * 0.96}
                  r={28}
                  fill="#15803D"
                  opacity={0.6}
                />
                {/* Corridor rails — left and right of a drifting
                    centerline. Writer must keep the ship between
                    the two glowing lines. */}
                {(() => {
                  const branch = l12BranchActiveRef.current === true;
                  const halfW = branch
                    ? L12_CORRIDOR_WIDTH_LOCKED
                    : L12_CORRIDOR_WIDTH_UNLOCKED;
                  const cy = l12CorridorYRef.current * H;
                  const topY = Math.max(
                    0,
                    (l12CorridorYRef.current - halfW) * H,
                  );
                  const botY = Math.min(
                    H,
                    (l12CorridorYRef.current + halfW) * H,
                  );
                  const stroke = branch ? "#67E8F9" : "#F97316";
                  const op = branch ? 0.55 : 0.75;
                  return (
                    <G>
                      <Rect
                        x={0}
                        y={topY}
                        width={W}
                        height={botY - topY}
                        fill={stroke}
                        opacity={branch ? 0.05 : 0.08}
                      />
                      <Rect
                        x={0}
                        y={topY - 1}
                        width={W}
                        height={2}
                        fill={stroke}
                        opacity={op}
                      />
                      <Rect
                        x={0}
                        y={botY - 1}
                        width={W}
                        height={2}
                        fill={stroke}
                        opacity={op}
                      />
                      {/* Centerline dashes */}
                      {Array.from({ length: 10 }).map((_, i) => (
                        <Rect
                          key={`cc-${i}`}
                          x={(W / 10) * i + 6}
                          y={cy - 0.5}
                          width={W / 20}
                          height={1}
                          fill={stroke}
                          opacity={0.35}
                        />
                      ))}
                    </G>
                  );
                })()}
                {/* Scan target marker (unlocked branch only) */}
                {l12BranchActiveRef.current === false ? (
                  <G>
                    <Rect
                      x={
                        (l12ScanTargetRef.current - L12_SCAN_TARGET_WINDOW) * W
                      }
                      y={H - 36}
                      width={L12_SCAN_TARGET_WINDOW * 2 * W}
                      height={6}
                      fill="#FDE68A"
                      opacity={0.55}
                    />
                  </G>
                ) : null}
              </G>
            ) : null}

            {stars.map((st, i) => {
              const layer = STAR_LAYERS[st.layer];
              // Starfield streams top → bottom so the ship reads as
              // flying *forward* into space. Each layer scrolls at
              // its own speed for a parallax depth cue — far stars
              // (layer 0) drift lazily, near stars (layer 2) rush
              // past. Horizontal position (`fx`) stays pinned so
              // stars don't swim side-to-side the way they used to.
              const shift = scrollX * layer.speed;
              let fy = st.y + shift;
              // Wrap into [0,1) — a star leaving the bottom
              // reappears at the top as a new one.
              fy = fy - Math.floor(fy);
              return (
                <Circle
                  key={`star-${i}`}
                  cx={st.x * W}
                  cy={
                    fy *
                    H *
                    (phase === "launch" ? launchProgressRef.current : 1)
                  }
                  r={layer.size}
                  fill="#FFFFFF"
                  opacity={
                    (0.3 + st.layer * 0.25) *
                    (phase === "launch" ? launchProgressRef.current : 1)
                  }
                />
              );
            })}

            {/* Regular sprites */}
            {spritesRef.current.map((sp) => {
              // Must match the physics loop's perspective mapping so
              // the hit-box is where the writer thinks it is. `depth`
              // reads 0 when the sprite first appears (far ahead) and
              // 1 as it reaches the ship; `perspY` compresses the
              // approach (slow at horizon, rushes near the ship) for
              // a believable depth cue.
              const screenNx = sp.wx - scrollX;
              const depth = Math.max(0, 1 - screenNx);
              const perspY = Math.pow(Math.max(0, depth), 1.9);
              const scale = 0.12 + Math.min(1.3, depth * 1.25);
              const sx = sp.y * W;
              const sy = perspY * H;
              if (sy < -50 || sy > H + 50) return null;
              if (sp.kind === "ink") {
                const r = sp.size * scale;
                return (
                  <G key={sp.id}>
                    <Circle
                      cx={sx}
                      cy={sy}
                      r={r * 1.6}
                      fill="#22D3EE"
                      opacity={0.15}
                    />
                    <Circle cx={sx} cy={sy} r={r} fill="#67E8F9" />
                    <Circle
                      cx={sx - r * 0.15}
                      cy={sy - r * 0.15}
                      r={r * 0.15}
                      fill="#F0F9FF"
                    />
                  </G>
                );
              }
              if (sp.kind === "rock-l" || sp.kind === "rock-s") {
                const r = sp.size * scale;
                // Jagged outer silhouette gives the big rocks a
                // craggy, menacing read now that they take up
                // real estate on screen.
                const edge = `${-r},-${r * 0.4} ${-r * 0.65},-${r * 0.9} ${-r * 0.1},-${r} ${r * 0.55},-${r * 0.8} ${r},-${r * 0.2} ${r * 0.75},${r * 0.55} ${r * 0.15},${r} ${-r * 0.5},${r * 0.9} ${-r * 0.9},${r * 0.35}`;
                return (
                  <G
                    key={sp.id}
                    transform={`translate(${sx},${sy}) rotate(${sp.rot})`}
                  >
                    {/* Warning halo */}
                    <Circle
                      cx={0}
                      cy={0}
                      r={r * 1.15}
                      fill="#F87171"
                      opacity={0.08}
                    />
                    {/* Craggy body */}
                    <Polygon
                      points={edge}
                      fill="#57534E"
                      stroke="#1C1917"
                      strokeWidth={Math.max(1, r * 0.04)}
                    />
                    <Polygon
                      points={`${-r * 0.7},-${r * 0.3} ${-r * 0.1},-${r * 0.75} ${r * 0.5},-${r * 0.5} ${r * 0.3},${r * 0.2} ${-r * 0.35},${r * 0.4}`}
                      fill="#78716C"
                    />
                    {/* Craters */}
                    <Circle
                      cx={-r * 0.3}
                      cy={-r * 0.25}
                      r={r * 0.22}
                      fill="#3F3A32"
                    />
                    <Circle
                      cx={-r * 0.28}
                      cy={-r * 0.3}
                      r={r * 0.12}
                      fill="#1C1917"
                    />
                    <Circle
                      cx={r * 0.4}
                      cy={r * 0.1}
                      r={r * 0.18}
                      fill="#3F3A32"
                    />
                    <Circle
                      cx={r * 0.38}
                      cy={r * 0.08}
                      r={r * 0.09}
                      fill="#1C1917"
                    />
                    <Circle
                      cx={-r * 0.1}
                      cy={r * 0.5}
                      r={r * 0.12}
                      fill="#44403C"
                    />
                    {/* Rim highlight */}
                    <Circle
                      cx={-r * 0.45}
                      cy={-r * 0.45}
                      r={r * 0.1}
                      fill="#A8A29E"
                      opacity={0.7}
                    />
                  </G>
                );
              }
              if (sp.kind === "sat") {
                // Scale the hard-coded body / solar-panel rects to the
                // sprite's live `size` so satellites visibly grow
                // when spec picks a bigger seed — otherwise every
                // satellite looked tiny regardless of level.
                const s = (sp.size * scale) / 14; // 14 was the pre-bump midpoint
                const blink = Math.floor(elapsedRef.current * 4) % 2 === 0;
                return (
                  <G key={sp.id} transform={`translate(${sx},${sy})`}>
                    {/* Warning halo */}
                    <Circle
                      cx={0}
                      cy={0}
                      r={18 * s}
                      fill="#60A5FA"
                      opacity={0.08}
                    />
                    {/* Solar panels (wider) */}
                    <Rect
                      x={-22 * s}
                      y={-3 * s}
                      width={14 * s}
                      height={6 * s}
                      fill="#1E3A8A"
                    />
                    <Rect
                      x={8 * s}
                      y={-3 * s}
                      width={14 * s}
                      height={6 * s}
                      fill="#1E3A8A"
                    />
                    {/* Panel grid lines */}
                    {Array.from({ length: 3 }).map((_, gi) => (
                      <Rect
                        key={`gl-${gi}`}
                        x={-22 * s + gi * 5 * s}
                        y={-3 * s}
                        width={0.6 * s}
                        height={6 * s}
                        fill="#60A5FA"
                        opacity={0.5}
                      />
                    ))}
                    {Array.from({ length: 3 }).map((_, gi) => (
                      <Rect
                        key={`gr-${gi}`}
                        x={8 * s + gi * 5 * s}
                        y={-3 * s}
                        width={0.6 * s}
                        height={6 * s}
                        fill="#60A5FA"
                        opacity={0.5}
                      />
                    ))}
                    {/* Body */}
                    <Rect
                      x={-7 * s}
                      y={-5 * s}
                      width={14 * s}
                      height={10 * s}
                      fill="#D8CFB8"
                    />
                    <Rect
                      x={-6 * s}
                      y={-4 * s}
                      width={12 * s}
                      height={8 * s}
                      fill="#A8A197"
                    />
                    {/* Dish antenna */}
                    <Circle cx={0} cy={-8 * s} r={3 * s} fill="#E7E5E4" />
                    <Rect
                      x={-0.4 * s}
                      y={-8 * s}
                      width={0.8 * s}
                      height={3 * s}
                      fill="#78716C"
                    />
                    {/* Blinking indicator light */}
                    <Circle
                      cx={0}
                      cy={0}
                      r={1.8 * s}
                      fill={blink ? "#F97316" : "#7F1D1D"}
                    />
                  </G>
                );
              }
              return (
                <G
                  key={sp.id}
                  transform={`translate(${sx},${sy}) rotate(${sp.rot})`}
                >
                  {/* Warning halo */}
                  <Circle
                    cx={0}
                    cy={0}
                    r={sp.size * scale * 0.95}
                    fill="#FCA5A5"
                    opacity={0.08}
                  />
                  <Polygon
                    points={`-${sp.size * scale},-${sp.size * scale * 0.3} ${sp.size * scale * 0.8},-${sp.size * scale * 0.6} ${sp.size * scale * 0.6},${sp.size * scale * 0.4} -${sp.size * scale * 0.4},${sp.size * scale * 0.7}`}
                    fill="#8E8575"
                    stroke="#2B261A"
                    strokeWidth={Math.max(1, sp.size * scale * 0.05)}
                  />
                  {/* Hazard stripes */}
                  <Rect
                    x={-sp.size * scale * 0.5}
                    y={-sp.size * scale * 0.1}
                    width={sp.size * scale * 1.0}
                    height={sp.size * scale * 0.08}
                    fill="#FACC15"
                    opacity={0.9}
                  />
                  <Rect
                    x={-sp.size * scale * 0.5}
                    y={sp.size * scale * 0.08}
                    width={sp.size * scale * 1.0}
                    height={sp.size * scale * 0.08}
                    fill="#1C1917"
                    opacity={0.7}
                  />
                  {/* Rivets */}
                  <Circle
                    cx={-sp.size * scale * 0.65}
                    cy={-sp.size * scale * 0.15}
                    r={sp.size * scale * 0.06}
                    fill="#3F3A32"
                  />
                  <Circle
                    cx={sp.size * scale * 0.45}
                    cy={-sp.size * scale * 0.35}
                    r={sp.size * scale * 0.06}
                    fill="#3F3A32"
                  />
                  <Circle
                    cx={sp.size * scale * 0.3}
                    cy={sp.size * scale * 0.3}
                    r={sp.size * scale * 0.06}
                    fill="#3F3A32"
                  />
                </G>
              );
            })}

            {/* Quasar energy projectiles */}
            {burstsRef.current.map((b) => {
              const bx = b.x * W;
              const by = b.y * H;
              return (
                <G key={b.id}>
                  <Circle cx={bx} cy={by} r={14} fill="url(#burst)" />
                  <Circle cx={bx} cy={by} r={4} fill="#FDE68A" />
                </G>
              );
            })}

            {/* ----- Ship (rocket) ---------------------------------
                Drawn as a native SVG rocket pointing up-screen
                (forward-flight direction). Damage state is read
                off `livesRef.current` each frame — the ship takes
                visible "bites" on the first and second hits, and
                explodes on the third. Throttle drives a flame
                thrust trail behind the fuselage.                  */}
            {phase === "play" && !crashRef.current ? (
              <G
                opacity={shipOpacity}
                transform={`translate(${shipX},${shipY}) rotate(${shipRotRef.current})`}
              >
                {(() => {
                  // Same rocket as the launch scene (violet nose and
                  // fins, white body, porthole), so the hand-off from
                  // the climb into play reads as one ship.
                  const thr = Math.max(0, Math.min(1, ctrl?.throttle ?? 0));
                  const st = externalHud ? readStick() : { pitch: 0, bank: 0 };
                  const push = Math.max(0, st.pitch);
                  const t = elapsedRef.current;
                  const lives = livesRef.current;
                  // A hurt engine sputters.
                  const sputter =
                    lives <= 1 ? 0.75 + 0.25 * Math.abs(Math.sin(t * 23)) : 1;
                  const flick = 1 + Math.sin(t * 31) * 0.08 + Math.sin(t * 57) * 0.05;
                  const len = (14 + thr * 30 + push * 16) * flick * sputter;
                  const fw = 5.5 + thr * 2;
                  const NZ = 26; // nozzle exit, px below the ship centre
                  const side = st.bank;
                  return (
                    <G>
                      {/* Engine glow */}
                      <Circle cx={0} cy={NZ + 4} r={10 + thr * 6} fill="#F97316" opacity={0.18} />
                      {/* Flame: outer, mid, core */}
                      <Polygon
                        points={`${-fw},${NZ} ${fw},${NZ} ${fw * 0.35},${NZ + len * 0.7} 0,${NZ + len * 1.1} ${-fw * 0.35},${NZ + len * 0.7}`}
                        fill="#F97316"
                        opacity={0.8}
                      />
                      <Polygon
                        points={`${-fw * 0.62},${NZ} ${fw * 0.62},${NZ} 0,${NZ + len * 0.78}`}
                        fill="#FDE68A"
                        opacity={0.95}
                      />
                      <Polygon
                        points={`${-fw * 0.3},${NZ} ${fw * 0.3},${NZ} 0,${NZ + len * 0.42}`}
                        fill="#FFFFFF"
                      />
                      {/* Side thrusters puff opposite the way you steer */}
                      {Math.abs(side) > 0.25 ? (
                        <G opacity={Math.min(1, (Math.abs(side) - 0.25) * 2)}>
                          <Circle
                            cx={side > 0 ? -9 - Math.abs(Math.sin(t * 40)) * 3 : 9 + Math.abs(Math.sin(t * 40)) * 3}
                            cy={-6}
                            r={2.6}
                            fill="#E0E7FF"
                            opacity={0.8}
                          />
                          <Circle
                            cx={side > 0 ? -13 : 13}
                            cy={-5}
                            r={1.8}
                            fill="#E0E7FF"
                            opacity={0.45}
                          />
                        </G>
                      ) : null}
                      {/* Rocket art, scaled from the launch scene's 60x190 */}
                      <G transform="scale(0.3) translate(-30,-100)">
                        <Polygon points="14,120 2,172 14,166" fill="url(#spNose)" />
                        <Polygon points="46,120 58,172 46,166" fill="url(#spNose)" />
                        <Path
                          d="M30 4 C44 26 47 58 46 168 H14 C13 58 16 26 30 4 Z"
                          fill="url(#spBody)"
                        />
                        <Path
                          d="M30 4 C40 18 44 34 45 46 H15 C16 34 20 18 30 4 Z"
                          fill="url(#spNose)"
                        />
                        <Rect x={14} y={98} width={32} height={5} fill="#3A4590" opacity={0.85} />
                        <Rect x={14} y={150} width={32} height={4} fill="#3A4590" opacity={0.7} />
                        <Circle cx={30} cy={70} r={8.5} fill="#0D1440" stroke="#A897FF" strokeWidth={3} />
                        <Circle cx={27.5} cy={67.5} r={2.4} fill="#FFFFFF" opacity={0.7} />
                        <Path d="M28.5 132 H31.5 L32.5 170 H27.5 Z" fill="#4A35B8" />
                        <Path d="M20 168 H40 L44 184 H16 Z" fill="url(#spBell)" />
                        {/* Damage: scorch after the first hit... */}
                        {lives <= 2 ? (
                          <G>
                            <Circle cx={22} cy={118} r={9} fill="#1F2937" opacity={0.55} />
                            <Path d="M17 112 L24 120 L19 126" stroke="#111827" strokeWidth={2} fill="none" />
                          </G>
                        ) : null}
                        {/* ...and a torn panel after the second. */}
                        {lives <= 1 ? (
                          <G>
                            <Circle cx={38} cy={84} r={8} fill="#1F2937" opacity={0.6} />
                            <Path d="M34 78 L42 86 L36 92 L41 97" stroke="#111827" strokeWidth={2} fill="none" />
                          </G>
                        ) : null}
                      </G>
                      {/* Smoke trail and sparks when damaged */}
                      {lives <= 2
                        ? [0, 1, 2].map((k) => {
                            const ph = (t * 1.6 + k / 3) % 1;
                            return (
                              <Circle
                                key={`smoke-${k}`}
                                cx={-3 + Math.sin((t + k) * 3) * 2 + ph * 4}
                                cy={6 + ph * 30}
                                r={2.5 + ph * 5}
                                fill="#6B7280"
                                opacity={(1 - ph) * (lives <= 1 ? 0.55 : 0.35)}
                              />
                            );
                          })
                        : null}
                      {lives <= 1 && Math.sin(t * 17) > 0.6 ? (
                        <G>
                          <Circle cx={4} cy={-6} r={1.6} fill="#FDE68A" />
                          <Circle cx={7} cy={-9} r={1} fill="#FFFFFF" />
                        </G>
                      ) : null}
                    </G>
                  );
                })()}
              </G>
            ) : null}

            {/* ----- Launch overlay (in-SVG) -------------------------
                The React-Native <View> overlay for the countdown
                refused to render above the cockpit canopy on some
                Android devices (z-order/elevation quirks against
                react-native-svg), so the engage prompt + countdown
                numbers are also drawn right into the game SVG. SVG
                z-order is strict within one tree — whatever we draw
                last paints on top of every earlier element.          */}
            {phase === "launch" ? (
              <G>
                {/* Dim the shaft slightly so the text pops */}
                <Rect
                  x={0}
                  y={0}
                  width={W}
                  height={H}
                  fill="#000"
                  opacity={0.18}
                />
                {!launchArmed ? (
                  <G>
                    <Rect
                      x={W / 2 - 150}
                      y={H / 2 - 70}
                      width={300}
                      height={140}
                      rx={14}
                      fill="#0F0023"
                      opacity={0.92}
                    />
                    <Rect
                      x={W / 2 - 150}
                      y={H / 2 - 70}
                      width={300}
                      height={140}
                      rx={14}
                      fill="none"
                      stroke="#F97316"
                      strokeWidth={2}
                    />
                    <SvgText
                      x={W / 2}
                      y={H / 2 - 32}
                      textAnchor="middle"
                      fontSize={28}
                      fontWeight="900"
                      fill="#FDE68A"
                    >
                      T-5 · HOLD
                    </SvgText>
                    <SvgText
                      x={W / 2}
                      y={H / 2 - 12}
                      textAnchor="middle"
                      fontSize={10}
                      fontWeight="700"
                      fill="#CBD5E1"
                    >
                      Underground launchpad · 1000 ft below surface
                    </SvgText>
                    <Rect
                      x={W / 2 - 100}
                      y={H / 2 + 4}
                      width={200}
                      height={10}
                      fill="#000"
                      opacity={0.6}
                      rx={4}
                    />
                    <Rect
                      x={W / 2 - 100}
                      y={H / 2 + 4}
                      width={
                        200 *
                        (0.72 +
                          0.26 *
                            (0.5 + 0.5 * Math.sin(elapsedRef.current * 2.0)))
                      }
                      height={10}
                      fill="#F97316"
                      rx={4}
                    />
                    <SvgText
                      x={W / 2}
                      y={H / 2 + 36}
                      textAnchor="middle"
                      fontSize={13}
                      fontWeight="900"
                      fill="#F97316"
                    >
                      OPEN THROTTLE TO ENGAGE LAUNCH
                    </SvgText>
                    <SvgText
                      x={W / 2}
                      y={H / 2 + 54}
                      textAnchor="middle"
                      fontSize={10}
                      fontWeight="700"
                      fill="#CBD5E1"
                    >
                      push throttle up
                    </SvgText>
                  </G>
                ) : (
                  <G>
                    <SvgText
                      x={W / 2}
                      y={H / 2 - 44}
                      textAnchor="middle"
                      fontSize={14}
                      fontWeight="900"
                      fill="#FDE68A"
                    >
                      {countdown > 0 ? "LAUNCHING IN" : ""}
                    </SvgText>
                    <SvgText
                      x={W / 2}
                      y={H / 2 + 36}
                      textAnchor="middle"
                      fontSize={countdown > 0 ? 110 : 48}
                      fontWeight="900"
                      fill="#FDE68A"
                    >
                      {countdown > 0 ? String(countdown) : "LIFTOFF"}
                    </SvgText>
                    <SvgText
                      x={W / 2}
                      y={H / 2 + 66}
                      textAnchor="middle"
                      fontSize={12}
                      fontWeight="700"
                      fill="#F5E9FF"
                    >
                      {countdown > 0
                        ? "Clear the gantry — hold tight"
                        : "Climbing through the shaft"}
                    </SvgText>
                  </G>
                )}
              </G>
            ) : null}
            {/* ----- L2 Coord-Lock card — DRAWN AS A NATIVE VIEW ----
                The SVG version was invisible on some Android builds
                and its invisible Pressable overlay refused to catch
                the tap. We now render the card below as a real
                React-Native <View> sibling of the Svg; because the
                Svg uses pointerEvents="none", taps on the LOCK IT
                Pressable arrive reliably on both Expo-Go iOS and
                Android.                                              */}
            {/* ----- Life-loss banner (in-SVG) -----------------------
                React-Native View overlay was invisible on Android;
                this SVG version pops a crimson card centred on the
                game surface the instant any life is shaved. Auto-
                dismisses in 1.4s via the lifeLoss state timer.      */}
            {/* ----- Impact bursts + ship explosion ----------------- */}
            {boomsRef.current.map((b) => {
              const life = b.big ? CRASH_SEC : 0.7;
              const t = Math.min(1, (elapsedRef.current - b.born) / life);
              if (t >= 1) return null;
              const reach = b.big ? 95 : 34;
              const n = b.big ? 14 : 8;
              const fade = 1 - t;
              const ease = 1 - Math.pow(1 - t, 3);
              return (
                <G key={`boom-${b.id}`}>
                  {/* Flash */}
                  <Circle
                    cx={b.x}
                    cy={b.y}
                    r={(b.big ? 30 : 12) + ease * (b.big ? 40 : 14)}
                    fill="#FFF7ED"
                    opacity={Math.max(0, 1 - t * (b.big ? 2.2 : 3))}
                  />
                  {/* Fireball */}
                  <Circle
                    cx={b.x}
                    cy={b.y}
                    r={(b.big ? 18 : 8) + ease * (b.big ? 52 : 18)}
                    fill={b.tint}
                    opacity={0.55 * fade}
                  />
                  {/* Shock ring */}
                  <Circle
                    cx={b.x}
                    cy={b.y}
                    r={6 + ease * reach * 1.4}
                    fill="none"
                    stroke="#FDE68A"
                    strokeWidth={b.big ? 4 * fade + 0.5 : 2 * fade + 0.5}
                    opacity={0.8 * fade}
                  />
                  {/* Shrapnel */}
                  {Array.from({ length: n }).map((_, k) => {
                    const ang = (k / n) * Math.PI * 2 + pseudo(b.id * 7 + k) * 0.6;
                    const sp = 0.55 + pseudo(b.id * 13 + k) * 0.6;
                    const d = ease * reach * sp;
                    const fall = b.big ? t * t * 30 : 0;
                    const r = (b.big ? 4.5 : 2.6) * (0.6 + pseudo(b.id + k * 3) * 0.8);
                    return (
                      <Circle
                        key={k}
                        cx={b.x + Math.cos(ang) * d}
                        cy={b.y + Math.sin(ang) * d + fall}
                        r={r * (1 - t * 0.5)}
                        fill={k % 3 === 0 ? "#FDE68A" : k % 3 === 1 ? b.tint : "#E5E7EB"}
                        opacity={fade}
                      />
                    );
                  })}
                  {b.big ? (
                    /* Tumbling hull pieces */
                    [0, 1, 2, 3].map((k) => {
                      const ang = -Math.PI / 2 + (k - 1.5) * 0.9;
                      const d = ease * (60 + k * 12);
                      const rot = t * (k % 2 ? 540 : -480);
                      return (
                        <G
                          key={`hull-${k}`}
                          transform={`translate(${b.x + Math.cos(ang) * d},${b.y + Math.sin(ang) * d + t * t * 60}) rotate(${rot})`}
                          opacity={fade}
                        >
                          <Polygon
                            points={k === 0 ? "-6,-8 6,-8 4,6 -5,4" : k === 1 ? "-5,-3 7,0 -4,5" : k === 2 ? "-4,-6 5,-2 2,6" : "-7,-2 6,-4 3,4"}
                            fill={k === 1 ? "#7C3AED" : "#E5E7EB"}
                            stroke="#334155"
                            strokeWidth={1}
                          />
                        </G>
                      );
                    })
                  ) : null}
                </G>
              );
            })}

            {/* ----- Life-loss toast (in-SVG) ------------------------
                Compact card under the mission line, so it never hides
                the ship. Auto-dismisses via the lifeLoss timer.      */}
            {lifeLoss && phase === "play" && !crashRef.current ? (
              <G opacity={0.96}>
                <Rect
                  x={W / 2 - 130}
                  y={58}
                  width={260}
                  height={40}
                  rx={12}
                  fill="#450A0A"
                  stroke="#F87171"
                  strokeWidth={2}
                />
                <SvgText
                  x={W / 2 - 112}
                  y={84}
                  fontSize={18}
                  fontWeight="900"
                  fill="#FEF2F2"
                >
                  −1
                </SvgText>
                <SvgText
                  x={W / 2 - 80}
                  y={75}
                  fontSize={10}
                  fontWeight="900"
                  fill="#FCA5A5"
                  letterSpacing={1}
                >
                  {lifeLoss.kind} HIT
                </SvgText>
                <SvgText
                  x={W / 2 - 80}
                  y={90}
                  fontSize={10}
                  fontWeight="800"
                  fill="#FEE2E2"
                >
                  {`${livesRef.current} ${livesRef.current === 1 ? "LIFE" : "LIVES"} LEFT · INK REPAIRS HULL`}
                </SvgText>
              </G>
            ) : null}
            {phase === "play" &&
            !crashRef.current &&
            elapsedRef.current - repairAtRef.current < 1.6 ? (
              <G opacity={Math.min(1, (1.6 - (elapsedRef.current - repairAtRef.current)) * 2)}>
                <Rect
                  x={W / 2 - 92}
                  y={lifeLoss ? 104 : 58}
                  width={184}
                  height={30}
                  rx={10}
                  fill="#052E16"
                  stroke="#4ADE80"
                  strokeWidth={2}
                />
                <SvgText
                  x={W / 2}
                  y={(lifeLoss ? 104 : 58) + 20}
                  textAnchor="middle"
                  fontSize={12}
                  fontWeight="900"
                  fill="#DCFCE7"
                  letterSpacing={1.5}
                >
                  HULL REPAIRED · +1 LIFE
                </SvgText>
              </G>
            ) : null}
            {crashRef.current && phase === "play" ? (
              <SvgText
                x={W / 2}
                y={86}
                textAnchor="middle"
                fontSize={22}
                fontWeight="900"
                fill="#FEF2F2"
                letterSpacing={3}
                opacity={Math.min(1, (elapsedRef.current - crashRef.current.at) * 3)}
              >
                SHIP DESTROYED
              </SvgText>
            ) : null}

            {/* Mission Replay is drawn as a native <View> below so
                the REPLAY <Pressable> actually registers taps on
                Android (SVG-overlaid invisible hit-boxes were
                being swallowed by the native touch pipeline). */}
          </G>
        </Svg>

        {/* Cockpit frame overlay — pointerEvents none inside. The
            new HUD replaces it (full-bleed space). */}
        {!externalHud ? (
          <Cockpit
            width={W}
            height={H}
            throttle={effectiveThrottle}
            oxygenAlarm={oxygenAlarm}
            throttleStuck={stuckFlash > 0}
          />
        ) : null}

        {/* Impact red-flash — tints the whole cockpit crimson for
            400 ms whenever the writer loses a life. Sits inside the
            rumble host so it shakes with the frame. */}
        {impactFlash > 0 ? (
          <View
            pointerEvents="none"
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: "#EF4444", opacity: impactFlash },
            ]}
          />
        ) : null}

        {/* Creature overlay — cling onto the canopy frame edges */}
        {creaturesRef.current.length > 0 ? (
          <View style={StyleSheet.absoluteFill} pointerEvents="none">
            {creaturesRef.current.map((cr) => (
              <CreatureSprite
                key={cr.id}
                side={cr.side}
                elapsed={elapsedRef.current}
                W={W}
                H={H}
              />
            ))}
          </View>
        ) : null}
      </View>

      {/* ---- Non-shaking UI overlays ----------------------------- */}

      {/* Level banner — stays visible through launch phase and the
          first 5 s of each new level, then fades out completely so
          the "LVL 1 · LAUNCH" title stops persisting on screen. */}
      {!externalHud && (phase === "launch" || levelTimerRef.current < 5) ? (
        <View style={styles.levelBanner} pointerEvents="none">
          <Text style={styles.levelBannerTitle}>
            LVL {levelN} · {spec.name.toUpperCase()}
          </Text>
          {phase === "launch" || levelTimerRef.current < 4.5 ? (
            <Text style={styles.levelBannerBody}>{spec.intro}</Text>
          ) : null}
        </View>
      ) : null}

      {/* Mechanic banner — flashes briefly when a new scripted
          mechanic kicks in (COORD LOCK, OXYGEN LEAK, QUASAR, etc.)
          Hidden while the coord-lock prompt is open so it doesn't
          cover the modal title. */}
      {mechanicBanner && !coordPromptOpen ? (
        <View style={styles.mechanicBanner} pointerEvents="none">
          <Text style={styles.mechanicBannerText}>{mechanicBanner}</Text>
        </View>
      ) : null}

      {/* Lock-success flourish — large green pulse that fills the
          viewport the moment LOCK IT confirms. Opacity + scale read
          off `elapsedRef.current` so the animation plays entirely
          through SVG without a per-frame React state tick. */}
      {coordLockFlash ? (
        <View
          style={[
            StyleSheet.absoluteFill,
            {
              zIndex: 88,
              elevation: 88,
              alignItems: "center",
              justifyContent: "center",
            },
          ]}
          pointerEvents="none"
        >
          <View
            style={{
              paddingHorizontal: 32,
              paddingVertical: 16,
              borderRadius: 999,
              backgroundColor: "rgba(34,197,94,0.92)",
              borderWidth: 3,
              borderColor: "#86EFAC",
              shadowColor: "#22C55E",
              shadowOpacity: 0.8,
              shadowRadius: 24,
              elevation: 24,
            }}
          >
            <Text
              style={{
                color: "#042F13",
                fontSize: 24,
                fontWeight: "900",
                letterSpacing: 2,
              }}
            >
              ✓ COORDS LOCKED
            </Text>
          </View>
        </View>
      ) : null}


      {/* Launch countdown + engagement prompt is now drawn inside
          the game SVG (see "Launch overlay (in-SVG)" above) so it
          renders reliably on every Android/iOS device. The React-
          Native <View> version used to vanish on some phones due
          to z-order quirks between react-native-svg and the cockpit
          canopy. Kept intentionally empty here so future additions
          to the overlay are easy to spot. */}

      {/* Stage card (new HUD) — the level's goal and how to do it,
          for the first few seconds of every level. */}
      {externalHud &&
      phase === "play" &&
      !gameOver &&
      !crashRef.current &&
      !lifeLoss &&
      STAGES[levelN] &&
      levelTimerRef.current < STAGE_CARD_SEC ? (
        <View
          pointerEvents="none"
          style={[
            styles.stageCard,
            {
              opacity: Math.min(
                1,
                levelTimerRef.current * 4,
                (STAGE_CARD_SEC - levelTimerRef.current) / 0.6,
              ),
              transform: [
                { translateY: Math.max(0, 1 - levelTimerRef.current * 4) * -8 },
              ],
            },
          ]}
        >
          <Text allowFontScaling={false} style={styles.stageEyebrow}>
            {`LEVEL ${levelN} · ${levelSpec(levelN).name.toUpperCase()}`}
          </Text>
          <Text allowFontScaling={false} style={styles.stageGoal}>
            {STAGES[levelN].goal}
          </Text>
          <Text allowFontScaling={false} style={styles.stageHow}>
            {STAGES[levelN].how}
          </Text>
        </View>
      ) : null}

      {/* Level-start flash — pulses "LEVEL N" three times centre-screen
          whenever a new level begins (or the writer jumps via +/-).
          Even `step` frames are bright, odd frames are dim so the eye
          sees three clear flashes over ~1.6s. */}
      {levelFlash && phase === "play" && !coordPromptOpen ? (
        <View style={styles.levelFlash} pointerEvents="none">
          <Text
            style={[
              styles.levelFlashText,
              { opacity: levelFlash.step % 2 === 0 ? 1 : 0.2 },
            ]}
          >
            LEVEL {levelFlash.n}
          </Text>
        </View>
      ) : null}

      {/* L2 Coord-Lock card — fully native overlay that sits above
          the SVG (which runs pointerEvents="none"). Enlarged + bright
          orange border so it's unmissable, and the 15s window gives
          writers a real chance to spot it mid-manoeuvre. */}
      {coordPromptOpen && phase === "play" && !externalHud ? (
        <View
          style={[StyleSheet.absoluteFill, { zIndex: 90, elevation: 90 }]}
          pointerEvents="box-none"
          testID="space-coord-card"
        >
          {/* Dim backdrop — NOT pressable so taps pass through to the
              buttons sitting above it. */}
          <View
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              width: W,
              height: H,
              backgroundColor: "rgba(0,0,0,0.55)",
            }}
            pointerEvents="none"
          />
          {/* Centered card */}
          <View
            style={{
              position: "absolute",
              left: W / 2 - 200,
              top: H / 2 - 110,
              width: 400,
              height: 220,
              borderRadius: 16,
              backgroundColor: "#140C2E",
              borderWidth: 3,
              // Pulse the border between orange and purple every
              // half-second so the card reads as "DEMANDING your
              // attention". `elapsedRef.current` is the game clock
              // which ticks every frame.
              borderColor:
                Math.floor(elapsedRef.current * 2) % 2 === 0
                  ? "#F97316"
                  : "#7C3AED",
              padding: 18,
              // Android needs elevation for shadows; iOS/web uses
              // shadowOpacity. Both are set so the card lifts off
              // the game canvas visually.
              elevation: 20,
              shadowColor: "#F97316",
              shadowOpacity: 0.6,
              shadowRadius: 20,
              shadowOffset: { width: 0, height: 0 },
            }}
          >
            <Text style={[styles.coordCardTag, { fontSize: 11 }]}>
              MEE AI · PRIORITY
            </Text>
            <Text style={[styles.coordCardTitle, { fontSize: 22 }]}>
              ⚠ Lock Earth coordinates?
            </Text>
            <Text
              style={[styles.coordCardBody, { fontSize: 12, lineHeight: 17 }]}
            >
              I can pin the home vector right now so we can always find our way
              back. Skip and the fix won&apos;t be there when we need it.
            </Text>
            <View style={[styles.coordCardRow, { marginTop: 14 }]}>
              <Text style={[styles.coordCardTimer, { fontSize: 28 }]}>
                {Math.ceil(coordTimerLeft)}s
              </Text>
              <View style={{ flexDirection: "row", gap: 10 }}>
                <Pressable
                  onPress={dismissCoords}
                  hitSlop={14}
                  style={({ pressed }) => [
                    styles.coordBtnGhost,
                    { paddingHorizontal: 18, paddingVertical: 10 },
                    pressed && { opacity: 0.65 },
                  ]}
                  testID="space-coord-dismiss"
                >
                  <Text style={styles.coordBtnGhostLabel}>DISMISS</Text>
                </Pressable>
                <Pressable
                  onPress={lockCoords}
                  hitSlop={14}
                  style={({ pressed }) => [
                    styles.coordBtnPrimary,
                    { paddingHorizontal: 22, paddingVertical: 10 },
                    pressed && { opacity: 0.8 },
                  ]}
                  testID="space-coord-lock"
                >
                  <Text style={[styles.coordBtnPrimaryLabel, { fontSize: 14 }]}>
                    LOCK IT
                  </Text>
                </Pressable>
              </View>
            </View>
          </View>
        </View>
      ) : null}

      {/* Evasive maneuvers + shake meter for L5/L6 — hidden during
          L12's plasma sheath so the writer has to shake the tagon
          off by feel alone. */}
      {evasiveActive && !l12PlasmaOn ? (
        <View style={styles.evasive} pointerEvents="none">
          <Text style={styles.evasiveTitle}>⚠ EVASIVE MANEUVERS</Text>
          <Text style={styles.evasiveBody}>
            {creaturesRef.current.length > 1
              ? "Two hostiles on the hull. Wrench them off!"
              : "Hostile on the canopy. Shake it loose!"}
          </Text>
          <View style={styles.shakeBarOuter}>
            <View
              style={[
                styles.shakeBarInner,
                { width: `${shakeProgress * 100}%` },
              ]}
            />
          </View>
          <Text style={styles.oxygen}>
            O₂ {Math.round(oxygenRef.current * 100)}%
          </Text>
        </View>
      ) : null}

      {/* L10 — Long Dark red dim + swarm telegraph flash.
          The base dim is always on at L10 (emergency reds).
          A swarm fires a bright side flash in the direction of
          incoming debris. */}
      {spec.theme === "long-dark" ? (
        <>
          <View
            pointerEvents="none"
            style={[
              styles.l10Dim,
              {
                opacity:
                  L10_DIM_BASE +
                  (l10SwarmActiveRef.current ? L10_DIM_PULSE : 0),
              },
            ]}
          />
          {l10SwarmActiveRef.current ? (
            <View
              pointerEvents="none"
              style={[
                styles.l10SideFlash,
                l10SwarmDir === 1
                  ? styles.l10SideFlashLeft
                  : styles.l10SideFlashRight,
              ]}
              key={`swarm-${l10SwarmFlash}`}
            >
              <Text style={styles.l10SideFlashText}>
                {l10SwarmDir === 1
                  ? "◀ SWARM · STEER RIGHT"
                  : "STEER LEFT · SWARM ▶"}
              </Text>
            </View>
          ) : null}
          <View style={styles.l10Readout} pointerEvents="none">
            <Text style={styles.l10ReadoutLabel}>INSTRUMENT ONLY</Text>
            <Text style={styles.l10ReadoutValue}>
              {l10DodgedRef.current} dodged · {l10HitRef.current} hits
            </Text>
          </View>
        </>
      ) : null}

      {/* L11 — Heat / noise meter. Replaces the collision warning:
          high meter wakes the cluster. Pulses when alert, solid red
          when woken. */}
      {spec.theme === "tagon-hive" ? (
        <View style={styles.l11Heat} pointerEvents="none">
          <Text style={styles.l11HeatLabel}>HEAT · NOISE</Text>
          <View style={styles.l11HeatOuter}>
            <View
              style={[
                styles.l11HeatInner,
                {
                  width: `${Math.min(100, heatRef.current * 100)}%`,
                  backgroundColor:
                    l11WokeAtRef.current !== null
                      ? "#EF4444"
                      : heatRef.current > L11_HEAT_ALERT
                        ? "#F97316"
                        : "#67E8F9",
                },
              ]}
            />
            <View
              style={[
                styles.l11HeatMarker,
                { left: `${L11_HEAT_WAKE * 100}%` },
              ]}
            />
          </View>
          <Text style={styles.l11HeatSub}>
            {l11WokeAtRef.current !== null
              ? "CLUSTER AWAKE · GO QUIET"
              : heatRef.current > L11_HEAT_ALERT
                ? "THEY STIR — EASE THE THROTTLE"
                : `SILENT ${Math.floor(l11SilenceSecondsRef.current)}s`}
          </Text>
          {/* Slingshot progress bar */}
          {l11SlingshotStartRef.current !== null &&
          l11SlingshotResultRef.current === null ? (
            <View style={{ marginTop: 6 }}>
              <Text style={styles.l11HeatLabel}>SLINGSHOT · BURN</Text>
              <View style={styles.l11HeatOuter}>
                <View
                  style={[
                    styles.l11HeatInner,
                    {
                      width: `${Math.min(100, (ctrlRef.current?.throttle ?? 0) * 100)}%`,
                      backgroundColor: "#FDE68A",
                    },
                  ]}
                />
                <View
                  style={[
                    styles.l11HeatMarker,
                    { left: `${L11_SLINGSHOT_TARGET * 100}%` },
                  ]}
                />
              </View>
            </View>
          ) : null}
        </View>
      ) : null}

      {/* L12 — Re-entry HUD: fuel, corridor accuracy, branch tag,
          scan readout (unlocked only). Occluded during plasma. */}
      {spec.theme === "home-coords" ? (
        <View style={styles.l12Hud} pointerEvents="none">
          <Text style={styles.l12HudEyebrow}>
            {l12BranchActiveRef.current === true
              ? "HUD · LOCKED"
              : "HUD · DEGRADED"}
          </Text>
          <Text style={styles.l12HudFuelLabel}>FUEL</Text>
          <View style={styles.l12FuelOuter}>
            <View
              style={[
                styles.l12FuelInner,
                {
                  width: `${Math.max(0, l12FuelRef.current * 100)}%`,
                  backgroundColor:
                    l12FuelRef.current < 0.25 ? "#EF4444" : "#67E8F9",
                },
              ]}
            />
          </View>
          {l12BranchActiveRef.current === false ? (
            <>
              <Text style={styles.l12HudFuelLabel}>CONTINENT SCAN</Text>
              <View style={styles.l12FuelOuter}>
                <View
                  style={[
                    styles.l12FuelInner,
                    {
                      width: `${Math.min(100, (l12ScanProgressRef.current / L12_SCAN_NEEDED) * 100)}%`,
                      backgroundColor: "#FDE68A",
                    },
                  ]}
                />
              </View>
            </>
          ) : null}
        </View>
      ) : null}

      {/* L12 — Plasma sheath veil. Occludes the cockpit view so the
          writer has to shake the plasma-tagon off on feel alone. */}
      {l12PlasmaOn ? (
        <View style={styles.plasmaVeil} pointerEvents="none">
          <Text style={styles.plasmaText}>PLASMA SHEATH</Text>
          <Text style={styles.plasmaSub}>
            {creaturesRef.current.length > 0
              ? "CANOPY BLIND · SHAKE IT OFF"
              : "SIGNAL RETURNING"}
          </Text>
          <View style={styles.shakeBarOuter}>
            <View
              style={[
                styles.shakeBarInner,
                { width: `${shakeProgress * 100}%` },
              ]}
            />
          </View>
        </View>
      ) : null}

      {/* L12 — Branch picker. Shown only when the writer debug-jumps
          to L12; a normal L11 → L12 progression uses the real coord
          lock state and skips this modal. */}
      {l12BranchModalOpen ? (
        <View style={styles.coordModal} pointerEvents="box-none">
          <View style={styles.coordCard}>
            <Text style={styles.coordEyebrow}>PREVIEW · L12 BRANCH</Text>
            <Text style={styles.coordTitle}>Pick a re-entry version</Text>
            <Text style={styles.coordBody}>
              In a real run, L12 branches on what you did in Level 2. For
              testing, pick which version to try below.
            </Text>
            <View style={[styles.coordRow, { marginTop: 12 }]}>
              <View style={[styles.coordBtns, { gap: 10, flexWrap: "wrap" }]}>
                <TouchableOpacity
                  onPress={() => confirmL12Branch(true)}
                  style={[styles.coordBtn, styles.coordBtnLock]}
                  testID="space-l12-locked"
                >
                  <Text style={styles.coordBtnText}>LOCKED</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => confirmL12Branch(false)}
                  style={[styles.coordBtn, styles.coordBtnGhost]}
                  testID="space-l12-unlocked"
                >
                  <Text style={[styles.coordBtnText, { color: "#FDE68A" }]}>
                    UNLOCKED
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => confirmL12Branch(null)}
                  style={[styles.coordBtn, styles.coordBtnGhost]}
                  testID="space-l12-real"
                >
                  <Text style={[styles.coordBtnText, { color: "#C4B5FD" }]}>
                    USE REAL L2
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
            <Text
              style={[
                styles.coordBody,
                { marginTop: 10, color: "#9CA3AF", fontSize: 10 },
              ]}
            >
              Preview only — in-flight branch is still decided by your Level 2
              choice.
            </Text>
          </View>
        </View>
      ) : null}

      {/* Debug buttons — hidden by default; the MGC console's +/-
          level pills already provide quick level jumping, so these
          floating chips were just clutter. Flip DEBUG_LEVEL_JUMP
          back to `true` to restore them for a dev session. */}
      {false ? (
        <View style={styles.debug} pointerEvents="box-none">
          <Pressable
            onLongPress={() => jumpToLevel(levelN + 1)}
            delayLongPress={500}
            style={styles.debugBtn}
            testID="space-debug-next"
          >
            <Text style={styles.debugText}>
              DBG ▸ L{Math.min(LEVELS.length, levelN + 1)}
            </Text>
          </Pressable>
          {levelN > 1 ? (
            <Pressable
              onLongPress={() => jumpToLevel(levelN - 1)}
              delayLongPress={500}
              style={styles.debugBtn}
              testID="space-debug-prev"
            >
              <Text style={styles.debugText}>DBG ◂ L{levelN - 1}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {/* Touchdown Starfield Finale — a short cinematic window played
          after a successful L12 landing before the Mission Replay
          card. Star streaks elongate as the clock ticks down from
          TOUCHDOWN_FLOURISH_SEC to 0, then the recap takes over. */}
      {touchdownFlourish > 0 ? (
        <View style={styles.touchdownVeil} pointerEvents="none">
          {/* Streak layer — 24 pseudo-random lines radiating from
              the ship point. Length and opacity scale with progress. */}
          {Array.from({ length: 24 }).map((_, i) => {
            const prog =
              1 -
              Math.max(
                0,
                Math.min(1, touchdownFlourish / TOUCHDOWN_FLOURISH_SEC),
              );
            // prog goes 0 -> 1 across the flourish.
            const seed = (i + 1) * 0.1731;
            const ang = (pseudo(i * 7 + 3) - 0.5) * Math.PI * 2;
            const r0 = 24 + pseudo(i * 11 + 1) * 40;
            const r1 = r0 + 180 + prog * 280 + pseudo(i * 13 + 2) * 80;
            const cx = W / 2 + Math.cos(ang) * r0;
            const cy = H / 2 + Math.sin(ang) * r0;
            const ex = W / 2 + Math.cos(ang) * r1;
            const ey = H / 2 + Math.sin(ang) * r1;
            const len = Math.hypot(ex - cx, ey - cy);
            const theta = (Math.atan2(ey - cy, ex - cx) * 180) / Math.PI;
            const op = 0.25 + prog * 0.75 + pseudo(i * 19 + seed * 10) * 0.1;
            const thickness = 1.2 + prog * 1.6;
            // RN rotates around the view's centre, so place the streak
            // by its midpoint — otherwise the "radiating from centre"
            // illusion drifts toward the right edge as streaks lengthen.
            const mx = (cx + ex) / 2;
            const my = (cy + ey) / 2;
            return (
              <View
                key={`tstreak-${i}`}
                style={{
                  position: "absolute",
                  left: mx - len / 2,
                  top: my - thickness / 2,
                  width: len,
                  height: thickness,
                  backgroundColor: i % 3 === 0 ? "#FDE68A" : "#F5E9FF",
                  opacity: Math.min(1, op),
                  borderRadius: 1,
                  transform: [{ rotate: `${theta}deg` }],
                }}
              />
            );
          })}
          <View style={styles.touchdownCaptionBox} pointerEvents="none">
            <Text style={styles.touchdownEyebrow}>HOME COORDINATES</Text>
            <Text style={styles.touchdownTitle}>TOUCHDOWN</Text>
            <Text style={styles.touchdownSub}>
              {l12BranchActiveRef.current === true
                ? "Locked descent. Clean path."
                : "Blind descent. You made it."}
            </Text>
          </View>
        </View>
      ) : null}

      {/* Mission Replay — native card. The in-SVG rect was removed
          and the cockpit is pointerEvents="none", so the REPLAY /
          EXIT buttons inside <GameOverCard> catch taps directly. */}
      {gameOver && !mission ? (
        <View
          style={[StyleSheet.absoluteFill, { zIndex: 95, elevation: 95 }]}
          pointerEvents="box-none"
        >
          <GameOverCard
            reason={gameOver}
            recap={recap}
            fallbackLevel={levelN}
            fallbackLevelName={spec.name}
            fallbackScore={Math.floor(scoreRef.current)}
            viewportH={H}
            onReplay={reset}
            onExit={onExit}
          />
        </View>
      ) : null}

      {briefingPending ? (
        <ThrottleFloorBrief
          slug="space"
          accent="#1E1B4B"
          vehicle="shuttle"
          cta="LAUNCH"
          onReady={() => {
            briefingPendingRef.current = false;
            setBriefingPending(false);
          }}
        />
      ) : null}
    </View>
  );
}
