// Boot splash: the loading screen shown once per app launch, above
// every route (rendered from the root layout).
//
// It does real work while it's up: it preloads the template list into
// react-query (same key the Drive tab reads), so Drive opens instantly
// instead of showing its own spinner. A pen-stroke progress line and a
// short status tell the writer what's happening.
//
//   • Starts on the same cream (#FBF6E9) as the native splash image so
//     the hand-off from the OS splash is seamless.
//   • Shows for at least MIN_MS (so it never flashes) and never longer
//     than MAX_MS (a slow or offline server never traps the writer).
//   • Exits with a soft lift + fade into the Start page.

import { LinearGradient } from "expo-linear-gradient";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import {
  Animated,
  Easing,
  Platform,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";

import { LogoWithTm } from "@/src/components/logo-with-tm";
import { api } from "@/src/lib/api";
import { useEntitlements } from "@/src/lib/entitlements";
import { TIER_INFO } from "@/src/lib/iap";
import { tierVersion } from "@/src/lib/tier";

const MIN_MS = 700;
// Never hold the writer longer than this for the template warm-up:
// Drive shows its own placeholders if the list is still on its way.
const MAX_MS = 1500;
const FADE_MS = 320;
// Same staleTime the Drive tab uses for ["templates"].
const TEMPLATE_STALE_MS = 30 * 60 * 1000;

const CREAM = "#FBF6E9";
const ORANGE = "#EA580C";
const ORANGE_LIGHT = "#FB923C";
const INK = "#1C1917";
const MUTED = "#78716C";

const TRACK_W = 200;

type Phase = "start" | "templates" | "ready" | "offline";

const STATUS: Record<Phase, string> = {
  start: "Opening your writing desk…",
  templates: "Laying out your templates…",
  ready: "Ready",
  offline: "Starting offline",
};

// Lets screens under the splash (the Start page's typewriter logo)
// begin their entrance the moment the splash starts fading, instead of
// animating unseen beneath it.
let exited = false;
const exitListeners = new Set<() => void>();
function markExited() {
  if (exited) return;
  exited = true;
  exitListeners.forEach((l) => l());
  exitListeners.clear();
}
// On the web, a reload or link that lands deep in the app (say
// /fonts) goes straight to that page: the splash is for app launch.
// Marks the splash as gone so the Start page never waits for it.
export function shouldSkipBootSplash(): boolean {
  if (Platform.OS !== "web" || typeof window === "undefined") return false;
  const path = window.location.pathname.replace(/\/+$/, "") || "/";
  const skip = path !== "/" && path !== "/start";
  if (skip) markExited();
  return skip;
}
export function hasBootSplashExited() {
  return exited;
}
export function onBootSplashExit(cb: () => void): () => void {
  if (exited) {
    cb();
    return () => {};
  }
  exitListeners.add(cb);
  return () => exitListeners.delete(cb);
}

interface Props {
  onDone: () => void;
}

export function BootSplash({ onDone }: Props) {
  const qc = useQueryClient();
  const ent = useEntitlements();
  const { height: screenH } = useWindowDimensions();
  const short = screenH < 500;

  const [phase, setPhase] = useState<Phase>("start");
  const [done, setDone] = useState(false);

  const useNative = Platform.OS !== "web";
  const overlay = useState(() => new Animated.Value(1))[0];
  const lift = useState(() => new Animated.Value(0))[0];
  const logoIn = useState(() => new Animated.Value(0))[0];
  const contentIn = useState(() => new Animated.Value(0))[0];
  const progress = useState(() => new Animated.Value(0))[0]; // 0..1, JS driver (width)
  const glow = useState(() => new Animated.Value(0))[0];
  const nib = useState(() => new Animated.Value(0))[0];

  // Keep the latest onDone without restarting the boot sequence.
  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  }, [onDone]);

  useEffect(() => {
    let cancelled = false;
    const t0 = Date.now();

    // Entrance: logo settles first, then the words and the line.
    Animated.sequence([
      Animated.spring(logoIn, {
        toValue: 1,
        friction: 7,
        tension: 70,
        useNativeDriver: useNative,
      }),
    ]).start();
    Animated.timing(contentIn, {
      toValue: 1,
      duration: 380,
      delay: 160,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: useNative,
    }).start();

    // Slow breathing glow + blinking pen nib for life while we wait.
    const glowLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(glow, {
          toValue: 1,
          duration: 1600,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: useNative,
        }),
        Animated.timing(glow, {
          toValue: 0,
          duration: 1600,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: useNative,
        }),
      ]),
    );
    const nibLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(nib, {
          toValue: 1,
          duration: 420,
          useNativeDriver: useNative,
        }),
        Animated.timing(nib, {
          toValue: 0,
          duration: 420,
          useNativeDriver: useNative,
        }),
      ]),
    );
    glowLoop.start();
    nibLoop.start();

    // The line creeps towards 80% while work runs, so it never stalls.
    Animated.timing(progress, {
      toValue: 0.8,
      duration: MAX_MS - 400,
      easing: Easing.out(Easing.quad),
      useNativeDriver: false,
    }).start();

    const statusTimer = setTimeout(() => {
      if (!cancelled) setPhase((p) => (p === "start" ? "templates" : p));
    }, 450);

    // Real work: warm the Drive template list.
    const work = qc
      .prefetchQuery({
        queryKey: ["templates"],
        queryFn: () => api.listTemplates(),
        staleTime: TEMPLATE_STALE_MS,
      })
      .then(() => (qc.getQueryData(["templates"]) ? "ready" : "offline"))
      .catch(() => "offline" as const);
    const cap = new Promise<"offline">((r) =>
      setTimeout(() => r("offline"), MAX_MS),
    );

    void Promise.race([work, cap]).then(async (result) => {
      const wait = MIN_MS - (Date.now() - t0);
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      if (cancelled) return;
      setPhase(result as Phase);
      progress.stopAnimation();
      Animated.timing(progress, {
        toValue: 1,
        duration: 200,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }).start(() => {
        if (cancelled) return;
        markExited();
        Animated.parallel([
          Animated.timing(overlay, {
            toValue: 0,
            duration: FADE_MS,
            easing: Easing.in(Easing.quad),
            useNativeDriver: useNative,
          }),
          Animated.timing(lift, {
            toValue: 1,
            duration: FADE_MS + 120,
            easing: Easing.in(Easing.cubic),
            useNativeDriver: useNative,
          }),
        ]).start(({ finished }) => {
          if (!finished || cancelled) return;
          glowLoop.stop();
          nibLoop.stop();
          setDone(true);
          onDoneRef.current();
        });
      });
    });

    return () => {
      cancelled = true;
      markExited();
      clearTimeout(statusTimer);
      glowLoop.stop();
      nibLoop.stop();
    };
    // Boot runs once per launch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (done) return null;

  const version = tierVersion(ent.effectiveTier).replace(/^v/i, "");
  const tierName = TIER_INFO[ent.effectiveTier]?.name ?? "";

  const fillW = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [0, TRACK_W],
  });
  const rise = contentIn.interpolate({
    inputRange: [0, 1],
    outputRange: [10, 0],
  });

  return (
    <Animated.View
      style={[styles.wrap, { opacity: overlay }]}
      pointerEvents="none"
      testID="boot-splash"
    >
      {/* Warm orange glow behind the mark: a soft full-screen wash, no edges */}
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          {
            opacity: glow.interpolate({
              inputRange: [0, 1],
              outputRange: [0.6, 1],
            }),
          },
        ]}
      >
        <LinearGradient
          colors={[
            "rgba(251,146,60,0)",
            "rgba(251,146,60,0.16)",
            "rgba(251,146,60,0.22)",
            "rgba(251,146,60,0.06)",
            "rgba(251,146,60,0)",
          ]}
          locations={[0, 0.32, 0.48, 0.68, 1]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>

      <Animated.View
        style={[
          styles.content,
          {
            transform: [
              {
                translateY: lift.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0, -18],
                }),
              },
              {
                scale: lift.interpolate({
                  inputRange: [0, 1],
                  outputRange: [1, 1.03],
                }),
              },
            ],
          },
        ]}
      >
        <Animated.View
          style={{
            opacity: logoIn,
            transform: [
              {
                scale: logoIn.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0.9, 1],
                }),
              },
            ],
          }}
        >
          <LogoWithTm width={240} height={50} scale="md" />
        </Animated.View>

        <Animated.View
          style={{
            alignItems: "center",
            opacity: contentIn,
            transform: [{ translateY: rise }],
          }}
        >
          <Text style={[styles.name, short && { marginTop: 14 }]}>
            My eScribe Engine
          </Text>
          <Text style={styles.tagline}>Write · Design · Share</Text>

          {/* Pen-stroke progress */}
          <View
            style={[styles.track, short && { marginTop: 18 }]}
            testID="boot-splash-progress"
          >
            <Animated.View style={[styles.fill, { width: fillW }]}>
              <LinearGradient
                colors={[ORANGE_LIGHT, ORANGE]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={StyleSheet.absoluteFill}
              />
            </Animated.View>
            {/* Position (JS-driven, follows the line) and blink (native)
                live on separate views: mixing the two on one view makes
                iOS throw "moved to native" errors. */}
            <Animated.View
              style={[styles.nibSlot, { transform: [{ translateX: fillW }] }]}
            >
              <Animated.View
                style={[
                  styles.nib,
                  {
                    opacity: nib.interpolate({
                      inputRange: [0, 1],
                      outputRange: [1, 0.35],
                    }),
                  },
                ]}
              />
            </Animated.View>
          </View>
          <Text style={styles.status} testID="boot-splash-status">
            {STATUS[phase]}
          </Text>
        </Animated.View>
      </Animated.View>

      <Animated.View
        style={[styles.footer, short && { bottom: 14 }, { opacity: contentIn }]}
      >
        <View style={[styles.verPill, ent.loading && { opacity: 0 }]}>
          <Text style={styles.verText} testID="boot-splash-version">
            Ver. {version}
            {tierName ? `  ·  ${tierName}` : ""}
          </Text>
        </View>
        <Text style={styles.credit}>
          Brought to you by GCA · <Text style={styles.site}>gcazone.com</Text>
        </Text>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    ...StyleSheet.absoluteFill,
    backgroundColor: CREAM,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 999,
    overflow: "hidden",
    ...(Platform.OS === "web" ? { position: "fixed" as any } : null),
  },
  content: {
    alignItems: "center",
    paddingHorizontal: 32,
  },
  name: {
    color: INK,
    fontSize: 24,
    fontWeight: "800",
    letterSpacing: -0.5,
    marginTop: 24,
  },
  tagline: {
    color: ORANGE,
    fontSize: 11,
    letterSpacing: 2.6,
    marginTop: 6,
    textTransform: "uppercase",
    fontWeight: "800",
  },
  track: {
    width: TRACK_W,
    height: 4,
    borderRadius: 2,
    backgroundColor: "rgba(28,25,23,0.08)",
    marginTop: 30,
    justifyContent: "center",
  },
  fill: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    borderRadius: 2,
    overflow: "hidden",
  },
  nibSlot: {
    position: "absolute",
    left: -5,
    top: -3,
  },
  nib: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: ORANGE,
    borderWidth: 2,
    borderColor: "#FFF7ED",
  },
  status: {
    color: MUTED,
    fontSize: 12.5,
    fontWeight: "600",
    marginTop: 12,
  },
  footer: {
    position: "absolute",
    bottom: 42,
    left: 0,
    right: 0,
    alignItems: "center",
    gap: 8,
  },
  verPill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: "#FFEDD5",
  },
  verText: {
    color: "#9A3412",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.8,
  },
  credit: {
    color: MUTED,
    fontSize: 11.5,
    fontWeight: "600",
  },
  site: {
    color: ORANGE,
    fontWeight: "800",
  },
});
