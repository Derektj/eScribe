// Land — the SALIHUB graph-paper landspeed F1 game.
// -----------------------------------------------------------------
// Cockpit-first by default (driver's POV with wheel + gauges +
// three mirrors framing the SVG track). A corner button flips to
// an exterior chase-cam that renders the souped-up F1 car behind
// the player.
//
// Controls (MGC default right-handed cluster):
//   • LEFT  cluster: BRAKE pedal (vertical) + level +/-
//                   buttons + LEFT BANK bar (steering).
//   • RIGHT cluster: THROTTLE (vertical, 0..1) + fwd/rev buttons
//                   + RIGHT BANK bar (steering).
//   • Both BANK bars steer the car left / right (combined).
//
// Scripted 9-level race:
//   L1 Prep (zigzag warm-up, 0 laps)
//   L2 Lights & go (lap 1 begins)
//   L3 Chicane trio + cruise (laps 1-3)
//   L4 Water + airborne straights (laps 4-6)
//   L5 Aggressive rivals (laps 7-11)
//   L6 Banked ends + push-off attempts (laps 12-14)
//   L7 Boxed-in attack + first mirror lost at lap 15 (laps 15-17)
//   L8 Bumper cars + both mirrors lost by lap 20 (laps 18-20)
//   L9 Final lap all-out (lap 21)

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
  Circle,
  Defs,
  G,
  Line,
  LinearGradient,
  Path,
  Pattern,
  Rect,
  Stop,
  Text as SvgText,
} from "react-native-svg";

import { useMGC, type MGCControlState } from "@/src/games/mgc/console";
import { haptic } from "@/src/games/space/haptics";
import { f1Cue } from "./hud/f1-sound";
import { LAND_LEVELS, landLevel, landThrottleFloor, isSegmentFinal, segmentFinalLap } from "./levels";
import { recordRun } from "./highscores";
import {
  ghostXAt,
  loadGhost,
  maybeSaveBestLap,
  maybeSaveBestRace,
  type GhostData,
  type GhostSample,
} from "./ghost";
import LandGameOverCard, {
  fmtLap,
  type LandBestMoment,
  type LandLevelStat,
  type LandLocalRank,
  type LandRecap,
} from "./game-over-card";
import CockpitView from "./cockpit-view";
import RacecarHero from "./racecar-hero";
import ThrottleFloorBrief from "@/src/games/common/throttle-floor-brief";
import { useEngineAudio } from "./engine-audio";
import { OvertakeMemory } from "./overtakes";
import {
  initChampionship,
  recordRace,
  standings,
  tireSpeedMul,
  tireGrip,
  TIRES,
  PIT_WINDOW_OPEN,
  PIT_WINDOW_CLOSE,
  pointsForPosition,
  type ChampionshipEntrant,
  type TireKind,
} from "./championship";
import PitStopModal from "./pit-stop-modal";
import { LandScene } from "./scenery";
import {
  gearFor,
  kmhFor,
  landEvent,
  onLandAction,
  publishLand,
  readLandInput,
  setLive,
} from "./hud/bus";
import StandingsOverlay from "./standings-overlay";
import {
  CAR_HW,
  CAR_LEN,
  LANES,
  REL,
  laneOf,
  pipsFor,
  resolveContact,
  separateRivals,
  type Body,
  type Contact,
} from "./physics";
import type { SceneFx } from "./scenery";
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

// Prep lane (L1) ends on the grid at ~8s even if the writer never
// pushes forward — the AI nudges the car to the line.
const PREP_SEC = 8;
// Lights sequence (L2): red → yellow → green across 3.5s.
const LIGHTS_SEC = 3.5;
// Base race pace — seconds per lap at throttle=1.
const BASE_LAP_SEC = 10;
// Width of the track ribbon in normalised units.
const TRACK_WIDTH = 0.72;
// Collision radius between our car and a rival (in pixel space).
const INVULN_SEC = 1.6;
// Our row down the road, in the game's 0..1 depth (rear axle).
const PLAYER_ROW = 0.7;

// ----------------------------------------------------------------- //
// Local types                                                       //
// ----------------------------------------------------------------- //

type Rival = {
  id: number;
  x: number;        // 0..1 world lane position
  y: number;        // 0..1 world depth
  vy: number;       // depth speed (down = toward us)
  color: string;
  aggressive: boolean;
  // Overtake-tracking helpers. When a rival crosses y >= 0.5 we
  // snapshot (entrySide, brakingPoint, playerLateral) into itself;
  // later, when the rival exits the bottom (y > 1.1) WITHOUT
  // colliding, we commit the snapshot to the overtake memory.
  // This is how L11's Grudge AI learns the player's moves.
  overtakeArmed?: boolean;
  overtakeSide?: -1 | 1;
  overtakeThrottle?: number;
  overtakePlayerX?: number;
  // ---- Solid-car model (see ./physics) ----
  /** Own forward speed (0..1.25). Depth moves by the gap to ours. */
  spd: number;
  /** The pace it settles back to after a hit or a launch. */
  base: number;
  /** Sideways velocity from hits, decays. */
  vx: number;
  /** Lane x it is steering toward. */
  tx: number;
  /** ms when it may next think about a lane change. */
  nextMoveMs: number;
  /** Seconds left on the hit wobble. */
  hitT: number;
  /** 0..1 body damage (smoke past 0.5, spins out at 1). */
  dmg: number;
  /** Livery. */
  accent: string;
  num: number;
  /** Has already made its one defensive move on us. */
  blocked?: boolean;
  /** True while braking (brake light on). */
  braking?: boolean;
  /** Lapped backmarker: passing it doesn't change position. */
  lapped?: boolean;
  /** Which side of us it is on for position counting. */
  ahead: boolean;
  /** Scripted attacker: steers into us until this time. */
  attackUntil?: number;
  attackRate?: number;
  /** Closest sideways gap while passing us (near-miss bonus). */
  minGap?: number;
  touched?: boolean;
  /** Spun out: slides off the road and stops counting. */
  out?: boolean;
  /** Coming up from behind to take a place. */
  charging?: boolean;
};

// Team liveries for the field: body, accent.
const LIVERIES: readonly [string, string][] = [
  ["#D62828", "#F4F1EC"],
  ["#1D4ED8", "#FACC15"],
  ["#F97316", "#1C1C20"],
  ["#FACC15", "#1D4ED8"],
  ["#7C3AED", "#F4F1EC"],
  ["#0E9F9A", "#F4F1EC"],
  ["#E11D74", "#1C1C20"],
  ["#F4F1EC", "#D62828"],
  ["#0F172A", "#F97316"],
  ["#65A30D", "#F4F1EC"],
  ["#0284C7", "#F4F1EC"],
];
// Cars in a race, us included.
const FIELD = 12;

type ScriptedCrash = {
  id: number;
  x: number;
  y: number;
  t: number;        // age in seconds
};

// L11 Grudge AI — a persistent, named rival that stays on-screen
// for all 3 laps of the duel and copies the player's past overtakes.
type GrudgeTactic = "LEFT_DIVE" | "RIGHT_DIVE" | "TAIL_RAM" | "RECOVER";
type GrudgeState = {
  x: number;              // 0..1 lateral
  y: number;              // 0..1 depth (0 = far ahead, 1 = at player)
  vy: number;             // depth speed
  tactic: GrudgeTactic;
  tacticStartedMs: number;
  tacticDurationMs: number;
  // Target lateral for the current tactic; the AI drifts x toward
  // this each frame while the tactic is active.
  targetX: number;
  // Player damage 0..1. Accrues on contact with Grudge; drives
  // top-speed penalty, dodge-window penalty, cockpit cracks + smoke,
  // and a DNF at 1.0.
  playerDamage: number;
  // Flash timer — >0 means we recently got clipped and the cockpit
  // paints a red impact tint.
  impactFlashMs: number;
};

// ----------------------------------------------------------------- //
// Component                                                         //
// ----------------------------------------------------------------- //

type Props = MissionProps & {
  state: MGCControlState | null;
  /** The Land console draws the HUD and owns the controls: hide the
   *  in-game strip, view toggle and debug jump, start in the chase
   *  camera, read wheel/pedals/boost from ./hud/bus and obey pause. */
  externalHud?: boolean;
};


const LAND_WIN = (r: string) => r.startsWith("Chequered flag");

