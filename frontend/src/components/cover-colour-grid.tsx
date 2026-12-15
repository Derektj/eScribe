// Full colour grid for the Cover Options sheet.
//
// Opens under the palette row when the writer taps "All colours". They
// pick which part of the cover to colour (Background, Text or Accent),
// then tap any of the tiny swatches, or type a hex code. Picking a
// background keeps the cover readable: if the current text colour no
// longer contrasts, text and muted colours flip to a legible pair.

import Feather from "@react-native-vector-icons/feather";
import * as Haptics from "expo-haptics";
import { useMemo, useState } from "react";
import { Platform, Pressable, Text, TextInput, TouchableOpacity, View } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";

import type { CoverConfig } from "@/src/lib/writer-prefs";
import { makeStyles, spacing, useTheme } from "@/src/theme";

export type CoverColourRole = "bg" | "ink" | "accent";

type Colours = Pick<CoverConfig, "bg" | "ink" | "accent" | "muted">;

const ROLES: { key: CoverColourRole; label: string }[] = [
  { key: "bg", label: "Background" },
  { key: "ink", label: "Text" },
  { key: "accent", label: "Accent" },
];

// ---------- colour maths ----------

function hslToHex(h: number, s: number, l: number): string {
  s /= 100;
  l /= 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) =>
    l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const to = (x: number) =>
    Math.round(x * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${to(f(0))}${to(f(8))}${to(f(4))}`.toUpperCase();
}

function hexToRgb(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function luminance(hex: string): number {
  const rgb = hexToRgb(hex);
  if (!rgb) return 1;
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

export function normaliseHex(input: string): string | null {
  const rgb = hexToRgb(input);
  if (!rgb) return null;
  return `#${rgb.map((v) => v.toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}

// 13 hues across, a neutral row on top, then light tints down to deep
// shades. Pastel rows use softer saturation so they suit paper covers.
const HUES = [0, 18, 34, 48, 62, 90, 140, 170, 195, 215, 250, 290, 330];
const STEPS: [number, number][] = [
  // [saturation, lightness]
  [70, 94],
  [65, 86],
  [62, 76],
  [60, 64],
  [62, 52],
  [60, 41],
  [58, 31],
  [55, 21],
  [50, 13],
];

export const COVER_GRID_ROWS: string[][] = (() => {
  const cols = HUES.length;
  const greys = Array.from({ length: cols }, (_, i) =>
    hslToHex(40, i === 0 ? 0 : 6, Math.round(100 - (i * 100) / (cols - 1))),
  );
  // Warm paper whites, a cream row, then the hue ramps.
  const papers = ["#FFFDF7", "#FBF6EA", "#F7F2E4", "#F5EBD9", "#EFE8DC", "#EFE9DE", "#E6ECDC", "#E3EEF2", "#ECE6F2", "#F4E4E2", "#F2E8D5", "#E8E4DA", "#DCD6CA"];
  const ramps = STEPS.map(([s, l]) => HUES.map((h) => hslToHex(h, s, l)));
  return [greys, papers, ...ramps];
})();

// Colours actually applied when a role is picked, keeping the cover
// legible against its background.
export function applyGridColour(
  role: CoverColourRole,
  hex: string,
  current: Colours,
  base: Colours,
): Colours {
  const next: Colours = { ...current };
  if (role === "ink") {
    next.ink = hex;
    return next;
  }
  if (role === "accent") {
    next.accent = hex;
    return next;
  }
  next.bg = hex;
  const ink = current.ink || base.ink || "#1C1C1A";
  if (contrastRatio(hex, ink) < 4.5) {
    const dark = luminance(hex) > 0.22;
    next.ink = dark ? "#1C1C1A" : "#FFFDF7";
    next.muted = dark ? "#4D4B46" : "#C9C2B2";
    const accent = current.accent || base.accent || "";
    if (accent && contrastRatio(hex, accent) < 1.6) {
      next.accent = dark ? "#3D2817" : "#F7F2E4";
    }
  }
  return next;
}

// ---------- the "All colours" tile at the start of the palette row ----------

export function MoreColoursTile({
  open,
  active,
  onPress,
}: {
  open: boolean;
  active: boolean;
  onPress: () => void;
}) {
  const styles = useStyles();
  const preview = ["#C93A3A", "#E2A53A", "#3E9A5C", "#3A7BC9", "#7E4FC9", "#C94F95", "#1C1C1A", "#B9AF97", "#FBF6EA"];
  return (
    <TouchableOpacity
      style={[styles.tile, (open || active) && styles.tileActive]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={open ? "Hide all colours" : "Show all colours"}
      testID="cover-palette-more"
    >
      <View style={styles.tileDot}>
        {preview.map((c) => (
          <View key={c} style={[styles.tileCell, { backgroundColor: c }]} />
        ))}
      </View>
      <View style={styles.tileLabelRow}>
        <Text style={styles.tileLabel} numberOfLines={1}>
          All colours
        </Text>
        <Feather
          name={open ? "chevron-up" : "chevron-down"}
          size={10}
          style={styles.tileChevron}
        />
      </View>
    </TouchableOpacity>
  );
}

// ---------- the grid panel ----------

export function CoverColourGrid({
  colours,
  base,
  onChange,
}: {
  colours: Colours;
  base: Colours;
  onChange: (next: Colours) => void;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [role, setRole] = useState<CoverColourRole>("bg");
  const [width, setWidth] = useState(0);
  const [hexDraft, setHexDraft] = useState<string | null>(null);

  const current = colours[role] || base[role] || "";
  const cols = COVER_GRID_ROWS[0].length;
  const gap = 3;
  const cell = width > 0 ? Math.floor((width - gap * (cols - 1)) / cols) : 0;

  const pick = (hex: string) => {
    if (Platform.OS !== "web") Haptics.selectionAsync().catch(() => {});
    setHexDraft(null);
    onChange(applyGridColour(role, hex, colours, base));
  };

  const commitHex = () => {
    if (hexDraft == null) return;
    const hex = normaliseHex(hexDraft);
    setHexDraft(null);
    if (hex) pick(hex);
  };

  const adjusted = useMemo(() => {
    const bg = colours.bg || base.bg;
    const ink = colours.ink || base.ink;
    return !!bg && !!ink && contrastRatio(bg, ink) < 3;
  }, [colours.bg, colours.ink, base.bg, base.ink]);

  return (
    <Animated.View
      entering={FadeIn.duration(180)}
      exiting={FadeOut.duration(120)}
      style={styles.panel}
      testID="cover-colour-grid"
    >
      {/* Which part of the cover to colour */}
      <View style={styles.roleRow}>
        {ROLES.map((r) => {
          const on = role === r.key;
          const swatch = colours[r.key] || base[r.key] || "transparent";
          return (
            <TouchableOpacity
              key={r.key}
              style={[styles.role, on && styles.roleActive]}
              onPress={() => {
                setRole(r.key);
                setHexDraft(null);
              }}
              testID={`cover-colour-role-${r.key}`}
            >
              <View style={[styles.roleDot, { backgroundColor: swatch }]} />
              <Text style={[styles.roleText, on && styles.roleTextActive]} numberOfLines={1}>
                {r.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Tiny swatches */}
      <View
        style={styles.grid}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      >
        {cell > 0
          ? COVER_GRID_ROWS.map((row, ri) => (
              <View key={ri} style={[styles.gridRow, { gap, marginBottom: ri === 1 ? gap * 3 : gap }]}>
                {row.map((hex) => {
                  const selected = current.toUpperCase() === hex;
                  const light = luminance(hex) > 0.5;
                  return (
                    <Pressable
                      key={hex}
                      onPress={() => pick(hex)}
                      hitSlop={1}
                      accessibilityLabel={`Colour ${hex}`}
                      style={({ pressed }) => [
                        styles.cell,
                        {
                          width: cell,
                          height: cell,
                          backgroundColor: hex,
                          transform: [{ scale: pressed ? 1.25 : 1 }],
                          zIndex: pressed ? 2 : 0,
                        },
                        selected && {
                          borderColor: light ? "#1C1C1A" : "#FFFFFF",
                          borderWidth: 2,
                        },
                      ]}
                    >
                      {selected ? (
                        <Feather
                          name="check"
                          size={Math.max(9, cell * 0.5)}
                          color={light ? "#1C1C1A" : "#FFFFFF"}
                        />
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
            ))
          : null}
      </View>

      {/* Exact colour */}
      <View style={styles.hexRow}>
        <View style={[styles.hexChip, { backgroundColor: current || "transparent" }]} />
        <Text style={styles.hexHash}>#</Text>
        <TextInput
          value={hexDraft ?? current.replace(/^#/, "")}
          onChangeText={(t) => setHexDraft(t.replace(/[^0-9a-fA-F]/g, "").slice(0, 6))}
          onSubmitEditing={commitHex}
          onBlur={commitHex}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={6}
          placeholder="HEX"
          placeholderTextColor={colors.muted}
          returnKeyType="done"
          style={styles.hexInput}
          testID="cover-colour-hex"
        />
        <Text style={styles.hexHint} numberOfLines={2}>
          {adjusted
            ? "Low contrast, the text may be hard to read."
            : role === "bg"
              ? "Text stays readable on any background."
              : "Tap a swatch or type a hex code."}
        </Text>
      </View>
    </Animated.View>
  );
}

const useStyles = makeStyles((colors) => ({
  tile: {
    marginRight: spacing.sm,
    alignItems: "center",
    padding: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    minWidth: 68,
  },
  tileActive: {
    borderColor: colors.brandPrimary,
    backgroundColor: colors.brandTertiary,
  },
  tileDot: {
    width: 44,
    height: 44,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 4,
    overflow: "hidden",
    flexDirection: "row",
    flexWrap: "wrap",
    padding: 3,
    gap: 2,
    backgroundColor: colors.surfaceSecondary,
  },
  tileCell: {
    width: 11,
    height: 11,
    borderRadius: 2,
  },
  tileLabelRow: { flexDirection: "row", alignItems: "center", gap: 2 },
  tileLabel: {
    color: colors.onSurface,
    fontSize: 10,
    fontWeight: "600",
    textAlign: "center",
  },
  tileChevron: { color: colors.muted },
  panel: {
    marginHorizontal: spacing.xl,
    marginTop: spacing.sm,
    padding: 10,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  roleRow: { flexDirection: "row", gap: 6, marginBottom: 10 },
  role: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingVertical: 7,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSecondary,
  },
  roleActive: {
    backgroundColor: colors.brandPrimary,
    borderColor: colors.brandPrimary,
  },
  roleDot: {
    width: 10,
    height: 10,
    borderRadius: 2,
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.18)",
  },
  roleText: { color: colors.onSurface, fontSize: 12, fontWeight: "600" },
  roleTextActive: { color: colors.onBrandPrimary },
  grid: { width: "100%" },
  gridRow: { flexDirection: "row" },
  cell: {
    borderRadius: 3,
    borderWidth: 1,
    borderColor: "rgba(0,0,0,0.08)",
    alignItems: "center",
    justifyContent: "center",
  },
  hexRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 8,
    gap: 6,
  },
  hexChip: {
    width: 22,
    height: 22,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: colors.border,
  },
  hexHash: { color: colors.muted, fontSize: 13, fontWeight: "700" },
  hexInput: {
    width: 78,
    paddingVertical: Platform.OS === "ios" ? 6 : 2,
    paddingHorizontal: 8,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSecondary,
    color: colors.onSurface,
    fontSize: 13,
    fontWeight: "600",
    letterSpacing: 1,
  },
  hexHint: { flex: 1, color: colors.muted, fontSize: 11, lineHeight: 14 },
}));
