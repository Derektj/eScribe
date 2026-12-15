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
import { withFeel } from "../feel";

const VB = 300;
const C = VB / 2;
const R_OUT = 138;
const R_IN = 46;
const R_LABEL = 94;

/** Extra height below the wheel taken by its stand, as a share of
 *  the wheel size. Callers budget for size * (1 + WHEEL_STAND). */
export const WHEEL_STAND = 0.1;

// Stand artwork lives in a 200×46 box drawn 0.7× the wheel wide.
const ST_W = 200;
const ST_H = 46;
const ST_SCALE = 0.7;

function WheelStand({ size }: { size: number }) {
  const w = size * ST_SCALE;
  const h = (w * ST_H) / ST_W;
  return (
    <Svg
      pointerEvents="none"
      width={w}
      height={h}
      viewBox={`0 0 ${ST_W} ${ST_H}`}
      style={{
        position: "absolute",
        left: (size - w) / 2,
        top: size * (1 + WHEEL_STAND) - h,
      }}
    >
      <Defs>
        <RadialGradient id="shFloor" cx="50%" cy="50%" rx="50%" ry="50%">
          <Stop offset="0" stopColor="#5A3216" stopOpacity="0.34" />
          <Stop offset="0.55" stopColor="#5A3216" stopOpacity="0.14" />
          <Stop offset="1" stopColor="#5A3216" stopOpacity="0" />
        </RadialGradient>
        {/* Horizontal shading reads as a turned brass cylinder. */}
        <LinearGradient id="shBrassSide" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor="#9C6526" />
          <Stop offset="0.3" stopColor="#D9A04E" />
          <Stop offset="0.5" stopColor="#F3CE85" />
          <Stop offset="0.72" stopColor="#C98C3A" />
          <Stop offset="1" stopColor="#8A5620" />
        </LinearGradient>
        <LinearGradient id="shBrassTop" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#FBE3AE" />
          <Stop offset="1" stopColor="#E3AE5E" />
        </LinearGradient>
      </Defs>
      {/* Floor shadow */}
      <Ellipse cx={100} cy={39} rx={98} ry={7} fill="url(#shFloor)" />
      {/* Neck rising into the wheel (mostly hidden behind it) */}
      <Path d="M86 0 H114 L120 27 H80 Z" fill="url(#shBrassSide)" />
      {/* Plinth: side band, then the top face */}
      <Path
        d="M28 27 A72 8 0 0 0 172 27 V34 A72 8 0 0 1 28 34 Z"
        fill="url(#shBrassSide)"
      />
      <Ellipse cx={100} cy={27} rx={72} ry={8} fill="url(#shBrassTop)" />
      <Ellipse
        cx={100}
        cy={27}
        rx={72}
        ry={8}
        fill="none"
        stroke="#FFF4DA"
        strokeOpacity={0.8}
        strokeWidth={0.8}
      />
      {/* Engraved inlay ring and the neck's collar */}
      <Ellipse
        cx={100}
        cy={27.4}
        rx={54}
        ry={5.2}
        fill="none"
        stroke="#7A4A1E"
        strokeOpacity={0.28}
        strokeWidth={0.9}
      />
      <Ellipse cx={100} cy={26.6} rx={22} ry={2.6} fill="#B97A33" />
      {/* A darker bottom edge grounds the plinth */}
      <Path
        d="M28 34 A72 8 0 0 0 172 34"
        fill="none"
        stroke="#6E4318"
        strokeOpacity={0.55}
        strokeWidth={1}
      />
    </Svg>
  );
}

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
    <View
      style={{ width: size, height: size * (1 + WHEEL_STAND) }}
      testID="salihub-wheel"
    >
      {/* The stand: a brass plinth the wheel sits on, with a soft
          floor shadow. Drawn first so the wheel covers its neck. */}
      <WheelStand size={size} />

      {/* Rotating layer: slices, rim, pegs and labels */}
      <Animated.View
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          // Exactly the wheel's square, so it turns about the wheel's
          // own centre (the outer box is taller because of the stand).
          width: size,
          height: size,
          transform: [{ rotate: spin }],
        }}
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
                onPress={withFeel(() => onSlicePress(g), "select")}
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
