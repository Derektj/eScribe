// SPACE — the launch: station, countdown and takeoff.
// -----------------------------------------------------------------
// Replaces the generic letter + 3-2-1 entrance for Space with a real
// launch, in landscape:
//
//   0.0 s  Pad 07 at dusk. Rocket on the pad, gantry beside it, pad
//          lights, the four pre-flight checks light up in turn.
//   2.2 s  T-minus 3, 2, 1. The gantry arms swing clear on 2 and 1.
//   4.6 s  Ignition: flame, steam blooming off the pad, the picture
//          starts to shake and a rumble builds in your hand.
//   5.4 s  Liftoff. The rocket climbs slowly, then faster (it is
//          heavy), the camera follows it up, the sky turns to space,
//          speed streaks pass, and Earth's curve appears below.
//   8.2 s  Hand-off to the game, which has held still underneath.
//
// One sound file carries the whole sequence so picture and sound can
// never drift apart. Haptics follow the same timeline: ticks for the
// checks and the count, a rising rumble for ignition, a heavy thud at
// liftoff, fading as the rocket climbs away.
//
// Tap anywhere to skip. Native-driver animation only.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { createAudioPlayer, type AudioPlayer } from "expo-audio";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Checklist, KitProvider, SkipPill, StagePill, StatsBar, THEMES, Toast, useKitFonts } from "@/src/games/salihub/console-kit/kit";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import Svg, {
  Circle,
  Defs,
  Ellipse,
  LinearGradient as SvgLinear,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from "react-native-svg";

import { useReduceMotion } from "@/src/games/salihub/heroes/motion";
import { gamesOn } from "@/src/games/salihub/sound-prefs";
import {
  paintRoot,
  setEntering,
} from "@/src/games/salihub/transition/entrance";
import { haptic, hapticSelection } from "@/src/games/space/haptics";

const NAVY = "#070B24";
const VIOLET = "#7B61FF";
const VIOLET_SOFT = "#A897FF";
const GREEN = "#4BE0A8";
const INK = "#E9ECFF";
const MUTE = "#8F97C9";

const SEEN_KEY = "mee.space.launch.seen.v1";

// Timeline (ms from the start of the scene).
const T = {
  checks: [400, 800, 1200, 1600],
  count: [2200, 3000, 3800],
  ignite: 4600,
  liftoff: 5400,
  follow: 6300,
  space: 6500,
  streaks: 7000,
  earth: 7400,
  settle: 8200,
  out: 9150,
};
const OUT_MS = 450;
const SETTLE_MS = 950;
// The in-game rocket's height (px): the launch rocket shrinks to
// exactly this and to the game's start spot, so the two are one ship.
const GAME_ROCKET_H = 57;

const CHECKS = ["Fuel loaded", "Systems green", "Guidance locked", "Go for launch"];

// Fixed star field (seeded so it never jumps between renders).
function makeStars(n: number) {
  let s = 1234567;
  const r = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  return Array.from({ length: n }, () => ({
    x: r(),
    y: r(),
    r: 0.5 + r() * 1.2,
    o: 0.35 + r() * 0.6,
  }));
}
const STARS = makeStars(90);
const PUFFS = Array.from({ length: 16 }, (_, i) => ({
  dir: i % 2 === 0 ? -1 : 1,
  spread: 0.35 + ((i * 37) % 100) / 100,
  rise: ((i * 53) % 100) / 100,
  delay: (i * 70) % 600,
  size: 0.8 + ((i * 29) % 60) / 100,
}));
const STREAKS = Array.from({ length: 26 }, (_, i) => ({
  x: ((i * 61) % 100) / 100,
  y: ((i * 37) % 100) / 100,
  h: 0.12 + ((i * 17) % 30) / 100,
  o: 0.25 + ((i * 23) % 50) / 100,
}));

