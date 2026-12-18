// Drive's template category bar (All, Agility & Plans, Business…).
//
// Tapping a chip no longer filters the list and throws you back to the
// top. The list stays whole, the page glides to that section, and the
// bar sticks under the switch while you scroll, lighting up whichever
// section you are reading. The active chip always slides into view.

import Feather from "@react-native-vector-icons/feather";
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useRef } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import type { ThemeColors } from "@/src/theme";

export type CategoryItem = { key: string; label: string; count: number };

export const CATEGORY_BAR_H = 54;

/** A Feather icon that fits a template category name. */
export function categoryIcon(name: string): string {
  const n = name.toLowerCase();
  if (n === "all") return "grid";
  if (/agil|plan|project|sprint/.test(n)) return "target";
  if (/business|office|finance/.test(n)) return "briefcase";
  if (/career|hr|job|resume|cv/.test(n)) return "award";
  if (/data|form|table|sheet/.test(n)) return "bar-chart-2";
  if (/school|study|educat/.test(n)) return "book-open";
  if (/story|book|novel|writ/.test(n)) return "feather";
  if (/personal|life|journal/.test(n)) return "heart";
  return "folder";
}

export function CategoryBar({
  items,
  active,
  onPick,
  colors,
  testID,
}: {
  items: CategoryItem[];
  active: string;
  onPick: (key: string) => void;
  colors: ThemeColors;
  testID?: string;
}) {
  const ref = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const xs = useRef<Record<string, { x: number; w: number }>>({});
  const barW = useRef(0);

  // Keep the active chip in view.
  useEffect(() => {
    const c = xs.current[active];
    if (!c || !barW.current) return;
    ref.current?.scrollTo({
      x: Math.max(0, c.x - (barW.current - c.w) / 2),
      animated: true,
    });
  }, [active]);

  return (
    <ScrollView
      ref={ref}
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={st.row}
      style={{ flexGrow: 0 }}
      onLayout={(e) => {
        barW.current = e.nativeEvent.layout.width;
      }}
      testID={testID}
      accessibilityRole="tablist"
    >
      {items.map((c) => {
        const on = active === c.key;
        return (
          <Pressable
            key={c.key}
            onPress={() => onPick(c.key)}
            onLayout={(e) => {
              xs.current[c.key] = {
                x: e.nativeEvent.layout.x,
                w: e.nativeEvent.layout.width,
              };
            }}
            style={({ pressed }) => [
              st.chip,
              on
                ? [st.chipOn, { shadowColor: colors.brandPrimary }]
                : {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
                  },
              pressed && { transform: [{ scale: 0.95 }] },
            ]}
            testID={`home-category-${c.key}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${c.label}, ${c.count} templates`}
          >
            {on ? (
              <LinearGradient
                colors={[colors.brandSecondary, colors.brandPrimary]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={[StyleSheet.absoluteFill, { borderRadius: 20 }]}
              />
            ) : null}
            <Feather
              name={categoryIcon(c.key) as any}
              size={14}
              color={on ? "#fff" : colors.brandPrimary}
            />
            <Text
              style={[
                st.label,
                { color: on ? "#fff" : colors.onSurface },
              ]}
              numberOfLines={1}
            >
              {c.label}
            </Text>
            <View
              style={[
                st.count,
                {
                  backgroundColor: on
                    ? "rgba(255,255,255,0.25)"
                    : colors.brandTertiary,
                },
              ]}
            >
              <Text
                style={[
                  st.countText,
                  { color: on ? "#fff" : colors.brandPrimary },
                ]}
              >
                {c.count}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const st = StyleSheet.create({
  row: {
    paddingHorizontal: 20,
    paddingRight: 30,
    gap: 8,
    alignItems: "center",
    height: CATEGORY_BAR_H,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    height: 40,
    paddingLeft: 13,
    paddingRight: 6,
    borderRadius: 20,
    borderWidth: 1,
    shadowColor: "#2B1B14",
    shadowOpacity: 0.06,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  chipOn: {
    borderColor: "transparent",
    shadowOpacity: 0.3,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  label: { fontSize: 14, fontWeight: "700" },
  count: {
    minWidth: 26,
    height: 26,
    borderRadius: 13,
    paddingHorizontal: 7,
    alignItems: "center",
    justifyContent: "center",
  },
  countText: { fontSize: 12, fontWeight: "800" },
});
