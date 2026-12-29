// Baby Basha Germ — SALIHUB game 7 canvas.
// -----------------------------------------------------------------
// A toddler wielding a plush rattle climbs through household rooms
// smashing germs. On mobile there's no mouse cursor, so the MGC
// console drives everything:
//
//   • BANK (left/right) — slides a crosshair across the room floor.
//   • THROTTLE          — winds the rattle. Crossing a threshold
//                         triggers a BASH at the crosshair, then
//                         forces the throttle to cool back under
//                         the threshold before the next bash fires.
//   • PITCH (up/down)   — moves the toddler between platform tiers
//                         (L2 crib climb uses this; L1 Playmat is
//                         single-tier).
//
// Phase A ships L1-L3 (Nursery zone) fully playable, including the
// L3 Dust Bunny King boss. L4-L9 scaffold the same loop with the
// corresponding germ pool and a "coming in next release" banner so
// writers can taste the ladder shape without the full content.

import { go } from "@/src/games/salihub/nav";
import { useCallback, useEffect, useRef, useState } from "react";
import { router } from "expo-router";
import {
  Animated,
  Easing,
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
  LinearGradient,
  Path,
  Rect,
  Stop,
} from "react-native-svg";

import { useMGC, type MGCControlState } from "@/src/games/mgc/console";
import { useBeeps } from "@/src/games/space/beeps";
import { useBBGSounds } from "./sounds";
import ThrottleFloorBrief from "@/src/games/common/throttle-floor-brief";
import { BBG_LEVELS, bbgLevel, bbgThrottleFloor } from "./levels";
import { recordRun } from "./highscores";
import BBGGameOverCard, {
  type BBGLevelStat,
  type BBGLocalRank,
  type BBGRecap,
} from "./game-over-card";
import ToyboxShop, {
  UPGRADES,
  type UpgradeKey,
  type UpgradeState,
} from "./toybox-shop";
import { MILESTONES, type MilestoneKey } from "./milestones";
import { readForgivenessFor, livesForMode } from "@/src/lib/forgiveness";
import {
  BASH_COOLDOWN_SEC,
  BASH_RADIUS,
  BASH_REARM,
  BASH_TRIGGER,
  BOSS_HP_L3,
  BOSS_HP_L6,
  BOSS_HP_L9,
  BOSS_HP_L12,
  BOSS_INHALE_SEC,
  BOSS_MINION_EVERY,
  COMBO_DECAY_SEC,
  CRIB_TIERS,
  CRUMB_HOP_HEIGHT,
  CRUMB_HOP_PERIOD,
  FLEA_HOP_HEIGHT,
  FLEA_HOP_PERIOD,
  FLU_CLOUD_CHARGE_BONUS,
  FLU_CLOUD_SPAWN_EVERY,
  FLU_EYE_REOPEN_SEC,
  FLU_EYES,
  FLU_HOMING_EVERY,
  FLU_HOMING_SPEED_FACTOR,
  FLU_SHATTER_DMG,
  GERM_BASE_SCORE,
  REAPER_EXPOSED_SEC,
  REAPER_REFORM_SEC,
  REAPER_SHIELD_HP,
  SNEEZE_CLOUD_SPEED,
  SNEEZE_DODGE_COOLDOWN,
  SNEEZE_DODGE_DIST,
  SNEEZE_DODGE_SEC,
  SNEEZE_DODGE_TRIGGER_PX,
  SNEEZE_INVULN_SEC,
  SPILL_BOB_AMP,
  SPILL_BOB_PERIOD,
  SPILLS_HEAL_AFTER,
  TOY_BLOCK_COLORS,
  fluCrownColor,
  germHpFor,
  germSpeedFor,
} from "./helpers";
import type { GermKind } from "./helpers";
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

// ----------------------------------------------------------------- //
// Local game-loop tunables — the pure constants live in helpers.ts; //
// anything that stays here needed to touch the loop itself or had   //
// no obvious home outside the canvas.                               //
// ----------------------------------------------------------------- //

// Naptime Rush — fills from bashes, triggers invincibility phase.
// Full meter = 60 germs bashed worth of charge. During Rush every
// germ on screen is auto-smashed and the writer scores at 3x combo
// for RUSH_DURATION_SEC seconds. The meter drains completely after.
const RUSH_CHARGE_PER_BASH = 1.0;        // regular germs
const RUSH_CHARGE_PER_BOSS_HIT = 3.0;    // boss hits charge faster
const RUSH_CHARGE_FULL = 60;
const RUSH_DURATION_SEC = 5.0;
const RUSH_MULTIPLIER = 3;
// Each auto-smash drops a shockwave burst at the germ's last
// position; renders as an expanding translucent ring that fades.
const SHOCKWAVE_LIFETIME_SEC = 0.55;
const SHOCKWAVE_MAX_RADIUS = 72;

// Combo milestones — climb the rattle-to-sippy-cup reward ladder.
// Full definitions live in ./milestones.ts so the debrief can share
// the same thresholds, emojis, labels and medal colours.

// Upgrade effects — derived from the current UpgradeState tier.
function bashDamage(tier: number): number {
  return 1 + tier;                   // tier 0 = 1 dmg, tier 3 = 4 dmg
}
function bashRadiusBonus(tier: number): number {
  return tier * 10;                  // +10px per tier
}
function comboDecayFor(tier: number): number {
  return COMBO_DECAY_SEC + tier * 0.8;
}

const SPILL_MINI_SPEED = 0.26;      // the fragments are fast — kept local
                                    // since only the spill-slime split uses it.

// Minimum germ spawn interval scales down with level.
function germSpawnInterval(level: number): number {
  return Math.max(0.5, 1.9 - (level - 1) * 0.15);
}

type Germ = {
  id: number;
  // Position in screen coords (so the hit test matches crosshair px).
  x: number;
  y: number;
  // Lateral speed (px/sec).
  vx: number;
  // Which crib tier (0..CRIB_TIERS-1); L1 germs live on tier 0.
  tier: number;
  kind: GermKind;
  // 1-click germs die at hp 0; boss minions / armoured mold take
  // more taps.
  hp: number;
  maxHp: number;
  // Age in seconds — drives vertical bounce animations for the
  // Kitchen germs so the renderer doesn't need its own ref clock.
  age: number;
  // Base y position (used to anchor bob/hop motion around).
  baseY: number;
  // L6 Sir-Spills minions have a "heal timer" — if they survive this
  // long they return to the boss and heal him by 1 HP.
  healTimer?: number;
  // L11 Sneeze Cloud evasion — timers so the renderer / loop know
  // whether to apply the dodge offset. `dodgeDir` is +1 up or -1
  // down; `dodgeT` counts toward SNEEZE_DODGE_SEC; `dodgeCooldown`
  // throttles repeat dodges so writers can still land a shot.
  dodgeT?: number;
  dodgeDir?: 1 | -1;
  dodgeCooldown?: number;
};

type BossState = {
  hp: number;
  // Elapsed in current phase (sec).
  phase: "roaming" | "inhaling" | "shielded" | "exposed" | "reforming";
  phaseElapsed: number;
  // Boss position (screen px) — bounces across the top of the room.
  x: number;
  vx: number;
  // L9 Grime Reaper — current shield HP. Null for bosses that
  // don't use a shield phase.
  shieldHp?: number;
  // L12 Lord Influenza — per-eye state (lit vs dim). An eye is
  // "dim" after a direct bash during NAPTIME RUSH and re-lights
  // after FLU_EYE_REOPEN_SEC. When all eyes are dim the shell
  // shatters (deal FLU_SHATTER_DMG, reset eyes).
  fluEyes?: { lit: boolean; relightIn: number }[];
  // Cloud-sneeze timer so the boss fires one Sneeze Cloud roughly
  // every FLU_CLOUD_SPAWN_EVERY seconds.
  fluCloudTimer?: number;
  // Homing-sneeze timer — fires an inward, slow cloud aimed at the
  // baby every FLU_HOMING_EVERY seconds. Gives the fight real
  // damage threat instead of just a clock.
  fluHomingTimer?: number;
};

type Props = MissionProps & { state: MGCControlState | null };

const BBG_WIN = (r: string) => r.startsWith("You cleaned the whole house");

