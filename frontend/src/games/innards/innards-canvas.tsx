// Innards — the SALIHUB pill-cam submersible game.
// -----------------------------------------------------------------
// Phase A: L1 + L2 playable, L3..L9 scaffolded in `levels.ts` and
// surfaced on the debrief card. Cockpit-first throughout — the
// writer never sees the hero's face, only the porthole + dashboard
// chrome around the live SVG scene.
//
// Controls (MGC default right-handed cluster):
//   • Throttle = vessel engine speed (floored by level minimum).
//   • Bank = micro-steer left/right inside the tunnel.
//   • Dropping the homing beacon = tap the HOMING BEACON button in
//     the 5-second L2 window (cosmetic in Phase A per owner spec;
//     scored as a bonus).
//
// Game loop stays identical in shape to Land: a single
// requestAnimationFrame tick drives time, scores, level advance,
// and the SVG background scroll.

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
import { useMGC, type MGCControlState } from "@/src/games/mgc/console";
import { useBeeps } from "@/src/games/space/beeps";
import {
  INNARDS_LEVELS,
  innardsLevel,
  innardsThrottleFloor,
} from "./levels";
import { recordRun } from "./highscores";
import InnardsGameOverCard, {
  type InnardsLocalRank,
  type InnardsRecap,
} from "./game-over-card";
import InnardsCockpitView from "./cockpit-view";
import InnardsSceneRouter from "./scene-router";
import ThrottleFloorBrief from "@/src/games/common/throttle-floor-brief";
import type { EndgameMode } from "./endgame-scene";
import {
  createRecorder,
  getLastTelemetry,
  saveTelemetry,
  type SampleKind,
  type TelemetryRecorder,
  type TelemetryRun,
} from "./telemetry";
import type { ColonyGhost, ColonyMode } from "./colony-scene";
import type { EscortHazard } from "./scene-router";
import type { MirrorCaption } from "./mirror-scene";
import ColonyPuzzleOverlay, {
  type ForensicResult,
} from "./colony-puzzle-overlay";
import { feel } from "@/src/games/salihub/feel";
import {
  MISSION_CLEARED,
  type MissionProps,
  useEntranceHold,
  useMissionReport,
} from "@/src/games/salihub/missions/engine";

// ----------------------------------------------------------------- //
// Dev helper                                                        //
// ----------------------------------------------------------------- //
// Set to 1 for production. Raise 2..10 to jump straight into a scene
// for screenshot QA (does NOT alter gameplay after resetRun).
const DEV_START_LEVEL = 1;
// When DEV_START_LEVEL === 9 or 10, this decides which branch to
// boot into: false → L9b rescue/L10 foresight (win branch), true →
// L9a siege/L10 forensic (loss branch).
const DEV_START_L9_SIEGE = false;

// ----------------------------------------------------------------- //
// Tunables                                                          //
// ----------------------------------------------------------------- //

// L1 (plate scene) auto-advances after this many seconds.
const INTRO_SEC = 8;
// L2 (esophagus) beacon window — writer has this long after L2
// begins to tap the HOMING BEACON button for a bonus. Window kept
// short enough (4s) to resolve BEFORE the WATER SURGE at 5s, so the
// "BEACON MISSED" brief gets its own visibility slot (bug caught by
// iter 68 where surge fired in the same frame and wiped it).
const BEACON_WINDOW_SEC = 4;
// Score bonus for dropping the beacon in time.
const BEACON_BONUS = 150;
// Score per auto-photo (reserved for L3+, declared here so Phase A
// can seed the recap).
const PHOTO_BONUS = 25;
// Base esophagus scroll speed (world units per second at throttle=1).
const ESOPHAGUS_BASE_SPEED = 1.1;
// Water surge multiplier during L2 — scroll speed spikes briefly.
const WATER_SURGE_MULT = 2.6;
// Water surge triggers at this offset into L2 (seconds).
const WATER_SURGE_AT = 5;
// Water surge duration (seconds).
const WATER_SURGE_LEN = 2.4;

// -------- L3 (Stomach) tuning --------
// Interval between automatic photo snaps (seconds). spec.hazards
// .photoOps gives the target per level duration; we convert it here.
const L3_FLASH_LEN = 0.35;
// Clear bonus for surviving L3 (adds to score on L3 → L4 transition).
const L3_CLEAR_BONUS = 300;
// L3 sample pods (writer-tap collectibles). Two pods fade in during
// the stomach pool; each tap awards SAMPLE_BONUS + records a sample
// kind in telemetry. Timings are expressed as fraction of the level
// duration so the pods arrive on the same beat regardless of tuning.
const L3_SAMPLE_BONUS = 120;
// Lanes (-1..+1) mapped from bank input — reserved for future
// "swipe to grab" interaction; sample pods currently use tap only.
// Stationary pods: two of them, appearing at these fractions of
// level elapsed/max duration and disappearing at +1.7s after their
// arrival window.
const L3_SAMPLE_SCHEDULE: {
  kind: SampleKind;
  appearAt: number;
  lane: number;
  window: number;
}[] = [
  { kind: "mucosa",   appearAt: 0.22, lane: -0.4, window: 4.5 },
  { kind: "chyme",    appearAt: 0.62, lane:  0.4, window: 4.5 },
];

// -------- L4 (Acid / Pressure Hull) tuning --------
// Hull integrity starts at this (1 = pristine, 0 = breach).
const L4_HULL_START = 1;
// Baseline acid burn rate per second (hull units/s). Scaled by
// (1 - 0.8 * throttle) so revving pushes acid off the hull.
const L4_BURN_RATE = 1 / 90; // 1/90 per sec → ~90s to melt through at idle
// How much throttle reduces burn (fraction).
const L4_THROTTLE_SHIELD = 0.75;
// Splash events: every N seconds a corrosive splash hits the port­hole.
const L4_SPLASH_EVERY = 4.5;
// Corrosive splash extra damage (one-off per splash).
const L4_SPLASH_DAMAGE = 0.04;
// Length of splash visual (seconds).
const L4_SPLASH_LEN = 1.2;
// Clear bonus for surviving L4 full duration (breach never reached).
const L4_CLEAR_BONUS = 600;
// Consolation bonus if the player times out / hull breaches.
const L4_CONSOLATION_BONUS = 150;

// -------- L5 (Bile Ledge) tuning --------
// Flush builds up at a steady rate; writer just needs to wait.
const L5_CLEAR_BONUS = 200;

// -------- L6 (Flushed Onward) tuning --------
// Forced scroll speed — the water flush is irresistible.
const L6_FLUSH_SPEED = 2.4;
const L6_CLEAR_BONUS = 400;

// -------- L7 (Boundary Stab) tuning --------
// Stab meter grows with throttle × dt. At rate 0.06, idle throttle
// floor of 0.65 takes ~26s to breach; full throttle breaches in
// ~17s. If the writer idles past the 35s cap without breaching →
// fail with modest consolation.
const L7_STAB_RATE = 0.06;
const L7_CLEAR_BONUS = 500;
// If timeout without breaching → fail with modest consolation.
const L7_CONSOLATION_BONUS = 100;

// -------- L8 (Tsunami Crest) tuning --------
// Last N seconds of L8 are averaged into the branch decision.
const L8_WINDOW_SEC = 6;
// Average-throttle threshold that routes to the siege ending.
// Below this → rescue (win) ending; at or above → siege (loss).
const L8_SIEGE_THRESHOLD = 0.85;
const L8_CLEAR_BONUS = 600;

// -------- L9 tuning --------
// L9a (Immune Siege / LOSS): hull drains fast, inevitable breach.
// At idle throttle floor of 0.7, hull breaches in ~14s; at full
// throttle it holds past the 25s cap and times out with the
// "swarm overwhelmed" message. Either way it's a fail — the
// rate just controls which flavour of loss the writer sees.
const L9A_HULL_DRAIN = 1 / 14;
const L9A_HULL_THROTTLE_SHIELD = 0.55;
const L9A_CONSOLATION_BONUS = 500;
// L9b (Worm Rescue / WIN): rescue meter grows with throttle × dt.
// At idle throttle 0.7, rescue reaches 1.0 in ~22s; at full
// throttle in ~15s. Cap is 25s, so the writer can idle to a win.
const L9B_RESCUE_RATE = 0.065;
const L9B_WIN_BONUS = 2000;
const L9B_CONSOLATION_BONUS = 400;

// -------- L10 (Flashback / The Colony) tuning --------
// Mode is decided by the L9 branch:
//   win (worm rescue) → "foresight" — Path A
//   fail (siege)      → "forensic"  — Path B
// Both paths are capped by the level duration. Immune shift happens
// at this fraction of the duration (roughly halfway).
const L10_SHIFT_FRACTION = 0.5;
// Path A — foresight collision tuning. A ghost marker "clips" the
// porthole when its 'at' time is within this window of elapsed AND
// the bank is outside the ghost's lane. A clip = hull chip damage.
const L10_CLIP_WINDOW = 0.35;      // seconds
const L10_CLIP_DAMAGE = 0.15;      // fraction of 1.0 hull
const L10_HULL_START = 1;
// Clip tolerance — distance between bank and ghost lane under which
// the writer is "on top of" the hazard and takes the clip.
const L10_LANE_CLIP_TOL = 0.42;
// Path A clear bonus — awarded when the writer reaches the end
// without the hull breaching.
const L10A_CLEAR_BONUS = 900;
const L10A_HULL_BREACH_PENALTY = -200;
// Path B — forensic quiz. Each correct card = bonus; each wrong
// card = small penalty. Cards are generated from telemetry.
const L10B_CORRECT_BONUS = 400;
const L10B_WRONG_PENALTY = -100;
const L10B_COMPLETE_BONUS = 600;
// Default ghost set if telemetry is missing (first-ever run). Keeps
// Path A playable even without a prior expedition.
const L10_DEFAULT_GHOSTS: ColonyGhost[] = [
  { lane: -0.5, at: 4,  kind: "waterSurge" },
  { lane:  0.5, at: 8,  kind: "acidSplash" },
  { lane: -0.4, at: 12, kind: "acidSplash" },
  { lane:  0.6, at: 16, kind: "wallStuck" },
  { lane: -0.3, at: 22, kind: "siegeFail" },
  { lane:  0.5, at: 28, kind: "crestHot" },
];

