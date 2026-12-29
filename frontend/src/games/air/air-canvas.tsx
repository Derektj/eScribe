// Air — the SALIHUB cockpit-flight game.
// -----------------------------------------------------------------
// Cockpit-first by default (writer sees through the canopy with
// instruments framing the SVG game field). A small HUD button
// flips to an exterior chase-cam view at any time.
//
// Controls (MGC default right-handed cluster layout):
//   • LEFT  cluster: PITCH (vertical, bipolar) + level +/-
//                   buttons + LEFT BANK bar.
//   • RIGHT cluster: THROTTLE (vertical, 0..1) + fwd/rev buttons
//                   + RIGHT BANK bar.
//   • BOTH BANK bars act as the rudder pedals — tilt rudder left
//     / right, yaw the plane. Not an aileron.
//
// Scripted levels (one signature mechanic each):
//   L1 Takeoff roll, L2 Airfield circuits + 5s coord lock prompt
//   (ignore → fatal error at L8), L3 valley hug, L4 desert spires,
//   L5 drone jammer latch, L6 bird strike, L7 single dogfight,
//   L8 tag-team dogfight + mayday prompt, L9 drone swarm.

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
  G,
  LinearGradient,
  Polygon,
  Rect,
  Stop,
} from "react-native-svg";

import { useMGC, type MGCControlState } from "@/src/games/mgc/console";
import { AIR_LEVELS, airLevel, airThrottleFloor } from "./levels";
import { useBeeps } from "@/src/games/space/beeps";
import { recordRun } from "./highscores";
import AirGameOverCard, {
  type AirBestMoment,
  type AirLevelStat,
  type AirLocalRank,
  type AirRecap,
} from "./game-over-card";
import CockpitView from "./cockpit-view";
import JetHero from "./jet-hero";
import ThrottleFloorBrief from "@/src/games/common/throttle-floor-brief";
import { AirScene } from "./scenery";
import HazardLayer from "./hazards";
import { SPIRE_HALF, type Spire } from "./desert";
import {
  airEvent,
  onAirAction,
  publishAir,
  readAirInput,
  jetWidth,
  readSkyTravel,
  setAirLive,
  setThrottle,
} from "./hud/bus";
import { airSoundOn } from "./hud/air-sound";
import { useAirVoice } from "./voice";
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

const LEVEL_DURATION = 22;       // seconds per level before auto-advance
const TAKEOFF_SEC = 5;           // L1 roll duration
const COORD_WINDOW_SEC = 5;      // L2 coord-lock prompt window
const INVULN_SEC = 1.5;

// Ground / wall graze scoring windows
const GRAZE_GROUND_NEAR = 0.18;  // altitude below this pays bonus in L3

// L5 jammer shake-off
const JAMMER_SHAKE_THRESHOLD = 1.4;
const JAMMER_SHAKE_DECAY = 0.4;
const JAMMER_SHAKE_GAIN = 2.5;

// Collision radii
const PLANE_RADIUS = 14;

// --- L10 "Deadstick" (ELITE) ---------------------------------------- //
// The plane is functionally ruined. Every control input drags on a
// low-pass filter (response bar depletes on sudden inputs); avionics
// (airspeed / altitude / heading needles) flicker at random; and
// the engine stalls every few seconds. Restart has a real cost —
// altitude drops and inputs lock for a short beat. Accepting the
// L8 Mayday softens all three mechanics by a chunk.
const L10_LAG_BASE_SEC = 0.55;          // input filter time constant (seconds)
const L10_LAG_SOFT_SEC = 0.35;          // after Mayday accepted
// Response bar drains instantaneously by `drain = inputDelta * DRAIN_PER_UNIT`
// (NOT multiplied by dt — iter 59 found the previous dt-scaled drain made
// a full-stick snap only move the bar ~1%). Recovery stays per-second.
const L10_RESP_DRAIN_PER_UNIT = 0.3;    // bar drop per unit of raw input delta
const L10_RESP_RECOVER = 0.28;          // bar refill rate per second
// Stall cadence tightened iter 59 so the 2-restart budget (3 if Mayday
// accepted) actually runs out within the 22s level — previously only
// 2 stalls ever fit, so the "costs 60 pts" charge was unreachable.
const L10_STALL_EVERY_MIN = 4.0;
const L10_STALL_EVERY_MAX = 6.5;
const L10_STALL_SOFT_MIN = 5.5;         // longer gaps after Mayday accepted
const L10_STALL_SOFT_MAX = 8.0;
const L10_RESTART_ALT_DROP = 0.14;      // ~150ft equivalent
const L10_RESTART_LOCKOUT_SEC = 1.2;
const L10_FREE_RESTARTS = 2;            // +1 extra free restart if Mayday accepted
const L10_RESTART_SCORE_PENALTY = 60;   // once free restarts are used up
const L10_FLICKER_EVERY_MIN = 1.8;
const L10_FLICKER_EVERY_MAX = 3.4;
const L10_FLICKER_SOFT_MIN = 3.0;
const L10_FLICKER_SOFT_MAX = 5.5;
const L10_FLICKER_DURATION = 0.42;      // seconds a flicker pulse lasts
const L10_SPUTTER_EVERY = 1.6;          // seconds between engine sputter cues

// --- L11 "The Swarm's Own Song" (ELITE) ----------------------------- //
// Reading-comprehension electronic warfare. The screen is sliced
// into N vertical sectors, each with its own jamming intensity
// drifting on a slow sinusoid (different phase + frequency per
// sector). The writer flies the plane laterally through the quiet
// (green) bands to build a "SILENT PASSAGE" meter. Loud (red)
// bands drain the meter, spit tracers aimed at the plane, and —
// if the writer dwells too long — fire a brief purple JAM flicker
// that masks the avionics and docks score. The level clears
// early once the silent meter fills; after LEVEL_DURATION it
// auto-advances regardless (so a struggling writer still reaches
// L12 — just without the clearance bonus).
const L11_SECTOR_COUNT = 5;
const L11_SECTOR_DRIFT_HZ = 0.11;
const L11_SILENT_FILL_RATE = 0.095;     // meter gain per sec in quiet
const L11_SILENT_DRAIN_RATE = 0.06;     // meter drain per sec in loud
const L11_QUIET_MAX = 0.35;             // intensity <= this = green
const L11_LOUD_MIN = 0.72;              // intensity >= this = red
const L11_JAM_ACCRUAL_MAX = 1.5;        // sec in loud before a jam pulse
const L11_JAM_FLICKER_SEC = 0.5;
const L11_JAM_SCORE_PENALTY = 25;
// Loud sectors spit tracers — rate caps at this value when a
// sector hits full intensity. Kept low on purpose: the writer
// needs room to read the map + steer, not get lit up on sight.
// Iter 54 flagged 0.75 was lethal (3 of 3 deaths under 15s).
const L11_SECTOR_TRACER_RATE_MAX = 0.28;
// Only sectors at or above this intensity shoot (so warming-up
// amber bands are a warning, not an instant death sentence).
const L11_SECTOR_TRACER_MIN_INTENSITY = 0.72;
const L11_CLEARANCE_BONUS = 80;

// --- L12 "The Locked Coordinates" (ELITE) ---------------------------- //
// Payoff for the L2 coord-lock choice.
//   • coordLocked = true  → CLEAN CORRIDOR (wider glide, HUD shows
//     the lane, no scan required).
//   • coordLocked = false → SEARCH & FIND (no corridor marker; pilot
//     must align laterally with the runway to build a "RUNWAY SIGNAL"
//     meter. Once >90% the corridor appears and they fly it home).
// Short final ("gear down") brings a leftover drone from L11 back
// for a single evade — the "Swarm's Own Song" callback.
const L12_SHORT_FINAL_AT = 14;           // seconds: gear down + drone return
const L12_TOUCHDOWN_AT = 22;             // seconds: wheels on tarmac
const L12_FUEL_BURN_PER_SEC = 0.026;     // ~26s to dry tank at full throttle
const L12_CORRIDOR_WIDTH_LOCKED = 0.18;  // half-width in altitude units
const L12_CORRIDOR_WIDTH_UNLOCKED = 0.11;
const L12_CORRIDOR_DRIFT_HZ = 0.16;
const L12_SEARCH_TARGET_X = 0.5;         // runway sits center-screen
const L12_SIGNAL_LOCK_THRESHOLD = 0.9;
// Short final rates — iter 54 found the plane couldn't survive
// 8s of the short-final gauntlet (3 of 3 runs died 2-4s in).
// Tuned down so the writer has a real shot at touchdown. Iter 55
// found tracers still had perfect aim — the short-final gauntlet
// now also uses a wide aim jitter on each shot.
const L12_FINAL_DRONE_FIRE_RATE = 0.55;  // tracers per sec during short final
const L12_FINAL_DRONE_SPAWN_RATE = 0.12; // drones per sec during short final
const L12_FINAL_TRACER_AIM_JITTER = 0.35;
const L12_FINAL_TRACER_SPEED_MIN = 0.35;
const L12_FINAL_TRACER_SPEED_MAX = 0.55;
// Drones on short final fly ABOVE the glide lane (which sits at
// y ≈ 0.5) so their tracers sweep angles the writer can actually
// escape from with lateral steering. Iter 56 sim showed an
// ideal bot lands only 36% of the time when drones can fly at
// y 0.2-0.8; constraining them to y 0.08-0.30 pushes that to 77%.
const L12_FINAL_DRONE_Y_MIN = 0.08;
const L12_FINAL_DRONE_Y_MAX = 0.30;
const L12_FINAL_DRONE_VY_CLAMP = 0.015;
// Post-hit invuln while on short final — longer than the global
// 1s so a single hit can't cascade into a second kill shot.
const L12_HIT_INVULN_SEC = 2.0;
// 1.5s safety window from the moment the gear comes down — gives
// the writer a beat to react to the "drone on short final" cue
// before any damage can land.
const L12_SHORT_FINAL_INVULN_SEC = 1.5;
const L12_TOUCHDOWN_BONUS_LOCKED = 420;
const L12_TOUCHDOWN_BONUS_FOUND = 320;
const L12_TOUCHDOWN_BONUS_BLIND = 90;

// ----------------------------------------------------------------- //
// Local types                                                       //
// ----------------------------------------------------------------- //

type Bird = {
  id: number;
  x: number;        // normalized 0..1 (world)
  y: number;
  vx: number;
  size: number;
};

type Drone = {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Cruise climb rate it returns to after dodging the jet. */
  vy0?: number;
  alive: boolean;
};

type Tracer = {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
};

// ----------------------------------------------------------------- //
// Component                                                         //
// ----------------------------------------------------------------- //

type Props = MissionProps & {
  state: MGCControlState | null;
  /** The Air console draws the HUD and owns the controls: hide the
   *  cockpit chrome, view toggle, debug jump and throttle brief, fly
   *  in the chase view over the living sky, read stick and throttle
   *  from ./hud/bus (with inertia), start airborne (the takeoff scene
   *  flew the roll) and obey pause. */
  externalHud?: boolean;
};

// Console mode: the jet answers the stick through a little inertia.
const STICK_LAG_SEC = 0.22;
const BANK_LAG_SEC = 0.18;
const MAX_BANK_DEG = 55;
const ROLL_RATE_DEG = 150; // deg/s, a nimble light jet

// Endings that mean the last level was flown home.
const AIR_WIN = (r: string) =>
  r.startsWith("Touchdown") || r === "Debrief: Mission complete.";

