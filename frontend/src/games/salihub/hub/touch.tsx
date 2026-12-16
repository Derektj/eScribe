// SALIHUB hub — the cards you touch.
// -----------------------------------------------------------------
// Pick tiles, the hold-to-peek card, "Jump back in", the poster
// carousel, the forgiveness switch and the scrubbable tier path.
//
// House rules for everything in this file:
//   • One curve. Springs share SPRING; timed moves use EASE.
//   • Motion runs on the native driver (transform and opacity only),
//     so the JS thread stays free while you swipe.
//   • Each gesture gets one haptic from feel.ts, never a buzz.
//   • Reduce Motion stops every loop; gestures still respond.
//   • No new colours: the cream set plus each game's own accent and
//     wash.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { BlurView } from "expo-blur";
import { LinearGradient } from "expo-linear-gradient";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Animated,
  Dimensions,
  Easing,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type PanResponderInstance,
  type LayoutChangeEvent,
} from "react-native";
import Svg, {
  Circle,
  Defs,
  Path,
  RadialGradient,
  Stop,
} from "react-native-svg";

import type { SaliGame } from "@/src/games/registry";
import { useT } from "@/src/i18n";
import { ArtStage, HERO, HeroArt } from "../art";
import { feel } from "../feel";
import { useReduceMotion } from "../heroes/motion";
import type { GameStat } from "./stats";
import { font, hub } from "./theme";

const SPRING = { damping: 18, stiffness: 220, mass: 0.8 } as const;
const EASE = Easing.bezier(0.2, 0.8, 0.2, 1);

const washOf = (slug: string) => HERO[slug]?.wash ?? hub.wash;
const inkOf = (slug: string, fallback: string) => HERO[slug]?.ink ?? fallback;

// ---------------------------------------------------------------
// Small pieces
// ---------------------------------------------------------------

export function SectionHead({
  eyebrow,
  title,
  body,
}: {
  eyebrow: string;
  title: string;
  body?: string;
}) {
  return (
    <View style={styles.head}>
      <Text style={styles.eyebrow}>{eyebrow}</Text>
      <Text style={styles.title} accessibilityRole="header">
        {title}
      </Text>
      {body ? <Text style={styles.body}>{body}</Text> : null}
    </View>
  );
}

function PlayGlyph({ size = 14, color = "#FFFFFF" }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M8 5v14l11-7z" fill={color} />
    </Svg>
  );
}

function ChevronGlyph({ color = hub.ink }) {
  return (
    <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
      <Path
        d="M9 6l6 6-6 6"
        stroke={color}
        strokeWidth={2.4}
        strokeLinecap="round"
      />
    </Svg>
  );
}

function Heart({ size = 18, color = hub.heart }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d="M12 21s-7.5-4.6-9.5-9.3C1.1 8.3 3.3 5 6.7 5c2 0 3.5 1.1 5.3 3 1.8-1.9 3.3-3 5.3-3 3.4 0 5.6 3.3 4.2 6.7C19.5 16.4 12 21 12 21z"
        fill={color}
      />
    </Svg>
  );
}

// "Tap to play · Hold for more" shows until the first hold, then
// stays hidden on this phone.
const HINT_KEY = "salihub.hub.peekHint.v1";
let hintSeen: boolean | null = null;
export function usePeekHint(): [boolean, () => void] {
  const [seen, setSeen] = useState(hintSeen ?? true);
  useEffect(() => {
    if (hintSeen != null) return;
    AsyncStorage.getItem(HINT_KEY)
      .then((v) => {
        hintSeen = v === "1";
        setSeen(hintSeen);
      })
      .catch(() => {});
  }, []);
  const markSeen = () => {
    if (hintSeen) return;
    hintSeen = true;
    setSeen(true);
    AsyncStorage.setItem(HINT_KEY, "1").catch(() => {});
  };
  return [!seen, markSeen];
}

// ---------------------------------------------------------------
// Pick tile: leans toward your finger, tap to play, hold to peek
// ---------------------------------------------------------------

