// SALIHUB game start screen.
// -----------------------------------------------------------------
// One page per game, laid out like an App Store / Apple Arcade game
// page so SaliHub feels like its own premium space inside the app:
//
//   • Full-bleed hero artwork that runs under the status bar.
//   • A cream sheet that rises over the art with the game's identity
//     (letter tile, name, tagline) and an at-a-glance strip
//     (Tier · Lives · Best).
//   • About, a segmented Forgiveness control and the local
//     high-score board.
//   • A sticky action bar at the bottom whose button follows the
//     game's state: Play, Coming soon + Preview, or Unlock.
//
// The page reuses the hub's own design tokens and bundled fonts
// (src/games/salihub/hub/theme.ts), so it looks the same on every
// phone and does not depend on the app-wide theme.

import { LinearGradient } from "expo-linear-gradient";
import {
  Stack,
  router,
  useFocusEffect,
  useLocalSearchParams,
} from "expo-router";
import { useCallback, useEffect, useState } from "react";
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Easing,
  type LayoutChangeEvent,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Circle, Path, Rect } from "react-native-svg";

import { SALIHUB_GAMES, gameBySlug, type SaliGame } from "@/src/games/registry";
import { font, hub, useHubFonts } from "@/src/games/salihub/hub/theme";
import { LIVING_HEROES } from "@/src/games/salihub/heroes";
import { feel, withFeel } from "@/src/games/salihub/feel";
import { markEnteringGame, useGameIntro } from "@/src/games/salihub/intro";
import ShipLaunchpad from "@/src/games/space/ship-launchpad";
import JetHero from "@/src/games/air/jet-hero";
import RacecarHero from "@/src/games/land/racecar-hero";
import SubmersibleHero from "@/src/games/innards/submersible-hero";
import BoatHero from "@/src/games/high-seas/boat-hero";
import SubHeroExterior from "@/src/games/underwater/sub-hero-exterior";
import BabyHero from "@/src/games/bonus/baby-hero";
import { getRuns as getSpaceRuns } from "@/src/games/space/highscores";
import { getRuns as getAirRuns } from "@/src/games/air/highscores";
import { getRuns as getLandRuns } from "@/src/games/land/highscores";
import { getRuns as getInnardsRuns } from "@/src/games/innards/highscores";
import { getRuns as getHighSeasRuns } from "@/src/games/high-seas/highscores";
import { getRuns as getUnderwaterRuns } from "@/src/games/underwater/highscores";
import { getRuns as getBonusRuns } from "@/src/games/bonus/highscores";
import { useT } from "@/src/i18n";
import { useEntitlements } from "@/src/lib/entitlements";
import { livesForMode, useForgiveness } from "@/src/lib/forgiveness";
import type { Tier } from "@/src/lib/tier";
import { tierMeets } from "@/src/lib/tier";

const SHIPPING_TIERS: ReadonlySet<string> = new Set([
  "blueprint",
  "author",
  "studio",
  "carpet",
  // v5 "extant" — see note in /app/salihub/[slug]/play.tsx.
  "extant",
  // v6 "terra" — preview-mode allow-through.
  "terra",
]);

const TIER_VERSION: Record<string, string> = {
  blueprint: "V.1",
  author: "V.2",
  studio: "V.3",
  carpet: "V.4",
  extant: "V.5",
  terra: "V.6",
};
const TIER_NAME: Record<string, string> = {
  blueprint: "Blueprint",
  author: "Author",
  studio: "Studio",
  carpet: "Carpet",
  extant: "Extant",
  terra: "Terra",
};
function tierLabel(t: string): string {
  return TIER_VERSION[t] ? `${TIER_VERSION[t]} ${TIER_NAME[t]}` : String(t);
}

// Short "4h ago" / "2d ago" formatter for score rows. Falls back to
// an absolute date if the run is older than a week.
function relativeDate(iso: string): string {
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return "";
  const seconds = Math.max(1, Math.floor((Date.now() - then) / 1000));
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(then).toLocaleDateString();
}

type Run = {
  score: number;
  maxLevel: number;
  endedAt: string;
  reason: string;
  name?: string;
};