// -------- L11 (The Grey Pill — Escort) tuning --------
// Escort HP starts at 1.0. Each unshielded hit removes this much.
const L11_HIT_DAMAGE = 0.34;
// Hazard schedule — three incoming hits the writer must brace.
const L11_HAZARDS: EscortHazard[] = [
  { at: 9,  lane: -0.5 },
  { at: 18, lane:  0.5 },
  { at: 27, lane:  0.0 },
];
// BRACE window: tap the button and the shield holds for this many
// seconds. Cooldown prevents spamming.
const L11_BRACE_HOLD_SEC = 1.8;
const L11_BRACE_COOLDOWN_SEC = 2.4;
// Clear bonus awarded on escort survival (HP > 0 at end).
const L11_CLEAR_BONUS = 800;
// Per-hazard brace bonus.
const L11_SHIELD_BONUS = 150;
// Consolation if the escort dies — run continues to L12 (planned).
const L11_CONSOLATION_BONUS = 250;
// Lag constant — how fast the escort craft catches up to the
// player's bank. Lower = laggier.
const L11_ESCORT_FOLLOW_RATE = 1.6;

// -------- L12 (Mirror Finale) tuning --------
// L12 is a narrative scene — low throttle, static mirror reveal.
// Each flag the player collected during the run adds a line to the
// mirror's monologue + a bonus to the final score. Duration cap
// drives the auto-end.
const L12_BASE_BONUS = 400;
const L12_FLAG_BONUS = 150;
const L12_IDEAL_BONUS = 400;
// When all three "core" flags are set (beacon dropped, both samples,
// escort delivered) the writer earns the IDEAL ending bonus on top.
// Captions begin at this offset so the mirror "wakes up" first.
const L12_FIRST_CAPTION_SEC = 2.5;
const L12_CAPTION_STEP_SEC = 2.0;

// ----------------------------------------------------------------- //
// Component                                                         //
// ----------------------------------------------------------------- //

type Props = MissionProps & {
  state: MGCControlState | null;
};