export function PickTile({
  game,
  best,
  height,
  showBest,
  showTitle = false,
  flash,
  sheenDelay,
  onTap,
  onHold,
  testID,
}: {
  game: SaliGame;
  best: string | null;
  height: number;
  showBest: boolean;
  /** Wide tiles (2 or 3 slots) also name the game. */
  showTitle?: boolean;
  flash: boolean;
  sheenDelay: number;
  onTap: () => void;
  onHold: () => void;
  testID?: string;
}) {
  const t = useT();
  const reduce = useReduceMotion();
  const [w, setW] = useState(0);
  const [v] = useState(() => ({
    rx: new Animated.Value(0),
    ry: new Animated.Value(0),
    press: new Animated.Value(0),
    gx: new Animated.Value(0),
    gy: new Animated.Value(0),
    glare: new Animated.Value(0),
    sheen: new Animated.Value(0),
  }));

  // A soft sheen crosses the tile every few seconds, each tile in turn.
  useEffect(() => {
    if (reduce || w === 0) return;
    v.sheen.setValue(0);
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v.sheen, {
          toValue: 1,
          duration: 1100,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(v.sheen, {
          toValue: 0,
          duration: 0,
          useNativeDriver: true,
        }),
        Animated.delay(6400),
      ]),
    );
    const id = setTimeout(() => loop.start(), sheenDelay);
    return () => {
      clearTimeout(id);
      loop.stop();
    };
  }, [reduce, w, sheenDelay, v.sheen]);

  const aim = (e: GestureResponderEvent) => {
    if (w === 0) return;
    const { locationX, locationY } = e.nativeEvent;
    const px = Math.max(0, Math.min(1, locationX / w));
    const py = Math.max(0, Math.min(1, locationY / height));
    v.rx.setValue((0.5 - py) * 2);
    v.ry.setValue((px - 0.5) * 2);
    v.gx.setValue(locationX);
    v.gy.setValue(locationY);
  };
  const settle = (toPress: number) => {
    Animated.parallel([
      Animated.spring(v.rx, { toValue: 0, ...SPRING, useNativeDriver: true }),
      Animated.spring(v.ry, { toValue: 0, ...SPRING, useNativeDriver: true }),
      Animated.spring(v.press, {
        toValue: toPress,
        ...SPRING,
        useNativeDriver: true,
      }),
      Animated.timing(v.glare, {
        toValue: 0,
        duration: 260,
        easing: EASE,
        useNativeDriver: true,
      }),
    ]).start();
  };

  // The lean is drawn in 2D only: a 3D tilt (perspective + rotate)
  // puts the tile in its own 3D space on iOS, and while the page
  // scrolls that layer can slice across and hide the rest of the
  // screen. A small nudge toward the finger, the art drifting the
  // other way and the soft light give the same feel safely.
  const nudgeX = v.ry.interpolate({
    inputRange: [-1, 1],
    outputRange: [-1.5, 1.5],
  });
  const nudgeY = v.rx.interpolate({
    inputRange: [-1, 1],
    outputRange: [1.5, -1.5],
  });
  const scale = v.press.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 0.965],
  });
  // The art slides a touch the other way, so the tile has depth.
  const artX = v.ry.interpolate({ inputRange: [-1, 1], outputRange: [4, -4] });
  const artY = v.rx.interpolate({ inputRange: [-1, 1], outputRange: [-3, 3] });
  const sheenX = v.sheen.interpolate({
    inputRange: [0, 1],
    outputRange: [-w * 0.9, w * 1.5],
  });
  const G = 110; // glare size
  const glareX = Animated.subtract(v.gx, G / 2);
  const glareY = Animated.subtract(v.gy, G / 2);
  const artH = height * 1.25;

  return (
    <Animated.View
      onLayout={(e: LayoutChangeEvent) =>
        setW(Math.round(e.nativeEvent.layout.width))
      }
      style={{
        height,
        transform: [{ translateX: nudgeX }, { translateY: nudgeY }, { scale }],
      }}
    >
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={t("salihub.hub.a11yTile", { title: game.title })}
        accessibilityHint={t("salihub.hub.a11yTileHint")}
        onPressIn={(e) => {
          aim(e);
          Animated.parallel([
            Animated.spring(v.press, {
              toValue: 1,
              ...SPRING,
              useNativeDriver: true,
            }),
            Animated.timing(v.glare, {
              toValue: 1,
              duration: 160,
              useNativeDriver: true,
            }),
          ]).start();
        }}
        onTouchMove={aim}
        onPressOut={() => settle(0)}
        onPress={() => {
          feel("tap");
          onTap();
        }}
        delayLongPress={420}
        onLongPress={() => {
          feel("commit");
          settle(0);
          onHold();
        }}
        style={[
          styles.tile,
          {
            height,
            backgroundColor: game.accent,
            borderColor: flash ? hub.gold : "transparent",
            boxShadow: `0px 6px 14px ${game.accent}38`,
          },
        ]}
      >
        {/* Its own clipping layer: on iOS a moving child can escape a
            rounded parent's clip, so the art and its colour wash are
            cut to exactly the same rounded shape here. */}
        <View pointerEvents="none" style={styles.tileClip}>
          {w > 0 ? (
            <Animated.View
              style={{
                position: "absolute",
                left: -12,
                top: (height - artH) / 2,
                opacity: 0.62,
                transform: [{ translateX: artX }, { translateY: artY }],
              }}
            >
              <ArtStage game={game} width={w + 24} height={artH} fit={1.05} />
            </Animated.View>
          ) : null}
          <LinearGradient
            colors={[`${game.accent}22`, `${game.accent}D9`, game.accent]}
            locations={[0, 0.62, 1]}
            style={StyleSheet.absoluteFill}
          />
          {w > 0 && !reduce ? (
            <Animated.View
              style={[
                styles.sheen,
                {
                  width: w * 0.5,
                  transform: [{ translateX: sheenX }, { skewX: "-18deg" }],
                },
              ]}
            >
              <LinearGradient
                colors={[
                  "rgba(255,255,255,0)",
                  "rgba(255,255,255,0.26)",
                  "rgba(255,255,255,0)",
                ]}
                start={{ x: 0, y: 0.5 }}
                end={{ x: 1, y: 0.5 }}
                style={StyleSheet.absoluteFill}
              />
            </Animated.View>
          ) : null}
          <Animated.View
            style={{
              position: "absolute",
              width: G,
              height: G,
              opacity: v.glare,
              transform: [{ translateX: glareX }, { translateY: glareY }],
            }}
          >
            <Svg width={G} height={G}>
              <Defs>
                <RadialGradient id={`g-${game.slug}`} cx="50%" cy="50%" r="50%">
                  <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.34} />
                  <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
                </RadialGradient>
              </Defs>
              <Circle
                cx={G / 2}
                cy={G / 2}
                r={G / 2}
                fill={`url(#g-${game.slug})`}
              />
            </Svg>
          </Animated.View>
          <View style={styles.tileText}>
            <Text allowFontScaling={false} style={styles.tileLetter}>
              {showTitle ? game.title : game.letter}
            </Text>
            {showBest ? (
              <Text
                allowFontScaling={false}
                style={styles.tileBest}
                numberOfLines={1}
              >
                {best
                  ? t("salihub.hub.bestShort", { score: best })
                  : t("salihub.hub.newShort")}
              </Text>
            ) : null}
          </View>
        </View>
      </Pressable>
    </Animated.View>
  );
}

// ---------------------------------------------------------------
// Hold to peek: the page softens, the game lifts out
// ---------------------------------------------------------------