// ------------------------------------------------------------ sound
let player: AudioPlayer | null = null;
function launchPlayer(): AudioPlayer | null {
  if (player) return player;
  try {
    player = createAudioPlayer(
      require("@/assets/sounds/salihub/space/launch.m4a"),
    );
    player.volume = 0.9;
  } catch {
    player = null;
  }
  return player;
}
/** Decode ahead so the sound starts on time. */
export function warmLaunchSound() {
  launchPlayer();
}
// A Restart unmounts the old launch (which fades its sound out) and
// mounts a new one that starts the same player. The old fade must
// never pause the new run, so each fade is cancelled by the next play.
let fadeId: ReturnType<typeof setInterval> | null = null;
function cancelFade() {
  if (fadeId != null) clearInterval(fadeId);
  fadeId = null;
}
function playLaunch(fromMs: number) {
  cancelFade();
  if (!gamesOn()) return;
  const p = launchPlayer();
  if (!p) return;
  try {
    p.pause();
    p.volume = 0.9;
    const start = () => {
      try {
        p.play();
      } catch {}
    };
    const seek = p.seekTo(fromMs / 1000) as unknown;
    if (seek && typeof (seek as Promise<void>).then === "function") {
      (seek as Promise<void>).then(start, start);
    } else start();
  } catch {}
}
function fadeLaunch() {
  const p = player;
  if (!p) return;
  cancelFade();
  let v = p.volume;
  const id = setInterval(() => {
    v -= 0.09;
    try {
      if (v <= 0) {
        clearInterval(id);
        if (fadeId === id) fadeId = null;
        p.pause();
        p.volume = 0.9;
      } else p.volume = v;
    } catch {
      clearInterval(id);
    }
  }, 30);
  fadeId = id;
}

// ------------------------------------------------------------ art
function Rocket({ w, h }: { w: number; h: number }) {
  return (
    <Svg width={w} height={h} viewBox="0 0 60 190">
      <Defs>
        <SvgLinear id="lsBody" x1="0" x2="1" y1="0" y2="0">
          <Stop offset="0" stopColor="#B9C0EE" />
          <Stop offset="0.45" stopColor="#FFFFFF" />
          <Stop offset="1" stopColor="#9AA3DA" />
        </SvgLinear>
        <SvgLinear id="lsNose" x1="0" x2="1" y1="0" y2="0">
          <Stop offset="0" stopColor="#5B43D9" />
          <Stop offset="0.5" stopColor={VIOLET} />
          <Stop offset="1" stopColor="#4A35B8" />
        </SvgLinear>
        <SvgLinear id="lsBell" x1="0" x2="1" y1="0" y2="0">
          <Stop offset="0" stopColor="#2A2F55" />
          <Stop offset="0.5" stopColor="#59608F" />
          <Stop offset="1" stopColor="#23284A" />
        </SvgLinear>
      </Defs>
      {/* fins */}
      <Path d="M14 120 L2 172 L14 166 Z" fill="url(#lsNose)" />
      <Path d="M46 120 L58 172 L46 166 Z" fill="url(#lsNose)" />
      {/* body */}
      <Path
        d="M30 4 C44 26 47 58 46 168 H14 C13 58 16 26 30 4 Z"
        fill="url(#lsBody)"
      />
      {/* nose */}
      <Path
        d="M30 4 C40 18 44 34 45 46 H15 C16 34 20 18 30 4 Z"
        fill="url(#lsNose)"
      />
      {/* bands and panel lines */}
      <Rect x="14" y="98" width="32" height="5" fill="#3A4590" opacity={0.85} />
      <Rect x="14" y="150" width="32" height="4" fill="#3A4590" opacity={0.7} />
      <Path d="M30 50 V96" stroke="#C9CEF2" strokeWidth={0.8} />
      {/* window */}
      <Circle
        cx="30"
        cy="70"
        r="8.5"
        fill="#0D1440"
        stroke={VIOLET_SOFT}
        strokeWidth={3}
      />
      <Circle cx="27.5" cy="67.5" r="2.4" fill="#FFFFFF" opacity={0.7} />
      {/* centre fin */}
      <Path d="M28.5 132 H31.5 L32.5 170 H27.5 Z" fill="#4A35B8" />
      {/* nozzle */}
      <Path d="M20 168 H40 L44 184 H16 Z" fill="url(#lsBell)" />
    </Svg>
  );
}

