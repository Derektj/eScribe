// SALIHUB — hub screen (cream "game-show" redesign, Dec 2026).
// -----------------------------------------------------------------
// First screen (always fits without scrolling, sized from the space
// actually available on the device):
//   tier chip → prize wheel → Spin button (+ hint / "passed on")
//   → Your picks (+ "more slots" ladder) → Elite Debrief row
//   → "All games · forgiveness · rules" scroll cue.
// Below the fold, one section rhythm (eyebrow, title, line, 40 pt):
// Jump back in (last game played), the seven-game poster carousel,
// Forgiveness for all games, and How picks work. The touch pieces
// (tiles that lean and peek, the carousel, the switch and the tier
// path) live in src/games/salihub/hub/touch.tsx.
//
// Flow (unchanged from the previous hub):
//   • Spin → the wheel lands on a random unpicked game → result card
//     offers "Lock in" or "Pass and spin again". Passing adds the game
//     to the "passed on" chips and grows the lucky streak.
//   • Tap a slice, a game card or a slot → details sheet. Unpicked
//     games can be locked in from the sheet after an in-sheet confirm.
//   • Picks are permanent. Filled slots open the game.
//
// Everything visual lives in src/games/salihub/hub/ so the screen
// file keeps only state and flow.

import { go } from "@/src/games/salihub/nav";
import { RotationVeil } from "@/src/games/salihub/rotation";
import { Stack, router, useFocusEffect } from "expo-router";
import * as Haptics from "expo-haptics";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Animated,
  Easing,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  Dimensions,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import ConfettiBurst from "@/src/components/confetti-burst";
import { DebriefSheet } from "@/src/games/salihub/hub/debrief";
import { SoundButton } from "@/src/games/salihub/hub/sound-button";
import { SALIHUB_GAMES, type SaliGame } from "@/src/games/registry";
import {
  EliteRow,
  GameSheet,
  PlanGlowInfoButton,
  usePlanGlow,
  InfoSheet,
  PicksBlock,
  RibbonIcon,
  ScrollCue,
  SpinBlock,
  SpinResult,
  TierChip,
  type LadderStep,
} from "@/src/games/salihub/hub/sections";
import { font, hub, useHubFonts } from "@/src/games/salihub/hub/theme";
import HubLoader from "@/src/games/salihub/hub/loader";
import HubTour, {
  useTourState,
  type TourStep,
} from "@/src/games/salihub/hub/tour";
import Wheel, { WHEEL_STAND } from "@/src/games/salihub/hub/wheel";
import SaliWordmark from "@/src/games/salihub/hub/wordmark";
import { useSalihubSounds } from "@/src/games/salihub/sounds";
import {
  agoLabel,
  bestLabel,
  useHubStats,
} from "@/src/games/salihub/hub/stats";
import {
  ForgivenessSwitch,
  JumpBackIn,
  PeekCard,
  PosterCarousel,
  SectionHead,
  TierPath,
  usePeekHint,
  useSeenOnScroll,
} from "@/src/games/salihub/hub/touch";
import { useT } from "@/src/i18n";
import { ELITE_ON_SALE, useElu } from "@/src/lib/elu";
import { useEntitlements } from "@/src/lib/entitlements";
import { useGlobalForgiveness } from "@/src/lib/forgiveness";
import { useSalihubPicks } from "@/src/lib/salihub-picks";
import { TIER_ORDER, type Tier } from "@/src/lib/tier";
import { TIER_PALETTES } from "@/src/theme";
import { useHubTheme } from "@/src/games/salihub/hub-theme";
import { markEnteringGame, warmIntros } from "@/src/games/salihub/intro";
import { playPickSound, warmPickSounds } from "@/src/games/salihub/pick-sound";

const ALL_SLUGS: readonly string[] = SALIHUB_GAMES.map((g) => g.slug);
const PER_SLICE = 360 / SALIHUB_GAMES.length;

// Spin feel. Tuned to read as a real prize wheel: weighty, smooth,
// a clear slow-down over the last slices, about 5.4s from tap to stop.
const WINDUP_DEG = 9;
const WINDUP_MS = 260;
const SPIN_TURNS = 7;
const SPIN_MS = 5100;
// Quick release, long coast, soft stop (an ease-out-quart-like curve).
const SPIN_EASE = Easing.bezier(0.17, 0.67, 0.2, 1);
const MAX_CONTENT_W = 520;
// Below this first-screen height the Elite row moves into the header
// (ribbon icon) so the wheel keeps its size on small phones.
const COMPACT_BELOW = 640;
// The loading card plays on every arrival at the hub and stays at
// least this long after its wheel has built, so it reads as a title
// card, not a flash. Return visits in a session build faster.
const LOADER_HOLD_MS = { first: 450, again: 250 };
let loaderSeenThisSession = false;
// Settled wheel size per screen size ("390x844"), kept for the app
// session so the wheel is always the same size in each orientation.
const WHEEL_BY_SCREEN = new Map<string, number>();
const SHORT_BELOW = 560;
const SHORT_WHEEL = 280;