export function PeekCard({
  game,
  index,
  total,
  stat,
  onClose,
  onPlay,
  onPage,
}: {
  game: SaliGame | null;
  index: number;
  total: number;
  stat: GameStat | undefined;
  onClose: () => void;
  onPlay: (g: SaliGame) => void;
  onPage: (g: SaliGame) => void;
}) {
  const t = useT();
  const [pop] = useState(() => new Animated.Value(0));
  // Keep the last game while the card fades out.
  const [shown, setShown] = useState<SaliGame | null>(game);
  if (game && game !== shown) setShown(game);

  useEffect(() => {
    if (!game) return;
    pop.setValue(0);
    Animated.spring(pop, {
      toValue: 1,
      damping: 16,
      stiffness: 240,
      mass: 0.8,
      useNativeDriver: true,
    }).start();
  }, [game, pop]);

  const g = game ?? shown;
  if (!g) return null;
  const scale = pop.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] });
  const menuY = pop.interpolate({ inputRange: [0, 1], outputRange: [-8, 0] });
  const best = stat?.best != null ? stat.best.toLocaleString() : null;
  const stats = [
    best
      ? t("salihub.hub.bestShort", { score: best })
      : t("salihub.hub.noRuns"),
    stat && stat.topLevel > 0
      ? t("salihub.hub.levelShort", { level: stat.topLevel })
      : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <Modal
      supportedOrientations={["portrait", "landscape", "landscape-left", "landscape-right"]}
      visible={game != null}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel={t("salihub.hub.close")}
      >
        {Platform.OS === "ios" ? (
          <BlurView
            intensity={24}
            tint="light"
            style={StyleSheet.absoluteFill}
          />
        ) : null}
        <View style={[StyleSheet.absoluteFill, styles.peekScrim]} />
      </Pressable>
      <View style={styles.peekWrap} pointerEvents="box-none">
        <Animated.View
          style={[styles.peekCard, { opacity: pop, transform: [{ scale }] }]}
        >
          <ArtStage game={g} width={248} height={176} fit={0.86} />
          <View style={styles.peekInfo}>
            <Text
              style={[styles.peekEyebrow, { color: inkOf(g.slug, g.accent) }]}
            >
              {t("salihub.hub.gameN", { n: index + 1, total })}
            </Text>
            <Text style={styles.peekTitle} numberOfLines={1}>
              {g.title}
            </Text>
            <Text style={styles.peekStats} numberOfLines={1}>
              {stats}
            </Text>
          </View>
        </Animated.View>
        <Animated.View
          style={[
            styles.peekMenu,
            { opacity: pop, transform: [{ translateY: menuY }] },
          ]}
        >
          <Pressable
            onPress={() => {
              feel("commit");
              onPlay(g);
            }}
            accessibilityRole="button"
            testID="salihub-peek-play"
            style={({ pressed }) => [
              styles.peekRow,
              styles.peekRowLine,
              pressed && styles.peekRowPressed,
            ]}
          >
            <Text style={styles.peekRowText}>{t("salihub.hub.peekPlay")}</Text>
            <PlayGlyph size={15} color={hub.ink} />
          </Pressable>
          <Pressable
            onPress={() => {
              feel("tap");
              onPage(g);
            }}
            accessibilityRole="button"
            testID="salihub-peek-page"
            style={({ pressed }) => [
              styles.peekRow,
              pressed && styles.peekRowPressed,
            ]}
          >
            <Text style={[styles.peekRowText, { ...font.bodyBold }]}>
              {t("salihub.hub.peekPage")}
            </Text>
            <ChevronGlyph />
          </Pressable>
        </Animated.View>
      </View>
    </Modal>
  );
}

// ---------------------------------------------------------------
// Jump back in
// ---------------------------------------------------------------

export function JumpBackIn({
  game,
  level,
  best,
  ago,
  onPress,
}: {
  game: SaliGame;
  level: number;
  best: string | null;
  ago: string;
  onPress: () => void;
}) {
  const t = useT();
  const R = 20.5;
  const C = 2 * Math.PI * R;
  const done = Math.max(0.06, Math.min(1, level / 9));
  const ink = inkOf(game.slug, game.accent);
  const top = HERO[game.slug]?.iconTop ?? game.accent;
  const scene = HERO[game.slug]?.kind === "scene";
  const [w, setW] = useState(0);
  const artW = Math.round(w * 0.62);
  return (
    <Pressable
      onPress={() => {
        feel("tap");
        onPress();
      }}
      onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))}
      accessibilityRole="button"
      accessibilityLabel={t("salihub.hub.a11yJump", {
        title: game.title,
        level,
      })}
      testID="salihub-jump-back"
      style={({ pressed }) => [
        styles.jump,
        {
          backgroundColor: ink,
          boxShadow: `0px 10px 22px ${ink}40`,
          transform: [{ scale: pressed ? 0.98 : 1 }],
        },
      ]}
    >
      {/* The game's own colours, poured in: its picture on the right,
          melting into its deep ink on the left, under a soft gloss. */}
      <LinearGradient
        pointerEvents="none"
        colors={[top, game.accent, ink]}
        locations={[0, 0.45, 1]}
        start={{ x: 1, y: 0 }}
        end={{ x: 0, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      {w > 0 && scene ? (
        <View
          pointerEvents="none"
          style={{ position: "absolute", right: -12, top: -6 }}
        >
          <ArtStage game={game} width={artW + 24} height={JUMP_H + 12} />
        </View>
      ) : null}
      {w > 0 && !scene ? (
        // Vehicles float straight on the colour, with no stage box.
        <View
          pointerEvents="none"
          style={{ position: "absolute", right: 34, top: 10 }}
        >
          <HeroArt game={game} width={artW * 0.78} height={JUMP_H - 20} still />
        </View>
      ) : null}
      <LinearGradient
        pointerEvents="none"
        colors={[`${ink}FF`, `${ink}F7`, scene ? `${ink}33` : `${ink}00`]}
        locations={scene ? [0, 0.46, 1] : [0, 0.34, 0.72]}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={StyleSheet.absoluteFill}
      />
      <LinearGradient
        pointerEvents="none"
        colors={["rgba(255,255,255,0.30)", "rgba(255,255,255,0.06)", "rgba(255,255,255,0)"]}
        locations={[0, 0.48, 0.5]}
        style={StyleSheet.absoluteFill}
      />
      <View pointerEvents="none" style={styles.jumpRim} />

      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.jumpEyebrow}>{t("salihub.hub.jumpBack")}</Text>
        <Text style={styles.jumpTitle} numberOfLines={1}>
          {t("salihub.hub.jumpTitle", { title: game.title, level })}
        </Text>
        <Text style={styles.jumpMeta} numberOfLines={1}>
          {best
            ? `${t("salihub.hub.bestShort", { score: best })} · ${ago}`
            : ago}
        </Text>
      </View>
      <View style={styles.jumpBtn}>
        <Svg
          width={46}
          height={46}
          viewBox="0 0 46 46"
          style={{ position: "absolute", transform: [{ rotate: "-90deg" }] }}
        >
          <Circle
            cx={23}
            cy={23}
            r={R}
            fill="none"
            stroke="rgba(255,255,255,0.28)"
            strokeWidth={3}
          />
          <Circle
            cx={23}
            cy={23}
            r={R}
            fill="none"
            stroke="#FFFFFF"
            strokeWidth={3}
            strokeLinecap="round"
            strokeDasharray={`${C} ${C}`}
            strokeDashoffset={C * (1 - done)}
          />
        </Svg>
        <View style={styles.jumpBtnCore}>
          <PlayGlyph size={13} color={ink} />
        </View>
      </View>
    </Pressable>
  );
}