export default function BBGCanvas({ state, mission, onMissionEnd }: Props) {
  // Mission mode: one room set of three levels (see salihub/missions).
  const [rooms] = useState(mission);
  const mgc = useMGC();
  // Hold the run still while the entrance countdown shows.
  const entranceHold = useEntranceHold();
  const mgcRef = useRef(mgc);
  mgcRef.current = mgc;
  const beeps = useBeeps();
  const bbgSfx = useBBGSounds();
  // Interval accumulator for the giggle chain during Naptime Rush —
  // kicks off one `hee-hee-hee` burst roughly every 0.9 s of fever.
  const giggleEveryRef = useRef(0);

  const stateRef = useRef<MGCControlState | null>(state);
  stateRef.current = state;

  // --- Game refs (never trigger re-render) ----------------------- //
  const levelRef = useRef(1);
  const levelElapsedRef = useRef(0);
  const scoreRef = useRef(0);
  const germsBashedRef = useRef(0);
  const germsThisLevelRef = useRef(0);
  const comboRef = useRef(1);        // multiplier
  const maxComboRef = useRef(1);
  const comboTimerRef = useRef(0);   // sec since last bash
  const bashReadyRef = useRef(true); // throttle has re-crossed BASH_REARM
  const bashCooldownRef = useRef(0); // sec remaining
  const invulnUntilRef = useRef(0);  // elapsed-sec gate for sneeze damage
  const germsRef = useRef<Germ[]>([]);
  const germSpawnTimerRef = useRef(0);
  const nextGermIdRef = useRef(1);
  const bossRef = useRef<BossState | null>(null);
  const livesRef = useRef(3);
  const maxLivesRef = useRef(3);
  const runStartMsRef = useRef<number | null>(null);
  const gameOverReasonRef = useRef<string | null>(null);
  const toddlerTierRef = useRef(0); // which crib tier (L2) the baby is on

  // Per-level stats for the debrief.
  const statsRef = useRef<Map<number, BBGLevelStat>>(new Map());
  const levelScoreStartRef = useRef<Map<number, number>>(new Map());

  // Upgrades (persist for the run).
  const upgradesRef = useRef<UpgradeState>({
    rattle: 0,
    shockwave: 0,
    diaper: 0,
    aura: 0,
  });
  const [, setUpgradeTick] = useState(0);
  const [shopOpen, setShopOpen] = useState(false);
  const shopPendingLevelRef = useRef<number | null>(null);

  // Naptime Rush meter.
  const rushChargeRef = useRef(0);          // 0..RUSH_CHARGE_FULL
  const rushActiveRef = useRef(false);
  const rushElapsedRef = useRef(0);

  // Transient shockwave bursts spawned during Naptime Rush. Each
  // expands + fades over SHOCKWAVE_LIFETIME_SEC. Also used for
  // combo-milestone celebrations so the writer sees a big ring the
  // moment they hit x5 / x8 / x10.
  type Shockwave = {
    id: number;
    x: number;
    y: number;
    age: number;              // 0..1 normalised against lifetime
    color: string;
  };
  const shockwavesRef = useRef<Shockwave[]>([]);
  const nextShockwaveIdRef = useRef(1);

  // L10 Sandbox Siege — crumbling sandcastle mounds along the floor.
  // The row is seeded on level entry with full-health mounds. Each
  // bash (hit or miss) near a mound chips its hp; when it reaches
  // zero the mound disappears, giving the writer visual feedback
  // that their aim is landing somewhere. Pure cosmetic — collision /
  // scoring are unchanged.
  type SandMound = {
    id: number;
    x: number;        // centre x (screen px)
    baseWidth: number;
    hp: number;       // 0..3
  };
  const sandMoundsRef = useRef<SandMound[]>([]);
  // L12 Lord Influenza eye-dim timer — ticks down during NAPTIME
  // RUSH so eyes dim at ~0.35s intervals. Lives at the canvas level
  // because it must survive a boss re-init if the writer dies
  // mid-shatter and replays.
  const fluDimTimerRef = useRef(1.1);

  // Combo-milestone claims — each fires once per run.
  const milestonesHitRef = useRef<Set<MilestoneKey>>(new Set());

  // Pulse animation for the Rush meter hint — kept running on a
  // continuous loop; the pulse View is only mounted when the meter
  // is ≥75% charged and the Rush isn't already active, so the
  // Animated.Value cost stays tiny when nothing is happening.
  const rushPulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(rushPulse, {
          toValue: 1,
          duration: 700,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(rushPulse, {
          toValue: 0,
          duration: 700,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => {
      loop.stop();
    };
  }, [rushPulse]);

  // --- Pre-launch brief gate ------------------------------------- //
  const briefingPendingRef = useRef(true);
  const [briefingPending, setBriefingPending] = useState(true);

  // --- UI state (minimal — render driver only) ------------------- //
  const [, setTick] = useState(0);
  const [brief, setBrief] = useState<string | null>(null);
  const [gameOverReason, setGameOverReason] = useState<string | null>(null);
  const [recap, setRecap] = useState<BBGRecap | null>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });

  const ts = () =>
    typeof performance !== "undefined" ? performance.now() : Date.now();

  // --- Lives / forgiveness --------------------------------------- //
  useEffect(() => {
    let alive = true;
    void readForgivenessFor("bonus").then((mode) => {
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

  const touchStat = useCallback(
    (n: number, mutate: (s: BBGLevelStat) => void) => {
      const m = statsRef.current;
      const prev = m.get(n) ?? {
        level: n,
        score: 0,
        germsBashed: 0,
        reached: bbgLevel(n).name,
      };
      mutate(prev);
      m.set(n, prev);
    },
    [],
  );

  // Spawn a shockwave burst at (x, y). Keeps the list bounded so the
  // Rush auto-smash can't flood the renderer.
  const spawnShockwave = useCallback((x: number, y: number, color: string) => {
    const list = shockwavesRef.current;
    if (list.length > 24) list.shift();
    list.push({
      id: nextShockwaveIdRef.current++,
      x,
      y,
      age: 0,
      color,
    });
  }, []);

  // Check the current combo against milestone thresholds. Each fires
  // exactly once per run — award bonus points, flash a celebratory
  // shockwave at the toddler, and show a brief banner.
  const checkMilestones = useCallback(
    (combo: number) => {
      for (const m of MILESTONES) {
        if (combo < m.threshold) continue;
        if (milestonesHitRef.current.has(m.key)) continue;
        milestonesHitRef.current.add(m.key);
        scoreRef.current += m.bonus;
        touchStat(levelRef.current, (st) => (st.score += m.bonus));
        // Big shockwave ring + banner.
        spawnShockwave(box.w / 2, box.h * 0.82, m.color);
        setBrief(`${m.emoji} ${m.label.toUpperCase()} · +${m.bonus}`);
        setTimeout(() => setBrief(null), 1800);
        bbgSfx.play("cleanse");
      }
    },
    [box.w, box.h, bbgSfx, spawnShockwave, touchStat],
  );

  // --- Reset / replay -------------------------------------------- //
  const resetRun = useCallback(() => {
    levelRef.current = 1;
    levelElapsedRef.current = 0;
    scoreRef.current = 0;
    germsBashedRef.current = 0;
    germsThisLevelRef.current = 0;
    comboRef.current = 1;
    maxComboRef.current = 1;
    comboTimerRef.current = 0;
    bashReadyRef.current = true;
    bashCooldownRef.current = 0;
    invulnUntilRef.current = 0;
    germsRef.current = [];
    germSpawnTimerRef.current = 0;
    nextGermIdRef.current = 1;
    bossRef.current = null;
    livesRef.current = maxLivesRef.current;
    toddlerTierRef.current = 0;
    statsRef.current = new Map();
    levelScoreStartRef.current = new Map();
    upgradesRef.current = { rattle: 0, shockwave: 0, diaper: 0, aura: 0 };
    setShopOpen(false);
    shopPendingLevelRef.current = null;
    rushChargeRef.current = 0;
    rushActiveRef.current = false;
    rushElapsedRef.current = 0;
    shockwavesRef.current = [];
    nextShockwaveIdRef.current = 1;
    milestonesHitRef.current = new Set();
    sandMoundsRef.current = [];
    fluDimTimerRef.current = 1.1;
    runStartMsRef.current = null;
    gameOverReasonRef.current = null;
    setGameOverReason(null);
    setRecap(null);
    setBrief(bbgLevel(1).intro);
    mgcRef.current.setHud({ score: 0, lives: livesRef.current });
    mgcRef.current.setLevel(1);
  }, []);

  useEffect(() => {
    resetRun();
    const t = setTimeout(() => setBrief(null), 3500);
    return () => clearTimeout(t);
  }, [resetRun]);

  // --- End run --------------------------------------------------- //
  const endRun = useCallback(
    async (reason: string) => {
      if (gameOverReasonRef.current) return;
      gameOverReasonRef.current = reason;
      setGameOverReason(reason);
      const totalMs =
        runStartMsRef.current !== null ? ts() - runStartMsRef.current : 0;
      const stats = Array.from(statsRef.current.values()).sort(
        (a, b) => a.level - b.level,
      );
      const milestones = Array.from(milestonesHitRef.current);
      beeps.play("alert");
      try {
        const rankResp = await recordRun({
          score: Math.round(scoreRef.current),
          maxLevel: levelRef.current,
          germsBashed: germsBashedRef.current,
          maxCombo: maxComboRef.current,
          totalRunMs: totalMs,
          reason,
        });
        const rank: BBGLocalRank | null = rankResp
          ? {
              slot: rankResp.slot,
              isNewRecord: rankResp.isNewRecord,
              previousBest: rankResp.previousBest?.score ?? null,
            }
          : null;
        setRecap({
          stats,
          finalScore: Math.round(scoreRef.current),
          maxLevel: levelRef.current,
          germsBashed: germsBashedRef.current,
          maxCombo: maxComboRef.current,
          totalRunMs: totalMs,
          rank,
          milestones,
        });
      } catch {
        setRecap({
          stats,
          finalScore: Math.round(scoreRef.current),
          maxLevel: levelRef.current,
          germsBashed: germsBashedRef.current,
          maxCombo: maxComboRef.current,
          totalRunMs: totalMs,
          rank: null,
          milestones,
        });
      }
    },
    [beeps],
  );

  // --- Advance level --------------------------------------------- //
  const advanceLevel = useCallback(() => {
    const prev = levelRef.current;
    // Mission mode: cleaning the set's last room clears it (no shop).
    if (rooms && prev >= rooms.last && rooms.last < BBG_LEVELS.length) {
      void endRun(MISSION_CLEARED);
      return;
    }
    const nextLevel = prev + 1;
    const nextSpec =
      nextLevel <= BBG_LEVELS.length ? BBG_LEVELS[nextLevel - 1] : null;
    // All 12 rooms ship playable now, but the locked check remains
    // as a safety net: future passes can re-lock a level for a
    // regression without needing to change the advance code.
    if (!nextSpec || nextSpec.locked) {
      void endRun(
        prev >= BBG_LEVELS.length
          ? "You cleaned the whole house. Rattle on."
          : "You cleared every open room. The next room is locked.",
      );
      return;
    }
    // Open the Toybox Shop between every level. The game loop pauses
    // naturally because the shop short-circuits runTick (see loop).
    shopPendingLevelRef.current = prev;
    setShopOpen(true);
  }, [endRun, rooms]);

  // Advance after the writer taps "Next Room" in the shop.
  const continueFromShop = useCallback(() => {
    const prev = shopPendingLevelRef.current ?? levelRef.current;
    const next = prev + 1;
    levelRef.current = next;
    levelElapsedRef.current = 0;
    germsThisLevelRef.current = 0;
    germsRef.current = [];
    germSpawnTimerRef.current = 0;
    bossRef.current = null;
    toddlerTierRef.current = 0;
    // L10 — seed four sandcastle mounds along the floor so the
    // writer sees the Backyard scene change. Pure cosmetic; mounds
    // crumble as bashes land near them (see doBash).
    sandMoundsRef.current =
      next === 10
        ? Array.from({ length: 4 }).map((_, i) => ({
            id: i + 1,
            x: box.w * (0.14 + i * 0.24),
            baseWidth: 60 + Math.random() * 20,
            hp: 3,
          }))
        : [];
    mgcRef.current.setLevel(next);
    setBrief(bbgLevel(next).intro);
    setTimeout(() => setBrief(null), 3200);
    levelScoreStartRef.current.set(next, scoreRef.current);
    shopPendingLevelRef.current = null;
    setShopOpen(false);
  }, [box.w]);

  // --- Mission hand-off --------------------------------------------
  // Walk into the set's first room the way "Next Room" does, and
  // report the run to the play screen when it ends.
  const jumpTo = useCallback(
    (lvl: number) => {
      shopPendingLevelRef.current = lvl - 1;
      continueFromShop();
    },
    [continueFromShop],
  );
  useMissionStart(rooms, jumpTo);
  useMissionReport({
    mission: rooms,
    onMissionEnd,
    reason: gameOverReason,
    recap,
    isWin: BBG_WIN,
  });

  // Buy an upgrade — deducts cost from running score and bumps tier.
  const buyUpgrade = useCallback((key: UpgradeKey) => {
    const def = UPGRADES.find((u) => u.key === key);
    if (!def) return;
    const tier = upgradesRef.current[key];
    if (tier >= def.costs.length) return;
    const cost = def.costs[tier];
    if (scoreRef.current < cost) return;
    scoreRef.current -= cost;
    upgradesRef.current = {
      ...upgradesRef.current,
      [key]: tier + 1,
    };
    setUpgradeTick((n) => n + 1);
    beeps.play("chime");
  }, [beeps]);

  // --- Game loop ------------------------------------------------- //
  useEffect(() => {
    let raf = 0;
    let last = ts();
    const tick = () => {
      const now = ts();
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (
        !gameOverReasonRef.current &&
        !entranceHold.current && !briefingPendingRef.current &&
        !shopOpen &&
        box.w > 0 &&
        box.h > 0
      ) {
        if (runStartMsRef.current === null) runStartMsRef.current = now;
        runTick(dt);
      }
      setTick((n) => (n + 1) % 1_000_000);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [box.w, box.h, shopOpen]);

  const runTick = (dt: number) => {
    const s = stateRef.current;
    if (!s) return;
    const n = levelRef.current;
    const spec = bbgLevel(n);
    levelElapsedRef.current += dt;
    comboTimerRef.current += dt;
    const decayMs = comboDecayFor(upgradesRef.current.aura);
    if (comboTimerRef.current > decayMs && comboRef.current > 1) {
      comboRef.current = 1;
    }

    // --- Naptime Rush fever mode --- //
    if (rushActiveRef.current) {
      rushElapsedRef.current += dt;
      // Giggle chain — fire a short "hee-hee-hee" every ~0.9s.
      giggleEveryRef.current -= dt;
      if (giggleEveryRef.current <= 0) {
        giggleEveryRef.current = 0.9;
        bbgSfx.play("giggle");
      }
      // Auto-smash every germ on screen — one per frame is enough
      // for a mobile room count, and the visual chain reads as a
      // "cleanse wave" sweeping away everything.
      if (germsRef.current.length > 0) {
        const victim = germsRef.current[0];
        germsRef.current = germsRef.current.slice(1);
        germsBashedRef.current += 1;
        germsThisLevelRef.current += 1;
        scoreRef.current += GERM_BASE_SCORE * RUSH_MULTIPLIER;
        touchStat(n, (st) => {
          st.score += GERM_BASE_SCORE * RUSH_MULTIPLIER;
          st.germsBashed += 1;
        });
        // Rainbow-ish pink/amber shockwave bursts — NAPTIME palette.
        spawnShockwave(
          victim.x,
          victim.y,
          Math.random() < 0.5 ? "#F472B6" : "#FBBF24",
        );
      }
      // Lord Influenza armour-shatter mechanic — the Rush is the
      // ONLY way to damage him. Each tick, dim one of his lit eyes
      // (roughly every 0.35s so a 5s Rush can shatter the shell
      // twice if the writer stays alive). When all FLU_EYES are
      // dim we trigger a shatter: a big burst of shockwaves and
      // FLU_SHATTER_DMG off the HP bar. Eyes then reset and start
      // relighting individually.
      if (
        bossRef.current &&
        spec.boss === "lord-influenza" &&
        bossRef.current.fluEyes
      ) {
        // Timer-based eye dimming so the pacing is level-even.
        // 1.1s per eye × 4 eyes = ~4.4s to shatter, which fits
        // once inside a 5-second Rush. That means one shatter per
        // Rush and three Rushes to KO (3 × FLU_SHATTER_DMG = 12).
        fluDimTimerRef.current -= dt;
        if (fluDimTimerRef.current <= 0) {
          fluDimTimerRef.current = 1.1;
          const litIdx = bossRef.current.fluEyes.findIndex((e) => e.lit);
          if (litIdx >= 0) {
            bossRef.current.fluEyes[litIdx] = {
              lit: false,
              relightIn: FLU_EYE_REOPEN_SEC,
            };
            spawnShockwave(
              bossRef.current.x + (litIdx - FLU_EYES / 2) * 14,
              box.h * 0.26,
              "#FBBF24",
            );
            bbgSfx.play("squeak");
          }
        }
        // All eyes dim → shatter.
        if (bossRef.current.fluEyes.every((e) => !e.lit)) {
          bossRef.current.hp = Math.max(0, bossRef.current.hp - FLU_SHATTER_DMG);
          // Big shatter burst — 4 shockwaves radiating from the
          // crown so the writer *sees* the shell crack.
          for (let i = 0; i < 4; i++) {
            spawnShockwave(
              bossRef.current.x + (i - 1.5) * 24,
              box.h * 0.28,
              i % 2 === 0 ? "#F472B6" : "#FBBF24",
            );
          }
          bbgSfx.play("cleanse");
          setBrief(`SHELL SHATTERED · -${FLU_SHATTER_DMG} HP`);
          setTimeout(() => setBrief(null), 1600);
          // Reset eyes so the next Rush gets another shatter chance.
          bossRef.current.fluEyes = bossRef.current.fluEyes.map(() => ({
            lit: true,
            relightIn: 0,
          }));
          if (bossRef.current.hp <= 0) {
            scoreRef.current += spec.clearBonus;
            touchStat(n, (st) => (st.score += spec.clearBonus));
            setBrief(`BOSS DOWN · +${spec.clearBonus}`);
            setTimeout(() => setBrief(null), 2000);
            advanceLevel();
          }
        }
      }
      if (rushElapsedRef.current >= RUSH_DURATION_SEC) {
        rushActiveRef.current = false;
        rushElapsedRef.current = 0;
        rushChargeRef.current = 0;
        setBrief("NAPTIME OVER");
        setTimeout(() => setBrief(null), 1200);
      }
    } else if (rushChargeRef.current >= RUSH_CHARGE_FULL) {
      // Auto-trigger when the meter fills — pure reward phase, no
      // extra tap needed. Resets any damage window so invuln sticks.
      rushActiveRef.current = true;
      rushElapsedRef.current = 0;
      invulnUntilRef.current = levelElapsedRef.current + RUSH_DURATION_SEC;
      // Reset the Lord Influenza eye-dim timer so each new Rush
      // starts its shatter cycle cleanly — otherwise the timer
      // could have decayed to near-zero between Rushes and the
      // first eye would dim immediately.
      fluDimTimerRef.current = 1.1;
      setBrief("NAPTIME RUSH · x3 · invincible!");
      setTimeout(() => setBrief(null), 2200);
      bbgSfx.play("cleanse");
      giggleEveryRef.current = 0.3;
    }

    // --- Shockwave burst decay --- //
    if (shockwavesRef.current.length > 0) {
      const alive: Shockwave[] = [];
      for (const sw of shockwavesRef.current) {
        sw.age += dt / SHOCKWAVE_LIFETIME_SEC;
        if (sw.age < 1) alive.push(sw);
      }
      shockwavesRef.current = alive;
    }

    // --- Throttle floor + bash arming --- //
    // (The rattle is ALWAYS moving — mirrors the other games' rule.)
    const floor = bbgThrottleFloor(n);
    const effectiveThrottle = Math.max(floor, s.throttle);
    bashCooldownRef.current = Math.max(0, bashCooldownRef.current - dt);
    // Re-arming uses the RAW throttle — never the floor-clamped
    // value. From L8 onward the throttle floor (0.58–0.75) sits
    // ABOVE BASH_REARM (0.55), so effectiveThrottle can never dip
    // below the re-arm threshold and the bash would only ever
    // fire once per level. Comparing s.throttle directly means the
    // writer still needs to physically ease the rattle back for
    // each bash, but the floor keeps the rush meter under pressure.
    if (s.throttle < BASH_REARM) bashReadyRef.current = true;
    const canBash =
      bashReadyRef.current &&
      bashCooldownRef.current <= 0 &&
      effectiveThrottle >= BASH_TRIGGER;
    if (canBash) {
      bashReadyRef.current = false;
      bashCooldownRef.current = BASH_COOLDOWN_SEC;
      doBash(s, spec);
    }

    // --- Pitch → toddler tier (L2+) --- //
    if (n === 2) {
      const rawTier = Math.round(((1 - s.pitch) / 2) * (CRIB_TIERS - 1) + ((s.pitch + 1) / 2) * 0);
      // simpler: map pitch (-1..1) to tier (0..CRIB_TIERS-1), pitch up = higher tier
      const t01 = (s.pitch + 1) / 2; // 0..1
      toddlerTierRef.current = Math.min(
        CRIB_TIERS - 1,
        Math.max(0, Math.round(t01 * (CRIB_TIERS - 1))),
      );
      void rawTier; // unused helper
    }

    // --- Spawn germs or run boss --- //
    if (spec.boss) {
      runBossTick(dt, spec.boss);
    } else {
      germSpawnTimerRef.current -= dt;
      if (germSpawnTimerRef.current <= 0) {
        germSpawnTimerRef.current = germSpawnInterval(n);
        spawnGerm(n);
      }
      // Advance germs
      const alive: Germ[] = [];
      for (const g of germsRef.current) {
        g.age += dt;
        g.x += g.vx * dt;
        // Backyard germs (fleas, clouds) despawn at the edges
        // instead of wrapping — the arena is too wide for wrap-
        // around pressure to feel fair and writers were taking
        // multiple sneeze hits per flea.
        if (spec.zone !== "backyard") {
          if (g.x < -30) g.x = box.w + 20;
          if (g.x > box.w + 30) g.x = -20;
        }
        // Kitchen motion: crumbs hop in an arc, slimes bob vertically.
        // Backyard motion: mutant fleas use the same hop arc as
        // crumbs but with a bigger height and faster period, so
        // they slingshot across the sand harder.
        if (g.kind === "crumb-creep") {
          const t01 = (g.age % CRUMB_HOP_PERIOD) / CRUMB_HOP_PERIOD;
          g.y = g.baseY - Math.sin(t01 * Math.PI) * CRUMB_HOP_HEIGHT;
        } else if (g.kind === "spill-slime") {
          g.y =
            g.baseY +
            Math.sin((g.age / SPILL_BOB_PERIOD) * Math.PI * 2) * SPILL_BOB_AMP;
        } else if (g.kind === "mutant-flea") {
          const t01 = (g.age % FLEA_HOP_PERIOD) / FLEA_HOP_PERIOD;
          g.y = g.baseY - Math.sin(t01 * Math.PI) * FLEA_HOP_HEIGHT;
        } else if (g.kind === "sneeze-cloud") {
          stepSneezeCloud(g, dt, s);
        }
        // Backyard despawn — fleas and clouds leave the arena
        // instead of wrapping. The wrap behaviour above keeps the
        // earlier zones' pressure identical.
        if (spec.zone === "backyard" && (g.x < -30 || g.x > box.w + 30)) {
          continue;
        }
        alive.push(g);
      }
      germsRef.current = alive;
    }

    // --- Level clear check --- //
    if (!spec.boss && germsThisLevelRef.current >= spec.germTarget) {
      scoreRef.current += spec.clearBonus;
      setBrief(`ROOM CLEAN · +${spec.clearBonus}`);
      touchStat(n, (st) => (st.score += spec.clearBonus));
      beeps.play("chime");
      setTimeout(() => setBrief(null), 1800);
      advanceLevel();
      return;
    }

    // --- Timeout fail --- //
    if (levelElapsedRef.current >= spec.maxDurationSec) {
      void endRun(
        `${spec.name} ran out the clock. The germs won this round.`,
      );
      return;
    }

    // --- Sneeze damage from near-miss germs --- //
    const nowSec = levelElapsedRef.current;
    if (nowSec > invulnUntilRef.current) {
      // Baby position is centre of lower third.
      const bx = box.w / 2;
      const by = box.h * 0.82;
      for (const g of germsRef.current) {
        // Freshly-spawned germs (age < 0.5s) can't hurt the baby.
        if (g.age < 0.5) continue;
        const dx = g.x - bx;
        const dy = g.y - by;
        if (dx * dx + dy * dy < 36 * 36) {
          takeSneeze();
          // Remove the germ that landed the hit. Without this, a
          // slow cloud (L12 homing sneeze) sits inside the hit
          // radius for ~1.6s and can claim a second life as soon
          // as the 1s invuln ends.
          germsRef.current = germsRef.current.filter((x) => x !== g);
          break;
        }
      }
    }

    // Publish HUD
    mgcRef.current.setHud({
      score: Math.max(0, Math.round(scoreRef.current)),
      lives: livesRef.current,
    });
  };

  // Apply the Sneeze-Cloud dodge + float motion for a single germ.
  // Shared by the standard advance loop (L11) and the Lord
  // Influenza boss branch (L12), where the boss keeps spawning
  // clouds that MUST remain clippable or the writer can never
  // charge a Rush.
  const stepSneezeCloud = (g: Germ, dt: number, s: MGCControlState) => {
    const floatY = Math.sin((g.age / 1.6) * Math.PI * 2) * 6;
    const crossX = box.w * ((s.bank + 1) / 2);
    const dist = Math.abs(g.x - crossX);
    g.dodgeCooldown = Math.max(0, (g.dodgeCooldown ?? 0) - dt);
    const inDash = (g.dodgeT ?? 0) > 0;
    if (
      !inDash &&
      (g.dodgeCooldown ?? 0) === 0 &&
      dist < SNEEZE_DODGE_TRIGGER_PX
    ) {
      g.dodgeT = SNEEZE_DODGE_SEC;
      g.dodgeDir = Math.random() < 0.6 ? -1 : 1;
      g.dodgeCooldown = SNEEZE_DODGE_COOLDOWN;
      bbgSfx.play("squeak");
    }
    let dodgeOffset = 0;
    if ((g.dodgeT ?? 0) > 0) {
      g.dodgeT = Math.max(0, (g.dodgeT ?? 0) - dt);
      const t01 = 1 - (g.dodgeT ?? 0) / SNEEZE_DODGE_SEC;
      dodgeOffset = Math.sin(t01 * Math.PI) * SNEEZE_DODGE_DIST * (g.dodgeDir ?? 1);
    }
    g.y = g.baseY + floatY + dodgeOffset;
  };

  const spawnGerm = (level: number) => {
    const w = box.w;
    const h = box.h;
    const spec = bbgLevel(level);
    const fromLeft = Math.random() < 0.5;
    // L1 single-tier floor; L2 crib has 3 tiers; others single-tier
    // with varying y positions baked per kind.
    let tier = 0;
    if (level === 2) tier = Math.floor(Math.random() * CRIB_TIERS);
    const yByTier = [h * 0.78, h * 0.58, h * 0.38];
    const y = level === 2 ? yByTier[tier] : h * 0.78;

    // Zone-specific germ kinds.
    let kind: GermKind;
    if (spec.zone === "nursery") {
      kind = level === 2 ? "drool-blob" : "dust-mite";
    } else if (spec.zone === "kitchen") {
      // L4 = pure crumb-creep, L5 = mix of crumb + spill-slime.
      if (level === 4) {
        kind = "crumb-creep";
      } else {
        // L5 — spill slimes are rarer but worth more; crumbs fill the
        // room so the writer practises their double-tap pacing.
        kind = Math.random() < 0.35 ? "spill-slime" : "crumb-creep";
      }
    } else if (spec.zone === "bathroom") {
      if (level === 7) {
        // Pure soap scum skaters — speed-aiming practice.
        kind = "soap-scum";
      } else {
        // L8 — half mold spores (armored, 3 taps) + half fast scum.
        kind = Math.random() < 0.55 ? "mold-spore" : "soap-scum";
      }
    } else {
      // Backyard (L10-L12).
      if (level === 10) {
        // Pure Mutant Flea — hop-and-chase practice.
        kind = "mutant-flea";
      } else {
        // L11 Patio Jungle — mostly evasive Sneeze Clouds with the
        // occasional returning Mutant Flea so the writer keeps
        // their hop-aiming instincts sharp.
        kind = Math.random() < 0.7 ? "sneeze-cloud" : "mutant-flea";
      }
    }

    // Pure lookups live in helpers.ts — kind-to-speed / kind-to-hp
    // switchboards are shared with any future callers.
    const speed = germSpeedFor(kind);
    const vx = speed * w * (fromLeft ? 1 : -1);
    const hp = germHpFor(kind);
    germsRef.current.push({
      id: nextGermIdRef.current++,
      x: fromLeft ? -20 : w + 20,
      y,
      vx,
      tier,
      kind,
      hp,
      maxHp: hp,
      age: 0,
      baseY: y,
    });
  };

  // Spawn two mini-slime fragments at the given position. Used when
  // a Spill Slime is bashed on L5 — the writer must chase the splits.
  const spawnSpillMinis = (atX: number, atY: number) => {
    const w = box.w;
    const vx1 = SPILL_MINI_SPEED * w * 1;
    const vx2 = SPILL_MINI_SPEED * w * -1;
    germsRef.current.push({
      id: nextGermIdRef.current++,
      x: atX,
      y: atY,
      vx: vx1,
      tier: 0,
      kind: "spill-mini",
      hp: 1,
      maxHp: 1,
      age: 0,
      baseY: atY,
    });
    germsRef.current.push({
      id: nextGermIdRef.current++,
      x: atX,
      y: atY,
      vx: vx2,
      tier: 0,
      kind: "spill-mini",
      hp: 1,
      maxHp: 1,
      age: 0,
      baseY: atY,
    });
  };

  // Apply 1 point of damage to the current boss; handle K.O.,
  // score bonus and advance. Isolated so both the inhale-window
  // (Dust Bunny King) and always-on (Sir Spills) hit paths share
  // the same side-effects.
  const damageBoss = (
    boss: BossState,
    spec: ReturnType<typeof bbgLevel>,
  ) => {
    boss.hp -= 1;
    scoreRef.current += 120 * comboRef.current;
    touchStat(spec.n, (st) => (st.score += 120 * comboRef.current));
    rushChargeRef.current = Math.min(
      RUSH_CHARGE_FULL,
      rushChargeRef.current + RUSH_CHARGE_PER_BOSS_HIT,
    );
    beeps.play("chime");
    if (boss.hp <= 0) {
      scoreRef.current += spec.clearBonus;
      touchStat(spec.n, (st) => (st.score += spec.clearBonus));
      setBrief(`BOSS DOWN · +${spec.clearBonus}`);
      setTimeout(() => setBrief(null), 2000);
      advanceLevel();
    }
  };

  const doBash = (s: MGCControlState, spec: ReturnType<typeof bbgLevel>) => {
    // During Naptime Rush, bashes are automatic from the loop — any
    // throttle trigger here is cosmetic. Still play the squeaky.
    if (rushActiveRef.current) {
      bbgSfx.play("squeak");
      return;
    }
    // Crosshair is driven by BANK: -1 left, +1 right, mapped to screen.
    const cx = box.w * ((s.bank + 1) / 2);
    const cy = box.h * 0.82; // bash hits at floor height

    // L10 sandcastle mounds — any bash within 60px of a mound's
    // centre chips it one notch, regardless of whether the bash
    // actually hit a germ. Gives aim-landing feedback on the sand.
    if (sandMoundsRef.current.length > 0) {
      sandMoundsRef.current = sandMoundsRef.current
        .map((m) => (Math.abs(m.x - cx) < 60 ? { ...m, hp: m.hp - 1 } : m))
        .filter((m) => m.hp > 0);
    }
    const dmg = bashDamage(upgradesRef.current.rattle);
    const radius = BASH_RADIUS + bashRadiusBonus(upgradesRef.current.shockwave);
    bbgSfx.play("squeak");
    if (spec.boss && bossRef.current) {
      // Boss hit logic
      const boss = bossRef.current;
      let hitSomething = false;

      // Try minions first — hop-tolerant hit test so crumbs mid-arc
      // still count as hits.
      for (const g of germsRef.current) {
        const dx = g.x - cx;
        const dy = g.y - cy;
        const horiz = Math.abs(dx);
        const vert = Math.max(0, Math.abs(dy) - 60);
        if (horiz < BASH_RADIUS && vert < BASH_RADIUS) {
          g.hp -= 1;
          if (g.hp <= 0) {
            germsBashedRef.current += 1;
            germsThisLevelRef.current += 1;
            awardGerm(spec.n, 1);
            // Rush meter also charges from minion kills during a
            // boss fight. On L12 Lord Influenza, clipping his
            // Sneeze Clouds is the only way to fuel the next
            // shatter — so clouds pay the FLU_CLOUD_CHARGE_BONUS
            // on top of the regular bash credit.
            const charge =
              g.kind === "sneeze-cloud" && spec.n === 12
                ? RUSH_CHARGE_PER_BASH + FLU_CLOUD_CHARGE_BONUS
                : RUSH_CHARGE_PER_BASH;
            rushChargeRef.current = Math.min(
              RUSH_CHARGE_FULL,
              rushChargeRef.current + charge,
            );
            hitSomething = true;
          }
        }
      }
      germsRef.current = germsRef.current.filter((g) => g.hp > 0);

      // Boss-body hit tests differ per boss. Bosses sit high
      // (y=0.32) while the bash hits the floor line (y=0.82), so
      // the vertical distance is roughly half the arena. We can't
      // require the crosshair to physically "reach" the boss; the
      // writer aims by X, and any throttle trigger with the crosshair
      // under a vulnerable boss counts. All boss hit tests below
      // use horizontal distance only, with a generous slack band
      // around the body width.
      if (spec.boss === "dust-bunny-king") {
        // Nose only — and only during the inhale window.
        if (boss.phase === "inhaling") {
          const dx = boss.x - cx;
          if (Math.abs(dx) < BASH_RADIUS + 20) {
            damageBoss(boss, spec);
            hitSomething = true;
          }
        }
      } else if (spec.boss === "sir-spills") {
        // Always damageable, but each hit sheds a Crumb Creep.
        const dx = boss.x - cx;
        if (Math.abs(dx) < BASH_RADIUS + 20) {
          damageBoss(boss, spec);
          // Shed a crumb creep that WILL fly back to heal if not
          // killed. Spawn to the side so the writer can see it leave.
          const side = Math.random() < 0.5 ? -1 : 1;
          germsRef.current.push({
            id: nextGermIdRef.current++,
            x: boss.x + side * 20,
            y: box.h * 0.55,
            vx: side * box.w * 0.24,
            tier: 0,
            kind: "crumb-creep",
            hp: 1,
            maxHp: 1,
            age: 0,
            baseY: box.h * 0.55,
            healTimer: 0,
          });
          hitSomething = true;
        }
      } else if (spec.boss === "grime-reaper") {
        // Bubble shield ball sits around the reaper. Taps on the ball
        // crack the shield; once shield HP hits 0 the boss "exposes"
        // and the crown is damageable for REAPER_EXPOSED_SEC seconds.
        const dx = boss.x - cx;
        if (Math.abs(dx) < BASH_RADIUS + 20) {
          if (boss.phase === "exposed") {
            damageBoss(boss, spec);
          } else if (boss.phase === "shielded") {
            // Crack the shield
            boss.shieldHp = Math.max(0, (boss.shieldHp ?? 0) - 1);
            beeps.play("chime");
            if (boss.shieldHp <= 0) {
              boss.phase = "exposed";
              boss.phaseElapsed = 0;
              setBrief("SHIELD CRACKED · crown exposed!");
              setTimeout(() => setBrief(null), 1600);
            }
          }
          hitSomething = true;
        }
      } else {
        // inhale-style tap as a hit so the level is still clearable.
        if (boss.phase === "inhaling") {
          const dx = boss.x - cx;
          if (Math.abs(dx) < BASH_RADIUS + 20) {
            damageBoss(boss, spec);
            hitSomething = true;
          }
        }
      }

      if (hitSomething) {
        comboRef.current = Math.min(10, comboRef.current + 1);
        maxComboRef.current = Math.max(maxComboRef.current, comboRef.current);
        comboTimerRef.current = 0;
        checkMilestones(comboRef.current);
      } else {
        // whiff: combo drops a notch after a clear miss
        comboRef.current = 1;
      }
      return;
    }

    // Standard level — look for a germ under the crosshair. Kitchen
    // germs (crumb-creeps, spill-slimes) bob/hop vertically, so the
    // hit test allows ~60px of vertical slack while keeping lateral
    // aiming precise: horiz < radius and vert < radius beyond the
    // slack band.
    let hit: Germ | null = null;
    let bestScore = radius * radius + 1;
    for (const g of germsRef.current) {
      const dx = g.x - cx;
      const dy = g.y - cy;
      const horiz = Math.abs(dx);
      const vert = Math.max(0, Math.abs(dy) - 60);
      if (horiz >= radius || vert >= radius) continue;
      const score = horiz * horiz + vert * vert;
      if (score < bestScore) {
        bestScore = score;
        hit = g;
      }
    }
    if (hit) {
      const target = hit;
      target.hp -= dmg;
      if (target.hp <= 0) {
        // Spill-slime splits into two mini-slimes BEFORE it's cleared
        // from the field. Minis are themselves 1-hp 1-click kills.
        if (target.kind === "spill-slime") {
          spawnSpillMinis(target.x, target.y);
        }
        germsRef.current = germsRef.current.filter((g) => g !== target);
        germsBashedRef.current += 1;
        germsThisLevelRef.current += 1;
        awardGerm(spec.n, 1);
        // Sneeze Clouds charge the Rush faster on L12 (Lord
        // Influenza's shell blocks direct bashes, so clouds are
        // the writer's only fuel source during the boss fight).
        const charge =
          target.kind === "sneeze-cloud" && spec.n === 12
            ? RUSH_CHARGE_PER_BASH + FLU_CLOUD_CHARGE_BONUS
            : RUSH_CHARGE_PER_BASH;
        rushChargeRef.current = Math.min(
          RUSH_CHARGE_FULL,
          rushChargeRef.current + charge,
        );
      }
      comboRef.current = Math.min(10, comboRef.current + 1);
      maxComboRef.current = Math.max(maxComboRef.current, comboRef.current);
      comboTimerRef.current = 0;
      checkMilestones(comboRef.current);
    } else {
      // miss resets combo but doesn't dock lives
      comboRef.current = 1;
    }
  };

  const awardGerm = (level: number, count: number) => {
    const award = GERM_BASE_SCORE * comboRef.current * count;
    scoreRef.current += award;
    touchStat(level, (st) => {
      st.score += award;
      st.germsBashed += count;
    });
  };

  const runBossTick = (
    dt: number,
    kind: NonNullable<ReturnType<typeof bbgLevel>["boss"]>,
  ) => {
    if (!bossRef.current) {
      bossRef.current = {
        hp:
          kind === "dust-bunny-king"
            ? BOSS_HP_L3
            : kind === "sir-spills"
            ? BOSS_HP_L6
            : kind === "grime-reaper"
            ? BOSS_HP_L9
            : kind === "lord-influenza"
            ? BOSS_HP_L12
            : 10,
        phase: kind === "grime-reaper" ? "shielded" : "roaming",
        phaseElapsed: 0,
        x: box.w * 0.5,
        vx: box.w * (kind === "sir-spills" ? 0.08 : kind === "lord-influenza" ? 0.05 : 0.18),
        shieldHp: kind === "grime-reaper" ? REAPER_SHIELD_HP : undefined,
        fluEyes:
          kind === "lord-influenza"
            ? Array.from({ length: FLU_EYES }).map(() => ({
                lit: true,
                relightIn: 0,
              }))
            : undefined,
        fluCloudTimer: kind === "lord-influenza" ? FLU_CLOUD_SPAWN_EVERY : undefined,
        // Start the homing timer at the full interval so the FIRST
        // homing sneeze fires at ~10s — after the writer has had
        // time to see the normal sneezes and understand the Rush
        // mechanic. Later homers land every 10s.
        fluHomingTimer: kind === "lord-influenza" ? FLU_HOMING_EVERY : undefined,
      };
    }
    const boss = bossRef.current;
    boss.phaseElapsed += dt;

    // Dust Bunny King (L3) — roaming + inhaling cycle. Nose vulnerable
    // only during the inhale window.
    if (kind === "dust-bunny-king") {
      if (boss.phase === "roaming") {
        boss.x += boss.vx * dt;
        if (boss.x < box.w * 0.15) {
          boss.x = box.w * 0.15;
          boss.vx = Math.abs(boss.vx);
        }
        if (boss.x > box.w * 0.85) {
          boss.x = box.w * 0.85;
          boss.vx = -Math.abs(boss.vx);
        }
        // Spawn lint minions
        germSpawnTimerRef.current -= dt;
        if (germSpawnTimerRef.current <= 0) {
          germSpawnTimerRef.current = BOSS_MINION_EVERY;
          germsRef.current.push({
            id: nextGermIdRef.current++,
            x: boss.x,
            y: box.h * 0.6,
            vx: (Math.random() < 0.5 ? -1 : 1) * box.w * 0.22,
            tier: 0,
            kind: "lint-minion",
            hp: 1,
            maxHp: 1,
            age: 0,
            baseY: box.h * 0.6,
          });
        }
        // Advance minions
        for (const g of germsRef.current) {
          g.age += dt;
          g.x += g.vx * dt;
        }
        germsRef.current = germsRef.current.filter(
          (g) => g.x > -30 && g.x < box.w + 30,
        );
        if (boss.phaseElapsed > 3.5) {
          boss.phase = "inhaling";
          boss.phaseElapsed = 0;
        }
      } else {
        if (boss.phaseElapsed > BOSS_INHALE_SEC) {
          boss.phase = "roaming";
          boss.phaseElapsed = 0;
        }
      }
      return;
    }

    // Sir Spills-a-Lot (L6) — always vulnerable, but each hit sheds a
    // Crumb Creep minion that will fly BACK to him and heal 1 HP if
    // not killed within ~4 seconds. Also drifts across the kitchen
    // island slowly, so the crosshair has to track him.
    if (kind === "sir-spills") {
      boss.x += boss.vx * dt;
      if (boss.x < box.w * 0.18) {
        boss.x = box.w * 0.18;
        boss.vx = Math.abs(boss.vx);
      }
      if (boss.x > box.w * 0.82) {
        boss.x = box.w * 0.82;
        boss.vx = -Math.abs(boss.vx);
      }
      const bossY = box.h * 0.32;
      // Advance / heal crumb minions
      const survivors: Germ[] = [];
      for (const g of germsRef.current) {
        g.age += dt;
        // Crumb Creep hop arc
        if (g.kind === "crumb-creep") {
          const t01 = (g.age % CRUMB_HOP_PERIOD) / CRUMB_HOP_PERIOD;
          g.y = g.baseY - Math.sin(t01 * Math.PI) * CRUMB_HOP_HEIGHT;
          g.healTimer = (g.healTimer ?? 0) + dt;
          if (g.healTimer >= SPILLS_HEAL_AFTER) {
            // Fly back to Sir Spills — direct line toward his body.
            const dx = boss.x - g.x;
            const dy = bossY - g.y;
            const mag = Math.max(1, Math.hypot(dx, dy));
            g.x += (dx / mag) * box.w * 0.6 * dt;
            g.y += (dy / mag) * box.h * 0.6 * dt;
            if (mag < 40) {
              // Reabsorbed → heal boss and remove crumb.
              boss.hp = Math.min(BOSS_HP_L6, boss.hp + 1);
              setBrief("REABSORBED · boss healed");
              setTimeout(() => setBrief(null), 1200);
              continue;
            }
          }
        } else {
          g.x += g.vx * dt;
        }
        if (g.x > -30 && g.x < box.w + 30) survivors.push(g);
      }
      germsRef.current = survivors;
      return;
    }

    // Grime Reaper (L9) — hides inside a soap bubble. Shield must be
    // cracked (REAPER_SHIELD_HP taps) to enter the "exposed" window
    // during which the crown is damageable. After the window the
    // shield reforms and the writer starts over.
    if (kind === "grime-reaper") {
      boss.x += boss.vx * dt;
      if (boss.x < box.w * 0.18) {
        boss.x = box.w * 0.18;
        boss.vx = Math.abs(boss.vx);
      }
      if (boss.x > box.w * 0.82) {
        boss.x = box.w * 0.82;
        boss.vx = -Math.abs(boss.vx);
      }
      if (boss.phase === "exposed") {
        if (boss.phaseElapsed > REAPER_EXPOSED_SEC) {
          boss.phase = "reforming";
          boss.phaseElapsed = 0;
          boss.shieldHp = REAPER_SHIELD_HP;
        }
      } else if (boss.phase === "reforming") {
        if (boss.phaseElapsed > REAPER_REFORM_SEC) {
          boss.phase = "shielded";
          boss.phaseElapsed = 0;
        }
      }
      // Advance soap-scum / mold-spore skaters that may still be on
      // the field from the shelf climb (we keep them around through
      // the fight for extra pressure).
      for (const g of germsRef.current) {
        g.age += dt;
        g.x += g.vx * dt;
      }
      germsRef.current = germsRef.current.filter(
        (g) => g.x > -30 && g.x < box.w + 30,
      );
      return;
    }

    // Lord Influenza (L12) — slow, lumbering swamp king that drifts
    // across the top of the screen. His shell is impervious during
    // normal play; the writer ONLY damages him by triggering a
    // NAPTIME RUSH, which auto-targets his eyes. We handle that in
    // the Rush branch of runTick; here we just drift + sneeze a
    // Sneeze Cloud every FLU_CLOUD_SPAWN_EVERY seconds and re-light
    // any dim eye once its relightIn counter reaches zero.
    if (kind === "lord-influenza") {
      boss.x += boss.vx * dt;
      if (boss.x < box.w * 0.22) {
        boss.x = box.w * 0.22;
        boss.vx = Math.abs(boss.vx);
      }
      if (boss.x > box.w * 0.78) {
        boss.x = box.w * 0.78;
        boss.vx = -Math.abs(boss.vx);
      }
      // Re-light dim eyes as their timers expire.
      if (boss.fluEyes) {
        boss.fluEyes = boss.fluEyes.map((e) =>
          e.lit
            ? e
            : {
                lit: e.relightIn - dt <= 0,
                relightIn: Math.max(0, e.relightIn - dt),
              },
        );
      }
      // Fire a Sneeze Cloud from the boss's mouth roughly every
      // FLU_CLOUD_SPAWN_EVERY seconds. The cloud shares the normal
      // sneeze-cloud dodge behaviour so writers can clip them with
      // a well-aimed bash while weaving in a Rush. baseY sits on
      // the bash line (0.78 of the arena) — the dodge helper
      // handles the drift from there.
      boss.fluCloudTimer = (boss.fluCloudTimer ?? FLU_CLOUD_SPAWN_EVERY) - dt;
      if (boss.fluCloudTimer <= 0) {
        boss.fluCloudTimer = FLU_CLOUD_SPAWN_EVERY;
        // Fire the cloud AWAY from the baby's spot (centre) when
        // the boss is off-centre. This stops the slow-player
        // death-spiral where a cloud spawning 60px from the boss
        // centre still clipped the baby as the 0.4s grace window
        // expired (iteration 83 finding). When the boss is very
        // near centre we fall back to a random side so the writer
        // isn't always seeing symmetrical patterns.
        const babyX = box.w / 2;
        const offsetFromCenter = boss.x - babyX;
        const side: -1 | 1 =
          Math.abs(offsetFromCenter) > 24
            ? offsetFromCenter > 0
              ? 1
              : -1
            : Math.random() < 0.5
              ? -1
              : 1;
        germsRef.current.push({
          id: nextGermIdRef.current++,
          x: boss.x + side * 60,
          y: box.h * 0.78,
          vx: side * box.w * SNEEZE_CLOUD_SPEED,
          tier: 0,
          kind: "sneeze-cloud",
          hp: 1,
          maxHp: 1,
          age: 0,
          baseY: box.h * 0.78,
        });
        bbgSfx.play("squeak");
      }
      // Advance clouds through the shared helper — gives them the
      // same bob + dodge they have on L11, so the Rush meter is
      // actually reachable while fighting the boss.
      const stateForDodge = stateRef.current;
      // Homing sneeze — fires every FLU_HOMING_EVERY seconds. The
      // cloud spawns from the side closer to the boss edge (so the
      // writer sees it crossing the arena toward the baby) and
      // flies at half speed. The 0.5s sneeze-grace still applies,
      // so even a direct spawn can't kill on frame 1; writers can
      // still clip it for +2 Rush charge like any other cloud.
      boss.fluHomingTimer = (boss.fluHomingTimer ?? FLU_HOMING_EVERY) - dt;
      if (boss.fluHomingTimer <= 0) {
        boss.fluHomingTimer = FLU_HOMING_EVERY;
        const babyX = box.w / 2;
        // Spawn to the side OPPOSITE the boss (so the inward
        // sweep covers the whole arena) and head toward centre.
        const fromLeft = boss.x >= babyX;
        const spawnX = fromLeft ? box.w * 0.08 : box.w * 0.92;
        const toward = babyX > spawnX ? 1 : -1;
        germsRef.current.push({
          id: nextGermIdRef.current++,
          x: spawnX,
          y: box.h * 0.78,
          vx: toward * box.w * SNEEZE_CLOUD_SPEED * FLU_HOMING_SPEED_FACTOR,
          tier: 1, // tier=1 doubles as our "this is a homing sneeze" flag;
                   // the GermGlyph reads it to paint the cloud red
          kind: "sneeze-cloud",
          hp: 1,
          maxHp: 1,
          age: 0,
          baseY: box.h * 0.78,
        });
        setBrief("HOMING SNEEZE · dodge or clip!");
        setTimeout(() => setBrief(null), 1400);
        bbgSfx.play("squeak");
      }
      for (const g of germsRef.current) {
        g.age += dt;
        g.x += g.vx * dt;
        if (g.kind === "sneeze-cloud" && stateForDodge) {
          stepSneezeCloud(g, dt, stateForDodge);
        }
      }
      germsRef.current = germsRef.current.filter(
        (g) => g.x > -40 && g.x < box.w + 40,
      );
      return;
    }

    // Future bosses — fall back to the Dust Bunny King's cycle until
    // their own phases are authored.
    if (boss.phase === "roaming") {
      boss.x += boss.vx * dt;
      if (boss.x < box.w * 0.15) {
        boss.x = box.w * 0.15;
        boss.vx = Math.abs(boss.vx);
      }
      if (boss.x > box.w * 0.85) {
        boss.x = box.w * 0.85;
        boss.vx = -Math.abs(boss.vx);
      }
      if (boss.phaseElapsed > 3.5) {
        boss.phase = "inhaling";
        boss.phaseElapsed = 0;
      }
    } else if (boss.phaseElapsed > BOSS_INHALE_SEC) {
      boss.phase = "roaming";
      boss.phaseElapsed = 0;
    }
  };

  const takeSneeze = () => {
    livesRef.current -= 1;
    comboRef.current = 1;
    invulnUntilRef.current = levelElapsedRef.current + SNEEZE_INVULN_SEC;
    beeps.play("alert");
    if (livesRef.current <= 0) {
      void endRun("You caught a cold. Blow nose, try again.");
    }
  };

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setBox({
      w: Math.max(0, Math.floor(width)),
      h: Math.max(0, Math.floor(height)),
    });
  };

  const s = stateRef.current;
  const crosshairX = s ? box.w * ((s.bank + 1) / 2) : box.w / 2;
  const level = levelRef.current;
  const spec = bbgLevel(level);
  const combo = comboRef.current;
  const bossSpec = bossRef.current;

  return (
    <View style={styles.wrap} onLayout={onLayout}>
      {box.w > 0 && box.h > 0 ? (
        <Svg
          width={box.w}
          height={box.h}
          viewBox={`0 0 ${box.w} ${box.h}`}
        >
          <Defs>
            <LinearGradient id="bbg-sky" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={spec.paperTop} stopOpacity={1} />
              <Stop offset="1" stopColor={spec.paperBottom} stopOpacity={1} />
            </LinearGradient>
          </Defs>
          <Rect
            x={0}
            y={0}
            width={box.w}
            height={box.h}
            fill="url(#bbg-sky)"
          />

          {/* Crib tiers for L2 */}
          {level === 2 ? (
            <G>
              {[0.78, 0.58, 0.38].map((ry, i) => (
                <Rect
                  key={`tier-${i}`}
                  x={0}
                  y={box.h * ry + 10}
                  width={box.w}
                  height={3}
                  fill={spec.accent}
                  opacity={0.35}
                />
              ))}
            </G>
          ) : null}

          {/* Toy blocks on the floor (decor) — non-boss, non-backyard */}
          {!spec.boss && spec.zone !== "backyard" ? (
            <G opacity={0.65}>
              {Array.from({ length: 5 }).map((_, i) => {
                const x = (box.w * (i + 0.5)) / 5;
                return (
                  <Rect
                    key={`block-${i}`}
                    x={x - 10}
                    y={box.h * 0.9}
                    width={20}
                    height={16}
                    rx={2}
                    fill={TOY_BLOCK_COLORS[i % TOY_BLOCK_COLORS.length]}
                    stroke="#1F2937"
                    strokeWidth={1}
                  />
                );
              })}
            </G>
          ) : null}

          {/* Backyard (L10+) — sandcastle mounds along the floor.
               Width shrinks and the flag droops as the mound takes
               damage; when hp hits 0 the mound disappears. */}
          {spec.zone === "backyard" && level === 10 && sandMoundsRef.current.length > 0 ? (
            <G>
              {sandMoundsRef.current.map((m) => {
                const ratio = m.hp / 3;
                const w = m.baseWidth * (0.4 + 0.6 * ratio);
                const topY = box.h * 0.9 - 22 * ratio;
                const baseY = box.h * 0.95;
                const flagTipY = topY - 10 * ratio;
                return (
                  <G key={`mound-${m.id}`}>
                    <Path
                      d={`M${m.x - w / 2} ${baseY} Q${m.x} ${topY} ${m.x + w / 2} ${baseY} Z`}
                      fill="#FDE68A"
                      stroke="#B45309"
                      strokeWidth={1.4}
                      opacity={0.95}
                    />
                    {/* sand texture dots */}
                    <Circle cx={m.x - w * 0.18} cy={baseY - 6} r={1.4} fill="#B45309" opacity={0.6} />
                    <Circle cx={m.x + w * 0.1} cy={baseY - 4} r={1.2} fill="#B45309" opacity={0.6} />
                    {/* Flag (only on undamaged mound) */}
                    {m.hp >= 3 ? (
                      <G>
                        <Path
                          d={`M${m.x} ${topY} L${m.x} ${flagTipY - 10}`}
                          stroke="#78350F"
                          strokeWidth={1.4}
                        />
                        <Path
                          d={`M${m.x} ${flagTipY - 10} L${m.x + 8} ${flagTipY - 6} L${m.x} ${flagTipY - 2} Z`}
                          fill="#EF4444"
                          stroke="#7F1D1D"
                          strokeWidth={1}
                        />
                      </G>
                    ) : null}
                  </G>
                );
              })}
            </G>
          ) : null}

          {/* L11 Patio Jungle — garden chairs, a picnic table and a
               coiled hose in the mid-field as climb-reference props.
               Pure decor; collision/scoring stay on the floor line so
               writers don't have to learn new aim mechanics mid-run. */}
          {spec.zone === "backyard" && level === 11 ? (
            <G>
              {/* Coiled garden hose — left corner */}
              <G opacity={0.85}>
                {[0, 1, 2].map((i) => (
                  <Circle
                    key={`hose-${i}`}
                    cx={box.w * 0.08}
                    cy={box.h * 0.9 - i * 6}
                    r={18 - i * 4}
                    fill="none"
                    stroke="#0EA5E9"
                    strokeWidth={4}
                  />
                ))}
              </G>
              {/* Picnic table — centre of the floor */}
              <G>
                <Rect
                  x={box.w * 0.34}
                  y={box.h * 0.8}
                  width={box.w * 0.32}
                  height={10}
                  fill="#B45309"
                  stroke="#78350F"
                  strokeWidth={1.4}
                  rx={2}
                />
                {/* Table legs */}
                <Rect x={box.w * 0.35} y={box.h * 0.8 + 10} width={5} height={28} fill="#78350F" />
                <Rect
                  x={box.w * 0.34 + box.w * 0.32 - 10}
                  y={box.h * 0.8 + 10}
                  width={5}
                  height={28}
                  fill="#78350F"
                />
                {/* Jug + apple centrepiece */}
                <Rect
                  x={box.w * 0.44}
                  y={box.h * 0.78}
                  width={10}
                  height={14}
                  rx={2}
                  fill="#F8FAFC"
                  stroke="#92400E"
                  strokeWidth={1}
                />
                <Circle
                  cx={box.w * 0.54}
                  cy={box.h * 0.79}
                  r={5}
                  fill="#EF4444"
                  stroke="#7F1D1D"
                  strokeWidth={1}
                />
              </G>
              {/* Garden chair — right side */}
              <G>
                <Rect
                  x={box.w * 0.82}
                  y={box.h * 0.75}
                  width={box.w * 0.12}
                  height={8}
                  fill="#64748B"
                  stroke="#1F2937"
                  strokeWidth={1.2}
                />
                <Rect
                  x={box.w * 0.82}
                  y={box.h * 0.60}
                  width={6}
                  height={box.h * 0.2}
                  fill="#64748B"
                  stroke="#1F2937"
                  strokeWidth={1.2}
                />
                <Rect x={box.w * 0.83} y={box.h * 0.83} width={4} height={18} fill="#1F2937" />
                <Rect
                  x={box.w * 0.82 + box.w * 0.12 - 8}
                  y={box.h * 0.83}
                  width={4}
                  height={18}
                  fill="#1F2937"
                />
              </G>
              {/* Grass tufts along the base so the patio reads as
                  outdoors rather than a shallow interior shot. */}
              <G opacity={0.9}>
                {Array.from({ length: 8 }).map((_, i) => {
                  const gx = (box.w * (i + 0.5)) / 8;
                  return (
                    <Path
                      key={`grass-${i}`}
                      d={`M${gx - 4} ${box.h * 0.96} L${gx} ${box.h * 0.92} L${gx + 4} ${box.h * 0.96}`}
                      stroke="#15803D"
                      strokeWidth={1.4}
                      fill="none"
                    />
                  );
                })}
              </G>
            </G>
          ) : null}

          {/* Transient shockwave bursts (Naptime Rush + milestones) */}
          {shockwavesRef.current.map((sw) => {
            const r = sw.age * SHOCKWAVE_MAX_RADIUS;
            const op = 0.8 * (1 - sw.age);
            return (
              <G key={`sw-${sw.id}`}>
                <Circle
                  cx={sw.x}
                  cy={sw.y}
                  r={r}
                  fill="none"
                  stroke={sw.color}
                  strokeWidth={3}
                  opacity={op}
                />
                <Circle
                  cx={sw.x}
                  cy={sw.y}
                  r={r * 0.55}
                  fill={sw.color}
                  opacity={op * 0.25}
                />
              </G>
            );
          })}

          {/* Germs */}
          {germsRef.current.map((g) => (
            <GermGlyph key={`g-${g.id}`} g={g} />
          ))}

          {/* Boss (L3+) */}
          {spec.boss && bossSpec ? (
            spec.boss === "sir-spills" ? (
              <G>
                {/* Gelatinous puddle body */}
                <Path
                  d={`M${bossSpec.x - 56} ${box.h * 0.36} Q${bossSpec.x - 60} ${box.h * 0.18} ${bossSpec.x - 10} ${box.h * 0.20} Q${bossSpec.x + 10} ${box.h * 0.14} ${bossSpec.x + 46} ${box.h * 0.22} Q${bossSpec.x + 64} ${box.h * 0.32} ${bossSpec.x + 48} ${box.h * 0.40} Q${bossSpec.x + 10} ${box.h * 0.46} ${bossSpec.x - 20} ${box.h * 0.44} Q${bossSpec.x - 54} ${box.h * 0.42} ${bossSpec.x - 56} ${box.h * 0.36} Z`}
                  fill="#FDE68A"
                  stroke="#92400E"
                  strokeWidth={2}
                  opacity={0.95}
                />
                {/* Sticky-jam swirl */}
                <Path
                  d={`M${bossSpec.x - 20} ${box.h * 0.30} Q${bossSpec.x} ${box.h * 0.26} ${bossSpec.x + 24} ${box.h * 0.32} Q${bossSpec.x + 10} ${box.h * 0.38} ${bossSpec.x - 10} ${box.h * 0.36} Z`}
                  fill="#F87171"
                  opacity={0.7}
                />
                {/* Eyes */}
                <Circle cx={bossSpec.x - 10} cy={box.h * 0.28} r={5} fill="#0F172A" />
                <Circle cx={bossSpec.x + 10} cy={box.h * 0.28} r={5} fill="#0F172A" />
                <Circle cx={bossSpec.x - 10} cy={box.h * 0.27} r={1.5} fill="#F8FAFC" />
                <Circle cx={bossSpec.x + 10} cy={box.h * 0.27} r={1.5} fill="#F8FAFC" />
                {/* Mouth */}
                <Path
                  d={`M${bossSpec.x - 10} ${box.h * 0.36} Q${bossSpec.x} ${box.h * 0.40} ${bossSpec.x + 10} ${box.h * 0.36}`}
                  stroke="#0F172A"
                  strokeWidth={1.8}
                  fill="none"
                />
                {/* HP pips */}
                {Array.from({ length: BOSS_HP_L6 }).map((_, i) => {
                  // Clamp the pip row's left edge so when the boss
                  // drifts to the far right, the trailing pips
                  // don't slide behind the x5-trophy chip. 16px
                  // minimum on the left, 56px min padding on the
                  // right.
                  const rowWidth = (BOSS_HP_L6 - 1) * 7;
                  const left = Math.max(
                    16,
                    Math.min(box.w - 56 - rowWidth, bossSpec.x - 52),
                  );
                  return (
                    <Circle
                      key={`hp-${i}`}
                      cx={left + i * 7}
                      cy={box.h * 0.18}
                      r={3}
                      fill={i < bossSpec.hp ? "#FBBF24" : "#4B5563"}
                    />
                  );
                })}
              </G>
            ) : spec.boss === "grime-reaper" ? (
              <G>
                {/* Soap-bubble shield (opacity drops as it cracks) */}
                {bossSpec.phase !== "exposed" ? (
                  <Circle
                    cx={bossSpec.x}
                    cy={box.h * 0.32}
                    r={54}
                    fill="#BAE6FD"
                    stroke="#0369A1"
                    strokeWidth={2.4}
                    opacity={0.35 + ((bossSpec.shieldHp ?? 0) / REAPER_SHIELD_HP) * 0.4}
                  />
                ) : null}
                {/* Sparkle/sheen on the bubble when shielded */}
                {bossSpec.phase === "shielded" ? (
                  <Circle
                    cx={bossSpec.x - 18}
                    cy={box.h * 0.26}
                    r={6}
                    fill="#F0F9FF"
                    opacity={0.85}
                  />
                ) : null}
                {/* Reaper body — hooded figure */}
                <Path
                  d={`M${bossSpec.x - 22} ${box.h * 0.46} Q${bossSpec.x - 26} ${box.h * 0.22} ${bossSpec.x} ${box.h * 0.20} Q${bossSpec.x + 26} ${box.h * 0.22} ${bossSpec.x + 22} ${box.h * 0.46} Z`}
                  fill="#1E293B"
                  stroke="#000"
                  strokeWidth={1.5}
                />
                {/* Crown — glows gold when exposed */}
                <Path
                  d={`M${bossSpec.x - 16} ${box.h * 0.22} L${bossSpec.x - 10} ${box.h * 0.16} L${bossSpec.x - 4} ${box.h * 0.20} L${bossSpec.x} ${box.h * 0.14} L${bossSpec.x + 4} ${box.h * 0.20} L${bossSpec.x + 10} ${box.h * 0.16} L${bossSpec.x + 16} ${box.h * 0.22} Z`}
                  fill={bossSpec.phase === "exposed" ? "#FDE68A" : "#64748B"}
                  stroke={bossSpec.phase === "exposed" ? "#B45309" : "#334155"}
                  strokeWidth={1.8}
                />
                {/* Eyes */}
                <Circle cx={bossSpec.x - 7} cy={box.h * 0.30} r={3} fill="#F0ABFC" />
                <Circle cx={bossSpec.x + 7} cy={box.h * 0.30} r={3} fill="#F0ABFC" />
                {/* HP pips */}
                {Array.from({ length: BOSS_HP_L9 }).map((_, i) => (
                  <Circle
                    key={`hp-${i}`}
                    cx={bossSpec.x - 54 + i * 12}
                    cy={box.h * 0.08}
                    r={4}
                    fill={i < bossSpec.hp ? "#FBBF24" : "#4B5563"}
                  />
                ))}
                {/* Shield-crack pips (only while not exposed) */}
                {bossSpec.phase !== "exposed" ? (
                  <G>
                    {Array.from({ length: REAPER_SHIELD_HP }).map((_, i) => (
                      <Rect
                        key={`sh-${i}`}
                        x={bossSpec.x - 18 + i * 12}
                        y={box.h * 0.50}
                        width={8}
                        height={4}
                        rx={1}
                        fill={i < (bossSpec.shieldHp ?? 0) ? "#BAE6FD" : "#334155"}
                        stroke="#0369A1"
                        strokeWidth={0.8}
                      />
                    ))}
                  </G>
                ) : null}
              </G>
            ) : spec.boss === "lord-influenza" ? (
              <G>
                {/* Swamp pool at the boss's feet */}
                <Path
                  d={`M${bossSpec.x - 70} ${box.h * 0.50} Q${bossSpec.x} ${box.h * 0.46} ${bossSpec.x + 70} ${box.h * 0.50} Q${bossSpec.x + 60} ${box.h * 0.56} ${bossSpec.x} ${box.h * 0.55} Q${bossSpec.x - 60} ${box.h * 0.56} ${bossSpec.x - 70} ${box.h * 0.50} Z`}
                  fill="#064E3B"
                  opacity={0.6}
                />
                {/* Armoured shell — a bumpy mound covering the body */}
                <Path
                  d={`M${bossSpec.x - 56} ${box.h * 0.48} Q${bossSpec.x - 60} ${box.h * 0.20} ${bossSpec.x} ${box.h * 0.16} Q${bossSpec.x + 60} ${box.h * 0.20} ${bossSpec.x + 56} ${box.h * 0.48} Z`}
                  fill="#15803D"
                  stroke="#064E3B"
                  strokeWidth={2.4}
                />
                {/* Shell bumps */}
                {[-30, -10, 10, 30].map((dx, i) => (
                  <Circle
                    key={`bump-${i}`}
                    cx={bossSpec.x + dx}
                    cy={box.h * 0.22 + (i % 2 ? 4 : 0)}
                    r={5}
                    fill="#166534"
                    opacity={0.85}
                  />
                ))}
                {/* Crown — turns gold while shell is intact, cracked
                     amber when half-dead, muddy-red when near KO. */}
                <Path
                  d={`M${bossSpec.x - 22} ${box.h * 0.20} L${bossSpec.x - 14} ${box.h * 0.12} L${bossSpec.x - 4} ${box.h * 0.16} L${bossSpec.x} ${box.h * 0.10} L${bossSpec.x + 4} ${box.h * 0.16} L${bossSpec.x + 14} ${box.h * 0.12} L${bossSpec.x + 22} ${box.h * 0.20} Z`}
                  fill={fluCrownColor(bossSpec.hp)}
                  stroke="#78350F"
                  strokeWidth={1.8}
                />
                {/* Four eyes — each lit (red) or dim (grey). The row
                     sits just under the crown. */}
                {(bossSpec.fluEyes ?? []).map((eye, i) => {
                  const ex =
                    bossSpec.x + (i - (FLU_EYES - 1) / 2) * 16;
                  const ey = box.h * 0.28;
                  return (
                    <G key={`flu-eye-${i}`}>
                      <Circle
                        cx={ex}
                        cy={ey}
                        r={5}
                        fill={eye.lit ? "#FDE68A" : "#1F2937"}
                        stroke="#064E3B"
                        strokeWidth={1.3}
                      />
                      <Circle
                        cx={ex}
                        cy={ey}
                        r={2}
                        fill={eye.lit ? "#B91C1C" : "#4B5563"}
                      />
                      {eye.lit ? (
                        <Circle cx={ex - 1} cy={ey - 1} r={0.8} fill="#FFFFFF" />
                      ) : null}
                    </G>
                  );
                })}
                {/* Mouth (sneeze source) */}
                <Path
                  d={`M${bossSpec.x - 12} ${box.h * 0.38} Q${bossSpec.x} ${box.h * 0.44} ${bossSpec.x + 12} ${box.h * 0.38}`}
                  stroke="#064E3B"
                  strokeWidth={2}
                  fill="none"
                />
                {/* Two little tusks */}
                <Path
                  d={`M${bossSpec.x - 6} ${box.h * 0.40} L${bossSpec.x - 8} ${box.h * 0.44}`}
                  stroke="#F8FAFC"
                  strokeWidth={2}
                />
                <Path
                  d={`M${bossSpec.x + 6} ${box.h * 0.40} L${bossSpec.x + 8} ${box.h * 0.44}`}
                  stroke="#F8FAFC"
                  strokeWidth={2}
                />
                {/* HP pips — row sits at y=0.18h (matching L6) so
                     it fully clears the HUD chips at the top of
                     the arena, and clamps horizontally so the
                     trailing pips never slide behind the x-trophy
                     chip on the right edge when the boss drifts. */}
                {Array.from({ length: BOSS_HP_L12 }).map((_, i) => {
                  const rowWidth = (BOSS_HP_L12 - 1) * 12;
                  const left = Math.max(
                    16,
                    Math.min(box.w - 56 - rowWidth, bossSpec.x - 66),
                  );
                  return (
                    <Circle
                      key={`hp-${i}`}
                      cx={left + i * 12}
                      cy={box.h * 0.18}
                      r={4}
                      fill={i < bossSpec.hp ? "#FBBF24" : "#4B5563"}
                      stroke="#1E1B4B"
                      strokeWidth={1.5}
                    />
                  );
                })}
                {/* Shell-shatter hint — thin ring pulsing out when
                     the writer is close to a full Rush meter so
                     the shatter mechanic reads for first-timers. */}
                {!rushActiveRef.current &&
                rushChargeRef.current >= RUSH_CHARGE_FULL * 0.9 ? (
                  <Circle
                    cx={bossSpec.x}
                    cy={box.h * 0.30}
                    r={60}
                    fill="none"
                    stroke="#F472B6"
                    strokeWidth={2}
                    opacity={0.6}
                  />
                ) : null}
              </G>
            ) : (
              /* Dust Bunny King (L3) — fluffy grey blob with eyes
                 and a pink inhale-glow nose. */
              <G>
                <Circle
                  cx={bossSpec.x}
                  cy={box.h * 0.32}
                  r={44}
                  fill="#9CA3AF"
                  opacity={0.85}
                />
                <Circle
                  cx={bossSpec.x}
                  cy={box.h * 0.32}
                  r={36}
                  fill="#D1D5DB"
                  opacity={0.7}
                />
                {/* Eyes */}
                <Circle cx={bossSpec.x - 12} cy={box.h * 0.30} r={5} fill="#0F172A" />
                <Circle cx={bossSpec.x + 12} cy={box.h * 0.30} r={5} fill="#0F172A" />
                {/* Nose — glows pink when inhaling (vulnerable) */}
                <Circle
                  cx={bossSpec.x}
                  cy={box.h * 0.34}
                  r={bossSpec.phase === "inhaling" ? 10 : 6}
                  fill={bossSpec.phase === "inhaling" ? "#F472B6" : "#FB7185"}
                  opacity={bossSpec.phase === "inhaling" ? 1 : 0.8}
                />
                {/* HP pips */}
                {Array.from({ length: BOSS_HP_L3 }).map((_, i) => (
                  <Circle
                    key={`hp-${i}`}
                    cx={bossSpec.x - 44 + i * 8}
                    cy={box.h * 0.22}
                    r={3}
                    fill={i < bossSpec.hp ? "#FBBF24" : "#4B5563"}
                  />
                ))}
              </G>
            )
          ) : null}

          {/* Toddler at floor centre */}
          <G>
            <Circle cx={box.w / 2} cy={box.h * 0.82} r={18} fill="#FDE68A" stroke="#92400E" strokeWidth={2} />
            {/* Rattle */}
            <Path
              d={`M${box.w / 2 + 14} ${box.h * 0.78} L${box.w / 2 + 28} ${box.h * 0.72}`}
              stroke="#92400E"
              strokeWidth={3}
            />
            <Circle
              cx={box.w / 2 + 32}
              cy={box.h * 0.70}
              r={9}
              fill="#F472B6"
              stroke="#9D174D"
              strokeWidth={1.5}
            />
          </G>

          {/* Crosshair */}
          <G>
            <Circle
              cx={crosshairX}
              cy={box.h * 0.82}
              r={BASH_RADIUS - 6}
              fill="none"
              stroke="#111827"
              strokeWidth={2}
              opacity={bashReadyRef.current && bashCooldownRef.current <= 0 ? 0.9 : 0.35}
            />
            <Circle
              cx={crosshairX}
              cy={box.h * 0.82}
              r={3}
              fill="#111827"
            />
          </G>
        </Svg>
      ) : null}

      {/* HUD overlay */}
      <View style={styles.hud} pointerEvents="none">
        <View style={styles.hudChip}>
          <Text style={styles.hudLabel}>
            L{level}/{BBG_LEVELS.filter((lv) => !lv.locked).length}
          </Text>
          <Text style={styles.hudValue}>{spec.name.toUpperCase()}</Text>
        </View>
        <View style={[styles.hudChip, styles.hudCombo]}>
          <Text style={styles.hudLabel}>COMBO</Text>
          <Text style={styles.hudValue}>x{combo}</Text>
        </View>
        {!spec.boss ? (
          <View style={styles.hudChip}>
            <Text style={styles.hudLabel}>GERMS</Text>
            <Text style={styles.hudValue}>
              {germsThisLevelRef.current}/{spec.germTarget}
            </Text>
          </View>
        ) : null}
      </View>

      {/* Combo milestone pips — light up at x5 / x8 / x10 */}
      <View style={styles.pips} pointerEvents="none">
        {MILESTONES.map((m) => {
          const hit = milestonesHitRef.current.has(m.key);
          return (
            <View
              key={m.key}
              style={[
                styles.pipBox,
                hit ? { borderColor: m.color, backgroundColor: m.color } : null,
              ]}
            >
              <Text
                style={[
                  styles.pipEmoji,
                  hit ? styles.pipEmojiOn : null,
                ]}
              >
                {m.emoji}
              </Text>
              <Text
                style={[
                  styles.pipThresh,
                  hit ? { color: "#0F172A" } : null,
                ]}
              >
                x{m.threshold}
              </Text>
            </View>
          );
        })}
      </View>

      {/* Naptime Rush meter — left edge, grows gold as it fills */}
      <View style={styles.rushMeter} pointerEvents="none">
        <View
          style={[
            styles.rushFill,
            {
              height: `${Math.round(
                (rushChargeRef.current / RUSH_CHARGE_FULL) * 100,
              )}%`,
              backgroundColor: rushActiveRef.current
                ? "#F472B6"
                : rushChargeRef.current >= RUSH_CHARGE_FULL
                ? "#FBBF24"
                : "#A78BFA",
            },
          ]}
        />
        <Text style={styles.rushLabel}>
          {rushActiveRef.current ? "NAP" : "💤"}
        </Text>
      </View>

      {/* Imminent-nap glow pulse — only when ≥75% charged and we're
          not already in a Rush. Pure cosmetic hint for the writer. */}
      {!rushActiveRef.current &&
      rushChargeRef.current >= RUSH_CHARGE_FULL * 0.75 ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.rushPulse,
            {
              opacity: rushPulse.interpolate({
                inputRange: [0, 1],
                outputRange: [0.25, 0.85],
              }),
              transform: [
                {
                  scale: rushPulse.interpolate({
                    inputRange: [0, 1],
                    outputRange: [1, 1.18],
                  }),
                },
              ],
            },
          ]}
        />
      ) : null}

      {/* Brief banner */}
      {brief ? (
        <View style={styles.brief} pointerEvents="none">
          <Text style={styles.briefText}>{brief}</Text>
        </View>
      ) : null}

      {/* Debug-next long-press — jumps to the next playable level
          (bypassing the Toybox Shop) so QA can reach L10/L11/L12
          quickly. DEV-only via __DEV__, so production builds ship
          without this pill. Hidden during the game-over card and
          when the writer has run out of ladder. */}
      {__DEV__ && !gameOverReason && level < BBG_LEVELS.length ? (
        <Pressable
          style={styles.debugJump}
          onLongPress={() => {
            // Mimic what continueFromShop does but without the
            // between-level shop.
            const prev = level;
            const next = prev + 1;
            const nextSpec = BBG_LEVELS[next - 1];
            if (!nextSpec || nextSpec.locked) return;
            levelRef.current = next;
            levelElapsedRef.current = 0;
            germsThisLevelRef.current = 0;
            germsRef.current = [];
            germSpawnTimerRef.current = 0;
            bossRef.current = null;
            toddlerTierRef.current = 0;
            sandMoundsRef.current =
              next === 10
                ? Array.from({ length: 4 }).map((_, i) => ({
                    id: i + 1,
                    x: box.w * (0.14 + i * 0.24),
                    baseWidth: 60 + Math.random() * 20,
                    hp: 3,
                  }))
                : [];
            mgcRef.current.setLevel(next);
            setBrief(bbgLevel(next).intro);
            setTimeout(() => setBrief(null), 2000);
            levelScoreStartRef.current.set(next, scoreRef.current);
          }}
          delayLongPress={600}
          hitSlop={8}
          testID="bbg-debug-next"
        >
          <Text style={styles.debugJumpText}>
            DBG ▸ L{Math.min(BBG_LEVELS.length, level + 1)}
          </Text>
        </Pressable>
      ) : null}

      {rooms ? null : <BBGGameOverCard
        reason={gameOverReason}
        recap={recap}
        fallbackLevel={level}
        fallbackLevelName={spec.name}
        fallbackScore={Math.round(scoreRef.current)}
        viewportH={box.h}
        onReplay={resetRun}
        onExit={() => {
          if (router.canGoBack()) go(() => router.back());
          else go(() => router.replace("/salihub/bonus" as any));
        }}
      />}

      {briefingPending ? (
        <ThrottleFloorBrief
          slug="bonus"
          accent="#7C3AED"
          vehicle="rattle"
          cta="BASH"
          onReady={() => {
            briefingPendingRef.current = false;
            setBriefingPending(false);
          }}
        />
      ) : null}

      <ToyboxShop
        visible={shopOpen}
        score={Math.max(0, Math.round(scoreRef.current))}
        levelJustCleared={shopPendingLevelRef.current ?? level}
        upgrades={upgradesRef.current}
        onBuy={buyUpgrade}
        onContinue={continueFromShop}
      />
    </View>
  );
}

// ----------------------------------------------------------------- //
// Per-germ glyph                                                    //
// ----------------------------------------------------------------- //

function GermGlyph({ g }: { g: Germ }) {
  if (g.kind === "dust-mite") {
    return (
      <G>
        <Circle cx={g.x} cy={g.y} r={14} fill="#A3A3A3" stroke="#525252" strokeWidth={1.5} />
        <Circle cx={g.x - 4} cy={g.y - 4} r={2} fill="#0F172A" />
        <Circle cx={g.x + 4} cy={g.y - 4} r={2} fill="#0F172A" />
        {/* legs */}
        {[-8, -3, 3, 8].map((dx, i) => (
          <Path
            key={`leg-${i}`}
            d={`M${g.x + dx} ${g.y + 10} L${g.x + dx + (i % 2 ? 4 : -4)} ${g.y + 15}`}
            stroke="#525252"
            strokeWidth={1.5}
          />
        ))}
      </G>
    );
  }
  if (g.kind === "drool-blob") {
    return (
      <G>
        <Path
          d={`M${g.x - 14} ${g.y} Q${g.x} ${g.y - 20} ${g.x + 14} ${g.y} Q${g.x} ${g.y + 16} ${g.x - 14} ${g.y} Z`}
          fill="#BEF264"
          stroke="#365314"
          strokeWidth={1.5}
        />
        <Circle cx={g.x - 4} cy={g.y - 4} r={2} fill="#0F172A" />
        <Circle cx={g.x + 4} cy={g.y - 4} r={2} fill="#0F172A" />
      </G>
    );
  }
  if (g.kind === "crumb-creep") {
    // Bouncy cheerio/cracker chunk with two angry eyes. "Healing"
    // crumbs (healTimer >= SPILLS_HEAL_AFTER) glow red so the writer
    // knows to swat them before they fly home.
    const glow = (g.healTimer ?? 0) >= SPILLS_HEAL_AFTER;
    return (
      <G>
        <Path
          d={`M${g.x - 12} ${g.y - 2} Q${g.x - 10} ${g.y - 12} ${g.x} ${g.y - 10} Q${g.x + 10} ${g.y - 12} ${g.x + 12} ${g.y - 2} L${g.x + 10} ${g.y + 8} L${g.x - 10} ${g.y + 8} Z`}
          fill={glow ? "#F97316" : "#FBBF24"}
          stroke={glow ? "#9A3412" : "#92400E"}
          strokeWidth={1.5}
        />
        <Circle cx={g.x - 4} cy={g.y - 3} r={1.8} fill="#0F172A" />
        <Circle cx={g.x + 4} cy={g.y - 3} r={1.8} fill="#0F172A" />
        <Path
          d={`M${g.x - 3} ${g.y + 3} Q${g.x} ${g.y + 6} ${g.x + 3} ${g.y + 3}`}
          stroke="#0F172A"
          strokeWidth={1.2}
          fill="none"
        />
      </G>
    );
  }
  if (g.kind === "spill-slime") {
    return (
      <G>
        <Path
          d={`M${g.x - 18} ${g.y + 4} Q${g.x - 20} ${g.y - 14} ${g.x} ${g.y - 12} Q${g.x + 20} ${g.y - 14} ${g.x + 18} ${g.y + 4} Q${g.x + 10} ${g.y + 14} ${g.x} ${g.y + 10} Q${g.x - 10} ${g.y + 14} ${g.x - 18} ${g.y + 4} Z`}
          fill="#86EFAC"
          stroke="#166534"
          strokeWidth={1.8}
        />
        <Circle cx={g.x - 6} cy={g.y - 3} r={2} fill="#0F172A" />
        <Circle cx={g.x + 6} cy={g.y - 3} r={2} fill="#0F172A" />
        {/* drip */}
        <Circle cx={g.x + 12} cy={g.y + 12} r={2} fill="#86EFAC" stroke="#166534" strokeWidth={1} />
      </G>
    );
  }
  if (g.kind === "spill-mini") {
    return (
      <G>
        <Circle cx={g.x} cy={g.y} r={7} fill="#BBF7D0" stroke="#166534" strokeWidth={1.4} />
        <Circle cx={g.x - 2} cy={g.y - 1} r={1.2} fill="#0F172A" />
        <Circle cx={g.x + 2} cy={g.y - 1} r={1.2} fill="#0F172A" />
      </G>
    );
  }
  if (g.kind === "soap-scum") {
    // Fast skater — long oval with speed lines trailing behind.
    return (
      <G>
        <Path
          d={`M${g.x - 16} ${g.y} Q${g.x - 10} ${g.y - 10} ${g.x} ${g.y - 8} Q${g.x + 14} ${g.y - 8} ${g.x + 16} ${g.y} Q${g.x + 10} ${g.y + 8} ${g.x} ${g.y + 10} Q${g.x - 10} ${g.y + 10} ${g.x - 16} ${g.y} Z`}
          fill="#E0E7FF"
          stroke="#3730A3"
          strokeWidth={1.5}
        />
        <Circle cx={g.x - 4} cy={g.y - 1} r={1.6} fill="#0F172A" />
        <Circle cx={g.x + 4} cy={g.y - 1} r={1.6} fill="#0F172A" />
        {/* Speed trail opposite travel direction */}
        <Path
          d={`M${g.x + (g.vx > 0 ? -22 : 22)} ${g.y - 3} L${g.x + (g.vx > 0 ? -16 : 16)} ${g.y - 3}`}
          stroke="#A5B4FC"
          strokeWidth={1.2}
          opacity={0.7}
        />
        <Path
          d={`M${g.x + (g.vx > 0 ? -22 : 22)} ${g.y + 3} L${g.x + (g.vx > 0 ? -16 : 16)} ${g.y + 3}`}
          stroke="#A5B4FC"
          strokeWidth={1.2}
          opacity={0.7}
        />
      </G>
    );
  }
  if (g.kind === "sneeze-cloud") {
    // A puffy cloud with a mean little face. Tilts in the direction
    // of its dodge dash so the writer *sees* it veer off at the
    // moment of evasion. Pale-green mucous tint — the kind of
    // cloud a toddler sneezes into a tissue. Lord Influenza's
    // HOMING clouds (tier=1) swap the tint to red so writers can
    // tell them apart at a glance.
    const dir = g.vx >= 0 ? 1 : -1;
    const dodging = (g.dodgeT ?? 0) > 0;
    const tilt = dodging ? 6 * (g.dodgeDir === -1 ? -1 : 1) : 0;
    const homing = g.tier === 1;
    const puffFill = homing ? "#FECACA" : "#D1FAE5";
    const puffStroke = homing ? "#991B1B" : "#065F46";
    const trailFill = homing ? "#FCA5A5" : "#A5B4FC";
    return (
      <G transform={`rotate(${tilt} ${g.x} ${g.y})`}>
        {/* Sneeze-droplet trail behind the cloud */}
        <Circle cx={g.x - 22 * dir} cy={g.y + 6} r={1.6} fill={trailFill} opacity={0.7} />
        <Circle cx={g.x - 28 * dir} cy={g.y - 4} r={1.2} fill={trailFill} opacity={0.6} />
        {/* Puff lobes */}
        <Circle cx={g.x - 10} cy={g.y + 2} r={10} fill={puffFill} stroke={puffStroke} strokeWidth={1.4} />
        <Circle cx={g.x + 2} cy={g.y - 6} r={12} fill={puffFill} stroke={puffStroke} strokeWidth={1.4} />
        <Circle cx={g.x + 12} cy={g.y + 2} r={10} fill={puffFill} stroke={puffStroke} strokeWidth={1.4} />
        {/* Mucus highlight */}
        <Circle cx={g.x + 4} cy={g.y - 8} r={3} fill="#FFFFFF" opacity={0.7} />
        {/* Eyes */}
        <Circle cx={g.x - 3} cy={g.y - 2} r={2} fill="#0F172A" />
        <Circle cx={g.x + 7} cy={g.y - 4} r={2} fill="#0F172A" />
        {/* Grumpy mouth */}
        <Path
          d={`M${g.x - 2} ${g.y + 6} Q${g.x + 2} ${g.y + 3} ${g.x + 6} ${g.y + 6}`}
          stroke="#0F172A"
          strokeWidth={1.4}
          fill="none"
        />
        {/* Homing marker — small crosshair ring above the cloud so
             writers connect the "HOMING SNEEZE" brief to the
             matching red cloud at a glance. */}
        {homing ? (
          <Circle
            cx={g.x}
            cy={g.y - 18}
            r={4}
            fill="none"
            stroke="#DC2626"
            strokeWidth={1.4}
          />
        ) : null}
      </G>
    );
  }
  if (g.kind === "mutant-flea") {
    // Chunky kidney-bean body, two bulging eyes + antennae. The
    // pose tilts opposite travel direction so the hop reads as a
    // leap. Red-tinged when it still has full HP, pale-amber after
    // the first clip so writers see the health change.
    const dir = g.vx >= 0 ? 1 : -1;
    const hurt = g.hp < g.maxHp;
    const skin = hurt ? "#FCA5A5" : "#DC2626";
    const stroke = hurt ? "#7F1D1D" : "#450A0A";
    return (
      <G>
        {/* Legs — angled back from body like a mid-jump cricket */}
        <Path
          d={`M${g.x - 6 * dir} ${g.y + 6} L${g.x - 14 * dir} ${g.y + 14}`}
          stroke="#450A0A"
          strokeWidth={1.8}
        />
        <Path
          d={`M${g.x + 4 * dir} ${g.y + 6} L${g.x + 12 * dir} ${g.y + 16}`}
          stroke="#450A0A"
          strokeWidth={1.8}
        />
        {/* Body (kidney bean) */}
        <Path
          d={`M${g.x - 14} ${g.y + 2} Q${g.x - 10} ${g.y - 14} ${g.x + 2} ${g.y - 10} Q${g.x + 16} ${g.y - 2} ${g.x + 10} ${g.y + 10} Q${g.x - 4} ${g.y + 14} ${g.x - 14} ${g.y + 2} Z`}
          fill={skin}
          stroke={stroke}
          strokeWidth={1.8}
        />
        {/* Antennae */}
        <Path
          d={`M${g.x - 4} ${g.y - 10} L${g.x - 8} ${g.y - 18}`}
          stroke={stroke}
          strokeWidth={1.4}
        />
        <Path
          d={`M${g.x + 4} ${g.y - 10} L${g.x + 8} ${g.y - 18}`}
          stroke={stroke}
          strokeWidth={1.4}
        />
        <Circle cx={g.x - 8} cy={g.y - 18} r={1.5} fill={stroke} />
        <Circle cx={g.x + 8} cy={g.y - 18} r={1.5} fill={stroke} />
        {/* Eyes (bulging, white) */}
        <Circle cx={g.x - 4} cy={g.y - 4} r={2.6} fill="#F8FAFC" stroke={stroke} strokeWidth={1} />
        <Circle cx={g.x + 4} cy={g.y - 4} r={2.6} fill="#F8FAFC" stroke={stroke} strokeWidth={1} />
        <Circle cx={g.x - 4} cy={g.y - 3.5} r={1} fill="#0F172A" />
        <Circle cx={g.x + 4} cy={g.y - 3.5} r={1} fill="#0F172A" />
        {/* HP pip row above head (only shown while full HP) */}
        {g.hp >= g.maxHp ? (
          <Circle
            cx={g.x}
            cy={g.y - 24}
            r={2}
            fill="#FBBF24"
            stroke="#92400E"
            strokeWidth={0.8}
          />
        ) : null}
      </G>
    );
  }
  if (g.kind === "mold-spore") {
    // Armored shell — shows crack lines as HP drops.
    const cracks = g.maxHp - g.hp; // 0..2
    return (
      <G>
        <Circle cx={g.x} cy={g.y} r={14} fill="#065F46" stroke="#022C22" strokeWidth={2} />
        {/* Shell plates */}
        <Path
          d={`M${g.x - 10} ${g.y - 2} Q${g.x} ${g.y - 12} ${g.x + 10} ${g.y - 2}`}
          stroke="#022C22"
          strokeWidth={1.5}
          fill="none"
        />
        {/* Crack overlay */}
        {cracks >= 1 ? (
          <Path
            d={`M${g.x - 8} ${g.y - 6} L${g.x - 2} ${g.y} L${g.x + 6} ${g.y - 4}`}
            stroke="#A7F3D0"
            strokeWidth={1.4}
            fill="none"
          />
        ) : null}
        {cracks >= 2 ? (
          <Path
            d={`M${g.x + 2} ${g.y + 2} L${g.x + 8} ${g.y + 8} M${g.x - 6} ${g.y + 4} L${g.x} ${g.y + 10}`}
            stroke="#A7F3D0"
            strokeWidth={1.4}
            fill="none"
          />
        ) : null}
        <Circle cx={g.x - 4} cy={g.y - 3} r={1.6} fill="#F8FAFC" />
        <Circle cx={g.x + 4} cy={g.y - 3} r={1.6} fill="#F8FAFC" />
      </G>
    );
  }
  // lint-minion
  return (
    <G>
      <Circle cx={g.x} cy={g.y} r={10} fill="#CBD5E1" stroke="#475569" strokeWidth={1.5} />
      <Circle cx={g.x - 3} cy={g.y - 2} r={1.5} fill="#0F172A" />
      <Circle cx={g.x + 3} cy={g.y - 2} r={1.5} fill="#0F172A" />
    </G>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, overflow: "hidden", position: "relative" },
  hud: {
    position: "absolute",
    top: 10,
    left: 10,
    right: 10,
    flexDirection: "row",
    gap: 8,
    zIndex: 10,
  },
  hudChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "rgba(15,23,42,0.78)",
  },
  hudCombo: {
    backgroundColor: "rgba(124,58,237,0.86)",
  },
  hudLabel: {
    color: "#CBD5E1",
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1.2,
  },
  hudValue: {
    color: "#F8FAFC",
    fontSize: 12,
    fontWeight: "900",
    letterSpacing: 0.4,
  },
  brief: {
    position: "absolute",
    top: 60,
    alignSelf: "center",
    left: "10%",
    right: "10%",
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: "rgba(15,23,42,0.86)",
    alignItems: "center",
    zIndex: 10,
  },
  briefText: {
    color: "#F9FAFB",
    fontSize: 12,
    fontWeight: "900",
    letterSpacing: 0.5,
    textAlign: "center",
  },
  // DEV-only level-jump pill — bottom-right so it stays out of the
  // way of the HUD, Rush meter and milestone pips. Hidden in
  // production via __DEV__.
  debugJump: {
    position: "absolute",
    bottom: 10,
    right: 10,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: "rgba(15,23,42,0.75)",
    borderWidth: 1,
    borderColor: "#7C3AED",
    zIndex: 15,
  },
  debugJumpText: {
    color: "#F9FAFB",
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 0.6,
  },
  rushMeter: {
    position: "absolute",
    top: 60,
    left: 4,
    bottom: 40,
    width: 14,
    borderRadius: 7,
    backgroundColor: "rgba(15,23,42,0.6)",
    borderWidth: 1,
    borderColor: "#7C3AED",
    overflow: "hidden",
    justifyContent: "flex-end",
    alignItems: "center",
    zIndex: 11,
  },
  rushPulse: {
    position: "absolute",
    top: 54,
    left: -2,
    bottom: 34,
    width: 22,
    borderRadius: 11,
    backgroundColor: "transparent",
    borderWidth: 2,
    borderColor: "#FBBF24",
    // Soft outer halo on iOS; Android uses elevation.
    shadowColor: "#FBBF24",
    shadowOpacity: 0.9,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 0 },
    elevation: 6,
    zIndex: 10,
  },
  rushFill: {
    width: "100%",
    backgroundColor: "#A78BFA",
  },
  rushLabel: {
    position: "absolute",
    top: 2,
    fontSize: 8,
    color: "#F8FAFC",
    fontWeight: "900",
  },
  pips: {
    position: "absolute",
    top: 54,
    right: 10,
    flexDirection: "column",
    gap: 6,
    zIndex: 11,
  },
  pipBox: {
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: "rgba(124,58,237,0.55)",
    backgroundColor: "rgba(15,23,42,0.6)",
    alignItems: "center",
    minWidth: 42,
  },
  pipEmoji: {
    fontSize: 14,
    opacity: 0.35,
  },
  pipEmojiOn: {
    opacity: 1,
  },
  pipThresh: {
    color: "#CBD5E1",
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 0.4,
  },
});
