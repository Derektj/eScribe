// SALIHUB hub — the prize wheel.
// -----------------------------------------------------------------
// Seven slices drawn in a 300×300 SVG space and scaled to `size`.
// The slices, gold rim and pegs rotate together inside one
// Animated.View (native driver). The labels ride along in the same
// rotating layer but each one counter-rotates, so letters and names
// stay upright the whole time the wheel turns.
//
// Slice taps go through the label Pressables rather than SVG
// `onPress`, because react-native-svg press handling differs between
// native and web; this way taps behave the same everywhere.

import { Animated, Pressable, StyleSheet, Text, View } from "react-native";
import Svg, {
  Circle,
  Defs,
  Ellipse,
  LinearGradient,
  Path,
  RadialGradient,
  Stop,
} from "react-native-svg";

import type { SaliGame } from "@/src/games/registry";
import GameIcon from "./game-icon";
import { font, hub } from "./theme";

const VB = 300;
const C = VB / 2;
const R_OUT = 138;
const R_IN = 46;
const R_LABEL = 94;

function pt(r: number, deg: number) {
  const a = (deg * Math.PI) / 180;
  return { x: C + r * Math.sin(a), y: C - r * Math.cos(a) };
}

function slicePath(i: number, step: number) {
  const a0 = i * step - step / 2;
  const a1 = a0 + step;
  const o0 = pt(R_OUT, a0);
  const o1 = pt(R_OUT, a1);
  const i0 = pt(R_IN, a0);
  const i1 = pt(R_IN, a1);
  const f = (n: number) => n.toFixed(2);
  return (
    `M${f(i0.x)} ${f(i0.y)} L${f(o0.x)} ${f(o0.y)} ` +
    `A${R_OUT} ${R_OUT} 0 0 1 ${f(o1.x)} ${f(o1.y)} ` +
    `L${f(i1.x)} ${f(i1.y)} A${R_IN} ${R_IN} 0 0 0 ${f(i0.x)} ${f(i0.y)} Z`
  );
}

/** Wheel label lines: long titles break onto two lines. */
export function wheelLabel(g: SaliGame): [string, string] {
  const t = g.title.toUpperCase();
  if (t.length <= 10) return [t, ""];
  const words = t.split(" ");
  const last = words.pop() ?? "";
  return [words.join(" "), last];
}

type Props = {
  games: readonly SaliGame[];
  size: number;
  rotation: Animated.Value;
  pointerTilt: Animated.Value;
  pickedSlugs: readonly string[];
  highlightSlug: string | null;
  interactive: boolean;
  hubBig: string;
  hubSmall: string;
  onSlicePress: (g: SaliGame) => void;
};