const JUMP_H = 116;

// ---------------------------------------------------------------
// Seven games: poster carousel
// ---------------------------------------------------------------

const POSTER_GAP = 12;
const POSTER_H = 340;

export function PosterCarousel({
  games,
  picks,
  stats,
  width,
  onOpen,
}: {
  games: readonly SaliGame[];
  picks: readonly string[];
  stats: Record<string, GameStat>;
  width: number;
  onOpen: (g: SaliGame) => void;
}) {
  const t = useT();
  const reduce = useReduceMotion();
  const cardW = Math.min(272, width - 88);
  const step = cardW + POSTER_GAP;
  const side = (width - cardW) / 2;
  const [x] = useState(() => new Animated.Value(0));
  const [breathe] = useState(() => new Animated.Value(0));
  const scrollRef =
    useRef<React.ComponentRef<typeof Animated.ScrollView>>(null);

  useEffect(() => {
    if (reduce) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(breathe, {
          toValue: 1,
          duration: 4500,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(breathe, {
          toValue: 0,
          duration: 4500,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [reduce, breathe]);

  // Which card is centred, kept out of React state so a swipe never
  // re-renders the carousel. One selection tick as each card lands.
  const focusRef = useRef(0);
  const count = games.length;
  useEffect(() => {
    const id = x.addListener(({ value }) => {
      const i = Math.max(0, Math.min(count - 1, Math.round(value / step)));
      if (i !== focusRef.current) {
        focusRef.current = i;
        feel("select");
      }
    });
    return () => x.removeListener(id);
  }, [x, step, count]);
  const [onScroll] = useState(() =>
    Animated.event([{ nativeEvent: { contentOffset: { x } } }], {
      useNativeDriver: true,
    }),
  );

  const range = (i: number) => [(i - 1) * step, i * step, (i + 1) * step];
  const lift = breathe.interpolate({
    inputRange: [0, 1],
    outputRange: [0, -4],
  });
  const DOT = 6;
  const DOT_GAP = 8;
  const pillX = x.interpolate({
    inputRange: games.map((_, i) => i * step),
    outputRange: games.map((_, i) => i * (DOT + DOT_GAP) - 6),
    extrapolate: "clamp",
  });

  return (
    <View style={{ marginHorizontal: -20 }}>
      {/* The band behind the cards takes the focused game's own wash. */}
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        {games.map((g, i) => (
          <Animated.View
            key={g.slug}
            style={[
              StyleSheet.absoluteFill,
              {
                opacity: x.interpolate({
                  inputRange: range(i),
                  outputRange: [0, 1, 0],
                  extrapolate: "clamp",
                }),
              },
            ]}
          >
            <LinearGradient
              colors={[hub.ground, washOf(g.slug), washOf(g.slug), hub.ground]}
              locations={[0, 0.3, 0.72, 1]}
              style={StyleSheet.absoluteFill}
            />
          </Animated.View>
        ))}
      </View>
      <Animated.ScrollView
        ref={scrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={step}
        decelerationRate="fast"
        disableIntervalMomentum
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{
          paddingHorizontal: side,
          paddingTop: 18,
          paddingBottom: 12,
          gap: POSTER_GAP,
        }}
        testID="salihub-legend"
      >
        {games.map((g, i) => {
          const picked = picks.includes(g.slug);
          const stat = stats[g.slug];
          const best = stat?.best != null ? stat.best.toLocaleString() : null;
          const ink = inkOf(g.slug, g.accent);
          const scale = x.interpolate({
            inputRange: range(i),
            outputRange: [0.94, 1, 0.94],
            extrapolate: "clamp",
          });
          const opacity = x.interpolate({
            inputRange: range(i),
            outputRange: [0.74, 1, 0.74],
            extrapolate: "clamp",
          });
          const artX = x.interpolate({
            inputRange: range(i),
            outputRange: [26, 0, -26],
            extrapolate: "clamp",
          });
          return (
            <Animated.View
              key={g.slug}
              style={{ width: cardW, opacity, transform: [{ scale }] }}
            >
              <Pressable
                onPress={() => {
                  if (focusRef.current !== i) {
                    feel("select");
                    scrollRef.current?.scrollTo({
                      x: i * step,
                      animated: true,
                    });
                    return;
                  }
                  feel("tap");
                  onOpen(g);
                }}
                accessibilityRole="button"
                accessibilityLabel={`${g.title}. ${g.tagline}. ${
                  picked
                    ? t("salihub.hub.chipPicked")
                    : t("salihub.hub.chipAvailable")
                }`}
                testID={`salihub-game-card-${g.slug}`}
                style={({ pressed }) => [
                  styles.poster,
                  { transform: [{ scale: pressed ? 0.98 : 1 }] },
                ]}
              >
                <View
                  style={[StyleSheet.absoluteFill, { backgroundColor: ink }]}
                >
                  <Animated.View
                    style={{
                      position: "absolute",
                      left: -30,
                      top: -8,
                      transform: [{ translateX: artX }, { translateY: lift }],
                    }}
                  >
                    <ArtStage
                      game={g}
                      width={cardW + 60}
                      height={
                        HERO[g.slug]?.kind === "scene"
                          ? POSTER_H + 16
                          : Math.round(POSTER_H * 0.74)
                      }
                      fit={0.8}
                    />
                  </Animated.View>
                  {/* The picture melts into the game's own deep colour,
                      so the words sit on calm ground. */}
                  <LinearGradient
                    pointerEvents="none"
                    colors={[`${ink}00`, `${ink}B8`, `${ink}F7`]}
                    locations={[0, 0.42, 1]}
                    style={styles.posterScrim}
                  />
                </View>
                <View style={styles.posterTop}>
                  <View style={styles.posterPill}>
                    <Text
                      style={[
                        styles.posterPillText,
                        { color: picked ? ink : hub.inkFaint },
                      ]}
                    >
                      {picked
                        ? t("salihub.hub.chipPicked")
                        : t("salihub.hub.chipAvailable")}
                    </Text>
                  </View>
                </View>
                <View style={styles.posterBody}>
                  <Text style={styles.posterEyebrow}>
                    {t("salihub.hub.gameN", { n: i + 1, total: games.length })}
                  </Text>
                  <Text style={styles.posterTitle} numberOfLines={1}>
                    {g.title}
                  </Text>
                  <Text style={styles.posterTag} numberOfLines={1}>
                    {g.tagline}
                  </Text>
                  <View style={styles.posterFoot}>
                    <Text style={styles.posterBest}>
                      {best
                        ? t("salihub.hub.bestShort", { score: best })
                        : t("salihub.hub.noRuns")}
                    </Text>
                    <Text style={styles.posterCta}>
                      {picked
                        ? t("salihub.hub.playArrow")
                        : t("salihub.hub.detailsArrow")}
                    </Text>
                  </View>
                </View>
              </Pressable>
            </Animated.View>
          );
        })}
      </Animated.ScrollView>
      <View style={styles.dots} pointerEvents="none">
        <View style={{ flexDirection: "row", gap: DOT_GAP }}>
          {games.map((g) => (
            <View key={g.slug} style={styles.dot} />
          ))}
          <Animated.View
            style={[styles.dotPill, { transform: [{ translateX: pillX }] }]}
          />
        </View>
      </View>
    </View>
  );
}

// Drag controllers. They hold the latest props (synced from an
// effect) so the gesture handlers never read React state or refs
// during render.

class ThumbDrag {
  target = 0;
  half = 0;
  mode: "high" | "low" | "mixed" = "high";
  onSet: (m: "high" | "low") => void = () => {};
  readonly pan: PanResponderInstance;

  constructor(pos: Animated.Value) {
    let start = 0;
    let side = 0;
    let at = 0;
    const settle = () =>
      Animated.spring(pos, {
        toValue: this.target,
        ...SPRING,
        useNativeDriver: true,
      }).start();
    this.pan = PanResponder.create({
      onMoveShouldSetPanResponder: (_e, g) =>
        this.mode !== "mixed" &&
        this.half > 0 &&
        Math.abs(g.dx) > 8 &&
        Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        start = this.target;
        side = start;
        at = start;
        pos.stopAnimation();
      },
      onPanResponderMove: (_e, g) => {
        at = Math.min(1, Math.max(0, start + g.dx / this.half));
        pos.setValue(at);
        const now = at > 0.5 ? 1 : 0;
        if (now !== side) {
          side = now;
          feel("select");
        }
      },
      onPanResponderRelease: () => {
        const want = at > 0.5 ? "low" : "high";
        if (want !== this.mode) this.onSet(want);
        else settle();
      },
      onPanResponderTerminate: settle,
    });
  }

  sync(v: Pick<ThumbDrag, "target" | "half" | "mode" | "onSet">) {
    Object.assign(this, v);
  }
}

class Scrubber {
  n = 0;
  stepW = 0;
  sel = 0;
  reduce = false;
  setSel: (i: number) => void = () => {};
  node: React.RefObject<React.ComponentRef<typeof View> | null> | null = null;
  readonly pan: PanResponderInstance;

  constructor(lens: Animated.Value, active: Animated.Value) {
    let originX = 0;
    const pick = (pageX: number) => {
      const x = pageX - originX;
      lens.setValue(x);
      if (this.stepW <= 0) return;
      const i = Math.min(
        this.n - 1,
        Math.max(0, Math.round((x - STOP_W / 2) / this.stepW)),
      );
      if (i !== this.sel) {
        this.sel = i;
        feel("select");
        this.setSel(i);
      }
    };
    const lift = () =>
      Animated.spring(active, {
        toValue: 0,
        ...SPRING,
        useNativeDriver: true,
      }).start();
    this.pan = PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > Math.abs(g.dy),
      // Hand a mostly vertical swipe back to the page scroll.
      onPanResponderTerminationRequest: (_e, g) =>
        Math.abs(g.dy) > Math.abs(g.dx) && Math.abs(g.dx) < 10,
      onPanResponderGrant: (e) => {
        const px = e.nativeEvent.pageX;
        this.node?.current?.measure((_x, _y, _w, _h, pageX) => {
          originX = pageX;
          pick(px);
          if (!this.reduce)
            Animated.spring(active, {
              toValue: 1,
              ...SPRING,
              useNativeDriver: true,
            }).start();
        });
      },
      onPanResponderMove: (e) => pick(e.nativeEvent.pageX),
      onPanResponderRelease: lift,
      onPanResponderTerminate: lift,
    });
  }

  sync(
    v: Pick<Scrubber, "n" | "stepW" | "sel" | "reduce" | "setSel" | "node">,
  ) {
    Object.assign(this, v);
  }
}

// ---------------------------------------------------------------
// Forgiveness: a sliding switch with a heartbeat
// ---------------------------------------------------------------
// Tap a side or drag the thumb across. Going to High fills the two
// extra hearts one after another, each with a soft tick (the switch's
// own tick makes three). Going to Low lets them fade out in turn. The
// first time the card scrolls into view the hearts settle in quietly.

const HEART_STEP = 130;

export function ForgivenessSwitch({
  mode,
  onSet,
  seen = true,
}: {
  mode: "high" | "low" | "mixed";
  onSet: (m: "high" | "low") => void;
  /** False until the card has scrolled into view. */
  seen?: boolean;
}) {
  const t = useT();
  const reduce = useReduceMotion();
  const [w, setW] = useState(0);
  const target = mode === "low" ? 1 : 0;
  const [pos] = useState(() => new Animated.Value(target));
  const [hearts] = useState(() => [
    new Animated.Value(seen ? 1 : 0),
    new Animated.Value(seen ? 1 - target : 0),
    new Animated.Value(seen ? 1 - target : 0),
  ]);
  const half = Math.max(0, (w - 8) / 2);

  // The drag reads the latest props through a small controller.
  const [drag] = useState(() => new ThumbDrag(pos));
  useEffect(() => {
    drag.sync({ target, half, mode, onSet });
  }, [drag, target, half, mode, onSet]);

  useEffect(() => {
    Animated.spring(pos, {
      toValue: target,
      ...SPRING,
      useNativeDriver: true,
    }).start();
  }, [target, pos]);

  // Hearts: settle in on first view, then beat on every change.
  const shown = useRef<number | null>(null);
  useEffect(() => {
    if (!seen) return;
    const want = 1 - target;
    const first = shown.current === null;
    if (!first && shown.current === want) return;
    shown.current = want;
    if (reduce) {
      hearts[0].setValue(1);
      hearts[1].setValue(want);
      hearts[2].setValue(want);
      return;
    }
    const timers: ReturnType<typeof setTimeout>[] = [];
    const order = first ? [0, 1, 2] : want ? [1, 2] : [2, 1];
    const anims = order.map((i) => {
      const to = i === 0 ? 1 : want;
      return to
        ? Animated.spring(hearts[i], {
            toValue: 1,
            damping: 9,
            stiffness: 260,
            mass: 0.7,
            useNativeDriver: true,
          })
        : Animated.timing(hearts[i], {
            toValue: 0,
            duration: 240,
            easing: EASE,
            useNativeDriver: true,
          });
    });
    if (!first && want) {
      // The pick-up tick came from the switch; one more per heart.
      order.forEach((_, k) =>
        timers.push(setTimeout(() => feel("select"), 90 + k * HEART_STEP)),
      );
      // The first heart answers with a small beat.
      hearts[0].setValue(1.6);
      anims.unshift(
        Animated.spring(hearts[0], {
          toValue: 1,
          damping: 10,
          stiffness: 240,
          useNativeDriver: true,
        }),
      );
    }
    const run = Animated.stagger(first ? 110 : HEART_STEP, anims);
    const start = setTimeout(() => run.start(), !first && want ? 90 : 0);
    timers.push(start);
    return () => {
      timers.forEach(clearTimeout);
      run.stop();
    };
  }, [seen, target, reduce, hearts]);

  const thumbX = pos.interpolate({
    inputRange: [0, 1],
    outputRange: [0, half],
  });
  const shownMode = mode === "low" ? "low" : "high";

  const option = (m: "high" | "low") => {
    const on = mode === m;
    return (
      <Pressable
        key={m}
        onPress={() => {
          if (on) return;
          feel("select");
          onSet(m);
        }}
        accessibilityRole="radio"
        accessibilityState={{ selected: on }}
        testID={`salihub-forgiveness-${m}`}
        style={styles.segOpt}
      >
        <Text style={[styles.segText, { color: on ? hub.ink : hub.inkFaint }]}>
          {m === "high" ? t("salihub.hub.forgHigh") : t("salihub.hub.forgLow")}
        </Text>
      </Pressable>
    );
  };

  return (
    <View testID="salihub-forgiveness">
      <View
        style={styles.seg}
        accessibilityRole="radiogroup"
        onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))}
        {...drag.pan.panHandlers}
      >
        {w > 0 && mode !== "mixed" ? (
          <Animated.View
            style={[
              styles.segThumb,
              { width: half, transform: [{ translateX: thumbX }] },
            ]}
          />
        ) : null}
        {option("high")}
        {option("low")}
      </View>
      <View style={styles.forgRow}>
        <View style={styles.hearts} testID="salihub-forgiveness-hearts">
          {hearts.map((v, i) => (
            <Animated.View
              key={i}
              style={{
                opacity: v.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0.22, 1],
                  extrapolate: "clamp",
                }),
                transform: [
                  {
                    scale: v.interpolate({
                      inputRange: [0, 1, 2],
                      outputRange: [0.8, 1, 1.2],
                    }),
                  },
                ],
              }}
            >
              <Heart />
            </Animated.View>
          ))}
        </View>
        <Text style={styles.forgText}>
          {mode === "mixed"
            ? t("salihub.hub.forgMixed")
            : shownMode === "high"
              ? t("salihub.hub.forgHighBody")
              : t("salihub.hub.forgLowBody")}
        </Text>
      </View>
    </View>
  );
}

