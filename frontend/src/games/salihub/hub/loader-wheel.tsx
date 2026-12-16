// SALIHUB hub — the loading screen.
// -----------------------------------------------------------------
// "The wheel assembles". Every time someone arrives at SaliHub, a
// small version of the hub's own wheel builds itself: a brass hub
// appears, the seven game wedges bloom out from it one by one,
// clockwise, while the wheel settles from a slow turn; the gold rim
// closes and the pointer drops in. Under it the seven game letters
// S A L I H U B rise into place in their colours. While the hub is
// still gathering picks and scores the little wheel keeps a calm,
// slow turn, marquee bulbs on its rim chase round like a game-show
// sign, and the letters breathe in turn. When the pointer lands the
// wheel gives one small rock against it, with a soft haptic tick on
// the first visit. On exit the wheel grows a touch and dissolves into
// the page, handing over to the real one. A warm light sits behind it.
//
// One timeline value drives the whole build (native driver only).
// Returning visits play a quicker build. Reduce Motion shows it still.

import { useEffect, useState } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";
import Svg, {
  Circle,
  Defs,
  Path,
  RadialGradient,
  Stop,
} from "react-native-svg";

import { SALIHUB_GAMES } from "@/src/games/registry";
import { feel } from "../feel";
import { useReduceMotion } from "../heroes/motion";
import { font, hub } from "./theme";

const WHEEL = 128;
const R = WHEEL / 2;
const RIM = 5;
const STEP_MS = 150;
const IDLE_TURN_MS = 16000;
const BULB = 6;
const GLOW = WHEEL * 2.1;

/** The build time of the wheel, first visit and returning visits. */
export const LOADER_BUILD_MS = { first: 1350, again: 950 };

function wedgePath(i: number, n: number, r: number) {
  const span = (Math.PI * 2) / n;
  const a0 = -Math.PI / 2 - span / 2 + i * span;
  const a1 = a0 + span;
  const x0 = R + r * Math.cos(a0);
  const y0 = R + r * Math.sin(a0);
  const x1 = R + r * Math.cos(a1);
  const y1 = R + r * Math.sin(a1);
  return `M${R} ${R} L${x0.toFixed(2)} ${y0.toFixed(2)} A${r} ${r} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)} Z`;
}

/** A 0..1 slice of the build timeline. */
function win(t: Animated.Value, from: number, len: number) {
  return t.interpolate({
    inputRange: [from, Math.min(1, from + len)],
    outputRange: [0, 1],
    extrapolate: "clamp",
  });
}