const RUN_LOADERS: Record<string, () => Promise<Run[]>> = {
  space: getSpaceRuns as () => Promise<Run[]>,
  air: getAirRuns as () => Promise<Run[]>,
  land: getLandRuns as () => Promise<Run[]>,
  innards: getInnardsRuns as () => Promise<Run[]>,
  "high-seas": getHighSeasRuns as () => Promise<Run[]>,
  underwater: getUnderwaterRuns as () => Promise<Run[]>,
  bonus: getBonusRuns as () => Promise<Run[]>,
};

// ---- Hero art -------------------------------------------------------------
// "scene" art is a full picture (sky, sea, room) and covers the hero.
// "object" art is a vehicle on its own; it floats on a soft stage
// gradient tinted to the game's world.
type HeroSpec = {
  kind: "scene" | "object";
  /** viewBox aspect (w / h) of the art component. */
  aspect: number;
  /** Colour behind the status bar / at the art's top edge. */
  top: string;
  /** Light status-bar text over dark art. */
  dark?: boolean;
  /** Object art only: stage gradient and size. */
  stage?: [string, string, string];
  scale?: number;
  nudge?: number;
  /** Per-game accents for the sheet. */
  iconTop: string;
  ink: string;
  wash: string;
};

const HERO: Record<string, HeroSpec> = {
  space: {
    kind: "scene",
    aspect: 280 / 220,
    top: "#06020F",
    dark: true,
    iconTop: "#4B46A8",
    ink: "#3B358F",
    wash: "#E6E5F5",
  },
  air: {
    kind: "object",
    aspect: 320 / 200,
    top: "#BFE1F7",
    stage: ["#BFE1F7", "#DDEFFA", "#F4F1EA"],
    scale: 0.92,
    nudge: 0,
    iconTop: "#38A3DA",
    ink: "#0369A1",
    wash: "#E0F0FA",
  },
  land: {
    kind: "object",
    aspect: 1000 / 560,
    top: "#DCEEDD",
    stage: ["#DCEEDD", "#ECF3E3", "#F3EEE2"],
    scale: 1.12,
    nudge: 0,
    iconTop: "#4CB36E",
    ink: "#15803D",
    wash: "#E2F3E7",
  },
  innards: {
    kind: "object",
    aspect: 280 / 160,
    top: "#F8DEC0",
    stage: ["#F8DEC0", "#FAE9D4", "#F6EEE3"],
    scale: 0.9,
    nudge: 0,
    iconTop: "#E08A3C",
    ink: "#A44D08",
    wash: "#FBEBD8",
  },
  "high-seas": {
    kind: "scene",
    aspect: 280 / 160,
    top: "#DFF2FE",
    iconTop: "#3AA89E",
    ink: "#0F766E",
    wash: "#DDF3F0",
  },
  underwater: {
    kind: "scene",
    aspect: 280 / 160,
    top: "#5FA4F9",
    dark: true,
    iconTop: "#5B8CF0",
    ink: "#1D4ED8",
    wash: "#E1E9FB",
  },
  bonus: {
    kind: "scene",
    aspect: 280 / 160,
    top: "#FEF3C6",
    iconTop: "#A879F5",
    ink: "#6D28D9",
    wash: "#EFE7FD",
  },
};

function HeroArt({
  game,
  width,
  height,
}: {
  game: SaliGame;
  width: number;
  height: number;
}) {
  switch (game.slug) {
    case "space":
      return <ShipLaunchpad width={width} height={height} igniting />;
    case "air":
      return <JetHero width={width} height={height} accent={game.accent} />;
    case "land":
      return <RacecarHero width={width} height={height} accent={game.accent} />;
    case "innards":
      return (
        <SubmersibleHero width={width} height={height} accent={game.accent} />
      );
    case "high-seas":
      return <BoatHero width={width} height={height} accent={game.accent} />;
    case "underwater":
      return (
        <SubHeroExterior width={width} height={height} accent={game.accent} />
      );
    case "bonus":
      return <BabyHero width={width} height={height} accent={game.accent} />;
    default:
      return null;
  }
}

/** Gentle idle float for object art; off when Reduce Motion is on. */
function useFloat(): Animated.Value {
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    let loop: Animated.CompositeAnimation | null = null;
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (cancelled || reduce) return;
        loop = Animated.loop(
          Animated.sequence([
            Animated.timing(v, {
              toValue: -5,
              duration: 2200,
              easing: Easing.inOut(Easing.sin),
              useNativeDriver: true,
            }),
            Animated.timing(v, {
              toValue: 0,
              duration: 2200,
              easing: Easing.inOut(Easing.sin),
              useNativeDriver: true,
            }),
          ]),
        );
        loop.start();
      });
    return () => {
      cancelled = true;
      loop?.stop();
    };
  }, [v]);
  return v;
}