function Flame({ w, h }: { w: number; h: number }) {
  return (
    <Svg width={w} height={h} viewBox="0 0 40 120">
      <Defs>
        <RadialGradient id="lsFlameO" cx="50%" cy="10%" rx="55%" ry="95%">
          <Stop offset="0" stopColor="#FFF4D6" stopOpacity={1} />
          <Stop offset="0.35" stopColor="#FFC562" stopOpacity={0.95} />
          <Stop offset="0.7" stopColor="#FF7A3D" stopOpacity={0.6} />
          <Stop offset="1" stopColor="#FF4F2E" stopOpacity={0} />
        </RadialGradient>
        <RadialGradient id="lsFlameI" cx="50%" cy="5%" rx="40%" ry="70%">
          <Stop offset="0" stopColor="#FFFFFF" stopOpacity={1} />
          <Stop offset="0.6" stopColor="#CFE3FF" stopOpacity={0.7} />
          <Stop offset="1" stopColor="#9FC2FF" stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Ellipse cx="20" cy="50" rx="19" ry="60" fill="url(#lsFlameO)" />
      <Ellipse cx="20" cy="30" rx="8" ry="34" fill="url(#lsFlameI)" />
    </Svg>
  );
}

function Puff({ size }: { size: number }) {
  return (
    <Svg width={size} height={size}>
      <Defs>
        <RadialGradient id="lsPuff" cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor="#F1F3FF" stopOpacity={0.95} />
          <Stop offset="0.55" stopColor="#C9CFEE" stopOpacity={0.55} />
          <Stop offset="1" stopColor="#9AA2CF" stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Circle cx={size / 2} cy={size / 2} r={size / 2} fill="url(#lsPuff)" />
    </Svg>
  );
}

function Gantry({ w, h }: { w: number; h: number }) {
  // A lattice tower, drawn once.
  const cells = 9;
  const ch = h / cells;
  const lines: string[] = [];
  for (let i = 0; i < cells; i++) {
    const y0 = i * ch;
    const y1 = y0 + ch;
    lines.push(`M0 ${y0} L${w} ${y1} M${w} ${y0} L0 ${y1} M0 ${y1} H${w}`);
  }
  return (
    <Svg width={w} height={h}>
      <Rect x={0} y={0} width={3} height={h} fill="#3A4590" />
      <Rect x={w - 3} y={0} width={3} height={h} fill="#3A4590" />
      <Path
        d={lines.join(" ")}
        stroke="#5967C9"
        strokeOpacity={0.55}
        strokeWidth={1.2}
      />
    </Svg>
  );
}

// ------------------------------------------------------------ scene
type Stage = "hold" | "run" | "out" | "done";

