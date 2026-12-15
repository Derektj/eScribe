// SALIHUB hub — the wordmark in the header.
// -----------------------------------------------------------------
// S·A·L·I·H·U·B is spelled by the seven games themselves (Space,
// Air, Land, Innards, High Seas, Underwater, Bonus), so each letter
// takes its game's colour and carries one small emblem from that
// world above it: a star glint, wind lines, a pennant, a capsule, a
// swell, rising bubbles and a germ. The emblems sit in one even row
// at one scale, deliberately small,
// thin-stroked and in the letter's own colour so the word reads
// as one premium logotype, not a row of stickers.
//
// Everything is drawn with the bundled Fredoka font plus SVG, so it
// looks identical on iOS, Android and web.

import { StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";

import { SALIHUB_GAMES } from "@/src/games/registry";
import { font } from "./theme";

type Mark = {
  /** viewBox is 0 0 w h; drawn at `scale` px per unit. */
  w: number;
  h: number;
  draw: (c: string) => React.ReactNode;
};

// Marks are drawn in boxes up to 11 units tall; MARK_BOX maps that
// to the mark row height so every emblem sits at the same scale.
const MARK_BOX = 11;

const STROKE = {
  fill: "none",
  strokeWidth: 1.4,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

// Positions are in units of the letter's font size (fs), applied below.
const MARKS: Record<string, Mark> = {
  // Space: a four-point star glint off the top-right shoulder.
  space: {
    w: 10,
    h: 10,
    draw: (c) => (
      <Path d="M5 0.6 L6 4 L9.4 5 L6 6 L5 9.4 L4 6 L0.6 5 L4 4 Z" fill={c} />
    ),
  },
  // Air: two curling gusts of wind.
  air: {
    w: 10,
    h: 11,
    draw: (c) => (
      <>
        <Path d="M1 3.6 H6.4 a1.7 1.7 0 1 0 -1.7 -1.7" stroke={c} {...STROKE} />
        <Path
          d="M2.6 7.4 H8.2 a1.5 1.5 0 1 1 -1.5 1.5"
          stroke={c}
          {...STROKE}
        />
      </>
    ),
  },
  // Land: a pennant flying from the top of the stem.
  land: {
    w: 10,
    h: 10,
    draw: (c) => (
      <>
        <Path d="M1 9.5 V1" stroke={c} {...STROKE} />
        <Path d="M1.6 1.2 L8.6 3.2 L1.6 5.4 Z" fill={c} />
      </>
    ),
  },
  // Innards: a tilted capsule beside the stroke.
  innards: {
    w: 10,
    h: 10,
    draw: (c) => (
      <>
        <Path
          d="M2.6 6.2 L6.2 2.6 a1.9 1.9 0 0 1 2.7 2.7 L5.3 8.9 a1.9 1.9 0 0 1 -2.7 -2.7 Z"
          stroke={c}
          {...STROKE}
        />
        <Path d="M2.6 6.2 L5.3 8.9 a1.9 1.9 0 0 1 -2.7 -2.7 Z" fill={c} />
      </>
    ),
  },
  // High Seas: a swell running under the letter.
  "high-seas": {
    w: 14,
    h: 6,
    draw: (c) => (
      <Path d="M1 3.4 q2 -2.4 4 0 t4 0 t4 0" stroke={c} {...STROKE} />
    ),
  },
  // Underwater: bubbles rising out of the cup.
  underwater: {
    w: 10,
    h: 11,
    draw: (c) => (
      <>
        <Circle cx={3.4} cy={8} r={2} stroke={c} {...STROKE} />
        <Circle cx={7.4} cy={3} r={1.4} stroke={c} {...STROKE} />
      </>
    ),
  },
  // Bonus (Baby Basha Germ): a small germ off the top-right.
  bonus: {
    w: 11,
    h: 11,
    draw: (c) => (
      <>
        <Circle cx={5.5} cy={5.5} r={2.3} fill={c} />
        <Path
          d="M5.5 0.8 V2.2 M5.5 8.8 V10.2 M0.8 5.5 H2.2 M8.8 5.5 H10.2 M2.2 2.2 L3.1 3.1 M8.8 2.2 L7.9 3.1 M2.2 8.8 L3.1 7.9 M8.8 8.8 L7.9 7.9"
          stroke={c}
          {...STROKE}
        />
      </>
    ),
  },
};

type Props = {
  /** Cap size of the letters in px. */
  size?: number;
  /** Fall back to the system font while the hub fonts load. */
  fontsReady?: boolean;
};

export default function SaliWordmark({ size = 24, fontsReady = true }: Props) {
  const markH = Math.round(size * 0.42);
  return (
    <View
      style={styles.row}
      accessible
      accessibilityRole="header"
      accessibilityLabel="SaliHub"
      testID="salihub-wordmark"
    >
      {SALIHUB_GAMES.map((g) => {
        const m = MARKS[g.slug];
        return (
          <View
            key={g.slug}
            style={[styles.col, { marginHorizontal: size * 0.07 }]}
          >
            <View style={{ height: markH, justifyContent: "flex-end" }}>
              {m ? (
                <Svg
                  width={(m.w * markH) / MARK_BOX}
                  height={(m.h * markH) / MARK_BOX}
                  viewBox={`0 0 ${m.w} ${m.h}`}
                  pointerEvents="none"
                >
                  {m.draw(g.accent)}
                </Svg>
              ) : null}
            </View>
            <Text
              allowFontScaling={false}
              style={[
                fontsReady ? font.display : styles.fallback,
                {
                  color: g.accent,
                  fontSize: size,
                  lineHeight: size * 1.1,
                },
              ]}
            >
              {g.letter}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-end" },
  col: { alignItems: "center", gap: 1 },
  fallback: { fontWeight: "800" },
});
