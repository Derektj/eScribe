// Space — mission screens.
// -----------------------------------------------------------------
// The screens around a Space run, drawn from the approved mockups
// (SpaceSelect, SpaceBrief, SpacePause, SpaceResult):
//
//   • MissionSheet  — on the start page: the mission list, then the
//                     briefing for the mission picked.
//   • MissionPause  — over the console while a mission is paused.
//   • MissionResult — over the play screen when a run ends.
//
// One night-sky look for all of them: deep navy, a quiet star field,
// a soft planet, warm orange for the one action that moves you on.
// Every screen lays out for portrait and landscape.

import { LinearGradient } from "expo-linear-gradient";
import { memo, useEffect, useState } from "react";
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
  RadialGradient,
  Stop,
} from "react-native-svg";

import { feel } from "@/src/games/salihub/feel";
import { font } from "@/src/games/salihub/hub/theme";
import { useLoop } from "@/src/games/salihub/heroes/motion";
import {
  MISSIONS,
  type Mission,
  type MissionProgress,
  isUnlocked,
  loadProgress,
  missionLevels,
  pad2,
  progressNow,
  upNext,
} from "./missions";

export const SPACE = {
  orange: "#F0A75A",
  orangeInk: "#2A1A0C",
  ink: "#EEF1FA",
  soft: "#B9C1DA",
  faint: "#8C96B5",
  card: "rgba(255,255,255,0.06)",
  cardLine: "rgba(255,255,255,0.08)",
  green: "#7FD3A6",
  coral: "#E8746A",
  panel: "#141C3A",
  night: "#0E1633",
} as const;

const fmt = (n: number) => Math.round(n).toLocaleString("en-US");

// ----------------------------------------------------------------- //
// Backdrop                                                           //
// ----------------------------------------------------------------- //

function seeded(i: number) {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

const STARS = Array.from({ length: 70 }, (_, i) => ({
  x: seeded(i),
  y: seeded(i + 100),
  r: 0.5 + seeded(i + 200) * 0.9,
  o: 0.25 + seeded(i + 300) * 0.6,
}));

/** Navy sky, stars and a soft planet. Static: cheap to keep on screen. */
export const SpaceBackdrop = memo(function SpaceBackdrop({
  width,
  height,
  planet = true,
}: {
  width: number;
  height: number;
  planet?: boolean;
}) {
  const pr = Math.min(width, height) * 0.36;
  return (
    <View style={[StyleSheet.absoluteFill, { overflow: "hidden" }]} pointerEvents="none">
      <LinearGradient
        colors={["#1B2A5C", "#0E1633", "#070B1C"]}
        start={{ x: 0.85, y: 0 }}
        end={{ x: 0.15, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
        <Defs>
          <RadialGradient id="pl" cx="38%" cy="34%" r="70%">
            <Stop offset="0" stopColor="#8593CC" stopOpacity="0.8" />
            <Stop offset="0.55" stopColor="#2B3566" stopOpacity="0.6" />
            <Stop offset="1" stopColor="#141A38" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        {STARS.map((s, i) => (
          <Circle
            key={i}
            cx={s.x * width}
            cy={s.y * height}
            r={s.r}
            fill="#FFFFFF"
            opacity={s.o}
          />
        ))}
        {planet ? (
          <Circle cx={width - pr * 0.35} cy={height * 0.17} r={pr} fill="url(#pl)" />
        ) : null}
      </Svg>
    </View>
  );
});

// ----------------------------------------------------------------- //
// Small pieces                                                       //
// ----------------------------------------------------------------- //

function Dashes({ n, of = 4 }: { n: number; of?: number }) {
  return (
    <View style={{ flexDirection: "row", gap: 4 }}>
      {Array.from({ length: of }, (_, i) => (
        <View
          key={i}
          style={{
            width: 12,
            height: 3,
            borderRadius: 2,
            backgroundColor: i < n ? SPACE.orange : "rgba(255,255,255,0.18)",
          }}
        />
      ))}
    </View>
  );
}

function Hearts({ n, of = 3, size = 14 }: { n: number; of?: number; size?: number }) {
  return (
    <View style={{ flexDirection: "row", gap: 4 }}>
      {Array.from({ length: of }, (_, i) => (
        <Svg key={i} width={size} height={size} viewBox="0 0 24 24">
          <Path
            d="M12 21s-7.5-4.6-9.6-9.1C.9 8.6 2.9 4.5 6.7 4.5c2.2 0 3.8 1.2 5.3 3 1.5-1.8 3.1-3 5.3-3 3.8 0 5.8 4.1 4.3 7.4C19.5 16.4 12 21 12 21z"
            fill={i < n ? SPACE.coral : "rgba(255,255,255,0.18)"}
          />
        </Svg>
      ))}
    </View>
  );
}

function Chevron({ color = SPACE.ink }: { color?: string }) {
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
  onPress,
  label,
  testID,
}: {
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
        styles.back,
        { transform: [{ scale: pressed ? 0.94 : 1 }] },
      ]}
    >
      <Chevron />
    </Pressable>
  );
}