export default function HubLoader({
  visible,
  fontsReady,
  returning = false,
  onGone,
  onShown,
}: {
  visible: boolean;
  fontsReady: boolean;
  /** A return visit in this session: a quicker build. */
  returning?: boolean;
  onGone: () => void;
  /** Called once the wheel has finished building. */
  onShown: () => void;
}) {
  const reduce = useReduceMotion();
  const [t] = useState(() => new Animated.Value(0));
  const [wave] = useState(() => new Animated.Value(0));
  const [spin] = useState(() => new Animated.Value(0));
  const [out] = useState(() => new Animated.Value(1));
  const n = SALIHUB_GAMES.length;

  useEffect(() => {
    const build = reduce
      ? 0
      : returning
        ? LOADER_BUILD_MS.again
        : LOADER_BUILD_MS.first;
    Animated.timing(t, {
      toValue: 1,
      duration: build,
      easing: Easing.linear,
      useNativeDriver: true,
    }).start(() => {
      // One soft tick as the pointer lands, the first time only.
      if (!returning && !reduce) feel("select");
      onShown();
    });
    if (reduce) return;
    // A sequence, not a bare loop: a plain linear loop stalls on web.
    const breathe = Animated.loop(
      Animated.sequence([
        Animated.timing(wave, {
          toValue: n + 3,
          duration: STEP_MS * (n + 3),
          easing: Easing.linear,
          useNativeDriver: true,
        }),
        Animated.timing(wave, {
          toValue: 0,
          duration: 0,
          useNativeDriver: true,
        }),
      ]),
    );
    const turn = Animated.loop(
      Animated.sequence([
        Animated.timing(spin, {
          toValue: 1,
          duration: IDLE_TURN_MS,
          easing: Easing.linear,
          useNativeDriver: true,
        }),
        Animated.timing(spin, {
          toValue: 0,
          duration: 0,
          useNativeDriver: true,
        }),
      ]),
    );
    const id = setTimeout(
      () => {
        breathe.start();
        turn.start();
      },
      returning ? LOADER_BUILD_MS.again : LOADER_BUILD_MS.first,
    );
    return () => {
      clearTimeout(id);
      breathe.stop();
      turn.stop();
    };
  }, [t, wave, spin, n, reduce, returning, onShown]);

  useEffect(() => {
    if (visible) return;
    Animated.timing(out, {
      toValue: 0,
      duration: reduce ? 0 : 340,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => finished && onGone());
  }, [visible, out, reduce, onGone]);

  const hubIn = win(t, 0, 0.16);
  const rimIn = win(t, 0.5, 0.3);
  const pointerIn = win(t, 0.84, 0.16);
  // The wheel rocks once against the pointer as it lands.
  const rock = t.interpolate({
    inputRange: [0, 0.9, 0.95, 1],
    outputRange: ["0deg", "0deg", "5deg", "0deg"],
    extrapolate: "clamp",
  });
  const span = 360 / n;
  const settle = t.interpolate({
    inputRange: [0, 0.85],
    outputRange: [0, 1],
    extrapolate: "clamp",
    easing: Easing.out(Easing.cubic),
  });

  return (
    <Animated.View
      pointerEvents={visible ? "auto" : "none"}
      style={[styles.wrap, { opacity: out }]}
      testID="salihub-loader"
      accessibilityLabel="Loading SaliHub"
    >
      <Animated.View
        style={{
          alignItems: "center",
          transform: [
            {
              scale: out.interpolate({
                inputRange: [0, 1],
                outputRange: [1.1, 1],
              }),
            },
          ],
        }}
      >
        {/* The wheel, its pointer and a soft floor shadow. */}
        <View style={styles.stage}>
          <Animated.View
            pointerEvents="none"
            style={[styles.glow, { opacity: rimIn }]}
          >
            <Svg width={GLOW} height={GLOW}>
              <Defs>
                <RadialGradient id="ldGlow" cx="50%" cy="50%" r="50%">
                  <Stop
                    offset="0"
                    stopColor={hub.goldLight}
                    stopOpacity={0.55}
                  />
                  <Stop
                    offset="0.55"
                    stopColor={hub.goldLight}
                    stopOpacity={0.16}
                  />
                  <Stop offset="1" stopColor={hub.ground} stopOpacity={0} />
                </RadialGradient>
              </Defs>
              <Circle
                cx={GLOW / 2}
                cy={GLOW / 2}
                r={GLOW / 2}
                fill="url(#ldGlow)"
              />
            </Svg>
          </Animated.View>
          <Animated.View
            style={[
              styles.shadow,
              {
                opacity: rimIn.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0, 0.5],
                }),
                transform: [{ scaleX: rimIn }],
              },
            ]}
          />
          <Animated.View
            style={{
              width: WHEEL,
              height: WHEEL,
              transform: [
                {
                  rotate: settle.interpolate({
                    inputRange: [0, 1],
                    outputRange: ["-140deg", "0deg"],
                  }),
                },
                { rotate: rock },
              ],
            }}
          >
            <Animated.View
              style={[
                StyleSheet.absoluteFill,
                {
                  transform: [
                    {
                      rotate: spin.interpolate({
                        inputRange: [0, 1],
                        outputRange: ["0deg", "360deg"],
                      }),
                    },
                  ],
                },
              ]}
            >
              {SALIHUB_GAMES.map((g, i) => {
                const w = win(t, 0.1 + i * 0.075, 0.34);
                return (
                  <Animated.View
                    key={g.slug}
                    style={[
                      StyleSheet.absoluteFill,
                      {
                        opacity: w,
                        transform: [
                          {
                            scale: w.interpolate({
                              inputRange: [0, 1],
                              outputRange: [0.35, 1],
                              easing: Easing.out(Easing.cubic),
                            }),
                          },
                        ],
                      },
                    ]}
                  >
                    <Svg width={WHEEL} height={WHEEL}>
                      <Path
                        d={wedgePath(i, n, R - RIM / 2)}
                        fill={g.accent}
                        stroke={hub.ground}
                        strokeWidth={2}
                        strokeLinejoin="round"
                      />
                    </Svg>
                  </Animated.View>
                );
              })}
            </Animated.View>
            {/* Gold rim closes around the wedges. */}
            <Animated.View
              style={[
                StyleSheet.absoluteFill,
                {
                  opacity: rimIn,
                  transform: [
                    {
                      scale: rimIn.interpolate({
                        inputRange: [0, 1],
                        outputRange: [1.08, 1],
                      }),
                    },
                  ],
                },
              ]}
            >
              <Svg width={WHEEL} height={WHEEL}>
                <Circle
                  cx={R}
                  cy={R}
                  r={R - RIM / 2}
                  stroke={hub.gold}
                  strokeWidth={RIM}
                  fill="none"
                />
                <Circle
                  cx={R}
                  cy={R}
                  r={R - RIM - 1}
                  stroke={hub.goldLight}
                  strokeOpacity={0.55}
                  strokeWidth={1}
                  fill="none"
                />
              </Svg>
            </Animated.View>
            {/* Marquee bulbs on the rim: they light as the rim closes,
                then chase round while the hub is getting ready. */}
            <Animated.View
              pointerEvents="none"
              style={[
                StyleSheet.absoluteFill,
                {
                  transform: [
                    {
                      rotate: spin.interpolate({
                        inputRange: [0, 1],
                        outputRange: ["0deg", "360deg"],
                      }),
                    },
                  ],
                },
              ]}
            >
              {SALIHUB_GAMES.map((g, i) => {
                const a = ((-90 - span / 2 + i * span) * Math.PI) / 180;
                const rr = R - RIM / 2;
                const on = win(t, 0.62 + i * 0.045, 0.12);
                const chase = reduce
                  ? null
                  : wave.interpolate({
                      inputRange: [i, i + 1, i + 2.2],
                      outputRange: [0, 1, 0],
                      extrapolate: "clamp",
                    });
                return (
                  <Animated.View
                    key={g.slug}
                    style={[
                      styles.bulb,
                      {
                        left: R + rr * Math.cos(a) - BULB / 2,
                        top: R + rr * Math.sin(a) - BULB / 2,
                        opacity: chase
                          ? Animated.multiply(
                              on,
                              chase.interpolate({
                                inputRange: [0, 1],
                                outputRange: [0.55, 1],
                              }),
                            )
                          : on,
                        transform: [
                          {
                            scale: chase
                              ? chase.interpolate({
                                  inputRange: [0, 1],
                                  outputRange: [1, 1.35],
                                })
                              : 1,
                          },
                        ],
                      },
                    ]}
                  />
                );
              })}
            </Animated.View>
            {/* Brass hub. */}
            <Animated.View
              style={[
                StyleSheet.absoluteFill,
                {
                  opacity: hubIn,
                  transform: [
                    {
                      scale: hubIn.interpolate({
                        inputRange: [0, 1],
                        outputRange: [0.4, 1],
                      }),
                    },
                  ],
                },
              ]}
            >
              <Svg width={WHEEL} height={WHEEL}>
                <Circle cx={R} cy={R} r={13} fill={hub.goldMid} />
                <Circle cx={R} cy={R} r={9} fill={hub.goldLight} />
                <Circle cx={R - 2.5} cy={R - 2.5} r={3} fill="#FFF6E0" />
              </Svg>
            </Animated.View>
          </Animated.View>
          {/* Pointer drops in last: the wheel is ready. */}
          <Animated.View
            style={[
              styles.pointer,
              {
                opacity: pointerIn,
                transform: [
                  {
                    translateY: pointerIn.interpolate({
                      inputRange: [0, 1],
                      outputRange: [-10, 0],
                      easing: Easing.out(Easing.cubic),
                    }),
                  },
                ],
              },
            ]}
          >
            <Svg width={18} height={20}>
              <Path
                d="M9 19 L1.5 4 Q9 -1 16.5 4 Z"
                fill={hub.brand}
                stroke={hub.goldLight}
                strokeWidth={1.2}
                strokeLinejoin="round"
              />
            </Svg>
          </Animated.View>
        </View>

        {/* The seven letters rise in, then breathe in turn. */}
        <View style={styles.row}>
          {SALIHUB_GAMES.map((g, i) => {
            const rise = win(t, 0.34 + i * 0.07, 0.3);
            const glow = reduce
              ? null
              : wave.interpolate({
                  inputRange: [i, i + 1, i + 2.4],
                  outputRange: [0, 1, 0],
                  extrapolate: "clamp",
                });
            const lift = rise.interpolate({
              inputRange: [0, 1],
              outputRange: [12, 0],
              easing: Easing.out(Easing.cubic),
            });
            return (
              <Animated.View
                key={g.slug}
                style={[
                  styles.col,
                  {
                    opacity: rise,
                    transform: [
                      {
                        translateY: glow
                          ? Animated.add(
                              lift,
                              glow.interpolate({
                                inputRange: [0, 1],
                                outputRange: [0, -4],
                              }),
                            )
                          : lift,
                      },
                    ],
                  },
                ]}
              >
                <Animated.Text
                  style={[
                    styles.letter,
                    fontsReady ? font.display : styles.fallback,
                    {
                      color: g.accent,
                      opacity: glow
                        ? glow.interpolate({
                            inputRange: [0, 1],
                            outputRange: [0.62, 1],
                          })
                        : 1,
                    },
                  ]}
                >
                  {g.title.charAt(0).toUpperCase()}
                </Animated.Text>
                <Animated.View
                  style={[
                    styles.dot,
                    {
                      backgroundColor: g.accent,
                      opacity: glow
                        ? glow.interpolate({
                            inputRange: [0, 1],
                            outputRange: [0.25, 0.9],
                          })
                        : 0.6,
                    },
                  ]}
                />
              </Animated.View>
            );
          })}
        </View>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    left: 0,
    top: 0,
    right: 0,
    bottom: 0,
    backgroundColor: hub.ground,
    alignItems: "center",
    justifyContent: "center",
  },
  stage: {
    width: WHEEL,
    height: WHEEL + 26,
    alignItems: "center",
    justifyContent: "flex-end",
    marginBottom: 26,
  },
  shadow: {
    position: "absolute",
    bottom: -10,
    width: WHEEL * 0.72,
    height: 12,
    borderRadius: 6,
    backgroundColor: "rgba(122,70,40,0.22)",
  },
  pointer: { position: "absolute", top: 8, alignSelf: "center" },
  glow: {
    position: "absolute",
    width: GLOW,
    height: GLOW,
    bottom: WHEEL / 2 - GLOW / 2,
    alignSelf: "center",
  },
  bulb: {
    position: "absolute",
    width: BULB,
    height: BULB,
    borderRadius: BULB / 2,
    backgroundColor: "#FFF8E6",
    borderWidth: 1,
    borderColor: hub.goldMid,
  },
  row: { flexDirection: "row", gap: 12 },
  col: { alignItems: "center", gap: 9 },
  letter: { fontSize: 30, lineHeight: 36 },
  fallback: { fontWeight: "800" },
  dot: { width: 5, height: 5, borderRadius: 2.5 },
});