export default function Wheel({
  games,
  size,
  rotation,
  pointerTilt,
  pickedSlugs,
  highlightSlug,
  interactive,
  hubBig,
  hubSmall,
  onSlicePress,
}: Props) {
  const k = size / VB;
  const step = 360 / games.length;
  const spin = rotation.interpolate({
    inputRange: [0, 360],
    outputRange: ["0deg", "360deg"],
    extrapolate: "extend",
  });
  const counter = rotation.interpolate({
    inputRange: [0, 360],
    outputRange: ["0deg", "-360deg"],
    extrapolate: "extend",
  });
  const tilt = pointerTilt.interpolate({
    inputRange: [-30, 0],
    outputRange: ["-30deg", "0deg"],
  });
  const labelW = 84 * k;
  const labelH = 74 * k;
  const hubD = size * 0.31;

  return (
    <View style={{ width: size, height: size }} testID="salihub-wheel">
      {/* Pedestal glow under the wheel */}
      <Svg
        pointerEvents="none"
        width={size * 1.12}
        height={size * 0.26}
        style={{
          position: "absolute",
          left: -size * 0.06,
          bottom: -size * 0.1,
        }}
      >
        <Defs>
          <RadialGradient id="shPedestal" cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor="#F6D9A8" stopOpacity="1" />
            <Stop offset="0.6" stopColor="#EFC488" stopOpacity="0.7" />
            <Stop offset="1" stopColor="#EFC488" stopOpacity="0" />
          </RadialGradient>
        </Defs>
        <Ellipse cx="50%" cy="50%" rx="50%" ry="50%" fill="url(#shPedestal)" />
        <Ellipse
          cx="50%"
          cy="58%"
          rx="42%"
          ry="26%"
          fill="none"
          stroke="#E2A75E"
          strokeOpacity={0.55}
          strokeWidth={2}
        />
      </Svg>

      {/* Rotating layer: slices, rim, pegs and labels */}
      <Animated.View
        style={[StyleSheet.absoluteFill, { transform: [{ rotate: spin }] }]}
      >
        <Svg
          width={size}
          height={size}
          viewBox={`0 0 ${VB} ${VB}`}
          pointerEvents="none"
        >
          <Defs>
            <LinearGradient id="shRim" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={hub.goldLight} />
              <Stop offset="0.5" stopColor={hub.goldMid} />
              <Stop offset="1" stopColor={hub.goldDeep} />
            </LinearGradient>
          </Defs>
          <Circle cx={C} cy={C} r={147} fill="#7A4A1E" fillOpacity={0.18} />
          {games.map((g, i) => (
            <Path
              key={g.slug}
              d={slicePath(i, step)}
              fill={g.accent}
              stroke={highlightSlug === g.slug ? hub.goldLight : "#FFF6E8"}
              strokeWidth={highlightSlug === g.slug ? 4 : 1.5}
            />
          ))}
          <Circle
            cx={C}
            cy={C}
            r={141}
            fill="none"
            stroke="url(#shRim)"
            strokeWidth={9}
          />
          {games.map((g, i) => {
            const p = pt(141, i * step - step / 2);
            return (
              <Circle
                key={`peg-${g.slug}`}
                cx={p.x}
                cy={p.y}
                r={4.2}
                fill={hub.peg}
                stroke={hub.goldLight}
                strokeWidth={1.4}
              />
            );
          })}
        </Svg>

        {games.map((g, i) => {
          const c = pt(R_LABEL, i * step);
          const [l1, l2] = wheelLabel(g);
          const picked = pickedSlugs.includes(g.slug);
          return (
            <Animated.View
              key={`label-${g.slug}`}
              style={{
                position: "absolute",
                left: c.x * k - labelW / 2,
                top: c.y * k - labelH / 2,
                width: labelW,
                height: labelH,
                transform: [{ rotate: counter }],
              }}
            >
              <Pressable
                onPress={() => onSlicePress(g)}
                disabled={!interactive}
                accessibilityRole="button"
                accessibilityLabel={`${g.title}. Open details`}
                testID={`salihub-slice-tap-${g.slug}`}
                style={styles.labelHit}
              >
                <View>
                  <Text
                    allowFontScaling={false}
                    style={[
                      styles.letter,
                      { fontSize: 27 * k, lineHeight: 30 * k },
                    ]}
                  >
                    {g.letter}
                  </Text>
                  {picked ? (
                    <View
                      style={[
                        styles.check,
                        {
                          width: 14 * k,
                          height: 14 * k,
                          borderRadius: 7 * k,
                          right: -15 * k,
                          top: 2 * k,
                        },
                      ]}
                      testID={`salihub-slice-picked-${g.slug}`}
                    >
                      <Svg width={10 * k} height={10 * k} viewBox="0 0 10 10">
                        <Path
                          d="M1.8 5.2 L4.2 7.4 L8.4 2.6"
                          fill="none"
                          stroke={g.accent}
                          strokeWidth={1.8}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </Svg>
                    </View>
                  ) : null}
                </View>
                <Text
                  allowFontScaling={false}
                  numberOfLines={1}
                  style={[
                    styles.name,
                    { fontSize: Math.max(8.5, 9.5 * k), lineHeight: 11 * k },
                  ]}
                >
                  {l1}
                </Text>
                {l2 ? (
                  <Text
                    allowFontScaling={false}
                    numberOfLines={1}
                    style={[
                      styles.name,
                      { fontSize: Math.max(8.5, 9.5 * k), lineHeight: 11 * k },
                    ]}
                  >
                    {l2}
                  </Text>
                ) : null}
                <View style={{ marginTop: 2 * k }}>
                  <GameIcon slug={g.slug} size={16 * k} />
                </View>
              </Pressable>
            </Animated.View>
          );
        })}
      </Animated.View>

      {/* Pointer — fixed at 12 o'clock, flicks on each peg */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.pointer,
          {
            left: size / 2 - 14,
            transformOrigin: "14px 4px",
            transform: [{ rotate: tilt }],
          },
        ]}
      >
        <Svg width={28} height={30} viewBox="0 0 28 30">
          <Path
            d="M3 3 H25 L14 27 Z"
            fill={hub.brand}
            stroke="#FFF1E2"
            strokeWidth={2}
            strokeLinejoin="round"
          />
        </Svg>
      </Animated.View>

      {/* Hub — never rotates */}
      <View
        pointerEvents="none"
        style={[
          styles.hub,
          {
            width: hubD,
            height: hubD,
            borderRadius: hubD / 2,
            left: (size - hubD) / 2,
            top: (size - hubD) / 2,
          },
        ]}
      >
        <Text
          allowFontScaling={false}
          style={[
            styles.hubBig,
            { fontSize: size * 0.105, lineHeight: size * 0.12 },
          ]}
        >
          {hubBig}
        </Text>
        <Text allowFontScaling={false} style={styles.hubSmall}>
          {hubSmall}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  labelHit: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  letter: {
    ...font.display,
    color: "#FFFFFF",
    textAlign: "center",
  },
  name: {
    ...font.bodyHeavy,
    color: "#FFFFFF",
    letterSpacing: 0.3,
    textAlign: "center",
  },
  check: {
    position: "absolute",
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  pointer: {
    position: "absolute",
    top: -16,
    width: 28,
    height: 30,
  },
  hub: {
    position: "absolute",
    backgroundColor: "#FDF6EC",
    borderWidth: 4,
    borderColor: hub.gold,
    alignItems: "center",
    justifyContent: "center",
    boxShadow: "0px 4px 14px rgba(120, 60, 20, 0.25)",
  },
  hubBig: {
    ...font.display,
    color: hub.brand,
    textAlign: "center",
  },
  hubSmall: {
    ...font.bodyHeavy,
    fontSize: 11,
    letterSpacing: 1.6,
    color: hub.inkMuted,
    marginTop: 2,
  },
});