// ---------------------------------------------------------------
// How picks work: a path you can scrub
// ---------------------------------------------------------------
// Slide a finger along the path: the stop under it swells like a
// magnifier, the caption below follows, and each new stop ticks
// once. A tap still works. The first time the path scrolls into view
// its fill draws up to your tier and each owned stop lights in turn.

export type PathStep = { count: string; name: string; have: boolean };

const STOP_W = 64;
const NODE = 40;

export function TierPath({
  steps,
  seen = true,
}: {
  steps: readonly PathStep[];
  /** False until the path has scrolled into view. */
  seen?: boolean;
}) {
  const t = useT();
  const reduce = useReduceMotion();
  const n = steps.length;
  const here = Math.max(
    0,
    steps.reduce((acc, s, i) => (s.have ? i : acc), 0),
  );
  const [sel, setSel] = useState(here);
  const selIndex = Math.min(sel, n - 1);
  const s = steps[selIndex];
  const fill = n > 1 ? here / (n - 1) : 1;
  const [w, setW] = useState(0);
  const trackW = Math.max(0, w - STOP_W);
  const stepW = n > 1 ? trackW / (n - 1) : 0;

  // Draw-in: 0 = empty path, 1 = filled to your tier.
  const [drawn] = useState(() => new Animated.Value(seen ? 1 : 0));
  const drewRef = useRef(seen);
  useEffect(() => {
    if (!seen || drewRef.current) return;
    drewRef.current = true;
    if (reduce || here === 0) {
      drawn.setValue(1);
      return;
    }
    const run = Animated.timing(drawn, {
      toValue: 1,
      duration: 420 + here * 220,
      delay: 120,
      easing: Easing.bezier(0.4, 0, 0.2, 1),
      useNativeDriver: true,
    });
    run.start();
    return () => run.stop();
  }, [seen, reduce, here, drawn]);

  // Scrub: finger x along the path, and whether a finger is down.
  const [lens] = useState(() => new Animated.Value(-999));
  const [active] = useState(() => new Animated.Value(0));
  const pathRef = useRef<React.ComponentRef<typeof View>>(null);
  const [scrub] = useState(() => new Scrubber(lens, active));
  useEffect(() => {
    scrub.sync({ n, stepW, sel: selIndex, reduce, setSel, node: pathRef });
  }, [scrub, n, stepW, selIndex, reduce]);

  // Caption follows the selection with a short crossfade.
  const [cap] = useState(() => new Animated.Value(1));
  const capFirst = useRef(true);
  useEffect(() => {
    if (capFirst.current) {
      capFirst.current = false;
      return;
    }
    cap.setValue(0);
    Animated.timing(cap, {
      toValue: 1,
      duration: 200,
      easing: EASE,
      useNativeDriver: true,
    }).start();
  }, [selIndex, cap]);

  const body = [
    selIndex === 0 ? t("salihub.hub.tierStart") : t("salihub.hub.tierAdds"),
    s.have
      ? t("salihub.hub.tierOwned")
      : t("salihub.hub.tierLocked", { name: s.name }),
  ].join(" ");
  const title =
    selIndex === 0
      ? t("salihub.hub.tierCaptionFirst", { name: s.name })
      : t("salihub.hub.tierCaption", { name: s.name, n: selIndex + 2 });

  const step = (d: 1 | -1) => {
    const i = Math.min(n - 1, Math.max(0, selIndex + d));
    if (i === selIndex) return;
    feel("select");
    setSel(i);
  };

  return (
    <View testID="salihub-rules">
      <View
        ref={pathRef}
        style={styles.path}
        onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={t("salihub.rulesHeader")}
        accessibilityValue={{ text: title }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(e) =>
          step(e.nativeEvent.actionName === "increment" ? 1 : -1)
        }
        {...scrub.pan.panHandlers}
      >
        <View
          style={[styles.pathLine, { width: trackW }]}
          pointerEvents="none"
        />
        {trackW > 0 && fill > 0 ? (
          <Animated.View
            pointerEvents="none"
            style={[
              styles.pathLine,
              styles.pathFill,
              {
                width: trackW * fill,
                transformOrigin: "left",
                transform: [
                  {
                    scaleX: drawn.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0.001, 1],
                    }),
                  },
                ],
              },
            ]}
          />
        ) : null}
        {steps.map((st, i) => {
          const on = i === selIndex;
          const cx = STOP_W / 2 + i * stepW;
          // Where along the draw this stop is reached (0..1).
          const at = here > 0 ? i / here : 0;
          const lit =
            st.have && i > 0 && here > 0
              ? drawn.interpolate({
                  inputRange: [Math.max(0, at - 0.06), at],
                  outputRange: [1, 0],
                  extrapolate: "clamp",
                })
              : null;
          const pop =
            st.have && i > 0 && here > 0
              ? drawn.interpolate({
                  inputRange: [at - 0.08, at, Math.min(1.2, at + 0.14)],
                  outputRange: [1, 1.14, 1],
                  extrapolate: "clamp",
                })
              : 1;
          const swell =
            stepW > 0
              ? Animated.add(
                  1,
                  Animated.multiply(
                    active,
                    lens.interpolate({
                      inputRange: [cx - stepW, cx, cx + stepW],
                      outputRange: [0, 0.2, 0],
                      extrapolate: "clamp",
                    }),
                  ),
                )
              : 1;
          return (
            <View
              key={st.name}
              style={styles.pathStop}
              pointerEvents="none"
              testID={`salihub-tier-stop-${i}`}
            >
              <Animated.View style={{ transform: [{ scale: pop }] }}>
                <Animated.View style={{ transform: [{ scale: swell }] }}>
                  <View
                    style={[
                      styles.pathNode,
                      {
                        width: NODE,
                        height: NODE,
                        borderRadius: NODE / 2,
                        backgroundColor: on
                          ? hub.brand
                          : st.have
                            ? hub.brandTint
                            : hub.card,
                        borderColor: st.have || on ? hub.brand : hub.line,
                        transform: [{ scale: on ? 1.08 : 1 }],
                      },
                      i === here && styles.pathHere,
                    ]}
                  >
                    <Text
                      style={[
                        styles.pathCount,
                        {
                          color: on
                            ? "#FFFFFF"
                            : st.have
                              ? hub.brand
                              : hub.inkFaint,
                        },
                      ]}
                    >
                      {st.count}
                    </Text>
                  </View>
                  {lit ? (
                    <Animated.View style={[styles.pathCover, { opacity: lit }]}>
                      <Text style={[styles.pathCount, { color: hub.inkFaint }]}>
                        {st.count}
                      </Text>
                    </Animated.View>
                  ) : null}
                </Animated.View>
              </Animated.View>
              <Text
                style={[
                  styles.pathName,
                  { color: on ? hub.ink : hub.inkFaint },
                ]}
                numberOfLines={1}
              >
                {st.name}
              </Text>
              {i === here ? (
                <Text style={styles.pathHereText}>
                  {t("salihub.hub.tierHere")}
                </Text>
              ) : null}
            </View>
          );
        })}
      </View>
      <Animated.View
        style={[
          styles.pathCaption,
          {
            opacity: cap.interpolate({
              inputRange: [0, 1],
              outputRange: [0.35, 1],
            }),
            transform: [
              {
                translateY: cap.interpolate({
                  inputRange: [0, 1],
                  outputRange: [4, 0],
                }),
              },
            ],
          },
        ]}
      >
        <Text style={styles.pathCaptionTitle}>{title}</Text>
        <Text style={styles.pathCaptionBody}>{body}</Text>
      </Animated.View>
    </View>
  );
}

