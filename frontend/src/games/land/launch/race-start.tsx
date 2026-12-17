// LAND — the race start: grid, five red lights, lights out.
// -----------------------------------------------------------------
// Replaces the generic letter + 3-2-1 entrance for Land with a real
// F1 start, in landscape, using the same green car the game uses:
//
//   0.0 s  Sali Circuit at golden hour. The car sits in its grid box
//          in front of a packed grandstand; four pre-race checks tick
//          off (tyres, ERS, brakes, engine mode). Engine idles.
//   2.4 s  The start gantry: five red lights come on, one a second
//          apart (600 ms here). The driver builds revs; the car
//          trembles; the hand feels each light.
//   5.6 s  Lights out. A heavy thud, wheelspin smoke, the car launches
//          and pulls away through first, second and third, the world
//          streaks past.
//   7.9 s  Hand-off to the race, which has held still underneath.
//
// One sound file carries the whole sequence so picture and sound can
// never drift apart (original, numpy: project files
// salihub/land/sound/start.py). Tap anywhere to skip once seen.
// Native-driver animation only.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { createAudioPlayer, type AudioPlayer } from "expo-audio";
import { LinearGradient } from "expo-linear-gradient";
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
import Svg, { Circle, Defs, Path, RadialGradient, Rect, Stop } from "react-native-svg";

import { useFonts } from "expo-font";
import { useReduceMotion } from "@/src/games/salihub/heroes/motion";
import { gamesOn } from "@/src/games/salihub/sound-prefs";
import { paintRoot, setEntering } from "@/src/games/salihub/transition/entrance";
import { haptic, hapticSelection } from "@/src/games/space/haptics";
import RacecarHero from "../racecar-hero";

const INK = "#2B2522";
const RUST = "#A44D33";
const MUTE = "#7B6A5D";
const GREEN = "#3E8E5A";
const SKY = "#F3D7B2";

const SEEN_KEY = "mee.land.start.seen.v1";

const T = {
  checks: [400, 800, 1200, 1600],
  gantry: 2000,
  lights: [2400, 3000, 3600, 4200, 4800],
  out: 5600,
  shifts: [6350, 7050],
  end: 7900,
};
const OUT_MS = 520;
const CHECKS = ["TYRES WARM", "ERS CHARGED", "BRAKES TO TEMP", "RACE MODE"];

const F = {
  med: "SpaceGrotesk-Medium",
  bold: "SpaceGrotesk-Bold",
};
const FONT_FILES = {
  [F.med]: require("@/assets/fonts/salihub/SpaceGrotesk_500Medium.ttf"),
  [F.bold]: require("@/assets/fonts/salihub/SpaceGrotesk_700Bold.ttf"),
};

// Seeded crowd so it never jumps between renders.
function makeCrowd(n: number) {
  let s = 424242;
  const r = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  const cols = ["#C8452F", "#E2A13A", "#3E8E5A", "#4A7FBF", "#F4EDE2", "#2B2522", "#A44D33"];
  return Array.from({ length: n }, () => ({
    x: r(),
    y: r(),
    c: cols[Math.floor(r() * cols.length)],
  }));
}
const CROWD = makeCrowd(260);
const PUFFS = Array.from({ length: 12 }, (_, i) => ({
  rise: ((i * 53) % 100) / 100,
  back: 0.4 + ((i * 37) % 100) / 100,
  delay: (i * 60) % 500,
  size: 0.7 + ((i * 29) % 60) / 100,
}));
const STREAKS = Array.from({ length: 18 }, (_, i) => ({
  y: ((i * 37) % 100) / 100,
  x: ((i * 61) % 100) / 100,
  w: 0.12 + ((i * 17) % 30) / 100,
  o: 0.25 + ((i * 23) % 50) / 100,
}));