function Primary({
  label,
  onPress,
  testID,
}: {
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
        styles.primary,
        { transform: [{ scale: pressed ? 0.97 : 1 }] },
      ]}
    >
      <Text allowFontScaling={false} style={styles.primaryText}>
        {label}
      </Text>
    </Pressable>
  );
}

function Secondary({
  label,
  onPress,
  testID,
  flex,
}: {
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
        styles.secondary,
        flex ? { flex: 1 } : null,
        { transform: [{ scale: pressed ? 0.97 : 1 }] },
      ]}
    >
      <Text allowFontScaling={false} style={styles.secondaryText}>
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
// Rocket (briefing art)                                              //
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

// ----------------------------------------------------------------- //
// Mission list + briefing (start page)                               //
// ----------------------------------------------------------------- //

export function MissionSheet({
  onClose,
  onStart,
}: {
  onClose: () => void;
  onStart: (m: Mission, coordsLocked: boolean | null) => void;
}) {
  const { width: W, height: H } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [progress, setProgress] = useState<MissionProgress | null>(progressNow());
  const [picked, setPicked] = useState<Mission | null>(null);
  const [shown] = useState(() => new Animated.Value(0));

  useEffect(() => {
    let alive = true;
    loadProgress().then((p) => {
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
  }, [shown]);

  const close = () => {
    Animated.timing(shown, {
      toValue: 0,
      duration: 240,
      easing: Easing.in(Easing.cubic),
      useNativeDriver: true,
    }).start(() => onClose());
  };

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, styles.sheet, { opacity: shown }]}
      testID="space-missions"
    >
      <SpaceBackdrop width={W} height={H} />
      {picked ? (
        <Brief
          key={picked.n}
          mission={picked}
          progress={progress}
          W={W}
          H={H}
          top={insets.top}
          bottom={insets.bottom}
          onBack={() => setPicked(null)}
          onStart={() => onStart(picked, progress?.coordsLocked ?? null)}
        />
      ) : (
        <List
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
    </Animated.View>
  );
}

function List({
  progress,
  W,
  top,
  bottom,
  onBack,
  onPick,
}: {
  progress: MissionProgress | null;
  W: number;
  top: number;
  bottom: number;
  onBack: () => void;
  onPick: (m: Mission) => void;
}) {
  const cleared = progress?.cleared.length ?? 0;
  const bests = Object.values(progress?.best ?? {});
  const best = bests.length ? Math.max(...bests) : 0;
  const next = upNext(progress);
  const colW = Math.min(W - 40, 560);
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
        <RoundBack onPress={onBack} label="Close missions" testID="space-missions-close" />
        <Rise delay={40}>
          <Text style={styles.eyebrow}>SPACE · ZERO-GRAVITY ADVENTURE</Text>
          <Text style={styles.h1}>Missions</Text>
          <Text style={styles.sub}>
            {cleared === 0
              ? "Four missions, three levels each."
              : `${cleared} of 4 cleared${best ? ` · Best ${fmt(best)}` : ""}`}
          </Text>
          <View style={styles.track}>
            <View style={[styles.trackFill, { width: `${(cleared / 4) * 100}%` }]} />
          </View>
        </Rise>
        {MISSIONS.map((m, i) => {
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
                accessibilityLabel={`Mission ${m.n}, ${m.name}${open ? "" : ", locked"}`}
                testID={`space-mission-${m.n}`}
                style={({ pressed }) => [
                  styles.card,
                  isNext && styles.cardNext,
                  !open && { opacity: 0.55 },
                  { transform: [{ scale: pressed ? 0.98 : 1 }] },
                ]}
              >
                <Text
                  allowFontScaling={false}
                  style={[styles.num, { color: isNext ? SPACE.orange : "#C9D0E6" }]}
                >
                  {pad2(m.n)}
                </Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle}>{m.name}</Text>
                  <Text style={styles.cardLine}>{m.line}</Text>
                  <View style={styles.cardFoot}>
                    {done ? (
                      <Text style={[styles.status, { color: SPACE.green }]}>
                        ✓ Cleared{b ? ` · ${fmt(b)}` : ""}
                      </Text>
                    ) : isNext ? (
                      <Text style={[styles.status, { color: SPACE.orange }]}>● Up next</Text>
                    ) : open ? (
                      <Text style={[styles.status, { color: SPACE.soft }]}>Open</Text>
                    ) : (
                      <Text style={[styles.status, { color: SPACE.faint }]}>
                        Locked · clear {pad2(m.n - 1)}
                      </Text>
                    )}
                    <Dashes n={m.difficulty} />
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
  mission: m,
  progress,
  W,
  H,
  top,
  bottom,
  onBack,
  onStart,
}: {
  mission: Mission;
  progress: MissionProgress | null;
  W: number;
  H: number;
  top: number;
  bottom: number;
  onBack: () => void;
  onStart: () => void;
}) {
  const land = W > H;
  const best = progress?.best[String(m.n)];
  const coords = progress?.coordsLocked;
  const body = (
    <View>
      <Text style={styles.eyebrow}>MISSION {pad2(m.n)}</Text>
      <Text style={styles.h2}>{m.name}</Text>
      <Text style={styles.brief}>{m.brief}</Text>
      <Text style={styles.levels}>
        {missionLevels(m)
          .map((n, i) => `${pad2(m.first + i)} ${n}`)
          .join("   ·   ")}
      </Text>
      {m.n === 4 ? (
        <Text style={[styles.levels, { color: coords ? SPACE.green : SPACE.faint }]}>
          {coords === true
            ? "Earth's coordinates: locked in Mission 01. Clear re-entry."
            : coords === false
              ? "Earth's coordinates: not locked in Mission 01. Blind re-entry."
              : "Earth's coordinates: not on file yet. Blind re-entry."}
        </Text>
      ) : null}
      <View style={styles.tiles}>
        <View style={styles.tile}>
          <Text style={styles.tileLabel}>OBJECTIVE</Text>
          <Text style={styles.tileValue}>3 levels</Text>
        </View>
        <View style={styles.tile}>
          <Text style={styles.tileLabel}>DIFFICULTY</Text>
          <View style={{ marginTop: 9 }}>
            <Dashes n={m.difficulty} />
          </View>
        </View>
        <View style={styles.tile}>
          <Text style={styles.tileLabel}>LIVES</Text>
          <View style={{ marginTop: 7 }}>
            <Hearts n={3} />
          </View>
        </View>
      </View>
      <Primary
        label="Start mission"
        testID="space-mission-start"
        onPress={onStart}
      />
      <Text style={styles.bestLine}>
        {best ? `Best on this mission · ${fmt(best)}` : "No runs on this mission yet"}
      </Text>
    </View>
  );

  if (land) {
    const colW = Math.min(460, W * 0.52);
    return (
      <View style={{ flex: 1, flexDirection: "row" }}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <Rocket height={Math.min(H * 0.62, 260)} />
        </View>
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
          <RoundBack onPress={onBack} label="Back to missions" testID="space-brief-back" />
        </View>
      </View>
    );
  }

  const colW = Math.min(W, 560);
  return (
    <ScrollView
      contentContainerStyle={{ flexGrow: 1, alignItems: "center" }}
      showsVerticalScrollIndicator={false}
    >
      <View style={{ width: colW, flex: 1 }}>
        <View
          style={{
            minHeight: Math.max(220, H * 0.4),
            paddingTop: top + 12,
            paddingHorizontal: 20,
          }}
        >
          <RoundBack onPress={onBack} label="Back to missions" testID="space-brief-back" />
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
            <Rocket height={Math.min(H * 0.3, 240)} />
          </View>
        </View>
        <Rise style={[styles.briefPanel, { paddingBottom: bottom + 20 }]}>{body}</Rise>
      </View>
    </ScrollView>
  );
}

// ----------------------------------------------------------------- //
// Pause (over the console)                                           //
// ----------------------------------------------------------------- //

export function MissionPause({
  mission: m,
  level,
  hud,
  onResume,
  onRestart,
  onMissions,
}: {
  mission: Mission;
  level: number;
  hud: { score: number; lives: number };
  onResume: () => void;
  onRestart: () => void;
  onMissions: () => void;
}) {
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
    <Animated.View style={[StyleSheet.absoluteFill, styles.pauseScrim, { opacity: v }]}>
      <Animated.View
        testID="space-pause"
        style={[
          styles.pauseCard,
          {
            transform: [
              { scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) },
            ],
          },
        ]}
      >
        <Text style={[styles.eyebrow, { textAlign: "center" }]}>
          PAUSED · MISSION {pad2(m.n)}
        </Text>
        <Text style={styles.pauseTitle}>Take a breath</Text>
        <View style={styles.pauseMeta}>
          <Text style={styles.pauseMetaText}>
            {fmt(hud.score)} pts · Level {Math.min(3, Math.max(1, level - m.first + 1))} of 3
          </Text>
          <Hearts n={hud.lives} size={12} />
        </View>
        <Primary
          label="Resume"
          testID="space-resume"
          onPress={() => {
            feel("tap");
            onResume();
          }}
        />
        <Secondary label="Restart mission" testID="space-restart" onPress={onRestart} />
        <Pressable
          onPress={() => {
            feel("tap");
            onMissions();
          }}
          accessibilityRole="button"
          testID="space-pause-missions"
          style={{ paddingVertical: 12, alignItems: "center" }}
        >
          <Text style={styles.textBtn}>Mission select</Text>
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
  ink: number;
  best: number;
  newBest: boolean;
};

export function MissionResult({
  mission: m,
  data,
  onNext,
  onReplay,
  onMissions,
}: {
  mission: Mission;
  data: ResultData;
  onNext: () => void;
  onReplay: () => void;
  onMissions: () => void;
}) {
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

  const tone = data.cleared ? SPACE.green : SPACE.coral;
  const last = m.n === 4;
  const head = (
    <View style={{ alignItems: "center" }}>
      <Animated.View
        style={[
          styles.badge,
          {
            borderColor: tone,
            backgroundColor: data.cleared ? "rgba(127,211,166,0.12)" : "rgba(232,116,106,0.12)",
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
      <Text style={[styles.eyebrow, { color: tone, marginTop: 16, textAlign: "center" }]}>
        MISSION {pad2(m.n)} {data.cleared ? "CLEARED" : "FAILED"}
      </Text>
      <Text style={[styles.h2, { textAlign: "center" }]}>{m.name}</Text>
      <Text style={[styles.sub, { textAlign: "center" }]}>
        {data.cleared
          ? data.newBest
            ? "New best on this mission"
            : last
              ? "Home again. Every mission cleared."
              : `Mission ${pad2(m.n + 1)} is open`
          : data.reason}
      </Text>
    </View>
  );
  const stats = (
    <View style={styles.grid}>
      <Stat label="SCORE" value={fmt(data.score)} />
      <Stat label="LEVELS" value={`${data.levelsCleared} of 3`} />
      <Stat label="INK COLLECTED" value={fmt(data.ink)} />
      <Stat label="BEST" value={fmt(data.best)} />
    </View>
  );
  const actions = (
    <View style={{ gap: 10 }}>
      {data.cleared && !last ? (
        <Primary
          label={`Continue to Mission ${pad2(m.n + 1)}`}
          testID="space-result-next"
          onPress={() => {
            feel("commit");
            onNext();
          }}
        />
      ) : (
        <Primary
          label={data.cleared ? "Fly it again" : "Retry"}
          testID="space-result-retry"
          onPress={() => {
            feel("commit");
            onReplay();
          }}
        />
      )}
      <View style={{ flexDirection: "row", gap: 10 }}>
        {data.cleared && !last ? (
          <Secondary label="Replay" flex onPress={onReplay} testID="space-result-replay" />
        ) : null}
        <Secondary label="Missions" flex onPress={onMissions} testID="space-result-missions" />
      </View>
    </View>
  );

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, { opacity: v, zIndex: 80, elevation: 80 }]}
      testID="space-result"
    >
      <SpaceBackdrop width={W} height={H} />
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

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.tileLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
    </View>
  );
}

// ----------------------------------------------------------------- //

const styles = StyleSheet.create({
  sheet: {
    backgroundColor: SPACE.night,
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
    color: SPACE.orange,
  },
  h1: {
    ...font.display,
    fontSize: 30,
    color: SPACE.ink,
    marginTop: 6,
  },
  h2: {
    ...font.display,
    fontSize: 28,
    color: SPACE.ink,
    marginTop: 6,
  },
  sub: {
    ...font.body,
    fontSize: 14,
    color: SPACE.soft,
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
    backgroundColor: SPACE.orange,
  },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    padding: 18,
    borderRadius: 18,
    backgroundColor: SPACE.card,
    borderWidth: 1,
    borderColor: SPACE.cardLine,
    marginBottom: 12,
  },
  cardNext: {
    borderColor: "rgba(240,167,90,0.7)",
    backgroundColor: "rgba(240,167,90,0.06)",
  },
  num: {
    ...font.displaySemi,
    fontSize: 30,
    width: 44,
  },
  cardTitle: {
    ...font.display,
    fontSize: 18,
    color: SPACE.ink,
  },
  cardLine: {
    ...font.body,
    fontSize: 13,
    lineHeight: 18,
    color: SPACE.soft,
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
    backgroundColor: "rgba(14,22,51,0.92)",
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: SPACE.cardLine,
    padding: 22,
    flexGrow: 1,
  },
  brief: {
    ...font.body,
    fontSize: 15,
    lineHeight: 22,
    color: "#E8ECF4",
    marginTop: 10,
  },
  levels: {
    ...font.bodyBold,
    fontSize: 12,
    color: SPACE.faint,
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
    backgroundColor: SPACE.card,
  },
  tileLabel: {
    ...font.bodyHeavy,
    fontSize: 10,
    letterSpacing: 1.6,
    color: SPACE.faint,
  },
  tileValue: {
    ...font.bodyHeavy,
    fontSize: 15,
    color: SPACE.ink,
    marginTop: 6,
  },
  primary: {
    height: 52,
    borderRadius: 26,
    backgroundColor: SPACE.orange,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 18,
  },
  primaryText: {
    ...font.bodyHeavy,
    fontSize: 16,
    color: SPACE.orangeInk,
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
    color: SPACE.ink,
  },
  textBtn: {
    ...font.bodyBold,
    fontSize: 15,
    color: SPACE.soft,
  },
  bestLine: {
    ...font.body,
    fontSize: 13,
    color: SPACE.faint,
    textAlign: "center",
    marginTop: 12,
  },
  pauseScrim: {
    backgroundColor: "rgba(5,8,20,0.72)",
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
    backgroundColor: SPACE.panel,
    borderWidth: 1,
    borderColor: SPACE.cardLine,
    paddingHorizontal: 20,
    paddingTop: 22,
    paddingBottom: 8,
    gap: 10,
  },
  pauseTitle: {
    ...font.display,
    fontSize: 26,
    color: SPACE.ink,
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
    color: SPACE.soft,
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
    backgroundColor: SPACE.card,
  },
  statValue: {
    ...font.display,
    fontSize: 20,
    color: SPACE.ink,
    marginTop: 6,
  },
});