export function SpaceLaunch({ accent }: { accent: string }) {
  const { width: W, height: H } = useWindowDimensions();
  const reduce = useReduceMotion();
  const ff = useKitFonts();
  const insets = useSafeAreaInsets();
  const landscape = W > H;
  const [stage, setStage] = useState<Stage>("hold");
  const [checks, setChecks] = useState(0);
  const [count, setCount] = useState<number | null>(null);
  const [alt, setAlt] = useState<number | null>(null);
  const [seen, setSeen] = useState(false);

  // Animated values (created once).
  const [fadeIn] = useState(() => new Animated.Value(0));
  const [armA] = useState(() => new Animated.Value(0));
  const [armB] = useState(() => new Animated.Value(0));
  const [flame] = useState(() => new Animated.Value(0));
  const [flick] = useState(() => new Animated.Value(0));
  const [steam] = useState(() => new Animated.Value(0));
  const [shake] = useState(() => new Animated.Value(0));
  const [shakeAmp] = useState(() => new Animated.Value(0));
  const [rise] = useState(() => new Animated.Value(0));
  const [camera] = useState(() => new Animated.Value(0));
  const [space] = useState(() => new Animated.Value(0));
  const [streak] = useState(() => new Animated.Value(0));
  const [streakRun] = useState(() => new Animated.Value(0));
  const [earth] = useState(() => new Animated.Value(0));
  const [hudOut] = useState(() => new Animated.Value(1));
  const [beat] = useState(() => new Animated.Value(0));
  const [out] = useState(() => new Animated.Value(1));
  const [settle] = useState(() => new Animated.Value(0));
  const [telem] = useState(() => new Animated.Value(1));
  const [orbit, setOrbit] = useState(false);

  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const ticks = useRef<ReturnType<typeof setInterval>[]>([]);

  useEffect(() => {
    setEntering(true);
    paintRoot(NAVY);
    warmLaunchSound();
    let alive = true;
    AsyncStorage.getItem(SEEN_KEY)
      .then((v) => {
        if (alive && v === "1") setSeen(true);
      })
      .catch(() => {});
    const tm = timers.current;
    const tk = ticks.current;
    return () => {
      alive = false;
      tm.forEach(clearTimeout);
      tk.forEach(clearInterval);
      fadeLaunch();
      setEntering(false);
    };
  }, []);

  // Wait for the phone to finish turning to landscape.
  useEffect(() => {
    if (stage !== "hold") return;
    const settled = landscape || Platform.OS === "web";
    const t = setTimeout(() => setStage("run"), settled ? 300 : 1500);
    return () => clearTimeout(t);
  }, [stage, landscape]);

  // The whole timeline.
  useEffect(() => {
    if (stage !== "run") return;
    const at = (ms: number, f: () => void) => {
      timers.current.push(setTimeout(f, reduce ? Math.min(ms, 400) : ms));
    };
    const every = (ms: number, f: () => void) => {
      const id = setInterval(f, ms);
      ticks.current.push(id);
      return id;
    };
    const tm = (
      v: Animated.Value,
      to: number,
      ms: number,
      ease = Easing.out(Easing.cubic),
    ) =>
      Animated.timing(v, {
        toValue: to,
        duration: ms,
        easing: ease,
        useNativeDriver: true,
      });

    playLaunch(0);
    tm(fadeIn, 1, 500).start();

    if (reduce) {
      at(300, () => setStage("out"));
      return;
    }

    T.checks.forEach((ms, i) =>
      at(ms, () => {
        setChecks(i + 1);
        hapticSelection();
      }),
    );
    T.count.forEach((ms, i) =>
      at(ms, () => {
        setCount(3 - i);
        haptic(i === 2 ? "medium" : "light");
        beat.setValue(0);
        tm(beat, 1, 760).start();
        if (i === 1) tm(armA, 1, 700).start();
        if (i === 2) tm(armB, 1, 700).start();
      }),
    );

    // Flame flicker runs from ignition to the end.
    const flicker = Animated.loop(
      Animated.sequence([
        Animated.timing(flick, {
          toValue: 1,
          duration: 70,
          useNativeDriver: true,
        }),
        Animated.timing(flick, {
          toValue: 0,
          duration: 90,
          useNativeDriver: true,
        }),
      ]),
    );
    // Camera shake: a fast jitter, scaled by shakeAmp.
    const jitter = Animated.loop(
      Animated.sequence([
        Animated.timing(shake, {
          toValue: 1,
          duration: 45,
          useNativeDriver: true,
        }),
        Animated.timing(shake, {
          toValue: -0.7,
          duration: 55,
          useNativeDriver: true,
        }),
        Animated.timing(shake, {
          toValue: 0.5,
          duration: 40,
          useNativeDriver: true,
        }),
        Animated.timing(shake, {
          toValue: -1,
          duration: 50,
          useNativeDriver: true,
        }),
      ]),
    );

    at(T.ignite, () => {
      setCount(null);
      flicker.start();
      jitter.start();
      tm(flame, 0.55, 500).start();
      tm(steam, 1, 2600, Easing.out(Easing.quad)).start();
      tm(shakeAmp, 0.6, 800, Easing.in(Easing.quad)).start();
      tm(hudOut, 0, 600).start();
      // Rumble builds in the hand.
      let n = 0;
      const id = every(60, () => {
        n += 1;
        haptic(n < 7 ? "light" : "medium");
      });
      at(T.liftoff - 40, () => clearInterval(id));
    });

    at(T.liftoff, () => {
      haptic("heavy");
      tm(flame, 1, 400).start();
      tm(shakeAmp, 1, 300).start();
      // Heavy at first, then faster and faster.
      tm(rise, 1, 2900, Easing.bezier(0.55, 0, 0.75, 0.55)).start();
      let n = 0;
      const id = every(55, () => {
        n += 1;
        haptic(n % 3 === 0 ? "heavy" : "medium");
      });
      at(T.liftoff + 1100, () => clearInterval(id));
      at(T.liftoff + 1150, () => {
        let m = 0;
        const id2 = every(95, () => {
          m += 1;
          haptic("light");
          if (m > 9) clearInterval(id2);
        });
      });
      // Telemetry ticks up as it climbs.
      const t0 = Date.now();
      const id3 = every(100, () => {
        const s = (Date.now() - t0) / 1000;
        setAlt(Math.round(s * s * 6.5 * 10) / 10);
      });
      at(T.out, () => clearInterval(id3));
    });

    at(T.follow, () => {
      tm(camera, 1, 2000, Easing.in(Easing.cubic)).start();
      tm(shakeAmp, 0.15, 1800).start();
    });
    at(T.space, () => {
      tm(space, 1, 1700, Easing.inOut(Easing.quad)).start();
    });
    at(T.streaks, () => {
      tm(streak, 0.7, 400).start();
      Animated.loop(
        Animated.timing(streakRun, {
          toValue: 1,
          duration: 380,
          easing: Easing.linear,
          useNativeDriver: true,
        }),
      ).start();
    });
    at(T.earth, () => {
      tm(earth, 1, 900).start();
      tm(streak, 0, 900).start();
    });
    // Orbit insertion: the camera stops chasing, the rocket eases
    // down and shrinks into its in-game size and spot over Earth's
    // limb (the game draws the same limb), then the scene fades.
    at(T.settle, () => {
      setOrbit(true);
      tm(settle, 1, SETTLE_MS, Easing.inOut(Easing.cubic)).start();
      tm(telem, 0, 500).start();
      tm(shakeAmp, 0, 500).start();
      haptic("light");
    });
    at(T.out, () => setStage("out"));
  }, [
    settle,
    telem,
    stage,
    reduce,
    fadeIn,
    beat,
    armA,
    armB,
    flame,
    flick,
    steam,
    shake,
    shakeAmp,
    rise,
    camera,
    space,
    streak,
    streakRun,
    earth,
    hudOut,
  ]);

  useEffect(() => {
    if (stage !== "out") return;
    AsyncStorage.setItem(SEEN_KEY, "1").catch(() => {});
    Animated.timing(out, {
      toValue: 0,
      duration: OUT_MS,
      easing: Easing.inOut(Easing.quad),
      useNativeDriver: true,
    }).start(() => {
      timers.current.forEach(clearTimeout);
      ticks.current.forEach(clearInterval);
      setStage("done");
      setEntering(false);
    });
  }, [stage, out]);

  const skip = () => {
    if (stage !== "run") return;
    timers.current.forEach(clearTimeout);
    ticks.current.forEach(clearInterval);
    fadeLaunch();
    setStage("out");
  };

  // ---- layout numbers (all from the landscape height)
  const geo = useMemo(() => {
    const groundY = H * 0.8;
    const rh = H * 0.5;
    const rw = rh * (60 / 190);
    const rx = W * 0.5 - rw / 2;
    const padH = H * 0.045;
    const ry = groundY - padH - rh * 0.97;
    const gW = rw * 0.62;
    const gH = rh * 1.12;
    const gx = rx + rw + rw * 0.28;
    return { groundY, rh, rw, rx, ry, padH, gW, gH, gx };
  }, [W, H]);

  if (stage === "done") return null;

  const { groundY, rh, rw, rx, ry, padH, gW, gH, gx } = geo;
  const shakeX = Animated.multiply(shake, Animated.multiply(shakeAmp, 3.2));
  const shakeY = Animated.multiply(shake, Animated.multiply(shakeAmp, -2.2));
  const worldY = camera.interpolate({
    inputRange: [0, 1],
    outputRange: [0, H * 1.5],
  });
  // Where the climb leaves the rocket's centre, and where the game
  // holds its ship (centre of the screen).
  const climbCentre = ry - H * 0.42 + H * 0.22 + rh / 2;
  const rocketY = Animated.add(
    Animated.add(
      rise.interpolate({ inputRange: [0, 1], outputRange: [0, -H * 0.42] }),
      camera.interpolate({ inputRange: [0, 1], outputRange: [0, H * 0.22] }),
    ),
    settle.interpolate({
      inputRange: [0, 1],
      outputRange: [0, H * 0.5 - climbCentre],
    }),
  );
  const rocketScale = settle.interpolate({
    inputRange: [0, 1],
    outputRange: [1, GAME_ROCKET_H / rh],
  });
  const flameScaleY = Animated.add(
    flame.interpolate({
      inputRange: [0, 0.55, 1],
      outputRange: [0.01, 0.75, 1.25],
    }),
    flick.interpolate({ inputRange: [0, 1], outputRange: [0, 0.09] }),
  );
  const countPop = beat.interpolate({
    inputRange: [0, 0.2, 1],
    outputRange: [1.3, 1, 0.96],
  });
  const countOp = beat.interpolate({
    inputRange: [0, 0.12, 0.85, 1],
    outputRange: [0, 1, 1, 0.2],
  });
  const showSkip = seen && stage === "run";

  return (
    <KitProvider theme={THEMES.space}>
    <Animated.View
      style={[StyleSheet.absoluteFill, styles.layer, { opacity: out }]}
    >
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={skip}
        accessibilityLabel="Skip launch"
      >
        {/* sky at dusk */}
        <LinearGradient
          colors={["#060920", "#111A55", "#2B2E7E", "#5A3F8E"]}
          locations={[0, 0.45, 0.72, 0.8]}
          style={StyleSheet.absoluteFill}
        />
        {/* deep space fades in as we climb */}
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            { backgroundColor: "#04061A", opacity: space },
          ]}
        />
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            { opacity: Animated.add(0.45, Animated.multiply(space, 0.55)) },
          ]}
        >
          <Svg width={W} height={H}>
            {STARS.map((s, i) => (
              <Circle
                key={i}
                cx={s.x * W}
                cy={s.y * H * 0.9}
                r={s.r}
                fill="#FFFFFF"
                opacity={s.o}
              />
            ))}
          </Svg>
        </Animated.View>

        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            {
              opacity: fadeIn,
              transform: [{ translateX: shakeX }, { translateY: shakeY }],
            },
          ]}
        >
          {/* the ground world: moves down as the camera follows the rocket */}
          <Animated.View
            style={[
              StyleSheet.absoluteFill,
              { transform: [{ translateY: worldY }] },
            ]}
          >
            {/* horizon glow */}
            <LinearGradient
              colors={[
                "rgba(140,110,230,0)",
                "rgba(140,110,230,0.35)",
                "rgba(255,170,120,0.18)",
              ]}
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                top: groundY - H * 0.22,
                height: H * 0.22,
              }}
            />
            {/* ground */}
            <View
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                top: groundY,
                height: H * 0.9,
                backgroundColor: "#0A0E2C",
              }}
            />
            <Svg
              width={W}
              height={H * 0.2}
              style={{ position: "absolute", top: groundY - 1 }}
            >
              <Rect
                x={0}
                y={0}
                width={W}
                height={1.5}
                fill="#6E7BE0"
                opacity={0.6}
              />
              {Array.from({ length: 22 }, (_, i) => (
                <Circle
                  key={i}
                  cx={(((i * 97) % 100) / 100) * W}
                  cy={6 + ((i * 13) % 10)}
                  r={1}
                  fill={i % 4 === 0 ? "#FFB547" : "#A897FF"}
                  opacity={0.7}
                />
              ))}
            </Svg>
            {/* pad */}
            <View
              style={{
                position: "absolute",
                left: W / 2 - rw * 2.4,
                width: rw * 4.8,
                top: groundY - padH,
                height: padH,
                borderTopLeftRadius: 6,
                borderTopRightRadius: 6,
                backgroundColor: "#1C2462",
                borderTopWidth: 2,
                borderColor: "#5967C9",
              }}
            />
            <View
              style={{
                position: "absolute",
                left: W / 2 - rw * 2,
                width: rw * 4,
                top: groundY - padH - 4,
                flexDirection: "row",
                justifyContent: "space-between",
              }}
            >
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <View key={i} style={styles.padLight} />
              ))}
            </View>
            {/* gantry + arms */}
            <View
              style={{
                position: "absolute",
                left: gx,
                top: groundY - padH - gH,
                width: gW,
                height: gH,
              }}
            >
              <Gantry w={gW} h={gH} />
              <View style={[styles.beacon, { left: gW / 2 - 4, top: -9 }]} />
              {[
                { v: armA, top: gH * 0.22 },
                { v: armB, top: gH * 0.48 },
              ].map((a, i) => (
                <Animated.View
                  key={i}
                  style={{
                    position: "absolute",
                    top: a.top,
                    left: -rw * 0.5,
                    width: rw * 0.5,
                    height: Math.max(4, H * 0.012),
                    borderRadius: 3,
                    backgroundColor: "#5967C9",
                    transform: [
                      { translateX: rw * 0.25 },
                      {
                        rotate: a.v.interpolate({
                          inputRange: [0, 1],
                          outputRange: ["0deg", "-72deg"],
                        }),
                      },
                      { translateX: -rw * 0.25 },
                    ],
                  }}
                />
              ))}
            </View>
            {/* steam blooming off the pad */}
            {PUFFS.map((p, i) => {
              const size = rw * 1.6 * p.size;
              const local = steam.interpolate({
                inputRange: [0, 0.15 + p.delay / 3000, 1],
                outputRange: [0, 0, 1],
                extrapolate: "clamp",
              });
              return (
                <Animated.View
                  key={i}
                  pointerEvents="none"
                  style={{
                    position: "absolute",
                    left: W / 2 - size / 2,
                    top: groundY - padH - size * 0.55,
                    opacity: local.interpolate({
                      inputRange: [0, 0.15, 0.7, 1],
                      outputRange: [0, 0.8, 0.55, 0],
                    }),
                    transform: [
                      {
                        translateX: local.interpolate({
                          inputRange: [0, 1],
                          outputRange: [0, p.dir * W * 0.32 * p.spread],
                        }),
                      },
                      {
                        translateY: local.interpolate({
                          inputRange: [0, 1],
                          outputRange: [0, -H * 0.12 * p.rise],
                        }),
                      },
                      {
                        scale: local.interpolate({
                          inputRange: [0, 1],
                          outputRange: [0.25, 1.9],
                        }),
                      },
                    ],
                  }}
                >
                  <Puff size={size} />
                </Animated.View>
              );
            })}
          </Animated.View>

          {/* speed streaks */}
          <Animated.View
            pointerEvents="none"
            style={[StyleSheet.absoluteFill, { opacity: streak }]}
          >
            <Animated.View
              style={{
                position: "absolute",
                left: 0,
                right: 0,
                top: -H,
                height: H * 2,
                transform: [
                  {
                    translateY: streakRun.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0, H],
                    }),
                  },
                ],
              }}
            >
              {[0, 1].map((rep) =>
                STREAKS.map((s, i) => (
                  <View
                    key={`${rep}-${i}`}
                    style={{
                      position: "absolute",
                      left: s.x * W,
                      top: (s.y + rep) * H,
                      width: 1.4,
                      height: s.h * H,
                      borderRadius: 1,
                      backgroundColor: "#DDE2FF",
                      opacity: s.o,
                    }}
                  />
                )),
              )}
            </Animated.View>
          </Animated.View>

          {/* Earth's curve appears below as we reach orbit */}
          <Animated.View
            pointerEvents="none"
            style={{
              position: "absolute",
              left: -W * 0.3,
              width: W * 1.6,
              top: H * 0.78,
              height: W * 1.6,
              borderRadius: W * 0.8,
              backgroundColor: "#16207A",
              borderTopWidth: 2,
              borderColor: "#8EA2FF",
              opacity: earth,
              transform: [
                {
                  translateY: earth.interpolate({
                    inputRange: [0, 1],
                    outputRange: [H * 0.25, 0],
                  }),
                },
              ],
            }}
          />

          {/* flame + rocket */}
          <Animated.View
            style={{
              position: "absolute",
              left: rx,
              top: ry,
              width: rw,
              height: rh,
              transform: [{ translateY: rocketY }, { scale: rocketScale }],
            }}
          >
            <Animated.View
              style={{
                position: "absolute",
                left: rw * 0.1,
                width: rw * 0.8,
                top: rh * 0.955,
                height: rh * 0.75,
                opacity: flame.interpolate({
                  inputRange: [0, 0.1, 1],
                  outputRange: [0, 1, 1],
                }),
                transform: [
                  { translateY: -rh * 0.375 },
                  { scaleY: flameScaleY },
                  { translateY: rh * 0.375 },
                ],
              }}
            >
              <Flame w={rw * 0.8} h={rh * 0.75} />
            </Animated.View>
            <Rocket w={rw} h={rh} />
          </Animated.View>
        </Animated.View>

        {/* station HUD */}
        <Animated.View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            { opacity: Animated.multiply(fadeIn, hudOut) },
          ]}
        >
          <View style={[styles.stageWrap, { top: 10 + insets.top }]}>
            <StagePill
              ff={ff}
              text={count != null ? "T-MINUS" : checks >= CHECKS.length ? "GO FOR LAUNCH" : "PRE-LAUNCH CHECK"}
            />
          </View>
          <Checklist
            ff={ff}
            title="SALI STATION · PAD 07"
            items={CHECKS}
            done={checks}
            style={{ right: 14 + insets.right, top: 66 + insets.top }}
          />
          <View style={[styles.stageWrap, { bottom: 14 + insets.bottom }]}>
            <Toast
              ff={ff}
              text={
                count != null
                  ? "Main engines igniting. Hold on, Sali."
                  : checks >= CHECKS.length
                    ? "All systems go. Clearing the tower arms."
                    : "Sali's strapped in. Running the pre-launch check."
              }
            />
          </View>
          {count != null ? (
            <Animated.View
              style={[
                styles.countBox,
                {
                  right: 240 + insets.right,
                  top: H * 0.3,
                  opacity: countOp,
                  transform: [{ scale: countPop }],
                },
              ]}
            >
              <Text
                allowFontScaling={false}
                style={[
                  styles.count,
                  { fontSize: H * 0.3, lineHeight: H * 0.32 },
                ]}
              >
                {count}
              </Text>
              <Text allowFontScaling={false} style={styles.countSmall}>
                T-MINUS
              </Text>
            </Animated.View>
          ) : null}
        </Animated.View>

        {/* telemetry during the climb */}
        {alt != null ? (
          <View
            pointerEvents="none"
            style={[styles.stageWrap, { top: 10 + insets.top }]}
          >
            <StagePill ff={ff} text={orbit ? "ORBIT REACHED" : "LIFT-OFF · ASCENT"} />
          </View>
        ) : null}
        {alt != null ? (
          <Animated.View
            pointerEvents="none"
            style={[styles.stageWrap, { bottom: 14 + insets.bottom, opacity: telem }]}
          >
            <StatsBar
              ff={ff}
              items={[
                { label: "ALTITUDE", value: alt.toFixed(1), unit: "km" },
                { label: "VELOCITY", value: `${Math.round(alt * 38 + 40)}`, unit: "m/s" },
              ]}
            />
          </Animated.View>
        ) : null}

        {stage === "run" ? (
          <View style={{ position: "absolute", right: 14 + insets.right, top: 10 + insets.top }}>
            <SkipPill ff={ff} onPress={skip} testID="space-skip" label={showSkip ? "Skip" : "Skip"} />
          </View>
        ) : null}
      </Pressable>
      {/* the accent is kept for API parity with the other entrances */}
      <View style={{ display: "none", backgroundColor: accent }} />
    </Animated.View>
    </KitProvider>
  );
}