/**
 * Tells whether a block has scrolled into view, once. Call `check`
 * from the page's scroll handler; it stops measuring once seen.
 */
export function useSeenOnScroll(
  ref: React.RefObject<React.ComponentRef<typeof View> | null>,
) {
  const [seen, setSeen] = useState(false);
  const seenRef = useRef(false);
  const check = useCallback(() => {
    if (seenRef.current || !ref.current) return;
    ref.current.measureInWindow((_x, y, _w, h) => {
      if (h > 0 && y < Dimensions.get("window").height * 0.85) {
        seenRef.current = true;
        setSeen(true);
      }
    });
  }, [ref]);
  return [seen, check] as const;
}

const styles = StyleSheet.create({
  head: { gap: 6 },
  eyebrow: {
    ...font.bodyHeavy,
    fontSize: 12,
    letterSpacing: 2,
    color: hub.brand,
  },
  title: { ...font.displaySemi, fontSize: 24, color: hub.ink },
  body: { ...font.body, fontSize: 15, lineHeight: 22, color: "#5A4034" },

  tile: { borderRadius: 18, borderWidth: 2, overflow: "hidden" },
  tileClip: {
    position: "absolute",
    left: 0,
    top: 0,
    right: 0,
    bottom: 0,
    borderRadius: 16,
    overflow: "hidden",
  },
  sheen: { position: "absolute", top: -10, bottom: -10 },
  tileText: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 8,
    alignItems: "center",
  },
  tileLetter: {
    ...font.display,
    fontSize: 22,
    lineHeight: 26,
    color: "#FFFFFF",
  },
  tileBest: {
    ...font.bodyHeavy,
    fontSize: 10,
    color: "rgba(255,255,255,0.94)",
    marginTop: 1,
  },

  peekScrim: { backgroundColor: "rgba(58,42,34,0.26)" },
  peekWrap: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
    paddingBottom: 40,
  },
  peekCard: {
    width: 248,
    borderRadius: 28,
    overflow: "hidden",
    backgroundColor: hub.card,
    boxShadow: "0px 24px 50px rgba(58,42,34,0.28)",
  },
  peekInfo: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 16 },
  peekEyebrow: { ...font.bodyHeavy, fontSize: 11, letterSpacing: 1.4 },
  peekTitle: {
    ...font.displaySemi,
    fontSize: 24,
    color: hub.ink,
    marginTop: 2,
  },
  peekStats: {
    ...font.bodyBold,
    fontSize: 13,
    color: hub.inkFaint,
    marginTop: 2,
  },
  peekMenu: {
    width: 248,
    marginTop: 12,
    borderRadius: 18,
    overflow: "hidden",
    backgroundColor: "rgba(255,253,249,0.97)",
    boxShadow: "0px 14px 34px rgba(58,42,34,0.18)",
  },
  peekRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingVertical: 15,
  },
  peekRowLine: { borderBottomWidth: 1, borderBottomColor: "#F1E6D8" },
  peekRowPressed: { backgroundColor: hub.brandTint },
  peekRowText: { ...font.bodyHeavy, fontSize: 16, color: hub.ink },

  jump: {
    height: JUMP_H,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingHorizontal: 20,
    borderRadius: 24,
    overflow: "hidden",
  },
  jumpRim: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.22)",
  },
  jumpEyebrow: {
    ...font.bodyHeavy,
    fontSize: 11,
    letterSpacing: 1.4,
    color: "rgba(255,255,255,0.78)",
  },
  jumpTitle: {
    ...font.display,
    fontSize: 21,
    color: "#FFFFFF",
    marginTop: 3,
  },
  jumpMeta: {
    ...font.bodyBold,
    fontSize: 13,
    color: "rgba(255,255,255,0.82)",
    marginTop: 2,
  },
  jumpBtn: {
    width: 46,
    height: 46,
    alignItems: "center",
    justifyContent: "center",
  },
  jumpBtnCore: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    paddingLeft: 2,
  },

  poster: {
    height: POSTER_H,
    borderRadius: 24,
    overflow: "hidden",
    justifyContent: "flex-end",
    boxShadow: "0px 12px 28px rgba(60,30,15,0.18)",
  },
  posterScrim: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: 210,
  },
  posterTop: { position: "absolute", top: 12, right: 12 },
  posterPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.94)",
  },
  posterPillText: { ...font.bodyHeavy, fontSize: 12 },
  posterBody: { paddingHorizontal: 18, paddingBottom: 16 },
  posterEyebrow: {
    ...font.bodyHeavy,
    fontSize: 11,
    letterSpacing: 1.2,
    color: "rgba(255,255,255,0.78)",
  },
  posterTitle: {
    ...font.displaySemi,
    fontSize: 24,
    color: "#FFFFFF",
    marginTop: 3,
  },
  posterTag: {
    ...font.bodyBold,
    fontSize: 14,
    color: "rgba(255,255,255,0.86)",
    marginTop: 1,
  },
  posterFoot: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.22)",
  },
  posterBest: {
    ...font.bodyBold,
    fontSize: 13,
    color: "rgba(255,255,255,0.78)",
  },
  posterCta: {
    ...font.bodyHeavy,
    fontSize: 14,
    color: "#FFFFFF",
  },
  dots: { alignItems: "center", paddingTop: 6, paddingBottom: 14 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: "#E2D3C2" },
  dotPill: {
    position: "absolute",
    left: 0,
    width: 18,
    height: 6,
    borderRadius: 3,
    backgroundColor: hub.brand,
  },

  seg: {
    flexDirection: "row",
    padding: 4,
    borderRadius: 16,
    backgroundColor: "#F3E6D6",
  },
  segThumb: {
    position: "absolute",
    top: 4,
    bottom: 4,
    left: 4,
    borderRadius: 12,
    backgroundColor: hub.card,
    boxShadow: "0px 3px 10px rgba(120,60,30,0.12)",
  },
  segOpt: { flex: 1, paddingVertical: 12, alignItems: "center" },
  segText: { ...font.bodyHeavy, fontSize: 15, userSelect: "none" },
  forgRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 18,
    backgroundColor: hub.card,
    borderWidth: 1,
    borderColor: hub.line,
  },
  hearts: { flexDirection: "row", gap: 3 },
  forgText: {
    ...font.body,
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
    color: "#5A4034",
  },

  path: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 4,
  },
  pathLine: {
    position: "absolute",
    left: 32,
    top: 19,
    height: 3,
    borderRadius: 2,
    backgroundColor: hub.line,
  },
  pathFill: { backgroundColor: hub.brand },
  pathStop: { width: 64, alignItems: "center" },
  pathNode: { borderWidth: 2, alignItems: "center", justifyContent: "center" },
  pathCover: {
    position: "absolute",
    left: 0,
    top: 0,
    width: NODE,
    height: NODE,
    borderRadius: NODE / 2,
    borderWidth: 2,
    borderColor: hub.line,
    backgroundColor: hub.card,
    alignItems: "center",
    justifyContent: "center",
  },
  pathHere: { boxShadow: "0px 0px 0px 5px rgba(164,77,51,0.16)" },
  pathCount: { ...font.bodyHeavy, fontSize: 14, userSelect: "none" },
  pathName: {
    ...font.bodyHeavy,
    fontSize: 12,
    marginTop: 8,
    userSelect: "none",
  },
  pathHereText: {
    ...font.bodyBold,
    userSelect: "none",
    fontSize: 11,
    color: hub.brand,
    marginTop: 1,
  },
  pathCaption: {
    marginTop: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 18,
    backgroundColor: hub.card,
    borderWidth: 1,
    borderColor: hub.line,
  },
  pathCaptionTitle: { ...font.bodyHeavy, fontSize: 15, color: hub.ink },
  pathCaptionBody: {
    ...font.body,
    fontSize: 14,
    lineHeight: 20,
    color: "#5A4034",
    marginTop: 3,
  },
});
