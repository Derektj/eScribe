// SALIHUB hub — the ORIGINAL loading screen (kept to switch back to;
// see ./loader.tsx).
// -----------------------------------------------------------------
// A calm title card shown while the hub gathers your picks, tier and
// scores. The seven game letters, S A L I H U B, each in its game's
// colour, brighten in turn like a slow breath, with a soft dot under
// each. (The header already carries the full wordmark.) It stays at least long enough to be read (the first
// time in a session), then fades away as the hub fades in.
//
// Native-driver motion only; Reduce Motion keeps the card still.

import { useEffect, useState } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";

import { SALIHUB_GAMES } from "@/src/games/registry";
import { useReduceMotion } from "../heroes/motion";
import { font, hub } from "./theme";

const DOT = 6;
const STEP_MS = 140;

export default function HubLoader({
  visible,
  fontsReady,
  returning: _returning,
  onGone,
  onShown,
}: {
  visible: boolean;
  fontsReady: boolean;
  /** Accepted so the two loaders are interchangeable; unused here. */
  returning?: boolean;
  onGone: () => void;
  /** Called once the card has finished appearing. */
  onShown: () => void;
}) {
  const reduce = useReduceMotion();
  const [card] = useState(() => new Animated.Value(0));
  const [wave] = useState(() => new Animated.Value(0));
  const [out] = useState(() => new Animated.Value(1));

  useEffect(() => {
    Animated.timing(card, {
      toValue: 1,
      duration: reduce ? 0 : 420,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(() => onShown());
    if (reduce) return;
    const n = SALIHUB_GAMES.length;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(wave, {
          toValue: n + 2,
          duration: STEP_MS * (n + 2),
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
    loop.start();
    return () => loop.stop();
  }, [card, wave, reduce, onShown]);

  useEffect(() => {
    if (visible) return;
    Animated.timing(out, {
      toValue: 0,
      duration: reduce ? 0 : 280,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start(({ finished }) => finished && onGone());
  }, [visible, out, reduce, onGone]);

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
          opacity: card,
          transform: [
            {
              translateY: card.interpolate({
                inputRange: [0, 1],
                outputRange: [10, 0],
              }),
            },
            {
              scale: card.interpolate({
                inputRange: [0, 1],
                outputRange: [0.97, 1],
              }),
            },
          ],
        }}
      >
        <View style={styles.row}>
          {SALIHUB_GAMES.map((g, i) => {
            const glow = reduce
              ? null
              : wave.interpolate({
                  inputRange: [i, i + 1, i + 2.4],
                  outputRange: [0, 1, 0],
                  extrapolate: "clamp",
                });
            return (
              <View key={g.slug} style={styles.col}>
                <Animated.Text
                  style={[
                    styles.letter,
                    fontsReady ? font.display : styles.fallback,
                    {
                      color: g.accent,
                      opacity: glow
                        ? glow.interpolate({
                            inputRange: [0, 1],
                            outputRange: [0.35, 1],
                          })
                        : 1,
                      transform: [
                        {
                          translateY: glow
                            ? glow.interpolate({
                                inputRange: [0, 1],
                                outputRange: [0, -5],
                              })
                            : 0,
                        },
                      ],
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
                            outputRange: [0.2, 0.9],
                          })
                        : 0.6,
                    },
                  ]}
                />
              </View>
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
  row: { flexDirection: "row", gap: 12 },
  col: { alignItems: "center", gap: 10 },
  letter: { fontSize: 34, lineHeight: 40 },
  fallback: { fontWeight: "800" },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2 },
});