const TIER_NAMES: Record<Tier, string> = {
  blueprint: "Blueprint",
  author: "Author",
  studio: "Studio",
  carpet: "Carpet",
};
const tierName = (t: Tier) =>
  TIER_NAMES[t] ?? t.charAt(0).toUpperCase() + t.slice(1);

type SpinPhase = "idle" | "spinning" | "landed";

export default function SalihubScreen() {
  const t = useT();
  const fontsReady = useHubFonts();
  const { width: winW, height: winH } = useWindowDimensions();
  const ent = useEntitlements();
  const picksApi = useSalihubPicks(ent.effectiveTier);
  const forgivenessApi = useGlobalForgiveness(ALL_SLUGS);
  const elu = useElu();
  const sounds = useSalihubSounds();
  // Decode the seven game intro tunes in the background so each
  // start page can play its tune instantly and smoothly.
  useEffect(() => {
    warmIntros();
    warmPickSounds();
  }, []);

  const stats = useHubStats();
  const [showPeekHint, markPeekHintSeen] = usePeekHint();

  // Draw the hub only once the picks, the tier, the forgiveness
  // setting and your scores are all known. Before this, the screen briefly showed
  // the defaults ("2/2", empty slots) and then redrew twice as each
  // value arrived. Once ready it stays ready, so a background
  // refresh of the tier never blanks the screen.
  // ---- Layout measurement -------------------------------------------------
  const [viewportH, setViewportH] = useState(0);
  const [stageH, setStageH] = useState(0);
  const contentW = Math.min(winW, MAX_CONTENT_W);
  // Landscape: the wheel takes the left half of the first screen and
  // the title chip, spin and picks sit beside it, so nothing has to
  // squeeze under the header.
  const side = winW > winH && winW >= 640;
  const sideW = Math.min(winW - 32, 980);
  const compact = viewportH > 0 && viewportH < COMPACT_BELOW;
  // Landscape phones are too short to fit wheel, spin and picks on one
  // screen. There the first screen grows past the viewport (you scroll
  // to your picks) and the wheel gets a fixed, comfortable stage.
  const short = !side && viewportH > 0 && viewportH < SHORT_BELOW;
  const shortStageH = Math.round(SHORT_WHEEL * (1 + WHEEL_STAND) + 24);
  const fitWheel = side
    ? Math.floor(
        Math.max(
          180,
          Math.min(
            ((viewportH > 0 ? viewportH : 360) - 36) / (1 + WHEEL_STAND),
            sideW * 0.5 - 32,
            460,
          ),
        ),
      )
    : Math.floor(
        Math.max(
          180,
          Math.min(
            contentW - 44,
            ((stageH > 0 ? stageH : 320) - 24) / (1 + WHEEL_STAND),
            460,
          ),
        ),
      );
  const [viewportW, setViewportW] = useState(0);
  const onViewport = useCallback((e: LayoutChangeEvent) => {
    const h = Math.round(e.nativeEvent.layout.height);
    const w = Math.round(e.nativeEvent.layout.width);
    setViewportH((prev) => (Math.abs(prev - h) > 1 ? h : prev));
    setViewportW((prev) => (Math.abs(prev - w) > 1 ? w : prev));
  }, []);
  const [stageW, setStageW] = useState(0);
  const onStage = useCallback((e: LayoutChangeEvent) => {
    const h = Math.round(e.nativeEvent.layout.height);
    const w = Math.round(e.nativeEvent.layout.width);
    setStageH((prev) => (Math.abs(prev - h) > 1 ? h : prev));
    setStageW((prev) => (Math.abs(prev - w) > 1 ? w : prev));
  }, []);
  // Layout counts as settled once neither height has changed for a
  // short beat (the header and safe area can nudge them once more).
  const [layoutSettled, setLayoutSettled] = useState(false);
  useEffect(() => {
    if (layoutSettled || viewportH <= 0 || stageH <= 0) return;
    const id = setTimeout(() => setLayoutSettled(true), 140);
    return () => clearTimeout(id);
  }, [layoutSettled, viewportH, stageH]);
  const [ready, setReady] = useState(false);
  const dataReady =
    fontsReady &&
    picksApi.loaded &&
    !ent.loading &&
    forgivenessApi.loaded &&
    stats.loaded &&
    // Wait for the first screen and the wheel's stage to be measured,
    // or the wheel draws small and then grows into place.
    layoutSettled;
  if (dataReady && !ready) setReady(true);
  // Safety net: never hold the hub back for more than 1.5 s, even if
  // a store is slow to answer.
  useEffect(() => {
    if (ready) return;
    const id = setTimeout(() => setReady(true), 1500);
    return () => clearTimeout(id);
  }, [ready]);
  // The wheel's size is fixed the moment the hub is revealed. Small
  // late layout nudges (header, safe area, a hint row) must never make
  // it visibly grow or shrink; only a real change of screen (rotation,
  // split view) sizes it again.
  const [wheelLock, setWheelLock] = useState<{
    size: number;
    w: number;
    h: number;
    /** Sized from measurements taken at this screen size. */
    fresh: boolean;
  } | null>(null);
  // The page's measurements belong to the current screen only once
  // the viewport and the wheel's stage have been laid out at its
  // width. Right after a turn (and when coming back to the hub after
  // turning the phone on another page) they still hold the old
  // orientation's sizes: a wheel sized from those came out far too big.
  const measured =
    Math.abs(viewportW - winW) < 2 &&
    Math.abs(stageW - (side ? Math.round(sideW * 0.5) : contentW)) < 2;
  const screenChanged =
    wheelLock != null &&
    (wheelLock.w !== winW ||
      Math.abs(wheelLock.h - viewportH) > 80 ||
      (!wheelLock.fresh && measured));
  // For a short window after a change of screen (while the veil or the
  // loader covers the page) the wheel may still follow the layout as it
  // settles, since the first pass after a turn mixes old and new sizes.
  // After that it is frozen again, so small nudges never resize it.
  const [settling, setSettling] = useState(false);
  const knownSize = WHEEL_BY_SCREEN.get(`${winW}x${winH}`);
  const fitOff =
    wheelLock != null &&
    knownSize == null &&
    Math.abs(fitWheel - wheelLock.size) > 2;
  if (
    ready &&
    layoutSettled &&
    (wheelLock == null || screenChanged || (settling && measured && fitOff))
  ) {
    if (wheelLock != null && !settling) setSettling(true);
    // Once a screen size has a fresh, settled wheel size, that size is
    // reused every time the phone comes back to it, so turning the
    // phone can never make the wheel grow or shrink.
    const key = `${winW}x${winH}`;
    const known = WHEEL_BY_SCREEN.get(key);
    setWheelLock({
      size: known ?? fitWheel,
      w: winW,
      h: viewportH,
      fresh: measured,
    });
  }
  useEffect(() => {
    if (!settling) return;
    const id = setTimeout(() => setSettling(false), 900);
    return () => clearTimeout(id);
  }, [settling, wheelLock]);
  // Remember the settled size for this screen.
  const lockSize = wheelLock?.size;
  const lockFresh = wheelLock?.fresh;
  useEffect(() => {
    if (lockSize == null || !lockFresh || settling) return;
    const key = `${winW}x${winH}`;
    if (!WHEEL_BY_SCREEN.has(key)) WHEEL_BY_SCREEN.set(key, lockSize);
  }, [lockSize, lockFresh, settling, winW, winH]);
  const wheelSize = wheelLock?.size ?? fitWheel;
  // After a turn, the page counts as settled once the viewport has
  // been measured at the new width and the wheel is sized for it.
  const turnSettled =
    wheelLock != null &&
    wheelLock.fresh &&
    !screenChanged &&
    measured &&
    !fitOff;
  const [reveal] = useState(() => new Animated.Value(0));
  const [minPassed, setMinPassed] = useState(false);
  const [loaderReturning, setLoaderReturning] = useState(loaderSeenThisSession);
  const [loaderRun, setLoaderRun] = useState(0);
  // The minimum is counted from when the card has actually appeared
  // on screen, not from mount (the first render can take a while).
  const [loaderShown, setLoaderShown] = useState(false);
  useEffect(() => {
    if (minPassed || !loaderShown) return;
    const id = setTimeout(
      () => setMinPassed(true),
      loaderReturning ? LOADER_HOLD_MS.again : LOADER_HOLD_MS.first,
    );
    return () => clearTimeout(id);
  }, [minPassed, loaderShown, loaderReturning]);
  const onLoaderShown = useCallback(() => setLoaderShown(true), []);
  // The loader also waits for the wheel to be sized for this screen
  // (after a turn on another page), but never longer than this.
  const [loaderCapped, setLoaderCapped] = useState(false);
  useEffect(() => {
    if (!loaderShown) return;
    const id = setTimeout(() => setLoaderCapped(true), 1600);
    return () => clearTimeout(id);
  }, [loaderShown]);
  const [loaderMounted, setLoaderMounted] = useState(true);
  const onLoaderGone = useCallback(() => {
    loaderSeenThisSession = true;
    setLoaderMounted(false);
  }, []);
  // The loading card plays each time someone enters SaliHub (the hub
  // mounts afresh). Coming back from a start page or a game does NOT
  // replay it, unless the phone was turned while away: then it covers
  // the hub while the wheel is sized for the new screen.
  const focusedOnce = useRef(false);
  const blurSize = useRef<{ w: number; h: number } | null>(null);
  useFocusEffect(
    useCallback(() => {
      const first = !focusedOnce.current;
      focusedOnce.current = true;
      const now = Dimensions.get("window");
      const was = blurSize.current;
      const turned =
        was != null && (was.w !== now.width || was.h !== now.height);
      if (!first && turned) {
        setLoaderReturning(true);
        setLoaderShown(false);
        setLoaderCapped(false);
        setMinPassed(false);
        setLoaderMounted(true);
        setLoaderRun((r) => r + 1);
      }
      return () => {
        const d = Dimensions.get("window");
        blurSize.current = { w: d.width, h: d.height };
      };
    }, []),
  );
  // ---- First-time tour ----------------------------------------------------
  const stageRef = useRef<React.ComponentRef<typeof View>>(null);
  const picksRef = useRef<React.ComponentRef<typeof View>>(null);
  const infoRef = useRef<React.ComponentRef<typeof View>>(null);
  const [tourDue, finishTour] = useTourState();
  const tourTargets = useMemo(
    () => ({ wheel: stageRef, picks: picksRef, info: infoRef }),
    [],
  );
  const tourSteps = useMemo<TourStep[]>(
    () => [
      {
        title: t("salihub.hub.tourWheelTitle"),
        body: t("salihub.hub.tourWheelBody"),
        target: "wheel",
        square: true,
      },
      {
        title: t("salihub.hub.tourPicksTitle"),
        body: t("salihub.hub.tourPicksBody"),
        target: "picks",
      },
      {
        title: t("salihub.hub.tourInfoTitle"),
        body: t("salihub.hub.tourInfoBody"),
        target: "info",
        round: true,
      },
      {
        title: t("salihub.hub.tourMoreTitle"),
        body: t("salihub.hub.tourMoreBody"),
      },
    ],
    [t],
  );

  const locked = wheelLock != null;
  useEffect(() => {
    if (!ready || !locked || !minPassed) return;
    Animated.timing(reveal, {
      toValue: 1,
      duration: 260,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [ready, locked, minPassed, reveal]);
  // The hub's own piano-and-violin theme, once the page has revealed.
  useHubTheme(ready && locked && minPassed);

  const picks = picksApi.picks;
  const slotCount = picksApi.slotCount;
  const slotsLeft = Math.max(0, slotCount - picks.length);

  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  // The lower blocks animate in once, the first time they come into view.
  const forgRef = useRef<React.ComponentRef<typeof View>>(null);
  const rulesRef = useRef<React.ComponentRef<typeof View>>(null);
  const [forgSeen, checkForg] = useSeenOnScroll(forgRef);
  const [rulesSeen, checkRules] = useSeenOnScroll(rulesRef);
  const onPageScroll = useCallback(() => {
    checkForg();
    checkRules();
  }, [checkForg, checkRules]);

  // ---- UI state -----------------------------------------------------------
  const [sheetSlug, setSheetSlug] = useState<string | null>(null);
  const [peekSlug, setPeekSlug] = useState<string | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [debriefOpen, setDebriefOpen] = useState(false);
  // Nothing to sell there once every slot is open and Elite is off sale.
  const showDebrief = ELITE_ON_SALE || slotCount < SALIHUB_GAMES.length;
  const [flashSlug, setFlashSlug] = useState<string | null>(null);
  const [confettiAccent, setConfettiAccent] = useState<string | null>(null);

  // ---- Spin state ---------------------------------------------------------
  const [spinPhase, setSpinPhase] = useState<SpinPhase>("idle");
  const [landedSlug, setLandedSlug] = useState<string | null>(null);
  const [rejectedCount, setRejectedCount] = useState(0);
  const [rejectedHistory, setRejectedHistory] = useState<string[]>([]);
  const spinRot = useState(() => new Animated.Value(0))[0];
  const pointerTilt = useState(() => new Animated.Value(0))[0];
  const spinRotValueRef = useRef(0);
  const spinPhaseRef = useRef<SpinPhase>("idle");
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const later = useCallback((fn: () => void, ms: number) => {
    timersRef.current.push(setTimeout(fn, ms));
  }, []);
  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach(clearTimeout);
      spinRot.stopAnimation();
    };
  }, [spinRot]);

  // Peg ticks: one click + haptic + pointer flick per slice boundary,
  // only while the wheel is actually spinning (not on the snap home).
  const lastPegBucketRef = useRef(0);
  const lastClickAtRef = useRef(0);
  useEffect(() => {
    const id = spinRot.addListener(({ value }) => {
      spinRotValueRef.current = value;
      const bucket = Math.floor((value + PER_SLICE / 2) / PER_SLICE);
      if (bucket === lastPegBucketRef.current) return;
      lastPegBucketRef.current = bucket;
      if (spinPhaseRef.current !== "spinning") return;
      const now = Date.now();
      if (now - lastClickAtRef.current <= 60) return;
      lastClickAtRef.current = now;
      sounds.play("click"); // the sound hook pairs each tick with a haptic
      pointerTilt.stopAnimation();
      pointerTilt.setValue(-14);
      Animated.timing(pointerTilt, {
        toValue: 0,
        duration: 110,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }).start();
    });
    return () => spinRot.removeListener(id);
  }, [spinRot, pointerTilt, sounds]);

  const unpicked = useMemo(
    () => SALIHUB_GAMES.filter((g) => !picks.includes(g.slug)),
    [picks],
  );
  const canSpin = slotsLeft > 0 && unpicked.length > 0;

  const startSpin = useCallback(
    (avoidSlug?: string | null) => {
      if (spinPhaseRef.current === "spinning") return;
      const pool0 = SALIHUB_GAMES.filter((g) => !picks.includes(g.slug));
      if (slotCount - picks.length <= 0 || pool0.length === 0) return;
      // Don't land on the game the writer just passed on, if any
      // other unpicked game is left.
      const pool =
        pool0.length > 1 && avoidSlug
          ? pool0.filter((g) => g.slug !== avoidSlug)
          : pool0;
      const target = pool[Math.floor(Math.random() * pool.length)];
      const targetIndex = SALIHUB_GAMES.findIndex(
        (g) => g.slug === target.slug,
      );
      // Rest somewhere inside the slice, not dead centre every time,
      // so each landing feels earned. Stays well clear of the pegs.
      const jitter = (Math.random() * 2 - 1) * PER_SLICE * 0.28;
      const targetOffset =
        (((-targetIndex * PER_SLICE + jitter) % 360) + 360) % 360;
      const current = spinRotValueRef.current;
      const currentMod = ((current % 360) + 360) % 360;
      let delta = targetOffset - currentMod;
      if (delta < 0) delta += 360;
      const endValue = current + SPIN_TURNS * 360 + delta;

      setSheetSlug(null);
      setLandedSlug(null);
      spinPhaseRef.current = "spinning";
      setSpinPhase("spinning");
      // A short pull-back (the hand winding up), then the release:
      // fast at first, a long smooth coast, and a gentle final creep
      // past the last pegs. No bounce, no overshoot.
      Animated.sequence([
        Animated.timing(spinRot, {
          toValue: current - WINDUP_DEG,
          duration: WINDUP_MS,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(spinRot, {
          toValue: endValue,
          duration: SPIN_MS,
          easing: SPIN_EASE,
          useNativeDriver: true,
        }),
      ]).start(({ finished }) => {
        if (!finished) return;
        setLandedSlug(target.slug);
        spinPhaseRef.current = "landed";
        setSpinPhase("landed");
        sounds.play("landed"); // chime + success haptic
      });
      later(() => {
        if (spinPhaseRef.current === "spinning") sounds.play("launch");
      }, WINDUP_MS - 40);
    },
    [picks, slotCount, spinRot, sounds, later],
  );

  // Keep the wheel exactly where it stopped. Dropping whole turns
  // from the value looks identical on screen, so the next spin starts
  // from a small number without the wheel visibly moving.
  const snapWheelHome = useCallback(() => {
    const current = spinRotValueRef.current;
    const rest = current - Math.floor(current / 360) * 360;
    spinRot.setValue(rest);
  }, [spinRot]);

  const celebrate = useCallback(
    (g: SaliGame) => {
      setConfettiAccent(g.accent);
      playPickSound(g.slug);
      setFlashSlug(g.slug);
      later(() => setFlashSlug(null), 2200);
    },
    [later],
  );

  const handleLockLanded = useCallback(() => {
    if (!landedSlug) return;
    const g = SALIHUB_GAMES.find((x) => x.slug === landedSlug);
    void picksApi.lockIn(landedSlug);
    setLandedSlug(null);
    spinPhaseRef.current = "idle";
    setSpinPhase("idle");
    setRejectedCount(0);
    setRejectedHistory([]);
    snapWheelHome();
    if (g) celebrate(g);
  }, [landedSlug, picksApi, snapWheelHome, celebrate]);

  const handleSpinAgain = useCallback(() => {
    const passed = landedSlug;
    setRejectedCount((n) => n + 1);
    if (passed) {
      setRejectedHistory((prev) =>
        [...prev.filter((s) => s !== passed), passed].slice(-8),
      );
    }
    setLandedSlug(null);
    spinPhaseRef.current = "idle";
    setSpinPhase("idle");
    snapWheelHome();
    later(() => startSpin(passed), 260);
  }, [landedSlug, snapWheelHome, startSpin, later]);

  const handleDismissResult = useCallback(() => {
    setLandedSlug(null);
    spinPhaseRef.current = "idle";
    setSpinPhase("idle");
    setRejectedCount(0);
    setRejectedHistory([]);
    snapWheelHome();
  }, [snapWheelHome]);

  // ---- Sheet / navigation -------------------------------------------------
  const openSheet = useCallback((g: SaliGame) => {
    if (spinPhaseRef.current !== "idle") return;
    setSheetSlug(g.slug);
  }, []);
  const playGame = useCallback((g: SaliGame) => {
    go(() => {
      setSheetSlug(null);
      setPeekSlug(null);
      router.push(`/salihub/${g.slug}` as never);
    });
  }, []);
  // Straight into a run (hold-to-peek "Play now", "Jump back in").
  const playNow = useCallback((g: SaliGame) => {
    go(() => {
      setPeekSlug(null);
      markEnteringGame(g.slug);
      router.push(`/salihub/${g.slug}/play` as never);
    });
  }, []);
  const openPeek = useCallback(
    (g: SaliGame) => {
      if (spinPhaseRef.current !== "idle") return;
      markPeekHintSeen();
      setPeekSlug(g.slug);
    },
    [markPeekHintSeen],
  );
  const lockFromSheet = useCallback(
    (g: SaliGame) => {
      if (!picksApi.canPick(g.slug)) return;
      void picksApi.lockIn(g.slug);
      setSheetSlug(null);
      celebrate(g);
      if (Platform.OS !== "web") {
        Haptics.notificationAsync(
          Haptics.NotificationFeedbackType.Success,
        ).catch(() => {});
      }
    },
    [picksApi, celebrate],
  );
  const scrollToMore = useCallback(() => {
    scrollRef.current?.scrollTo({
      y: Math.max(0, viewportH - 8),
      animated: true,
    });
  }, [viewportH]);

  // ---- Derived view data --------------------------------------------------
  const unusedEluCount = useMemo(
    () => elu.unlocks.filter((slug) => !picks.includes(slug)).length,
    [elu.unlocks, picks],
  );
  const ladder: LadderStep[] = useMemo(
    () =>
      TIER_ORDER.map((tier, i) => ({
        count: i === 0 ? "2" : "+1",
        name: tierName(tier),
        have: slotCount >= i + 2,
      })),
    [slotCount],
  );
  const nextTiers = ladder.filter((s) => !s.have).map((s) => s.name);
  const passedGames = rejectedHistory
    .slice(-3)
    .map((slug) => SALIHUB_GAMES.find((g) => g.slug === slug))
    .filter((g): g is SaliGame => !!g);
  const showPassed = spinPhase === "idle" && canSpin && passedGames.length > 0;

  const spinLabel =
    spinPhase === "spinning"
      ? t("salihub.spinning")
      : !canSpin
        ? t("salihub.hub.allPicksLocked")
        : picks.length === 0
          ? t("salihub.spinToPick")
          : t("salihub.hub.spinFor", { n: picks.length + 1, total: slotCount });
  const hint = canSpin
    ? t("salihub.hub.spinHint")
    : t("salihub.hub.spinHintDone");

  const sheetGame = sheetSlug
    ? (SALIHUB_GAMES.find((g) => g.slug === sheetSlug) ?? null)
    : null;
  const landedGame =
    spinPhase === "landed" && landedSlug
      ? (SALIHUB_GAMES.find((g) => g.slug === landedSlug) ?? null)
      : null;
  const effTier = ent.effectiveTier;
  const chipTier =
    effTier === "blueprint" ? "V.1 Blueprint" : tierName(effTier);

  // Both header buttons share one glow, so the Elite ribbon and the
  // info button warm into the plan colour together.
  const glowTint = TIER_PALETTES[effTier].brandTertiary;
  const glowGlyph = TIER_PALETTES[effTier].brand;
  const planGlow = usePlanGlow(glowTint, glowGlyph);
  const headerRight = useCallback(
    () => (
      <View style={styles.headerRight}>
        <SoundButton />
        {compact && showDebrief ? (
          <PlanGlowInfoButton
            onPress={() => setDebriefOpen(true)}
            label={t("salihub.hub.a11yElite")}
            badge={unusedEluCount > 0}
            testID="salihub-debrief-open-compact"
            tint={glowTint}
            glyph={glowGlyph}
            glow={planGlow}
            icon={(c) => <RibbonIcon color={c ?? hub.ink} />}
          />
        ) : null}
        <PlanGlowInfoButton
          onPress={() => setInfoOpen(true)}
          label={t("salihub.hub.a11yInfo")}
          testID="salihub-info-open"
          buttonRef={infoRef}
          tint={glowTint}
          glyph={glowGlyph}
          glow={planGlow}
        />
      </View>
    ),
    [compact, unusedEluCount, t, glowTint, glowGlyph, planGlow],
  );

  const screenOptions = {
    headerShown: true,
    title: "SALIHUB",
    headerTitle: () => <SaliWordmark size={26} fontsReady={fontsReady} />,
    headerBackButtonDisplayMode: "minimal" as const,
    headerShadowVisible: false,
    headerStyle: { backgroundColor: hub.ground },
    headerTintColor: hub.ink,
    headerTitleAlign: "center" as const,
    headerTitleStyle: fontsReady
      ? { ...font.display, fontSize: 22, color: hub.ink }
      : { fontSize: 20, fontWeight: "800" as const, color: hub.ink },
    headerRight,
  };

  const peekGame = peekSlug
    ? (SALIHUB_GAMES.find((g) => g.slug === peekSlug) ?? null)
    : null;
  const lastGame = stats.last
    ? (SALIHUB_GAMES.find((g) => g.slug === stats.last?.slug) ?? null)
    : null;

  // ---- First-screen pieces (shared by the portrait and side layouts) ----
  const chipEl = (
    <View style={styles.chipRow}>
      <TierChip tierName={chipTier} slots={slotCount} />
    </View>
  );
  const wheelEl = (
    <Wheel
      games={SALIHUB_GAMES}
      size={wheelSize}
      rotation={spinRot}
      pointerTilt={pointerTilt}
      pickedSlugs={picks}
      highlightSlug={landedSlug}
      interactive={spinPhase === "idle"}
      hubBig={spinPhase === "spinning" ? "…" : `${picks.length}/${slotCount}`}
      hubSmall={spinPhase === "spinning" ? "SPIN" : "PICKED"}
      onSlicePress={openSheet}
    />
  );
  const spinEl = (
    <SpinBlock
      label={spinLabel}
      disabled={!canSpin || spinPhase !== "idle"}
      done={!canSpin}
      onPress={() => startSpin(null)}
      hint={hint}
      passed={showPassed ? passedGames : []}
    />
  );
  const picksEl = (
    <View ref={picksRef} collapsable={false}>
      <PicksBlock
        slotCount={slotCount}
        picks={picks}
        games={SALIHUB_GAMES}
        flashSlug={flashSlug}
        nextTiers={nextTiers}
        showTopUp={slotCount < SALIHUB_GAMES.length}
        showNextRow={!compact}
        compact={compact}
        stats={stats.bySlug}
        showHint={showPeekHint}
        onOpen={playGame}
        onHold={openPeek}
      />
    </View>
  );

  // Keyed, so the same loader keeps playing when the page behind it
  // becomes ready (no restart, no plain spinner first).
  const loaderEl = loaderMounted ? (
    <HubLoader
      key={`loader-${loaderRun}`}
      returning={loaderReturning}
      visible={
        !(
          ready &&
          wheelLock != null &&
          minPassed &&
          (turnSettled || loaderCapped)
        )
      }
      fontsReady={fontsReady}
      onGone={onLoaderGone}
      onShown={onLoaderShown}
    />
  ) : null;

  if (!ready) {
    return (
      <SafeAreaView style={styles.screen} edges={["bottom"]}>
        <Stack.Screen options={screenOptions} />
        {loaderEl}
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen} edges={["bottom"]}>
      <Stack.Screen options={screenOptions} />
      <Animated.ScrollView
        ref={scrollRef}
        style={[styles.scroll, { opacity: reveal }]}
        onLayout={onViewport}
        onScroll={onPageScroll}
        scrollEventThrottle={100}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        scrollEnabled={spinPhase === "idle"}
      >
        <View style={[styles.column, { width: side ? sideW : contentW }]}>
          {/* ===== First screen ===== */}
          {side ? (
            <View
              key="first-side"
              style={[
                styles.first,
                styles.firstSide,
                viewportH > 0 && { minHeight: viewportH },
              ]}
            >
              <View
                ref={stageRef}
                style={[styles.sideStage, { width: sideW * 0.5 }]}
                onLayout={onStage}
              >
                {wheelEl}
              </View>
              <View style={styles.sideRail}>
                {chipEl}
                {spinEl}
                {picksEl}
                {/* Landscape phones are always "compact", which used to
                    hide this row and leave only the small ribbon button
                    in the header. Show the full row beside the wheel. */}
                {showDebrief ? (
                  <EliteRow
                    unlocked={elu.unlocks.length}
                    waiting={unusedEluCount}
                    onPress={() => setDebriefOpen(true)}
                  />
                ) : null}
                <ScrollCue onPress={scrollToMore} />
              </View>
            </View>
          ) : (
            <View
              key="first-portrait"
              style={[
                styles.first,
                viewportH > 0 &&
                  (short ? { minHeight: viewportH } : { height: viewportH }),
              ]}
            >
              {chipEl}

              <View
                ref={stageRef}
                style={[
                  styles.stage,
                  short && { flex: 0, height: shortStageH },
                ]}
                onLayout={onStage}
              >
                <View style={{ marginTop: 10 }}>{wheelEl}</View>
              </View>

              {spinEl}
              {picksEl}

              {!compact && showDebrief ? (
                <EliteRow
                  unlocked={elu.unlocks.length}
                  waiting={unusedEluCount}
                  onPress={() => setDebriefOpen(true)}
                />
              ) : null}

              <ScrollCue onPress={scrollToMore} />
            </View>
          )}

          {/* ===== Below the fold ===== */}
          <View
            style={[
              styles.more,
              side && { width: contentW, alignSelf: "center" },
            ]}
          >
            {lastGame && stats.last ? (
              <JumpBackIn
                game={lastGame}
                level={stats.last.level}
                best={bestLabel(stats.bySlug[lastGame.slug])}
                ago={agoLabel(stats.last.at)}
                onPress={() => playNow(lastGame)}
              />
            ) : null}

            <View>
              <SectionHead
                eyebrow={t("salihub.heroEyebrow")}
                title={t("salihub.heroTitle")}
                body={t("salihub.hub.gamesBody")}
              />
              <PosterCarousel
                games={SALIHUB_GAMES}
                picks={picks}
                stats={stats.bySlug}
                width={contentW}
                onOpen={openSheet}
              />
            </View>

            <View style={styles.block} ref={forgRef}>
              <SectionHead
                eyebrow={t("salihub.hub.forgEyebrow")}
                title={t("salihub.hub.forgTitle")}
                body={t("salihub.hub.forgBody")}
              />
              <ForgivenessSwitch
                mode={forgivenessApi.mode}
                onSet={(m) => void forgivenessApi.setAll(m)}
                seen={forgSeen}
              />
            </View>

            <View style={styles.block} ref={rulesRef}>
              <SectionHead
                eyebrow={t("salihub.hub.rulesEyebrow")}
                title={t("salihub.rulesHeader")}
              />
              <TierPath steps={ladder} seen={rulesSeen} />
              <Text style={styles.rulesLine}>{t("salihub.hub.rulesLine")}</Text>
            </View>
          </View>
        </View>
      </Animated.ScrollView>

      <SpinResult
        game={landedGame}
        streak={rejectedCount}
        nextSlot={picks.length + 1}
        totalSlots={slotCount}
        remainingAfter={Math.max(0, slotsLeft - 1)}
        canRespin={unpicked.length > 1}
        onLock={handleLockLanded}
        onRespin={handleSpinAgain}
        onDismiss={handleDismissResult}
      />

      <GameSheet
        game={sheetGame}
        stat={sheetGame ? stats.bySlug[sheetGame.slug] : undefined}
        picked={sheetGame ? picks.includes(sheetGame.slug) : false}
        slotsLeft={slotsLeft}
        nextSlot={picks.length + 1}
        totalSlots={slotCount}
        onClose={() => setSheetSlug(null)}
        onPlay={playGame}
        onLock={lockFromSheet}
      />

      <PeekCard
        game={peekGame}
        index={peekGame ? SALIHUB_GAMES.indexOf(peekGame) : 0}
        total={SALIHUB_GAMES.length}
        stat={peekGame ? stats.bySlug[peekGame.slug] : undefined}
        onClose={() => setPeekSlug(null)}
        onPlay={playNow}
        onPage={playGame}
      />

      <InfoSheet
        visible={infoOpen}
        steps={ladder}
        onClose={() => setInfoOpen(false)}
      />

      <HubTour
        steps={tourSteps}
        targets={tourTargets}
        visible={tourDue && !loaderMounted && ready && spinPhase === "idle"}
        onDone={finishTour}
      />

      {loaderEl}

      {confettiAccent ? (
        <ConfettiBurst
          colors={[confettiAccent, "#ffffff", "#f8d35a", "#ff8fb0"]}
          count={48}
          duration={1600}
          onComplete={() => setConfettiAccent(null)}
          testID="salihub-confetti"
        />
      ) : null}

      <DebriefSheet
        visible={debriefOpen}
        onClose={() => setDebriefOpen(false)}
        slotCount={slotCount}
        pickedSlugs={picks}
      />
      <RotationVeil color="#FBF3E8" settled={turnSettled} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: hub.ground },
  scroll: { flex: 1 },
  scrollContent: { alignItems: "center", backgroundColor: hub.ground },
  column: { flexGrow: 1 },
  first: { backgroundColor: hub.ground, paddingBottom: 4 },
  chipRow: { paddingTop: 4, alignItems: "center" },
  firstSide: { flexDirection: "row", alignItems: "center" },
  sideStage: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
  },
  sideRail: { flex: 1, justifyContent: "center", paddingVertical: 12 },
  stage: {
    flex: 1,
    minHeight: 200,
    alignItems: "center",
    justifyContent: "center",
  },
  headerRight: {
    flexDirection: "row",
    gap: 8,
    marginRight: Platform.OS === "web" ? 12 : 0,
  },
  // One rhythm below the fold: the same 40 pt between every section.
  more: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 48, gap: 40 },
  block: { gap: 16 },
  rulesLine: {
    ...font.body,
    fontSize: 13,
    lineHeight: 19,
    color: hub.inkFaint,
  },
});