export default function AirCanvas({
  state,
  mission,
  coordsLocked,
  onMissionEnd,
  externalHud = false,
}: Props) {
  // Mission mode (see salihub/missions): one sortie of three levels.
  // The play screen remounts the game for each run, so the first
  // value is the only one.
  const [sortie] = useState(mission);
  const mgc = useMGC();
  // Hold the run still while the entrance countdown shows.
  const entranceHold = useEntranceHold();
  const rawBeeps = useBeeps();
  const rawVoice = useAirVoice();
  // Console mode: Air's mute (Pause) silences the game's own beeps
  // and ATC lines too.
  const beeps = useMemo(
    () =>
      externalHud
        ? {
            ...rawBeeps,
            play: (n: Parameters<typeof rawBeeps.play>[0]) => {
              if (airSoundOn()) rawBeeps.play(n);
            },
          }
        : rawBeeps,
    [rawBeeps, externalHud],
  );
  const voice = useMemo(
    () =>
      externalHud
        ? {
            ...rawVoice,
            say: (...a: Parameters<typeof rawVoice.say>) => {
              if (airSoundOn()) rawVoice.say(...a);
            },
          }
        : rawVoice,
    [rawVoice, externalHud],
  );
  // QA fix: mgc + voice context values get a new identity on every
  // level/throttle/bank change. Keep them in refs so resetRun stays
  // stable — otherwise the mount effect retriggers on every tick and
  // the run keeps resetting to L1.
  const mgcRef = useRef(mgc);
  mgcRef.current = mgc;
  const voiceRef = useRef(voice);
  voiceRef.current = voice;

  // Measure the play surface so we can map normalized positions
  // into pixels regardless of handedness / portrait.
  const [box, setBox] = useState<{ w: number; h: number }>({ w: 320, h: 180 });
  // The frame loop is set up once, so it reads the size from a ref:
  // reading `box` there would keep the first (placeholder) size for
  // the whole run and skew every hit test.
  const boxRef = useRef(box);
  const onLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    boxRef.current = { w: width, h: height };
    setBox({ w: width, h: height });
  }, []);

  // ---- Game state (refs for fast game-loop mutations) ----------- //
  const levelRef = useRef(1);
  const levelElapsedRef = useRef(0);
  const scoreRef = useRef(0);
  const livesRef = useRef(3);
  const altitudeRef = useRef(0);       // 0..1
  const airspeedRef = useRef(0);       // 0..1
  const headingRef = useRef(0);        // degrees
  const planeXRef = useRef(0.5);       // normalized horizontal position
  const invulnUntilRef = useRef(0);
  const birdsRef = useRef<Bird[]>([]);
  const dronesRef = useRef<Drone[]>([]);
  const tracersRef = useRef<Tracer[]>([]);
  const nextSpriteId = useRef(0);

  // Scripted-event trackers
  const coordLockedRef = useRef<boolean | null>(null); // null=unprompted, true=locked, false=ignored
  const coordPromptStartRef = useRef<number | null>(null);
  const jammerActiveRef = useRef(false);
  const jammerShakeRef = useRef(0);
  const prevPitchRef = useRef(0);
  const prevBankRef = useRef(0);
  const prevThrottleRef = useRef(0);
  const birdStrikeFiredRef = useRef(false);
  const engineHealthRef = useRef(1);   // 0..1, L6 damage
  const dronesEvadedRef = useRef(0);
  const swarmTimeRef = useRef(0);
  const l9ElapsedRef = useRef(0);
  const maydayShownRef = useRef(false);
  const rotateCueFiredRef = useRef(false);

  // --- L8 Mayday + L10 "Deadstick" state ---------------------------
  // L8 accept/decline Mayday prompt. If the writer accepts, L10
  // mechanics (lag, flicker cadence, restart budget) all soften.
  const maydayAcceptedRef = useRef<boolean | null>(null);
  const maydayPromptStartRef = useRef<number | null>(null);
  // L10 input smoothing — the raw MGC state is low-pass filtered
  // before it drives physics, so sudden stick inputs don't make it
  // to the airframe for a beat.
  const l10LagPitchRef = useRef(0);
  const l10LagBankRef = useRef(0);
  const l10LagThrottleRef = useRef(0);
  // L10 response bar (0..1) — depletes on sudden inputs, refills
  // slowly. Low response = stiffer plane. Shown in the HUD.
  const l10ResponseRef = useRef(1);
  // L10 control lockout — set during an engine restart beat.
  const l10LockoutUntilRef = useRef(0);
  // L10 stall cadence
  const l10NextStallAtRef = useRef(0);
  const l10StallActiveRef = useRef(false);
  const l10RestartsUsedRef = useRef(0);
  // L10 flicker — periodic avionics outages (needle freeze + red tint).
  const l10FlickerUntilRef = useRef(0);
  const l10NextFlickerAtRef = useRef(0);
  const l10SputterTimerRef = useRef(0);

  // --- L11 "The Swarm's Own Song" ---------------------------------
  const l11IntroShownRef = useRef(false);
  const l11TransitDoneRef = useRef(false);
  // Per-sector phase (seeded once per L11 entry) + the latest
  // intensity (0..1) sampled per tick.
  const l11SectorPhasesRef = useRef<number[]>([]);
  const l11SectorIntensitiesRef = useRef<number[]>([]);
  // Cumulative dwell in a loud sector — fires a jam pulse when it
  // crosses L11_JAM_ACCRUAL_MAX. Bleeds off while flying quiet.
  const l11JamAccumRef = useRef(0);
  const l11JamFlickerUntilRef = useRef(0);
  // Silent-passage completion meter (0..1).
  const l11SilentMeterRef = useRef(0);
  // Mirror of `l11JamFlicker` state so the per-frame loop can clear
  // the flicker without relying on a stale state read. The game
  // loop is set up once (only re-created on game-over), so reading
  // `l11JamFlicker` directly inside tickGame returns its mount-time
  // value and the clear branch never fires. Pattern matches
  // showMaydayPromptRef / showRestartPromptRef.
  const l11JamFlickerActiveRef = useRef(false);
  // Per-sector tracer schedulers — sectors with high intensity
  // spit tracers at a rate proportional to how loud they are.
  const l11SectorTracerTimersRef = useRef<number[]>([]);

  // --- L12 "The Locked Coordinates" --------------------------------
  // Branch is resolved exactly once per L12 entry. null = unresolved
  // (L12 not reached yet); true = CLEAN CORRIDOR; false = SEARCH.
  const l12BranchActiveRef = useRef<boolean | null>(null);
  // Per-session debug override. null = "use the real L2 flag" (normal
  // progression). Set via the preview branch picker modal shown when
  // the writer debug-jumps straight to L12.
  const l12BranchOverrideRef = useRef<boolean | null>(null);
  const l12BranchModalOpenRef = useRef(false);
  const l12FuelRef = useRef(1);
  const l12CorridorAltRef = useRef(0.5);   // target altitude on the glide path
  const l12SignalRef = useRef(0);          // search-mode runway signal strength
  const l12RunwayLockedRef = useRef(false);// did search mode finish?
  const l12ShortFinalFiredRef = useRef(false);
  const l12TouchdownRef = useRef(false);
  const l12AccuracyGoodRef = useRef(0);    // seconds spent inside the corridor
  const l12AccuracyTotalRef = useRef(0);   // seconds total elapsed in corridor phase

  // Per-level accumulators for the recap
  const statsRef = useRef<Map<number, AirLevelStat>>(new Map());
  const momentsRef = useRef<AirBestMoment[]>([]);

  // Visual / UI state (re-rendered)
  const [, setTick] = useState(0);        // forces re-render for SVG
  const [, setFloorStuck] = useState(false);
  const [exteriorView, setExteriorView] = useState(externalHud);
  const exteriorRef = useRef(externalHud);
  exteriorRef.current = exteriorView;
  // Console mode: smoothed stick (inertia), wings-level assist, clock.
  const smPitchRef = useRef(0);
  const smBankRef = useRef(0);
  const rollDegRef = useRef(0);
  const vxRef = useRef(0);
  // Console mode: the jet climbs and dives on screen with the stick,
  // so anything flying across her path can be dodged over or under.
  const planeYRef = useRef(0.5);
  const vyRef = useRef(0);
  const vsRef = useRef(0);
  const lastAltRef = useRef(0.3);
  const hitAtRef = useRef(0);
  const levelAssistUntilRef = useRef(0);
  const flightTimeRef = useRef(0);
  const lastPublishRef = useRef(0);
  useEffect(() => {
    if (!externalHud) return;
    return onAirAction((a) => {
      if (a === "camera") setExteriorView((v) => !v);
      if (a === "level") levelAssistUntilRef.current = ts() + 1400;
    });
  }, [externalHud]);
  const [brief, setBrief] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [atcPrompt, setAtcPrompt] = useState<string | null>(null);
  const [showCoordPrompt, setShowCoordPrompt] = useState(false);
  // L8 accept/decline Mayday actionable prompt.
  const [showMaydayPrompt, setShowMaydayPrompt] = useState(false);
  // L10 cockpit UI — HUD response bar value (re-rendered at ~15fps)
  // and the "ENGINE OUT — RESTART?" button visibility.
  const [l10ResponseUI, setL10ResponseUI] = useState(1);
  const [showRestartPrompt, setShowRestartPrompt] = useState(false);
  const [l10Flicker, setL10Flicker] = useState(false);
  const [l10RestartsLeft, setL10RestartsLeft] = useState(L10_FREE_RESTARTS);
  // L12 HUD — fuel bar, signal bar, branch tag, touchdown overlay.
  const [l12BranchModalOpen, setL12BranchModalOpen] = useState(false);
  const [l12FuelUI, setL12FuelUI] = useState(1);
  const [l12SignalUI, setL12SignalUI] = useState(0);
  const [l12BranchTag, setL12BranchTag] = useState<"locked" | "search" | null>(null);
  const [l12RunwayLocked, setL12RunwayLocked] = useState(false);
  const [l12ShortFinal, setL12ShortFinal] = useState(false);
  // L11 HUD — silent meter, sector intensity snapshot, jam flicker.
  const [l11SilentUI, setL11SilentUI] = useState(0);
  const [l11SectorUI, setL11SectorUI] = useState<number[]>([]);
  const [l11JamFlicker, setL11JamFlicker] = useState(false);
  const [gameOverReason, setGameOverReason] = useState<string | null>(null);
  const [recap, setRecap] = useState<AirRecap | null>(null);

  // Pre-launch throttle-floor brief gate.
  const briefingPendingRef = useRef(!externalHud);
  const [briefingPending, setBriefingPending] = useState(!externalHud);

  // Mirror UI state to refs so the per-frame game loop sees the latest
  // value — reading state directly in tickGame is stale (captured at
  // mount) and re-fires every frame. Flagged by testing agent iter 40.
  const floorStuckRef = useRef(false);
  const showCoordPromptRef = useRef(false);
  // Mirror L10 / Mayday UI state so the per-frame game loop reads
  // stable refs (reading state directly becomes stale between mounts).
  const showMaydayPromptRef = useRef(false);
  const showRestartPromptRef = useRef(false);
  const setFloorStuckSafe = useCallback((v: boolean) => {
    floorStuckRef.current = v;
    setFloorStuck(v);
  }, []);
  const setShowCoordPromptSafe = useCallback((v: boolean) => {
    showCoordPromptRef.current = v;
    setShowCoordPrompt(v);
  }, []);
  const setShowMaydaySafe = useCallback((v: boolean) => {
    showMaydayPromptRef.current = v;
    setShowMaydayPrompt(v);
  }, []);
  const setShowRestartSafe = useCallback((v: boolean) => {
    showRestartPromptRef.current = v;
    setShowRestartPrompt(v);
  }, []);

  // Keep latest external MGC state in a ref (for the loop)
  const stateRef = useRef<MGCControlState | null>(state);
  stateRef.current = state;

  // Sync L12 branch-modal state → ref so the RAF loop can pause.
  useEffect(() => {
    l12BranchModalOpenRef.current = l12BranchModalOpen;
  }, [l12BranchModalOpen]);

  // Reset per-run state when the mission restarts (or on mount).
  const resetRun = useCallback(() => {
    levelRef.current = 1;
    levelElapsedRef.current = 0;
    scoreRef.current = 0;
    livesRef.current = 3;
    altitudeRef.current = externalHud ? 0.3 : 0;
    airspeedRef.current = externalHud ? 0.7 : 0;
    headingRef.current = externalHud ? 270 : 0;
    planeXRef.current = 0.5;
    planeYRef.current = 0.5;
    vyRef.current = 0;
    smPitchRef.current = 0;
    smBankRef.current = 0;
    rollDegRef.current = 0;
    vxRef.current = 0;
    vsRef.current = 0;
    lastAltRef.current = externalHud ? 0.3 : 0;
    invulnUntilRef.current = 0;
    birdsRef.current = [];
    dronesRef.current = [];
    tracersRef.current = [];
    spiresRef.current = [];
    coordLockedRef.current = null;
    coordPromptStartRef.current = null;
    jammerActiveRef.current = false;
    jammerShakeRef.current = 0;
    birdStrikeFiredRef.current = false;
    engineHealthRef.current = 1;
    dronesEvadedRef.current = 0;
    swarmTimeRef.current = 0;
    l9ElapsedRef.current = 0;
    maydayShownRef.current = false;
    rotateCueFiredRef.current = false;
    // L8 / L10 reset
    maydayAcceptedRef.current = null;
    maydayPromptStartRef.current = null;
    l10LagPitchRef.current = 0;
    l10LagBankRef.current = 0;
    l10LagThrottleRef.current = 0;
    l10ResponseRef.current = 1;
    l10LockoutUntilRef.current = 0;
    l10NextStallAtRef.current = 0;
    l10StallActiveRef.current = false;
    l10RestartsUsedRef.current = 0;
    l10FlickerUntilRef.current = 0;
    l10NextFlickerAtRef.current = 0;
    l10SputterTimerRef.current = 0;
    // L11 / L12 reset
    l11IntroShownRef.current = false;
    l11TransitDoneRef.current = false;
    l11SectorPhasesRef.current = Array.from(
      { length: L11_SECTOR_COUNT },
      () => Math.random() * Math.PI * 2,
    );
    l11SectorIntensitiesRef.current = new Array(L11_SECTOR_COUNT).fill(0.3);
    l11JamAccumRef.current = 0;
    l11JamFlickerUntilRef.current = 0;
    l11JamFlickerActiveRef.current = false;
    l11SilentMeterRef.current = 0;
    l11SectorTracerTimersRef.current = new Array(L11_SECTOR_COUNT).fill(0);
    setL11SilentUI(0);
    setL11SectorUI(new Array(L11_SECTOR_COUNT).fill(0.3));
    setL11JamFlicker(false);
    l12BranchActiveRef.current = null;
    l12BranchOverrideRef.current = null;
    l12BranchModalOpenRef.current = false;
    l12FuelRef.current = 1;
    l12CorridorAltRef.current = 0.5;
    l12SignalRef.current = 0;
    l12RunwayLockedRef.current = false;
    l12ShortFinalFiredRef.current = false;
    l12TouchdownRef.current = false;
    l12AccuracyGoodRef.current = 0;
    l12AccuracyTotalRef.current = 0;
    setL12BranchModalOpen(false);
    setL12FuelUI(1);
    setL12SignalUI(0);
    setL12BranchTag(null);
    setL12RunwayLocked(false);
    setL12ShortFinal(false);
    showMaydayPromptRef.current = false;
    showRestartPromptRef.current = false;
    setShowMaydayPrompt(false);
    setShowRestartPrompt(false);
    setL10Flicker(false);
    setL10ResponseUI(1);
    setL10RestartsLeft(L10_FREE_RESTARTS);
    statsRef.current = new Map();
    momentsRef.current = [];
    floorStuckRef.current = false;
    showCoordPromptRef.current = false;
    setFloorStuck(false);
    // Console mode: the takeoff scene already gave the clearance.
    setBrief(externalHud ? null : airLevel(1).intro);
    setWarning(null);
    setAtcPrompt(null);
    setShowCoordPrompt(false);
    setGameOverReason(null);
    gameOverTriggeredRef.current = false;
    setRecap(null);
    mgcRef.current.setHud({ score: 0, lives: 3 });
    mgcRef.current.setLevel(1);
    // Reset voice "once" tracker so a replayed run can hear
    // scripted lines again, and interrupt any trailing audio.
    voiceRef.current.stopAll();
    voiceRef.current.resetOnce();
    if (!externalHud) voiceRef.current.say("l1_cleared", { once: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    resetRun();
    // Clear the intro banner after 3.5s
    const t = setTimeout(() => setBrief(null), 3500);
    return () => clearTimeout(t);
  }, [resetRun]);

  // Dismiss the warning banner after a short beat.
  useEffect(() => {
    if (!warning) return;
    const t = setTimeout(() => setWarning(null), 2600);
    return () => clearTimeout(t);
  }, [warning]);

  // Helper — append / upgrade a level stat row.
  const touchStat = useCallback((n: number, mutate: (s: AirLevelStat) => void) => {
    const m = statsRef.current;
    const prev = m.get(n) ?? {
      level: n,
      score: 0,
      tightestGraze: null,
      dronesEvaded: 0,
      secondsSurvived: 0,
      reached: airLevel(n).name,
    };
    mutate(prev);
    m.set(n, prev);
  }, []);

  // Game-over guard — the state `gameOverReason` closes stale
  // inside the RAF loop so the `if (gameOverReason) return` check
  // never sees its own prior invocation. Mirror it in a ref that
  // flips immediately on the first trigger. Cleared in resetRun.
  const gameOverTriggeredRef = useRef(false);

  const triggerGameOver = useCallback(
    async (reason: string) => {
      if (gameOverTriggeredRef.current) return;
      gameOverTriggeredRef.current = true;
      setGameOverReason(reason);
      setWarning(null);
      // Materialise the recap payload.
      const stats = Array.from(statsRef.current.values()).sort(
        (a, b) => a.level - b.level,
      );
      const finalScore = Math.max(0, Math.round(scoreRef.current));
      const maxLevel = levelRef.current;
      const rankResp = await recordRun({
        score: finalScore,
        maxLevel,
        reason,
      }).catch(() => null);
      const rank: AirLocalRank | null = rankResp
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
        rank,
      });
    },
    [],
  );

  // ---------------------------------------------------------------- //
  // Game loop                                                        //
  // ---------------------------------------------------------------- //
  const rafRef = useRef<number | null>(null);
  const lastTimeRef = useRef<number>(0);
  const frameRef = useRef(0);
  const skyTravelRef = useRef(0);
  const skyDtRef = useRef(1 / 60);

  useEffect(() => {
    const loop = (ts: number) => {
      const last = lastTimeRef.current || ts;
      const dtMs = Math.min(64, ts - last); // clamp delta so background tabs don't nuke physics
      const dt = dtMs / 1000;
      lastTimeRef.current = ts;

      const held = externalHud && !!stateRef.current?.paused;
      if (!gameOverReason && !entranceHold.current && !briefingPendingRef.current && !l12BranchModalOpenRef.current && !held) {
        tickGame(dt);
      }
      if (externalHud && !held && !entranceHold.current) {
        // Smoothed frame time for the sky: one late frame no longer
        // jerks every cloud forward, so the flow stays silky.
        skyDtRef.current += (dt - skyDtRef.current) * 0.2;
        const sdt = skyDtRef.current;
        flightTimeRef.current += sdt;
        skyTravelRef.current += sdt * 0.32 * (0.5 + airspeedRef.current);
      } else if (externalHud && entranceHold.current) {
        skyTravelRef.current = readSkyTravel();
      }

      // Under the takeoff the flight is hidden: it is drawn once when
      // the hold starts and again as it ends, never in between, so the
      // takeoff scene has the whole frame budget (redrawing it now and
      // then made the runway roll hitch).
      const hiddenNow = externalHud && entranceHold.current;
      if (!hiddenNow || frameRef.current !== 1) {
        setTick((n) => (n + 1) % 1_000_000);
      }
      frameRef.current = hiddenNow ? 1 : 0;
      rafRef.current = requestAnimationFrame(loop);
    };
    rafRef.current = requestAnimationFrame(loop);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameOverReason]);

  // ---- The per-frame simulation --------------------------------- //
  const tickGame = (dt: number) => {
    const n = levelRef.current;
    const spec = airLevel(n);
    const raw = stateRef.current;
    if (!raw) return;
    let s = raw;
    if (externalHud) {
      // Stick and throttle from the console, through a little
      // inertia so the jet eases into and out of every move. LEVEL
      // rolls the wings level and the nose to the horizon.
      const inp = readAirInput();
      const assist = ts() < levelAssistUntilRef.current;
      const tp = assist ? 0 : inp.pitch;
      const tb = assist ? 0 : inp.roll;
      smPitchRef.current += (tp - smPitchRef.current) * (1 - Math.exp(-dt / (assist ? 0.18 : STICK_LAG_SEC)));
      smBankRef.current += (tb - smBankRef.current) * (1 - Math.exp(-dt / (assist ? 0.2 : BANK_LAG_SEC)));
      s = { ...raw, pitch: smPitchRef.current, bank: smBankRef.current, throttle: inp.throttle };
    }

    levelElapsedRef.current += dt;

    // --- L10 control lag + lockout ---------------------------------
    // In L10 we drive physics off a low-pass-filtered copy of the
    // raw MGC state. Sudden stick inputs bleed the "response" bar;
    // the bar also governs how fast the filter catches up (low bar
    // = more sluggish plane). During a post-restart lockout we
    // ignore inputs entirely — the controls stay where they were.
    const inL10 = n === 10;
    const locked = inL10 && ts() < l10LockoutUntilRef.current;
    let ctrl: { pitch: number; bank: number; throttle: number } = s;
    if (inL10) {
      const softMayday = maydayAcceptedRef.current === true;
      const lagBase = softMayday ? L10_LAG_SOFT_SEC : L10_LAG_BASE_SEC;
      // Lower response → longer time constant (plane feels mushier).
      const resp = Math.max(0.2, l10ResponseRef.current);
      const tau = lagBase / resp;
      const alpha = 1 - Math.exp(-dt / tau);

      // Targets — if locked (restart beat), the plane ignores the
      // writer and drifts toward neutral.
      const tgtPitch = locked ? 0 : s.pitch;
      const tgtBank = locked ? 0 : s.bank;
      const tgtThr = locked ? 0 : s.throttle;

      // Response drain — big input velocities dump the bar faster
      // than it can recover. Writers who tap gently keep it green.
      // Drain is instantaneous per input delta (NOT * dt — iter 59
      // found dt-scaling made a full-stick snap barely nudge the bar).
      // Recovery is per-second so stays * dt.
      const dP = Math.abs(s.pitch - prevPitchRef.current);
      const dB = Math.abs(s.bank - prevBankRef.current);
      const dT = Math.abs(s.throttle - prevThrottleRef.current);
      const drain = (dP + dB + dT * 0.6) * L10_RESP_DRAIN_PER_UNIT;
      l10ResponseRef.current = Math.max(
        0,
        Math.min(1, l10ResponseRef.current - drain + L10_RESP_RECOVER * dt),
      );

      // Advance the filtered copies.
      l10LagPitchRef.current += (tgtPitch - l10LagPitchRef.current) * alpha;
      l10LagBankRef.current += (tgtBank - l10LagBankRef.current) * alpha;
      l10LagThrottleRef.current += (tgtThr - l10LagThrottleRef.current) * alpha;

      ctrl = {
        pitch: l10LagPitchRef.current,
        bank: l10LagBankRef.current,
        throttle: l10LagThrottleRef.current,
      };
    } else {
      // Keep the lag refs synced so a mid-run jump into L10 doesn't
      // snap the plane from 0.
      l10LagPitchRef.current = s.pitch;
      l10LagBankRef.current = s.bank;
      l10LagThrottleRef.current = s.throttle;
      l10ResponseRef.current = 1;
    }

    // Throttle floor enforcement — after L1's takeoff window
    const inTakeoff = !externalHud && n === 1 && levelElapsedRef.current < TAKEOFF_SEC;
    const floor = airThrottleFloor(n);
    let effectiveThrottle = ctrl.throttle;
    if (!inTakeoff && effectiveThrottle < floor) {
      effectiveThrottle = floor;
      if (!floorStuckRef.current) {
        setFloorStuckSafe(true);
        setWarning("THROTTLE FLOOR · STUCK AT LEVEL MINIMUM");
        beeps.play("alert");
        if (externalHud) airEvent("warn");
        voiceRef.current.say("throttle_stuck", { once: true });
      }
    } else if (floorStuckRef.current && ctrl.throttle >= floor) {
      setFloorStuckSafe(false);
    }
    // Console mode: the THR lever itself stops at the floor, so what
    // the hand sees is what the engine gets.
    if (externalHud && !inTakeoff && readAirInput().throttle < floor) {
      setThrottle(floor, "game");
    }

    // L1 "rotate" cue — fires once as the takeoff roll ends.
    if (!externalHud && n === 1 && !rotateCueFiredRef.current && levelElapsedRef.current >= TAKEOFF_SEC - 0.5) {
      rotateCueFiredRef.current = true;
      voice.say("l1_rotate", { once: true });
    }

    // Airspeed & altitude integration. In L10 a stalled engine
    // means thrust = 0 (airspeed decays), restored when the writer
    // completes a restart.
    const engineMul = inL10 && l10StallActiveRef.current ? 0 : engineHealthRef.current;
    const targetSpeed = Math.min(1, effectiveThrottle * engineMul);
    airspeedRef.current += (targetSpeed - airspeedRef.current) * dt * 1.6;

    // Pitch drives altitude change; takeoff roll ignores pitch until L1>TAKEOFF
    if (!inTakeoff) {
      const climbRate = ctrl.pitch * 0.09 * airspeedRef.current;
      altitudeRef.current = Math.max(0, Math.min(1, altitudeRef.current + climbRate * dt));
    } else {
      // Auto-climb to a baseline during the takeoff animation
      const t = levelElapsedRef.current / TAKEOFF_SEC;
      altitudeRef.current = Math.min(0.28, t * 0.28);
      airspeedRef.current = Math.min(1, t * 0.45);
    }

    // Rudder (BANK) yaws heading and nudges plane X
    if (externalHud) {
      // Real-feeling turns: the stick sets a roll rate, the bank angle
      // builds up, and the bank (not the stick) swings the jet across
      // with a little momentum. Same top lateral speed as before, so
      // dodging is as fair as it was. Let go and she rolls level.
      const target = ctrl.bank * MAX_BANK_DEG;
      const step = Math.max(-ROLL_RATE_DEG * dt, Math.min(ROLL_RATE_DEG * dt, target - rollDegRef.current));
      rollDegRef.current += step;
      const b = rollDegRef.current / MAX_BANK_DEG;
      const vxTarget = b * 0.6;
      vxRef.current += (vxTarget - vxRef.current) * (1 - Math.exp(-dt / 0.22));
      headingRef.current = (headingRef.current + b * 50 * dt) % 360;
      if (headingRef.current < 0) headingRef.current += 360;
      // Pitch moves the jet up and down the screen (nose up = up).
      // L12 keeps her in the lower band, under the final's drones.
      const yMin = n === 12 ? 0.45 : 0.24;
      const yMax = 0.72; // clear of the stick and throttle below
      const vyTarget = -ctrl.pitch * 0.55;
      vyRef.current += (vyTarget - vyRef.current) * (1 - Math.exp(-dt / 0.2));
      const ny = planeYRef.current + vyRef.current * dt;
      if (ny < yMin || ny > yMax) vyRef.current *= 0.5;
      planeYRef.current = Math.max(yMin, Math.min(yMax, ny));
      const xEdge = 0.16; // keeps the bigger jet clear of the side controls
      const nx = planeXRef.current + vxRef.current * dt;
      if (nx < xEdge || nx > 1 - xEdge) vxRef.current *= 0.5;
      planeXRef.current = Math.max(xEdge, Math.min(1 - xEdge, nx));
      // Vertical speed for the altimeter's climb/descend arrow.
      vsRef.current = (altitudeRef.current - lastAltRef.current) / Math.max(1e-3, dt);
      lastAltRef.current = altitudeRef.current;
    } else {
      headingRef.current = (headingRef.current + ctrl.bank * 50 * dt) % 360;
      if (headingRef.current < 0) headingRef.current += 360;
      planeXRef.current = Math.max(
        0.05,
        Math.min(0.95, planeXRef.current + ctrl.bank * 0.6 * dt),
      );
    }

    // Per-tick base score
    scoreRef.current += spec.scoreRate * airspeedRef.current * dt;
    touchStat(n, (st) => {
      st.score = Math.round(scoreRef.current - stateBeforeLevel(n));
      st.secondsSurvived = Math.round(levelElapsedRef.current);
    });

    // Level-specific logic
    runLevelLogic(n, spec, s, dt);

    // Collision window
    if (ts() > invulnUntilRef.current) {
      checkCollisions(n, spec);
    }

    // Advance level if time expired (and we're not in an open scripted gate)
    const gateOpen =
      (n === 2 && showCoordPromptRef.current) ||
      (n === 5 && jammerActiveRef.current) ||
      (n === 8 && showMaydayPromptRef.current) ||
      (n === 10 && (showRestartPromptRef.current || l10StallActiveRef.current)) ||
      (n === 12 && !l12TouchdownRef.current);
    // L11 is a short transit — fast-forward once `l11TransitDoneRef`
    // is set rather than waiting the full LEVEL_DURATION. L12 is
    // explicitly excluded from the time-based auto-advance: its own
    // touchdown logic (triggerGameOver with the Home-coordinates
    // message) is the only valid exit. Without this guard, L12
    // fires BOTH the touchdown AND a "Mission complete" debrief
    // on the same frame when LEVEL_DURATION == L12_TOUCHDOWN_AT.
    if (n === 11 && l11TransitDoneRef.current) {
      advanceLevel();
    } else if (
      levelElapsedRef.current >= LEVEL_DURATION &&
      !gateOpen &&
      n !== 12
    ) {
      advanceLevel();
    }

    if (externalHud) publishTelemetry(n, spec);

    // Publish HUD updates (coalesced — these are cheap)
    mgc.setHud({
      score: Math.max(0, Math.round(scoreRef.current)),
      lives: livesRef.current,
    });

    // Use the raw stick state for gesture-delta trackers (jammer shake,
    // L10 response bar). The lagged L10 copies read these refs via
    // `s`, and the stored values must match what the writer just did.
    prevPitchRef.current = s.pitch;
    prevBankRef.current = s.bank;
    prevThrottleRef.current = s.throttle;
  };

  // Console readouts, about ten times a second (fast ones every frame).
  const publishTelemetry = (n: number, spec: ReturnType<typeof airLevel>) => {
    setAirLive(readAirInput().throttle, airspeedRef.current, false);
    const now = ts();
    if (now - lastPublishRef.current < 100) return;
    lastPublishRef.current = now;
    const hdg = Math.round(headingRef.current) % 360;
    publishAir({
      speaker: "",
      // L1's roll is now the takeoff scene, so Level 1 is the climb-out.
      line: `${n === 1 ? "Climb out" : spec.name} · HDG ${String(hdg).padStart(3, "0")}°`,
      hint: "",
      cue: "",
      progress: n === 12 ? Math.min(1, l12AccuracyTotalRef.current / 30) : Math.min(1, levelElapsedRef.current / LEVEL_DURATION),
      kt: Math.round(90 + airspeedRef.current * 230),
      ft: Math.round((1500 + altitudeRef.current * 12000) / 10) * 10,
      vs: Math.abs(vsRef.current) < 0.008 ? 0 : Math.sign(vsRef.current),
      hdg,
      cockpit: !exteriorRef.current,
    });
  };

  // Score baseline at start of a level — used to compute per-level
  // score for the recap table.
  const levelScoreStartRef = useRef<Map<number, number>>(new Map());
  const stateBeforeLevel = (n: number) =>
    levelScoreStartRef.current.get(n) ?? 0;

  const advanceLevel = useCallback((fromDebug: boolean = false) => {
    const prev = levelRef.current;
    // Mission mode: surviving the sortie's last level is a clear.
    if (sortie && prev >= sortie.last && sortie.last < AIR_LEVELS.length) {
      void triggerGameOver(MISSION_CLEARED);
      return;
    }
    const next = Math.min(AIR_LEVELS.length, prev + 1);
    if (next === prev) {
      // Beat the final level (L12) — handled by L12 touchdown logic
      // normally. This branch only fires from a debug jump past the
      // ladder end.
      voice.say("debrief_win");
      void triggerGameOver("Debrief: Mission complete.");
      return;
    }
    // L12 debug-jump opens the preview branch picker instead of
    // auto-resolving from the L2 flag. The modal pauses the RAF
    // loop until the writer picks a branch.
    if (next === 12 && fromDebug) {
      setL12BranchModalOpen(true);
      return;
    }
    levelRef.current = next;
    levelElapsedRef.current = 0;
    if (externalHud) airEvent("level");
    // Ground crew patch between phases: one life back (cap 3), so a
    // rough phase doesn't doom the rest of the sortie. L12 has its
    // own gear-check bonus below.
    if (next !== 12 && livesRef.current < 3) {
      livesRef.current += 1;
      setTimeout(() => setWarning("AIRFRAME PATCHED · +1 LIFE"), 1200);
    }
    invulnUntilRef.current = ts() + INVULN_SEC * 1000;
    // Clear leftover sprites from the previous level so an L9
    // drone doesn't ram the writer on L10, an L11 tracer doesn't
    // tag them on L12 glide, etc. Flagged by iter 54 testing.
    birdsRef.current = [];
    dronesRef.current = [];
    tracersRef.current = [];
    spiresRef.current = [];
    spireTimerRef.current = 0;
    spawnTimerRef.current = {};
    const spec = airLevel(next);
    levelScoreStartRef.current.set(next, scoreRef.current);
    mgc.setLevel(next);
    setBrief(spec.intro);
    beeps.play("chime");
    // Pilot/ATC callout for the new phase.
    voice.say("level_clear");
    // Then — after a short beat — the phase-specific line. We
    // stagger with a timeout so the two lines don't crush into
    // one another.
    const phaseLine: Record<number, Parameters<typeof voice.say>[0] | null> = {
      1: null,
      2: "l2_lock_coords",
      3: "l3_valley",
      4: null,                 // the recorded canyon line no longer fits the desert
      5: null,                 // L5 fires on the actual jammer latch
      6: null,                 // L6 fires on the actual bird strike
      7: "l7_bandit",
      8: null,                 // L8 fires mayday on its own trigger
      9: "l9_swarm",
      10: null,                // L10 uses the brief banner + warning beeps
      11: null,                // L11 placeholder — brief only
      12: null,                // L12 cues inside its own logic
    };
    const line = phaseLine[next];
    if (line) {
      setTimeout(() => voice.say(line, { once: true }), 1800);
    }
    birdStrikeFiredRef.current = false;
    jammerActiveRef.current = false;
    jammerShakeRef.current = 0;
    // L10 "Deadstick" — hard reset per-level refs so the mechanic
    // schedules its own first stall / flicker on next tick.
    if (next === 10) {
      l10LagPitchRef.current = 0;
      l10LagBankRef.current = 0;
      l10LagThrottleRef.current = 0;
      l10ResponseRef.current = 1;
      l10LockoutUntilRef.current = 0;
      l10NextStallAtRef.current = 0;
      l10NextFlickerAtRef.current = 0;
      l10StallActiveRef.current = false;
      l10RestartsUsedRef.current = 0;
      l10FlickerUntilRef.current = 0;
      l10SputterTimerRef.current = 0;
      setShowRestartSafe(false);
      setL10Flicker(false);
      setL10ResponseUI(1);
      setL10RestartsLeft(L10_FREE_RESTARTS + (maydayAcceptedRef.current ? 1 : 0));
    }
    // L11 "The Swarm's Own Song" — re-seed the sector map on entry
    // so each playthrough has a fresh jamming pattern.
    if (next === 11) {
      l11IntroShownRef.current = false;
      l11TransitDoneRef.current = false;
      l11SectorPhasesRef.current = Array.from(
        { length: L11_SECTOR_COUNT },
        () => Math.random() * Math.PI * 2,
      );
      l11SectorIntensitiesRef.current = new Array(L11_SECTOR_COUNT).fill(0.3);
      l11JamAccumRef.current = 0;
      l11JamFlickerUntilRef.current = 0;
      l11SilentMeterRef.current = 0;
      l11SectorTracerTimersRef.current = new Array(L11_SECTOR_COUNT).fill(0);
      setL11SilentUI(0);
      setL11SectorUI(new Array(L11_SECTOR_COUNT).fill(0.3));
      setL11JamFlicker(false);
    }
    // L12 "The Locked Coordinates" — resolve branch, reset state.
    if (next === 12) {
      // Gear-check bonus — restore one life entering the final
      // room so the writer isn't dead-on-arrival after a rough
      // L8–L10 climb. Capped at 3.
      livesRef.current = Math.min(3, livesRef.current + 1);
      mgcRef.current.setHud({
        score: Math.max(0, Math.round(scoreRef.current)),
        lives: livesRef.current,
      });
      const resolved =
        l12BranchOverrideRef.current !== null
          ? l12BranchOverrideRef.current
          : coordLockedRef.current === true;
      l12BranchActiveRef.current = resolved;
      l12FuelRef.current = 1;
      l12CorridorAltRef.current = 0.5;
      l12SignalRef.current = 0;
      l12RunwayLockedRef.current = resolved; // clean corridor = already locked
      l12ShortFinalFiredRef.current = false;
      l12TouchdownRef.current = false;
      l12AccuracyGoodRef.current = 0;
      l12AccuracyTotalRef.current = 0;
      altitudeRef.current = 0.5;              // start on the glide path
      // Clean-corridor branch starts centered; search branch starts
      // offset so the writer actually has to steer to acquire the
      // runway signal. Iter 54 flagged a 2s instant-lock otherwise.
      planeXRef.current = resolved ? 0.5 : 0.25;
      setL12FuelUI(1);
      setL12SignalUI(0);
      setL12BranchTag(resolved ? "locked" : "search");
      setL12RunwayLocked(resolved);
      setL12ShortFinal(false);
    }
    setTimeout(() => setBrief(null), 3200);
  }, [mgc, beeps, voice, triggerGameOver, setShowRestartSafe, sortie, externalHud]);

  // Finalise an L12 debug-jump once the writer picks a branch in the
  // preview modal.
  //   branch === true  → force CLEAN CORRIDOR (L2 locked payoff)
  //   branch === false → force SEARCH & FIND  (L2 missed payoff)
  //   branch === null  → use the real L2 coord-lock flag
  const confirmL12Branch = useCallback(
    (branch: null | boolean) => {
      l12BranchOverrideRef.current = branch;
      setL12BranchModalOpen(false);
      // Clear out any sprites lingering from the level we jumped from.
      birdsRef.current = [];
      dronesRef.current = [];
      tracersRef.current = [];
      spawnTimerRef.current = {};
      // Now run the normal L12 entry path (no debug flag).
      levelRef.current = 11; // one short of 12 so advanceLevel() lands on 12
      // Reset L11 flags so the "transit done" skip doesn't fire.
      l11IntroShownRef.current = false;
      l11TransitDoneRef.current = false;
      advanceLevel();
    },
    [advanceLevel],
  );

  // ---- Level-specific scripted events --------------------------- //
  const runLevelLogic = (
    n: number,
    spec: ReturnType<typeof airLevel>,
    s: MGCControlState,
    dt: number,
  ) => {
    switch (n) {
      case 2: {
        // Prompt once at ~3s in; auto-decide (set to false) if
        // ignored for COORD_WINDOW_SEC. Timer is NOT fatal — the
        // coord-lock state feeds into the L12 "Locked Coordinates"
        // boss run; the writer keeps flying regardless.
        if (
          coordLockedRef.current === null &&
          coordPromptStartRef.current === null &&
          levelElapsedRef.current > 3
        ) {
          setShowCoordPromptSafe(true);
          setAtcPrompt("Lock airfield coordinates? Tap YES within 5s.");
          coordPromptStartRef.current = levelElapsedRef.current;
        }
        if (
          showCoordPromptRef.current &&
          coordPromptStartRef.current !== null &&
          levelElapsedRef.current - coordPromptStartRef.current > COORD_WINDOW_SEC
        ) {
          // Ignored — flag for L12. No in-level penalty.
          coordLockedRef.current = false;
          setShowCoordPromptSafe(false);
          setAtcPrompt(null);
          setWarning("COORDS UNSET — DEFERRED TO RE-ENTRY");
          beeps.play("warn");
          voiceRef.current.say("l2_nav_fault", { once: true });
        }
        break;
      }
      case 3: {
        // Valley — ground band renders; bonus for low altitude
        const closeness = Math.max(0, GRAZE_GROUND_NEAR - altitudeRef.current);
        if (closeness > 0) {
          const bonus = closeness * 24 * dt;
          scoreRef.current += bonus;
          touchStat(3, (st) => {
            if (st.tightestGraze === null || altitudeRef.current < st.tightestGraze)
              st.tightestGraze = altitudeRef.current;
          });
        }
        // Sparse birds in the valley
        maybeSpawnBird(spec.sprites?.bird ?? 0, dt);
        break;
      }
      case 4: {
        // Desert Spires: weave between sandstone spires rising out of
        // the haze. A clean close pass pays; clipping one costs a life.
        maybeSpawnBird(spec.sprites?.bird ?? 0, dt);
        if (externalHud) stepSpires(dt);
        break;
      }
      case 5: {
        // eWar — latch a jammer at 1.5s
        if (!jammerActiveRef.current && levelElapsedRef.current > 1.5) {
          jammerActiveRef.current = true;
          setWarning("eWAR · JAMMING DETECTED — SHAKE LOOSE");
          beeps.play("warn");
          voice.say("l5_jammer_on", { once: true });
        }
        if (jammerActiveRef.current) {
          const shake = Math.abs(s.pitch - prevPitchRef.current) + Math.abs(s.bank - prevBankRef.current);
          jammerShakeRef.current = Math.max(
            0,
            jammerShakeRef.current + shake * JAMMER_SHAKE_GAIN - JAMMER_SHAKE_DECAY * dt,
          );
          if (jammerShakeRef.current > JAMMER_SHAKE_THRESHOLD) {
            jammerActiveRef.current = false;
            jammerShakeRef.current = 0;
            setWarning("JAMMER OFF — AVIONICS CLEAR");
            beeps.play("chime");
            voice.say("l5_jammer_off");
            scoreRef.current += 60;
            momentsRef.current.push({
              label: "Shook the jammer loose",
              detail: `L5 · ${Math.round(levelElapsedRef.current)}s`,
            });
          }
        }
        break;
      }
      case 6: {
        if (!birdStrikeFiredRef.current && levelElapsedRef.current > 3) {
          birdStrikeFiredRef.current = true;
          engineHealthRef.current = 0.55;
          setWarning("BIRD STRIKE — ENGINE DEGRADED");
          beeps.play("alert");
          voice.say("l6_bird_strike", { once: true });
          // Spawn a burst of birds, strung out so there is a way through.
          for (let i = 0; i < 6; i++) {
            spawnBird();
            const b = birdsRef.current[birdsRef.current.length - 1];
            if (b) b.x += i * 0.14;
          }
        }
        // Slow engine auto-repair
        engineHealthRef.current = Math.min(1, engineHealthRef.current + 0.015 * dt);
        maybeSpawnBird(spec.sprites?.bird ?? 0, dt);
        break;
      }
      case 7: {
        maybeSpawnDrone(spec.sprites?.drone ?? 0, dt);
        maybeFireTracers(spec.sprites?.tracer ?? 0, dt);
        break;
      }
      case 8: {
        // Accept/decline Mayday prompt. Accepting softens L10
        // (Deadstick) — longer stall gaps, lighter avionics flicker,
        // extra free restart. Declining preserves the full Deadstick
        // difficulty. The prompt opens once ~2s in and auto-declines
        // after a 5s window if the writer ignores it.
        if (!maydayShownRef.current && levelElapsedRef.current > 2) {
          maydayShownRef.current = true;
          setShowMaydaySafe(true);
          setAtcPrompt("MAYDAY recommended. Declare and divert?");
          maydayPromptStartRef.current = levelElapsedRef.current;
          voice.say("l8_mayday", { once: true });
        }
        if (
          showMaydayPromptRef.current &&
          maydayPromptStartRef.current !== null &&
          levelElapsedRef.current - maydayPromptStartRef.current > 5
        ) {
          // Auto-decline if ignored.
          maydayAcceptedRef.current = false;
          setShowMaydaySafe(false);
          setAtcPrompt(null);
          setWarning("MAYDAY DECLINED — PRESS ON");
          beeps.play("warn");
        }
        maybeSpawnDrone(spec.sprites?.drone ?? 0, dt);
        maybeFireTracers(spec.sprites?.tracer ?? 0, dt);
        break;
      }
      case 9: {
        l9ElapsedRef.current += dt;
        swarmTimeRef.current = l9ElapsedRef.current;
        // Swarm scoring — every second alive earns a scaled bonus
        scoreRef.current += 6 * dt;
        touchStat(9, (st) => {
          st.secondsSurvived = Math.round(swarmTimeRef.current);
        });
        maybeSpawnDrone((spec.sprites?.drone ?? 1.2) + Math.min(0.9, l9ElapsedRef.current / 12), dt);
        maybeFireTracers((spec.sprites?.tracer ?? 1.6) + Math.min(1.4, l9ElapsedRef.current / 8), dt);
        break;
      }
      case 10: {
        // L10 "Deadstick" — the plane is functionally ruined.
        //   • Stalls at random; writer must tap RESTART to recover.
        //   • Each restart costs altitude + a brief control lockout.
        //   • Avionics flicker on a Poisson-ish cadence.
        //   • No new enemies — the airframe is the enemy.
        const softMayday = maydayAcceptedRef.current === true;
        const stallMin = softMayday ? L10_STALL_SOFT_MIN : L10_STALL_EVERY_MIN;
        const stallMax = softMayday ? L10_STALL_SOFT_MAX : L10_STALL_EVERY_MAX;
        const flickerMin = softMayday ? L10_FLICKER_SOFT_MIN : L10_FLICKER_EVERY_MIN;
        const flickerMax = softMayday ? L10_FLICKER_SOFT_MAX : L10_FLICKER_EVERY_MAX;
        const freeRestarts = L10_FREE_RESTARTS + (softMayday ? 1 : 0);

        // Prime the scheduling the first tick of the level.
        if (l10NextStallAtRef.current === 0) {
          l10NextStallAtRef.current =
            levelElapsedRef.current + stallMin + Math.random() * (stallMax - stallMin);
        }
        if (l10NextFlickerAtRef.current === 0) {
          l10NextFlickerAtRef.current =
            levelElapsedRef.current + flickerMin + Math.random() * (flickerMax - flickerMin);
        }

        // --- Avionics flicker scheduling -------------------------------
        if (
          !l10StallActiveRef.current &&
          levelElapsedRef.current >= l10NextFlickerAtRef.current
        ) {
          l10FlickerUntilRef.current = ts() + L10_FLICKER_DURATION * 1000;
          setL10Flicker(true);
          beeps.play("warn");
          setWarning("AVIONICS FLICKER");
          l10NextFlickerAtRef.current =
            levelElapsedRef.current + flickerMin + Math.random() * (flickerMax - flickerMin);
        }
        // Flicker clear — iter 59 found the previous `l10Flicker &&`
        // guard was a stale closure (the game loop captures state at
        // mount time), so the clear branch never ran and the flicker
        // got stuck on for the rest of the level. Check the until-ref
        // directly (same pattern as `l11JamFlickerActiveRef`).
        if (
          l10FlickerUntilRef.current > 0 &&
          ts() >= l10FlickerUntilRef.current
        ) {
          l10FlickerUntilRef.current = 0;
          setL10Flicker(false);
        }

        // --- Engine stall scheduling -----------------------------------
        if (
          !l10StallActiveRef.current &&
          !showRestartPromptRef.current &&
          levelElapsedRef.current >= l10NextStallAtRef.current
        ) {
          l10StallActiveRef.current = true;
          setShowRestartSafe(true);
          setWarning("ENGINE OUT · RESTART");
          beeps.play("alert");
          voiceRef.current.say("l6_bird_strike");
        }

        // --- Engine sputter audio while stalled ------------------------
        if (l10StallActiveRef.current) {
          l10SputterTimerRef.current += dt;
          if (l10SputterTimerRef.current >= L10_SPUTTER_EVERY) {
            l10SputterTimerRef.current = 0;
            beeps.play("warn");
          }
          // Airspeed decays passively while stalled — handled above by
          // engineMul = 0. Altitude bleeds too, to make dithering costly.
          altitudeRef.current = Math.max(
            0,
            altitudeRef.current - 0.012 * dt,
          );
        } else {
          l10SputterTimerRef.current = 0;
        }

        // Update HUD response bar (coalesced setState every ~4th frame
        // via Math.random cheap gate — avoids per-frame re-render cost).
        if (Math.random() < 0.15) {
          setL10ResponseUI(l10ResponseRef.current);
          setL10RestartsLeft(Math.max(0, freeRestarts - l10RestartsUsedRef.current));
        }
        break;
      }
      case 11: {
        // "The Swarm's Own Song" — reading-comprehension eWar. Five
        // vertical sectors each carry a drifting jam intensity. The
        // writer flies the plane laterally to hit QUIET bands (green)
        // which fill the SILENT PASSAGE meter; LOUD bands (red) spit
        // tracers and — if the writer dwells — pop a jam flicker.
        // Initialise sector phases on the first L11 tick (also handles
        // a debug-jump straight into L11 that bypassed advanceLevel).
        if (l11SectorPhasesRef.current.length !== L11_SECTOR_COUNT) {
          l11SectorPhasesRef.current = Array.from(
            { length: L11_SECTOR_COUNT },
            () => Math.random() * Math.PI * 2,
          );
          l11SectorIntensitiesRef.current = new Array(L11_SECTOR_COUNT).fill(0.3);
          l11SectorTracerTimersRef.current = new Array(L11_SECTOR_COUNT).fill(0);
        }
        if (!l11IntroShownRef.current) {
          l11IntroShownRef.current = true;
          setBrief("Sector map live · fly the quiet bands");
        }

        // Update each sector's intensity — slow sinusoid, 0.05..0.95
        // range so even "green" bands have a residual hum. Per-sector
        // phase + frequency jitter keeps the pattern unpredictable.
        const intensities = l11SectorIntensitiesRef.current;
        for (let i = 0; i < L11_SECTOR_COUNT; i++) {
          const phase = l11SectorPhasesRef.current[i];
          const freq = L11_SECTOR_DRIFT_HZ * (1 + i * 0.18);
          intensities[i] =
            0.5 + Math.sin(levelElapsedRef.current * freq * Math.PI * 2 + phase) * 0.45;
        }

        // Which sector is the plane in right now?
        const sectorIdx = Math.max(
          0,
          Math.min(
            L11_SECTOR_COUNT - 1,
            Math.floor(planeXRef.current * L11_SECTOR_COUNT),
          ),
        );
        const curIntensity = intensities[sectorIdx];

        // Meter + score + jam dwell accounting.
        if (curIntensity <= L11_QUIET_MAX) {
          l11SilentMeterRef.current = Math.min(
            1,
            l11SilentMeterRef.current + L11_SILENT_FILL_RATE * dt,
          );
          l11JamAccumRef.current = Math.max(0, l11JamAccumRef.current - dt * 0.6);
          scoreRef.current += 8 * dt;
        } else if (curIntensity >= L11_LOUD_MIN) {
          l11SilentMeterRef.current = Math.max(
            0,
            l11SilentMeterRef.current - L11_SILENT_DRAIN_RATE * dt,
          );
          l11JamAccumRef.current += dt;
          if (
            l11JamAccumRef.current >= L11_JAM_ACCRUAL_MAX &&
            ts() > l11JamFlickerUntilRef.current
          ) {
            l11JamAccumRef.current = 0;
            l11JamFlickerUntilRef.current = ts() + L11_JAM_FLICKER_SEC * 1000;
            l11JamFlickerActiveRef.current = true;
            setL11JamFlicker(true);
            setWarning("JAMMED · BREAK FROM RED SECTOR");
            beeps.play("warn");
            scoreRef.current = Math.max(0, scoreRef.current - L11_JAM_SCORE_PENALTY);
          }
        } else {
          // Amber band — tiny drain on the jam accumulator; neutral on meter.
          l11JamAccumRef.current = Math.max(0, l11JamAccumRef.current - dt * 0.2);
        }
        if (l11JamFlickerActiveRef.current && ts() >= l11JamFlickerUntilRef.current) {
          l11JamFlickerActiveRef.current = false;
          setL11JamFlicker(false);
        }

        // Loud sectors spit tracers aimed at the plane. Only sectors
        // past L11_SECTOR_TRACER_MIN_INTENSITY shoot — this gives the
        // writer a visible amber warning zone before anything lethal
        // leaves the band. Rate scales with how far past threshold
        // the sector is, capped at L11_SECTOR_TRACER_RATE_MAX.
        for (let i = 0; i < L11_SECTOR_COUNT; i++) {
          const inten = intensities[i];
          if (inten < L11_SECTOR_TRACER_MIN_INTENSITY) {
            l11SectorTracerTimersRef.current[i] = 0;
            continue;
          }
          const over = inten - L11_SECTOR_TRACER_MIN_INTENSITY;
          const headroom = 1 - L11_SECTOR_TRACER_MIN_INTENSITY || 1;
          const rate = (over / headroom) * L11_SECTOR_TRACER_RATE_MAX;
          if (rate <= 0) continue;
          l11SectorTracerTimersRef.current[i] += dt;
          const interval = 1 / rate;
          while (l11SectorTracerTimersRef.current[i] >= interval) {
            l11SectorTracerTimersRef.current[i] -= interval;
            const fromX = (i + 0.5) / L11_SECTOR_COUNT;
            const fromY = 0.05 + Math.random() * 0.2;
            const dx = planeXRef.current - fromX;
            const dy = 0.5 - fromY;
            const m = Math.hypot(dx, dy) || 1;
            // Slightly off-aim so a stationary plane isn't a kill shot.
            const aimJitter = (Math.random() - 0.5) * 0.25;
            const spd = 0.45 + Math.random() * 0.2;
            tracersRef.current.push({
              id: nextSpriteId.current++,
              x: fromX,
              y: fromY,
              vx: (dx / m + aimJitter) * spd,
              vy: (dy / m) * spd,
            });
          }
        }

        // Clear early if the silent meter fills — hands off cleanly
        // to L12 with a bonus + a moment for the recap.
        if (l11SilentMeterRef.current >= 1 && !l11TransitDoneRef.current) {
          l11TransitDoneRef.current = true;
          setWarning("SECTOR CLEAR · HAND-OFF TO FINAL");
          beeps.play("chime");
          scoreRef.current += L11_CLEARANCE_BONUS;
          momentsRef.current.push({
            label: "Read the swarm's own song",
            detail: `L11 · ${Math.round(levelElapsedRef.current)}s · +${L11_CLEARANCE_BONUS}`,
          });
        }

        // HUD snapshots (coalesced ~15fps so we don't re-render every frame).
        if (Math.random() < 0.18) {
          setL11SilentUI(l11SilentMeterRef.current);
          setL11SectorUI(intensities.slice());
        }
        break;
      }
      case 12: {
        // "The Locked Coordinates" — payoff for Level 2.
        const branch = l12BranchActiveRef.current === true;
        const halfW = branch ? L12_CORRIDOR_WIDTH_LOCKED : L12_CORRIDOR_WIDTH_UNLOCKED;

        // Fuel burn — throttle-weighted. Running dry = debrief loss.
        l12FuelRef.current = Math.max(
          0,
          l12FuelRef.current - L12_FUEL_BURN_PER_SEC * (0.5 + s.throttle) * dt,
        );
        if (l12FuelRef.current <= 0 && !l12TouchdownRef.current) {
          void triggerGameOver("Debrief: Fuel exhausted on final.");
          return;
        }

        // Corridor target altitude oscillates gently around 0.5.
        l12CorridorAltRef.current =
          0.5 + Math.sin(levelElapsedRef.current * L12_CORRIDOR_DRIFT_HZ * Math.PI * 2) * 0.18;

        if (!branch && !l12RunwayLockedRef.current) {
          // Search-and-find — align plane X with runway signal target.
          // Gain is proportional to alignment and only credits while
          // the writer is "close enough" (>30% aligned).
          const alignment = 1 - Math.min(1, Math.abs(planeXRef.current - L12_SEARCH_TARGET_X) * 4);
          const delta = (alignment - 0.3) * 0.55 * dt;
          l12SignalRef.current = Math.max(0, Math.min(1, l12SignalRef.current + delta));
          if (l12SignalRef.current >= L12_SIGNAL_LOCK_THRESHOLD) {
            l12RunwayLockedRef.current = true;
            setL12RunwayLocked(true);
            setBrief("RUNWAY LOCK · CLEARED TO LAND");
            setWarning("CORRIDOR ACQUIRED");
            beeps.play("chime");
            voiceRef.current.say("l2_coords_locked");
            scoreRef.current += 60;
            momentsRef.current.push({
              label: "Found the runway without L2 lock",
              detail: `L12 · ${Math.round(levelElapsedRef.current)}s`,
            });
          }
        } else {
          // In-corridor glide scoring — pay bonus for altitude held
          // inside the corridor half-width.
          const offset = Math.abs(altitudeRef.current - l12CorridorAltRef.current);
          const inside = offset < halfW;
          l12AccuracyTotalRef.current += dt;
          if (inside) {
            l12AccuracyGoodRef.current += dt;
            scoreRef.current += 10 * dt;
          }
        }

        // Short final — "gear down", the L11 drone resumes attack.
        if (!l12ShortFinalFiredRef.current && levelElapsedRef.current > L12_SHORT_FINAL_AT) {
          l12ShortFinalFiredRef.current = true;
          setL12ShortFinal(true);
          setBrief("GEAR DOWN · DRONE RE-ENGAGED");
          setWarning("DRONE ON SHORT FINAL");
          beeps.play("alert");
          voiceRef.current.say("l7_bandit", { once: true });
          // Brief safety window so the writer can register the cue
          // before the first tracer lands.
          invulnUntilRef.current = ts() + L12_SHORT_FINAL_INVULN_SEC * 1000;
          // Spawn the first drone on the OPPOSITE side of the plane
          // AND well above the glide lane (y 0.08-0.30), so it
          // can't ram head-on and its tracers fire down-angle.
          const droneStartX = planeXRef.current < 0.5 ? 1.1 : -0.1;
          const vxSign = droneStartX > 0.5 ? -1 : 1;
          dronesRef.current.push({
            id: nextSpriteId.current++,
            x: droneStartX,
            y:
              L12_FINAL_DRONE_Y_MIN +
              Math.random() * (L12_FINAL_DRONE_Y_MAX - L12_FINAL_DRONE_Y_MIN),
            vx: vxSign * (0.18 + Math.random() * 0.1),
            vy: (Math.random() - 0.5) * 2 * L12_FINAL_DRONE_VY_CLAMP,
            alive: true,
          });
        }

        // Keep the short-final drone + tracers alive through landing.
        if (l12ShortFinalFiredRef.current && !l12TouchdownRef.current) {
          maybeFireTracers(
            L12_FINAL_DRONE_FIRE_RATE,
            dt,
            L12_FINAL_TRACER_AIM_JITTER,
            L12_FINAL_TRACER_SPEED_MIN,
            L12_FINAL_TRACER_SPEED_MAX,
          );
          // L12 uses its own off-lane drone spawner so the swarm
          // can't block the glide path.
          const sfKey = "l12drone";
          spawnTimerRef.current[sfKey] = (spawnTimerRef.current[sfKey] ?? 0) + dt;
          const sfInterval = 1 / L12_FINAL_DRONE_SPAWN_RATE;
          while (spawnTimerRef.current[sfKey] >= sfInterval) {
            spawnTimerRef.current[sfKey] -= sfInterval;
            const fromLeft = Math.random() < 0.5;
            dronesRef.current.push({
              id: nextSpriteId.current++,
              x: fromLeft ? -0.1 : 1.1,
              y:
                L12_FINAL_DRONE_Y_MIN +
                Math.random() * (L12_FINAL_DRONE_Y_MAX - L12_FINAL_DRONE_Y_MIN),
              vx: fromLeft
                ? 0.18 + Math.random() * 0.1
                : -(0.18 + Math.random() * 0.1),
              vy: (Math.random() - 0.5) * 2 * L12_FINAL_DRONE_VY_CLAMP,
              alive: true,
            });
          }
        }

        // Touchdown — mission complete.
        if (!l12TouchdownRef.current && levelElapsedRef.current > L12_TOUCHDOWN_AT) {
          l12TouchdownRef.current = true;
          const accuracy = l12AccuracyTotalRef.current > 0
            ? l12AccuracyGoodRef.current / l12AccuracyTotalRef.current
            : 0;
          const baseBonus = branch
            ? L12_TOUCHDOWN_BONUS_LOCKED
            : l12RunwayLockedRef.current
              ? L12_TOUCHDOWN_BONUS_FOUND
              : L12_TOUCHDOWN_BONUS_BLIND;
          const accBonus = Math.round(accuracy * 150);
          const fuelBonus = Math.round(l12FuelRef.current * 80);
          const total = baseBonus + accBonus + fuelBonus;
          scoreRef.current += total;
          momentsRef.current.push({
            label: branch
              ? "Clean-corridor touchdown"
              : l12RunwayLockedRef.current
                ? "Found the runway in the haze"
                : "Hard landing · no lock",
            detail: `L12 · +${total} · ${Math.round(accuracy * 100)}% lane · ${Math.round(l12FuelRef.current * 100)}% fuel`,
          });
          voiceRef.current.say("debrief_win");
          void triggerGameOver("Touchdown · Home coordinates matched.");
        }

        // HUD updates (coalesced ~15fps)
        if (Math.random() < 0.15) {
          setL12FuelUI(l12FuelRef.current);
          setL12SignalUI(l12SignalRef.current);
        }
        break;
      }
    }

    // Step sprites
    stepBirds(dt);
    stepDrones(dt);
    stepTracers(dt);
  };

  // ---- L4 spires ------------------------------------------------- //
  const spiresRef = useRef<Spire[]>([]);
  const spireTimerRef = useRef(0);
  const stepSpires = (dt: number) => {
    // About 2.4 s from the haze to the jet at cruise: time to see it
    // coming and pick a side.
    const speedK = 0.26 + airspeedRef.current * 0.2;
    spireTimerRef.current -= dt;
    if (levelElapsedRef.current > 2 && levelElapsedRef.current < LEVEL_DURATION - 2 && spireTimerRef.current <= 0) {
      // Gentle first stretch, then a steadier rhythm.
      const early = levelElapsedRef.current < 9;
      spireTimerRef.current = (early ? 1.9 : 1.4) + Math.random() * 0.6;
      const x = 0.24 + Math.random() * 0.52;
      spiresRef.current.push({ id: nextSpriteId.current++, x, d: 1, s: 0.85 + Math.random() * 0.3, passed: false });
      // Sometimes a pair: a gate wide enough to fly through.
      if (!early && Math.random() < 0.35) {
        const x2 = x < 0.5 ? x + 0.4 : x - 0.4;
        spiresRef.current.push({ id: nextSpriteId.current++, x: x2, d: 1.04, s: 0.85 + Math.random() * 0.3, passed: false });
      }
    }
    // Forgiving: only the fuselage and inner wings count, so a spire
    // that only brushes a wingtip is a close pass, not a crash.
    const jetHalf = (jetWidth(boxRef.current.w, boxRef.current.h) * 0.2) / Math.max(1, boxRef.current.w);
    for (const sp of spiresRef.current) {
      sp.d -= dt * speedK;
      if (sp.passed || sp.d > 0.02) continue;
      sp.passed = true;
      const gap = Math.abs(sp.x - planeXRef.current) - SPIRE_HALF * 0.85 - jetHalf;
      if (gap < 0) {
        if (ts() >= invulnUntilRef.current) {
          hitPlayer("Clipped a rock spire.");
          // Knocked clear to the open side, wings rocking.
          const away = planeXRef.current >= sp.x ? 1 : -1;
          planeXRef.current = Math.max(0.16, Math.min(0.84, sp.x + away * (SPIRE_HALF + jetHalf + 0.03)));
          vxRef.current = away * 0.4;
          rollDegRef.current *= -0.4;
        }
      } else if (gap < 0.1) {
        const bonus = Math.round(10 + (0.1 - gap) * 250);
        scoreRef.current += bonus;
        touchStat(4, (st) => {
          if (st.tightestGraze === null || gap < st.tightestGraze) st.tightestGraze = gap;
        });
        setWarning(`CLOSE PASS · +${bonus}`);
        if (externalHud) airEvent("level");
      }
    }
    spiresRef.current = spiresRef.current.filter((sp) => sp.d > -0.15);
  };

  // ---- Sprite spawning / stepping ------------------------------- //
  const spawnBird = () => {
    birdsRef.current.push({
      id: nextSpriteId.current++,
      x: externalHud ? 1.25 : 1.1,
      y: externalHud ? 0.16 + Math.random() * 0.68 : 0.2 + Math.random() * 0.5,
      vx: -0.3 - Math.random() * 0.25,
      size: 6 + Math.random() * 6,
    });
  };

  const spawnTimerRef = useRef<Record<string, number>>({});
  const maybeSpawnBird = (rate: number, dt: number) => {
    if (rate <= 0) return;
    if (externalHud && levelElapsedRef.current < 2) return;
    const key = "bird";
    spawnTimerRef.current[key] = (spawnTimerRef.current[key] ?? 0) + dt;
    const interval = 1 / rate;
    while (spawnTimerRef.current[key] >= interval) {
      spawnTimerRef.current[key] -= interval;
      spawnBird();
    }
  };

  const stepBirds = (dt: number) => {
    const next: Bird[] = [];
    for (const b of birdsRef.current) {
      const nx = b.x + b.vx * dt;
      if (nx > -0.15) next.push({ ...b, x: nx });
    }
    birdsRef.current = next;
  };

  const spawnDrone = () => {
    const fromLeft = Math.random() < 0.3;
    dronesRef.current.push({
      id: nextSpriteId.current++,
      x: fromLeft ? (externalHud ? -0.25 : -0.1) : externalHud ? 1.25 : 1.1,
      y: 0.2 + Math.random() * 0.6,
      vx: fromLeft ? 0.2 + Math.random() * 0.15 : -(0.22 + Math.random() * 0.15),
      vy: (Math.random() - 0.5) * 0.08,
      alive: true,
    });
    const nd = dronesRef.current[dronesRef.current.length - 1];
    nd.vy0 = nd.vy;
  };

  const maybeSpawnDrone = (rate: number, dt: number) => {
    if (rate <= 0) return;
    if (externalHud && levelElapsedRef.current < 2) return;
    const key = "drone";
    spawnTimerRef.current[key] = (spawnTimerRef.current[key] ?? 0) + dt;
    const interval = 1 / rate;
    while (spawnTimerRef.current[key] >= interval) {
      spawnTimerRef.current[key] -= interval;
      spawnDrone();
    }
  };

  const stepDrones = (dt: number) => {
    const next: Drone[] = [];
    // On L12 short final, drones are hard-clamped to the upper
    // band so they never drift into the glide lane (y ≈ 0.5).
    const inL12Final =
      levelRef.current === 12 && l12ShortFinalFiredRef.current;
    const yMin = inL12Final ? L12_FINAL_DRONE_Y_MIN : 0.05;
    const yMax = inL12Final ? L12_FINAL_DRONE_Y_MAX + 0.05 : 0.95;
    for (const d of dronesRef.current) {
      // Console mode: drones are gunners, not rams. Closing on the
      // jet they climb or dive out of her way, so a collision only
      // happens if you fly into one.
      let vy = d.vy;
      if (externalHud && !inL12Final) {
        const ddx = d.x - planeXRef.current;
        const ddy = d.y - planeYRef.current;
        if (Math.abs(ddx) < 0.22 && Math.abs(ddy) < 0.16 && Math.sign(ddx) === Math.sign(d.vx) * -1) {
          const away = ddy >= 0 ? 1 : -1;
          vy = Math.max(-0.35, Math.min(0.35, vy + away * 1.6 * dt));
        } else {
          vy += ((d.vy0 ?? vy) - vy) * Math.min(1, dt * 1.5);
        }
        d.vy = vy;
      }
      const nx = d.x + d.vx * dt;
      const ny = Math.max(yMin, Math.min(yMax, d.y + vy * dt));
      if (nx > -0.3 && nx < 1.3) next.push({ ...d, x: nx, y: ny });
      else if (d.alive) dronesEvadedRef.current += 1;
    }
    dronesRef.current = next;
  };

  const fireTracer = (
    aimJitter: number = 0,
    speedMin: number = 0.7,
    speedMax: number = 1.0,
  ) => {
    // Fire from a random drone; if none, from a canyon-wall origin
    // Only drones on screen open fire (never one still out of view).
    const shooters = dronesRef.current.filter((d) => d.x > 0.04 && d.x < 0.96);
    const src = shooters[Math.floor(Math.random() * shooters.length)];
    const fromX = src?.x ?? (Math.random() < 0.5 ? 1.1 : -0.1);
    const fromY = src?.y ?? 0.3 + Math.random() * 0.4;
    const dx = planeXRef.current - fromX;
    const dy = (externalHud ? planeYRef.current : 0.5) - fromY;
    const m = Math.hypot(dx, dy) || 1;
    const jit = aimJitter + (externalHud ? 0.35 : 0);
    const jitterX = (Math.random() - 0.5) * jit;
    const jitterY = (Math.random() - 0.5) * jit * 0.5;
    // Console mode: rounds fly slower and scatter a little, so a
    // pilot who keeps moving is rarely hit.
    const spd = (speedMin + Math.random() * Math.max(0, speedMax - speedMin)) * (externalHud ? 0.62 : 1);
    tracersRef.current.push({
      id: nextSpriteId.current++,
      x: fromX,
      y: fromY,
      vx: (dx / m + jitterX) * spd,
      vy: (dy / m + jitterY) * spd,
    });
  };

  const maybeFireTracers = (
    rate: number,
    dt: number,
    aimJitter: number = 0,
    speedMin: number = 0.7,
    speedMax: number = 1.0,
  ) => {
    if (rate <= 0) return;
    if (externalHud && levelElapsedRef.current < 2) return;
    const key = "tracer";
    spawnTimerRef.current[key] = (spawnTimerRef.current[key] ?? 0) + dt;
    const interval = 1 / rate;
    while (spawnTimerRef.current[key] >= interval) {
      spawnTimerRef.current[key] -= interval;
      fireTracer(aimJitter, speedMin, speedMax);
    }
  };

  const stepTracers = (dt: number) => {
    const next: Tracer[] = [];
    for (const t of tracersRef.current) {
      const nx = t.x + t.vx * dt;
      const ny = t.y + t.vy * dt;
      if (nx > -0.2 && nx < 1.2 && ny > -0.2 && ny < 1.2) {
        next.push({ ...t, x: nx, y: ny });
      }
    }
    tracersRef.current = next;
  };

  // ---- Collisions ------------------------------------------------ //
  const planePx = () => ({ x: planeXRef.current * boxRef.current.w, y: boxRef.current.h * (externalHud ? planeYRef.current : 0.5) });
  // Console mode draws hazards bigger, to sit next to the big jet.
  const hazardScale = () => (externalHud ? Math.max(1.6, jetWidth(boxRef.current.w, boxRef.current.h) / 110) : 1);
  // Console mode: an elliptical hitbox a little inside the jet's
  // outline, so a hit always looks like a hit and a near miss is a miss.
  const hits = (px: number, py: number, r: number) => {
    const p = planePx();
    if (!externalHud) return Math.hypot(px - p.x, py - p.y) < PLANE_RADIUS + r;
    const jw = jetWidth(boxRef.current.w, boxRef.current.h);
    const dx = (px - p.x) / (jw * 0.22 + r);
    const dy = (py - p.y) / (jw * 0.09 + r);
    return dx * dx + dy * dy < 1;
  };
  const checkCollisions = (n: number, spec: ReturnType<typeof airLevel>) => {
    // Birds
    for (const b of birdsRef.current) {
      const bx = b.x * boxRef.current.w;
      const by = b.y * boxRef.current.h;
      if (hits(bx, by, b.size * 0.4 * hazardScale())) {
        hitPlayer("Bird strike.");
        birdsRef.current = birdsRef.current.filter((x) => x.id !== b.id);
        return;
      }
    }
    // Drones — body collision
    for (const d of dronesRef.current) {
      const dx = d.x * boxRef.current.w;
      const dy = d.y * boxRef.current.h;
      if (hits(dx, dy, 12 * hazardScale())) {
        hitPlayer("Drone rammed the airframe.");
        dronesRef.current = dronesRef.current.filter((x) => x.id !== d.id);
        return;
      }
    }
    // Tracers
    for (const t of tracersRef.current) {
      const tx = t.x * boxRef.current.w;
      const ty = t.y * boxRef.current.h;
      if (hits(tx, ty, 3)) {
        hitPlayer("Tracer hit.");
        tracersRef.current = tracersRef.current.filter((x) => x.id !== t.id);
        return;
      }
    }
  };

  const hitPlayer = (reason: string) => {
    if (ts() < invulnUntilRef.current) return;
    livesRef.current -= 1;
    // L12 has a longer post-hit invuln so a single hit on short
    // final can't cascade into a second kill shot 1s later.
    const invulnSec = levelRef.current === 12 ? L12_HIT_INVULN_SEC : INVULN_SEC;
    invulnUntilRef.current = ts() + invulnSec * 1000;
    beeps.play("warn");
    if (externalHud) {
      airEvent("hit");
      hitAtRef.current = ts();
    }
    touchStat(levelRef.current, (st) => {
      // best moments list collects dramatic notes
    });
    if (livesRef.current <= 0) {
      void triggerGameOver(`Debrief: ${reason}`);
    } else {
      setWarning(`HIT · ${reason.toUpperCase()}`);
    }
  };

  // ---------------------------------------------------------------- //
  // Coord-lock buttons                                                //
  // ---------------------------------------------------------------- //
  const onCoordYes = () => {
    coordLockedRef.current = true;
    setShowCoordPromptSafe(false);
    setAtcPrompt(null);
    beeps.play("chime");
    voice.say("l2_coords_locked");
    setWarning("COORDS LOCKED");
    scoreRef.current += 40;
    momentsRef.current.push({
      label: "Locked airfield coords in time",
      detail: `L2 · ${Math.round(levelElapsedRef.current)}s`,
    });
  };
  const onCoordNo = () => {
    coordLockedRef.current = false;
    setShowCoordPromptSafe(false);
    setAtcPrompt(null);
    setWarning("COORDS SKIPPED — DEFERRED TO RE-ENTRY");
    beeps.play("warn");
    voice.say("l2_nav_fault");
  };

  // ---------------------------------------------------------------- //
  // Mayday (L8) prompt buttons                                        //
  // ---------------------------------------------------------------- //
  const onMaydayAccept = () => {
    maydayAcceptedRef.current = true;
    setShowMaydaySafe(false);
    setAtcPrompt(null);
    beeps.play("chime");
    setWarning("MAYDAY ACCEPTED · DIVERT CLEARED");
    scoreRef.current += 30;
    momentsRef.current.push({
      label: "Declared Mayday · diversion granted",
      detail: `L8 · ${Math.round(levelElapsedRef.current)}s`,
    });
  };
  const onMaydayDecline = () => {
    maydayAcceptedRef.current = false;
    setShowMaydaySafe(false);
    setAtcPrompt(null);
    setWarning("MAYDAY DECLINED — PRESS ON");
    beeps.play("warn");
  };

  // ---------------------------------------------------------------- //
  // Engine restart (L10) button                                       //
  // ---------------------------------------------------------------- //
  const onEngineRestart = () => {
    if (levelRef.current !== 10) return;
    if (!l10StallActiveRef.current) return;
    const softMayday = maydayAcceptedRef.current === true;
    const freeRestarts = L10_FREE_RESTARTS + (softMayday ? 1 : 0);
    const used = l10RestartsUsedRef.current;
    const willCharge = used >= freeRestarts;

    // Fire the real cost — altitude drop + control lockout.
    altitudeRef.current = Math.max(0, altitudeRef.current - L10_RESTART_ALT_DROP);
    l10LockoutUntilRef.current = ts() + L10_RESTART_LOCKOUT_SEC * 1000;
    l10StallActiveRef.current = false;
    l10RestartsUsedRef.current = used + 1;
    setShowRestartSafe(false);
    beeps.play("chime");

    // Score penalty once free restarts are exhausted.
    if (willCharge) {
      scoreRef.current = Math.max(0, scoreRef.current - L10_RESTART_SCORE_PENALTY);
      setWarning(`RESTART COST · −${L10_RESTART_SCORE_PENALTY} PTS`);
    } else {
      setWarning("ENGINE RELIT · HOLD LEVEL");
    }
    setL10RestartsLeft(Math.max(0, freeRestarts - l10RestartsUsedRef.current));

    // Schedule the next stall anchored to now, not to the old timer.
    const stallMin = softMayday ? L10_STALL_SOFT_MIN : L10_STALL_EVERY_MIN;
    const stallMax = softMayday ? L10_STALL_SOFT_MAX : L10_STALL_EVERY_MAX;
    l10NextStallAtRef.current =
      levelElapsedRef.current + stallMin + Math.random() * (stallMax - stallMin);
    momentsRef.current.push({
      label: willCharge ? "Hot restart (paid)" : "Hot restart (free)",
      detail: `L10 · ${Math.round(levelElapsedRef.current)}s · alt −${Math.round(L10_RESTART_ALT_DROP * 100)}`,
    });
  };

  // ---------------------------------------------------------------- //
  // Render                                                            //
  // ---------------------------------------------------------------- //
  const spec = airLevel(levelRef.current);

  // --- Mission hand-off --------------------------------------------
  // Start on the sortie's first level, entered the way normal play
  // enters it, and report the run to the play screen when it ends.
  const jumpTo = useCallback(
    (lvl: number) => {
      if (coordsLocked != null) coordLockedRef.current = coordsLocked;
      levelRef.current = lvl - 1;
      advanceLevel();
    },
    [advanceLevel, coordsLocked],
  );
  useMissionStart(sortie, jumpTo);
  useMissionReport({
    mission: sortie,
    onMissionEnd,
    reason: gameOverReason,
    recap,
    isWin: AIR_WIN,
    coordsLocked: () => coordLockedRef.current,
  });

  const blink = ts() < invulnUntilRef.current && Math.floor(ts() / 120) % 2 === 0;
  return (
    <View style={styles.wrap} onLayout={onLayout}>
      {externalHud ? (
        <AirScene
          w={box.w}
          h={box.h}
          spec={spec}
          t={flightTimeRef.current}
          travel={skyTravelRef.current}
          bank={rollDegRef.current / MAX_BANK_DEG}
          pitch={smPitchRef.current}
          alt={altitudeRef.current}
          shake={Math.max(0, 1 - (ts() - hitAtRef.current) / 450) * 9}
          speed={airspeedRef.current}
          planeX={planeXRef.current}
          planeY={planeYRef.current}
          spires={levelRef.current === 4 ? spiresRef.current : undefined}
          showJet={exteriorView}
          thrust={Math.max(0.3, readAirInput().throttle)}
          blink={blink}
        />
      ) : null}
      <Svg
        width="100%"
        height="100%"
        viewBox={`0 0 ${box.w} ${box.h}`}
        style={externalHud ? StyleSheet.absoluteFill : undefined}
      >
        <Defs>
          <LinearGradient id="airSky" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={spec.skyTop} />
            <Stop offset="0.55" stopColor={spec.skyMid} />
            <Stop offset="1" stopColor={spec.skyBottom} />
          </LinearGradient>
          <LinearGradient id="groundGrad" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#15803D" />
            <Stop offset="1" stopColor="#065F46" />
          </LinearGradient>
        </Defs>

        {/* Sky (console mode: the living sky underneath) */}
        {externalHud ? null : (
          <Rect x={0} y={0} width={box.w} height={box.h} fill="url(#airSky)" />
        )}

        {/* Valley ground band — L3 (console mode: AirScene's terrain) */}
        {spec.sprites?.ground && !externalHud ? (
          <Rect
            x={0}
            y={box.h * (1 - 0.18 + Math.max(0, altitudeRef.current - 0.05) * 0.3)}
            width={box.w}
            height={box.h}
            fill="url(#groundGrad)"
          />
        ) : null}


        {/* L11 "The Swarm's Own Song" — sector tint overlay. Each
            vertical band is coloured by its current intensity
            (green = quiet, amber = warming, red = loud). Low alpha
            so flight sprites + horizon still read through. */}
        {levelRef.current === 11 && l11SectorUI.length === L11_SECTOR_COUNT ? (
          <G>
            {l11SectorUI.map((inten, i) => {
              const alpha = Math.min(0.42, 0.06 + inten * 0.35);
              const fill =
                inten <= L11_QUIET_MAX
                  ? `rgba(34,197,94,${alpha})`
                  : inten >= L11_LOUD_MIN
                    ? `rgba(220,38,38,${alpha})`
                    : `rgba(251,191,36,${alpha})`;
              return (
                <Rect
                  key={`l11-sect-${i}`}
                  x={(i / L11_SECTOR_COUNT) * box.w}
                  y={0}
                  width={box.w / L11_SECTOR_COUNT}
                  height={box.h}
                  fill={fill}
                />
              );
            })}
            {/* Thin dividers between sectors so the writer can see
                exactly where one band ends and the next begins. */}
            {Array.from({ length: L11_SECTOR_COUNT - 1 }).map((_, i) => (
              <Rect
                key={`l11-div-${i}`}
                x={((i + 1) / L11_SECTOR_COUNT) * box.w - 0.5}
                y={0}
                width={1}
                height={box.h}
                fill="rgba(226,232,240,0.14)"
              />
            ))}
          </G>
        ) : null}

        {/* L12 "Locked Coordinates" — corridor overlay + horizon line.
            The corridor is drawn as two horizontal glowing bands that
            shift vertically relative to the plane: when altitude
            matches the target, the corridor sits dead-center; drift
            above and the corridor appears below (dive to re-enter),
            and vice versa. Only visible when the corridor is "locked"
            (clean-corridor branch, or once the search branch has
            acquired the runway). */}
        {levelRef.current === 12 && l12RunwayLocked ? (
          (() => {
            const branch = l12BranchActiveRef.current === true;
            const halfW = branch ? L12_CORRIDOR_WIDTH_LOCKED : L12_CORRIDOR_WIDTH_UNLOCKED;
            // Map (altitude − corridorAlt) offset to a vertical shift
            // around the horizon line (box.h * 0.5). Flip sign so
            // flying too high pushes corridor below the plane.
            const diff = altitudeRef.current - l12CorridorAltRef.current;
            const corridorCy = box.h * (externalHud ? planeYRef.current : 0.5) + diff * box.h * 0.7;
            const bandH = halfW * 2 * box.h * 0.7;
            const topY = corridorCy - bandH / 2;
            const botY = corridorCy + bandH / 2;
            const inside = Math.abs(diff) < halfW;
            const stroke = inside ? "#22C55E" : "#F97316";
            const fill = inside ? "rgba(34,197,94,0.14)" : "rgba(249,115,22,0.10)";
            return (
              <G>
                <Rect x={0} y={topY} width={box.w} height={bandH} fill={fill} />
                <Rect x={0} y={topY} width={box.w} height={2} fill={stroke} />
                <Rect x={0} y={botY - 2} width={box.w} height={2} fill={stroke} />
                {/* Runway chevrons scrolling toward the pilot — depth cue */}
                {[0, 1, 2, 3].map((i) => {
                  const t = ((levelElapsedRef.current * 0.9) + i * 0.25) % 1;
                  const cx = box.w * 0.5;
                  const w = 18 + t * 70;
                  const cy = corridorCy;
                  return (
                    <Polygon
                      key={`chev-${i}`}
                      points={`${cx - w},${cy} ${cx},${cy - w * 0.35} ${cx + w},${cy} ${cx},${cy + w * 0.35}`}
                      fill="none"
                      stroke={stroke}
                      strokeOpacity={0.45 * (1 - t)}
                      strokeWidth={1.4}
                    />
                  );
                })}
              </G>
            );
          })()
        ) : null}

        {/* L12 "Locked Coordinates" — SEARCH reticle (unlocked branch
            only, before the runway signal is acquired). A faint
            vertical target band marks where the pilot should fly
            laterally to build the signal. */}
        {levelRef.current === 12 && !l12RunwayLocked ? (
          <G>
            <Rect
              x={L12_SEARCH_TARGET_X * box.w - box.w * 0.08}
              y={0}
              width={box.w * 0.16}
              height={box.h}
              fill="rgba(251,191,36,0.08)"
            />
            <Rect
              x={L12_SEARCH_TARGET_X * box.w - 1}
              y={box.h * 0.3}
              width={2}
              height={box.h * 0.4}
              fill="#FBBF24"
              opacity={0.55}
            />
          </G>
        ) : null}

        {externalHud ? (
          <HazardLayer
            w={box.w}
            h={box.h}
            k={hazardScale()}
            t={flightTimeRef.current}
            birds={birdsRef.current}
            drones={dronesRef.current}
            tracers={tracersRef.current}
          />
        ) : (
          <G>
            {/* Bird sprites */}
            {birdsRef.current.map((b) => (
              <Polygon
                key={`b-${b.id}`}
                points={`${b.x * box.w},${b.y * box.h} ${b.x * box.w - b.size},${b.y * box.h - b.size * 0.4} ${b.x * box.w + b.size * 0.3},${b.y * box.h + b.size * 0.3}`}
                fill="#0F172A"
              />
            ))}

            {/* Drone sprites */}
            {dronesRef.current.map((d) => (
              <G key={`d-${d.id}`}>
                <Circle
                  cx={d.x * box.w}
                  cy={d.y * box.h}
                  r={10}
                  fill="#1F2937"
                  stroke="#DC2626"
                  strokeWidth={1.2}
                />
                <Circle cx={d.x * box.w} cy={d.y * box.h} r={3} fill="#DC2626" />
              </G>
            ))}

            {/* Tracers */}
            {tracersRef.current.map((t) => (
              <Circle
                key={`t-${t.id}`}
                cx={t.x * box.w}
                cy={t.y * box.h}
                r={2.5}
                fill="#FBBF24"
              />
            ))}
          </G>
        )}

        {/* Plane marker — rendered only in exterior view; cockpit
            hides it behind the dashboard */}
        {exteriorView ? (
          <G transform={`translate(${planeXRef.current * box.w - 60} ${box.h * 0.5 - 40})`}>
            {/* Composite small inline rendering so Svg children stay simple */}
            <Rect x={0} y={0} width={120} height={80} fill="transparent" />
          </G>
        ) : null}
      </Svg>

      {/* Chase-cam overlay for exterior view */}
      {exteriorView && !externalHud ? (
        <View
          pointerEvents="none"
          style={[
            styles.exteriorOverlay,
            {
              left: planeXRef.current * box.w - 100,
              top: box.h * 0.5 - 70,
            },
          ]}
        >
          <JetHero width={200} height={130} showShadow={false} accent="#0EA5E9" />
        </View>
      ) : null}

      {/* Cockpit chrome overlay (default view) */}
      {!exteriorView && !externalHud ? (
        <CockpitView
          width={box.w}
          height={box.h}
          state={
            externalHud && state
              ? { ...state, pitch: smPitchRef.current, bank: rollDegRef.current / MAX_BANK_DEG, throttle: readAirInput().throttle }
              : state
          }
          airspeed={
            levelRef.current === 10 && l10Flicker
              ? Math.max(0, Math.min(1, airspeedRef.current + (Math.random() - 0.5) * 0.45))
              : airspeedRef.current
          }
          altitude={
            levelRef.current === 10 && l10Flicker
              ? Math.max(0, Math.min(1, altitudeRef.current + (Math.random() - 0.5) * 0.35))
              : altitudeRef.current
          }
          heading={
            levelRef.current === 10 && l10Flicker
              ? (headingRef.current + (Math.random() - 0.5) * 120 + 360) % 360
              : headingRef.current
          }
          warning={externalHud ? null : warning}
        />
      ) : null}

      {/* Console mode: briefs and warnings as one calm toast under
          the top bar (the cockpit used to carry them). */}
      {externalHud && (warning || brief) ? (
        <View style={styles.hudToastWrap} pointerEvents="none">
          <View style={[styles.hudToast, warning ? styles.hudToastWarn : null]}>
            <Text allowFontScaling={false} style={[styles.hudToastText, warning ? { color: "#FFFFFF" } : null]}>
              {warning ?? brief}
            </Text>
          </View>
        </View>
      ) : null}

      {/* Brief banner */}
      {brief && !externalHud ? (
        <View style={styles.briefBanner} pointerEvents="none">
          <Text style={styles.briefBannerText}>{brief}</Text>
        </View>
      ) : null}

      {/* ATC prompt for L2 coord lock */}
      {showCoordPrompt ? (
        <View style={styles.coordPrompt} testID="air-coord-prompt">
          <Text style={styles.coordPromptText}>{atcPrompt ?? ""}</Text>
          <View style={styles.coordBtnRow}>
            <TouchableOpacity style={styles.coordYes} onPress={() => { feel("tap"); onCoordYes(); }} testID="air-coord-yes">
              <Text style={styles.coordBtnText}>YES</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.coordNo} onPress={() => { feel("tap"); onCoordNo(); }} testID="air-coord-no">
              <Text style={styles.coordBtnText}>NO</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : showMaydayPrompt ? (
        /* L8 — accept / decline Mayday prompt */
        <View style={styles.coordPrompt} testID="air-mayday-prompt">
          <Text style={styles.coordPromptText}>{atcPrompt ?? ""}</Text>
          <Text style={styles.coordPromptHint}>
            Accepting softens the next room.
          </Text>
          <View style={styles.coordBtnRow}>
            <TouchableOpacity
              style={styles.coordYes}
              onPress={() => { feel("tap"); onMaydayAccept(); }}
              testID="air-mayday-accept"
            >
              <Text style={styles.coordBtnText}>ACCEPT</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.coordNo}
              onPress={() => { feel("tap"); onMaydayDecline(); }}
              testID="air-mayday-decline"
            >
              <Text style={styles.coordBtnText}>DECLINE</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : atcPrompt ? (
        <View style={styles.atcToast} pointerEvents="none">
          <Text style={styles.atcToastText}>{atcPrompt}</Text>
        </View>
      ) : null}

      {/* L10 — avionics flicker overlay (red tint pulse) */}
      {levelRef.current === 10 && l10Flicker ? (
        <View style={styles.flickerOverlay} pointerEvents="none" testID="air-l10-flicker" />
      ) : null}

      {/* L11 — jam flicker overlay (purple tint pulse) */}
      {levelRef.current === 11 && l11JamFlicker ? (
        <View
          style={[styles.flickerOverlay, { backgroundColor: "rgba(124,58,237,0.26)" }]}
          pointerEvents="none"
        />
      ) : null}

      {/* L10 — HUD "RESPONSE" bar + restarts-left badge */}
      {levelRef.current === 10 ? (
        <View style={[styles.deadstickHud, externalHud && styles.underBar]} pointerEvents="none" testID="air-l10-hud">
          <Text style={styles.deadstickHudLabel}>RESPONSE</Text>
          <View style={styles.respBarTrack}>
            <View
              style={[
                styles.respBarFill,
                {
                  width: `${Math.max(2, l10ResponseUI * 100)}%`,
                  backgroundColor:
                    l10ResponseUI > 0.7
                      ? "#22C55E"
                      : l10ResponseUI > 0.4
                        ? "#F59E0B"
                        : "#DC2626",
                },
              ]}
            />
          </View>
          <Text style={styles.deadstickHudSub}>
            RESTARTS · {l10RestartsLeft}
          </Text>
        </View>
      ) : null}

      {/* L11 — SECTOR MAP HUD at the bottom. Mini intensity bars
          (one per sector) with the current sector highlighted,
          plus the SILENT PASSAGE completion meter. */}
      {levelRef.current === 11 && l11SectorUI.length === L11_SECTOR_COUNT ? (
        <View style={[styles.l11Hud, externalHud && { bottom: 66 }]} pointerEvents="none" testID="air-l11-hud">
          <Text style={styles.l11HudEyebrow}>SECTOR MAP</Text>
          <View style={styles.l11SectorRow}>
            {l11SectorUI.map((inten, i) => {
              const h = Math.max(4, inten * 44);
              const color =
                inten <= L11_QUIET_MAX
                  ? "#22C55E"
                  : inten >= L11_LOUD_MIN
                    ? "#DC2626"
                    : "#FBBF24";
              const curSector = Math.max(
                0,
                Math.min(
                  L11_SECTOR_COUNT - 1,
                  Math.floor(planeXRef.current * L11_SECTOR_COUNT),
                ),
              );
              const isCur = i === curSector;
              return (
                <View
                  key={`l11-bar-${i}`}
                  style={[styles.l11SectorBarWrap, isCur && styles.l11SectorBarCur]}
                >
                  <View
                    style={{
                      height: h,
                      width: 10,
                      backgroundColor: color,
                      borderRadius: 2,
                    }}
                  />
                </View>
              );
            })}
          </View>
          <Text style={styles.l11HudLabel}>SILENT PASSAGE</Text>
          <View style={styles.l11BarTrack}>
            <View
              style={[
                styles.l11BarFill,
                {
                  width: `${Math.min(100, l11SilentUI * 100)}%`,
                  backgroundColor: l11SilentUI > 0.7 ? "#22C55E" : "#67E8F9",
                },
              ]}
            />
          </View>
        </View>
      ) : null}

      {/* L10 — "ENGINE OUT" restart button */}
      {showRestartPrompt ? (
        <View style={styles.restartPrompt} testID="air-restart-prompt">
          <Text style={styles.restartPromptText}>ENGINE OUT</Text>
          <Text style={styles.restartPromptSub}>
            {l10RestartsLeft > 0
              ? `RESTART — ${l10RestartsLeft} free left`
              : `RESTART — costs ${L10_RESTART_SCORE_PENALTY} pts`}
          </Text>
          <TouchableOpacity
            style={styles.restartBtn}
            onPress={() => { feel("commit"); onEngineRestart(); }}
            testID="air-restart-btn"
          >
            <Text style={styles.restartBtnText}>RELIGHT</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {/* L12 — Re-entry HUD: branch tag, fuel bar, signal bar or
          corridor-locked badge, short-final gear indicator. */}
      {levelRef.current === 12 ? (
        <View style={[styles.l12Hud, externalHud && styles.underBar]} pointerEvents="none" testID="air-l12-hud">
          <Text style={styles.l12HudEyebrow}>
            {l12BranchTag === "locked" ? "HUD · LOCKED" : "HUD · DEGRADED"}
          </Text>
          <Text style={styles.l12HudLabel}>FUEL</Text>
          <View style={styles.l12BarTrack}>
            <View
              style={[
                styles.l12BarFill,
                {
                  width: `${Math.max(0, l12FuelUI * 100)}%`,
                  backgroundColor: l12FuelUI < 0.25 ? "#EF4444" : "#67E8F9",
                },
              ]}
            />
          </View>
          {l12BranchTag === "search" && !l12RunwayLocked ? (
            <>
              <Text style={styles.l12HudLabel}>RUNWAY SIGNAL</Text>
              <View style={styles.l12BarTrack}>
                <View
                  style={[
                    styles.l12BarFill,
                    {
                      width: `${Math.min(100, l12SignalUI * 100)}%`,
                      backgroundColor: l12SignalUI > 0.7 ? "#22C55E" : "#FBBF24",
                    },
                  ]}
                />
              </View>
              {l12ShortFinal ? (
                <Text style={[styles.l12HudBadge, { color: "#FCA5A5" }]}>
                  GEAR DOWN · DRONE HOT
                </Text>
              ) : null}
            </>
          ) : (
            <Text style={styles.l12HudBadge}>
              {l12ShortFinal ? "GEAR DOWN · DRONE HOT" : "CORRIDOR · HOLD GLIDE"}
            </Text>
          )}
        </View>
      ) : null}

      {/* L12 — Preview branch picker modal. Shown only when the writer
          debug-jumps straight to L12; a real L11 → L12 progression
          uses the live L2 coord-lock state and skips this modal. */}
      {l12BranchModalOpen ? (
        <View style={styles.coordModal} pointerEvents="box-none" testID="air-l12-branch-modal">
          <View style={styles.coordCard}>
            <Text style={styles.coordEyebrow}>PREVIEW · L12 BRANCH</Text>
            <Text style={styles.coordTitle}>Pick a re-entry version</Text>
            <Text style={styles.coordBody}>
              In a real run, L12 branches on what you did in Level 2.
              For testing, pick which version to try below.
            </Text>
            <View style={styles.coordBtnsWrap}>
              <TouchableOpacity
                onPress={() => { feel("tap"); confirmL12Branch(true); }}
                style={[styles.coordBtn, styles.coordBtnLock]}
                testID="air-l12-locked"
              >
                <Text style={styles.coordBtnText}>CLEAN CORRIDOR</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => { feel("tap"); confirmL12Branch(false); }}
                style={[styles.coordBtn, styles.coordBtnGhost]}
                testID="air-l12-unlocked"
              >
                <Text style={[styles.coordBtnText, { color: "#FDE68A" }]}>SEARCH &amp; FIND</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => { feel("tap"); confirmL12Branch(null); }}
                style={[styles.coordBtn, styles.coordBtnGhost]}
                testID="air-l12-real"
              >
                <Text style={[styles.coordBtnText, { color: "#C4B5FD" }]}>USE REAL L2</Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.coordFoot}>
              Preview only — in-flight branch is still decided by your Level 2 choice.
            </Text>
          </View>
        </View>
      ) : null}

      {/* View toggle button */}
      {externalHud ? null : (
      <Pressable
        style={styles.viewToggle}
        onPress={() => { feel("select"); setExteriorView((v) => !v); }}
        hitSlop={8}
        testID="air-view-toggle"
      >
        <Text style={styles.viewToggleText}>
          {exteriorView ? "COCKPIT" : "EXTERIOR"}
        </Text>
      </Pressable>
      )}

      {/* Debug level jump — long-press to skip forward. Mirrors Space's
          debug chrome so testing + QA can reach L10 without playing the
          full ladder. Safe to leave in during development. */}
      {externalHud ? null : (
      <Pressable
        onPress={() => {
          /* tap no-op so single taps don't fire by accident */
        }}
        onLongPress={() => {
          if (!gameOverReason && !briefingPendingRef.current) {
            advanceLevel(true);
          }
        }}
        delayLongPress={400}
        style={styles.debugJump}
        hitSlop={8}
        testID="air-debug-next"
      >
        <Text style={styles.debugJumpText}>
          DBG ▸ L{Math.min(AIR_LEVELS.length, levelRef.current + 1)}
        </Text>
      </Pressable>
      )}

      {/* Mission recap (mission runs show the play screen's result) */}
      {sortie ? null : <AirGameOverCard
        reason={gameOverReason}
        recap={recap}
        fallbackLevel={levelRef.current}
        fallbackLevelName={spec.name}
        fallbackScore={Math.round(scoreRef.current)}
        viewportH={box.h}
        onReplay={resetRun}
      />}

      {briefingPending ? (
        <ThrottleFloorBrief
          slug="air"
          accent="#0369A1"
          vehicle="jet"
          cta="TAKE OFF"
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

// ----------------------------------------------------------------- //
// Styles                                                            //
// ----------------------------------------------------------------- //

const styles = StyleSheet.create({
  underBar: { top: 70, left: 16 },
  hudToastWrap: {
    position: "absolute",
    top: 70,
    left: 0,
    right: 0,
    alignItems: "center",
  },
  hudToast: {
    backgroundColor: "rgba(246,248,247,0.94)",
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 8,
    maxWidth: "60%",
  },
  hudToastWarn: { backgroundColor: "rgba(185,56,46,0.92)" },
  hudToastText: {
    color: "#1E293B",
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.6,
    textAlign: "center",
  },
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
  coordPrompt: {
    position: "absolute",
    top: "25%",
    alignSelf: "center",
    backgroundColor: "rgba(2,6,23,0.9)",
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#FBBF24",
    gap: 10,
    maxWidth: "70%",
    zIndex: 15,
  },
  coordPromptText: {
    color: "#F9FAFB",
    fontSize: 13,
    fontWeight: "800",
    textAlign: "center",
  },
  coordBtnRow: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 10,
  },
  coordYes: {
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: "#15803D",
  },
  coordNo: {
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: "#991B1B",
  },
  coordBtnText: {
    color: "#fff",
    fontWeight: "900",
    letterSpacing: 1,
    fontSize: 12,
  },
  atcToast: {
    position: "absolute",
    top: "20%",
    alignSelf: "center",
    paddingHorizontal: 14,
    paddingVertical: 6,
    backgroundColor: "rgba(15,23,42,0.85)",
    borderRadius: 8,
    borderLeftWidth: 3,
    borderLeftColor: "#FBBF24",
  },
  atcToastText: {
    color: "#FBBF24",
    fontWeight: "800",
    fontSize: 12,
    letterSpacing: 0.4,
  },
  viewToggle: {
    position: "absolute",
    top: 8,
    right: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: "rgba(15,23,42,0.75)",
    borderWidth: 1,
    borderColor: "#FBBF24",
    zIndex: 25,
  },
  viewToggleText: {
    color: "#FBBF24",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.1,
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
  exteriorOverlay: {
    position: "absolute",
    zIndex: 5,
  },
  coordPromptHint: {
    color: "#CBD5E1",
    fontSize: 10,
    fontStyle: "italic",
    textAlign: "center",
    letterSpacing: 0.4,
  },
  flickerOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "rgba(220,38,38,0.22)",
    zIndex: 12,
  },
  deadstickHud: {
    position: "absolute",
    top: 10,
    left: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: "rgba(15,23,42,0.75)",
    borderWidth: 1,
    borderColor: "#F59E0B",
    minWidth: 120,
    zIndex: 20,
  },
  deadstickHudLabel: {
    color: "#F9FAFB",
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1.6,
  },
  deadstickHudSub: {
    color: "#FBBF24",
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1.2,
    marginTop: 4,
  },
  respBarTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: "rgba(0,0,0,0.5)",
    overflow: "hidden",
    marginTop: 4,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
  },
  respBarFill: {
    height: "100%",
    borderRadius: 4,
  },
  restartPrompt: {
    position: "absolute",
    bottom: "22%",
    alignSelf: "center",
    backgroundColor: "rgba(2,6,23,0.92)",
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: "#DC2626",
    alignItems: "center",
    gap: 6,
    zIndex: 18,
  },
  restartPromptText: {
    color: "#FCA5A5",
    fontSize: 14,
    fontWeight: "900",
    letterSpacing: 2,
  },
  restartPromptSub: {
    color: "#F9FAFB",
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 0.6,
  },
  restartBtn: {
    marginTop: 4,
    paddingHorizontal: 22,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: "#DC2626",
  },
  restartBtnText: {
    color: "#fff",
    fontWeight: "900",
    fontSize: 13,
    letterSpacing: 1.6,
  },
  // L12 "The Locked Coordinates" — re-entry HUD
  l12Hud: {
    position: "absolute",
    top: 10,
    left: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: "rgba(2,6,23,0.78)",
    borderWidth: 1,
    borderColor: "#F59E0B",
    minWidth: 140,
    zIndex: 20,
    gap: 4,
  },
  l12HudEyebrow: {
    color: "#FBBF24",
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 2,
  },
  l12HudLabel: {
    color: "#F9FAFB",
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1.4,
    marginTop: 2,
  },
  l12BarTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: "rgba(0,0,0,0.5)",
    overflow: "hidden",
    marginTop: 3,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
  },
  l12BarFill: {
    height: "100%",
    borderRadius: 4,
  },
  l12HudBadge: {
    color: "#67E8F9",
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1.2,
    marginTop: 4,
  },
  // L12 branch-picker modal
  coordModal: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(5,0,23,0.4)",
    zIndex: 50,
  },
  coordCard: {
    width: "78%",
    maxWidth: 420,
    padding: 18,
    backgroundColor: "#140C2E",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#7C3AED",
    gap: 6,
  },
  coordEyebrow: {
    color: "#67E8F9",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 2,
  },
  coordTitle: {
    color: "#F5E9FF",
    fontSize: 18,
    fontWeight: "900",
    letterSpacing: -0.3,
  },
  coordBody: {
    color: "#C4B5FD",
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
  },
  coordBtnsWrap: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginTop: 12,
  },
  coordBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
  },
  coordBtnGhost: {
    borderColor: "#4C1D95",
    backgroundColor: "transparent",
  },
  coordBtnLock: {
    borderColor: "#F97316",
    backgroundColor: "#F97316",
  },
  coordFoot: {
    color: "#9CA3AF",
    fontSize: 10,
    marginTop: 10,
    fontStyle: "italic",
  },
  // L11 "The Swarm's Own Song" — sector-map HUD
  l11Hud: {
    position: "absolute",
    bottom: 12,
    alignSelf: "center",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: "rgba(2,6,23,0.78)",
    borderWidth: 1,
    borderColor: "#7C3AED",
    minWidth: 200,
    zIndex: 20,
    gap: 4,
    alignItems: "center",
  },
  l11HudEyebrow: {
    color: "#C4B5FD",
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 2,
  },
  l11SectorRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 6,
    height: 48,
    marginVertical: 4,
  },
  l11SectorBarWrap: {
    width: 18,
    height: 48,
    alignItems: "center",
    justifyContent: "flex-end",
    borderRadius: 3,
    paddingVertical: 2,
    paddingHorizontal: 2,
  },
  l11SectorBarCur: {
    borderWidth: 1,
    borderColor: "#67E8F9",
    backgroundColor: "rgba(103,232,249,0.1)",
  },
  l11HudLabel: {
    color: "#F9FAFB",
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1.4,
    marginTop: 2,
  },
  l11BarTrack: {
    width: 180,
    height: 8,
    borderRadius: 4,
    backgroundColor: "rgba(0,0,0,0.5)",
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
  },
  l11BarFill: {
    height: "100%",
    borderRadius: 4,
  },
});