// ------------------------------------------------------------ sound
let player: AudioPlayer | null = null;
function startPlayer(): AudioPlayer | null {
  if (player) return player;
  try {
    player = createAudioPlayer(require("@/assets/sounds/salihub/land/start.m4a"));
    player.volume = 0.9;
  } catch {
    player = null;
  }
  return player;
}
export function warmRaceStart() {
  startPlayer();
}
let fadeId: ReturnType<typeof setInterval> | null = null;
function cancelFade() {
  if (fadeId != null) clearInterval(fadeId);
  fadeId = null;
}
function playStart() {
  cancelFade();
  if (!gamesOn()) return;
  const p = startPlayer();
  if (!p) return;
  try {
    p.pause();
    p.volume = 0.9;
    const go = () => {
      try {
        p.play();
      } catch {}
    };
    const seek = p.seekTo(0) as unknown;
    if (seek && typeof (seek as Promise<void>).then === "function") {
      (seek as Promise<void>).then(go, go);
    } else go();
  } catch {}
}
function fadeStart() {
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
function Smoke({ size }: { size: number }) {
  return (
    <Svg width={size} height={size}>
      <Defs>
        <RadialGradient id="rsPuff" cx="50%" cy="50%" r="50%">
          <Stop offset="0" stopColor="#F4F1EC" stopOpacity={0.95} />
          <Stop offset="0.55" stopColor="#D9D3CB" stopOpacity={0.5} />
          <Stop offset="1" stopColor="#BDB5AB" stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Circle cx={size / 2} cy={size / 2} r={size / 2} fill="url(#rsPuff)" />
    </Svg>
  );
}

/** Hills, far away: wide so the pan never shows an edge. */
function Hills({ w, h }: { w: number; h: number }) {
  return (
    <Svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
      <Path
        d={`M0 ${h * 0.7} Q ${w * 0.12} ${h * 0.15} ${w * 0.25} ${h * 0.55} T ${w * 0.5} ${h * 0.45} T ${w * 0.75} ${h * 0.5} T ${w} ${h * 0.4} V ${h} H0 Z`}
        fill="#B7B98F"
      />
      <Path
        d={`M0 ${h * 0.85} Q ${w * 0.18} ${h * 0.45} ${w * 0.34} ${h * 0.75} T ${w * 0.66} ${h * 0.7} T ${w} ${h * 0.68} V ${h} H0 Z`}
        fill="#93A57A"
      />
    </Svg>
  );
}

/** Grandstand with a packed crowd and flags. */
function Grandstand({ w, h }: { w: number; h: number }) {
  const roofH = h * 0.14;
  const seatsTop = roofH + h * 0.06;
  return (
    <Svg width={w} height={h}>
      {/* roof */}
      <Path d={`M0 ${roofH} L${w * 0.03} 0 H${w * 0.97} L${w} ${roofH} Z`} fill="#6B5B52" />
      <Rect x={0} y={roofH} width={w} height={h * 0.05} fill="#4F433D" />
      {/* posts */}
      {Array.from({ length: 9 }).map((_, i) => (
        <Rect key={i} x={(i / 8) * (w - 6)} y={roofH} width={6} height={h - roofH} fill="#5C4F48" />
      ))}
      {/* seats */}
      <Rect x={0} y={seatsTop} width={w} height={h - seatsTop} fill="#DCCBB6" />
      {CROWD.map((c, i) => (
        <Circle
          key={i}
          cx={c.x * w}
          cy={seatsTop + 4 + c.y * (h - seatsTop - 8)}
          r={Math.max(1.4, h * 0.022)}
          fill={c.c}
        />
      ))}
      {/* front wall */}
      <Rect x={0} y={h - h * 0.1} width={w} height={h * 0.1} fill="#F4EDE2" />
    </Svg>
  );
}

/** Track: barrier, kerb, asphalt, grid boxes, start line. */
function Track({
  w,
  h,
  carX,
  carW,
}: {
  w: number;
  h: number;
  carX: number;
  carW: number;
}) {
  const kerbH = Math.max(8, h * 0.07);
  const wallH = Math.max(10, h * 0.09);
  const blocks = Math.ceil(w / 30);
  const laneY = wallH + kerbH + (h - wallH - kerbH) * 0.62;
  const lineX = carX + carW * 0.99;
  return (
    <Svg width={w} height={h}>
      {/* pit wall / barrier */}
      <Rect x={0} y={0} width={w} height={wallH} fill="#E9E2D6" />
      {Array.from({ length: Math.ceil(w / 90) }).map((_, i) => (
        <Rect key={i} x={i * 90 + 6} y={2} width={78} height={wallH - 4} rx={2} fill={i % 3 === 0 ? RUST : "#D6CDBF"} opacity={i % 3 === 0 ? 0.85 : 1} />
      ))}
      {/* kerb */}
      {Array.from({ length: blocks }).map((_, i) => (
        <Rect key={i} x={i * 30} y={wallH} width={30} height={kerbH} fill={i % 2 ? "#F4F1EC" : "#C8452F"} />
      ))}
      {/* asphalt */}
      <Rect x={0} y={wallH + kerbH} width={w} height={h} fill="#3B3F47" />
      <Rect x={0} y={wallH + kerbH} width={w} height={6} fill="#2E3238" />
      {/* grid boxes along the straight */}
      {Array.from({ length: Math.ceil(w / 260) }).map((_, i) => {
        const x = lineX - 230 - i * 260;
        if (x < -60) return null;
        return (
          <Path
            key={`g${i}`}
            d={`M${x} ${laneY - 18} H${x + 60} M${x} ${laneY - 18} V${laneY + 26}`}
            stroke="#F4F1EC"
            strokeWidth={3}
            opacity={0.8}
          />
        );
      })}
      {Array.from({ length: Math.ceil(w / 260) }).map((_, i) => {
        const x = lineX + 220 + i * 260;
        if (x > w + 60) return null;
        return (
          <Path
            key={`f${i}`}
            d={`M${x} ${laneY + 40} H${x + 120}`}
            stroke="#F4F1EC"
            strokeWidth={2}
            opacity={0.35}
          />
        );
      })}
      {/* start line, chequered */}
      {Array.from({ length: Math.ceil((h - wallH - kerbH) / 8) }).map((_, r) =>
        [0, 1].map((c) => (
          <Rect
            key={`c${r}-${c}`}
            x={lineX + c * 8}
            y={wallH + kerbH + r * 8}
            width={8}
            height={8}
            fill={(r + c) % 2 ? "#F4F1EC" : "#1E1E22"}
          />
        )),
      )}
    </Svg>
  );
}

// ------------------------------------------------------------ scene
type Stage = "hold" | "run" | "out" | "done";

export function RaceStart() {
  const { width: W, height: H } = useWindowDimensions();
  const reduce = useReduceMotion();
  const [fontsLoaded, fontErr] = useFonts(FONT_FILES);
  const fontsOk = fontsLoaded || fontErr != null;
  const landscape = W > H;
  const [stage, setStage] = useState<Stage>("hold");
  const [checks, setChecks] = useState(0);
  const [lights, setLights] = useState(0);
  const [lightsOut, setLightsOut] = useState(false);
  const [seen, setSeen] = useState(false);

  const [fadeIn] = useState(() => new Animated.Value(0));
  const [gantry] = useState(() => new Animated.Value(0));
  const [tremble] = useState(() => new Animated.Value(0));
  const [trembleAmp] = useState(() => new Animated.Value(0));
  const [launch] = useState(() => new Animated.Value(0));
  const [pan] = useState(() => new Animated.Value(0));
  const [smoke] = useState(() => new Animated.Value(0));
  const [streak] = useState(() => new Animated.Value(0));
  const [streakRun] = useState(() => new Animated.Value(0));
  const [banner] = useState(() => new Animated.Value(0));
  const [hudOut] = useState(() => new Animated.Value(1));
  const [out] = useState(() => new Animated.Value(1));

  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const ticks = useRef<ReturnType<typeof setInterval>[]>([]);

  useEffect(() => {
    setEntering(true);
    paintRoot(SKY);
    warmRaceStart();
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
      fadeStart();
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
    const tm = (v: Animated.Value, to: number, ms: number, ease = Easing.out(Easing.cubic)) =>
      Animated.timing(v, { toValue: to, duration: ms, easing: ease, useNativeDriver: true });

    playStart();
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
    at(T.gantry, () => tm(gantry, 1, 450, Easing.out(Easing.back(1.4))).start());

    // The car trembles with the revs (scaled by trembleAmp).
    const jitter = Animated.loop(
      Animated.sequence([
        Animated.timing(tremble, { toValue: 1, duration: 40, useNativeDriver: true }),
        Animated.timing(tremble, { toValue: -0.6, duration: 50, useNativeDriver: true }),
        Animated.timing(tremble, { toValue: 0.4, duration: 45, useNativeDriver: true }),
        Animated.timing(tremble, { toValue: -1, duration: 50, useNativeDriver: true }),
      ]),
    );

    T.lights.forEach((ms, i) =>
      at(ms, () => {
        setLights(i + 1);
        haptic(i < 2 ? "light" : "medium");
        if (i === 0) {
          jitter.start();
          tm(trembleAmp, 0.5, 400).start();
        } else {
          tm(trembleAmp, 0.5 + i * 0.12, 300).start();
        }
      }),
    );
    // Tension: a soft pulse in the hand while all five are lit.
    at(T.lights[4] + 120, () => {
      const id = every(140, () => haptic("light"));
      at(T.out - 60, () => clearInterval(id));
    });

    at(T.out, () => {
      setLights(0);
      setLightsOut(true);
      haptic("heavy");
      tm(trembleAmp, 0.15, 700).start();
      tm(banner, 1, 260, Easing.out(Easing.back(1.6))).start();
      tm(hudOut, 0, 400).start();
      tm(smoke, 1, 1500, Easing.out(Easing.quad)).start();
      // Slow off the line, then really going.
      tm(launch, 1, 2200, Easing.bezier(0.5, 0, 0.8, 0.45)).start();
      tm(pan, 1, 2300, Easing.in(Easing.quad)).start();
      let n = 0;
      const id = every(65, () => {
        n += 1;
        haptic(n % 3 === 0 ? "heavy" : "medium");
      });
      at(T.out + 600, () => clearInterval(id));
    });
    at(T.out + 900, () => {
      tm(banner, 0, 500).start();
      tm(streak, 0.8, 500).start();
      Animated.loop(
        Animated.timing(streakRun, { toValue: 1, duration: 300, easing: Easing.linear, useNativeDriver: true }),
      ).start();
    });
    T.shifts.forEach((ms) => at(ms, () => haptic("medium")));
    at(T.end, () => setStage("out"));
  }, [stage, reduce, fadeIn, gantry, tremble, trembleAmp, launch, pan, smoke, streak, streakRun, banner, hudOut]);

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
    fadeStart();
    setStage("out");
  };

  const geo = useMemo(() => {
    const groundY = H * 0.6; // top of the pit wall
    const trackH = H - groundY;
    const carW = Math.min(W * 0.4, H * 0.75);
    const carH = carW * 0.56;
    const carX = W * 0.16;
    const carY = groundY + trackH * 0.62 - carH * 0.78;
    const standW = W * 1.6;
    const standH = H * 0.22;
    const gantryW = Math.min(W * 0.33, 380);
    return { groundY, trackH, carW, carH, carX, carY, standW, standH, gantryW };
  }, [W, H]);

  if (stage === "done") return null;
  const { groundY, trackH, carW, carH, carX, carY, standW, standH, gantryW } = geo;
  const ff = (f: string) => (fontsOk ? { fontFamily: f } : { fontWeight: "700" as const });
  const small = W < 760;
  const shakeY = Animated.multiply(tremble, Animated.multiply(trembleAmp, 1.6));
  const shakeX = Animated.multiply(tremble, Animated.multiply(trembleAmp, 0.8));
  const carRun = launch.interpolate({ inputRange: [0, 1], outputRange: [0, W * 1.05] });
  const worldRun = (k: number) => pan.interpolate({ inputRange: [0, 1], outputRange: [0, -W * k] });
  const showSkip = seen && stage === "run";
  const pod = (i: number) => {
    const on = lights > i;
    const podW = Math.max(26, Math.min(34, (gantryW - 28) / 5 - 6));
    const bulb = podW * 0.64;
    return (
      <View key={i} style={[styles.pod, { width: podW }]}>
        {[0, 1].map((r) => (
          <View
            key={r}
            style={[
              styles.bulb,
              { width: bulb, height: bulb, borderRadius: bulb / 2 },
              r === 1 && on && styles.bulbOn,
              r === 0 && { backgroundColor: "#2B2321" },
            ]}
          />
        ))}
      </View>
    );
  };

  return (
    <Animated.View style={[StyleSheet.absoluteFill, styles.layer, { opacity: out }]}>
      <Pressable style={StyleSheet.absoluteFill} onPress={skip} accessibilityLabel="Skip the start">
        {/* golden-hour sky */}
        <LinearGradient
          colors={["#F6E6CC", "#F3D3AA", "#EDB98E"]}
          locations={[0, 0.55, 1]}
          style={StyleSheet.absoluteFill}
        />
        <View
          style={{
            position: "absolute",
            right: W * 0.12,
            top: H * 0.1,
            width: H * 0.22,
            height: H * 0.22,
            borderRadius: H * 0.11,
            backgroundColor: "#FBEFD5",
            opacity: 0.9,
          }}
        />

        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            { opacity: fadeIn },
          ]}
        >
          {/* hills: barely move */}
          <Animated.View
            style={{
              position: "absolute",
              left: 0,
              top: groundY - standH - H * 0.16,
              transform: [{ translateX: worldRun(0.06) }],
            }}
          >
            <Hills w={W * 1.2} h={H * 0.24} />
          </Animated.View>
          {/* grandstand */}
          <Animated.View
            style={{
              position: "absolute",
              left: -W * 0.05,
              top: groundY - standH,
              transform: [{ translateX: worldRun(0.35) }],
            }}
          >
            <Grandstand w={standW} h={standH} />
          </Animated.View>
          {/* track: moves with the car's world */}
          <Animated.View
            style={{
              position: "absolute",
              left: 0,
              top: groundY,
              transform: [{ translateX: worldRun(0.9) }],
            }}
          >
            <Track w={W * 2.2} h={trackH} carX={carX} carW={carW} />
          </Animated.View>

          {/* speed streaks over the track */}
          <Animated.View
            pointerEvents="none"
            style={{ position: "absolute", left: 0, right: 0, top: groundY, bottom: 0, opacity: streak, overflow: "hidden" }}
          >
            <Animated.View
              style={{
                position: "absolute",
                top: 0,
                bottom: 0,
                left: 0,
                width: W * 2,
                transform: [{ translateX: streakRun.interpolate({ inputRange: [0, 1], outputRange: [0, -W] }) }],
              }}
            >
              {[0, 1].map((rep) =>
                STREAKS.map((s, i) => (
                  <View
                    key={`${rep}-${i}`}
                    style={{
                      position: "absolute",
                      left: (rep + s.x) * W,
                      top: s.y * trackH,
                      width: s.w * W,
                      height: 2,
                      borderRadius: 1,
                      backgroundColor: "#FFFFFF",
                      opacity: s.o,
                    }}
                  />
                )),
              )}
            </Animated.View>
          </Animated.View>

          {/* wheelspin smoke behind the rear wheel */}
          {PUFFS.map((p, i) => {
            const size = carH * 0.7 * p.size;
            const local = smoke.interpolate({
              inputRange: [0, 0.1 + p.delay / 2500, 1],
              outputRange: [0, 0, 1],
              extrapolate: "clamp",
            });
            return (
              <Animated.View
                key={i}
                pointerEvents="none"
                style={{
                  position: "absolute",
                  left: carX + carW * 0.18 - size / 2,
                  top: carY + carH * 0.8 - size / 2,
                  opacity: local.interpolate({ inputRange: [0, 0.12, 0.6, 1], outputRange: [0, 0.85, 0.5, 0] }),
                  transform: [
                    { translateX: local.interpolate({ inputRange: [0, 1], outputRange: [0, -W * 0.3 * p.back] }) },
                    { translateY: local.interpolate({ inputRange: [0, 1], outputRange: [0, -carH * 0.6 * p.rise] }) },
                    { scale: local.interpolate({ inputRange: [0, 1], outputRange: [0.3, 2] }) },
                  ],
                }}
              >
                <Smoke size={size} />
              </Animated.View>
            );
          })}

          {/* the car */}
          <Animated.View
            style={{
              position: "absolute",
              left: carX,
              top: carY,
              transform: [{ translateX: Animated.add(carRun, shakeX) }, { translateY: shakeY }],
            }}
          >
            <RacecarHero width={carW} height={carH} accent="#15803D" showShadow />
          </Animated.View>

          {/* start gantry */}
          <Animated.View
            style={[
              styles.gantry,
              {
                width: gantryW,
                left: W / 2 - gantryW / 2,
                top: H * 0.06,
                opacity: gantry,
                transform: [
                  { translateY: gantry.interpolate({ inputRange: [0, 1], outputRange: [-H * 0.2, 0] }) },
                  { translateX: worldRun(0.2) },
                ],
              },
            ]}
          >
            {[0, 1, 2, 3, 4].map(pod)}
          </Animated.View>

          {/* checks + title */}
          <Animated.View style={[styles.checks, { left: Math.max(24, W * 0.04), top: H * 0.06, opacity: hudOut }]}>
            {CHECKS.map((c, i) => {
              const done = checks > i;
              return (
                <View key={c} style={styles.checkRow}>
                  <View style={[styles.tick, done && styles.tickOn]}>
                    {done ? (
                      <Svg width={12} height={12} viewBox="0 0 12 12">
                        <Path d="M2 6.5 L5 9 L10 3" stroke="#fff" strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
                      </Svg>
                    ) : null}
                  </View>
                  <Text allowFontScaling={false} style={[styles.checkText, ff(F.bold), small && { fontSize: 11, letterSpacing: 1.4 }, !done && { opacity: 0.35 }]}>
                    {c}
                  </Text>
                </View>
              );
            })}
          </Animated.View>
          <Animated.View style={[styles.title, { right: Math.max(24, W * 0.04), top: H * 0.06, opacity: hudOut }]}>
            <Text allowFontScaling={false} style={[styles.eyebrow, ff(F.bold), small && { fontSize: 9, letterSpacing: 1.8 }]}>
              SALI CIRCUIT · GRID 01
            </Text>
            <Text allowFontScaling={false} style={[styles.headline, ff(F.bold), small && { fontSize: 20 }]}>
              {lights >= 5 ? "Hold it…" : lights > 0 ? "Lights on" : "Formation complete"}
            </Text>
          </Animated.View>

          {/* LIGHTS OUT */}
          <Animated.View
            pointerEvents="none"
            style={[
              styles.banner,
              {
                top: H * 0.3,
                opacity: banner,
                transform: [{ scale: banner.interpolate({ inputRange: [0, 1], outputRange: [1.25, 1] }) }],
              },
            ]}
          >
            <Text allowFontScaling={false} style={[styles.bannerText, ff(F.bold)]}>
              {lightsOut ? "LIGHTS OUT" : ""}
            </Text>
          </Animated.View>
        </Animated.View>

        {showSkip ? (
          <Text allowFontScaling={false} style={[styles.skip, ff(F.med), { right: Math.max(24, W * 0.04), bottom: H * 0.06 }]}>
            Tap to skip
          </Text>
        ) : null}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  layer: { zIndex: 90, elevation: 90, backgroundColor: SKY, overflow: "hidden" },
  gantry: {
    position: "absolute",
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: "#1F1B1A",
    borderWidth: 2,
    borderColor: "#3A3330",
  },
  pod: {
    width: 34,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: "#141110",
    alignItems: "center",
    gap: 5,
  },
  bulb: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "#3A2421",
  },
  bulbOn: {
    backgroundColor: "#FF3B2E",
    shadowColor: "#FF3B2E",
    shadowOpacity: 0.9,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 0 },
  },
  checks: { position: "absolute", gap: 10 },
  checkRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  tick: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: "rgba(43,37,34,0.3)",
    alignItems: "center",
    justifyContent: "center",
  },
  tickOn: { backgroundColor: GREEN, borderColor: GREEN },
  checkText: { color: INK, fontSize: 13, letterSpacing: 2 },
  title: { position: "absolute", alignItems: "flex-end", gap: 2 },
  eyebrow: { color: MUTE, fontSize: 11, letterSpacing: 2.6 },
  headline: { color: INK, fontSize: 26 },
  banner: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  bannerText: { color: RUST, fontSize: 44, letterSpacing: 4 },
  skip: { position: "absolute", color: MUTE, fontSize: 13, letterSpacing: 1.5 },
});