// ---- Small icons ------------------------------------------------------------
function ChevronLeft({ color }: { color: string }) {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
      <Path
        d="M15 18l-6-6 6-6"
        stroke={color}
        strokeWidth={2.4}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
function PlayGlyph() {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24">
      <Path
        d="M7 4.5v15a1 1 0 0 0 1.5.9l12-7.5a1 1 0 0 0 0-1.8l-12-7.5A1 1 0 0 0 7 4.5z"
        fill="#FFFFFF"
      />
    </Svg>
  );
}
function HeartGlyph({ color, filled }: { color: string; filled: boolean }) {
  return (
    <Svg width={16} height={16} viewBox="0 0 24 24">
      <Path
        d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"
        fill={filled ? "#E06A55" : "none"}
        stroke={color}
        strokeWidth={2.2}
        strokeLinejoin="round"
      />
    </Svg>
  );
}
function BoltGlyph({ color }: { color: string }) {
  return (
    <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
      <Path
        d="M13 2L4 14h7l-1 8 9-12h-7z"
        stroke={color}
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
function ClockGlyph() {
  return (
    <Svg width={17} height={17} viewBox="0 0 24 24" fill="none">
      <Circle cx={12} cy={12} r={9} stroke={hub.inkFaint} strokeWidth={2.2} />
      <Path
        d="M12 7v5l3 2"
        stroke={hub.inkFaint}
        strokeWidth={2.2}
        strokeLinecap="round"
      />
    </Svg>
  );
}
function LockGlyph() {
  return (
    <Svg width={17} height={17} viewBox="0 0 24 24" fill="none">
      <Rect
        x={5}
        y={11}
        width={14}
        height={10}
        rx={2.5}
        stroke="#FFFFFF"
        strokeWidth={2.2}
      />
      <Path
        d="M8 11V8a4 4 0 0 1 8 0v3"
        stroke="#FFFFFF"
        strokeWidth={2.2}
        strokeLinecap="round"
      />
    </Svg>
  );
}
function TrophyGlyph({ color }: { color: string }) {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none">
      <Path
        d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z M7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

// ---- Segmented forgiveness control -----------------------------------------
function ForgivenessSegment({
  mode,
  onChange,
  slug,
  highLabel,
  lowLabel,
  a11yLabel,
}: {
  mode: "high" | "low";
  onChange: (m: "high" | "low") => void;
  slug: string;
  highLabel: string;
  lowLabel: string;
  a11yLabel: string;
}) {
  const [trackW, setTrackW] = useState(0);
  const [x] = useState(() => new Animated.Value(mode === "high" ? 0 : 1));
  useEffect(() => {
    Animated.timing(x, {
      toValue: mode === "high" ? 0 : 1,
      duration: 220,
      easing: Easing.bezier(0.3, 0.7, 0.2, 1),
      useNativeDriver: true,
    }).start();
  }, [mode, x]);
  const thumbW = Math.max(0, (trackW - 6) / 2);
  const translateX = x.interpolate({
    inputRange: [0, 1],
    outputRange: [0, thumbW],
  });
  const onLayout = (e: LayoutChangeEvent) => {
    const w = Math.round(e.nativeEvent.layout.width);
    setTrackW((prev) => (Math.abs(prev - w) > 1 ? w : prev));
  };
  const isHigh = mode === "high";
  return (
    <View
      style={styles.segTrack}
      onLayout={onLayout}
      accessibilityRole="radiogroup"
      accessibilityLabel={a11yLabel}
      testID={`game-forgiveness-${slug}`}
    >
      {trackW > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.segThumb,
            { width: thumbW, transform: [{ translateX }] },
          ]}
        />
      ) : null}
      <Pressable
        style={styles.segCell}
        onPress={() => {
          feel("select");
          onChange("high");
        }}
        accessibilityRole="radio"
        accessibilityState={{ checked: isHigh }}
        testID={`game-forgiveness-${slug}-high`}
      >
        <HeartGlyph color={isHigh ? hub.ink : hub.inkFaint} filled={isHigh} />
        <Text
          allowFontScaling={false}
          style={[styles.segText, { color: isHigh ? hub.ink : hub.inkFaint }]}
        >
          {highLabel}
        </Text>
      </Pressable>
      <Pressable
        style={styles.segCell}
        onPress={() => {
          feel("select");
          onChange("low");
        }}
        accessibilityRole="radio"
        accessibilityState={{ checked: !isHigh }}
        testID={`game-forgiveness-${slug}-low`}
      >
        <BoltGlyph color={!isHigh ? hub.ink : hub.inkFaint} />
        <Text
          allowFontScaling={false}
          style={[styles.segText, { color: !isHigh ? hub.ink : hub.inkFaint }]}
        >
          {lowLabel}
        </Text>
      </Pressable>
    </View>
  );
}