const styles = StyleSheet.create({
  layer: { zIndex: 60, elevation: 60, backgroundColor: NAVY },
  padLight: {
    width: 7,
    height: 4,
    borderRadius: 2,
    backgroundColor: VIOLET_SOFT,
    shadowColor: VIOLET,
    shadowOpacity: 0.9,
    shadowRadius: 6,
  },
  beacon: {
    position: "absolute",
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#FF5A6E",
    shadowColor: "#FF5A6E",
    shadowOpacity: 1,
    shadowRadius: 8,
  },
  checks: { position: "absolute", gap: 12 },
  ck: { flexDirection: "row", alignItems: "center", gap: 10 },
  ckDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: "rgba(168,151,255,0.35)",
    alignItems: "center",
    justifyContent: "center",
  },
  ckDotOn: { backgroundColor: GREEN, borderColor: GREEN },
  ckTick: { fontSize: 12, fontWeight: "800" },
  ckText: { fontSize: 12, fontWeight: "700", letterSpacing: 1.8 },
  title: { position: "absolute", alignItems: "flex-end" },
  titleSmall: {
    fontSize: 10,
    letterSpacing: 2.4,
    color: MUTE,
    fontWeight: "600",
  },
  titleBig: { fontSize: 18, color: INK, fontWeight: "700", marginTop: 2 },
  countBox: { position: "absolute", alignItems: "center" },
  count: {
    color: "#FFFFFF",
    fontWeight: "800",
    textShadowColor: "rgba(123,97,255,0.8)",
    textShadowRadius: 24,
    fontVariant: ["tabular-nums"],
  },
  countSmall: {
    fontSize: 11,
    letterSpacing: 3.6,
    color: MUTE,
    fontWeight: "700",
  },
  telemetry: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  stageWrap: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  telText: { fontSize: 11, letterSpacing: 1.6, color: MUTE, fontWeight: "600" },
  telVal: { color: INK, fontSize: 13, letterSpacing: 0, fontWeight: "700" },
  skip: { position: "absolute", fontSize: 11, color: MUTE, letterSpacing: 1.2 },
});
