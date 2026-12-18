// Drive's SaliHub banner: the door to the game section.
//
// It wears SaliHub's own game-show look (cream ground, gold rim, the
// seven-letter wordmark) so it reads as "the games" at a glance and
// not as one more settings tile. Small motions sell it: the seven
// game tokens bob like arcade coins, a shine sweeps across every few
// seconds and the Play button breathes. All of it stops when the
// phone asks for reduced motion.

import Feather from "@react-native-vector-icons/feather";
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";

import { SALIHUB_GAMES } from "@/src/games/registry";
import GameIcon from "@/src/games/salihub/hub/game-icon";
import { hub, useHubFonts } from "@/src/games/salihub/hub/theme";
import SaliWordmark from "@/src/games/salihub/hub/wordmark";

const TOKEN = 26;

export function SaliHubBanner({
  onPress,
  accent,
}: {
  onPress: () => void;
  /** Third app colour, for the "break" tag. */
  accent: string;
}) {
  const fontsReady = useHubFonts();
  const reduceMotion = useReducedMotion();
  const [w, setW] = useState(0);

  const t = useSharedValue(0);
  const shine = useSharedValue(0);
  const breathe = useSharedValue(0);
  const press = useSharedValue(1);

  useEffect(() => {
    if (reduceMotion) return;
    t.value = withRepeat(
      withTiming(1, { duration: 2600, easing: Easing.linear }),
      -1,
      false,
    );
    shine.value = withRepeat(
      withSequence(
        withTiming(0, { duration: 0 }),
        withDelay(
          2200,
          withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.quad) }),
        ),
      ),
      -1,
      false,
    );
    breathe.value = withRepeat(
      withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.sin) }),
      -1,
      true,
    );
  }, [reduceMotion, t, shine, breathe]);

  const shineStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: -120 + shine.value * (w + 240) },
      { rotate: "18deg" },
    ],
  }));
  const playStyle = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + breathe.value * 0.06 }],
  }));
  const cardStyle = useAnimatedStyle(() => ({
    transform: [{ scale: press.value }],
  }));

  return (
    <Animated.View style={[st.wrap, cardStyle]}>
      <Pressable
        onPress={onPress}
        onPressIn={() => {
          press.value = withSpring(0.97, { damping: 18, stiffness: 420 });
        }}
        onPressOut={() => {
          press.value = withSpring(1, { damping: 14, stiffness: 300 });
        }}
        onLayout={(e) => setW(e.nativeEvent.layout.width)}
        style={st.card}
        accessibilityRole="button"
        accessibilityLabel="SaliHub, our game section. Seven mini games for a writing break. Play"
        testID="home-salihub-pill"
      >
        <LinearGradient
          colors={[hub.sheet, hub.ground, hub.groundDeep]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        {/* Arcade dots in the corner. */}
        <View style={st.dots} pointerEvents="none">
          {Array.from({ length: 12 }).map((_, i) => (
            <View key={i} style={st.dot} />
          ))}
        </View>
        <Animated.View style={[st.shine, shineStyle]} pointerEvents="none">
          <LinearGradient
            colors={[
              "rgba(255,255,255,0)",
              "rgba(255,255,255,0.75)",
              "rgba(255,255,255,0)",
            ]}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={StyleSheet.absoluteFill}
          />
        </Animated.View>

        <View style={st.top}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={st.tagRow}>
              <View style={[st.tag, { backgroundColor: accent }]}>
                <Feather name="zap" size={9} color="#fff" />
                <Text style={st.tagText}>GAME ZONE</Text>
              </View>
              <Text style={st.sub} numberOfLines={1}>
                {SALIHUB_GAMES.length} mini games
              </Text>
            </View>
            <SaliWordmark size={22} fontsReady={fontsReady} />
          </View>
          <Animated.View style={[st.play, playStyle]}>
            <LinearGradient
              colors={[hub.goldLight, hub.goldMid]}
              start={{ x: 0, y: 0 }}
              end={{ x: 0, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
            <Feather
              name="play"
              size={16}
              color={hub.peg}
              style={{ marginLeft: 2 }}
            />
            <Text style={st.playText}>Play</Text>
          </Animated.View>
        </View>

        <View style={st.tokens}>
          {SALIHUB_GAMES.map((g, i) => (
            <Token key={g.slug} i={i} t={t} color={g.accent} slug={g.slug} />
          ))}
          <Text style={st.breakText} numberOfLines={1}>
            Take a writing break
          </Text>
        </View>
      </Pressable>
    </Animated.View>
  );
}

function Token({
  i,
  t,
  color,
  slug,
}: {
  i: number;
  t: SharedValue<number>;
  color: string;
  slug: string;
}) {
  const a = useAnimatedStyle(() => {
    const phase = t.value * Math.PI * 2 - i * 0.85;
    return {
      transform: [
        { translateY: Math.sin(phase) * 3 },
        { rotate: `${Math.sin(phase + 1) * 6}deg` },
      ],
    };
  });
  return (
    <Animated.View style={[st.token, { backgroundColor: color }, a]}>
      <GameIcon slug={slug} size={14} color="#fff" strokeWidth={2.2} />
    </Animated.View>
  );
}

const st = StyleSheet.create({
  wrap: {
    marginHorizontal: 20,
    marginRight: 30,
    marginTop: 12,
    borderRadius: 22,
    shadowColor: hub.goldMid,
    shadowOpacity: 0.3,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 5 },
    elevation: 4,
  },
  card: {
    borderRadius: 22,
    overflow: "hidden",
    borderWidth: 2,
    borderColor: hub.gold,
    paddingHorizontal: 14,
    paddingTop: 11,
    paddingBottom: 12,
    gap: 10,
  },
  dots: {
    position: "absolute",
    right: 8,
    bottom: 6,
    width: 60,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    opacity: 0.35,
  },
  dot: { width: 4, height: 4, borderRadius: 2, backgroundColor: hub.lineDashed },
  shine: {
    position: "absolute",
    top: -40,
    bottom: -40,
    width: 60,
  },
  top: { flexDirection: "row", alignItems: "center", gap: 10 },
  tagRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 4,
  },
  tag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 7,
    height: 18,
    borderRadius: 9,
  },
  tagText: { color: "#fff", fontSize: 9, fontWeight: "800", letterSpacing: 1 },
  sub: { color: hub.inkFaint, fontSize: 11, fontWeight: "700", flexShrink: 1 },
  play: {
    height: 44,
    minWidth: 88,
    paddingHorizontal: 16,
    borderRadius: 22,
    overflow: "hidden",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderWidth: 2,
    borderColor: "#fff",
  },
  playText: { color: hub.peg, fontSize: 15, fontWeight: "800" },
  tokens: { flexDirection: "row", alignItems: "center", gap: 6 },
  token: {
    width: TOKEN,
    height: TOKEN,
    borderRadius: TOKEN / 2,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 2,
    borderColor: "#fff",
  },
  breakText: {
    flex: 1,
    textAlign: "right",
    color: hub.inkMuted,
    fontSize: 11,
    fontWeight: "700",
  },
});
