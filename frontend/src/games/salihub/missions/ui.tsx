// SaliHub — mission screens for every game.
// -----------------------------------------------------------------
// The screens around a run, from the approved Space mockups
// (SpaceSelect, SpaceBrief, SpacePause, SpaceResult), now shared by
// all seven games. Layout and behaviour are the same everywhere; the
// world (backdrop, colours, art, wording) comes from each game:
// ./themes.tsx and ./data.ts.
//
//   • MissionSheet  — on the start page: the list, then the briefing.
//   • MissionPause  — over the console while a run is paused.
//   • MissionResult — over the play screen when a run ends.

import { useEffect, useState } from "react";
import {
  Animated,
  Easing,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, {
  Circle,
  Defs,
  Ellipse,
  LinearGradient as SvgLinear,
  Path,
  Stop,
} from "react-native-svg";

import { gameBySlug } from "@/src/games/registry";
import { LinearGradient } from "expo-linear-gradient";

import { ArtStage, HERO, HeroArt } from "@/src/games/salihub/art";
import { SoundButton } from "@/src/games/salihub/hub/sound-button";
import { RotationVeil } from "@/src/games/salihub/rotation";
import { startListLoop, stopListLoop } from "@/src/games/salihub/intro";
import { feel } from "@/src/games/salihub/feel";
import { useLoop } from "@/src/games/salihub/heroes/motion";
import { font } from "@/src/games/salihub/hub/theme";
import {
  type Mission,
  type MissionProgress,
  type MissionSet,
  isUnlocked,
  loadProgress,
  missionLevels,
  missionSet,
  pad2,
  progressNow,
  upNext,
} from "./data";
import { type MissionTheme, missionTheme } from "./themes";

const fmt = (n: number) => Math.round(n).toLocaleString("en-US");

type Kit = {
  slug: string;
  T: MissionTheme;
  st: ReturnType<typeof makeStyles>;
  set: MissionSet;
};
function kitFor(slug: string): Kit {
  return {
    slug,
    T: missionTheme(slug),
    st: stylesFor(slug),
    set: missionSet(slug) ?? missionSet("space")!,
  };
}

// ----------------------------------------------------------------- //
// Small pieces                                                       //
// ----------------------------------------------------------------- //

function Dashes({ k, n, of = 4 }: { k: Kit; n: number; of?: number }) {
  return (
    <View style={{ flexDirection: "row", gap: 4 }}>
      {Array.from({ length: of }, (_, i) => (
        <View
          key={i}
          style={{
            width: 12,
            height: 3,
            borderRadius: 2,
            backgroundColor: i < n ? k.T.accent : "rgba(255,255,255,0.18)",
          }}
        />
      ))}
    </View>
  );
}

function Hearts({ k, n, of = 3, size = 14 }: { k: Kit; n: number; of?: number; size?: number }) {
  return (
    <View style={{ flexDirection: "row", gap: 4 }}>
      {Array.from({ length: of }, (_, i) => (
        <Svg key={i} width={size} height={size} viewBox="0 0 24 24">
          <Path
            d="M12 21s-7.5-4.6-9.6-9.1C.9 8.6 2.9 4.5 6.7 4.5c2.2 0 3.8 1.2 5.3 3 1.5-1.8 3.1-3 5.3-3 3.8 0 5.8 4.1 4.3 7.4C19.5 16.4 12 21 12 21z"
            fill={i < n ? k.T.fail : "rgba(255,255,255,0.18)"}
          />
        </Svg>
      ))}
    </View>
  );
}

function Chevron({ color }: { color: string }) {
  return (
    <Svg width={18} height={18} viewBox="0 0 24 24">
      <Path
        d="M15 5l-7 7 7 7"
        stroke={color}
        strokeWidth={2.4}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </Svg>
  );
}

function RoundBack({
  k,
  onPress,
  label,
  testID,
}: {
  k: Kit;
  onPress: () => void;
  label: string;
  testID?: string;
}) {
  return (
    <Pressable
      onPress={() => {
        feel("tap");
        onPress();
      }}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      style={({ pressed }) => [
        k.st.back,
        { transform: [{ scale: pressed ? 0.94 : 1 }] },
      ]}
    >
      <Chevron color={k.T.ink} />
    </Pressable>
  );
}

function Primary({
  k,
  label,
  onPress,
  testID,
}: {
  k: Kit;
  label: string;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      testID={testID}
      style={({ pressed }) => [
        k.st.primary,
        { transform: [{ scale: pressed ? 0.97 : 1 }] },
      ]}
    >
      <Text allowFontScaling={false} style={k.st.primaryText}>
        {label}
      </Text>
    </Pressable>
  );
}

function Secondary({
  k,
  label,
  onPress,
  testID,
  flex,
}: {
  k: Kit;
  label: string;
  onPress: () => void;
  testID?: string;
  flex?: boolean;
}) {
  return (
    <Pressable
      onPress={() => {
        feel("tap");
        onPress();
      }}
      accessibilityRole="button"
      testID={testID}
      style={({ pressed }) => [
        k.st.secondary,
        flex ? { flex: 1 } : null,
        { transform: [{ scale: pressed ? 0.97 : 1 }] },
      ]}
    >
      <Text allowFontScaling={false} style={k.st.secondaryText}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Fades and lifts its children in once, on mount. */
function Rise({
  delay = 0,
  children,
  style,
}: {
  delay?: number;
  children: React.ReactNode;
  style?: object;
}) {
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const a = Animated.timing(v, {
      toValue: 1,
      duration: 420,
      delay,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    a.start();
    return () => a.stop();
  }, [v, delay]);
  return (
    <Animated.View
      style={[
        style,
        {
          opacity: v,
          transform: [
            { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) },
          ],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

// ----------------------------------------------------------------- //
// Briefing art                                                       //
// ----------------------------------------------------------------- //

function Rocket({ height }: { height: number }) {
  const hover = useLoop(3200, true, { pingpong: true });
  const flame = useLoop(260, true, { pingpong: true });
  const w = height * 0.55;
  return (
    <Animated.View
      style={{
        width: w,
        height,
        alignItems: "center",
        transform: [
          { translateY: hover.interpolate({ inputRange: [0, 1], outputRange: [-5, 5] }) },
        ],
      }}
    >
      <Animated.View
        style={{
          position: "absolute",
          top: height * 0.72,
          transform: [
            { scaleY: flame.interpolate({ inputRange: [0, 1], outputRange: [0.86, 1.08] }) },
          ],
        }}
      >
        <Svg width={w * 0.34} height={height * 0.26} viewBox="0 0 34 52">
          <Defs>
            <SvgLinear id="fl" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#FFE6B0" />
              <Stop offset="0.5" stopColor="#F0A75A" />
              <Stop offset="1" stopColor="#F0A75A" stopOpacity="0" />
            </SvgLinear>
          </Defs>
          <Path d="M5 0 C5 20 12 36 17 52 C22 36 29 20 29 0 Z" fill="url(#fl)" />
        </Svg>
      </Animated.View>
      <Svg width={w} height={height * 0.78} viewBox="0 0 110 170">
        <Defs>
          <SvgLinear id="bd" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#B9C1DA" />
            <Stop offset="0.45" stopColor="#F4F6FB" />
            <Stop offset="1" stopColor="#9AA3B8" />
          </SvgLinear>
        </Defs>
        <Path d="M30 112 L8 150 L32 140 Z" fill="#C8643F" />
        <Path d="M80 112 L102 150 L78 140 Z" fill="#C8643F" />
        <Path
          d="M55 4 C78 30 84 70 80 140 L30 140 C26 70 32 30 55 4 Z"
          fill="url(#bd)"
        />
        <Path d="M38 140 L72 140 L68 152 L42 152 Z" fill="#4B5470" />
        <Circle cx={55} cy={66} r={13} fill="#2A3150" />
        <Circle cx={55} cy={66} r={9} fill="#1B2A5C" />
        <Ellipse cx={52} cy={62} rx={3.5} ry={2.4} fill="#6F7FB8" />
        <Path d="M55 112 L55 140" stroke="#9AA3B8" strokeWidth={1.4} />
      </Svg>
    </Animated.View>
  );
}

/** The game's own hero, floating in its world. Vehicles float free;
 *  full scenes sit in a framed porthole of the game's picture. */
/** True for games whose art is a whole picture (sea, deep, nursery). */
const isScene = (slug: string) =>
  slug !== "space" && HERO[slug]?.kind === "scene";

/**
 * Object art (car, pill-cam, jet) and the Space rocket float on the
 * page. The drift is slow and tiny on purpose: the eye reads it as
 * "alive" without ever noticing it move.
 */
function BriefArt({ slug, height, width }: { slug: string; height: number; width: number }) {
  const drift = useLoop(7600, true, { pingpong: true });
  const game = gameBySlug(slug);
  if (slug === "space") return <Rocket height={height} />;
  if (!game) return null;
  const y = drift.interpolate({ inputRange: [0, 1], outputRange: [-3, 3] });
  const sc = drift.interpolate({ inputRange: [0, 1], outputRange: [1, 1.012] });
  const w = Math.min(width * 0.86, height * 1.9);
  return (
    <Animated.View style={{ transform: [{ translateY: y }, { scale: sc }] }}>
      <HeroArt game={game} width={w} height={height * 0.8} />
      <View
        style={{
          alignSelf: "center",
          width: w * 0.6,
          height: 10,
          borderRadius: 5,
          backgroundColor: "rgba(0,0,0,0.22)",
          marginTop: 4,
        }}
      />
    </Animated.View>
  );
}

/**
 * Scene games: the picture IS the page. It fills the hero edge to
 * edge and melts into the page colour, with a very slow push-in and
 * drift (about 1.5% over 18 s) so it breathes without visible motion.
 */
function SceneHero({
  k,
  width,
  height,
  side = false,
  artW = width,
}: {
  k: Kit;
  width: number;
  height: number;
  /** Landscape: the picture fills the left part and melts to the right. */
  side?: boolean;
  /** Width the picture itself covers (landscape: the left part). */
  artW?: number;
}) {
  const game = gameBySlug(k.slug);
  const drift = useLoop(18000, true, { pingpong: true });
  if (!game) return null;
  const pad = 14;
  const sc = drift.interpolate({ inputRange: [0, 1], outputRange: [1.0, 1.035] });
  const tx = drift.interpolate({ inputRange: [0, 1], outputRange: [-5, 5] });
  const ty = drift.interpolate({ inputRange: [0, 1], outputRange: [2, -2] });
  const bg = k.T.bg;
  return (
    <View
      pointerEvents="none"
      style={{ position: "absolute", left: 0, top: 0, width, height, overflow: "hidden" }}
    >
      <Animated.View
        style={{
          position: "absolute",
          left: -pad,
          top: -pad,
          transform: [{ translateX: tx }, { translateY: ty }, { scale: sc }],
        }}
      >
        <ArtStage game={game} width={artW + pad * 2} height={height + pad * 2} />
      </Animated.View>
      {/* soft top shade so the back button always reads */}
      <LinearGradient
        colors={["rgba(0,0,0,0.30)", "rgba(0,0,0,0)"]}
        style={{ position: "absolute", left: 0, right: 0, top: 0, height: 110 }}
      />
      {side ? (
        <LinearGradient
          colors={[`${bg[1]}00`, `${bg[1]}CC`, bg[1]]}
          locations={[0.18, (artW / width) * 0.78, (artW / width) * 0.97]}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={StyleSheet.absoluteFill}
        />
      ) : (
        <LinearGradient
          colors={[`${bg[0]}00`, `${bg[0]}99`, bg[0]]}
          locations={[0.5, 0.82, 1]}
          style={StyleSheet.absoluteFill}
        />
      )}
    </View>
  );
}

// ----------------------------------------------------------------- //
// Mission list + briefing (start page)                               //
// ----------------------------------------------------------------- //

export function MissionSheet({
  slug,
  lives = 3,
  onClose,
  onStart,
}: {
  slug: string;
  /** Lives a run starts with (the game's forgiveness setting). */
  lives?: number;
  onClose: () => void;
  onStart: (m: Mission, coordsLocked: boolean | null) => void;
}) {
  const k = kitFor(slug);
  const { width: W, height: H } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [progress, setProgress] = useState<MissionProgress | null>(progressNow(slug));
  const [picked, setPicked] = useState<Mission | null>(null);
  const [shown] = useState(() => new Animated.Value(0));
  // The game's own theme loops softly under the list until Start
  // (or the list closes), with no audible restart.
  useEffect(() => {
    startListLoop(slug);
    return () => stopListLoop(slug);
  }, [slug]);

  useEffect(() => {
    let alive = true;
    loadProgress(slug).then((p) => {
      if (alive) setProgress(p);
    });
    Animated.timing(shown, {
      toValue: 1,
      duration: 360,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
    return () => {
      alive = false;
    };
  }, [shown, slug]);

  const close = () => {
    Animated.timing(shown, {
      toValue: 0,
      duration: 240,
      easing: Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start(() => onClose());
  };
  const Backdrop = k.T.Backdrop;

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, k.st.sheet, { opacity: shown }]}
      testID="game-missions"
    >
      <Backdrop width={W} height={H} />
      {picked ? (
        <Brief
          k={k}
          key={picked.n}
          mission={picked}
          progress={progress}
          lives={lives}
          W={W}
          H={H}
          top={insets.top}
          bottom={insets.bottom}
          onBack={() => setPicked(null)}
          onStart={() => onStart(picked, progress?.coordsLocked ?? null)}
        />
      ) : (
        <List
          k={k}
          progress={progress}
          W={W}
          top={insets.top}
          bottom={insets.bottom}
          onBack={close}
          onPick={(m) => {
            feel("select");
            setPicked(m);
          }}
        />
      )}
      <RotationVeil color={k.T.bg[1]} />
    </Animated.View>
  );
}

function List({
  k,
  progress,
  W,
  top,
  bottom,
  onBack,
  onPick,
}: {
  k: Kit;
  progress: MissionProgress | null;
  W: number;
  top: number;
  bottom: number;
  onBack: () => void;
  onPick: (m: Mission) => void;
}) {
  const { set, st, T } = k;
  const total = set.missions.length;
  const cleared = progress?.cleared.length ?? 0;
  const bests = Object.values(progress?.best ?? {});
  const best = bests.length ? Math.max(...bests) : 0;
  const next = upNext(set, progress);
  const colW = Math.min(W - 40, 560);
  const unit = set.unit;
  return (
    <ScrollView
      contentContainerStyle={{
        paddingTop: top + 12,
        paddingBottom: bottom + 28,
        alignItems: "center",
      }}
      showsVerticalScrollIndicator={false}
    >
      <View style={{ width: colW }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <RoundBack k={k} onPress={onBack} label={`Close ${set.title.toLowerCase()}`} testID="missions-close" />
          <SoundButton
            testID="missions-sound"
            game={gameBySlug(k.slug)?.title}
            tone={{
              face: "rgba(255,255,255,0.12)",
              line: k.T.cardLine,
              ink: "#FFFFFF",
              card: k.T.panel,
              text: "#FFFFFF",
              sub: k.T.soft,
              accent: k.T.accent === "#FFFFFF" ? "#7CC4F2" : k.T.accent,
              track: "rgba(255,255,255,0.22)",
            }}
          />
        </View>
        <Rise delay={40}>
          <Text style={st.eyebrow}>{set.eyebrow}</Text>
          <Text style={st.h1}>{set.title}</Text>
          <Text style={st.sub}>
            {cleared === 0
              ? set.intro
              : `${cleared} of ${total} cleared${best ? ` · Best ${fmt(best)}` : ""}`}
          </Text>
          <View style={st.track}>
            <View style={[st.trackFill, { width: `${(cleared / total) * 100}%` }]} />
          </View>
        </Rise>
        {set.missions.map((m, i) => {
          const open = isUnlocked(progress, m.n);
          const done = !!progress?.cleared.includes(m.n);
          const isNext = open && !done && m.n === next;
          const b = progress?.best[String(m.n)];
          return (
            <Rise key={m.n} delay={110 + i * 70}>
              <Pressable
                disabled={!open}
                onPress={() => onPick(m)}
                accessibilityRole="button"
                accessibilityState={{ disabled: !open }}
                accessibilityLabel={`${unit} ${m.n}, ${m.name}${open ? "" : ", locked"}`}
                testID={`mission-${m.n}`}
                style={({ pressed }) => [
                  st.card,
                  isNext && st.cardNext,
                  !open && { opacity: 0.55 },
                  { transform: [{ scale: pressed ? 0.98 : 1 }] },
                ]}
              >
                <Text
                  allowFontScaling={false}
                  style={[st.num, { color: isNext ? T.accent : T.numeral }]}
                >
                  {pad2(m.n)}
                </Text>
                <View style={{ flex: 1 }}>
                  <Text style={st.cardTitle}>{m.name}</Text>
                  <Text style={st.cardLine}>{m.line}</Text>
                  <View style={st.cardFoot}>
                    {done ? (
                      <Text style={[st.status, { color: T.cleared }]}>
                        ✓ Cleared{b ? ` · ${fmt(b)}` : ""}
                      </Text>
                    ) : isNext ? (
                      <Text style={[st.status, { color: T.accent }]}>● Up next</Text>
                    ) : open ? (
                      <Text style={[st.status, { color: T.soft }]}>Open</Text>
                    ) : (
                      <Text style={[st.status, { color: T.faint }]}>
                        Locked · clear {pad2(m.n - 1)}
                      </Text>
                    )}
                    <Dashes k={k} n={m.difficulty} />
                  </View>
                </View>
              </Pressable>
            </Rise>
          );
        })}
      </View>
    </ScrollView>
  );
}

function Brief({
  k,
  mission: m,
  progress,
  lives,
  W,
  H,
  top,
  bottom,
  onBack,
  onStart,
}: {
  k: Kit;
  mission: Mission;
  progress: MissionProgress | null;
  lives: number;
  W: number;
  H: number;
  top: number;
  bottom: number;
  onBack: () => void;
  onStart: () => void;
}) {
  const { set, st, T } = k;
  const land = W > H;
  const best = progress?.best[String(m.n)];
  const coords = progress?.coordsLocked;
  const unit = set.unit;
  const count = m.last - m.first + 1;
  const cf = set.coordsFor;
  const body = (
    <View>
      <Text style={st.eyebrow}>
        {unit.toUpperCase()} {pad2(m.n)}
      </Text>
      <Text style={st.h2}>{m.name}</Text>
      <Text style={st.brief}>{m.brief}</Text>
      <Text style={st.levels}>
        {missionLevels(set, m)
          .map((n, i) => `${pad2(m.first + i)} ${n}`)
          .join("   ·   ")}
      </Text>
      {cf && cf.mission === m.n ? (
        <Text style={[st.levels, { color: coords ? T.cleared : T.faint }]}>
          {coords === true ? cf.locked : coords === false ? cf.open : cf.unknown}
        </Text>
      ) : null}
      <View style={st.tiles}>
        <View style={st.tile}>
          <Text style={st.tileLabel}>OBJECTIVE</Text>
          <Text style={st.tileValue}>{count} levels</Text>
        </View>
        <View style={st.tile}>
          <Text style={st.tileLabel}>DIFFICULTY</Text>
          <View style={{ marginTop: 9 }}>
            <Dashes k={k} n={m.difficulty} />
          </View>
        </View>
        <View style={st.tile}>
          <Text style={st.tileLabel}>LIVES</Text>
          <View style={{ marginTop: 7 }}>
            <Hearts k={k} n={lives} of={Math.max(3, lives)} />
          </View>
        </View>
      </View>
      <Primary k={k} label={set.start} testID="mission-start" onPress={onStart} />
      <Text style={st.bestLine}>
        {best
          ? `Best on this ${unit.toLowerCase()} · ${fmt(best)}`
          : `No runs on this ${unit.toLowerCase()} yet`}
      </Text>
    </View>
  );

  if (land) {
    const colW = Math.min(460, W * 0.52);
    const artH = Math.min(H * 0.62, 260);
    return (
      <View style={{ flex: 1, flexDirection: "row" }}>
        {isScene(k.slug) ? (
          <View style={{ flex: 1 }}>
            <SceneHero k={k} width={W} height={H} artW={W - colW + 60} side />
          </View>
        ) : (
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
            <BriefArt slug={k.slug} height={artH} width={W - colW - 40} />
          </View>
        )}
        <ScrollView
          style={{ width: colW, flexGrow: 0 }}
          contentContainerStyle={{
            paddingTop: top + 18,
            paddingBottom: bottom + 18,
            paddingRight: 24,
          }}
          showsVerticalScrollIndicator={false}
        >
          <Rise>{body}</Rise>
        </ScrollView>
        <View style={{ position: "absolute", left: 20, top: top + 12 }}>
          <RoundBack k={k} onPress={onBack} label={`Back to ${set.title.toLowerCase()}`} testID="mission-brief-back" />
        </View>
      </View>
    );
  }

  const colW = Math.min(W, 560);
  // Scene pictures show whole across the width, a touch cropped.
  const sceneH = Math.round(
    Math.max(240, (colW / (HERO[k.slug]?.aspect ?? 1.75)) * 1.12 + top),
  );
  return (
    <ScrollView
      contentContainerStyle={{ flexGrow: 1, alignItems: "center" }}
      showsVerticalScrollIndicator={false}
    >
      <View style={{ width: colW, flex: 1 }}>
        {isScene(k.slug) ? (
          <SceneHero k={k} width={colW} height={sceneH + 34} />
        ) : null}
        <View
          style={{
            minHeight: isScene(k.slug) ? sceneH : Math.max(220, H * 0.4),
            paddingTop: top + 12,
            paddingHorizontal: 20,
          }}
        >
          <RoundBack k={k} onPress={onBack} label={`Back to ${set.title.toLowerCase()}`} testID="mission-brief-back" />
          {isScene(k.slug) ? null : (
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
              <BriefArt slug={k.slug} height={Math.min(H * 0.3, 240)} width={colW - 40} />
            </View>
          )}
        </View>
        <Rise style={[st.briefPanel, { paddingBottom: bottom + 20 }]}>{body}</Rise>
      </View>
    </ScrollView>
  );
}

// ----------------------------------------------------------------- //
// Pause (over the console)                                           //
// ----------------------------------------------------------------- //

export function MissionPause({
  slug,
  mission: m,
  level,
  hud,
  onResume,
  onRestart,
  onMissions,
}: {
  slug: string;
  mission: Mission;
  level: number;
  hud: { score: number; lives: number };
  onResume: () => void;
  onRestart: () => void;
  onMissions: () => void;
}) {
  const k = kitFor(slug);
  const { st, set } = k;
  const count = m.last - m.first + 1;
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(v, {
      toValue: 1,
      duration: 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [v]);
  return (
    <Animated.View style={[StyleSheet.absoluteFill, st.pauseScrim, { opacity: v }]}>
      <Animated.View
        testID="mission-pause"
        style={[
          st.pauseCard,
          {
            transform: [
              { scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) },
            ],
          },
        ]}
      >
        <Text style={[st.eyebrow, { textAlign: "center" }]}>
          PAUSED · {set.unit.toUpperCase()} {pad2(m.n)}
        </Text>
        <Text style={st.pauseTitle}>Take a breath</Text>
        <View style={st.pauseMeta}>
          <Text style={st.pauseMetaText}>
            {fmt(hud.score)} pts · Level {Math.min(count, Math.max(1, level - m.first + 1))} of {count}
          </Text>
          <Hearts k={k} n={hud.lives} of={Math.max(3, hud.lives)} size={12} />
        </View>
        <Primary
          k={k}
          label="Resume"
          testID="mission-resume"
          onPress={() => {
            feel("tap");
            onResume();
          }}
        />
        <Secondary
          k={k}
          label={`Restart ${set.unit.toLowerCase()}`}
          testID="mission-restart"
          onPress={onRestart}
        />
        <Pressable
          onPress={() => {
            feel("tap");
            onMissions();
          }}
          accessibilityRole="button"
          testID="mission-pause-list"
          style={{ paddingVertical: 12, alignItems: "center" }}
        >
          <Text style={st.textBtn}>{set.unit} select</Text>
        </Pressable>
      </Animated.View>
    </Animated.View>
  );
}

// ----------------------------------------------------------------- //
// Result (over the play screen)                                      //
// ----------------------------------------------------------------- //

export type ResultData = {
  cleared: boolean;
  reason: string;
  score: number;
  levelsCleared: number;
  /** Optional third stat: label and value from the game. */
  extra?: { label: string; value: string };
  best: number;
  newBest: boolean;
};

export function MissionResult({
  slug,
  mission: m,
  data,
  onNext,
  onReplay,
  onMissions,
}: {
  slug: string;
  mission: Mission;
  data: ResultData;
  onNext: () => void;
  onReplay: () => void;
  onMissions: () => void;
}) {
  const k = kitFor(slug);
  const { st, T, set } = k;
  const { width: W, height: H } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const land = W > H;
  const [v] = useState(() => new Animated.Value(0));
  const [badge] = useState(() => new Animated.Value(0));
  useEffect(() => {
    feel(data.cleared ? "success" : "alert");
    Animated.parallel([
      Animated.timing(v, {
        toValue: 1,
        duration: 380,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.spring(badge, {
        toValue: 1,
        delay: 160,
        friction: 6,
        tension: 90,
        useNativeDriver: true,
      }),
    ]).start();
  }, [v, badge, data.cleared]);

  const tone = data.cleared ? T.cleared : T.fail;
  const last = m.n === set.missions.length;
  const count = m.last - m.first + 1;
  const unit = set.unit;
  const Backdrop = T.Backdrop;
  const head = (
    <View style={{ alignItems: "center" }}>
      <Animated.View
        style={[
          st.badge,
          {
            borderColor: tone,
            backgroundColor: `${tone}1F`,
            transform: [{ scale: badge }],
          },
        ]}
      >
        <Svg width={30} height={30} viewBox="0 0 24 24">
          <Path
            d={data.cleared ? "M5 12.5l4.5 4.5L19 7.5" : "M7 7l10 10M17 7L7 17"}
            stroke={tone}
            strokeWidth={2.4}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        </Svg>
      </Animated.View>
      <Text style={[st.eyebrow, { color: tone, marginTop: 16, textAlign: "center" }]}>
        {unit.toUpperCase()} {pad2(m.n)} {data.cleared ? "CLEARED" : "FAILED"}
      </Text>
      <Text style={[st.h2, { textAlign: "center" }]}>{m.name}</Text>
      <Text style={[st.sub, { textAlign: "center" }]}>
        {data.cleared
          ? data.newBest
            ? `New best on this ${unit.toLowerCase()}`
            : last
              ? `Every ${unit.toLowerCase()} cleared.`
              : `${unit} ${pad2(m.n + 1)} is open`
          : data.reason}
      </Text>
    </View>
  );
  const stats = (
    <View style={st.grid}>
      <Stat k={k} label="SCORE" value={fmt(data.score)} />
      <Stat k={k} label="LEVELS" value={`${data.levelsCleared} of ${count}`} />
      {data.extra ? <Stat k={k} label={data.extra.label} value={data.extra.value} /> : null}
      <Stat k={k} label="BEST" value={fmt(data.best)} />
    </View>
  );
  const actions = (
    <View style={{ gap: 10 }}>
      {data.cleared && !last ? (
        <Primary
          k={k}
          label={`Continue to ${unit} ${pad2(m.n + 1)}`}
          testID="mission-result-next"
          onPress={() => {
            feel("commit");
            onNext();
          }}
        />
      ) : (
        <Primary
          k={k}
          label={data.cleared ? "Play it again" : "Retry"}
          testID="mission-result-retry"
          onPress={() => {
            feel("commit");
            onReplay();
          }}
        />
      )}
      <View style={{ flexDirection: "row", gap: 10 }}>
        {data.cleared && !last ? (
          <Secondary k={k} label="Replay" flex onPress={onReplay} testID="mission-result-replay" />
        ) : null}
        <Secondary k={k} label={set.title} flex onPress={onMissions} testID="mission-result-list" />
      </View>
    </View>
  );

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, { opacity: v, zIndex: 80, elevation: 80 }]}
      testID="mission-result"
    >
      <Backdrop width={W} height={H} />
      {land ? (
        <View
          style={{
            flex: 1,
            flexDirection: "row",
            alignItems: "center",
            paddingHorizontal: Math.max(28, insets.left + 12),
            gap: 28,
          }}
        >
          <View style={{ flex: 1 }}>{head}</View>
          <View style={{ flex: 1, maxWidth: 420, gap: 14 }}>
            {stats}
            {actions}
          </View>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{
            flexGrow: 1,
            justifyContent: "space-between",
            paddingTop: insets.top + 56,
            paddingBottom: insets.bottom + 24,
            paddingHorizontal: 20,
          }}
        >
          {head}
          <View style={{ gap: 18, marginTop: 28 }}>
            {stats}
            {actions}
          </View>
        </ScrollView>
      )}
    </Animated.View>
  );
}

function Stat({ k, label, value }: { k: Kit; label: string; value: string }) {
  return (
    <View style={k.st.stat}>
      <Text style={k.st.tileLabel}>{label}</Text>
      <Text style={k.st.statValue}>{value}</Text>
    </View>
  );
}

// ----------------------------------------------------------------- //

function makeStyles(S: MissionTheme) {
  return StyleSheet.create({
  sheet: {
    backgroundColor: S.night,
    zIndex: 40,
    elevation: 40,
  },
  back: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.08)",
    alignItems: "center",
    justifyContent: "center",
  },
  eyebrow: {
    ...font.bodyHeavy,
    fontSize: 11,
    letterSpacing: 2,
    color: S.accent,
  },
  h1: {
    ...font.display,
    fontSize: 30,
    color: S.ink,
    marginTop: 6,
  },
  h2: {
    ...font.display,
    fontSize: 28,
    color: S.ink,
    marginTop: 6,
  },
  sub: {
    ...font.body,
    fontSize: 14,
    color: S.soft,
    marginTop: 4,
  },
  track: {
    height: 3,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.12)",
    marginTop: 16,
    marginBottom: 18,
    overflow: "hidden",
  },
  trackFill: {
    height: 3,
    borderRadius: 2,
    backgroundColor: S.accent,
  },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    padding: 18,
    borderRadius: 18,
    backgroundColor: S.card,
    borderWidth: 1,
    borderColor: S.cardLine,
    marginBottom: 12,
  },
  cardNext: {
    borderColor: `${S.accent}B3`,
    backgroundColor: `${S.accent}10`,
  },
  num: {
    ...font.displaySemi,
    fontSize: 30,
    width: 44,
  },
  cardTitle: {
    ...font.display,
    fontSize: 18,
    color: S.ink,
  },
  cardLine: {
    ...font.body,
    fontSize: 13,
    lineHeight: 18,
    color: S.soft,
    marginTop: 2,
  },
  cardFoot: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 10,
  },
  status: {
    ...font.bodyHeavy,
    fontSize: 12,
  },
  briefPanel: {
    backgroundColor: `${S.panel}EB`,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: S.cardLine,
    padding: 22,
    flexGrow: 1,
  },
  brief: {
    ...font.body,
    fontSize: 15,
    lineHeight: 22,
    color: S.ink,
    marginTop: 10,
  },
  levels: {
    ...font.bodyBold,
    fontSize: 12,
    color: S.faint,
    marginTop: 12,
  },
  tiles: {
    flexDirection: "row",
    gap: 10,
    marginTop: 18,
    marginBottom: 20,
  },
  tile: {
    flex: 1,
    padding: 12,
    borderRadius: 14,
    backgroundColor: S.card,
  },
  tileLabel: {
    ...font.bodyHeavy,
    fontSize: 10,
    letterSpacing: 1.6,
    color: S.faint,
  },
  tileValue: {
    ...font.bodyHeavy,
    fontSize: 15,
    color: S.ink,
    marginTop: 6,
  },
  primary: {
    height: 52,
    borderRadius: 26,
    backgroundColor: S.accent,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 18,
  },
  primaryText: {
    ...font.bodyHeavy,
    fontSize: 16,
    color: S.accentInk,
  },
  secondary: {
    height: 48,
    borderRadius: 24,
    backgroundColor: "rgba(255,255,255,0.08)",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  secondaryText: {
    ...font.bodyHeavy,
    fontSize: 15,
    color: S.ink,
  },
  textBtn: {
    ...font.bodyBold,
    fontSize: 15,
    color: S.soft,
  },
  bestLine: {
    ...font.body,
    fontSize: 13,
    color: S.faint,
    textAlign: "center",
    marginTop: 12,
  },
  pauseScrim: {
    backgroundColor: "rgba(3,6,14,0.66)",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 60,
    elevation: 60,
    padding: 16,
  },
  pauseCard: {
    width: "100%",
    maxWidth: 340,
    borderRadius: 24,
    backgroundColor: S.panel,
    borderWidth: 1,
    borderColor: S.cardLine,
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 8,
    gap: 10,
  },
  pauseTitle: {
    ...font.display,
    fontSize: 26,
    color: S.ink,
    textAlign: "center",
  },
  pauseMeta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginBottom: 6,
  },
  pauseMetaText: {
    ...font.body,
    fontSize: 13,
    color: S.soft,
  },
  badge: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  stat: {
    flexBasis: "47%",
    flexGrow: 1,
    padding: 14,
    borderRadius: 14,
    backgroundColor: S.card,
  },
  statValue: {
    ...font.display,
    fontSize: 20,
    color: S.ink,
    marginTop: 6,
  },
});
}

const styleCache: Record<string, ReturnType<typeof makeStyles>> = {};
function stylesFor(slug: string) {
  return (styleCache[slug] ??= makeStyles(missionTheme(slug)));
}