export default function LandCanvas({
  state,
  mission,
  onMissionEnd,
  externalHud = false,
}: Props) {
  // Mission mode: one round of three levels (see salihub/missions).
  const [round] = useState(mission);
  const mgc = useMGC();
  // Hold the run still while the entrance countdown shows.
  const entranceHold = useEntranceHold();
  // QA fix: mgc context value changes identity on every level /
  // throttle / bank change; keep it in a ref so resetRun is stable.
  const mgcRef = useRef(mgc);
  mgcRef.current = mgc;
  // Race beeps go through Land's sound (so Pause mute/volume and the
  // Games switch apply); warnings keep their haptic pulse.
  const [beeps] = useState(() => ({
    play: (name: "alert" | "warn" | "chime" | "launch") => {
      f1Cue(name);
      if (name === "warn") haptic("warn");
      else if (name === "alert") haptic("medium");
    },
  }));
  const engine = useEngineAudio();

  // Measure play surface
  const [box, setBox] = useState({ w: 320, h: 180 });
  // Also keep a ref so the game-loop (which closes over its first
  // render) reads the current pixel size for collision checks even
  // after onLayout updates it.
  const boxRef = useRef(box);
  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    const next = { w: width, h: height };
    boxRef.current = next;
    setBox(next);
  }, []);

  // ---- Core state refs (game-loop mutations) ----
  const levelRef = useRef(1);
  const levelElapsedRef = useRef(0);
  const scoreRef = useRef(0);
  const livesRef = useRef(3);

  const carXRef = useRef(0.5);       // 0..1 lateral car position
  const speedRef = useRef(0);        // 0..1 (smoothed)
  const rpmRef = useRef(0);
  // L12 Championship — current tire grip multiplier (1.0 = dry
  // medium, ~1.1 soft, ~0.75 wet on dry, etc.). Set by L12's
  // runLevelLogic; read by the steering interpolator inside step().
  const steerGripRef = useRef(1.0);
  const trackScrollRef = useRef(0);  // how far the road has scrolled (for stripes)

  // Race timing
  const lapRef = useRef(0);          // current lap (0..21)
  const lapStartMsRef = useRef<number>(0);
  const lapTimesRef = useRef<number[]>([]);
  const bestLapMsRef = useRef<number | null>(null);
  const raceStartMsRef = useRef<number | null>(null);

  // Ghost playback — a translucent silhouette of the writer's best
  // lap (and, longer term, best full race). Loaded from AsyncStorage
  // on mount. `lapSamplesRef` is the active lap's rolling buffer;
  // `raceSamplesRef` is the full-race buffer. `lastSampleMsRef` makes
  // sure we only push ~12.5 samples/sec.
  const ghostRef = useRef<GhostData>({ bestLap: null, bestRace: null });
  const [, setGhostTick] = useState(0);
  const lapSamplesRef = useRef<GhostSample[]>([]);
  const raceSamplesRef = useRef<GhostSample[]>([]);
  const lastSampleMsRef = useRef<number>(0);

  // Rivals
  const rivalsRef = useRef<Rival[]>([]);
  const nextRivalIdRef = useRef(0);
  const invulnUntilRef = useRef(0);

  // Solid cars: our sideways bounce, car damage, camera shake and the
  // little effects (sparks, "+50" pops) the scene draws.
  const carVxRef = useRef(0);
  const steerVelRef = useRef(0);
  const camRef = useRef(0.5);
  const damageRef = useRef(0);
  const damageWarnRef = useRef(0);
  const lastContactMsRef = useRef<Map<number, number>>(new Map());
  const cleanSinceRef = useRef(0);
  const lastDamageMsRef = useRef(0);
  const shakeRef = useRef(0);
  const bounceRef = useRef(0);
  const impactRef = useRef(0);
  const slipRef = useRef(0);
  const fxRef = useRef<SceneFx[]>([]);
  const posRef = useRef(FIELD);
  const l10FinishPosRef = useRef(FIELD);
  const overtakesRef = useRef(0);
  const liveryRef = useRef(0);

  // Airborne for L4 water jumps — ramps up when crossing the water
  // spot at speed, lifts the player's car visual up + sideways drift.
  const airborneRef = useRef(0); // 0..1

  // Scripted dodge window: when a rival is actively pushing / boxing
  // the player must steer away (OR brake / throttle) within DODGE_SEC
  // to avoid a crash. Tracked by a ref so the loop can drain it.
  type DodgeEvent = {
    id: number;
    startedAt: number;    // ms epoch — moment the event fired
    expiresAt: number;    // ms epoch
    fromSide: "left" | "right";
    initialBank: number;  // bank at the moment the event fired
    initialThrottle: number;
    label: string;
    onFail: () => void;
    onSuccess: () => void;
    /** Cars whose contact fails the attack. */
    attackerIds?: number[];
  };
  const dodgeRef = useRef<DodgeEvent | null>(null);
  const DODGE_SEC = 1.6;
  // While a mirror-loss adjustment window is active (see
  // `mirrorAdjustUntilLapRef`), dodge events get 30% less time to
  // react — the surviving mirror didn't flag it as early. Returns
  // the effective dodge window in ms at the current frame.
  const dodgeWindowMs = () =>
    DODGE_SEC * 1000 * (mirrorAdjustActive() ? 0.7 : 1);

  // Scripted flags
  const lightsStartedAtRef = useRef<number | null>(null); // L2
  const l6PushFiredRef = useRef<Set<number>>(new Set()); // lap 12, 13
  const l6ExplosionShownRef = useRef(false); // lap 14
  const l7BoxAttemptsRef = useRef<Set<number>>(new Set()); // laps 16, 17
  const l7CrashShownRef = useRef(false);
  const l8BumpsRef = useRef<Set<number>>(new Set()); // laps 18, 19, 20
  const mirrorLeftRef = useRef(true);
  const mirrorRightRef = useRef(true);
  // Mirror-loss adjustment window. When a side mirror breaks, the
  // writer gets a 2-lap grace period where the SURVIVING mirrors
  // flicker (confused situational awareness) AND the DODGE window
  // for attacks is 30% shorter (the mirror would've flagged it
  // half a second earlier). Set to `lapRef + 2` at the moment of
  // loss; `mirrorAdjustActive()` computes the live flag.
  const mirrorAdjustUntilLapRef = useRef(0);
  const mirrorAdjustActive = () =>
    mirrorAdjustUntilLapRef.current > 0 &&
    lapRef.current < mirrorAdjustUntilLapRef.current;
  // Tick-driver for the mirror flicker (toggled at ~6Hz inside
  // CockpitView via a ref prop mirror; this lets the SVG mount
  // once and still blink when adjustment is active).
  const [mirrorFlickerPhase, setMirrorFlickerPhase] = useState(false);
  const mirrorFlickerLastRef = useRef(0);
  const floorStuckRef = useRef(false);

  // Scripted crash visuals
  const crashesRef = useRef<ScriptedCrash[]>([]);

  // Per-level accumulators
  const statsRef = useRef<Map<number, LandLevelStat>>(new Map());
  const momentsRef = useRef<LandBestMoment[]>([]);
  const levelScoreStartRef = useRef<Map<number, number>>(new Map());

  // L10 "Blind" — delayed pit radio queue. Threats detected on the
  // proximity arc get an interpretive radio call scheduled for 1.6s
  // later (simulating the engineer's reaction time). Each entry is
  // { fireAt, text }.
  const pitRadioQueueRef = useRef<{ fireAt: number; text: string }[]>([]);
  // Last angle sector we radio'd about, so we don't spam the same
  // threat every frame.
  const lastRadioSectorRef = useRef<string | null>(null);
  const lastRadioAtRef = useRef(0);

  // L11 "Grudge" — rolling 5-slot memory of the player's overtakes.
  // Updated by `stepRivals` whenever a rival exits off-bottom without
  // a collision (i.e. the player successfully went past it). Read by
  // the Grudge rival AI to pick which side to attack from and when
  // to push throttle. Persists across the session so a player who
  // reaches L11 directly from L10 brings their blind-race telemetry.
  const overtakeMemoryRef = useRef(new OvertakeMemory());

  // L11 persistent Grudge rival — a single, named adversary that
  // sticks with the player for all 3 laps of the duel. Null outside
  // L11.
  const grudgeRef = useRef<GrudgeState | null>(null);
  // Tick-driven re-render for the cockpit damage visuals. The
  // damage value itself lives on `grudgeRef.current.playerDamage`
  // but React can't see refs — we bump this state each time damage
  // crosses a tier threshold.
  const [damageTier, setDamageTier] = useState<0 | 1 | 2 | 3>(0);
  const damageTierRef = useRef<0 | 1 | 2 | 3>(0);

  // L12 Championship state — session-only, in-memory. Points &
  // positions accrue across the three elite races (L10 Blind, L11
  // Grudge, L12 Championship finale).
  const championshipRef = useRef<ChampionshipEntrant[]>(initChampionship());
  const [championship, setChampionship] = useState<ChampionshipEntrant[]>(
    championshipRef.current,
  );
  // L12 race tire + weather + pit-stop UI state. `wet` is rolled
  // once on L12 entry; `currentTire` defaults to MEDIUM. `lapOnTire`
  // tracks how many race laps have been run on the current tire so
  // wear-start can trigger at the right time.
  const currentTireRef = useRef<TireKind>("MEDIUM");
  const [currentTire, setCurrentTire] = useState<TireKind>("MEDIUM");
  const wetRef = useRef<boolean>(false);
  const [wet, setWet] = useState<boolean>(false);
  const lapOnTireStartRef = useRef<number>(0);
  const [pitOpen, setPitOpen] = useState<boolean>(false);
  const pitOpenRef = useRef<boolean>(false);
  const pittedRef = useRef<boolean>(false); // true once the player has made at least one pit stop
  // Live in-race positions for the L12 standings overlay. Index by
  // entrant id. Updated every ~500ms from stepChampionshipRivals.
  const livePositionsRef = useRef<Record<ChampionshipEntrant["id"], number>>({
    PLAYER: 1,
    R0: 2,
    R1: 3,
    R2: 4,
  });
  const [livePositions, setLivePositions] = useState<
    Record<ChampionshipEntrant["id"], number>
  >(livePositionsRef.current);
  const lastStandingsTickRef = useRef<number>(0);
  // Rival progress along the L12 race (laps completed, fractional).
  // Index 0..2 corresponds to R0 / R1 / R2. Updated each tick.
  const champRivalProgressRef = useRef<number[]>([0, 0, 0]);

  // UI state (re-render driver)
  const [, setTick] = useState(0);
  const [exteriorView, setExteriorView] = useState(externalHud);
  const exteriorRef = useRef(externalHud);
  exteriorRef.current = exteriorView;
  // Console HUD: pedal-driven throttle, gearbox, kerb + telemetry.
  const pedalRef = useRef(0);
  const gearRef = useRef(0);
  const lastShiftRef = useRef(0);
  const brakeStillRef = useRef(0);
  const onKerbRef = useRef(false);
  const lastPublishRef = useRef(0);
  useEffect(() => {
    if (!externalHud) return;
    return onLandAction((a) => {
      if (a === "camera") setExteriorView((v) => !v);
    });
  }, [externalHud]);
  const [brief, setBrief] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [, setFloorStuck] = useState(false);
  const [gameOverReason, setGameOverReason] = useState<string | null>(null);
  // Ref mirror so the game loop can short-circuit on the same frame
  // a fatal hit triggers (iter 41 minor polish).
  const gameOverReasonRef = useRef<string | null>(null);
  const [recap, setRecap] = useState<LandRecap | null>(null);
  // Pre-launch throttle-floor brief gate.
  const briefingPendingRef = useRef(true);
  const [briefingPending, setBriefingPending] = useState(true);
  // Lights stage: 0 none, 1 red, 2 yellow, 3 green. Mirror into a
  // ref so the game loop (which closes over the first render) can
  // read the latest stage without a stale-closure bug.
  const [lightsStage, setLightsStageState] = useState<0 | 1 | 2 | 3>(0);
  const lightsStageRef = useRef<0 | 1 | 2 | 3>(0);
  const setLightsStage = useCallback((n: 0 | 1 | 2 | 3) => {
    lightsStageRef.current = n;
    setLightsStageState(n);
  }, []);

  // Keep latest MGC state in a ref
  const stateRef = useRef<MGCControlState | null>(state);
  stateRef.current = state;

  // Reset
  const resetRun = useCallback(() => {
    levelRef.current = 1;
    levelElapsedRef.current = 0;
    scoreRef.current = 0;
    livesRef.current = 3;
    carXRef.current = 0.5;
    speedRef.current = 0;
    rpmRef.current = 0;
    trackScrollRef.current = 0;
    lapRef.current = 0;
    lapStartMsRef.current = 0;
    lapTimesRef.current = [];
    bestLapMsRef.current = null;
    raceStartMsRef.current = null;
    rivalsRef.current = [];
    nextRivalIdRef.current = 0;
    invulnUntilRef.current = 0;
    carVxRef.current = 0;
    steerVelRef.current = 0;
    camRef.current = 0.5;
    damageRef.current = 0;
    damageWarnRef.current = 0;
    lastContactMsRef.current = new Map();
    cleanSinceRef.current = 0;
    shakeRef.current = 0;
    bounceRef.current = 0;
    impactRef.current = 0;
    slipRef.current = 0;
    fxRef.current = [];
    posRef.current = FIELD;
    overtakesRef.current = 0;
    airborneRef.current = 0;
    dodgeRef.current = null;
    lightsStartedAtRef.current = null;
    l6PushFiredRef.current = new Set();
    l4AirMomentLoggedRef.current = false;
    airWasAirborneRef.current = false;
    l6ExplosionShownRef.current = false;
    l7BoxAttemptsRef.current = new Set();
    l7CrashShownRef.current = false;
    l8BumpsRef.current = new Set();
    mirrorLeftRef.current = true;
    mirrorRightRef.current = true;
    // iter 61 HIGH fix: blind-spot state must not carry across a
    // REPLAY. Without these resets the badge, flicker and 0.7x dodge
    // window penalty would leak into the next run (showing on L1-L2,
    // breaking the L6 push-off response window, etc.).
    mirrorAdjustUntilLapRef.current = 0;
    mirrorFlickerLastRef.current = 0;
    setMirrorFlickerPhase(false);
    // iter 63: clear L10 pit-radio queue too so a REPLAY after a
    // blind-race run doesn't fire stale radio lines on L1.
    pitRadioQueueRef.current = [];
    lastRadioSectorRef.current = null;
    lastRadioAtRef.current = 0;
    floorStuckRef.current = false;
    crashesRef.current = [];
    // iter 63 fix: stop the stereo engine drone on any REPLAY — a
    // run that ended inside L10 leaves both audio instances playing.
    engine.stop();
    // L11 Grudge cleanup — kill any lingering Grudge rival and reset
    // the damage tier HUD. Note: overtakeMemoryRef is intentionally
    // NOT cleared on resetRun — the memory is session-persistent so
    // the player who REMATCHES into a fresh run and later reaches
    // L11 still has their learnt moves.
    grudgeRef.current = null;
    damageTierRef.current = 0;
    setDamageTier(0);
    // L12 Championship reset on REPLAY — points zeroed, tire back to
    // Medium, pit UI closed, weather re-rolled on next L12 entry.
    championshipRef.current = initChampionship();
    setChampionship(championshipRef.current);
    currentTireRef.current = "MEDIUM";
    setCurrentTire("MEDIUM");
    wetRef.current = false;
    setWet(false);
    lapOnTireStartRef.current = 0;
    pitOpenRef.current = false;
    setPitOpen(false);
    pittedRef.current = false;
    champRivalProgressRef.current = [0, 0, 0];
    livePositionsRef.current = { PLAYER: 1, R0: 2, R1: 3, R2: 4 };
    setLivePositions(livePositionsRef.current);
    lastStandingsTickRef.current = 0;
    steerGripRef.current = 1.0;
    statsRef.current = new Map();
    momentsRef.current = [];
    levelScoreStartRef.current = new Map();
    // Ghost recorders — clear buffers but KEEP the loaded ghost so a
    // fresh run can race against it.
    lapSamplesRef.current = [];
    raceSamplesRef.current = [];
    lastSampleMsRef.current = 0;
    lapAccumRef.current = 0;
    setFloorStuck(false);
    setBrief(landLevel(1).intro);
    setWarning(null);
    gameOverReasonRef.current = null;
    setGameOverReason(null);
    setRecap(null);
    setLightsStage(0);
    lightsStageRef.current = 0;
    pedalRef.current = 0;
    gearRef.current = 0;
    brakeStillRef.current = 0;
    mgcRef.current.setHud({ score: 0, lives: 3 });
    mgcRef.current.setLevel(1);
    if (externalHud) publishLand({ over: false, damage: 0 });
  }, [setLightsStage, engine, externalHud]);

  useEffect(() => {
    resetRun();
    const t = setTimeout(() => setBrief(null), 3500);
    return () => clearTimeout(t);
  }, [resetRun]);

  // Load the ghost once on mount so the first lap can race against it.
  useEffect(() => {
    let alive = true;
    loadGhost().then((d) => {
      if (!alive) return;
      ghostRef.current = d;
      setGhostTick((n) => n + 1);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!warning) return;
    const t = setTimeout(() => setWarning(null), 2600);
    return () => clearTimeout(t);
  }, [warning]);

  const touchStat = useCallback((n: number, mutate: (s: LandLevelStat) => void) => {
    const m = statsRef.current;
    const prev = m.get(n) ?? {
      level: n,
      score: 0,
      lapsInLevel: 0,
      bestLapMs: null,
      reached: landLevel(n).name,
    };
    mutate(prev);
    m.set(n, prev);
  }, []);

  const triggerGameOver = useCallback(
    async (reason: string) => {
      if (gameOverReason) return;
      gameOverReasonRef.current = reason;
      if (externalHud) publishLand({ over: true });
      setGameOverReason(reason);
      setWarning(null);
      // iter 63 fix: cut the blind-race stereo drone immediately on
      // any run-ending event — otherwise the audio keeps looping
      // behind the debrief card.
      engine.stop();
      const stats = Array.from(statsRef.current.values()).sort(
        (a, b) => a.level - b.level,
      );
      const finalScore = Math.max(0, Math.round(scoreRef.current));
      const maxLevel = levelRef.current;
      const totalMs = raceStartMsRef.current
        ? ts() - raceStartMsRef.current
        : 0;
      const rankResp = await recordRun({
        score: finalScore,
        maxLevel,
        lapsCompleted: lapRef.current,
        bestLapMs: bestLapMsRef.current,
        totalRaceMs: totalMs,
        reason,
      }).catch(() => null);
      const rank: LandLocalRank | null = rankResp
        ? {
            slot: rankResp.slot,
            isNewRecord: rankResp.isNewRecord,
            previousBest: rankResp.previousBest?.score ?? null,
          }
        : null;
      setRecap({
        stats,
        moments: momentsRef.current.slice(0, 3),
        finalScore,
        maxLevel,
        lapsCompleted: lapRef.current,
        totalRaceMs: totalMs,
        bestLapMs: bestLapMsRef.current,
        rank,
      });
      // Ghost: on a clean chequered-flag finish, persist the full
      // race path if it beats the stored best. Any other ending (DNF,
      // crash, timeout) is a partial run and does not count.
      if (
        reason.startsWith("Chequered flag") &&
        raceSamplesRef.current.length > 1 &&
        totalMs > 0
      ) {
        const raceBuf = raceSamplesRef.current.slice();
        const laps = lapTimesRef.current.slice();
        void maybeSaveBestRace(raceBuf, totalMs, laps).then((saved) => {
          if (saved) {
            ghostRef.current = { ...ghostRef.current, bestRace: saved };
          }
        });
      }
    },
    [gameOverReason, engine],
  );

  // Game loop
  const rafRef = useRef<number | null>(null);
  const lastTimeRef = useRef(0);
  useEffect(() => {
    const loop = (t: number) => {
      const last = lastTimeRef.current || t;
      const dtMs = Math.min(64, t - last);
      const dt = dtMs / 1000;
      lastTimeRef.current = t;
      const held = externalHud && !!stateRef.current?.paused;
      if (!gameOverReason && !entranceHold.current && !briefingPendingRef.current && !held) tickGame(dt);
      setTick((n) => (n + 1) % 1_000_000);
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameOverReason]);

  // ---- Per-frame simulation ----
  const tickGame = (dt: number) => {
    const n = levelRef.current;
    const spec = landLevel(n);
    const raw = stateRef.current;
    if (!raw) return;

    // L12 pit-stop modal gate — if the pit UI is open, freeze every
    // simulation subsystem (rivals, laps, score, collisions) until
    // the player picks a tire or stays out.
    if (pitOpenRef.current) {
      return;
    }

    levelElapsedRef.current += dt;

    // Throttle floor enforcement — never during L1 (prep lane: the
    // writer is testing pedals; the AI nudges them to the grid) or
    // during L2 pre-green (red/yellow lights).
    const inPrep = n === 1;
    const inLights = n === 2 && lightsStageRef.current < 3;
    const noFloor = inPrep || inLights;
    const floor = landThrottleFloor(n);
    // Console HUD: the Gas pedal winds the throttle up while held;
    // lifting (or braking) lets it fall back to the level's floor,
    // never below it once the race is on (the MGC floor rule).
    const inp = externalHud ? readLandInput() : null;
    let s = raw;
    if (inp) {
      const floorNow = noFloor ? 0 : floor;
      let p = pedalRef.current;
      if (inp.gas && !inp.brake) p = Math.min(1, p + dt * 1.1);
      else if (inp.brake) p -= dt * 2.6;
      else p -= dt * 0.7;
      p = Math.max(floorNow, p);
      pedalRef.current = p;
      s = { ...raw, bank: inp.steer, throttle: p };
    }
    let effectiveThrottle = s.throttle;
    if (!noFloor && effectiveThrottle < floor) {
      effectiveThrottle = floor;
      if (!floorStuckRef.current) {
        floorStuckRef.current = true;
        setFloorStuck(true);
        setWarning("THROTTLE FLOOR · STUCK AT LEVEL MINIMUM");
        beeps.play("alert");
      }
    } else if (floorStuckRef.current && s.throttle >= floor) {
      floorStuckRef.current = false;
      setFloorStuck(false);
    }

    // Smooth speed toward target
    // Prep lane is a slow roll to the grid, not a sprint.
    let targetSpeed = inLights ? 0 : inPrep ? Math.min(0.4, effectiveThrottle) : effectiveThrottle;
    let response = 1.8;
    if (inp) {
      // Boost: ERS deploy, a short burst past full throttle.
      if (inp.boost && !inLights) {
        targetSpeed += 0.25;
        response = 2.6;
      }
      if (inp.brake) {
        response = 4;
        // Held at a standstill before the race: reverse gear.
        if (noFloor && !inLights && Math.abs(speedRef.current) < 0.03) {
          brakeStillRef.current += dt;
        }
        if (noFloor && !inLights && brakeStillRef.current > 0.35) {
          targetSpeed = -0.12;
          response = 1.4;
        }
      } else {
        brakeStillRef.current = 0;
        // Rolling backwards: the gas pedal brings it back first.
        if (speedRef.current < 0) response = 3;
      }
    }
    // Damage costs top speed (up to a fifth on a wrecked car);
    // tucking into a car's slipstream gives a little back.
    if (targetSpeed > 0) {
      targetSpeed *= 1 - 0.2 * damageRef.current;
      targetSpeed += 0.1 * slipRef.current;
    }
    speedRef.current += (targetSpeed - speedRef.current) * dt * response;
    rpmRef.current = Math.max(
      0,
      Math.min(1, Math.abs(speedRef.current) * 0.9 + Math.abs(s.bank) * 0.1),
    );

    // Steering — bank nudges carX, scaled by current tire grip
    // (L12 Championship). At default grip=1.0 behaviour is unchanged.
    // With the console wheel a car that is barely rolling turns less.
    const roll = inp
      ? 0.35 + 0.65 * Math.min(1, Math.abs(speedRef.current) / 0.4)
      : 1;
    // Steering moves the car directly; hits add a sideways velocity
    // on top that bleeds away, so a bump throws the car and it
    // settles. A badly damaged car wanders a little.
    // The car eases into a turn instead of snapping sideways, so
    // wheel and tilt input both feel smooth (about 0.1 s to build).
    const steerTarget = s.bank * 0.9 * steerGripRef.current * roll;
    const steerVel =
      steerVelRef.current + (steerTarget - steerVelRef.current) * (1 - Math.exp(-10 * dt));
    steerVelRef.current = steerVel;
    const wobble =
      damageRef.current > 0.5 && Math.abs(speedRef.current) > 0.2
        ? Math.sin(ts() / 260) * 0.05 * (damageRef.current - 0.5)
        : 0;
    let nx = carXRef.current + (steerVel + carVxRef.current + wobble) * dt;
    if (nx < 0.08 || nx > 0.92) {
      // The barrier: bounce back a little and scrub some speed.
      if (Math.abs(carVxRef.current) > 0.25) {
        carVxRef.current = -carVxRef.current * 0.4;
        shakeRef.current = Math.max(shakeRef.current, 0.35);
        speedRef.current *= 0.97;
        if (externalHud) landEvent("kerb");
      } else {
        carVxRef.current = 0;
      }
      nx = Math.max(0.08, Math.min(0.92, nx));
    }
    carXRef.current = nx;
    // Chase camera: follows the car across the road with a little lag,
    // so the car stays near the middle and the road slides under it.
    const camWant = 0.5 + (nx - 0.5) * 0.7;
    camRef.current += (camWant - camRef.current) * (1 - Math.exp(-5 * dt));
    carVxRef.current *= Math.exp(-4.5 * dt);
    if (Math.abs(carVxRef.current) < 0.002) carVxRef.current = 0;
    // Effects settle.
    shakeRef.current = Math.max(0, shakeRef.current - dt * 2.2);
    bounceRef.current = Math.max(0, bounceRef.current - dt * 2.4);
    impactRef.current = Math.max(0, impactRef.current - dt * 3);
    if (fxRef.current.length) {
      fxRef.current = fxRef.current
        .map((f) => ({ ...f, t: f.t + dt }))
        .filter((f) => f.t < (f.kind === "pop" ? 1.2 : 0.7));
    }
    // Clean driving slowly patches the car up (crew radio fix).
    if (damageRef.current > 0 && ts() - cleanSinceRef.current > 4000) {
      damageRef.current = Math.max(0, damageRef.current - dt * 0.02);
    }
    if (inp) {
      // Gearbox (sound, shift lights, haptics). A shift needs 160 ms
      // since the last one, so speed hovering at an edge can't chatter.
      const g = gearFor(speedRef.current);
      const now = ts();
      if (g.gear !== gearRef.current && now - lastShiftRef.current > 160) {
        const up = g.gear > gearRef.current;
        if (g.gear > 1 && up) landEvent("upshift");
        else if (!up && g.gear >= 1) landEvent("downshift");
        gearRef.current = g.gear;
        lastShiftRef.current = now;
      }
      setLive(speedRef.current, g.rpm, gearRef.current);
      // Kerb: one bump each time the car rides onto the edge.
      const onKerb = carXRef.current <= 0.085 || carXRef.current >= 0.915;
      if (onKerb && !onKerbRef.current && Math.abs(speedRef.current) > 0.1) {
        landEvent("kerb");
      }
      onKerbRef.current = onKerb;
    }

    // Track scroll proportional to speed. One lap = BASE_LAP_SEC
    // scaled by (1 / max(0.3, speed)).
    const lapProgressPerSec = speedRef.current / BASE_LAP_SEC;
    trackScrollRef.current = (trackScrollRef.current + speedRef.current * 360 * dt) % 1000;

    // Lap counter advances outside the prep + lights phases. Elite
    // tier (L10+) runs its own segment length (21 for Blind, 3 for
    // Grudge, future spec-driven for Championship) — use
    // segmentFinalLap so Grudge's 3-lap duel doesn't try to roll a
    // 21-lap counter.
    const segTotal = segmentFinalLap(n);
    if (!inPrep && !inLights && lapRef.current < segTotal) {
      // Fractional lap bookkeeping — use a separate accumulator
      lapAccumRef.current += lapProgressPerSec * dt;
      while (lapAccumRef.current >= 1 && lapRef.current < segTotal) {
        lapAccumRef.current -= 1;
        onLapComplete(n);
      }
    }

    // Ghost recording — grab a sample every ~80ms during live racing
    // (not prep, not lights, not gameover). Separate buffers for the
    // active lap and the full race so both ghosts can be saved.
    if (!inPrep && !inLights && !gameOverReasonRef.current && lapStartMsRef.current > 0) {
      const now = ts();
      if (now - lastSampleMsRef.current >= 80) {
        lastSampleMsRef.current = now;
        const lapT = now - lapStartMsRef.current;
        lapSamplesRef.current.push({ t: lapT, x: carXRef.current });
        if (raceStartMsRef.current !== null) {
          raceSamplesRef.current.push({
            t: now - raceStartMsRef.current,
            x: carXRef.current,
          });
        }
      }
    }

    // Per-tick base score
    const baseline = levelScoreStartRef.current.get(n) ?? 0;
    scoreRef.current += spec.scoreRate * speedRef.current * dt;
    touchStat(n, (st) => {
      st.score = Math.round(scoreRef.current - baseline);
      st.bestLapMs = bestLapMsRef.current;
    });

    // Level-specific logic
    runLevelLogic(n, spec, s, dt);

    // Step sprites + collisions
    stepRivals(dt);
    stepCrashes(dt);
    stepDodge(s);
    // Cars are solid all the time (no ghosting after a hit).
    checkCollisions();
    // Slipstream: tucked in a car-length or three behind someone.
    const tow = rivalsRef.current.some(
      (r) =>
        !r.out &&
        Math.abs(r.x - carXRef.current) < 0.1 &&
        PLAYER_ROW - r.y > CAR_LEN + 0.01 &&
        PLAYER_ROW - r.y < 0.32,
    );
    slipRef.current = Math.max(0, Math.min(1, slipRef.current + (tow ? dt * 1.2 : -dt * 1.6)));

    // If the collision just killed the player, stop advancing this
    // tick — otherwise the level can tick over behind the game-over
    // card (iter 41 minor). Push a final HUD sync first so the overlay
    // reflects the true SCORE/LIVES at the moment of death (iter 42).
    if (gameOverReasonRef.current) {
      mgc.setHud({
        score: Math.max(0, Math.round(scoreRef.current)),
        lives: pipsFor(damageRef.current),
      });
      return;
    }

    // Advance to next level when this level's finish-lap is reached.
    // L1 auto-advances on PREP_SEC; L2 on green + a short settling.
    // For L9 (last level of main race) and L10 (last level of blind
    // race), reaching endLap means SEGMENT FINISH — handled below
    // via the chequered-flag branch, NOT via advanceLevel. For non-
    // segment-final levels (L1-L8 within the main race) hitting
    // endLap rolls us into the next level without ending the race.
    const atEndLap = n >= 3 && lapRef.current >= spec.endLap;
    const readyToAdvance =
      (n === 1 && levelElapsedRef.current >= PREP_SEC) ||
      (n === 2 && lightsStageRef.current === 3 && levelElapsedRef.current >= LIGHTS_SEC + 0.5) ||
      (atEndLap && !isSegmentFinal(n));
    if (readyToAdvance && n < LAND_LEVELS.length) {
      advanceLevel();
    }

    // Finish line — race complete when this segment's final level
    // has crossed its final lap. For the main race that's L9/21;
    // for the blind race that's L10/21 (its own counter).
    const segLast = segmentFinalLap(n);
    if (isSegmentFinal(n) && lapRef.current >= segLast && !gameOverReason) {
      mgc.setHud({
        score: Math.max(0, Math.round(scoreRef.current)),
        lives: pipsFor(damageRef.current),
      });
      // Finishing position pays: +100 for every place above last.
      const fpos = posRef.current;
      if (n <= 10) scoreRef.current += (FIELD - fpos) * 100;
      if (n === 10) l10FinishPosRef.current = fpos;
      const finishMsg =
        n === 10
          ? `Chequered flag. Blind race survived in P${fpos}.`
          : n === 11
            ? "Chequered flag. Grudge broken."
            : n === 12
              ? (() => {
                  // Record final L12 positions into championship.
                  const pos = livePositionsRef.current;
                  const finalEntrants = recordRace(championshipRef.current, "L12", pos);
                  championshipRef.current = finalEntrants;
                  setChampionship(finalEntrants);
                  const playerPos = pos.PLAYER ?? 1;
                  const playerPts = pointsForPosition(playerPos);
                  const playerTotal = finalEntrants.find((e) => e.id === "PLAYER")?.points ?? 0;
                  // Who won the title? Use standings() so the champion
                  // check uses the same tiebreakers (L12 pos, then L10
                  // pos) as the standings overlay and debrief table.
                  const champ = standings(finalEntrants)[0];
                  if (champ.id === "PLAYER") {
                    return `Chequered flag. CHAMPION · P${playerPos} · +${playerPts} pts · ${playerTotal} total.`;
                  }
                  return `Chequered flag. P${playerPos} · +${playerPts} pts · ${playerTotal} total. ${champ.name} takes the title.`;
                })()
              : fpos === 1
                ? "Chequered flag. You WON the race!"
                : `Chequered flag. You finished P${fpos} of ${FIELD}.`;
      void triggerGameOver(finishMsg);
      return;
    }

    // Mirror flicker tick — toggles at ~6Hz while an adjustment
    // window is active, so the CockpitView mirror dots can blink
    // without re-mounting the SVG tree.
    if (mirrorAdjustActive()) {
      const nowMs = ts();
      if (nowMs - mirrorFlickerLastRef.current > 160) {
        mirrorFlickerLastRef.current = nowMs;
        setMirrorFlickerPhase((p) => !p);
      }
    }

    if (inp) publishTelemetry(n, spec, inPrep, inLights);

    mgc.setHud({
      score: Math.max(0, Math.round(scoreRef.current)),
      lives: pipsFor(damageRef.current),
    });
  };

  // Console HUD readouts, about ten times a second.
  const publishTelemetry = (
    n: number,
    spec: ReturnType<typeof landLevel>,
    inPrep: boolean,
    inLights: boolean,
  ) => {
    const now = ts();
    if (now - lastPublishRef.current < 100) return;
    lastPublishRef.current = now;
    const segTotal = segmentFinalLap(n);
    const raceLaps = Math.min(segTotal, lapRef.current + lapAccumRef.current);
    const prevEnd =
      n <= 2 || spec.startsNewRace ? 0 : landLevel(n - 1).endLap;
    let line = "Reach the checkpoint";
    let dist: number | null = null;
    let secs: number | null = null;
    let progress = 0;
    if (inPrep) {
      line = "Roll to the grid";
      secs = Math.max(0, Math.ceil(PREP_SEC - levelElapsedRef.current));
      progress = levelElapsedRef.current / PREP_SEC;
    } else if (n === 2) {
      line = inLights ? "Lights out. Hold for green" : "Green. Go, go, go";
      progress = lightsStageRef.current / 3;
    } else {
      // The goal, in one line: where we are and what to do next.
      const p = posRef.current;
      line =
        n === 11
          ? "Duel · survive the Grudge"
          : n === 12
            ? `Title race · P${livePositionsRef.current.PLAYER ?? 1} of 4`
            : p > 1
              ? `P${p} · overtake for P${p - 1}`
              : "P1 · hold off the pack";
      progress = (raceLaps - prevEnd) / Math.max(1, spec.endLap - prevEnd);
    }
    publishLand({
      line,
      dist,
      secs,
      lap: inPrep || inLights ? "" : `LAP ${Math.min(segTotal, lapRef.current + 1)} / ${segTotal}`,
      progress: Math.max(0, Math.min(1, progress)),
      kmh: kmhFor(speedRef.current),
      fuel: n <= 1 ? 1 : 1 - 0.92 * Math.max(0, Math.min(1, raceLaps / segTotal)),
      gear: gearRef.current,
      reversing: speedRef.current < -0.01,
      boostable: !inLights,
      cockpit: !exteriorRef.current,
      pos: n >= 2 && n <= 10 ? `P${posRef.current} / ${FIELD}` : "",
      damage: Math.round(damageRef.current * 50) / 50,
    });
  };

  const lapAccumRef = useRef(0);

  const onLapComplete = (n: number) => {
    const nowMs = ts();
    if (lapStartMsRef.current > 0) {
      const lapMs = nowMs - lapStartMsRef.current;
      lapTimesRef.current.push(lapMs);
      if (bestLapMsRef.current === null || lapMs < bestLapMsRef.current) {
        // Only log a "new best lap" moment when the improvement is
        // meaningful (>= 10ms); sub-10ms churn would otherwise crowd
        // out more interesting moments in the 3-slot debrief (iter
        // 42).
        const prev = bestLapMsRef.current;
        const meaningful = prev === null || prev - lapMs >= 10;
        bestLapMsRef.current = lapMs;
        if (meaningful) {
          momentsRef.current.push({
            label: "New best lap",
            detail: `Lap ${lapRef.current + 1} · ${fmtLap(lapMs)}`,
          });
        }
      }
      // Ghost: persist the lap buffer if it beats the stored best
      // (or if there is no stored best yet). The returned record is
      // the live ghost for the rest of this run.
      const lapBuf = lapSamplesRef.current.slice();
      void maybeSaveBestLap(lapBuf, lapMs).then((saved) => {
        if (saved) {
          ghostRef.current = { ...ghostRef.current, bestLap: saved };
        }
      });
    } else {
      // First lap starts now — racing has really begun. Only set the
      // race clock if the lights hadn't already armed it.
      if (raceStartMsRef.current === null) {
        raceStartMsRef.current = nowMs;
      }
    }
    lapStartMsRef.current = nowMs;
    lapRef.current += 1;
    lapSamplesRef.current = [];
    touchStat(n, (st) => {
      st.lapsInLevel += 1;
    });
    beeps.play("chime");
    if (externalHud) landEvent("lap");
  };

  // ---- Level-specific scripted events ----
  const runLevelLogic = (
    n: number,
    spec: ReturnType<typeof landLevel>,
    _s: MGCControlState,
    dt: number,
  ) => {
    switch (n) {
      case 1: {
        // Prep lane: no rivals, just the AI zigzag hint via the
        // brief banner. Spawn a sparse rival-car silhouette far
        // down the road so the writer sees the grid filling up.
        break;
      }
      case 2: {
        // Lights sequence
        if (lightsStartedAtRef.current === null) {
          lightsStartedAtRef.current = levelElapsedRef.current;
          // The grid: seven cars lined up ahead of us in two columns.
          // We start P8 and race them off the line.
          rivalsRef.current = [];
          const rows = [0.58, 0.49, 0.41, 0.33, 0.26, 0.2, 0.15];
          rows.forEach((y, i) => {
            const r = makeRival({
              x: i % 2 === 0 ? 0.33 : 0.67,
              y,
              spd: 0,
              aggressive: i < 3,
              ahead: true,
            });
            r.base = 0;
            r.nextMoveMs = ts() + 5000 + i * 600;
            rivalsRef.current.push(r);
          });
          posRef.current = rows.length + 1;
        }
        const t = levelElapsedRef.current - (lightsStartedAtRef.current ?? 0);
        const stage: 0 | 1 | 2 | 3 = t < 1 ? 1 : t < 2 ? 2 : t < LIGHTS_SEC ? 2 : 3;
        if (stage === 3 && lightsStageRef.current < 3) {
          setLightsStage(3);
          // Lights out: the grid launches, front cars a touch quicker.
          rivalsRef.current.forEach((r, i) => {
            r.base = 0.68 - i * 0.02 - Math.random() * 0.08;
          });
          beeps.play("launch");
          if (externalHud) landEvent("green");
          setBrief("GREEN — GO!");
          // Race clock starts the instant the lights go green so the
          // total race time is meaningful even if the writer wipes
          // out before the first lap completes.
          if (raceStartMsRef.current === null) {
            raceStartMsRef.current = ts();
          }
          setTimeout(() => setBrief(null), 1800);
        } else if (stage !== lightsStageRef.current) {
          setLightsStage(stage);
          if (externalHud) landEvent("red");
        }
        break;
      }
      case 3: {
        maybeSpawnRival(0.5, "#64748B", false, dt);
        break;
      }
      case 4: {
        maybeSpawnRival(0.6, "#64748B", false, dt);
        // Airborne over water — within the water band (y around
        // 0.45..0.55) at speed, the car lifts off visually.
        // trackScroll modulates where the water appears on screen.
        const inWaterBand = spec.sprites?.waterSpot
          ? ((trackScrollRef.current % 600) > 180 && (trackScrollRef.current % 600) < 360)
          : false;
        const targetAir = inWaterBand && speedRef.current > 0.55 ? 1 : 0;
        airborneRef.current += (targetAir - airborneRef.current) * dt * 2.5;
        if (airborneRef.current > 0.6 && !airWasAirborneRef.current) {
          airWasAirborneRef.current = true;
          beeps.play("chime");
          scoreRef.current += 30;
          // Log the "caught air" moment at most ONCE per run — the
          // water band can trigger many times across 21 laps, which
          // was crowding out the three-slot debrief (iter 42).
          if (!l4AirMomentLoggedRef.current) {
            l4AirMomentLoggedRef.current = true;
            momentsRef.current.push({
              label: "Caught air on the straight",
              detail: "L4 water-spot jump",
            });
          }
          setTimeout(() => { airWasAirborneRef.current = false; }, 2000);
        }
        break;
      }
      case 5: {
        maybeSpawnRival(0.75, "#B91C1C", true, dt);
        break;
      }
      case 6: {
        maybeSpawnRival(0.8, "#B91C1C", true, dt);
        // Push-off attempts on lap 12 + 13, explosion visual on 14
        if (
          (lapRef.current === 12 || lapRef.current === 13) &&
          !l6PushFiredRef.current.has(lapRef.current)
        ) {
          l6PushFiredRef.current.add(lapRef.current);
          setWarning("BULLY PUSHING! Steer away OR brake!");
          beeps.play("warn");
          const fromSide: "left" | "right" = carXRef.current < 0.5 ? "right" : "left";
          const until = ts() + dodgeWindowMs();
          const bully = spawnAttacker(fromSide === "right" ? 1 : -1, 0.11, until);
          dodgeRef.current = {
            id: nextRivalIdRef.current++,
            startedAt: ts(),
            expiresAt: until,
            fromSide,
            initialBank: _s.bank,
            initialThrottle: _s.throttle,
            label: mirrorAdjustActive() ? "BLIND · PUSH-OFF" : "PUSH-OFF",
            attackerIds: [bully.id],
            onFail: () => {
              setWarning(`SHOVED ON THE BANKING · LAP ${Math.max(1, lapRef.current)}`);
            },
            onSuccess: () => {
              scoreRef.current += 60;
              setBrief("Dodged the shove 👊");
              setTimeout(() => setBrief(null), 1500);
            },
          };
        }
        if (lapRef.current >= 14 && !l6ExplosionShownRef.current) {
          l6ExplosionShownRef.current = true;
          setBrief("One of them flew off the banking! 💥");
          crashesRef.current.push({
            id: nextRivalIdRef.current++,
            x: 0.12,
            y: 0.2,
            t: 0,
          });
          momentsRef.current.push({
            label: "Bully off the banking",
            detail: "L6 lap 14",
          });
          scoreRef.current += 120;
        }
        break;
      }
      case 7: {
        maybeSpawnRival(0.85, "#B91C1C", true, dt);
        if (lapRef.current === 15 && mirrorLeftRef.current && mirrorRightRef.current) {
          mirrorLeftRef.current = false;
          mirrorAdjustUntilLapRef.current = lapRef.current + 2;
          setWarning("MIRROR LOST — LEFT · BLIND SPOT");
          beeps.play("warn");
          momentsRef.current.push({
            label: "Lost the left mirror",
            detail: "L7 lap 15",
          });
        }
        if (
          lapRef.current === 16 &&
          !l7BoxAttemptsRef.current.has(lapRef.current)
        ) {
          l7BoxAttemptsRef.current.add(lapRef.current);
          setWarning("BOX-IN! Brake or boost out — don't hold!");
          beeps.play("warn");
          // Two rivals close in from both sides. Braking or boosting
          // takes us out of the squeeze; holding the line doesn't.
          const until = ts() + dodgeWindowMs();
          const leftR = spawnAttacker(-1, 0.085, until);
          const rightR = spawnAttacker(1, 0.085, until);
          if (Math.abs(leftR.x - rightR.x) < 0.2) {
            // Against a wall: the second one sits in front instead.
            rightR.x = carXRef.current;
            rightR.y = PLAYER_ROW - 0.3;
            rightR.ahead = true;
            rightR.spd = rightR.base = speedRef.current * 0.8;
            rightR.attackUntil = undefined;
          }
          const leftId = leftR.id;
          const rightId = rightR.id;
          dodgeRef.current = {
            id: nextRivalIdRef.current++,
            startedAt: ts(),
            expiresAt: until,
            fromSide: "left",
            initialBank: _s.bank,
            initialThrottle: _s.throttle,
            label: mirrorAdjustActive() ? "BLIND · BOX-IN" : "BOX-IN",
            attackerIds: [leftId, rightId],
            onFail: () => {
              setWarning(`SQUEEZED · LAP ${Math.max(1, lapRef.current)}`);
            },
            onSuccess: () => {
              scoreRef.current += 80;
              setBrief("You slipped out of the box!");
              setTimeout(() => setBrief(null), 1500);
            },
          };
        }
        if (lapRef.current >= 17 && !l7CrashShownRef.current) {
          l7CrashShownRef.current = true;
          setBrief("Attackers crashed into each other! 🔥");
          crashesRef.current.push({
            id: nextRivalIdRef.current++,
            x: 0.3,
            y: 0.35,
            t: 0,
          });
          crashesRef.current.push({
            id: nextRivalIdRef.current++,
            x: 0.65,
            y: 0.35,
            t: 0,
          });
          scoreRef.current += 180;
        }
        break;
      }
      case 8: {
        maybeSpawnRival(0.95, "#7F1D1D", true, dt);
        if (lapRef.current === 19 && mirrorLeftRef.current) {
          mirrorLeftRef.current = false;
          mirrorAdjustUntilLapRef.current = lapRef.current + 2;
          setWarning("MIRROR LOST — LEFT · BLIND SPOT");
          beeps.play("warn");
        }
        if (lapRef.current === 20 && mirrorRightRef.current) {
          mirrorRightRef.current = false;
          mirrorAdjustUntilLapRef.current = lapRef.current + 2;
          setWarning("MIRROR LOST — RIGHT · BLIND SPOT");
          beeps.play("warn");
          momentsRef.current.push({
            label: "Both mirrors gone, still racing",
            detail: "L8 lap 20",
          });
        }
        // Bumper cars: once a lap a rival swings in from the side.
        // Steer away or change pace to avoid the shunt.
        if (
          !dodgeRef.current &&
          !l8BumpsRef.current.has(lapRef.current) &&
          Math.random() < dt * 0.6
        ) {
          l8BumpsRef.current.add(lapRef.current);
          const side: -1 | 1 = carXRef.current < 0.5 ? 1 : -1;
          const until = ts() + dodgeWindowMs();
          const bumper = spawnAttacker(side, 0.13, until);
          setWarning(side > 0 ? "BUMPER CAR · RIGHT!" : "BUMPER CAR · LEFT!");
          beeps.play("warn");
          dodgeRef.current = {
            id: nextRivalIdRef.current++,
            startedAt: ts(),
            expiresAt: until,
            fromSide: side > 0 ? "right" : "left",
            initialBank: _s.bank,
            initialThrottle: _s.throttle,
            label: "BUMPER",
            attackerIds: [bumper.id],
            onFail: () => setWarning("BUMPED!"),
            onSuccess: () => {
              scoreRef.current += 50;
              setBrief("Bumper dodged");
              setTimeout(() => setBrief(null), 1200);
            },
          };
        }
        break;
      }
      case 9: {
        maybeSpawnRival(1.1, "#450A0A", true, dt);
        break;
      }
      case 10: {
        // L10 "Blind" — Elite Tier opener. 21-lap sprint with no
        // mirrors and no scripted lap-events. The hazard model:
        // heavier rival spawn, each new rival is "stealthed" (no
        // visible mirror warning — on L1-L9 the mirror SVG blinks
        // when a rival is spawned; here there IS no mirror). The
        // player relies on the proximity arc + stereo engine audio
        // + delayed pit-radio warnings to survive.
        maybeSpawnRival(Math.min(1.0, spec.sprites?.rival ?? 1.0), "#7C3AED", true, dt);

        // Start the stereo engine drone if it isn't already playing,
        // and push a (nearest-angle, nearest-nearness) tuple to it
        // so the hook can pan L/R each frame. (iter 63 HIGH fix:
        // previously the hook was created but never started / fed.)
        engine.start();
        if (rivalsRef.current.length > 0) {
          let nearestR = rivalsRef.current[0];
          for (const r of rivalsRef.current) {
            if (r.y > nearestR.y) nearestR = r;
          }
          const lateralA = nearestR.x - carXRef.current;
          const forwardA = Math.max(0.05, 1 - nearestR.y) * 0.6;
          // Map to driver-centric bearing: 0 = ahead, +pi/2 = right,
          // -pi/2 = left. When the rival is on the player's tail
          // (y > 0.95) we flip the bearing to the rear hemisphere
          // so the hook attenuates it as a "behind" sound.
          let bearing = Math.atan2(lateralA, forwardA);
          if (nearestR.y > 0.95) {
            // Rear hemisphere — add +/- pi preserving sign of lateral.
            bearing = (lateralA >= 0 ? Math.PI : -Math.PI) - bearing;
          }
          const nearness = Math.max(0, Math.min(1, nearestR.y));
          engine.update(bearing, nearness);
        } else {
          engine.update(0, 0);
        }

        // Delayed pit radio — scan the current rivals, pick the
        // nearest threat, and schedule a radio call ~1.6s out, so
        // the player has to interpret the arc THIS second and the
        // engineer catches up a beat later. Only one call every
        // ~2.5s to avoid spam.
        const nowMs = ts();
        if (
          rivalsRef.current.length > 0 &&
          nowMs - lastRadioAtRef.current > 2500
        ) {
          // Nearest rival in world coords — y higher = closer.
          let nearest = rivalsRef.current[0];
          for (const r of rivalsRef.current) {
            if (r.y > nearest.y) nearest = r;
          }
          // Only call it a threat when the rival is actually close
          // (within ~1.2 car-lengths behind / beside us).
          if (nearest.y > 0.45) {
            // Sector: left / right / behind (y > 0.95 counts as
            // "on your tail", else lateral by x < 0.5).
            const sector =
              nearest.y > 0.95
                ? "BEHIND"
                : nearest.x < 0.5
                  ? "LEFT"
                  : "RIGHT";
            // iter 63 LOW fix: allow repeat sector calls after a
            // longer gap (5s) so sustained attacks on the same side
            // DO get radio'd again.
            const sameAsLast = sector === lastRadioSectorRef.current;
            const longGap = nowMs - lastRadioAtRef.current > 5000;
            if (!sameAsLast || longGap) {
              lastRadioSectorRef.current = sector;
              lastRadioAtRef.current = nowMs;
              const msg =
                sector === "BEHIND"
                  ? "RADIO · heavy on your tail — brake late"
                  : sector === "LEFT"
                    ? "RADIO · attack from the LEFT — shut the door"
                    : "RADIO · attack from the RIGHT — shut the door";
              pitRadioQueueRef.current.push({
                fireAt: nowMs + 1600,
                text: msg,
              });
            }
          }
        }
        // Fire any pit-radio messages whose time has come.
        while (
          pitRadioQueueRef.current.length > 0 &&
          pitRadioQueueRef.current[0].fireAt <= nowMs
        ) {
          const call = pitRadioQueueRef.current.shift()!;
          setWarning(call.text);
          beeps.play("warn");
        }
        break;
      }
      case 11: {
        // L11 "The Grudge" — 3-lap duel. One persistent rival that
        // mimics the player's last 5 overtakes (entry side + braking
        // point). No scripted side-car spawns — the grudge IS the
        // hazard, and the player wins by surviving 3 clean laps.
        const g = grudgeRef.current;
        if (!g) break;
        const nowG = ts();
        // Tactic planner — pick a new tactic every tacticDurationMs
        // from the player's overtake memory.
        if (nowG - g.tacticStartedMs >= g.tacticDurationMs) {
          const ev = overtakeMemoryRef.current.pick();
          // Mirror-image attack: dive from the opposite side of the
          // player's playerLateral. This is "the grudge copies your
          // move back at you". Fall back to the raw entrySide if
          // the player was hugging centre.
          const mirroredSide: -1 | 1 =
            ev.playerLateral < 0.4
              ? 1
              : ev.playerLateral > 0.6
                ? -1
                : ev.entrySide;
          // ~40% chance to just ram from behind if the player's
          // recent overtakes were at high braking point (late/aggro).
          const ramBias = overtakeMemoryRef.current
            .snapshot()
            .reduce((s, e) => s + (e.brakingPoint > 0.8 ? 1 : 0), 0);
          const total = Math.max(1, overtakeMemoryRef.current.size());
          const ramRoll = Math.random() < ramBias / total;
          if (ramRoll) {
            g.tactic = "TAIL_RAM";
            g.targetX = carXRef.current;
            g.tacticDurationMs = 3200;
          } else if (Math.random() < 0.18) {
            g.tactic = "RECOVER";
            g.targetX = 0.5;
            g.tacticDurationMs = 1800;
          } else {
            g.tactic = mirroredSide === -1 ? "LEFT_DIVE" : "RIGHT_DIVE";
            // Dive offset tightened to 0.03 so the Grudge's final
            // targetX is inside the player's hit radius (0.03 * 442 =
            // ~13px, well inside CAR_RADIUS * 1.7 = 30.6px). Previous
            // 0.07 left a 30.9px gap and the dive never connected.
            g.targetX = mirroredSide === -1 ? carXRef.current - 0.03 : carXRef.current + 0.03;
            g.tacticDurationMs = 2800;
          }
          g.tacticStartedMs = nowG;
          // Radio echo of the grudge's memory-picked move. Keeps the
          // player oriented and signals the learning model.
          const radioMsg =
            g.tactic === "LEFT_DIVE"
              ? "GRUDGE · copying your LEFT dive"
              : g.tactic === "RIGHT_DIVE"
                ? "GRUDGE · copying your RIGHT dive"
                : g.tactic === "TAIL_RAM"
                  ? "GRUDGE · copying your late brake"
                  : "GRUDGE · falling back — resetting";
          setWarning(radioMsg);
          beeps.play("warn");
        }
        // Per-frame tactic motion:
        //   LEFT_DIVE / RIGHT_DIVE — grudge drifts to targetX, pushes
        //     y from mid depth toward the player (0.8+).
        //   TAIL_RAM — grudge slams toward player's x from behind
        //     (y approaches 1 fast).
        //   RECOVER — grudge drops back (y toward 0.3) and resets.
        // With solid cars the attacks are real moves: a dive first
        // pulls alongside with a gap, then chops across into our door;
        // a tail ram drops back past us in another lane, then lines up
        // behind and shoves. Each telegraphs before it lands.
        const px = carXRef.current;
        const sideOf = g.tactic === "LEFT_DIVE" ? -1 : 1;
        let aimX = g.targetX;
        let aimY = 0.28;
        let latRate = 0.45;
        if (g.tactic === "LEFT_DIVE" || g.tactic === "RIGHT_DIVE") {
          aimY = PLAYER_ROW;
          const alongside = Math.abs(g.y - PLAYER_ROW) < 0.06;
          aimX = px + sideOf * (alongside ? 0.12 : 0.3);
          latRate = alongside ? 0.4 : 0.7;
        } else if (g.tactic === "TAIL_RAM") {
          const behind = g.y > PLAYER_ROW + 0.14;
          aimY = behind ? PLAYER_ROW + 0.02 : 1.0;
          aimX = behind ? px : px + (g.x < px ? -0.3 : 0.3);
          latRate = behind ? 0.35 : 0.7;
        }
        aimX = Math.max(0.12, Math.min(0.88, aimX));
        const toTarget = aimX - g.x;
        g.x += Math.sign(toTarget) * Math.min(Math.abs(toTarget), latRate * dt);
        g.vy = (aimY - g.y) * (g.tactic === "RECOVER" ? 1.0 : 1.4);
        g.y = Math.max(0.05, Math.min(0.98, g.y + g.vy * dt));

        // Contact — the Grudge is a solid car like the rest: the two
        // cars bounce apart, we take damage (shared with every other
        // hit), and it backs off to plan its next move.
        if (airborneRef.current <= 0.6) {
          const me = speedRef.current;
          const pb: Body = {
            x: carXRef.current,
            y: PLAYER_ROW,
            spd: me,
            vx: steerVelRef.current + carVxRef.current,
          };
          const gb: Body = { x: g.x, y: g.y, spd: me - g.vy / REL, vx: 0 };
          const c = resolveContact(pb, gb);
          if (c) {
            carXRef.current = Math.max(0.08, Math.min(0.92, pb.x));
            speedRef.current = pb.spd;
            carVxRef.current = Math.max(-1.6, Math.min(1.6, pb.vx - steerVelRef.current));
            g.x = Math.max(0.1, Math.min(0.9, gb.x));
            g.y = gb.y;
            fxRef.current.push({ id: nextRivalIdRef.current++, kind: "spark", x: c.x, y: c.y, t: 0 });
            if (nowG > invulnUntilRef.current) {
              invulnUntilRef.current = nowG + 450;
              g.impactFlashMs = 350;
              g.tactic = "RECOVER";
              g.tacticStartedMs = nowG;
              g.tacticDurationMs = 1500;
              g.targetX = 0.5;
              shakeRef.current = Math.max(shakeRef.current, 0.5 + c.severity * 0.7);
              bounceRef.current = Math.max(bounceRef.current, 0.6 + c.severity * 0.4);
              impactRef.current = Math.max(impactRef.current, c.severity);
              if (externalHud) landEvent(c.severity > 0.45 ? "crash" : "bump");
              f1Cue(c.severity > 0.45 ? "crash" : "bump");
              const amt = 0.06 + c.severity * 0.12;
              setWarning(`GRUDGE HIT — DAMAGE +${Math.round(amt * 100)}%`);
              applyDamage(amt, "The Grudge wins.");
              if (gameOverReasonRef.current) return;
            }
          }
        }
        // Impact flash decay
        if (g.impactFlashMs > 0) {
          g.impactFlashMs = Math.max(0, g.impactFlashMs - dt * 1000);
        }
        // Damage is shared with the rest of the race (top-speed loss
        // is applied in tickGame).
        g.playerDamage = damageRef.current;
        break;
      }
      case 12: {
        // L12 "Championship" — 8-lap finale with a pit stop, tire
        // choice (Soft/Medium/Hard/Wet), live standings, and F1
        // points. The track is the same shape as the main race but
        // with denser rival spawns and a dedicated pit lane strip
        // on the left side between the pit window laps.

        // Normal rival spawns (softer than L8 — these are the three
        // named championship cars re-hashed into the pool).
        maybeSpawnRival(0.9, "#CBD5E1", true, dt);

        // Pit-window gating. The pit lane is "open" between
        // PIT_WINDOW_OPEN and PIT_WINDOW_CLOSE laps. If the player
        // crosses into the pit lane corridor (x < 0.12) during an
        // open window, we open the pit modal AND freeze their
        // car's forward progress briefly.
        const currentLap = lapRef.current;
        const inPitWindow =
          currentLap >= PIT_WINDOW_OPEN && currentLap <= PIT_WINDOW_CLOSE;
        if (
          inPitWindow &&
          !pittedRef.current &&
          !pitOpenRef.current &&
          carXRef.current < 0.14
        ) {
          pitOpenRef.current = true;
          setPitOpen(true);
          setWarning("PIT LANE · pick a tire");
          beeps.play("chime");
        }

        // Apply current tire's top-speed MUL + grip cap as a speed
        // ceiling. Lap-on-tire is computed relative to lapOnTireStart.
        const tireSpec = TIRES[currentTireRef.current];
        const lapOnTire = Math.max(0, currentLap - lapOnTireStartRef.current);
        const spdMul = tireSpeedMul(tireSpec, lapOnTire, wetRef.current);
        // Cap smoothed speed, so softs on lap 1 feel fast and softs
        // on lap 5 feel sluggish.
        if (speedRef.current > spdMul) speedRef.current = spdMul;
        // Grip influences bank sensitivity via steerGripRef (read by
        // the steering interpolator at the top of step()).
        steerGripRef.current = tireGrip(tireSpec, wetRef.current);

        // Championship rival AI — march them along the race based on
        // player-relative pace. The lead rival (R0) is ~2% faster
        // than the player at pace, R1 matches, R2 is ~3% slower.
        // This creates a dynamic P1-P4 battle driven by the player's
        // own throttle.
        const paceSamples = speedRef.current;
        champRivalProgressRef.current[0] += paceSamples * 1.02 * dt / 10;
        champRivalProgressRef.current[1] += paceSamples * 1.0 * dt / 10;
        champRivalProgressRef.current[2] += paceSamples * 0.97 * dt / 10;

        // Live standings — recompute every 500ms. Player's progress
        // is lapRef + lapAccumRef (fractional).
        const nowC = ts();
        if (nowC - lastStandingsTickRef.current > 500) {
          lastStandingsTickRef.current = nowC;
          const playerProgress = lapRef.current + lapAccumRef.current;
          const laps = [
            { id: "PLAYER" as const, p: playerProgress },
            { id: "R0" as const, p: champRivalProgressRef.current[0] },
            { id: "R1" as const, p: champRivalProgressRef.current[1] },
            { id: "R2" as const, p: champRivalProgressRef.current[2] },
          ].sort((a, b) => b.p - a.p);
          const nextPos: Record<ChampionshipEntrant["id"], number> = {
            PLAYER: 1,
            R0: 1,
            R1: 1,
            R2: 1,
          };
          laps.forEach((l, i) => {
            nextPos[l.id] = i + 1;
          });
          livePositionsRef.current = nextPos;
          setLivePositions(nextPos);
        }
        break;
      }
    }
  };

  // ---- Rival spawning ----
  const spawnTimerRef = useRef(0);
  const airWasAirborneRef = useRef(false);
  const l4AirMomentLoggedRef = useRef(false);
  const makeRival = (
    o: Partial<Rival> & { x: number; y: number; spd: number; aggressive: boolean },
  ): Rival => {
    const k = liveryRef.current++;
    const [body, accent] = LIVERIES[k % LIVERIES.length];
    return {
      id: nextRivalIdRef.current++,
      vy: 0,
      color: body,
      accent,
      num: 3 + ((k * 7) % 60),
      base: o.spd,
      vx: 0,
      tx: o.x,
      nextMoveMs: ts() + 1500 + Math.random() * 2000,
      hitT: 0,
      dmg: 0,
      ahead: o.y < PLAYER_ROW,
      ...o,
    };
  };

  // One new car at most per tick. Cars ahead are slower (we close on
  // them and have to get past); from mid-race on, a quicker car
  // sometimes comes past from behind, always in a lane away from us.
  // Spawns never wall off the road: no more than two cars near the
  // horizon, never in the same lane.
  const maybeSpawnRival = (rate: number, _color: string, aggressive: boolean, dt: number) => {
    if (rate <= 0) return;
    spawnTimerRef.current += dt;
    if (spawnTimerRef.current < 1 / rate) return;
    spawnTimerRef.current = 0;
    const n = levelRef.current;
    const live = rivalsRef.current.filter((r) => !r.out);
    // A clear, defined field: 12 cars in the race. Cars ahead of us
    // on the road are only ever the ones we still have to pass (we
    // are P5 -> at most 4 ahead), cars behind only the ones we have
    // passed. At P1 nobody new appears ahead; we defend the lead.
    const cap = Math.min(5, 2 + Math.floor(n / 4));
    if (live.length >= cap) return;
    const aheadNow = live.filter((r) => r.ahead && !r.lapped).length;
    const behindNow = live.filter((r) => !r.ahead && !r.lapped).length;
    const me = Math.max(0.4, speedRef.current, landThrottleFloor(n));
    // Leaders get hunted: the nearer the front, the more often a
    // quicker car charges up from behind to take the place.
    const chase = posRef.current <= 1 ? 0.3 : posRef.current <= 4 ? 0.22 : n >= 5 ? 0.12 : 0;
    const canAhead = aheadNow < posRef.current - 1;
    const canBehind = behindNow < FIELD - posRef.current;
    const fromBehind =
      n >= 3 && n !== 11 && canBehind && Math.random() < chase;
    if (!fromBehind && !canAhead) return;
    if (fromBehind) {
      let lane: number = LANES[0];
      let far = -1;
      for (const L of LANES) {
        const d = Math.abs(L - carXRef.current);
        if (d > far) {
          far = d;
          lane = L;
        }
      }
      const blocked = live.some((r) => r.y > 0.9 && Math.abs(r.x - lane) < 0.15);
      if (blocked) return;
      rivalsRef.current.push(
        makeRival({
          x: lane,
          y: 1.2,
          spd: me + 0.14 + Math.random() * 0.08,
          aggressive: false,
          ahead: false,
          charging: true,
        }),
      );
      return;
    }
    const nearTop = live.filter((r) => r.y < 0.32);
    if (nearTop.length >= 2) return;
    const free = LANES.filter((L) => !nearTop.some((r) => Math.abs(r.x - L) < 0.16));
    if (!free.length) return;
    const lane = free[Math.floor(Math.random() * free.length)];
    rivalsRef.current.push(
      makeRival({
        x: lane + (Math.random() - 0.5) * 0.05,
        y: -0.04,
        spd: me * (0.55 + Math.random() * 0.22),
        aggressive,
        ahead: true,
      }),
    );
  };

  const pop = (text: string, x: number, y: number, color = "#FFFFFF") => {
    fxRef.current.push({ id: nextRivalIdRef.current++, kind: "pop", x, y, t: 0, text, color });
  };

  const stepRivals = (dt: number) => {
    const now = ts();
    const me = speedRef.current;
    const px = carXRef.current;
    const s = stateRef.current;
    const keep: Rival[] = [];
    const all = rivalsRef.current;
    // On the grid before green everyone sits still together.
    const gridHold = levelRef.current === 2 && lightsStageRef.current < 3;
    for (const r of all) {
      if (gridHold) {
        r.spd = me;
        keep.push(r);
        continue;
      }
      r.hitT = Math.max(0, r.hitT - dt);
      // A charger that has got past us settles to just above our
      // pace, so a tow (slipstream) can take the place back.
      if (r.charging && r.y < PLAYER_ROW - 0.15) {
        r.charging = false;
        r.base = Math.max(0.35, me + 0.02);
      } else if (r.charging) {
        r.base = Math.max(r.base, me + 0.12);
      }
      // Pace: settle back to its own speed after a hit or launch.
      r.spd += (r.base - r.spd) * Math.min(1, dt * 0.7);
      let rate = 0.14;
      if (r.out) {
        // Spun out: slide off toward the grass and crawl.
        r.base = 0.12;
        r.tx = r.x < 0.5 ? 0.02 : 0.98;
        rate = 0.25;
      } else if (r.attackUntil) {
        if (now < r.attackUntil) {
          r.tx = px;
          rate = r.attackRate ?? 0.1;
        } else {
          // Attack over: peel away and drive off up the road.
          r.attackUntil = undefined;
          r.tx = px < 0.5 ? LANES[2] : LANES[0];
          r.base = me + 0.16;
        }
      } else if (
        r.aggressive &&
        !r.blocked &&
        r.ahead &&
        !r.lapped &&
        r.y > 0.3 &&
        r.y < PLAYER_ROW - 0.18 &&
        me > r.spd + 0.05 &&
        Math.abs(r.x - px) > 0.12 &&
        Math.abs(r.x - px) < 0.36 &&
        Math.random() < dt * 1.5
      ) {
        // One defensive move: it slides across to cover our line.
        r.blocked = true;
        r.tx = LANES[laneOf(px)];
        r.braking = true;
        setTimeout(() => {
          r.braking = false;
        }, 700);
      } else if (now > r.nextMoveMs) {
        r.nextMoveMs = now + 2000 + Math.random() * 2500;
        if (Math.random() < 0.4) {
          const li = laneOf(r.x);
          const cand = LANES[Math.max(0, Math.min(2, li + (Math.random() < 0.5 ? -1 : 1)))];
          const clash = all.some(
            (o) => o !== r && !o.out && Math.abs(o.y - r.y) < 0.2 && Math.abs(o.x - cand) < 0.16,
          );
          const intoUs = Math.abs(r.y - PLAYER_ROW) < 0.2 && Math.abs(px - cand) < 0.2;
          if (!clash && !intoUs) r.tx = cand;
        }
      }
      if (r.blocked && Math.abs(r.tx - r.x) > 0.02) rate = Math.max(rate, 0.26);
      const to = r.tx - r.x;
      r.x += Math.sign(to) * Math.min(Math.abs(to), rate * dt) + r.vx * dt;
      r.vx *= Math.exp(-4 * dt);
      r.x = r.out ? Math.max(-0.1, Math.min(1.1, r.x)) : Math.max(0.12, Math.min(0.88, r.x));
      if (!r.blocked || r.hitT > 0) r.braking = r.spd < r.base - 0.04;
      const prevY = r.y;
      r.y += (me - r.spd) * REL * dt;

      // Near-miss tracking while alongside.
      if (Math.abs(r.y - PLAYER_ROW) < CAR_LEN * 1.3) {
        r.minGap = Math.min(r.minGap ?? 1, Math.abs(r.x - px));
      }
      // Position: count every car we pass and every car that passes us.
      if (!r.lapped && !r.out) {
        if (r.ahead && r.y > PLAYER_ROW + CAR_LEN * 0.6) {
          r.ahead = false;
          posRef.current = Math.max(1, posRef.current - 1);
          overtakesRef.current += 1;
          f1Cue("pass");
          const close = !r.touched && (r.minGap ?? 1) < 2 * CAR_HW + 0.05;
          if (close) {
            scoreRef.current += 40;
            pop(`CLOSE! +40`, r.x, PLAYER_ROW - 0.12, "#FDE68A");
          } else {
            scoreRef.current += 15;
          }
          pop(`P${posRef.current}`, px, PLAYER_ROW - 0.22, "#86EFAC");
        } else if (!r.ahead && r.y < PLAYER_ROW - CAR_LEN * 0.6) {
          r.ahead = true;
          posRef.current = Math.min(FIELD, posRef.current + 1);
          f1Cue("pass");
          pop(`P${posRef.current}`, px, PLAYER_ROW - 0.22, "#FCA5A5");
        }
      }

      // Overtake memory for the L11 Grudge (see OvertakeMemory).
      if (!r.overtakeArmed && prevY < 0.5 && r.y >= 0.5) {
        r.overtakeArmed = true;
        r.overtakeSide = r.x < px ? -1 : 1;
        r.overtakeThrottle = Math.max(0, Math.min(1, s?.throttle ?? me));
        r.overtakePlayerX = px;
      }
      if (r.y > 1.32) {
        if (
          r.overtakeArmed &&
          !r.touched &&
          r.overtakeSide !== undefined &&
          r.overtakeThrottle !== undefined &&
          r.overtakePlayerX !== undefined
        ) {
          overtakeMemoryRef.current.push({
            entrySide: r.overtakeSide,
            brakingPoint: r.overtakeThrottle,
            playerLateral: r.overtakePlayerX,
            recordedAtMs: now,
          });
        }
        lastContactMsRef.current.delete(r.id);
        continue;
      }
      if (r.y < -0.2) {
        lastContactMsRef.current.delete(r.id);
        continue;
      }
      keep.push(r);
    }
    // AI cars never drive through each other either.
    for (let i = 0; i < keep.length; i++) {
      for (let j = i + 1; j < keep.length; j++) {
        separateRivals(keep[i], keep[j]);
      }
    }
    rivalsRef.current = keep;
  };

  const stepCrashes = (dt: number) => {
    const next: ScriptedCrash[] = [];
    for (const c of crashesRef.current) {
      const nt = c.t + dt;
      if (nt < 2.2) next.push({ ...c, t: nt });
    }
    crashesRef.current = next;
  };

  // Scripted attacks are real cars now: the attack is beaten when the
  // window runs out without the attacker touching us, and failed the
  // moment it makes contact (see onContact). On L11 the window
  // shrinks by up to 50% as damage climbs.
  const stepDodge = (_s: MGCControlState) => {
    const d = dodgeRef.current;
    if (!d) return;
    const now = ts();
    const dmg = damageRef.current;
    const window = d.expiresAt - d.startedAt;
    const adjustedExpires = d.startedAt + window * Math.max(0.5, 1 - dmg * 0.5);
    if (now > adjustedExpires) {
      dodgeRef.current = null;
      d.onSuccess();
      beeps.play("chime");
    }
  };

  const damageTierFor = (d: number): 0 | 1 | 2 | 3 =>
    d >= 0.85 ? 3 : d >= 0.5 ? 2 : d >= 0.25 ? 1 : 0;

  /** Adds car damage; wrecks the car at 100%. */
  const applyDamage = (amount: number, reason: string) => {
    if (gameOverReasonRef.current) return;
    damageRef.current = Math.min(1, damageRef.current + amount);
    cleanSinceRef.current = ts();
    const d = damageRef.current;
    const tier = damageTierFor(d);
    if (tier !== damageTierRef.current) {
      damageTierRef.current = tier;
      setDamageTier(tier);
    }
    if (grudgeRef.current) grudgeRef.current.playerDamage = d;
    if (d >= 1) {
      void triggerGameOver(`Debrief: car wrecked on lap ${lapRef.current + 1}. ${reason}`);
      return;
    }
    const warnAt = [0.35, 0.65, 0.85];
    const step = warnAt.filter((w) => d >= w).length;
    if (step > damageWarnRef.current) {
      damageWarnRef.current = step;
      setWarning(
        step === 1
          ? `DAMAGE ${Math.round(d * 100)}% · FRONT WING CRACKED`
          : step === 2
            ? `DAMAGE ${Math.round(d * 100)}% · SMOKING · KEEP IT CLEAN`
            : `CRITICAL ${Math.round(d * 100)}% · ONE MORE BIG HIT ENDS IT`,
      );
      beeps.play("alert");
    }
  };

  const onContact = (r: Rival, c: Contact) => {
    const now = ts();
    r.touched = true;
    r.hitT = 0.6;
    // An attacker that has landed its hit backs off.
    if (r.attackUntil && r.attackUntil > now) r.attackUntil = now;
    const last = lastContactMsRef.current.get(r.id) ?? 0;
    lastContactMsRef.current.set(r.id, now);
    cleanSinceRef.current = now;
    // Grinding door to door keeps throwing sparks.
    if (now - last > 120) {
      fxRef.current.push({ id: nextRivalIdRef.current++, kind: "spark", x: c.x, y: c.y, t: 0 });
    }
    if (now - last < 450) return;
    // Being sandwiched or grinding along two cars counts as one hit
    // at a time, so a squeeze never shreds the car in a blink.
    if (now - lastDamageMsRef.current < 400) return;
    lastDamageMsRef.current = now;
    const amt =
      c.kind === "rear"
        ? 0.04 + c.severity * 0.15
        : c.kind === "tail"
          ? 0.03 + c.severity * 0.08
          : 0.025 + c.severity * 0.08;
    shakeRef.current = Math.max(shakeRef.current, 0.35 + c.severity * 0.8);
    bounceRef.current = Math.max(bounceRef.current, 0.45 + c.severity * 0.55);
    impactRef.current = Math.max(impactRef.current, c.severity);
    const big = c.severity > 0.45;
    if (externalHud) landEvent(big ? "crash" : "bump");
    f1Cue(big ? "crash" : "bump");
    // The other car takes damage too and swerves away from us.
    r.dmg = Math.min(1, r.dmg + amt * 1.6);
    r.tx = LANES[Math.max(0, Math.min(2, laneOf(r.x) + (r.x >= carXRef.current ? 1 : -1)))];
    if (r.dmg >= 1 && !r.out) {
      r.out = true;
      r.base = 0.12;
      crashesRef.current.push({ id: nextRivalIdRef.current++, x: r.x, y: r.y, t: 0 });
      scoreRef.current += 100;
      pop("TAKEN OUT +100", r.x, r.y - 0.1, "#FDBA74");
      if (!r.lapped && r.ahead) {
        // A wrecked car ahead of us drops out of the order.
        posRef.current = Math.max(1, posRef.current - 1);
        r.lapped = true;
      }
    }
    const d = dodgeRef.current;
    if (d && (d.attackerIds ?? []).includes(r.id)) {
      dodgeRef.current = null;
      d.onFail();
    }
    applyDamage(
      amt,
      c.kind === "rear"
        ? "Ran into the back of a rival."
        : c.kind === "tail"
          ? "Hit from behind."
          : "Door-to-door contact.",
    );
  };

  const checkCollisions = () => {
    // Flying over the L4 water: nothing to hit.
    if (airborneRef.current > 0.6) return;
    const p: Body = {
      x: carXRef.current,
      y: PLAYER_ROW,
      spd: speedRef.current,
      vx: steerVelRef.current + carVxRef.current,
    };
    for (const r of rivalsRef.current) {
      const c = resolveContact(p, r);
      if (c) {
        onContact(r, c);
        if (gameOverReasonRef.current) break;
      }
    }
    carXRef.current = Math.max(0.08, Math.min(0.92, p.x));
    speedRef.current = p.spd;
    carVxRef.current = Math.max(-1.6, Math.min(1.6, p.vx - steerVelRef.current));
  };

  /** Puts a scripted attacker alongside us, on the side with room. */
  const spawnAttacker = (side: -1 | 1, rate: number, untilMs: number, dy = 0): Rival => {
    const px = carXRef.current;
    let x = px + side * 0.33;
    if (x < 0.12 || x > 0.88) x = px - side * 0.33;
    x = Math.max(0.12, Math.min(0.88, x));
    const r = makeRival({
      x,
      y: PLAYER_ROW + dy,
      spd: Math.max(0.3, speedRef.current),
      aggressive: true,
      ahead: dy < 0,
      lapped: true, // scripted cars don't change the running order
    });
    r.attackUntil = untilMs;
    r.attackRate = rate;
    r.color = "#7F1D1D";
    r.accent = "#FECACA";
    rivalsRef.current.push(r);
    return r;
  };

  const advanceLevel = useCallback((fromDebug: boolean = false) => {
    const prev = levelRef.current;
    // Mission mode: finishing the round's last level is a clear.
    if (round && prev >= round.last && round.last < LAND_LEVELS.length) {
      void triggerGameOver(MISSION_CLEARED);
      return;
    }
    const next = Math.min(LAND_LEVELS.length, prev + 1);
    if (next === prev) return;
    levelRef.current = next;
    levelElapsedRef.current = 0;
    invulnUntilRef.current = ts() + INVULN_SEC * 1000;
    if (externalHud) landEvent("level");
    // Clear carry-over rivals from the previous level so the first
    // post-transition frame can't collide with a stale L1/L2 spawn
    // right after the invuln window closes (iter 40 MEDIUM).
    // Exception: the grid we just launched off the line in L2 races
    // on into L3.
    if (!(prev === 2 && next === 3)) rivalsRef.current = [];
    // The crew patches the car up between levels.
    damageRef.current *= 0.5;
    damageWarnRef.current = [0.35, 0.65, 0.85].filter((w) => damageRef.current >= w).length;
    carVxRef.current = 0;
    // iter 61 MEDIUM fix: also clear any live dodge prompt. Scripted
    // attacks fired on the previous level's endLap (e.g. L7 lap 17
    // box-in) can still be in-flight when the frame advances the
    // level in the same tick; without this the dodge keeps ticking
    // after we've wiped its attacker rivals and auto-fails the
    // player in the new level.
    dodgeRef.current = null;
    // Debug long-press: bump lap counter to the entry lap of the
    // target level so scripted lap-based events (mirror loss at L7
    // lap 15, L8 lap 19/20, etc.) are reachable without playing
    // every intermediate lap. Natural progression still works —
    // this branch only fires when the caller passes fromDebug=true.
    if (fromDebug) {
      // Joining the race mid-way (a later Round): somewhere mid-pack.
      posRef.current = next >= 7 ? 5 : 7;
      const prevSpec = landLevel(Math.max(1, prev));
      lapRef.current = prevSpec.endLap;
      lapAccumRef.current = 0;
      lapStartMsRef.current = ts();
      // iter 61 LOW fix: if QA skipped past L2 (lights), the race
      // clock was never armed by the lights-GO branch, so the
      // post-race debrief showed TOTAL 0:00.0. Arm it here so the
      // debrief total is at least non-zero, even if slightly short.
      if (raceStartMsRef.current === null) {
        raceStartMsRef.current = ts();
      }
      // Clear scripted-event trackers that belong to earlier levels
      // so re-entering them (in a fresh run or jump-back) fires
      // their events again. Mostly matters for QA scenarios.
      l6PushFiredRef.current = new Set();
      l7BoxAttemptsRef.current = new Set();
      l8BumpsRef.current = new Set();
    }
    const spec = landLevel(next);
    // Elite-tier segment reset. When we're transitioning INTO a
    // level that opens a new race (L10 Blind, later L11 Grudge and
    // L12 Championship), wipe the lap counter, ghost buffers, dodge
    // and race clock so the new race counts from lap 0 with its
    // own best-lap and total-time. Stats and score carry over
    // across segments (session-only, in-memory).
    if (spec.startsNewRace) {
      // iter 67 fix: capture Grudge damage BEFORE any reset below
      // (the non-grudge else-branch nulls grudgeRef, which the L12
      // championship block needs to read for the L11 position).
      const carriedL11Damage = grudgeRef.current?.playerDamage ?? 0;
      // Every Elite race starts from the middle of a full grid.
      posRef.current = 8;
      lapRef.current = 0;
      lapAccumRef.current = 0;
      lapStartMsRef.current = ts();
      lapTimesRef.current = [];
      bestLapMsRef.current = null;
      // Fresh race clock for this segment — the debrief total ms
      // will show elapsed time in the blind race, not cumulative.
      // iter 63 MEDIUM fix: ARM the clocks right now so the first
      // blind lap is actually timed (previously both were cleared
      // and never set, giving TOTAL 0:00.0 and no lap times).
      raceStartMsRef.current = ts();
      lapSamplesRef.current = [];
      raceSamplesRef.current = [];
      lastSampleMsRef.current = 0;
      // Mirrors are gone and stay gone in the blind race — no
      // adjustment window, no flicker.
      mirrorLeftRef.current = false;
      mirrorRightRef.current = false;
      mirrorAdjustUntilLapRef.current = 0;
      setMirrorFlickerPhase(false);
      // Clear any carry-over sprite state / scripted-event flags.
      rivalsRef.current = [];
      crashesRef.current = [];
      dodgeRef.current = null;
      pitRadioQueueRef.current = [];
      lastRadioSectorRef.current = null;
      lastRadioAtRef.current = 0;
      // Clear any stale warning (e.g. "BUMPED!" from L8 during a
      // debug skip) so the first blind frame starts quiet.
      setWarning(null);
      // Give the player an awareness beat before blind racing
      // begins — longer invuln + a dedicated intro beep.
      invulnUntilRef.current = ts() + INVULN_SEC * 2 * 1000;
      // L11-specific: kill the Grudge (if any) and spawn fresh.
      // Otherwise clear it so L10 doesn't carry one.
      if (spec.theme === "grudge") {
        grudgeRef.current = {
          x: 0.5,
          y: 0.25,
          vy: 0,
          tactic: "RECOVER",
          tacticStartedMs: ts(),
          tacticDurationMs: 2500,
          targetX: 0.5,
          playerDamage: 0,
          impactFlashMs: 0,
        };
        damageTierRef.current = 0;
        setDamageTier(0);
      } else {
        grudgeRef.current = null;
        damageTierRef.current = 0;
        setDamageTier(0);
      }
      // L12-specific entry: compute finishing positions for the L10
      // (Blind) and L11 (Grudge) races based on race time + damage,
      // roll weather (60% dry / 40% wet), and reset tire & pit state.
      if (spec.theme === "championship") {
        // L10 position — the player finished the blind race by
        // reaching the chequered flag. AI rivals are ordered by a
        // simulated gap (the player's actual blind-race score vs a
        // smoothed baseline). Simplified: the player's L10 position
        // depends on how clean the run was — we award P1 if they
        // did not take a life hit in L10, P2 if a few hits, P3 if
        // three or more hits. Without a hard tracker, we approximate
        // via livesRef (3 = clean, 2 = light contact, <=1 = struggled).
        const l10Pos: 1 | 2 | 3 = l10FinishPosRef.current <= 3 ? 1 : l10FinishPosRef.current <= 6 ? 2 : 3;
        const l10Positions: Record<ChampionshipEntrant["id"], number> = {
          PLAYER: l10Pos,
          R0: l10Pos === 1 ? 2 : l10Pos === 2 ? 1 : 1,
          R1: l10Pos === 1 ? 3 : l10Pos === 2 ? 3 : 2,
          R2: l10Pos === 1 ? 4 : l10Pos === 2 ? 4 : 4,
        };
        // L11 position — player finished the Grudge race. We rank
        // by their damage at the finish. damage <= 0.25 = P1,
        // <= 0.5 = P2, <= 0.75 = P3, else P4 (but they survived).
        const l11Dmg = carriedL11Damage;
        const l11Pos: 1 | 2 | 3 | 4 =
          l11Dmg <= 0.25 ? 1 : l11Dmg <= 0.5 ? 2 : l11Dmg <= 0.75 ? 3 : 4;
        const l11Positions: Record<ChampionshipEntrant["id"], number> = {
          PLAYER: l11Pos,
          R0: l11Pos === 1 ? 2 : 1,
          R1: l11Pos === 1 || l11Pos === 2 ? 3 : 2,
          R2: l11Pos <= 3 ? 4 : 3,
        };
        let next = recordRace(championshipRef.current, "L10", l10Positions);
        next = recordRace(next, "L11", l11Positions);
        championshipRef.current = next;
        setChampionship(next);
        // Weather roll — 60% dry / 40% wet. Pit radio hints.
        const rainy = Math.random() < 0.4;
        wetRef.current = rainy;
        setWet(rainy);
        // Default tire = MEDIUM; wet default = WET if it's raining
        // at start. Give the player one lap before the pit window
        // opens so they can commit if they picked wrong.
        const startTire: TireKind = rainy ? "WET" : "MEDIUM";
        currentTireRef.current = startTire;
        setCurrentTire(startTire);
        lapOnTireStartRef.current = 0;
        pittedRef.current = false;
        pitOpenRef.current = false;
        setPitOpen(false);
        champRivalProgressRef.current = [0, 0, 0];
        // Reset damage on fresh car for L12.
        damageRef.current = 0;
        damageWarnRef.current = 0;
        damageTierRef.current = 0;
        setDamageTier(0);
        // Re-assigned here instead of relying on grudgeRef: the
        // championship car is fresh.
        grudgeRef.current = null;
        // Initial live positions (player starts P1 by rights, but
        // will be re-sorted every half-second as rivals catch up).
        livePositionsRef.current = { PLAYER: 1, R0: 2, R1: 3, R2: 4 };
        setLivePositions(livePositionsRef.current);
        lastStandingsTickRef.current = ts();
        setWarning(rainy ? "RAIN · wet track declared" : "CLEAR · dry track");
        setTimeout(() => setWarning(null), 2400);
      }
    }
    levelScoreStartRef.current.set(next, scoreRef.current);
    mgcRef.current.setLevel(next);
    setBrief(spec.intro);
    beeps.play("chime");
    setTimeout(() => setBrief(null), 3000);
  }, [beeps, round, triggerGameOver]);

  // Elite-tier handoff. Called when the player taps "ENTER BLIND"
  // on the L9 debrief — dismisses the game-over card and bumps us
  // into L10. advanceLevel handles the lap-counter reset.
  const enterElite = useCallback(() => {
    gameOverReasonRef.current = null;
    setGameOverReason(null);
    setRecap(null);
    if (externalHud) publishLand({ over: false });
    advanceLevel(false);
  }, [advanceLevel, externalHud]);

  // --- Mission hand-off --------------------------------------------
  // Levels 4 and 7 are entered mid-race (lap counter set the way the
  // race would have it); Level 10 starts a new race like the Elite
  // button does. In The Title (L10-L12) each chequered flag before
  // the last rolls straight into the next race.
  const jumpTo = useCallback(
    (lvl: number) => {
      levelRef.current = lvl - 1;
      advanceLevel(lvl - 1 !== 9);
    },
    [advanceLevel],
  );
  useMissionStart(round, jumpTo);
  const rollOn =
    !!round &&
    !!recap &&
    !!gameOverReason &&
    LAND_WIN(gameOverReason) &&
    recap.maxLevel < round.last;
  useEffect(() => {
    if (!rollOn) return;
    const t = setTimeout(enterElite, 1400);
    return () => clearTimeout(t);
  }, [rollOn, enterElite]);
  useMissionReport({
    mission: round,
    onMissionEnd,
    reason: rollOn ? null : gameOverReason,
    recap: rollOn ? null : recap,
    isWin: LAND_WIN,
  });

  // Render
  const spec = landLevel(levelRef.current);
  const trackLeft = (0.5 - TRACK_WIDTH / 2) * box.w;
  const trackRight = (0.5 + TRACK_WIDTH / 2) * box.w;
  // Stripe offset for scrolling "graph paper"
  const stripeOffset = trackScrollRef.current % 40;

  // Chicane zigzag factor — applied to kerbs on L3
  const chicanePhase = trackScrollRef.current / 100;
  const showChicanes = spec.sprites?.chicane;
  const showHairpin = levelRef.current === 4 && lapRef.current === 5;
  const showBanking = spec.sprites?.banking;
  // Banked tilt (visual) — slight rotation around the center during L6
  const bankTiltDeg = showBanking
    ? Math.sin((trackScrollRef.current / 400) * Math.PI * 2) * 7
    : 0;
  // Airborne lift of the player's car (0..~18px)
  const airLift = airborneRef.current * 22;
  // Chase-cam car size: fixed in the old console; in the framed
  // console window it scales with the window so it never crowds it.
  const heroW = externalHud
    ? Math.max(120, Math.min(220, box.w * 0.42, (box.h * 0.45 - 40) * (220 / 130)))
    : 220;
  const heroH = (heroW * 130) / 220;

  // Active dodge overlay progress (0..1 time remaining). Uses the
  // effective window (which may be shortened when a mirror-adjust
  // period is active) so the bar matches the actual reaction time.
  const dodge = dodgeRef.current;
  const dodgeTotalMs = dodge
    ? dodge.expiresAt - (dodge.expiresAt - dodgeWindowMs())
    : DODGE_SEC * 1000;
  const dodgeProgress = dodge
    ? Math.max(0, (dodge.expiresAt - ts()) / dodgeTotalMs)
    : 0;

  // The start/finish line comes up once a lap; on the deciding lap
  // (the race's last, or a Round's last) it carries the FINISH gantry.
  const finishLine = (() => {
    const n = levelRef.current;
    if (n === 1 || (n === 2 && lightsStage !== 3) || gameOverReason) return null;
    const segLast = segmentFinalLap(n);
    const last = isSegmentFinal(n)
      ? lapRef.current === segLast - 1
      : !!round && n === round.last && lapRef.current === landLevel(n).endLap - 1;
    const y = PLAYER_ROW - (1 - lapAccumRef.current) * 3;
    return y >= 0 ? { y, last } : null;
  })();

  return (
    <View style={styles.wrap} onLayout={onLayout}>
      {externalHud ? (
        <LandScene
          w={box.w}
          h={box.h}
          level={levelRef.current}
          wet={levelRef.current === 12 && wet}
          scroll={trackScrollRef.current}
          carX={carXRef.current}
          steer={readLandInput().steer}
          speed={speedRef.current}
          brake={readLandInput().brake}
          boost={readLandInput().boost}
          airLift={airLift}
          invuln={false}
          now={ts()}
          damage={damageRef.current}
          shake={shakeRef.current}
          bounce={bounceRef.current}
          slip={slipRef.current}
          fx={fxRef.current}
          finishY={finishLine?.y ?? null}
          finishGantry={!!finishLine?.last}
          showPlayer={exteriorView}
          rivals={rivalsRef.current}
          grudge={grudgeRef.current ? { x: grudgeRef.current.x, y: grudgeRef.current.y } : null}
          crashes={crashesRef.current}
          ghostX={null}
          cam={camRef.current}
          yaw={Math.max(-1.5, Math.min(1.5, (steerVelRef.current + carVxRef.current) / 0.9))}
          lightsStage={lightsStage}
          chicanes={!!showChicanes}
          banking={bankTiltDeg}
          water={!!spec.sprites?.waterSpot}
          hairpin={showHairpin}
          pitLane={
            levelRef.current === 12 &&
            lapRef.current >= PIT_WINDOW_OPEN &&
            lapRef.current <= PIT_WINDOW_CLOSE &&
            !pittedRef.current
          }
        />
      ) : (
      <Svg width="100%" height="100%" viewBox={`0 0 ${box.w} ${box.h}`}>
        <Defs>
          <LinearGradient id="landSky" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={spec.paperTop} />
            <Stop offset="1" stopColor={spec.paperBottom} />
          </LinearGradient>
          <Pattern id="graph" x="0" y="0" width="30" height="30" patternUnits="userSpaceOnUse">
            <Line x1="0" y1="0" x2="30" y2="0" stroke={spec.gridColor} strokeWidth={0.6} opacity={0.4} />
            <Line x1="0" y1="0" x2="0" y2="30" stroke={spec.gridColor} strokeWidth={0.6} opacity={0.4} />
          </Pattern>
        </Defs>

        {/* Paper background */}
        <Rect x={0} y={0} width={box.w} height={box.h} fill="url(#landSky)" />
        <Rect x={0} y={0} width={box.w} height={box.h} fill="url(#graph)" />

        {/* L12 Championship — wet-track blue wash overlay. */}
        {levelRef.current === 12 && wet ? (
          <Rect x={0} y={0} width={box.w} height={box.h} fill="#1E3A8A" opacity={0.22} />
        ) : null}

        {/* L12 Championship — pit lane indicator strip on the left
            side of the track, visible during the pit window. */}
        {levelRef.current === 12 &&
         lapRef.current >= PIT_WINDOW_OPEN &&
         lapRef.current <= PIT_WINDOW_CLOSE &&
         !pittedRef.current ? (
          <G>
            <Rect
              x={trackLeft - 22}
              y={box.h * 0.1}
              width={18}
              height={box.h * 0.8}
              fill="#F59E0B"
              opacity={0.22}
              stroke="#F59E0B"
              strokeWidth={1.5}
              strokeDasharray="6 4"
            />
            <SvgText fill="#F59E0B" fontSize={9} fontWeight="900" x={trackLeft - 20} y={box.h * 0.5}>
              PIT
            </SvgText>
          </G>
        ) : null}

        {/* Track ribbon — tilts on L6 banking. Grouped so we can
            apply a rotation visually without re-computing geometry. */}
        <G
          transform={
            showBanking
              ? `rotate(${bankTiltDeg} ${box.w * 0.5} ${box.h * 0.6})`
              : undefined
          }
        >
          <Path
            d={`
              M ${box.w * 0.35} 0
              L ${trackLeft} ${box.h}
              L ${trackRight} ${box.h}
              L ${box.w * 0.65} 0
              Z
            `}
            fill="#1F2937"
            opacity={0.9}
          />
          {/* Center dashed line (scrolls) */}
          {Array.from({ length: Math.ceil(box.h / 40) + 2 }).map((_, i) => (
            <Rect
              key={`dash-${i}`}
              x={box.w * 0.5 - 2}
              y={i * 40 - stripeOffset}
              width={4}
              height={20}
              fill="#FBBF24"
            />
          ))}

          {/* Chicane zigzag kerbs — alternating red/white blocks that
              scroll past, giving the illusion of three tight S-bends. */}
          {showChicanes
            ? Array.from({ length: Math.ceil(box.h / 60) + 2 }).map((_, i) => {
                const y = i * 60 - (trackScrollRef.current % 60);
                // Depth-based lane offset (perspective)
                const depth = Math.max(0.1, y / box.h);
                const lateralSwing =
                  Math.sin(chicanePhase + i * 0.9) * depth * 55;
                const color = i % 2 === 0 ? "#DC2626" : "#F3F4F6";
                return (
                  <Rect
                    key={`chic-${i}`}
                    x={box.w * 0.5 + lateralSwing - 22}
                    y={y}
                    width={44}
                    height={10}
                    fill={color}
                    stroke="#0F172A"
                    strokeWidth={1}
                  />
                );
              })
            : null}

          {/* Banking side rails — bright kerbs along the very edge
              when L6's banking is active. */}
          {showBanking ? (
            <>
              <Rect
                x={trackLeft - 10}
                y={0}
                width={10}
                height={box.h}
                fill="#DC2626"
              />
              <Rect
                x={trackRight}
                y={0}
                width={10}
                height={box.h}
                fill="#F3F4F6"
              />
            </>
          ) : null}

          {/* Side kerbs */}
          <Rect x={trackLeft - 6} y={0} width={6} height={box.h} fill="#DC2626" opacity={0.6} />
          <Rect x={trackRight} y={0} width={6} height={box.h} fill="#DC2626" opacity={0.6} />

          {/* Hairpin bend (L4) — paint a tight U shape at mid-depth. */}
          {showHairpin ? (
            <Path
              d={`
                M ${trackLeft + 20} ${box.h * 0.2}
                Q ${box.w * 0.5} ${box.h * 0.45} ${trackRight - 20} ${box.h * 0.2}
              `}
              fill="none"
              stroke="#F97316"
              strokeWidth={4}
              strokeDasharray="6 4"
            />
          ) : null}

          {/* Water spot on L4 — animated shimmer stripes */}
          {spec.sprites?.waterSpot ? (
            <G opacity={0.65}>
              <Rect
                x={trackLeft + 20}
                y={box.h * 0.45}
                width={trackRight - trackLeft - 40}
                height={34}
                fill="#38BDF8"
                rx={8}
              />
              {Array.from({ length: 4 }).map((_, i) => (
                <Line
                  key={`wave-${i}`}
                  x1={trackLeft + 24 + i * 20}
                  y1={box.h * 0.45 + 10 + ((trackScrollRef.current + i * 20) % 20)}
                  x2={trackLeft + 32 + i * 20}
                  y2={box.h * 0.45 + 14 + ((trackScrollRef.current + i * 20) % 20)}
                  stroke="#0EA5E9"
                  strokeWidth={2}
                />
              ))}
            </G>
          ) : null}
        </G>

        {/* Rivals */}
        {rivalsRef.current.map((r) => (
          <G key={`r-${r.id}`} transform={`translate(${r.x * box.w - 14} ${r.y * box.h})`}>
            <Rect x={0} y={0} width={28} height={40} rx={6} fill={r.color} stroke="#0F172A" strokeWidth={2} />
            <Rect x={2} y={8} width={24} height={10} fill="#1E293B" />
            <Circle cx={6} cy={36} r={4} fill="#0F172A" />
            <Circle cx={22} cy={36} r={4} fill="#0F172A" />
          </G>
        ))}

        {/* L11 Grudge rival — larger, deep-crimson silhouette with a
            red exhaust glow. Rendered only when grudgeRef is set. */}
        {grudgeRef.current ? (() => {
          const g = grudgeRef.current;
          const gx = g.x * box.w - 18;
          const gy = g.y * box.h - 4;
          return (
            <G key="grudge-car" transform={`translate(${gx} ${gy})`}>
              {/* Exhaust heat halo */}
              <Circle cx={18} cy={46} r={14} fill="#DC2626" opacity={0.35} />
              <Rect x={0} y={0} width={36} height={46} rx={7} fill="#7F1D1D" stroke="#FEF2F2" strokeWidth={2} />
              {/* Glare visor — black with red trim */}
              <Rect x={3} y={8} width={30} height={12} fill="#0F172A" stroke="#DC2626" strokeWidth={1.5} />
              {/* Wings */}
              <Rect x={-4} y={30} width={44} height={4} fill="#450A0A" />
              {/* Wheels */}
              <Circle cx={6} cy={42} r={5} fill="#0F172A" />
              <Circle cx={30} cy={42} r={5} fill="#0F172A" />
              {/* Name plate */}
              <Rect x={6} y={22} width={24} height={6} fill="#DC2626" />
            </G>
          );
        })() : null}

        {/* Scripted crash flashes */}
        {crashesRef.current.map((c) => (
          <G key={`c-${c.id}`} transform={`translate(${c.x * box.w} ${c.y * box.h})`}>
            <Circle r={28 - c.t * 10} fill="#F97316" opacity={Math.max(0, 1 - c.t / 2.2)} />
            <Circle r={14 - c.t * 5} fill="#FBBF24" opacity={Math.max(0, 1 - c.t / 2.2)} />
            <SvgText fill="#0F172A" fontSize={18} fontWeight="900" x={-8} y={6}>!</SvgText>
          </G>
        ))}

        {/* Lights panel on L2 */}
        {levelRef.current === 2 ? (
          <G transform={`translate(${box.w * 0.5 - 36} ${box.h * 0.18})`}>
            <Rect x={-6} y={-6} width={84} height={34} fill="#0F172A" stroke="#F3F4F6" strokeWidth={2} rx={8} />
            <Circle cx={10} cy={11} r={9} fill={lightsStage >= 1 ? "#DC2626" : "#1E293B"} />
            <Circle cx={36} cy={11} r={9} fill={lightsStage >= 2 ? "#FBBF24" : "#1E293B"} />
            <Circle cx={62} cy={11} r={9} fill={lightsStage >= 3 ? "#15803D" : "#1E293B"} />
          </G>
        ) : null}

        {/* Ghost — faint silhouette of the writer's best lap. Loops
            each lap so the current run always has something to race
            against once a single clean lap has been stored. Rendered
            in BOTH cockpit and exterior views (the chase-cam hero
            sits above the track, so the ghost reads as another car
            on the road). */}
        {(() => {
          const g = ghostRef.current.bestLap;
          const inPrepNow = levelRef.current === 1;
          const inLightsNow = levelRef.current === 2 && lightsStageRef.current !== 3;
          if (
            !g ||
            g.samples.length < 2 ||
            inPrepNow ||
            inLightsNow ||
            lapStartMsRef.current <= 0 ||
            gameOverReason
          ) {
            return null;
          }
          const tLap = ts() - lapStartMsRef.current;
          const loopedT = g.timeMs > 0 ? tLap % g.timeMs : tLap;
          const gx = ghostXAt(g.samples, loopedT);
          const dx = gx * box.w - 18;
          const dy = box.h * 0.66 - airLift;
          return (
            <G
              transform={`translate(${dx} ${dy})`}
              opacity={exteriorView ? 0.42 : 0.32}
              testID="land-ghost-car"
            >
              <Rect
                x={0}
                y={0}
                width={36}
                height={14}
                rx={4}
                fill="#86EFAC"
                stroke="#15803D"
                strokeWidth={2}
              />
            </G>
          );
        })()}

        {/* Player car (exterior view) */}
        {exteriorView ? null : (
          /* In cockpit view we still show a tiny silhouette of the
             car nose at the bottom-centre of the track so the player
             has a target to steer toward. Rises up when "airborne". */
          <G transform={`translate(${carXRef.current * box.w - 18} ${box.h * 0.66 - airLift})`}>
            <Rect x={0} y={0} width={36} height={14} rx={4} fill="#15803D" stroke="#0F172A" strokeWidth={2} />
            {airLift > 4 ? (
              <G opacity={0.4}>
                <Line x1={0} y1={18} x2={-6} y2={24} stroke="#0F172A" strokeWidth={2} />
                <Line x1={36} y1={18} x2={42} y2={24} stroke="#0F172A" strokeWidth={2} />
              </G>
            ) : null}
          </G>
        )}
      </Svg>
      )}

      {/* Exterior chase-cam overlay */}
      {exteriorView && !externalHud ? (
        <View
          pointerEvents="none"
          style={[
            styles.exteriorOverlay,
            {
              left: externalHud
                ? Math.max(4, Math.min(box.w - heroW - 4, carXRef.current * box.w - heroW / 2))
                : carXRef.current * box.w - heroW / 2,
              top: box.h * 0.55,
              transform: externalHud
                ? [{ rotate: `${readLandInput().steer * 5}deg` }]
                : undefined,
            },
          ]}
        >
          <RacecarHero
            width={heroW}
            height={heroH}
            accent="#15803D"
            leftMirror={mirrorLeftRef.current}
            rightMirror={mirrorRightRef.current}
            showShadow={false}
          />
        </View>
      ) : null}

      {/* Cockpit chrome overlay (default) */}
      {!exteriorView ? (
        <CockpitView
          width={box.w}
          height={box.h}
          state={state}
          speed={speedRef.current}
          rpm={rpmRef.current}
          lap={lapRef.current}
          totalLaps={segmentFinalLap(levelRef.current)}
          levelN={levelRef.current}
          levelName={spec.name}
          levelTargetLap={spec.endLap}
          bestLapText={fmtLap(bestLapMsRef.current)}
          warning={null /* hoisted to a top-level banner so EXTERIOR sees it too */}
          leftMirror={mirrorLeftRef.current}
          rightMirror={mirrorRightRef.current}
          mirrorAdjustActive={mirrorAdjustActive()}
          mirrorFlickerPhase={mirrorFlickerPhase}
          blindMode={spec.sprites?.blind === true}
          proximityBlips={
            spec.sprites?.blind
              ? rivalsRef.current
                  .filter((r) => r.y > 0.1 && r.y < 1.05)
                  .map((r) => {
                    // Player-centric lateral offset, clamped. In this
                    // game's simplified lane+depth model rivals come
                    // from "in front" (y=0 far, y=1 at player) with
                    // x in 0..1 — convert to a forward-hemisphere
                    // bearing (-pi/2..+pi/2) via atan2 over (lateral,
                    // forward-depth). As depth approaches 1 the
                    // bearing fans out to the flanks.
                    const lateral = r.x - carXRef.current;
                    const forward = Math.max(0.05, 1 - r.y) * 0.6;
                    const angle = Math.atan2(lateral, forward);
                    // Distance 0..1 where 1 = right at the player.
                    const distance = Math.max(0, Math.min(1, r.y));
                    // Severity: anything past y=0.75 is red (imminent),
                    // 0.5-0.75 amber, else distant purple.
                    const severity =
                      r.y > 0.75 ? 1 : r.y > 0.5 ? 0.5 : 0.15;
                    return {
                      id: r.id,
                      angle,
                      distance,
                      severity,
                    };
                  })
              : []
          }
          damageTier={damageTier}
          damagePct={damageRef.current}
          impactFlash={impactRef.current > 0.2}
        />
      ) : null}

      {/* Lap + best-lap mini HUD — rendered ONLY in EXTERIOR view,
          since the cockpit's own lap chip (inside CockpitView) now
          carries the same info with richer styling. In cockpit mode
          this strip would overlap the lap chip and BLIND SPOT badge
          at narrow landscape widths (iter 61 LOW fix). */}
      {exteriorView && !externalHud ? (
        <View style={styles.hudStrip} pointerEvents="none" testID="land-hud-strip">
          <Text style={styles.hudItem}>
            {lapRef.current === 0
              ? "WARM-UP"
              : `L${levelRef.current} · LAP ${lapRef.current}/${spec.endLap}`}
          </Text>
          <Text style={styles.hudDivider}>·</Text>
          <Text style={styles.hudItem}>
            RACE {lapRef.current}/{segmentFinalLap(levelRef.current)}
          </Text>
          <Text style={styles.hudDivider}>·</Text>
          <Text style={styles.hudItem}>
            BEST {fmtLap(bestLapMsRef.current)}
          </Text>
        </View>
      ) : null}

      {/* Warning banner — hoisted here so it's visible in both
          EXTERIOR and COCKPIT views. */}
      {warning ? (
        <View style={[styles.warnBanner, externalHud && { top: 112 }]} pointerEvents="none" testID="land-warn-banner">
          <Text style={styles.warnBannerText}>{warning}</Text>
        </View>
      ) : null}

      {/* Brief banner */}
      {brief ? (
        <View style={[styles.briefBanner, externalHud && { top: 70 }]} pointerEvents="none" testID="land-brief-banner">
          <Text style={styles.briefBannerText}>{brief}</Text>
        </View>
      ) : null}

      {/* Dodge-window ring — a bright pill with a shrinking bar
          showing how much time is left to steer / brake / accel out
          of the attack. */}
      {dodge ? (
        <View style={[styles.dodgePill, externalHud && { top: 104 }]} pointerEvents="none" testID="land-dodge-pill">
          <Text style={styles.dodgePillText}>
            {dodge.label} — DODGE NOW!
          </Text>
          <View style={styles.dodgeBarTrack}>
            <View
              style={[
                styles.dodgeBarFill,
                { width: `${Math.round(dodgeProgress * 100)}%` },
              ]}
            />
          </View>
        </View>
      ) : null}

      {/* Airborne banner — flashes while the car is off the ground */}
      {airborneRef.current > 0.6 ? (
        <View style={styles.airBanner} pointerEvents="none">
          <Text style={styles.airBannerText}>AIRBORNE!</Text>
        </View>
      ) : null}

      {/* View toggle — hidden once the debrief card takes over so
          it can't sit on top of REPLAY / EXIT. */}
      {!gameOverReason && !externalHud ? (
        <Pressable
          style={styles.viewToggle}
          onPress={() => { feel("select"); setExteriorView((v) => !v); }}
          hitSlop={12}
          testID="land-view-toggle"
        >
          <Text style={styles.viewToggleText}>
            {exteriorView ? "COCKPIT" : "EXTERIOR"}
          </Text>
        </Pressable>
      ) : null}

      {/* Debug-next long-press — QA / testing helper. Long-press
          (650ms) to jump to the next level, with the lap counter
          bumped to the entry lap so scripted lap-based events are
          immediately reachable. Hidden once the race is over. */}
      {__DEV__ && !gameOverReason && !externalHud && levelRef.current < LAND_LEVELS.length ? (
        <Pressable
          style={styles.debugJump}
          onLongPress={() => advanceLevel(true)}
          delayLongPress={600}
          hitSlop={8}
          testID="land-debug-next"
        >
          <Text style={styles.debugJumpText}>
            DBG ▸ L{levelRef.current + 1}
          </Text>
        </Pressable>
      ) : null}

      {/* L12 Championship — live standings overlay (top-right).
          Hidden outside L12 and once game over fires. */}
      {levelRef.current === 12 && !gameOverReason ? (
        <StandingsOverlay
          entrants={championship}
          currentRacePositions={livePositions}
        />
      ) : null}

      {/* L12 Championship — pit-stop tire modal. Opens when the
          player enters the pit lane (carX < 0.14) during the
          pit window. Freezes the game loop while open via the
          `pitOpenRef` gate. */}
      {pitOpen && levelRef.current === 12 ? (
        <PitStopModal
          wet={wet}
          currentTire={currentTire}
          onPick={(kind) => {
            currentTireRef.current = kind;
            setCurrentTire(kind);
            lapOnTireStartRef.current = lapRef.current;
            pittedRef.current = true;
            pitOpenRef.current = false;
            setPitOpen(false);
            // Pit stop bleeds speed briefly (2.5s re-launch feel).
            speedRef.current = 0.4;
            // Short invuln on exit so cars re-passing don't instantly
            // smash the stationary player.
            invulnUntilRef.current = ts() + 1500;
            // Bump player back onto the racing line.
            carXRef.current = 0.3;
            setWarning(`PIT · fitted ${kind} tires`);
            beeps.play("chime");
            setTimeout(() => setWarning(null), 2200);
          }}
          onCancel={() => {
            pittedRef.current = true;
            pitOpenRef.current = false;
            setPitOpen(false);
            setWarning("STAYED OUT · committed to current tire");
            setTimeout(() => setWarning(null), 2000);
          }}
        />
      ) : null}

      {round ? null : <LandGameOverCard
        reason={gameOverReason}
        recap={recap}
        fallbackLevel={levelRef.current}
        fallbackLevelName={spec.name}
        fallbackScore={Math.round(scoreRef.current)}
        viewportH={box.h}
        onReplay={resetRun}
        onInstantRematch={resetRun}
        championshipStandings={
          levelRef.current === 12 &&
          gameOverReason?.startsWith("Chequered flag")
            ? standings(championship)
            : null
        }
        isChampionshipFinal={
          levelRef.current === 12 &&
          !!gameOverReason?.startsWith("Chequered flag")
        }
        eliteNext={
          // Show the elite CTA only if we're ending a race on a
          // chequered flag AND the next level (elite tier) exists.
          // Main race (L9) → L10 "Blind".
          // Blind race (L10) → L11 "Grudge".
          // Grudge (L11) → L12 "Championship".
          gameOverReason?.startsWith("Chequered flag") &&
          levelRef.current < LAND_LEVELS.length
            ? levelRef.current === 9
              ? {
                  label: "ENTER BLIND",
                  detail: "L10 · 21-lap sprint · no mirrors",
                  onPress: enterElite,
                }
              : levelRef.current === 10
                ? {
                    label: "ENTER GRUDGE",
                    detail: "L11 · 3-lap duel · rival copies you",
                    onPress: enterElite,
                  }
                : levelRef.current === 11
                  ? {
                      label: "ENTER CHAMPIONSHIP",
                      detail: "L12 · 8-lap finale · pit, tires, points",
                      onPress: enterElite,
                    }
                  : undefined
            : undefined
        }
        onExit={() => {
          // If launched via deep-link/refresh, there is no history —
          // fall back to the start screen instead of a hard crash.
          if (router.canGoBack()) {
            go(() => router.back());
          } else {
            go(() => router.replace("/salihub/land" as any));
          }
        }}
      />}

      {briefingPending && !(externalHud && state?.paused) ? (
        <ThrottleFloorBrief
          slug="land"
          accent="#15803D"
          vehicle="racecar"
          cta="DRIVE"
          onReady={() => {
            briefingPendingRef.current = false;
            setBriefingPending(false);
          }}
        />
      ) : null}
    </View>
  );
}

function ts() {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    overflow: "hidden",
    position: "relative",
  },
  briefBanner: {
    position: "absolute",
    top: 22,
    alignSelf: "center",
    paddingHorizontal: 14,
    paddingVertical: 6,
    backgroundColor: "rgba(15,23,42,0.75)",
    borderRadius: 8,
    maxWidth: "80%",
  },
  briefBannerText: {
    color: "#FBBF24",
    fontWeight: "900",
    letterSpacing: 0.4,
    fontSize: 12,
    textAlign: "center",
  },
  viewToggle: {
    position: "absolute",
    top: 8,
    right: 8,
    minWidth: 72,
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 10,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 999,
    backgroundColor: "rgba(15,23,42,0.75)",
    borderWidth: 1,
    borderColor: "#15803D",
    zIndex: 25,
  },
  viewToggleText: {
    color: "#BBF7D0",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1.1,
  },
  hudStrip: {
    position: "absolute",
    top: 10,
    left: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: "rgba(15,23,42,0.75)",
    borderWidth: 1,
    borderColor: "#15803D",
    zIndex: 20,
  },
  hudItem: {
    color: "#BBF7D0",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1,
  },
  hudDivider: {
    color: "#64748B",
    fontSize: 11,
    fontWeight: "900",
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
  exteriorOverlay: {
    position: "absolute",
    zIndex: 5,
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
  airBanner: {
    position: "absolute",
    top: "32%",
    alignSelf: "center",
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: "rgba(56,189,248,0.88)",
  },
  airBannerText: {
    color: "#0F172A",
    fontSize: 15,
    fontWeight: "900",
    letterSpacing: 2.5,
  },
});