// ---- Screen -----------------------------------------------------------------
export default function SalihubGameScreen() {
  const t = useT();
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const ent = useEntitlements();
  const game = gameBySlug(String(slug ?? ""));
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();
  const fontsReady = useHubFonts();
  const float = useFloat();

  // Per-game forgiveness. Safe to call before `game` resolves.
  const forgiveness = useForgiveness(String(slug ?? ""));

  // Local high scores, refreshed on every focus so a finished run
  // shows up when the writer comes back from the game.
  const [runs, setRuns] = useState<Run[] | null>(null);
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      const load = game ? RUN_LOADERS[game.slug] : undefined;
      if (load) {
        load()
          .then((r) => {
            if (!cancelled) setRuns(r);
          })
          .catch(() => {
            if (!cancelled) setRuns([]);
          });
      } else {
        setRuns(null);
      }
      return () => {
        cancelled = true;
      };
    }, [game]),
  );

  // Light status-bar text over dark art; restore the app default
  // (dark text) when leaving.
  const darkHero = game ? !!HERO[game.slug]?.dark : false;
  useFocusEffect(
    useCallback(() => {
      if (!darkHero) return undefined;
      StatusBar.setBarStyle("light-content", true);
      return () => StatusBar.setBarStyle("dark-content", true);
    }, [darkHero]),
  );

  // Living scenes only animate while this screen is focused.
  const [focused, setFocused] = useState(true);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );

  // Soft 7-second theme, once per entry from the hub.
  useGameIntro(game?.slug);

  const [barH, setBarH] = useState(0);
  const onBarLayout = useCallback((e: LayoutChangeEvent) => {
    const h = Math.round(e.nativeEvent.layout.height);
    setBarH((prev) => (Math.abs(prev - h) > 1 ? h : prev));
  }, []);

  const goBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace("/salihub" as never);
  }, []);

  if (!fontsReady) {
    return (
      <View style={[styles.screen, styles.center]}>
        <Stack.Screen options={{ headerShown: false }} />
        <ActivityIndicator color={hub.brand} />
      </View>
    );
  }

  if (!game) {
    return (
      <View style={[styles.screen, styles.center, { paddingTop: insets.top }]}>
        <Stack.Screen options={{ headerShown: false }} />
        <Text style={styles.missingTitle}>{t("salihubGame.unknownTitle")}</Text>
        <Text style={styles.missingCopy}>{t("salihubGame.unknownCopy")}</Text>
        <Pressable
          style={styles.missingBtn}
          onPress={withFeel(() => router.replace("/salihub" as never))}
          accessibilityRole="button"
        >
          <ChevronLeft color={hub.brand} />
          <Text style={styles.missingBtnText}>
            {t("salihubGame.backToHub")}
          </Text>
        </Pressable>
      </View>
    );
  }

  const spec = HERO[game.slug] ?? HERO.bonus;
  const LivingScene = LIVING_HEROES[game.slug];
  const unlocked =
    SHIPPING_TIERS.has(game.tier) &&
    tierMeets(ent.effectiveTier, game.tier as Tier);
  const playable = unlocked && game.status === "ready";
  const state: "play" | "soon" | "locked" = playable
    ? "play"
    : unlocked
      ? "soon"
      : "locked";

  // ---- Layout numbers ----
  const W = Math.min(winW, 600);
  const small = winH < 700;
  const artH = small ? 236 : 286;
  const heroH = insets.top + artH;
  const index = SALIHUB_GAMES.findIndex((g) => g.slug === game.slug);
  const best = runs && runs.length > 0 ? runs[0] : null;
  const mode = forgiveness.mode;
  const lives = livesForMode(mode);
  const P = "salihubGame.page";

  // Scene art covers the hero (cropping the sides if needed).
  const sceneW = Math.max(winW, artH * spec.aspect);
  const sceneH = sceneW / spec.aspect;
  // Object art floats centred on its stage.
  const objW = Math.round((small ? 0.6 : 0.68) * W * (spec.scale ?? 1));
  const objH = objW / spec.aspect;
  const objTop = insets.top + Math.max(16, (artH - 28 - objH) / 2);

  const facts = [
    {
      key: "tier",
      label: t(`${P}.factTier`),
      value: TIER_VERSION[game.tier] ?? "—",
      sub: unlocked
        ? (TIER_NAME[game.tier] ?? game.tier)
        : t(`${P}.lockedTier`, { tier: TIER_NAME[game.tier] ?? game.tier }),
      color: unlocked ? hub.ink : hub.inkFaint,
    },
    {
      key: "lives",
      label: t(`${P}.factLives`),
      value: String(lives),
      sub:
        mode === "high" ? t(`${P}.highForgiveness`) : t(`${P}.lowForgiveness`),
      color: hub.ink,
    },
    {
      key: "best",
      label: t(`${P}.factBest`),
      value: best ? best.score.toLocaleString() : "—",
      sub: best
        ? t(`${P}.level`, { level: best.maxLevel })
        : t(`${P}.noRunsShort`),
      color: best ? spec.ink : hub.disabled,
    },
  ];

  return (
    <View style={styles.screen} testID={`salihub-game-${game.slug}`}>
      <Stack.Screen options={{ headerShown: false }} />
      <ScrollView
        style={styles.screen}
        contentContainerStyle={{ alignItems: "center" }}
        showsVerticalScrollIndicator={false}
        contentInsetAdjustmentBehavior="never"
      >
        {/* ===== Hero ===== */}
        <View
          style={[
            styles.hero,
            { height: heroH, width: winW, backgroundColor: spec.top },
          ]}
        >
          {LivingScene ? (
            <LivingScene
              width={winW}
              height={heroH}
              topInset={insets.top}
              bottomCover={28}
              accent={game.accent}
              active={focused}
            />
          ) : spec.kind === "scene" ? (
            <>
              <View
                pointerEvents="none"
                style={{
                  position: "absolute",
                  top: insets.top + (artH - sceneH) / 2,
                  left: (winW - sceneW) / 2,
                }}
              >
                <HeroArt game={game} width={sceneW} height={sceneH} />
              </View>
              <LinearGradient
                pointerEvents="none"
                colors={[spec.top, spec.top, `${spec.top}00`]}
                locations={[0, insets.top / (insets.top + 36), 1]}
                style={[styles.topFade, { height: insets.top + 36 }]}
              />
            </>
          ) : (
            <>
              <LinearGradient
                pointerEvents="none"
                colors={spec.stage ?? [spec.top, spec.top, hub.ground]}
                locations={[0, 0.55, 1]}
                style={StyleSheet.absoluteFill}
              />
              <Animated.View
                pointerEvents="none"
                style={{
                  position: "absolute",
                  top: objTop + (spec.nudge ?? 0),
                  left: (winW - objW) / 2,
                  transform: [{ translateY: float }],
                }}
              >
                <HeroArt game={game} width={objW} height={objH} />
              </Animated.View>
            </>
          )}
        </View>

        {/* ===== Sheet ===== */}
        <View style={[styles.sheet, { width: winW, paddingBottom: barH + 28 }]}>
          <View style={{ width: W - 40, maxWidth: 520 }}>
            {/* Identity */}
            <View style={styles.idRow}>
              <LinearGradient
                colors={[spec.iconTop, game.accent]}
                start={{ x: 0.15, y: 0 }}
                end={{ x: 0.85, y: 1 }}
                style={[
                  styles.iconTile,
                  { boxShadow: `0px 6px 14px ${game.accent}47` },
                ]}
              >
                <Text allowFontScaling={false} style={styles.iconLetter}>
                  {game.letter}
                </Text>
              </LinearGradient>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text
                  allowFontScaling={false}
                  style={[styles.eyebrow, { color: spec.ink }]}
                >
                  {t(`${P}.eyebrow`, {
                    n: index + 1,
                    total: SALIHUB_GAMES.length,
                  })}
                </Text>
                <Text
                  style={[
                    styles.title,
                    { fontSize: game.title.length > 12 ? 26 : 30 },
                  ]}
                  numberOfLines={2}
                  accessibilityRole="header"
                >
                  {game.title}
                </Text>
                <Text style={styles.tagline} numberOfLines={2}>
                  {t(`saliGame.${game.slug}.tagline`)}
                </Text>
              </View>
            </View>

            {/* At a glance */}
            <View style={styles.facts}>
              {facts.map((f, i) => (
                <View
                  key={f.key}
                  style={[styles.fact, i > 0 && styles.factDivider]}
                  accessible
                  accessibilityLabel={`${f.label}: ${f.value}, ${f.sub}`}
                >
                  <Text allowFontScaling={false} style={styles.factLabel}>
                    {f.label}
                  </Text>
                  <Text
                    allowFontScaling={false}
                    style={[styles.factValue, { color: f.color }]}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                  >
                    {f.value}
                  </Text>
                  <Text
                    allowFontScaling={false}
                    style={styles.factSub}
                    numberOfLines={1}
                  >
                    {f.sub}
                  </Text>
                </View>
              ))}
            </View>

            {/* About */}
            <View style={styles.section}>
              <Text style={styles.h2}>{t(`${P}.about`)}</Text>
              <Text style={styles.body}>{t(`saliGame.${game.slug}.hero`)}</Text>
            </View>

            {/* Forgiveness */}
            <View style={styles.section} testID="game-forgiveness-row">
              <Text style={styles.h2}>{t(`${P}.forgiveness`)}</Text>
              <View style={{ marginTop: 10 }}>
                <ForgivenessSegment
                  mode={mode}
                  onChange={(m) => {
                    void forgiveness.setMode(m);
                  }}
                  slug={game.slug}
                  highLabel={t(`${P}.forgHigh`)}
                  lowLabel={t(`${P}.forgLow`)}
                  a11yLabel={t("salihubGame.forgivenessFor", {
                    title: game.title,
                  })}
                />
              </View>
              <Text style={styles.note}>
                {mode === "high"
                  ? t(`${P}.forgNoteHigh`)
                  : t(`${P}.forgNoteLow`)}
              </Text>
            </View>

            {/* High scores */}
            <View style={styles.section}>
              <View style={styles.scoresHead}>
                <Text style={styles.h2}>{t(`${P}.scores`)}</Text>
                {best ? (
                  <Text style={styles.scoresMeta}>{t(`${P}.onThisPhone`)}</Text>
                ) : null}
              </View>
              <View style={styles.card}>
                {runs && runs.length > 0 ? (
                  runs.slice(0, 3).map((r, i) => {
                    const runName =
                      typeof r.name === "string" ? r.name.trim() : "";
                    return (
                      <View
                        key={`${r.endedAt}-${i}`}
                        style={[styles.runRow, i > 0 && styles.runDivider]}
                      >
                        <View
                          style={[
                            styles.rank,
                            {
                              backgroundColor:
                                i === 0 ? game.accent : "#F3EADF",
                            },
                          ]}
                        >
                          <Text
                            allowFontScaling={false}
                            style={[
                              styles.rankText,
                              { color: i === 0 ? "#FFFFFF" : hub.inkMuted },
                            ]}
                          >
                            {i === 0 ? "★" : String(i + 1)}
                          </Text>
                        </View>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={styles.runScore}>
                            {r.score.toLocaleString()}
                          </Text>
                          {runName.length > 0 ? (
                            <Text style={styles.runName} numberOfLines={1}>
                              “{runName}”
                            </Text>
                          ) : null}
                        </View>
                        <View style={{ alignItems: "flex-end" }}>
                          <Text style={styles.runMeta}>
                            {t(`${P}.level`, { level: r.maxLevel })}
                          </Text>
                          <Text style={styles.runWhen}>
                            {relativeDate(r.endedAt)}
                          </Text>
                        </View>
                      </View>
                    );
                  })
                ) : (
                  <View style={styles.emptyRow}>
                    <View
                      style={[styles.emptyIcon, { backgroundColor: spec.wash }]}
                    >
                      <TrophyGlyph color={spec.ink} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.emptyTitle}>
                        {t(`${P}.noRunsTitle`)}
                      </Text>
                      <Text style={styles.emptyBody}>
                        {t(`${P}.noRunsBody`)}
                      </Text>
                    </View>
                  </View>
                )}
              </View>
            </View>
          </View>
        </View>
      </ScrollView>

      {/* ===== Floating back button (the only back control) ===== */}
      <Pressable
        onPress={withFeel(goBack)}
        accessibilityRole="button"
        accessibilityLabel={t(`${P}.a11yBack`)}
        hitSlop={8}
        testID="salihub-game-back"
        style={({ pressed }) => [
          styles.back,
          {
            top: insets.top + 6,
            backgroundColor: darkHero
              ? "rgba(18,14,40,0.48)"
              : "rgba(255,255,255,0.82)",
            borderColor: darkHero
              ? "rgba(255,255,255,0.2)"
              : "rgba(255,255,255,0.95)",
            transform: [{ scale: pressed ? 0.94 : 1 }],
          },
        ]}
      >
        <ChevronLeft color={darkHero ? "#FFFFFF" : hub.ink} />
      </Pressable>

      {/* ===== Sticky action bar ===== */}
      <View
        onLayout={onBarLayout}
        style={[styles.bar, { paddingBottom: Math.max(14, insets.bottom) }]}
      >
        <View style={{ width: W - 40, maxWidth: 520, alignSelf: "center" }}>
          {state === "play" ? (
            <Pressable
              onPress={() => {
                feel("commit");
                markEnteringGame(game.slug);
                router.push(`/salihub/${game.slug}/play` as never);
              }}
              accessibilityRole="button"
              accessibilityLabel={t(`${P}.a11yPlay`, { title: game.title })}
              testID={`salihub-play-${game.slug}`}
              style={({ pressed }) => [
                styles.primary,
                {
                  backgroundColor: game.accent,
                  boxShadow: `0px 8px 18px ${game.accent}47`,
                  transform: [{ scale: pressed ? 0.97 : 1 }],
                },
              ]}
            >
              <PlayGlyph />
              <Text allowFontScaling={false} style={styles.primaryText}>
                {t("salihubGame.play")}
              </Text>
            </Pressable>
          ) : state === "soon" ? (
            <>
              <View style={styles.soonRow}>
                <View style={styles.soonPill}>
                  <ClockGlyph />
                  <Text allowFontScaling={false} style={styles.soonText}>
                    {t("salihubGame.comingSoon")}
                  </Text>
                </View>
                <Pressable
                  onPress={() => {
                    feel("tap");
                    markEnteringGame(game.slug);
                    router.push(`/salihub/${game.slug}/play` as never);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={t(`${P}.a11yPreview`)}
                  testID={`salihub-preview-${game.slug}`}
                  style={({ pressed }) => [
                    styles.previewBtn,
                    {
                      borderColor: game.accent,
                      transform: [{ scale: pressed ? 0.96 : 1 }],
                    },
                  ]}
                >
                  <Text
                    allowFontScaling={false}
                    style={[styles.previewText, { color: spec.ink }]}
                  >
                    {t(`${P}.preview`)}
                  </Text>
                </Pressable>
              </View>
              <Text style={styles.barNote}>{t(`${P}.soonNote`)}</Text>
            </>
          ) : (
            <>
              <Pressable
                onPress={withFeel(() => router.push("/versions" as never))}
                accessibilityRole="button"
                testID={`salihub-upgrade-${game.slug}`}
                style={({ pressed }) => [
                  styles.primary,
                  {
                    backgroundColor: hub.ink,
                    transform: [{ scale: pressed ? 0.97 : 1 }],
                  },
                ]}
              >
                <LockGlyph />
                <Text allowFontScaling={false} style={styles.lockText}>
                  {t(`${P}.unlockWith`, { tier: tierLabel(game.tier) })}
                </Text>
              </Pressable>
              <Text style={styles.barNote}>
                {t(`${P}.youreOn`, {
                  current: tierLabel(ent.effectiveTier),
                  tier: tierLabel(game.tier),
                })}
              </Text>
            </>
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: hub.ground },
  center: { alignItems: "center", justifyContent: "center", gap: 10 },
  hero: { overflow: "hidden" },
  topFade: { position: "absolute", left: 0, right: 0, top: 0 },
  sheet: {
    marginTop: -28,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    backgroundColor: hub.ground,
    paddingTop: 22,
    alignItems: "center",
    boxShadow: "0px -6px 20px rgba(40, 20, 10, 0.10)",
  },
  idRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  iconTile: {
    width: 64,
    height: 64,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  iconLetter: {
    ...font.display,
    fontSize: 34,
    lineHeight: 40,
    color: "#FFFFFF",
  },
  eyebrow: { ...font.bodyHeavy, fontSize: 11, letterSpacing: 1.2 },
  title: { ...font.display, color: hub.ink, marginTop: 2, lineHeight: 34 },
  tagline: { ...font.body, fontSize: 15, color: hub.inkFaint, marginTop: 2 },
  facts: {
    flexDirection: "row",
    marginTop: 20,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: hub.line,
  },
  fact: { flex: 1, alignItems: "center", paddingHorizontal: 4 },
  factDivider: { borderLeftWidth: 1, borderLeftColor: hub.line },
  factLabel: {
    ...font.bodyHeavy,
    fontSize: 11,
    letterSpacing: 0.8,
    color: hub.inkFaint,
  },
  factValue: {
    ...font.displaySemi,
    fontSize: 21,
    lineHeight: 27,
    marginTop: 2,
  },
  factSub: { ...font.body, fontSize: 12, color: hub.inkFaint },
  section: { marginTop: 24 },
  h2: { ...font.bodyHeavy, fontSize: 18, color: hub.ink },
  body: {
    ...font.body,
    fontSize: 15,
    lineHeight: 23,
    color: hub.inkSoft,
    marginTop: 6,
  },
  note: { ...font.body, fontSize: 13, color: hub.inkFaint, marginTop: 8 },
  segTrack: {
    flexDirection: "row",
    height: 44,
    padding: 3,
    borderRadius: 13,
    backgroundColor: "#EFE3D4",
  },
  segThumb: {
    position: "absolute",
    top: 3,
    bottom: 3,
    left: 3,
    borderRadius: 10,
    backgroundColor: "#FFFFFF",
    boxShadow: "0px 2px 6px rgba(60, 30, 10, 0.14)",
  },
  segCell: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
  },
  segText: { ...font.bodyHeavy, fontSize: 15 },
  scoresHead: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
  },
  scoresMeta: { ...font.bodyBold, fontSize: 13, color: hub.inkFaint },
  card: {
    marginTop: 10,
    borderRadius: 16,
    backgroundColor: hub.card,
    borderWidth: 1,
    borderColor: "#EFE3D4",
    overflow: "hidden",
  },
  runRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  runDivider: { borderTopWidth: 1, borderTopColor: "#F1E6D9" },
  rank: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  rankText: { ...font.bodyHeavy, fontSize: 13 },
  runScore: { ...font.displaySemi, fontSize: 18, color: hub.ink },
  runName: { ...font.bodyBold, fontSize: 13, color: hub.inkFaint },
  runMeta: { ...font.bodyBold, fontSize: 13, color: hub.inkFaint },
  runWhen: { ...font.body, fontSize: 13, color: hub.inkFaint },
  emptyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
  },
  emptyIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyTitle: { ...font.bodyHeavy, fontSize: 15, color: hub.ink },
  emptyBody: { ...font.body, fontSize: 13, color: hub.inkFaint },
  back: {
    position: "absolute",
    left: 16,
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    boxShadow: "0px 2px 10px rgba(30, 15, 5, 0.14)",
  },
  bar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: 12,
    backgroundColor: "rgba(251, 243, 232, 0.96)",
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(214, 190, 165, 0.8)",
  },
  primary: {
    height: 54,
    borderRadius: 27,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  primaryText: { ...font.bodyHeavy, fontSize: 18, color: "#FFFFFF" },
  lockText: { ...font.bodyHeavy, fontSize: 16, color: "#FFFFFF" },
  soonRow: { flexDirection: "row", gap: 10 },
  soonPill: {
    flex: 1,
    height: 54,
    borderRadius: 27,
    backgroundColor: "#EFE3D4",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  soonText: { ...font.bodyHeavy, fontSize: 16, color: hub.inkFaint },
  previewBtn: {
    height: 54,
    paddingHorizontal: 18,
    borderRadius: 27,
    borderWidth: 1.5,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  previewText: { ...font.bodyHeavy, fontSize: 15 },
  barNote: {
    ...font.body,
    fontSize: 12,
    color: hub.inkFaint,
    textAlign: "center",
    marginTop: 8,
  },
  missingTitle: { ...font.display, fontSize: 22, color: hub.ink },
  missingCopy: {
    ...font.body,
    fontSize: 15,
    color: hub.inkFaint,
    textAlign: "center",
    paddingHorizontal: 32,
  },
  missingBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  missingBtnText: { ...font.bodyHeavy, fontSize: 15, color: hub.brand },
});