export default function InnardsCanvas({ state, mission, onMissionEnd }: Props) {
  // Mission mode: one passage of three levels (see salihub/missions).
  // resetRun boots straight into its first scene, the same path the
  // QA start level uses.
  const [passage] = useState(mission);
  const mgc = useMGC();
  // Hold the run still while the entrance countdown shows.
  const entranceHold = useEntranceHold();
  const mgcRef = useRef(mgc);
  mgcRef.current = mgc;
  const beeps = useBeeps();

  // --- live state refs (never trigger re-render) ---------------- //
  const levelRef = useRef(1);
  const levelElapsedRef = useRef(0);
  const scoreRef = useRef(0);
  const scrollRef = useRef(0);             // esophagus/tunnel scroll offset
  const throttleRef = useRef(0);
  const bankRef = useRef(0);
  const jostleRef = useRef(0);
  const depthRef = useRef(0);              // 0..1 progress through body
  const beaconDroppedRef = useRef(false);
  const beaconDeadlineRef = useRef<number | null>(null); // ts() ms when window closes
  const photosTakenRef = useRef(0);
  const nextPhotoAtRef = useRef<number | null>(null); // seconds into L3
  const photoFlashRef = useRef(0); // 0..1, decays each frame
  const hullIntegrityRef = useRef(L4_HULL_START);
  const nextSplashAtRef = useRef<number | null>(null); // seconds into L4
  const splashRef = useRef(0); // 0..1, decays each frame
  // Phase C refs (L5–L9)
  const flushPctRef = useRef(0);               // L5: 0..1
  const stabPctRef = useRef(0);                // L7: 0..1
  const crestPctRef = useRef(0);               // L8: 0..1
  const crestSamplesRef = useRef<number[]>([]); // L8 throttle samples
  const l8SiegeRef = useRef<boolean | null>(null); // decided at end of L8
  const l9ProgressRef = useRef(0);             // L9b: rescue 0..1; L9a cosmetic
  const l9WbcProgressRef = useRef(0);          // L9a: 0..1 (cosmetic swarm advance)
  // L10 refs — populated at L9→L10 advance.
  const colonyModeRef = useRef<ColonyMode>("foresight");
  const colonyGhostsRef = useRef<ColonyGhost[]>([]);
  const colonyShiftAtRef = useRef(0);          // seconds into L10
  const colonyClippedRef = useRef<number[]>([]);
  const colonyShiftAnnouncedRef = useRef(false);
  const colonyDoneRef = useRef(false);
  const colonyCorrectRef = useRef(0);          // Path B tally
  const colonyTotalRef = useRef(0);
  const samplesCollectedRef = useRef<SampleKind[]>([]);
  // L11 refs — populated at L10→L11 advance.
  const escortLaneRef = useRef(0);        // lagged follow of player bank
  const escortHpRef = useRef(1);          // 0..1
  const escortHazardsRef = useRef<EscortHazard[]>([]);
  const braceActiveRef = useRef(false);
  const braceUntilRef = useRef(0);        // ts() ms
  const braceReadyAtRef = useRef(0);      // ts() ms (cooldown ends)
  const l11DoneRef = useRef(false);
  // L12 refs — populated at L11→L12 advance.
  const mirrorCaptionsRef = useRef<MirrorCaption[]>([]);
  const mirrorGreyPillSurvivedRef = useRef(false);
  const l12DoneRef = useRef(false);
  // Telemetry recorder for the current run.
  const telemetryRef = useRef<TelemetryRecorder>(createRecorder());
  // Previous telemetry (loaded on mount) — seeds L10 Path A/B.
  const prevTelemetryRef = useRef<TelemetryRun | null>(null);
  // Live snapshot of THIS run, captured at the L9→L10 hand-off so
  // the forensic quiz reads from the run that just ended (not the
  // previous run loaded on mount).
  const liveRunSnapRef = useRef<TelemetryRun | null>(null);
  const briefTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Second brief slot — holds the "delayed intro after clear bonus"
  // timer so a fast level transition can cancel the previous level's
  // intro before it overwrites the current level's clear brief. Bug
  // caught by iter 45 (L7 at full throttle lasts ~2s → old intro
  // wrote over the "WALL BREACHED · +500" banner).
  const introTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const runStartMsRef = useRef<number | null>(null);
  const totalMsRef = useRef(0);
  const gameOverReasonRef = useRef<string | null>(null);
  const floorStuckRef = useRef(false);
  const surgeAnnouncedRef = useRef(false);
  const warningRef = useRef<string | null>(null);
  const hullAlertRef = useRef<string | null>(null);

  // --- React state (only for things the UI genuinely re-renders) --- //
  const [brief, setBrief] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [hullAlert, setHullAlert] = useState<string | null>(null);
  const [floorStuck, setFloorStuck] = useState(false);
  const [gameOverReason, setGameOverReason] = useState<string | null>(null);
  const [recap, setRecap] = useState<InnardsRecap | null>(null);
  const [showBeacon, setShowBeacon] = useState(false);
  const [beaconProgress, setBeaconProgress] = useState(1); // 1..0 (shrinks)
  // L3 — live set of pod ids currently visible on screen. Driven by
  // the game loop; mutations use setSamplePods so the overlay can
  // appear/disappear.
  const [samplePods, setSamplePods] = useState<SampleKind[]>([]);
  // L10 — show the forensic quiz when the colony level is active and
  // the mode is forensic. Toggled from runTick / advanceLevel.
  const [showForensicQuiz, setShowForensicQuiz] = useState(false);
  // L11 — surfaced so the BRACE button + escort HP meter re-render.
  const [braceVisible, setBraceVisible] = useState(false);
  const [escortHpUI, setEscortHpUI] = useState(1);
  const [braceCooldownLeft, setBraceCooldownLeft] = useState(0);
  const [box, setBox] = useState({ w: 0, h: 0 });
  // Pre-launch throttle-floor brief gate — holds the loop at zero
  // until the writer dismisses it the first time they swallow the
  // pill-cam on this device.
  const briefingPendingRef = useRef(true);
  const [briefingPending, setBriefingPending] = useState(true);
  // `renderTick` nudges the component on every rAF so the SVG scene
  // (which reads refs) repaints without us lifting every pixel into
  // React state.
  const [renderTick, setRenderTick] = useState(0);

  const ts = () =>
    (typeof performance !== "undefined" ? performance.now() : Date.now());

  // Single pipe for every brief banner — cancels any pending hide
  // timer so a new brief never gets wiped out by a stale one from
  // the previous beat. Pass `null` + holdMs=0 to clear immediately.
  const showBrief = useCallback((text: string | null, holdMs = 2600) => {
    if (briefTimerRef.current) {
      clearTimeout(briefTimerRef.current);
      briefTimerRef.current = null;
    }
    setBrief(text);
    if (text !== null && holdMs > 0) {
      briefTimerRef.current = setTimeout(() => {
        setBrief(null);
        briefTimerRef.current = null;
      }, holdMs);
    }
  }, []);

  // ---- reset ---- //
  // advanceLevel ends a cleared passage through endRun, declared below.
  const endRunRef = useRef<
    ((reason: string, outcome: "win" | "fail") => Promise<void>) | null
  >(null);
  const resetRun = useCallback(() => {
    if (introTimerRef.current) {
      clearTimeout(introTimerRef.current);
      introTimerRef.current = null;
    }
    const startLevel = Math.max(1, Math.min(12, passage?.first ?? DEV_START_LEVEL));
    levelRef.current = startLevel;
    levelElapsedRef.current = 0;
    scoreRef.current = 0;
    scrollRef.current = 0;
    throttleRef.current = startLevel >= 2 ? innardsLevel(startLevel).startThrottle : 0;
    bankRef.current = 0;
    jostleRef.current = 0;
    depthRef.current = 0;
    beaconDroppedRef.current = false;
    beaconDeadlineRef.current = null;
    photosTakenRef.current = 0;
    nextPhotoAtRef.current = null;
    photoFlashRef.current = 0;
    hullIntegrityRef.current = L4_HULL_START;
    nextSplashAtRef.current = startLevel === 4 ? L4_SPLASH_EVERY : null;
    splashRef.current = 0;
    flushPctRef.current = 0;
    stabPctRef.current = 0;
    crestPctRef.current = 0;
    crestSamplesRef.current = [];
    // When jumping straight to L9 or L10 for dev QA, pre-seed the
    // branch decision so EndgameScene / ColonyScene render a
    // deterministic mode instead of defaulting to rescue every time.
    l8SiegeRef.current =
      startLevel === 9 || startLevel === 10 ? DEV_START_L9_SIEGE : null;
    l9ProgressRef.current = 0;
    l9WbcProgressRef.current = 0;
    // L10 reset
    colonyModeRef.current = l8SiegeRef.current ? "forensic" : "foresight";
    colonyGhostsRef.current = [];
    colonyShiftAtRef.current = 0;
    colonyClippedRef.current = [];
    colonyShiftAnnouncedRef.current = false;
    colonyDoneRef.current = false;
    colonyCorrectRef.current = 0;
    colonyTotalRef.current = 0;
    samplesCollectedRef.current = [];
    setSamplePods([]);
    setShowForensicQuiz(false);
    // L11 reset
    escortLaneRef.current = 0;
    escortHpRef.current = 1;
    escortHazardsRef.current = L11_HAZARDS.map((h) => ({ ...h }));
    braceActiveRef.current = false;
    braceUntilRef.current = 0;
    braceReadyAtRef.current = 0;
    l11DoneRef.current = false;
    setBraceVisible(false);
    setEscortHpUI(1);
    setBraceCooldownLeft(0);
    // L12 reset
    mirrorCaptionsRef.current = [];
    mirrorGreyPillSurvivedRef.current = false;
    l12DoneRef.current = false;
    // Fresh telemetry recorder for this run.
    telemetryRef.current = createRecorder();
    liveRunSnapRef.current = null;
    runStartMsRef.current = null;
    totalMsRef.current = 0;
    gameOverReasonRef.current = null;
    floorStuckRef.current = false;
    surgeAnnouncedRef.current = false;
    setFloorStuck(false);
    setWarning(null);
    warningRef.current = null;
    setHullAlert(null);
    hullAlertRef.current = null;
    showBrief(innardsLevel(startLevel).intro, 3200);
    setGameOverReason(null);
    setRecap(null);
    setShowBeacon(false);
    setBeaconProgress(1);
    // If dev-booting straight into L10, seed Path A ghosts from
    // previous telemetry (or defaults).
    if (startLevel === 10) {
      seedColonyGhosts();
      if (colonyModeRef.current === "forensic") {
        setShowForensicQuiz(true);
      }
    }
    mgcRef.current.setHud({ score: 0, lives: 3 });
    mgcRef.current.setLevel(startLevel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showBrief]);

  // Load previous telemetry once on mount so L10 Path A / B have
  // prior-run data available even if the user resets mid-session.
  useEffect(() => {
    getLastTelemetry()
      .then((run) => {
        prevTelemetryRef.current = run;
      })
      .catch(() => {
        prevTelemetryRef.current = null;
      });
  }, [passage]);

  const seedColonyGhosts = useCallback(() => {
    const prev = prevTelemetryRef.current;
    const maxGhosts = 6;
    const dur = innardsLevel(10).maxDurationSec;
    let ghosts: ColonyGhost[] = [];
    if (prev && prev.events.length > 0 && prev.totalMs > 0) {
      // Distribute events over the L10 duration. Use event ordering
      // to lay them out evenly; pick lane from event index parity
      // with slight jitter so they look hand-placed.
      const picks = prev.events.slice(0, maxGhosts);
      picks.forEach((ev, i) => {
        const t = ((i + 0.5) / picks.length) * dur * 0.9 + 1.5;
        const lane = (i % 2 === 0 ? -1 : 1) * (0.3 + ((i * 7) % 5) * 0.08);
        ghosts.push({ lane, at: t, kind: ev.kind, note: ev.note });
      });
    }
    if (ghosts.length === 0) {
      ghosts = L10_DEFAULT_GHOSTS.map((g) => ({ ...g }));
    }
    colonyGhostsRef.current = ghosts;
    colonyShiftAtRef.current = dur * L10_SHIFT_FRACTION;
  }, []);

  useEffect(() => {
    resetRun();
    return () => {
      if (briefTimerRef.current) {
        clearTimeout(briefTimerRef.current);
        briefTimerRef.current = null;
      }
      if (introTimerRef.current) {
        clearTimeout(introTimerRef.current);
        introTimerRef.current = null;
      }
    };
  }, [resetRun]);

  // ---- advance level ---- //
  const advanceLevel = useCallback(() => {
    const prev = levelRef.current;
    // Mission mode: getting through the passage's last level clears it.
    if (passage && prev >= passage.last && passage.last < INNARDS_LEVELS.length) {
      void endRunRef.current?.(MISSION_CLEARED, "win");
      return;
    }
    const next = prev + 1;
    if (next > INNARDS_LEVELS.length) return;

    // Award clear bonus for the level the writer just finished
    // before we flip to the next one.
    let clearBrief: string | null = null;
    if (prev === 3) {
      scoreRef.current += L3_CLEAR_BONUS;
      clearBrief = `STOMACH CLEARED · +${L3_CLEAR_BONUS}`;
      beeps.play("chime");
    }

    if (prev === 4) {
      // L4 survived without the hull breaching — full clear bonus.
      scoreRef.current += L4_CLEAR_BONUS;
      clearBrief = `HULL HELD · +${L4_CLEAR_BONUS}`;
      beeps.play("chime");
      // Clear any lingering hull alert from L4.
      hullAlertRef.current = null;
      setHullAlert(null);
    }

    if (prev === 5) {
      scoreRef.current += L5_CLEAR_BONUS;
      clearBrief = `FLUSH INCOMING · +${L5_CLEAR_BONUS}`;
      beeps.play("chime");
    }

    if (prev === 6) {
      scoreRef.current += L6_CLEAR_BONUS;
      clearBrief = `SMALL INTESTINE CLEARED · +${L6_CLEAR_BONUS}`;
      beeps.play("chime");
      telemetryRef.current.hazard(
        "flushCarried",
        6,
        runStartMsRef.current ?? ts(),
      );
    }

    if (prev === 7) {
      scoreRef.current += L7_CLEAR_BONUS;
      clearBrief = `VILLI WALL BREACHED · +${L7_CLEAR_BONUS}`;
      beeps.play("chime");
      telemetryRef.current.hazard(
        "wallBreached",
        7,
        runStartMsRef.current ?? ts(),
      );
    }

    if (prev === 8) {
      scoreRef.current += L8_CLEAR_BONUS;
      const samples = crestSamplesRef.current;
      const prevSpec = innardsLevel(8);
      const effectiveFallback = Math.max(throttleRef.current, prevSpec.startThrottle);
      const avg =
        samples.length > 0
          ? samples.reduce((a, b) => a + b, 0) / samples.length
          : effectiveFallback;
      const siege = avg >= L8_SIEGE_THRESHOLD;
      l8SiegeRef.current = siege;
      clearBrief = siege
        ? `CRESTED HOT · +${L8_CLEAR_BONUS} · routing to BLOODSTREAM`
        : `WAVE PASSED YOU · +${L8_CLEAR_BONUS} · routing to GUT EXIT`;
      beeps.play("chime");
      telemetryRef.current.hazard(
        siege ? "crestHot" : "crestCool",
        8,
        runStartMsRef.current ?? ts(),
      );
    }

    if (prev === 9) {
      // L9 completion already fires its own outcome brief ("WORM'S
      // GRACE · ...", "SWARM OVERWHELMED · ...", "SIEGE COST · ...")
      // from runTick before calling advanceLevel. Don't overwrite it
      // with FLASHBACK ENGAGED — just hold on-screen for a beat, THEN
      // roll the L10 intro.
      beeps.play("chime");
    }

    levelRef.current = next;
    levelElapsedRef.current = 0;

    // Queue the clear-bonus brief first, then roll the intro once
    // the writer has had ~1.4s to read it. The introTimer is tracked
    // so a fast level transition (e.g. L7 at full throttle, which
    // can last <2s) cancels the previous level's intro BEFORE it
    // overwrites this level's clear-bonus message.
    if (introTimerRef.current) {
      clearTimeout(introTimerRef.current);
      introTimerRef.current = null;
    }
    const intro = innardsLevel(next).intro;
    if (clearBrief) {
      showBrief(clearBrief, 1700);
      introTimerRef.current = setTimeout(() => {
        showBrief(intro, 2600);
        introTimerRef.current = null;
      }, 1800);
    } else if (prev === 9 || prev === 10 || prev === 11) {
      // L9/L10/L11 outcome briefs are already on-screen with a
      // ~1800ms hold — let them breathe before the next intro rolls
      // over them.
      introTimerRef.current = setTimeout(() => {
        showBrief(intro, 2600);
        introTimerRef.current = null;
      }, 1900);
    } else {
      showBrief(intro, 2600);
    }

    mgcRef.current.setLevel(next);
    beeps.play("chime");
    if (next === 2) {
      // Open the beacon prompt for 5 seconds.
      setShowBeacon(true);
      beaconDeadlineRef.current = ts() + BEACON_WINDOW_SEC * 1000;
      setBeaconProgress(1);
    }
    if (next === 3) {
      // Schedule the first auto-photo. photoOps is "snaps per level
      // duration", so interval = duration / photoOps.
      const spec = innardsLevel(3);
      const ops = Math.max(1, spec.hazards?.photoOps ?? 6);
      const interval = spec.maxDurationSec / ops;
      nextPhotoAtRef.current = interval * 0.5; // first snap arrives earlier
      setSamplePods([]);
    }
    if (next === 4) {
      hullIntegrityRef.current = L4_HULL_START;
      nextSplashAtRef.current = L4_SPLASH_EVERY;
      splashRef.current = 0;
    }
    if (next === 5) {
      flushPctRef.current = 0;
    }
    if (next === 7) {
      stabPctRef.current = 0;
    }
    if (next === 8) {
      crestPctRef.current = 0;
      crestSamplesRef.current = [];
    }
    if (next === 9) {
      l9ProgressRef.current = 0;
      l9WbcProgressRef.current = 0;
      if (l8SiegeRef.current) {
        hullIntegrityRef.current = 1;
      }
    }
    if (next === 10) {
      // Mode is decided by the L9 branch: siege (L9a fail) → forensic.
      // rescue (L9b win) → foresight.
      const siege = l8SiegeRef.current === true;
      colonyModeRef.current = siege ? "forensic" : "foresight";
      colonyClippedRef.current = [];
      colonyShiftAnnouncedRef.current = false;
      colonyDoneRef.current = false;
      colonyCorrectRef.current = 0;
      colonyTotalRef.current = 0;
      hullIntegrityRef.current = L10_HULL_START;
      // Snapshot THIS run's telemetry so the forensic quiz is built
      // from the events that just happened (sample collections,
      // beacon miss, siege/rescue branch). Fallback to the previous
      // run only if this snap is somehow empty — handled inside
      // ColonyPuzzleOverlay.
      const nowTs = ts();
      liveRunSnapRef.current = telemetryRef.current.snapshot({
        endedAt: new Date().toISOString(),
        outcome: "paused",
        reason: "flashback",
        maxLevel: 9,
        totalMs:
          runStartMsRef.current !== null ? nowTs - runStartMsRef.current : 0,
        finalScore: Math.max(0, Math.round(scoreRef.current)),
        l9Branch: siege ? "siege" : "rescue",
      });
      seedColonyGhosts();
      if (colonyModeRef.current === "forensic") {
        setShowForensicQuiz(true);
      } else {
        setShowForensicQuiz(false);
      }
    }
    if (next === 12) {
      // L12 — mirror finale. Pull every flag the writer set during
      // this run and compose a caption deck the mirror speaks back.
      mirrorGreyPillSurvivedRef.current = escortHpRef.current > 0;
      const captions: MirrorCaption[] = [];
      let at = L12_FIRST_CAPTION_SEC;

      // Opening — always.
      captions.push({ at, text: "You came back." });
      at += L12_CAPTION_STEP_SEC;

      // Escort outcome — always surfaced.
      if (mirrorGreyPillSurvivedRef.current) {
        captions.push({ at, text: "I woke up because you stayed close." });
      } else {
        captions.push({ at, text: "I almost didn't wake up at all." });
      }
      at += L12_CAPTION_STEP_SEC;

      // Beacon flag.
      if (beaconDroppedRef.current) {
        captions.push({ at, text: "Your beacon sang all the way down." });
        at += L12_CAPTION_STEP_SEC;
      }

      // Sample collection.
      const samples = samplesCollectedRef.current;
      if (samples.length >= 2) {
        captions.push({ at, text: "The archive is complete. Thank you." });
        at += L12_CAPTION_STEP_SEC;
      } else if (samples.length === 1) {
        captions.push({ at, text: `One sample — ${samples[0]}. Enough to start.` });
        at += L12_CAPTION_STEP_SEC;
      }

      // Colony outcome echo.
      if (l8SiegeRef.current === true) {
        captions.push({ at, text: "The swarm remembers your face." });
        at += L12_CAPTION_STEP_SEC;
      } else if (l8SiegeRef.current === false) {
        captions.push({ at, text: "The worm let you go. That's rare." });
        at += L12_CAPTION_STEP_SEC;
      }

      // Final line — always.
      captions.push({ at, text: "Good night, doctor." });

      mirrorCaptionsRef.current = captions;
      l12DoneRef.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beeps, showBrief, seedColonyGhosts, passage]);

  // ---- end run ---- //
  const endRun = useCallback(
    async (reason: string, outcome: InnardsRecap["outcome"]) => {
      if (gameOverReasonRef.current) return;
      gameOverReasonRef.current = reason;
      if (introTimerRef.current) {
        clearTimeout(introTimerRef.current);
        introTimerRef.current = null;
      }
      setGameOverReason(reason);
      const now = ts();
      const totalMs =
        runStartMsRef.current !== null ? now - runStartMsRef.current : 0;
      totalMsRef.current = totalMs;
      const level = levelRef.current;
      const spec = innardsLevel(level);
      // Shorten the L9 name based on which branch actually played
      // so the debrief REACHED cell doesn't truncate as "L9 · Immune
      // Siege /…". Cosmetic polish caught by iter 45.
      const branchName =
        level === 9 && l8SiegeRef.current !== null
          ? l8SiegeRef.current
            ? "Immune Siege"
            : "Worm Rescue"
          : spec.name;
      const finalScore = Math.max(0, Math.round(scoreRef.current));
      // Publish the FINAL score (including any end-run bonus) to the
      // MGC header so the top strip matches the debrief card. Without
      // this the next rAF tick never fires (loop guards on
      // gameOverReasonRef) and the header stays on the pre-bonus
      // value. Bug caught by iter 45.
      mgcRef.current.setHud({ score: finalScore, lives: 3 });
      let rank: InnardsLocalRank | null = null;
      try {
        const res = await recordRun({
          score: finalScore,
          maxLevel: level,
          beaconDropped: beaconDroppedRef.current,
          photosTaken: photosTakenRef.current,
          totalMs,
          reason,
        });
        rank = {
          slot: res.slot,
          isNewRecord: res.isNewRecord,
          previousBest: res.previousBest ? res.previousBest.score : null,
        };
      } catch {
        rank = null;
      }
      setRecap({
        finalScore,
        maxLevel: level,
        maxLevelName: branchName,
        beaconDropped: beaconDroppedRef.current,
        photosTaken: photosTakenRef.current,
        totalMs,
        rank,
        outcome,
      });

      // Persist telemetry snapshot — fire-and-forget. Non-fatal on
      // storage failures.
      try {
        const snapshot = telemetryRef.current.snapshot({
          endedAt: new Date().toISOString(),
          outcome,
          reason,
          maxLevel: level,
          totalMs,
          finalScore,
          l9Branch:
            l8SiegeRef.current === null
              ? null
              : l8SiegeRef.current
              ? "siege"
              : "rescue",
        });
        void saveTelemetry(snapshot);
      } catch {
        // telemetry write is best-effort
      }
    },
    [],
  );
  useEffect(() => {
    endRunRef.current = endRun;
  }, [endRun]);
  useMissionReport({
    mission: passage,
    onMissionEnd,
    reason: gameOverReason,
    recap,
    isWin: () => recap?.outcome === "win",
  });

  // ---- MGC control push ---- //
  useEffect(() => {
    if (!state) return;
    const floor = innardsThrottleFloor(levelRef.current);
    let raw = state.throttle;
    if (raw < floor) {
      raw = floor;
      if (!floorStuckRef.current) {
        floorStuckRef.current = true;
        setFloorStuck(true);
        setWarning("THROTTLE FLOOR · STUCK AT LEVEL MINIMUM");
        warningRef.current = "THROTTLE FLOOR · STUCK AT LEVEL MINIMUM";
        beeps.play("warn");
      }
    } else if (raw > floor + 0.02 && floorStuckRef.current) {
      floorStuckRef.current = false;
      setFloorStuck(false);
      setWarning(null);
      warningRef.current = null;
    }
    throttleRef.current = raw;
    bankRef.current = state.bank;
  }, [state, beeps]);

  // ---- rAF game loop ---- //
  useEffect(() => {
    let raf = 0;
    let last = ts();
    const tick = () => {
      const now = ts();
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (!gameOverReasonRef.current && !entranceHold.current && !briefingPendingRef.current) {
        runTick(dt);
      }
      // nudge render to pick up SVG ref changes
      setRenderTick((n) => (n + 1) % 1_000_000);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const runTick = (dt: number) => {
    const n = levelRef.current;
    const spec = innardsLevel(n);
    levelElapsedRef.current += dt;
    if (runStartMsRef.current === null) runStartMsRef.current = ts();

    // Score accrual (throttle-weighted after L1)
    if (n >= 2) {
      scoreRef.current += spec.scoreRate * throttleRef.current * dt;
    }

    // Beacon countdown — guarded by the deadline ref (which is
    // cleared on tap OR on timeout) so stale closure state can't
    // leave the prompt open across levels.
    if (beaconDeadlineRef.current !== null) {
      const remainingMs = beaconDeadlineRef.current - ts();
      const pct = Math.max(0, Math.min(1, remainingMs / (BEACON_WINDOW_SEC * 1000)));
      setBeaconProgress(pct);
      if (remainingMs <= 0) {
        // Window closed — NOT fatal. We just hide the prompt, mark
        // the miss in telemetry so a later level (L12) can branch
        // on it, and move on. L10 Path A/B also uses this flag.
        setShowBeacon(false);
        beaconDeadlineRef.current = null;
        if (!beaconDroppedRef.current) {
          telemetryRef.current.markBeacon(false);
          telemetryRef.current.hazard(
            "beaconMissed",
            2,
            runStartMsRef.current ?? ts(),
            "window closed",
          );
          showBrief("BEACON MISSED · logged for debrief", 1600);
        }
      }
    }

    // Level-specific tick
    if (n === 1) {
      // L1: scene auto-advances to L2 at INTRO_SEC regardless of
      // controls — the hero is still at the table.
      depthRef.current = 0.02 * (levelElapsedRef.current / INTRO_SEC);
      if (levelElapsedRef.current >= INTRO_SEC) {
        advanceLevel();
      }
    } else if (n === 2) {
      // L2: scroll + water surge + jostle
      const inSurge =
        levelElapsedRef.current >= WATER_SURGE_AT &&
        levelElapsedRef.current < WATER_SURGE_AT + WATER_SURGE_LEN;
      const effectiveThrottle = Math.max(throttleRef.current, spec.startThrottle);
      const speed =
        ESOPHAGUS_BASE_SPEED *
        effectiveThrottle *
        (inSurge ? WATER_SURGE_MULT : 1);
      scrollRef.current += speed * dt;
      depthRef.current = Math.min(0.2, 0.05 + scrollRef.current * 0.06);
      // Jostle ramps up during surge and decays otherwise
      const targetJostle = inSurge ? 0.9 : Math.min(0.4, effectiveThrottle * 0.5);
      jostleRef.current += (targetJostle - jostleRef.current) * dt * 3;
      if (inSurge && !surgeAnnouncedRef.current) {
        surgeAnnouncedRef.current = true;
        showBrief("WATER SURGE — hold on!", 1500);
        beeps.play("warn");
        telemetryRef.current.hazard(
          "waterSurge",
          2,
          runStartMsRef.current ?? ts(),
        );
      }
      if (levelElapsedRef.current >= spec.maxDurationSec) {
        advanceLevel();
      }
    } else if (n === 3) {
      // L3: Stomach — calm pool, gentle scroll, auto-photo snaps, +
      // writer-tap sample pods (real objective, not just scenery).
      const effectiveThrottle = Math.max(throttleRef.current, spec.startThrottle);
      const speed = ESOPHAGUS_BASE_SPEED * 0.45 * effectiveThrottle;
      scrollRef.current += speed * dt;
      depthRef.current = Math.min(0.42, 0.22 + (levelElapsedRef.current / spec.maxDurationSec) * 0.2);
      // Jostle calms down in the stomach pool
      const targetJostle = Math.min(0.2, effectiveThrottle * 0.25);
      jostleRef.current += (targetJostle - jostleRef.current) * dt * 2;

      // Camera flash decay
      if (photoFlashRef.current > 0) {
        photoFlashRef.current = Math.max(0, photoFlashRef.current - dt / L3_FLASH_LEN);
      }

      // Auto-photo snap
      if (
        nextPhotoAtRef.current !== null &&
        levelElapsedRef.current >= nextPhotoAtRef.current
      ) {
        photosTakenRef.current += 1;
        scoreRef.current += PHOTO_BONUS;
        photoFlashRef.current = 1;
        const ops = Math.max(1, spec.hazards?.photoOps ?? 6);
        const interval = spec.maxDurationSec / ops;
        nextPhotoAtRef.current = levelElapsedRef.current + interval;
        showBrief(`📸  AUTO-SNAP · +${PHOTO_BONUS}`, 900);
        beeps.play("chime");
      }

      // Sample-pod window — pods appear/disappear based on their
      // scheduled fraction of the level duration.
      const activePods: SampleKind[] = [];
      for (const pod of L3_SAMPLE_SCHEDULE) {
        if (samplesCollectedRef.current.includes(pod.kind)) continue;
        const appearSec = pod.appearAt * spec.maxDurationSec;
        if (
          levelElapsedRef.current >= appearSec &&
          levelElapsedRef.current <= appearSec + pod.window
        ) {
          activePods.push(pod.kind);
        }
      }
      // Only touch React state when the list changes — otherwise
      // we burn a render per rAF frame.
      setSamplePods((prev) =>
        prev.length === activePods.length &&
        prev.every((k, i) => k === activePods[i])
          ? prev
          : activePods,
      );

      if (levelElapsedRef.current >= spec.maxDurationSec) {
        advanceLevel();
      }
    } else if (n === 4) {
      // L4: Pressure Hull — hull integrity burns down as stomach
      // acid eats the shell. Revving pushes acid off the hull and
      // slows the burn. Periodic splashes do one-off damage.
      const effectiveThrottle = Math.max(throttleRef.current, spec.startThrottle);
      const speed = ESOPHAGUS_BASE_SPEED * 0.25 * effectiveThrottle;
      scrollRef.current += speed * dt;
      depthRef.current = Math.min(0.55, 0.42 + (levelElapsedRef.current / spec.maxDurationSec) * 0.13);

      // Jostle climbs as hull integrity falls
      const hullDanger = 1 - hullIntegrityRef.current;
      const targetJostle = Math.min(1, 0.3 + hullDanger * 0.7);
      jostleRef.current += (targetJostle - jostleRef.current) * dt * 2;

      // Continuous acid burn
      const burn = L4_BURN_RATE * (1 - L4_THROTTLE_SHIELD * effectiveThrottle) * dt;
      hullIntegrityRef.current = Math.max(0, hullIntegrityRef.current - burn);

      // Splash decay
      if (splashRef.current > 0) {
        splashRef.current = Math.max(0, splashRef.current - dt / L4_SPLASH_LEN);
      }

      // Splash event
      if (
        nextSplashAtRef.current !== null &&
        levelElapsedRef.current >= nextSplashAtRef.current
      ) {
        hullIntegrityRef.current = Math.max(0, hullIntegrityRef.current - L4_SPLASH_DAMAGE);
        splashRef.current = 1;
        nextSplashAtRef.current = levelElapsedRef.current + L4_SPLASH_EVERY;
        showBrief("ACID SPLASH — hull damage!", 1300);
        beeps.play("warn");
        telemetryRef.current.hazard(
          "acidSplash",
          4,
          runStartMsRef.current ?? ts(),
        );
      }

      // Hull alert banner (dedicated channel — won't collide with
      // the throttle-floor warning because it renders on its own row)
      let nextAlert: string | null = null;
      if (hullIntegrityRef.current < 0.25) {
        nextAlert = "HULL CRITICAL · BREACH IMMINENT";
      } else if (hullIntegrityRef.current < 0.5) {
        nextAlert = "HULL AT 50% · PUSH THROTTLE";
      }
      if (nextAlert !== hullAlertRef.current) {
        hullAlertRef.current = nextAlert;
        setHullAlert(nextAlert);
        if (nextAlert) beeps.play("warn");
      }

      // Breach — fail with consolation bonus
      if (hullIntegrityRef.current <= 0) {
        scoreRef.current += L4_CONSOLATION_BONUS;
        telemetryRef.current.hazard(
          "hullBreach",
          4,
          runStartMsRef.current ?? ts(),
          "acid flood",
        );
        void endRun(
          `Hull breached. Acid flood · +${L4_CONSOLATION_BONUS} salvage`,
          "fail",
        );
        return;
      }

      if (levelElapsedRef.current >= spec.maxDurationSec) {
        advanceLevel();
      }
    } else if (n === 5) {
      // L5: Bile Ledge — stranded, just wait for the flush. Throttle
      // doesn't help here; the flush meter is time-based.
      const t = Math.min(1, levelElapsedRef.current / spec.maxDurationSec);
      flushPctRef.current = t;
      depthRef.current = Math.min(0.65, 0.55 + t * 0.08);
      // Very mild rocking jostle
      const targetJostle = 0.05 + Math.sin(levelElapsedRef.current * 1.4) * 0.03;
      jostleRef.current += (targetJostle - jostleRef.current) * dt * 1.5;
      if (levelElapsedRef.current >= spec.maxDurationSec) {
        advanceLevel();
      }
    } else if (n === 6) {
      // L6: Flushed Onward — fast forced scroll, strong jostle,
      // writer banks for cosmetic speed streaks.
      const effectiveThrottle = Math.max(throttleRef.current, spec.startThrottle);
      const speed = L6_FLUSH_SPEED * (0.6 + 0.4 * effectiveThrottle);
      scrollRef.current += speed * dt;
      depthRef.current = Math.min(0.78, 0.63 + (levelElapsedRef.current / spec.maxDurationSec) * 0.15);
      const targetJostle = Math.min(0.75, 0.4 + effectiveThrottle * 0.4);
      jostleRef.current += (targetJostle - jostleRef.current) * dt * 3;
      if (levelElapsedRef.current >= spec.maxDurationSec) {
        advanceLevel();
      }
    } else if (n === 7) {
      // L7: Boundary Stab — stab meter grows with throttle×dt. At
      // 1.0 we breach the wall. Otherwise, timeout = fail.
      const effectiveThrottle = Math.max(throttleRef.current, spec.startThrottle);
      stabPctRef.current = Math.min(
        1,
        stabPctRef.current + effectiveThrottle * L7_STAB_RATE * dt,
      );
      depthRef.current = Math.min(0.88, 0.78 + stabPctRef.current * 0.1);
      const targetJostle = Math.min(0.9, 0.2 + stabPctRef.current * 0.7);
      jostleRef.current += (targetJostle - jostleRef.current) * dt * 2.5;

      if (stabPctRef.current >= 1) {
        advanceLevel();
        return;
      }
      if (levelElapsedRef.current >= spec.maxDurationSec) {
        scoreRef.current += L7_CONSOLATION_BONUS;
        telemetryRef.current.hazard(
          "wallStuck",
          7,
          runStartMsRef.current ?? ts(),
        );
        void endRun(
          `Wall held you off. Expedition stalled · +${L7_CONSOLATION_BONUS} salvage`,
          "fail",
        );
        return;
      }
    } else if (n === 8) {
      // L8: Tsunami Crest — wave builds over the level duration.
      // Sample throttle during the final L8_WINDOW_SEC seconds to
      // decide the L9 branch.
      const t = Math.min(1, levelElapsedRef.current / spec.maxDurationSec);
      crestPctRef.current = t;
      depthRef.current = Math.min(0.92, 0.85 + t * 0.07);
      const targetJostle = Math.min(1, 0.3 + t * 0.7);
      jostleRef.current += (targetJostle - jostleRef.current) * dt * 2;

      const remaining = spec.maxDurationSec - levelElapsedRef.current;
      if (remaining <= L8_WINDOW_SEC) {
        // Record the EFFECTIVE throttle (what the engine is actually
        // using after the floor) rather than the raw input, so the
        // "idle = floor" path samples 0.8 not 0.65. Bug caught by
        // iter 45.
        const effectiveThrottle = Math.max(throttleRef.current, spec.startThrottle);
        crestSamplesRef.current.push(effectiveThrottle);
      }

      if (levelElapsedRef.current >= spec.maxDurationSec) {
        advanceLevel();
      }
    } else if (n === 9) {
      // L9: dual endgame driven by l8SiegeRef. In both branches the
      // run NO LONGER terminates here — instead we advance to L10
      // (Flashback / The Colony) with the path decided by the L9
      // outcome:
      //   siege-hullBreach / siege-timeout / rescue-timeout → forensic
      //   rescue-complete                                   → foresight
      const effectiveThrottle = Math.max(throttleRef.current, spec.startThrottle);
      depthRef.current = Math.min(1, 0.92 + (levelElapsedRef.current / spec.maxDurationSec) * 0.08);

      if (l8SiegeRef.current) {
        // L9a — Immune Siege. Hull drains fast; swarm closes.
        const drain = L9A_HULL_DRAIN * (1 - L9A_HULL_THROTTLE_SHIELD * effectiveThrottle) * dt;
        hullIntegrityRef.current = Math.max(0, hullIntegrityRef.current - drain);
        l9WbcProgressRef.current = Math.min(1, 1 - hullIntegrityRef.current);

        const hullDanger = 1 - hullIntegrityRef.current;
        const targetJostle = Math.min(1, 0.4 + hullDanger * 0.6);
        jostleRef.current += (targetJostle - jostleRef.current) * dt * 2.5;

        let nextAlert: string | null = null;
        if (hullIntegrityRef.current < 0.3) {
          nextAlert = "SWARM INSIDE · HULL FAILING";
        } else if (hullIntegrityRef.current < 0.6) {
          nextAlert = "WBC CONTACT · PUSH THROTTLE";
        }
        if (nextAlert !== hullAlertRef.current) {
          hullAlertRef.current = nextAlert;
          setHullAlert(nextAlert);
          if (nextAlert) beeps.play("warn");
        }

        if (hullIntegrityRef.current <= 0) {
          // L9a death — but we log it and roll to L10 Path B.
          scoreRef.current += L9A_CONSOLATION_BONUS;
          telemetryRef.current.hazard(
            "siegeFail",
            9,
            runStartMsRef.current ?? ts(),
            "hull breach",
          );
          showBrief(`SIEGE COST · +${L9A_CONSOLATION_BONUS} · FLASHBACK ENGAGED`, 1800);
          advanceLevel();
          return;
        }
        if (levelElapsedRef.current >= spec.maxDurationSec) {
          scoreRef.current += L9A_CONSOLATION_BONUS;
          telemetryRef.current.hazard(
            "siegeFail",
            9,
            runStartMsRef.current ?? ts(),
            "overwhelmed",
          );
          showBrief(`SWARM OVERWHELMED · +${L9A_CONSOLATION_BONUS}`, 1800);
          advanceLevel();
          return;
        }
      } else {
        // L9b — Worm's Rescue.
        l9ProgressRef.current = Math.min(
          1,
          l9ProgressRef.current + effectiveThrottle * L9B_RESCUE_RATE * dt,
        );
        const targetJostle = Math.min(0.5, 0.2 + l9ProgressRef.current * 0.3);
        jostleRef.current += (targetJostle - jostleRef.current) * dt * 2;

        if (l9ProgressRef.current >= 1) {
          scoreRef.current += L9B_WIN_BONUS;
          telemetryRef.current.hazard(
            "wormWin",
            9,
            runStartMsRef.current ?? ts(),
          );
          showBrief(`WORM'S GRACE · +${L9B_WIN_BONUS} · FLASHBACK`, 1800);
          // Advance to L10 Path A (foresight). We flip the siege
          // ref off so colony mode routes to foresight even if the
          // L8 branch says siege for some reason.
          l8SiegeRef.current = false;
          advanceLevel();
          return;
        }
        if (levelElapsedRef.current >= spec.maxDurationSec) {
          scoreRef.current += L9B_CONSOLATION_BONUS;
          telemetryRef.current.hazard(
            "siegeFail",
            9,
            runStartMsRef.current ?? ts(),
            "worm moved on",
          );
          showBrief(`WORM MOVED ON · +${L9B_CONSOLATION_BONUS}`, 1800);
          // Timeout of Path B = forensic (something went wrong).
          l8SiegeRef.current = true;
          advanceLevel();
          return;
        }
      }
    } else if (n === 10) {
      // L10 — Flashback / The Colony. Two divergent paths.
      const t = levelElapsedRef.current;
      const dur = spec.maxDurationSec;
      depthRef.current = Math.min(1, 0.95 + (t / dur) * 0.05);
      jostleRef.current += (0.12 - jostleRef.current) * dt * 1.6;

      // Immune shift (both paths) — one-shot banner flare at half.
      if (!colonyShiftAnnouncedRef.current && t >= colonyShiftAtRef.current) {
        colonyShiftAnnouncedRef.current = true;
        showBrief("IMMUNE SHIFT — colony remembers you", 1800);
        beeps.play("warn");
      }

      if (colonyModeRef.current === "foresight") {
        // Path A — bank-to-dodge ghost hazards. Collision ticks
        // hullIntegrity down. If hull fails → end the run as fail;
        // if the writer runs out the clock with hull intact → win.
        const ghosts = colonyGhostsRef.current;
        for (let i = 0; i < ghosts.length; i++) {
          if (colonyClippedRef.current.includes(i)) continue;
          const g = ghosts[i];
          const dist = Math.abs(g.at - t);
          if (dist <= L10_CLIP_WINDOW) {
            // Mirror the lane AFTER the immune shift so the writer's
            // muscle memory from the first half doesn't carry over.
            const effectiveLane =
              t >= colonyShiftAtRef.current ? -g.lane : g.lane;
            const laneDelta = Math.abs(bankRef.current - effectiveLane);
            if (laneDelta < L10_LANE_CLIP_TOL) {
              colonyClippedRef.current = [...colonyClippedRef.current, i];
              hullIntegrityRef.current = Math.max(
                0,
                hullIntegrityRef.current - L10_CLIP_DAMAGE,
              );
              showBrief("HAZARD CLIP · hull chip", 900);
              beeps.play("warn");
              telemetryRef.current.hazard(
                "hullBreach",
                10,
                runStartMsRef.current ?? ts(),
                "foresight clip",
              );
            }
          }
        }

        // Hull alert mirrors L4 banding so the writer gets the same
        // escalation language.
        let nextAlert: string | null = null;
        if (hullIntegrityRef.current < 0.25) {
          nextAlert = "HULL CRITICAL · BREACH IMMINENT";
        } else if (hullIntegrityRef.current < 0.5) {
          nextAlert = "HULL AT 50% · PICK A LANE";
        }
        if (nextAlert !== hullAlertRef.current) {
          hullAlertRef.current = nextAlert;
          setHullAlert(nextAlert);
          if (nextAlert) beeps.play("warn");
        }

        if (hullIntegrityRef.current <= 0) {
          scoreRef.current += L10A_HULL_BREACH_PENALTY;
          showBrief(
            `FLASHBACK COLLAPSED · ${L10A_HULL_BREACH_PENALTY} · onward to the grey pill`,
            1900,
          );
          advanceLevel();
          return;
        }
        if (t >= dur) {
          scoreRef.current += L10A_CLEAR_BONUS;
          showBrief(
            `FLASHBACK CLEARED · +${L10A_CLEAR_BONUS} · grey-pill craft inbound`,
            1900,
          );
          advanceLevel();
          return;
        }
      } else {
        // Path B — forensic. The <ColonyPuzzleOverlay> owns the
        // quiz; we just wait here until `colonyDoneRef` flips true
        // or the duration elapses. Score is accumulated inside the
        // overlay callbacks.
        if (colonyDoneRef.current || t >= dur) {
          const correct = colonyCorrectRef.current;
          // Quiz always has 3 cards — timeouts should read e.g. 0/3
          // instead of 0/1. If the overlay completed naturally it
          // will have set total=3 itself via onComplete.
          const total = Math.max(3, colonyTotalRef.current);
          scoreRef.current += L10B_COMPLETE_BONUS;
          const isWin = correct * 3 >= total * 2;
          showBrief(
            isWin
              ? `CAUSE RECONSTRUCTED · ${correct}/${total} · +${L10B_COMPLETE_BONUS}`
              : `CASE COLD · ${correct}/${total} · +${L10B_COMPLETE_BONUS} filing fee`,
            1900,
          );
          advanceLevel();
          return;
        }
      }
    } else if (n === 11) {
      // L11 — The Grey Pill (escort). Three timed hazards the
      // writer must BRACE through. Escort HP depletes on unshielded
      // hits. Survival to maxDurationSec with hp>0 awards the full
      // clear bonus and advances to L12 (the finale). Escort death
      // awards a consolation bonus but still advances to L12 so the
      // writer always reaches the mirror.
      const t = levelElapsedRef.current;
      const dur = spec.maxDurationSec;
      const effectiveThrottle = Math.max(throttleRef.current, spec.startThrottle);
      scrollRef.current += ESOPHAGUS_BASE_SPEED * 0.9 * effectiveThrottle * dt;
      depthRef.current = Math.min(1, 0.92 + (t / dur) * 0.08);
      // Escort lane lags the player's bank.
      escortLaneRef.current +=
        (bankRef.current - escortLaneRef.current) * dt * L11_ESCORT_FOLLOW_RATE;
      // Jostle idles low; spikes at hazard impact.
      jostleRef.current += (0.08 - jostleRef.current) * dt * 1.2;

      // BRACE window + cooldown bookkeeping.
      const now = ts();
      const braceOn = now < braceUntilRef.current;
      if (braceOn !== braceActiveRef.current) {
        braceActiveRef.current = braceOn;
        setBraceVisible(braceOn);
      }
      // Cooldown countdown drives a thin UI bar.
      const cdMs = Math.max(0, braceReadyAtRef.current - now);
      setBraceCooldownLeft(cdMs / 1000);

      // Resolve each hazard as it crosses the escort.
      for (const hz of escortHazardsRef.current) {
        if (hz.survived || hz.hit) continue;
        if (t >= hz.at) {
          // Resolution window — check if brace is active at impact.
          if (braceActiveRef.current) {
            hz.survived = true;
            scoreRef.current += L11_SHIELD_BONUS;
            showBrief(`BRACE HELD · escort shielded · +${L11_SHIELD_BONUS}`, 1400);
            beeps.play("chime");
          } else {
            hz.hit = true;
            escortHpRef.current = Math.max(0, escortHpRef.current - L11_HIT_DAMAGE);
            setEscortHpUI(escortHpRef.current);
            jostleRef.current = Math.max(jostleRef.current, 0.7);
            showBrief("HAZARD HIT · escort hull compromised", 1500);
            beeps.play("warn");
          }
        } else if (hz.at - t <= 1.5) {
          // Pre-impact warning (one-shot per hazard).
          if (!(hz as any)._warned) {
            (hz as any)._warned = true;
            showBrief("INCOMING · BRACE!", 1200);
            beeps.play("warn");
          }
        }
      }

      // Hull escalation alerts.
      let nextAlert: string | null = null;
      if (escortHpRef.current <= 0.001) {
        nextAlert = "ESCORT LOST";
      } else if (escortHpRef.current < 0.35) {
        nextAlert = "ESCORT CRITICAL · BRACE EVERY HAZARD";
      }
      if (nextAlert !== hullAlertRef.current) {
        hullAlertRef.current = nextAlert;
        setHullAlert(nextAlert);
        if (nextAlert) beeps.play("warn");
      }

      // Completion: all hazards resolved AND time elapsed (or escort
      // died early). Both outcomes advance to L12 (the mirror finale)
      // so the writer always reaches the last beat — the ending just
      // flavours differently.
      const allResolved = escortHazardsRef.current.every(
        (h) => h.survived || h.hit,
      );
      if (escortHpRef.current <= 0 && !l11DoneRef.current) {
        l11DoneRef.current = true;
        scoreRef.current += L11_CONSOLATION_BONUS;
        // Force the HP UI to the final value so the meter visibly
        // reaches 0% before we transition.
        setEscortHpUI(0);
        telemetryRef.current.hazard(
          "escortLost",
          11,
          runStartMsRef.current ?? ts(),
        );
        showBrief(
          `ESCORT LOST · +${L11_CONSOLATION_BONUS} · the grey pill drifts`,
          1800,
        );
        // Delay advance so the brief + 0% HP + hull alert all show
        // for ~1.4s before the next intro rolls in. Bug caught in
        // iter 70: on the 3rd unshielded hit the transition was so
        // quick that HAZARD HIT / ESCORT LOST / 0% HP never got a
        // visible frame.
        if (introTimerRef.current) {
          clearTimeout(introTimerRef.current);
          introTimerRef.current = null;
        }
        introTimerRef.current = setTimeout(() => {
          introTimerRef.current = null;
          advanceLevel();
        }, 1400);
        return;
      }
      if (allResolved && t >= dur && !l11DoneRef.current) {
        l11DoneRef.current = true;
        scoreRef.current += L11_CLEAR_BONUS;
        telemetryRef.current.hazard(
          "escortDelivered",
          11,
          runStartMsRef.current ?? ts(),
        );
        showBrief(
          `ESCORT DELIVERED · +${L11_CLEAR_BONUS} · the grey pill is safe`,
          1800,
        );
        advanceLevel();
        return;
      }
      // Hard timeout safety — if hazards are late-stacked and time
      // runs out before we flag done, still close cleanly.
      if (t >= dur + 2 && !l11DoneRef.current) {
        l11DoneRef.current = true;
        scoreRef.current += L11_CLEAR_BONUS;
        telemetryRef.current.hazard(
          "escortDelivered",
          11,
          runStartMsRef.current ?? ts(),
        );
        advanceLevel();
        return;
      }
    } else if (n === 12) {
      // L12 — Mirror finale. Static narrative scene. Captions tick
      // through automatically (MirrorScene reads mirrorCaptionsRef).
      // At end of duration, compute the flag-weighted ending bonus
      // and close the run with a tailored reason.
      const t = levelElapsedRef.current;
      const dur = spec.maxDurationSec;
      depthRef.current = 1;
      // Gentle breathing jostle so the cockpit doesn't look dead.
      jostleRef.current += (0.04 - jostleRef.current) * dt * 1.4;

      if (t >= dur && !l12DoneRef.current) {
        l12DoneRef.current = true;
        // Compute flag bonuses.
        const flags: string[] = [];
        let bonus = L12_BASE_BONUS;
        if (beaconDroppedRef.current) {
          bonus += L12_FLAG_BONUS;
          flags.push("beacon");
        }
        const samples = samplesCollectedRef.current;
        if (samples.length >= 2) {
          bonus += L12_FLAG_BONUS;
          flags.push("archive");
        } else if (samples.length === 1) {
          bonus += Math.round(L12_FLAG_BONUS * 0.5);
          flags.push("partial-archive");
        }
        if (mirrorGreyPillSurvivedRef.current) {
          bonus += L12_FLAG_BONUS;
          flags.push("escort");
        }
        // Ideal ending — all three core flags set.
        const ideal =
          beaconDroppedRef.current &&
          samples.length >= 2 &&
          mirrorGreyPillSurvivedRef.current;
        if (ideal) bonus += L12_IDEAL_BONUS;

        scoreRef.current += bonus;

        const reason = ideal
          ? `IDEAL ENDING · he wakes · +${bonus}`
          : mirrorGreyPillSurvivedRef.current
          ? `BOTH SURVIVED · +${bonus}`
          : `YOU ALONE · +${bonus}`;
        void endRun(reason, "win");
        return;
      }
    }

    // Publish HUD
    mgcRef.current.setHud({
      score: Math.max(0, Math.round(scoreRef.current)),
      lives: 3,
    });
  };

  useEffect(() => {
    if (levelRef.current === 1) surgeAnnouncedRef.current = false;
  }, [gameOverReason]);

  // ---- Beacon tap ---- //
  const onBeaconTap = () => {
    if (!showBeacon || beaconDroppedRef.current) return;
    beaconDroppedRef.current = true;
    scoreRef.current += BEACON_BONUS;
    setShowBeacon(false);
    beaconDeadlineRef.current = null;
    setBrief(`BEACON DROPPED · +${BEACON_BONUS}`);
    setTimeout(() => setBrief(null), 1600);
    beeps.play("chime");
    telemetryRef.current.markBeacon(true);
    telemetryRef.current.hazard(
      "beaconDropped",
      2,
      runStartMsRef.current ?? ts(),
    );
  };

  // ---- L3 sample pod tap ---- //
  const onSampleTap = (kind: SampleKind) => {
    if (levelRef.current !== 3) return;
    if (samplesCollectedRef.current.includes(kind)) return;
    samplesCollectedRef.current = [...samplesCollectedRef.current, kind];
    telemetryRef.current.addSample(kind);
    scoreRef.current += L3_SAMPLE_BONUS;
    showBrief(`SAMPLE: ${kind.toUpperCase()} · +${L3_SAMPLE_BONUS}`, 1200);
    beeps.play("chime");
    // Drop it from the visible list.
    setSamplePods((prev) => prev.filter((k) => k !== kind));
  };

  // ---- L11 BRACE tap ---- //
  // Writer taps BRACE to activate a shield around the grey-pill escort
  // for L11_BRACE_HOLD_SEC. Cooldown of L11_BRACE_COOLDOWN_SEC prevents
  // spamming — the shield has to be timed to each hazard.
  const onBraceTap = () => {
    if (levelRef.current !== 11) return;
    const now = ts();
    if (now < braceReadyAtRef.current) return; // on cooldown
    braceUntilRef.current = now + L11_BRACE_HOLD_SEC * 1000;
    braceReadyAtRef.current =
      braceUntilRef.current + L11_BRACE_COOLDOWN_SEC * 1000;
    braceActiveRef.current = true;
    setBraceVisible(true);
    setBraceCooldownLeft(
      (L11_BRACE_HOLD_SEC + L11_BRACE_COOLDOWN_SEC),
    );
    beeps.play("chime");
    showBrief("BRACE ENGAGED", 900);
  };

  // ---- L10 forensic quiz callbacks ---- //
  const onForensicAnswer = useCallback((correct: boolean) => {
    // Update tally LIVE so an L10 timeout mid-quiz still reflects
    // what the writer actually answered (bug caught by iter 68 —
    // tally was only committed in onComplete, so a timed-out quiz
    // read 0/0 and the debrief flagged Case Cold even after a
    // correct Q1).
    colonyTotalRef.current += 1;
    if (correct) {
      colonyCorrectRef.current += 1;
      scoreRef.current += L10B_CORRECT_BONUS;
    } else {
      scoreRef.current += L10B_WRONG_PENALTY;
    }
    beeps.play(correct ? "chime" : "warn");
  }, [beeps]);

  const onForensicComplete = useCallback((result: ForensicResult) => {
    // Overlay's final count is authoritative — overwrites the live
    // tally in case something ever drifted (shouldn't, but defensive).
    colonyCorrectRef.current = result.correct;
    colonyTotalRef.current = result.total;
    colonyDoneRef.current = true;
    setShowForensicQuiz(false);
  }, []);

  const onExit = () => {
    go(() => router.replace("/salihub/innards" as any));
  };

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setBox({ w: Math.max(0, Math.floor(width)), h: Math.max(0, Math.floor(height)) });
  };

  const level = levelRef.current;
  const levelSpec = innardsLevel(level);

  return (
    <View style={styles.root} onLayout={onLayout}>
      {/* Background scene — router dispatch; see ./scene-router.tsx */}
      {box.w > 0 && box.h > 0 ? (
        <InnardsSceneRouter
          level={level}
          width={box.w}
          height={box.h}
          spec={levelSpec}
          introProgress={Math.min(1, levelElapsedRef.current / INTRO_SEC)}
          scroll={scrollRef.current}
          bank={bankRef.current}
          elapsed={levelElapsedRef.current}
          photoFlash={photoFlashRef.current}
          hullIntegrity={hullIntegrityRef.current}
          splash={splashRef.current}
          flushPct={flushPctRef.current}
          stabPct={stabPctRef.current}
          crestPct={crestPctRef.current}
          endgameMode={(l8SiegeRef.current ? "siege" : "rescue") as EndgameMode}
          endgameProgress={
            l8SiegeRef.current
              ? l9WbcProgressRef.current
              : l9ProgressRef.current
          }
          colonyMode={colonyModeRef.current}
          colonyGhosts={colonyGhostsRef.current}
          colonyShiftAt={colonyShiftAtRef.current}
          colonyClipped={colonyClippedRef.current}
          escortLane={escortLaneRef.current}
          escortHp={escortHpRef.current}
          braceActive={braceActiveRef.current}
          escortHazards={escortHazardsRef.current}
          mirrorCaptions={mirrorCaptionsRef.current}
          mirrorGreyPillSurvived={mirrorGreyPillSurvivedRef.current}
          mirrorBeaconDropped={beaconDroppedRef.current}
        />
      ) : null}

      {/* Cockpit chrome — only once the pill has been swallowed (L2+)
          and before the finale (hidden on L12 since the pill is out
          of the body by then and the mirror scene owns the frame). */}
      {level >= 2 && level !== 12 && box.w > 0 && box.h > 0 ? (
        <InnardsCockpitView
          width={box.w}
          height={box.h}
          throttle={throttleRef.current}
          depth={depthRef.current}
          jostle={jostleRef.current}
          warning={warning}
          hullIntegrity={
            level === 4 ||
            level === 10 ||
            (level === 9 && l8SiegeRef.current)
              ? hullIntegrityRef.current
              : null
          }
          secondary={
            level === 5
              ? { label: "FLUSH", value: flushPctRef.current, tone: "blue" }
              : level === 7
              ? { label: "STAB", value: stabPctRef.current, tone: "pink" }
              : level === 8
              ? { label: "CREST", value: crestPctRef.current, tone: "purple" }
              : level === 9 && !l8SiegeRef.current
              ? { label: "RESCUE", value: l9ProgressRef.current, tone: "green" }
              : level === 10 && colonyModeRef.current === "foresight"
              ? {
                  label: "RECALL",
                  value: Math.min(1, levelElapsedRef.current / levelSpec.maxDurationSec),
                  tone: "purple",
                }
              : null
          }
        />
      ) : null}

      {/* Brief banner — intro / event lines */}
      {brief ? (
        <View style={styles.briefBanner} pointerEvents="none" testID="innards-brief-banner">
          <Text style={styles.briefBannerText}>{brief}</Text>
        </View>
      ) : null}

      {/* Warning banner — only on L1 since cockpit shows it on L2+ */}
      {warning && level < 2 ? (
        <View style={styles.warnBanner} pointerEvents="none" testID="innards-warn-banner">
          <Text style={styles.warnBannerText}>{warning}</Text>
        </View>
      ) : null}

      {/* Dedicated hull-alert banner (L4 + L9a siege + L10 foresight +
          L11 escort). Renders beneath the brief banner so it doesn't
          fight with floor-stuck warnings or level-intro briefs. */}
      {hullAlert &&
      (level === 4 || level === 9 || level === 10 || level === 11) &&
      !gameOverReason ? (
        <View style={styles.hullAlert} pointerEvents="none" testID="innards-hull-alert">
          <Text style={styles.hullAlertText}>{hullAlert}</Text>
        </View>
      ) : null}

      {/* Floor-stuck label — only shown on L1 (L2+ renders it inside
          the cockpit via the `warning` prop, so we don't double up). */}
      {floorStuck && level < 2 ? (
        <View style={styles.floorPill} pointerEvents="none" testID="innards-hud-warning">
          <Text style={styles.floorPillText}>
            THROTTLE FLOOR · STUCK AT LEVEL MINIMUM
          </Text>
        </View>
      ) : null}

      {/* Beacon tap button — only during the 5s window */}
      {showBeacon && !gameOverReason ? (
        <Pressable
          onPress={() => { feel("tap"); onBeaconTap(); }}
          style={styles.beaconBtn}
          testID="innards-beacon-btn"
        >
          <View style={styles.beaconInner}>
            <Text style={styles.beaconKicker}>HOMING BEACON</Text>
            <Text style={styles.beaconTitle}>TAP TO DROP</Text>
            <View style={styles.beaconBar}>
              <View style={[styles.beaconFill, { width: `${Math.round(beaconProgress * 100)}%` }]} />
            </View>
          </View>
        </Pressable>
      ) : null}

      {/* Sample-pod tap buttons — L3 only. Each pod shows in the
          lower-centre band with a kind label. Tapping records the
          sample in telemetry and awards the bonus. */}
      {level === 3 && samplePods.length > 0 && !gameOverReason ? (
        <View style={styles.samplePodRow} pointerEvents="box-none">
          {samplePods.map((kind) => (
            <Pressable
              key={kind}
              onPress={() => { feel("select"); onSampleTap(kind); }}
              style={styles.samplePod}
              testID={`innards-sample-${kind}`}
            >
              <Text style={styles.samplePodKicker}>SAMPLE</Text>
              <Text style={styles.samplePodLabel}>{kind.toUpperCase()}</Text>
              <Text style={styles.samplePodBonus}>+{L3_SAMPLE_BONUS}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {/* L11 Grey-pill escort — BRACE button + escort HP meter. */}
      {level === 11 && !gameOverReason ? (
        <View style={styles.escortHpWrap} pointerEvents="none" testID="innards-escort-hp">
          <Text style={styles.escortHpKicker}>ESCORT HULL</Text>
          <View style={styles.escortHpBar}>
            <View
              style={[
                styles.escortHpFill,
                {
                  width: `${Math.round(Math.max(0, Math.min(1, escortHpUI)) * 100)}%`,
                  backgroundColor:
                    escortHpUI < 0.3
                      ? "#DC2626"
                      : escortHpUI < 0.6
                      ? "#F59E0B"
                      : "#10B981",
                },
              ]}
            />
          </View>
        </View>
      ) : null}
      {level === 11 && !gameOverReason ? (
        <Pressable
          onPress={() => { feel("commit"); onBraceTap(); }}
          disabled={braceVisible || braceCooldownLeft > 0}
          style={[
            styles.braceBtn,
            braceVisible ? styles.braceBtnActive : null,
            !braceVisible && braceCooldownLeft > 0 ? styles.braceBtnCooling : null,
          ]}
          testID="innards-brace-btn"
        >
          <View style={styles.braceInner}>
            <Text style={styles.braceKicker}>SHIELD</Text>
            <Text style={styles.braceTitle}>
              {braceVisible
                ? "BRACING"
                : braceCooldownLeft > 0
                ? `CD ${braceCooldownLeft.toFixed(1)}s`
                : "BRACE"}
            </Text>
          </View>
        </Pressable>
      ) : null}

      {/* L10 Path B — forensic quiz overlay. */}
      {level === 10 && showForensicQuiz && !gameOverReason ? (
        <ColonyPuzzleOverlay
          telemetry={liveRunSnapRef.current ?? prevTelemetryRef.current}
          shifted={levelElapsedRef.current >= colonyShiftAtRef.current}
          onAnswer={onForensicAnswer}
          onComplete={onForensicComplete}
        />
      ) : null}

      {/* Mini HUD (level + depth) — always visible */}
      <View style={styles.hudStrip} pointerEvents="none" testID="innards-hud-strip">
        <Text style={styles.hudItem}>L{level}/{INNARDS_LEVELS.length} · {levelSpec.name.toUpperCase()}</Text>
      </View>

      {/* Game-over debrief */}
      {passage ? null : <InnardsGameOverCard
        reason={gameOverReason}
        recap={recap}
        fallbackLevel={level}
        fallbackLevelName={levelSpec.name}
        fallbackScore={Math.max(0, Math.round(scoreRef.current))}
        viewportH={box.h}
        onReplay={resetRun}
        onInstantRematch={resetRun}
        onExit={onExit}
      />}

      {briefingPending ? (
        <ThrottleFloorBrief
          slug="innards"
          accent="#B45309"
          vehicle="pill-cam"
          cta="SWALLOW"
          onReady={() => {
            briefingPendingRef.current = false;
            setBriefingPending(false);
          }}
        />
      ) : null}
    </View>
  );
}

// ----------------------------------------------------------------- //
// Esophagus / tunnel background scene                               //
// ----------------------------------------------------------------- //
// Extracted to ./esophagus-scene.tsx — see that file for the full
// SVG implementation. The import at the top of this file re-exposes
// it as <EsophagusScene />.


const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#0F172A", overflow: "hidden" },
  briefBanner: {
    position: "absolute",
    top: 10,
    alignSelf: "center",
    left: "25%",
    right: "25%",
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: "rgba(15,23,42,0.86)",
    alignItems: "center",
  },
  briefBannerText: {
    color: "#F9FAFB",
    fontSize: 12,
    fontWeight: "900",
    letterSpacing: 0.6,
    textAlign: "center",
  },
  warnBanner: {
    position: "absolute",
    top: 72,
    alignSelf: "center",
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "#B91C1C",
  },
  warnBannerText: {
    color: "#FEF2F2",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1,
  },
  hullAlert: {
    position: "absolute",
    top: 72,
    alignSelf: "center",
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "#DC2626",
    borderWidth: 1,
    borderColor: "#FCA5A5",
  },
  hullAlertText: {
    color: "#FEF2F2",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1,
  },
  floorPill: {
    position: "absolute",
    bottom: 10,
    alignSelf: "center",
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: "#DC2626",
  },
  floorPillText: {
    color: "#fff",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 0.8,
  },
  beaconBtn: {
    position: "absolute",
    right: 14,
    top: 72,
    borderRadius: 14,
    overflow: "hidden",
  },
  beaconInner: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: "#15803D",
    alignItems: "center",
    gap: 4,
    minWidth: 140,
  },
  beaconKicker: {
    color: "#BBF7D0",
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1.6,
  },
  beaconTitle: {
    color: "#F0FDF4",
    fontSize: 13,
    fontWeight: "900",
    letterSpacing: 0.6,
  },
  beaconBar: {
    marginTop: 2,
    height: 4,
    width: 120,
    borderRadius: 999,
    backgroundColor: "rgba(0,0,0,0.3)",
    overflow: "hidden",
  },
  beaconFill: {
    height: 4,
    backgroundColor: "#FDE68A",
    borderRadius: 999,
  },
  hudStrip: {
    position: "absolute",
    left: 10,
    top: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: "rgba(15,23,42,0.75)",
  },
  hudItem: {
    color: "#F9FAFB",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1,
  },
  samplePodRow: {
    position: "absolute",
    left: 12,
    right: 12,
    bottom: 110,
    flexDirection: "row",
    justifyContent: "space-around",
    gap: 12,
  },
  samplePod: {
    flex: 1,
    maxWidth: 160,
    minHeight: 60,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 14,
    backgroundColor: "rgba(185,28,28,0.92)",
    borderWidth: 1,
    borderColor: "#FCA5A5",
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  samplePodKicker: {
    color: "#FEE2E2",
    fontSize: 8,
    fontWeight: "900",
    letterSpacing: 1.6,
  },
  samplePodLabel: {
    color: "#FFF1F2",
    fontSize: 13,
    fontWeight: "900",
    letterSpacing: 0.6,
  },
  samplePodBonus: {
    color: "#FDE68A",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1,
  },
  escortHpWrap: {
    position: "absolute",
    left: 12,
    bottom: 180,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: "rgba(15,23,42,0.86)",
    borderWidth: 1,
    borderColor: "#312E81",
    alignItems: "flex-start",
    gap: 3,
    minWidth: 180,
  },
  escortHpKicker: {
    color: "#C7D2FE",
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1.6,
  },
  escortHpBar: {
    height: 5,
    width: 160,
    borderRadius: 999,
    backgroundColor: "rgba(0,0,0,0.5)",
    overflow: "hidden",
  },
  escortHpFill: {
    height: 5,
    borderRadius: 999,
  },
  braceBtn: {
    position: "absolute",
    right: 14,
    bottom: 110,
    borderRadius: 14,
    overflow: "hidden",
  },
  braceBtnActive: {
    shadowColor: "#22D3EE",
    shadowOpacity: 0.9,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 0 },
  },
  braceBtnCooling: {
    opacity: 0.55,
  },
  braceInner: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: "#0E7490",
    borderWidth: 2,
    borderColor: "#22D3EE",
    alignItems: "center",
    gap: 3,
    minWidth: 120,
  },
  braceKicker: {
    color: "#A5F3FC",
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1.6,
  },
  braceTitle: {
    color: "#ECFEFF",
    fontSize: 14,
    fontWeight: "900",
    letterSpacing: 1,
  },
});
