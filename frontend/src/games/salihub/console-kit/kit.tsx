// SALIHUB CONSOLE KIT — shared pieces for every game console.
// -----------------------------------------------------------------
// Lifted from the approved Underwater console (src/games/underwater/
// dive) so Space, Land and Air wear exactly the same glass: the same
// pills, hearts, stats bar, stick, wheel, throttle capsule, pause
// menu, rotate and calibrate screens, launch stage pill, checklist,
// countdown and Skip. Pieces only draw; each console keeps its own
// gestures, physics and game rules and passes values in.
//
// Wrap a console in <KitProvider theme={THEMES.space}> and every
// piece picks up that game's accent.

import Feather from "@react-native-vector-icons/feather";
import { BlurView } from "expo-blur";
import { useFonts } from "expo-font";
import { LinearGradient } from "expo-linear-gradient";
import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import {
  Animated,
  Easing,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import Svg, { Circle, Defs, Path, RadialGradient, Rect, Stop } from "react-native-svg";

import { hapticSelection } from "@/src/games/space/haptics";

import { K, THEMES, type KitTheme, type SoundStore } from "./theme";

export { K, THEMES, createSoundStore, type KitTheme, type SoundPrefs, type SoundStore } from "./theme";

// ---------------------------------------------------------------- theme + fonts
const ThemeCtx = createContext<KitTheme>(THEMES.underwater);
export function KitProvider({ theme, children }: { theme: KitTheme; children: React.ReactNode }) {
  return <ThemeCtx.Provider value={theme}>{children}</ThemeCtx.Provider>;
}
export function useKitTheme() {
  return useContext(ThemeCtx);
}

export const F = { reg: "Inter-Regular", med: "Inter-Medium", semi: "Inter-SemiBold", bold: "Inter-Bold" };
const FONT_FILES = {
  [F.med]: require("@/assets/fonts/salihub/Inter_500Medium.ttf"),
  [F.semi]: require("@/assets/fonts/salihub/Inter_600SemiBold.ttf"),
  [F.bold]: require("@/assets/fonts/salihub/Inter_700Bold.ttf"),
};
const SYS = Platform.select({ ios: "System", android: "sans-serif", default: "Inter, system-ui, -apple-system, sans-serif" });
export type FF = (f: string) => TextStyle;

/** Inter, with the system face as a fallback while it loads. */
export function useKitFonts(): FF {
  const [loaded, err] = useFonts(FONT_FILES);
  const ok = loaded || err != null;
  return useCallback(
    (f: string): TextStyle =>
      ok && !err && f !== F.reg
        ? { fontFamily: f }
        : { fontFamily: SYS, fontWeight: f === F.reg ? "400" : f === F.med ? "500" : f === F.semi ? "600" : "700" },
    [ok, err],
  );
}

// Keyboard focus ring on web only.
let keyboardNav = false;
if (Platform.OS === "web" && typeof window !== "undefined") {
  window.addEventListener("keydown", (e) => {
    if (e.key === "Tab" || e.key === "Enter" || e.key === " ") keyboardNav = true;
  }, true);
  window.addEventListener("pointerdown", () => {
    keyboardNav = false;
  }, true);
}
export function focusRing(s: unknown): StyleProp<ViewStyle> {
  return keyboardNav && (s as { focused?: boolean }).focused ? styles.focus : null;
}

/** Usual safe spacing for a landscape console. */
export function kitLayout(insets: { left: number; right: number; top: number; bottom: number }, H: number) {
  const compact = H < 400;
  return {
    compact,
    l: 14 + insets.left,
    r: 14 + insets.right,
    t: 10 + insets.top,
    b: 14 + insets.bottom,
    stickD: compact ? 124 : 148,
    sonarD: compact ? 78 : 96,
  };
}

// ---------------------------------------------------------------- glass
/** Frosted glass: rgba(255,255,255,.08) fill, 1px light edge, blur. */
export function Glass({
  style,
  children,
  pointerEvents,
  radius = 999,
}: {
  style?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
  pointerEvents?: "none" | "box-none" | "auto";
  radius?: number;
}) {
  const th = useKitTheme();
  return (
    <View style={[styles.glassShadow, { borderRadius: radius }, style]} pointerEvents={pointerEvents}>
      <View style={[StyleSheet.absoluteFill, styles.glassClip, { borderRadius: radius }]} pointerEvents="none">
        <BlurView intensity={30} tint="dark" style={StyleSheet.absoluteFill} />
        <View style={[StyleSheet.absoluteFill, { backgroundColor: th.glass }]} />
        <View style={styles.glassHi} />
      </View>
      {children}
    </View>
  );
}

export function GlassButton({
  size,
  onPress,
  label,
  testID,
  children,
  style,
}: {
  size: number;
  onPress: () => void;
  label: string;
  testID?: string;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      hitSlop={8}
      style={(s) => [{ width: size, height: size, borderRadius: size / 2 }, style, focusRing(s), s.pressed && { transform: [{ scale: 0.94 }] }]}
    >
      <Glass style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center" }]} radius={size / 2}>
        {children}
      </Glass>
    </Pressable>
  );
}

/** Pill button; amber when active (REV on, a held mode). */
export function GlassPill({
  onPress,
  label,
  testID,
  active,
  style,
  children,
  disabled,
}: {
  onPress: () => void;
  label: string;
  testID?: string;
  active?: boolean;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={active != null ? { selected: active, disabled } : { disabled }}
      testID={testID}
      hitSlop={6}
      style={(s) => [styles.pillBtn, style, focusRing(s), s.pressed && { transform: [{ scale: 0.95 }] }, disabled && { opacity: 0.45 }]}
    >
      {active ? <View style={[StyleSheet.absoluteFill, styles.amberFill]} /> : <Glass style={StyleSheet.absoluteFill} />}
      {children}
    </Pressable>
  );
}

/** Pill label text: REV, BRAKE, VIEW... */
export function PillText({ children, active, ff, style }: { children: React.ReactNode; active?: boolean; ff: FF; style?: StyleProp<TextStyle> }) {
  return (
    <Text allowFontScaling={false} style={[styles.revText, ff(F.semi), active && { color: K.onAmber }, style]}>
      {children}
    </Text>
  );
}

export function PauseButton({ onPress, testID }: { onPress: () => void; testID?: string }) {
  return (
    <GlassButton size={44} label="Pause" testID={testID} onPress={onPress}>
      <View style={styles.pauseIcon} pointerEvents="none">
        <View style={styles.pauseBar} />
        <View style={styles.pauseBar} />
      </View>
    </GlassButton>
  );
}

// ---------------------------------------------------------------- HUD
/** Top row container: left group, centre group, right group. */
export function TopRow({ l, r, t, children }: { l: number; r: number; t: number; children: React.ReactNode }) {
  return (
    <View style={[styles.hud, { left: l, right: r, top: t }]} pointerEvents="box-none">
      {children}
    </View>
  );
}
export function TopLeft({ children }: { children: React.ReactNode }) {
  return (
    <View style={styles.left} pointerEvents="box-none">
      {children}
    </View>
  );
}
export function TopCenter({ children }: { children: React.ReactNode }) {
  return (
    <View style={styles.center} pointerEvents="box-none">
      {children}
    </View>
  );
}

/** "MISSION 01 · LEVEL 1 OF 3" over a thin accent progress bar. */
export function LevelPill({ label, progress, ff, compact }: { label: string; progress: number; ff: FF; compact?: boolean }) {
  const th = useKitTheme();
  return (
    <Glass style={[styles.lvl, compact && { minWidth: 140 }]} pointerEvents="none">
      <Text allowFontScaling={false} numberOfLines={1} style={[styles.micro, ff(F.semi)]}>
        {label.toUpperCase()}
      </Text>
      <View style={styles.bar}>
        <LinearGradient
          colors={[th.accent, th.accentHi]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={[styles.barFill, { width: `${Math.round(Math.max(0.02, Math.min(1, progress)) * 100)}%` }]}
        />
      </View>
    </Glass>
  );
}

/** "Reach the coral garden  406 m": white goal, amber number. */
export function ObjectivePill({
  text,
  num,
  numColor,
  ff,
  compact,
  narrow,
}: {
  text: string;
  num?: string | null;
  numColor?: string;
  ff: FF;
  compact?: boolean;
  narrow?: boolean;
}) {
  return (
    <Glass style={[styles.obj, compact && { paddingVertical: 8 }]} pointerEvents="none">
      <Text allowFontScaling={false} numberOfLines={1} style={[styles.objText, ff(F.semi), narrow && { fontSize: 13 }]}>
        {text}
      </Text>
      {num ? (
        <Text allowFontScaling={false} style={[styles.objNum, ff(F.bold), narrow && { fontSize: 13 }, numColor ? { color: numColor } : null]}>
          {num}
        </Text>
      ) : null}
    </Glass>
  );
}

const HEART = "M12 21s-8-5.2-8-11a4.6 4.6 0 0 1 8-3 4.6 4.6 0 0 1 8 3c0 5.8-8 11-8 11z";
export function Hearts({ lives, max = 3 }: { lives: number; max?: number }) {
  return (
    <View style={styles.hearts} accessible accessibilityLabel={`${lives} of ${max} hearts`}>
      {Array.from({ length: max }, (_, i) => {
        const on = i < lives;
        return (
          <View key={i} style={on && Platform.OS !== "web" ? styles.heartGlow : null}>
            <Svg width={19} height={19} viewBox="0 0 24 24">
              {on && Platform.OS === "web" ? <Path d={HEART} fill={K.coral} opacity={0.35} transform="translate(-1.2 -1.2) scale(1.1)" /> : null}
              <Path d={HEART} fill={on ? K.coral : "rgba(255,255,255,0.2)"} />
            </Svg>
          </View>
        );
      })}
    </View>
  );
}

/** SCORE 1,240 ♥♥♥ — with an optional value in place of the score. */
export function ScorePill({
  score,
  lives,
  ff,
  label = "SCORE",
  value,
  hit,
  max = 3,
}: {
  score: number;
  lives: number;
  ff: FF;
  label?: string;
  value?: string;
  max?: number;
  /** 1 -> 0 after a hit: the hearts flash. */
  hit?: Animated.Value;
}) {
  return (
    <Glass style={styles.score} pointerEvents="none">
      <View style={{ flexDirection: "row", alignItems: "baseline" }}>
        <Text allowFontScaling={false} style={[styles.scoreLabel, ff(F.semi)]}>
          {label}
        </Text>
        <Text allowFontScaling={false} style={[styles.scoreNum, ff(F.bold)]}>
          {value ?? score.toLocaleString("en-US")}
        </Text>
      </View>
      <Animated.View
        style={
          hit
            ? { transform: [{ scale: hit.interpolate({ inputRange: [0, 1], outputRange: [1, 1.22] }) }] }
            : null
        }
      >
        <Hearts lives={lives} max={max} />
      </Animated.View>
    </Glass>
  );
}

/** Small glass pill with a glowing dot: PEARLS 3, P4 / 12, BEST LAP... */
export function InfoPill({ text, ff, dot, dotColor, textColor }: { text: string; ff: FF; dot?: boolean; dotColor?: string; textColor?: string }) {
  const th = useKitTheme();
  const c = dotColor ?? th.accentHi;
  return (
    <Glass style={styles.info} pointerEvents="none">
      {dot !== false ? <View style={[styles.infoDot, { backgroundColor: c, shadowColor: c }]} /> : null}
      <Text allowFontScaling={false} style={[styles.infoText, ff(F.bold), textColor ? { color: textColor } : null]}>
        {text}
      </Text>
    </Glass>
  );
}

export type StatItem = { label: string; value: string; unit?: string; warn?: boolean };
/** Bottom-centre stats: DEPTH · OXYGEN · HULL style. */
export function StatsBar({ items, ff, compact }: { items: StatItem[]; ff: FF; compact?: boolean }) {
  return (
    <Glass style={styles.stats} radius={24} pointerEvents="none">
      {items.map((it, i) => (
        <React.Fragment key={it.label}>
          {i > 0 ? <View style={styles.statDiv} /> : null}
          <View style={[styles.stat, compact && { paddingHorizontal: 16, minWidth: 80 }]}>
            <Text allowFontScaling={false} style={[styles.statLabel, ff(F.semi), it.warn && { color: K.coral }]}>
              {it.label}
            </Text>
            <Text allowFontScaling={false} style={[styles.statVal, ff(F.bold), it.warn && { color: K.coral }]}>
              {it.value}
              {it.unit ? <Text style={[styles.statUnit, ff(F.med)]}> {it.unit}</Text> : null}
            </Text>
          </View>
        </React.Fragment>
      ))}
    </Glass>
  );
}

/** Bottom-centre column: a caption/toast above the stats. */
export function BottomCenter({ b, children }: { b: number; children: React.ReactNode }) {
  return (
    <View style={[styles.statsWrap, { bottom: b }]} pointerEvents="box-none">
      {children}
    </View>
  );
}

export function Toast({ text, ff, onPress }: { text: string; ff: FF; onPress?: () => void }) {
  const body = (
    <Glass style={styles.toast} pointerEvents={onPress ? "auto" : "none"}>
      <Text allowFontScaling={false} numberOfLines={2} style={[styles.toastText, ff(F.med)]} accessibilityLiveRegion="polite">
        {text}
      </Text>
    </Glass>
  );
  return onPress ? (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={text}>
      {body}
    </Pressable>
  ) : (
    body
  );
}

/** Small caption under a control: "Steer", "Throttle". */
export function Cap({ children, ff, style }: { children: React.ReactNode; ff: FF; style?: StyleProp<TextStyle> }) {
  return (
    <Text allowFontScaling={false} style={[styles.cap, ff(F.semi), style]}>
      {children}
    </Text>
  );
}

/** Red edge vignette on a hit; pass a 1 -> 0 Animated value. */
export function HitVignette({ opacity, color = "#ff283c", id = "kithit" }: { opacity: Animated.Value | Animated.AnimatedInterpolation<number>; color?: string; id?: string }) {
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity }]}>
      <Svg width="100%" height="100%">
        <Defs>
          <RadialGradient id={id} cx="50%" cy="50%" r="72%">
            <Stop offset="0.45" stopColor={color} stopOpacity={0} />
            <Stop offset="1" stopColor={color} stopOpacity={0.65} />
          </RadialGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </Animated.View>
  );
}

// ---------------------------------------------------------------- controls (art only)
/** Glass joystick base with a dashed ring and a glossy knob. The
 *  console moves the knob (knobTransform) and owns the gesture. */
export function StickArt({
  size,
  knobSize,
  knobTransform,
  children,
}: {
  size: number;
  knobSize?: number;
  knobTransform: ViewStyle["transform"] | object[];
  children?: React.ReactNode;
}) {
  const th = useKitTheme();
  const kD = knobSize ?? Math.round(size * 0.38);
  return (
    <>
      <Glass style={[StyleSheet.absoluteFill, { borderRadius: size / 2 }]} radius={size / 2} pointerEvents="none" />
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          left: size * 0.18,
          top: size * 0.18,
          width: size * 0.64,
          height: size * 0.64,
          borderRadius: size * 0.32,
          borderWidth: 1.5,
          borderStyle: "dashed",
          borderColor: "rgba(225,238,245,0.3)",
        }}
      />
      {children}
      <Animated.View
        pointerEvents="none"
        style={{
          position: "absolute",
          left: (size - kD) / 2,
          top: (size - kD) / 2,
          width: kD,
          height: kD,
          borderRadius: kD / 2,
          transform: knobTransform as never,
        }}
      >
        <Knob d={kD} theme={th} />
      </Animated.View>
    </>
  );
}

function Knob({ d, theme }: { d: number; theme: KitTheme }) {
  return (
    <View style={[styles.knobShadow, { borderRadius: d / 2, shadowColor: theme.accent }]}>
      <LinearGradient
        colors={theme.knob}
        locations={[0, 0.38, 1]}
        start={{ x: 0.3, y: 0.15 }}
        end={{ x: 0.8, y: 1 }}
        style={{ width: d, height: d, borderRadius: d / 2 }}
      />
      <View
        style={{
          position: "absolute",
          left: d * 0.2,
          top: d * 0.1,
          width: d * 0.42,
          height: d * 0.2,
          borderRadius: d * 0.1,
          backgroundColor: "rgba(255,255,255,0.45)",
          transform: [{ rotate: "-18deg" }],
        }}
      />
    </View>
  );
}

/** Glass steering wheel (High Seas style); rotate is an Animated
 *  degree string. */
export function WheelArt({ size, rotate }: { size: number; rotate: Animated.AnimatedInterpolation<string> | string }) {
  const th = useKitTheme();
  return (
    <>
      <Glass style={StyleSheet.absoluteFill} radius={size / 2} pointerEvents="none" />
      <Animated.View pointerEvents="none" style={{ position: "absolute", left: 8, top: 8, width: size - 16, height: size - 16, transform: [{ rotate }] }}>
        <Svg width={size - 16} height={size - 16} viewBox="0 0 100 100">
          <Circle cx={50} cy={50} r={44} fill="none" stroke="#f4fbff" strokeOpacity={0.88} strokeWidth={7} />
          <Circle cx={50} cy={50} r={44} fill="none" stroke={th.accent} strokeOpacity={0.6} strokeWidth={1.5} strokeDasharray="2 5" />
          <Path d="M50 50V8M50 50L86 71M50 50L14 71" stroke="#f4fbff" strokeOpacity={0.8} strokeWidth={3.5} strokeLinecap="round" />
          <Circle cx={50} cy={50} r={11} fill={th.accent} />
          <Circle cx={50} cy={50} r={11} fill="none" stroke="#fff" strokeOpacity={0.6} />
          <Circle cx={50} cy={7} r={3} fill={K.amber} />
        </Svg>
      </Animated.View>
    </>
  );
}

/** Slim glass throttle capsule with an accent fill and a white value
 *  bubble riding its top. Optional floor tick (Space, Land). */
export function ThrottleArt({
  height,
  pct,
  floor,
  width = 54,
  label,
  ff,
  fill,
}: {
  height: number;
  pct: number;
  floor?: number;
  width?: number;
  /** Text in the bubble (defaults to pct). */
  label?: string;
  ff: FF;
  /** Animated 0..1 to drive the fill smoothly (optional). */
  fill?: Animated.Value;
}) {
  const th = useKitTheme();
  const bubble = 42;
  const v = Math.max(0, Math.min(1, pct / 100));
  const fillH = fill ? fill.interpolate({ inputRange: [0, 1], outputRange: [0, height - 12] }) : v * (height - 12);
  const bubbleY = fill
    ? fill.interpolate({ inputRange: [0, 1], outputRange: [height - bubble / 2, -bubble / 2] })
    : height - bubble / 2 - v * height;
  return (
    <View style={{ width, height }} pointerEvents="none">
      <Glass style={StyleSheet.absoluteFill} radius={width / 2} pointerEvents="none" />
      <Animated.View style={[styles.thrFill, { height: fillH, shadowColor: th.accent }]}>
        <LinearGradient colors={[th.accentHi, th.accent]} start={{ x: 0, y: 0 }} end={{ x: 0, y: 1 }} style={[StyleSheet.absoluteFill, { borderRadius: 24 }]} />
      </Animated.View>
      {floor != null && floor > 0 ? (
        <View style={[styles.floorTick, { bottom: 3 + floor * (height - 12) }]} />
      ) : null}
      <Animated.View
        style={[styles.bubble, { width: bubble, height: bubble, borderRadius: bubble / 2, left: (width - bubble) / 2, transform: [{ translateY: bubbleY }] }]}
      >
        <Text allowFontScaling={false} style={[styles.bubbleText, ff(F.bold)]}>
          {label ?? Math.round(pct)}
        </Text>
      </Animated.View>
    </View>
  );
}

/** Tilt indicator: a glass disc with an accent ball. x, y in -1..1. */
export function TiltBall({
  x,
  y,
  size,
  ff,
  label = "Tilt to steer",
}: {
  x: Animated.Value | number;
  y: Animated.Value | number;
  size: number;
  ff: FF;
  label?: string;
}) {
  const th = useKitTheme();
  const d = size * 0.8;
  const tx = typeof x === "number" ? x * d * 0.3 : x.interpolate({ inputRange: [-1, 1], outputRange: [-d * 0.3, d * 0.3], extrapolate: "clamp" });
  const ty = typeof y === "number" ? y * d * 0.3 : y.interpolate({ inputRange: [-1, 1], outputRange: [-d * 0.3, d * 0.3], extrapolate: "clamp" });
  return (
    <View style={{ width: size, alignItems: "center" }} pointerEvents="none">
      <Glass style={{ width: d, height: d, borderRadius: d / 2, alignItems: "center", justifyContent: "center" }} radius={d / 2}>
        <View style={{ position: "absolute", width: d * 0.64, height: d * 0.64, borderRadius: d * 0.32, borderWidth: 1.5, borderStyle: "dashed", borderColor: "rgba(225,238,245,0.3)" }} />
        <Animated.View style={{ transform: [{ translateX: tx }, { translateY: ty }] }}>
          <Knob d={d * 0.3} theme={th} />
        </Animated.View>
      </Glass>
      <Cap ff={ff} style={{ marginTop: 6 }}>
        {label}
      </Cap>
    </View>
  );
}

/** Round glass action button with an icon and a small caption under
 *  it (Boost, Horn, Lock, View). Ring fills with `charge` (0..1). */
export function RoundAction({
  size = 64,
  onPress,
  label,
  caption,
  testID,
  active,
  disabled,
  charge,
  pulse,
  ff,
  children,
}: {
  size?: number;
  onPress?: () => void;
  label: string;
  caption?: string;
  testID?: string;
  active?: boolean;
  disabled?: boolean;
  charge?: number;
  pulse?: Animated.Value;
  ff: FF;
  children: React.ReactNode;
}) {
  const th = useKitTheme();
  const r = size / 2 - 2;
  const circ = 2 * Math.PI * r;
  return (
    <View style={{ alignItems: "center" }} pointerEvents="box-none">
      {pulse ? (
        <Animated.View
          pointerEvents="none"
          style={{
            position: "absolute",
            width: size,
            height: size,
            borderRadius: size / 2,
            borderWidth: 2,
            borderColor: K.amber,
            opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.8, 0] }),
            transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.45] }) }],
          }}
        />
      ) : null}
      <Pressable
        onPress={onPress}
        disabled={disabled || !onPress}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled: !!disabled, selected: !!active }}
        testID={testID}
        hitSlop={6}
        style={(s) => [{ width: size, height: size, borderRadius: size / 2 }, focusRing(s), s.pressed && { transform: [{ scale: 0.93 }] }]}
      >
        {active ? (
          <View style={[StyleSheet.absoluteFill, styles.amberFill, { borderRadius: size / 2 }]} />
        ) : (
          <Glass style={StyleSheet.absoluteFill} radius={size / 2} />
        )}
        {charge != null && charge < 1 ? (
          <Svg width={size} height={size} style={StyleSheet.absoluteFill} pointerEvents="none">
            <Circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(255,255,255,0.12)" strokeWidth={3} fill="none" />
            <Circle
              cx={size / 2}
              cy={size / 2}
              r={r}
              stroke={th.accentHi}
              strokeWidth={3}
              fill="none"
              strokeDasharray={`${circ * charge} ${circ}`}
              strokeLinecap="round"
              transform={`rotate(-90 ${size / 2} ${size / 2})`}
            />
          </Svg>
        ) : null}
        <View style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center", opacity: disabled ? 0.45 : 1 }]} pointerEvents="none">
          {children}
        </View>
      </Pressable>
      {caption ? (
        <Cap ff={ff} style={{ marginTop: 5 }}>
          {caption}
        </Cap>
      ) : null}
    </View>
  );
}

// ---------------------------------------------------------------- launch overlays
/** Amber spaced caps: "PRE-DIVE CHECK", "LIFT-OFF". */
export function StagePill({ text, ff }: { text: string; ff: FF }) {
  return (
    <Glass style={styles.stage} pointerEvents="none">
      <Text allowFontScaling={false} style={[styles.stageText, ff(F.bold)]} accessibilityLiveRegion="polite">
        {text}
      </Text>
    </Glass>
  );
}

export function SkipPill({ onPress, ff, testID, label = "Skip" }: { onPress: () => void; ff: FF; testID?: string; label?: string }) {
  return (
    <GlassPill onPress={onPress} label={`${label}`} testID={testID}>
      <Text allowFontScaling={false} style={[styles.skipText, ff(F.bold)]}>
        {label.toUpperCase()} ›
      </Text>
    </GlassPill>
  );
}

/** Glass checklist card: ticks for done items, amber dot for the one
 *  in progress, grey for the rest. */
export function Checklist({ title, items, done, ff, style }: { title: string; items: string[]; done: number; ff: FF; style?: StyleProp<ViewStyle> }) {
  const th = useKitTheme();
  return (
    <Glass style={[styles.checks, style]} radius={20} pointerEvents="none">
      <Text allowFontScaling={false} style={[styles.micro, ff(F.semi), { marginBottom: 6 }]}>
        {title}
      </Text>
      {items.map((c, i) => (
        <View key={c} style={styles.checkRow}>
          {i < done ? <Feather name="check" size={14} color={th.accentHi} /> : <View style={[styles.checkDot, i === done && { backgroundColor: K.amber }]} />}
          <Text allowFontScaling={false} style={[styles.checkText, ff(F.med), i >= done && { color: K.mute }]}>
            {c}
          </Text>
        </View>
      ))}
    </Glass>
  );
}

/** Big 3-2-1 numeral. */
export function Countdown({ n, ff, style }: { n: number | string; ff: FF; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.countWrap, style]} pointerEvents="none">
      <Text allowFontScaling={false} style={[styles.countText, ff(F.bold)]}>
        {n}
      </Text>
    </View>
  );
}

// ---------------------------------------------------------------- full-screen prompts
function RotateIcon({ reduce }: { reduce?: boolean }) {
  const th = useKitTheme();
  const [a] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduce) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(700),
        Animated.timing(a, { toValue: 1, duration: 720, easing: Easing.inOut(Easing.cubic), useNativeDriver: true }),
        Animated.delay(960),
        Animated.timing(a, { toValue: 0, duration: 0, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [a, reduce]);
  return (
    <Animated.View style={{ transform: [{ rotate: a.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "-90deg"] }) }] }}>
      <Svg width={54} height={54} viewBox="0 0 24 24" fill="none" stroke={th.accent} strokeWidth={1.6}>
        <Rect x="7" y="2.5" width="10" height="19" rx="2.5" />
        <Path d="M11 18.5h2" />
      </Svg>
    </Animated.View>
  );
}

export function RotateScreen({ text, sub, ff, reduce }: { text: string; sub?: string; ff: FF; reduce?: boolean }) {
  const th = useKitTheme();
  return (
    <View style={[StyleSheet.absoluteFill, styles.rot, { backgroundColor: th.deep }]}>
      <RotateIcon reduce={reduce} />
      <Text allowFontScaling={false} style={[styles.rotText, ff(F.semi)]}>
        {text}
      </Text>
      {sub ? (
        <Text allowFontScaling={false} style={[styles.rotSub, ff(F.med)]}>
          {sub}
        </Text>
      ) : null}
    </View>
  );
}

export function CalibrateScreen({ count, ff, title = "Hold your phone comfortably", sub = "This position becomes level and straight ahead." }: { count: number; ff: FF; title?: string; sub?: string }) {
  const th = useKitTheme();
  return (
    <View style={[StyleSheet.absoluteFill, styles.rot, { backgroundColor: th.deep }]}>
      <Text allowFontScaling={false} style={[styles.rotText, ff(F.semi)]}>
        {title}
      </Text>
      <Text allowFontScaling={false} style={[styles.rotSub, ff(F.med)]}>
        {sub}
      </Text>
      <View style={[styles.calRing, { borderColor: th.accent }]}>
        <Text allowFontScaling={false} style={[styles.calNum, ff(F.bold)]}>
          {count > 0 ? count : "✓"}
        </Text>
      </View>
    </View>
  );
}

/** Blurred scrim + centred content, for modal cards over the game. */
export function Scrim({ children, onPress, label }: { children: React.ReactNode; onPress?: () => void; label?: string }) {
  const th = useKitTheme();
  return (
    <View style={[StyleSheet.absoluteFill, styles.ovl]}>
      <BlurView intensity={30} tint="dark" style={StyleSheet.absoluteFill} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: th.scrim }]} />
      {onPress ? <Pressable style={StyleSheet.absoluteFill} onPress={onPress} accessibilityLabel={label ?? "Close"} /> : null}
      {children}
    </View>
  );
}

/** Wide accent gradient button (Resume, Let's go). */
export function PrimaryButton({ text, onPress, ff, testID, style }: { text: string; onPress: () => void; ff: FF; testID?: string; style?: StyleProp<ViewStyle> }) {
  const th = useKitTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" testID={testID} style={(s) => [styles.menuBtn, style, focusRing(s), s.pressed && { transform: [{ scale: 0.97 }] }]}>
      <LinearGradient colors={[th.accent, th.accentHi]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[StyleSheet.absoluteFill, { borderRadius: 999 }]} />
      <Text allowFontScaling={false} style={[styles.menuText, ff(F.bold), { color: th.onAccent }]}>
        {text}
      </Text>
    </Pressable>
  );
}

/** Glass menu row button. */
export function MenuButton({ text, onPress, ff, testID, style }: { text: string; onPress: () => void; ff: FF; testID?: string; style?: StyleProp<ViewStyle> }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" testID={testID} style={(s) => [styles.menuBtn, style, focusRing(s), s.pressed && { transform: [{ scale: 0.97 }] }]}>
      <Glass style={StyleSheet.absoluteFill} pointerEvents="none" />
      <Text allowFontScaling={false} style={[styles.menuText, ff(F.semi)]}>
        {text}
      </Text>
    </Pressable>
  );
}

export type Choice<T extends string> = { key: T; title: string; body: string; tag?: string; icon: React.ComponentProps<typeof Feather>["name"] };
/** "How do you want to fly?" — two glass cards and a go button. */
export function ChoiceSheet<T extends string>({
  title,
  sub = "You can change this anytime from Pause.",
  choices,
  initial,
  goLabel,
  onPick,
  ff,
  testPrefix,
}: {
  title: string;
  sub?: string;
  choices: Choice<T>[];
  initial: T;
  goLabel: (pick: T) => string;
  onPick: (pick: T) => void;
  ff: FF;
  testPrefix: string;
}) {
  const th = useKitTheme();
  const [pick, setPick] = useState<T>(initial);
  return (
    <Scrim>
      <Text allowFontScaling={false} style={[styles.sheetTitle, ff(F.bold)]}>
        {title}
      </Text>
      <Text allowFontScaling={false} style={[styles.rotSub, ff(F.med), { marginBottom: 14 }]}>
        {sub}
      </Text>
      <View style={styles.cards}>
        {choices.map((c) => {
          const on = pick === c.key;
          return (
            <Pressable
              key={c.key}
              onPress={() => {
                hapticSelection();
                setPick(c.key);
              }}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              testID={`${testPrefix}-choose-${c.key}`}
              style={(s) => [styles.card, focusRing(s)]}
            >
              <Glass style={[StyleSheet.absoluteFill, on && { borderRadius: 22 }]} radius={22} pointerEvents="none" />
              {on ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { borderRadius: 22, borderWidth: 2, borderColor: th.accentHi }]} /> : null}
              <View style={[styles.cardIcon, { backgroundColor: on ? th.accentHi : "rgba(255,255,255,0.1)" }]}>
                <Feather name={c.icon} size={18} color={on ? th.onAccent : K.ink} />
              </View>
              <Text allowFontScaling={false} style={[styles.cardTitle, ff(F.bold)]}>
                {c.title}
              </Text>
              <Text allowFontScaling={false} style={[styles.cardBody, ff(F.med)]}>
                {c.body}
              </Text>
              {c.tag ? (
                <Text allowFontScaling={false} style={[styles.micro, ff(F.semi), { marginTop: 8, color: on ? K.amber : K.mute }]}>
                  {c.tag}
                </Text>
              ) : null}
            </Pressable>
          );
        })}
      </View>
      <PrimaryButton text={goLabel(pick)} onPress={() => onPick(pick)} ff={ff} testID={`${testPrefix}-choose-go`} style={{ width: 260, marginTop: 16 }} />
    </Scrim>
  );
}

/** One-off info card (rules, briefings) in the glass style. */
export function InfoCard({
  eyebrow,
  title,
  children,
  cta,
  onCta,
  foot,
  ff,
  testID,
}: {
  eyebrow?: string;
  title: string;
  children: React.ReactNode;
  cta: string;
  onCta: () => void;
  foot?: string;
  ff: FF;
  testID?: string;
}) {
  return (
    <Scrim>
      <Glass style={styles.infoCard} radius={26}>
        {eyebrow ? (
          <Text allowFontScaling={false} style={[styles.stageText, ff(F.bold), { fontSize: 10.5, marginBottom: 6 }]}>
            {eyebrow}
          </Text>
        ) : null}
        <Text allowFontScaling={false} style={[styles.sheetTitle, ff(F.bold), { textAlign: "left", fontSize: 20 }]}>
          {title}
        </Text>
        <View style={{ marginTop: 8, gap: 8 }}>{children}</View>
        <PrimaryButton text={cta} onPress={onCta} ff={ff} testID={testID} style={{ marginTop: 16 }} />
        {foot ? (
          <Text allowFontScaling={false} style={[styles.cap, ff(F.med), { marginTop: 8 }]}>
            {foot}
          </Text>
        ) : null}
      </Glass>
    </Scrim>
  );
}
export function InfoText({ children, ff }: { children: React.ReactNode; ff: FF }) {
  return (
    <Text allowFontScaling={false} style={[styles.infoBody, ff(F.med)]}>
      {children}
    </Text>
  );
}
export function InfoStrong({ children, ff }: { children: React.ReactNode; ff: FF }) {
  return <Text style={[ff(F.bold), { color: K.amber }]}>{children}</Text>;
}

// ---------------------------------------------------------------- pause menu
export type SegItem = { key: string; label: string; on: boolean; onPress: () => void; a11y?: string };
export function Seg({ items, ff, testID }: { items: SegItem[]; ff: FF; testID?: string }) {
  const th = useKitTheme();
  return (
    <View style={styles.seg} testID={testID}>
      {items.map((it) => (
        <Pressable
          key={it.key}
          onPress={it.onPress}
          accessibilityRole="radio"
          accessibilityState={{ checked: it.on }}
          accessibilityLabel={it.a11y ?? it.label}
          testID={testID ? `${testID}-${it.key}` : undefined}
          hitSlop={4}
          style={(s) => [styles.segBtn, it.on && { backgroundColor: th.accentHi }, focusRing(s)]}
        >
          <Text allowFontScaling={false} style={[styles.segText, ff(F.semi), it.on && { color: th.onAccent }]}>
            {it.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

export function SetLabel({ children, ff }: { children: React.ReactNode; ff: FF }) {
  return (
    <Text allowFontScaling={false} style={[styles.setLabel, ff(F.semi)]}>
      {children}
    </Text>
  );
}

export function Chip({
  on,
  onPress,
  label,
  ff,
  testID,
  children,
  role = "switch",
}: {
  on: boolean;
  onPress: () => void;
  label: string;
  ff: FF;
  testID?: string;
  children?: React.ReactNode;
  role?: "switch" | "button";
}) {
  const th = useKitTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={role}
      accessibilityState={role === "switch" ? { checked: on } : undefined}
      accessibilityLabel={label}
      testID={testID}
      hitSlop={4}
      style={(s) => [styles.chip, on && { backgroundColor: th.accentHi, borderColor: th.accentHi }, focusRing(s)]}
    >
      {children ?? (
        <Text allowFontScaling={false} style={[styles.chipText, ff(F.semi), on && { color: th.onAccent }]}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}

/** Sensitivity: five glass steps (Low ... High). value 0..1. */
export function StepScale({ value, onChange, ff, testID, steps = 5 }: { value: number; onChange: (v: number) => void; ff: FF; testID?: string; steps?: number }) {
  const th = useKitTheme();
  const cur = Math.round(value * (steps - 1));
  return (
    <View style={styles.stepScale} testID={testID}>
      <Text allowFontScaling={false} style={[styles.chipText, ff(F.med), { color: K.mute }]}>
        Low
      </Text>
      <View style={{ flexDirection: "row", gap: 5, flex: 1, justifyContent: "center" }}>
        {Array.from({ length: steps }, (_, i) => (
          <Pressable
            key={i}
            onPress={() => {
              hapticSelection();
              onChange(i / (steps - 1));
            }}
            hitSlop={4}
            accessibilityRole="button"
            accessibilityLabel={`Sensitivity ${i + 1} of ${steps}`}
            testID={testID ? `${testID}-${i + 1}` : undefined}
            style={(s) => [styles.stepDot, i <= cur && { backgroundColor: th.accentHi, borderColor: th.accentHi }, focusRing(s)]}
          />
        ))}
      </View>
      <Text allowFontScaling={false} style={[styles.chipText, ff(F.med), { color: K.mute }]}>
        High
      </Text>
    </View>
  );
}

export type PauseAction = { text: string; onPress: () => void; testID?: string };
/** The Underwater pause menu: Resume, Level stepper, actions on the
 *  left; Sound, Steering and any extra settings on the right. */
export function PauseMenu({
  ff,
  prefix,
  onResume,
  level,
  actions,
  sound,
  onWarmSound,
  haptics,
  steering,
  children,
}: {
  ff: FF;
  prefix: string;
  onResume: () => void;
  level?: { rel: number; canDown: boolean; canUp: boolean; onDown: () => void; onUp: () => void };
  actions: PauseAction[];
  sound?: SoundStore | { prefs: { muted: boolean; volume: number }; set: (p: { muted: boolean; volume: number }) => void };
  onWarmSound?: () => void;
  haptics?: { on: boolean; onChange: (v: boolean) => void };
  steering?: { mode: "touch" | "tilt"; onMode: (m: "touch" | "tilt") => void; touchLabel?: string; touchA11y?: string; tiltA11y?: string };
  /** Extra settings (sensitivity, camera, graphics...) under Steering. */
  children?: React.ReactNode;
}) {
  const th = useKitTheme();
  return (
    <Scrim onPress={onResume} label="Close pause menu">
      <View style={styles.pauseRow}>
        <View style={styles.menu}>
          <Text allowFontScaling={false} style={[styles.menuTitle, ff(F.bold)]}>
            Paused
          </Text>
          <PrimaryButton text="Resume" onPress={onResume} ff={ff} testID={`${prefix}-resume`} />
          {level ? (
            <View style={[styles.menuBtn, styles.lvRow]}>
              <Glass style={StyleSheet.absoluteFill} pointerEvents="none" />
              <Text allowFontScaling={false} style={[styles.menuText, ff(F.med)]}>
                Level
              </Text>
              <View style={styles.lvCtl}>
                <Pressable
                  onPress={level.onDown}
                  disabled={!level.canDown}
                  accessibilityRole="button"
                  accessibilityLabel="Previous level"
                  testID={`${prefix}-level-down`}
                  hitSlop={6}
                  style={(s) => [styles.stepBtn, !level.canDown && { opacity: 0.35 }, focusRing(s)]}
                >
                  <Glass style={StyleSheet.absoluteFill} pointerEvents="none" />
                  <Text allowFontScaling={false} style={[styles.stepText, ff(F.semi)]}>
                    −
                  </Text>
                </Pressable>
                <Text allowFontScaling={false} style={[styles.menuText, ff(F.semi), { minWidth: 14, textAlign: "center" }]}>
                  {level.rel}
                </Text>
                <Pressable
                  onPress={level.onUp}
                  disabled={!level.canUp}
                  accessibilityRole="button"
                  accessibilityLabel="Next level"
                  testID={`${prefix}-level-up`}
                  hitSlop={6}
                  style={(s) => [styles.stepBtn, !level.canUp && { opacity: 0.35 }, focusRing(s)]}
                >
                  <Glass style={StyleSheet.absoluteFill} pointerEvents="none" />
                  <Text allowFontScaling={false} style={[styles.stepText, ff(F.semi)]}>
                    +
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : null}
          {actions.map((a) => (
            <MenuButton key={a.text} text={a.text} onPress={a.onPress} ff={ff} testID={a.testID} />
          ))}
        </View>

        <View style={styles.settings}>
          {sound || haptics ? (
            <>
              <SetLabel ff={ff}>SOUND</SetLabel>
              <View style={styles.soundRow}>
                {sound ? (
                  "use" in sound ? (
                    <StoreSound store={sound} prefix={prefix} onWarm={onWarmSound} />
                  ) : (
                    <SoundControls prefs={sound.prefs} set={sound.set} prefix={prefix} onWarm={onWarmSound} />
                  )
                ) : null}
                {haptics ? (
                  <Chip
                    on={haptics.on}
                    onPress={() => {
                      hapticSelection();
                      haptics.onChange(!haptics.on);
                    }}
                    label={haptics.on ? "Haptics on" : "Haptics off"}
                    ff={ff}
                    testID={`${prefix}-haptics`}
                  >
                    <Text allowFontScaling={false} style={[styles.chipText, ff(F.semi), haptics.on && { color: th.onAccent }]}>
                      Haptics
                    </Text>
                  </Chip>
                ) : null}
              </View>
            </>
          ) : null}
          {steering ? (
            <>
              <SetLabel ff={ff}>STEERING</SetLabel>
              <Seg
                ff={ff}
                testID={`${prefix}-mode`}
                items={[
                  { key: "touch", label: steering.touchLabel ?? "Touch", on: steering.mode === "touch", onPress: () => steering.onMode("touch"), a11y: steering.touchA11y ?? "Steer by touch" },
                  { key: "tilt", label: "Tilt", on: steering.mode === "tilt", onPress: () => steering.onMode("tilt"), a11y: steering.tiltA11y ?? "Steer by tilting the phone" },
                ]}
              />
            </>
          ) : null}
          {children}
        </View>
      </View>
    </Scrim>
  );
}

function StoreSound({ store, prefix, onWarm }: { store: SoundStore; prefix: string; onWarm?: () => void }) {
  const prefs = store.use();
  return <SoundControls prefs={prefs} set={store.set} prefix={prefix} onWarm={onWarm} />;
}

function SoundControls({
  prefs,
  set,
  prefix,
  onWarm,
}: {
  prefs: { muted: boolean; volume: number };
  set: (p: { muted: boolean; volume: number }) => void;
  prefix: string;
  onWarm?: () => void;
}) {
  const th = useKitTheme();
  return (
    <>
      <Pressable
        onPress={() => {
          hapticSelection();
          onWarm?.();
          set({ ...prefs, muted: !prefs.muted });
        }}
        accessibilityRole="switch"
        accessibilityState={{ checked: !prefs.muted }}
        accessibilityLabel={prefs.muted ? "Sound off. Tap to turn on" : "Sound on. Tap to mute"}
        testID={`${prefix}-mute`}
        hitSlop={6}
        style={(s) => [styles.chip, !prefs.muted && { backgroundColor: th.accentHi, borderColor: th.accentHi }, focusRing(s)]}
      >
        <Feather name={prefs.muted ? "volume-x" : "volume-2"} size={15} color={prefs.muted ? K.ink : th.onAccent} />
      </Pressable>
      <View style={styles.vol}>
        {[0.2, 0.4, 0.6, 0.8, 1].map((v) => (
          <Pressable
            key={v}
            onPress={() => {
              hapticSelection();
              onWarm?.();
              set({ muted: false, volume: v });
            }}
            hitSlop={5}
            accessibilityRole="button"
            accessibilityLabel={`Volume ${Math.round(v * 5)} of 5`}
            testID={`${prefix}-vol-${Math.round(v * 5)}`}
            style={styles.volHit}
          >
            <View style={[styles.volPip, { height: 6 + v * 14 }, !prefs.muted && prefs.volume >= v - 0.01 && { backgroundColor: th.accent }]} />
          </Pressable>
        ))}
      </View>
    </>
  );
}

// ---------------------------------------------------------------- styles
const styles = StyleSheet.create({
  glassShadow: { shadowColor: "#000", shadowOpacity: 0.3, shadowRadius: 14, shadowOffset: { width: 0, height: 8 } },
  glassClip: { overflow: "hidden", borderWidth: 1, borderColor: K.edge },
  glassHi: { position: "absolute", top: 0, left: "12%", right: "12%", height: 1, backgroundColor: K.glassHi },
  focus: { ...(Platform.OS === "web" ? ({ outlineStyle: "solid", outlineWidth: 2, outlineColor: K.amber, outlineOffset: 2 } as object) : null) },
  hud: { position: "absolute", flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  left: { flexDirection: "row", gap: 10, alignItems: "center" },
  lvl: { paddingTop: 8, paddingBottom: 10, paddingHorizontal: 18, minWidth: 164 },
  micro: { color: K.mute, fontSize: 10.5, letterSpacing: 1.26 },
  bar: { height: 3, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.16)", marginTop: 7, overflow: "hidden" },
  barFill: { height: 3, borderRadius: 3 },
  center: { position: "absolute", left: 0, right: 0, top: 0, alignItems: "center", gap: 8 },
  score: { paddingVertical: 8, paddingHorizontal: 18, flexDirection: "row", alignItems: "center", gap: 14 },
  scoreLabel: { color: K.mute, fontSize: 11, letterSpacing: 1.1 },
  scoreNum: { color: K.ink, fontSize: 22, marginLeft: 6, fontVariant: ["tabular-nums"] },
  hearts: { flexDirection: "row", gap: 5 },
  heartGlow: { shadowColor: K.coral, shadowOpacity: 0.7, shadowRadius: 7, shadowOffset: { width: 0, height: 0 } },
  info: { paddingVertical: 7, paddingHorizontal: 13, flexDirection: "row", alignItems: "center", gap: 7, alignSelf: "flex-end" },
  infoDot: { width: 8, height: 8, borderRadius: 4, shadowOpacity: 1, shadowRadius: 5, shadowOffset: { width: 0, height: 0 } },
  infoText: { color: K.ink, fontSize: 11, letterSpacing: 1.3, fontVariant: ["tabular-nums"] },
  statsWrap: { position: "absolute", left: 0, right: 0, alignItems: "center" },
  stats: { paddingVertical: 9, paddingHorizontal: 10, flexDirection: "row", alignItems: "center" },
  stat: { paddingHorizontal: 22, alignItems: "center", gap: 1, minWidth: 92 },
  statLabel: { color: K.mute, fontSize: 10.5, letterSpacing: 1.05 },
  statVal: { color: K.ink, fontSize: 19, fontVariant: ["tabular-nums"] },
  statUnit: { color: K.mute, fontSize: 11 },
  statDiv: { width: 1, alignSelf: "stretch", backgroundColor: K.edge },
  cap: { color: "rgba(242,250,252,0.86)", fontSize: 11, letterSpacing: 0.88, textAlign: "center", textShadowColor: "rgba(0,0,0,0.7)", textShadowRadius: 6, textShadowOffset: { width: 0, height: 1 } },
  pauseIcon: { flexDirection: "row", gap: 4 },
  pauseBar: { width: 5, height: 16, borderRadius: 1.5, backgroundColor: K.ink },
  pillBtn: { paddingVertical: 10, paddingHorizontal: 20, borderRadius: 999, alignItems: "center", justifyContent: "center", minHeight: 40 },
  amberFill: { backgroundColor: K.amber, borderRadius: 999, borderWidth: 1, borderColor: K.amber },
  revText: { color: K.ink, fontSize: 13, letterSpacing: 1.04 },
  thrFill: { position: "absolute", left: 3, right: 3, bottom: 3, borderRadius: 24, overflow: "hidden", shadowOpacity: 0.5, shadowRadius: 11, shadowOffset: { width: 0, height: 0 } },
  floorTick: { position: "absolute", left: 8, right: 8, height: 2, borderRadius: 1, backgroundColor: K.amber, opacity: 0.9 },
  bubble: { position: "absolute", top: 0, backgroundColor: "#ffffff", alignItems: "center", justifyContent: "center", shadowColor: "#000", shadowOpacity: 0.45, shadowRadius: 7, shadowOffset: { width: 0, height: 4 } },
  bubbleText: { color: "#0b2130", fontSize: 15, fontVariant: ["tabular-nums"] },
  toast: { paddingVertical: 8, paddingHorizontal: 18, maxWidth: 460, marginBottom: 8 },
  toastText: { color: K.ink, fontSize: 13.5, textAlign: "center" },
  rot: { alignItems: "center", justifyContent: "center", gap: 16, padding: 30, zIndex: 9 },
  rotText: { color: K.ink, fontSize: 17, textAlign: "center" },
  rotSub: { color: K.mute, fontSize: 14, textAlign: "center" },
  calRing: { width: 74, height: 74, borderRadius: 37, borderWidth: 3, alignItems: "center", justifyContent: "center" },
  calNum: { color: K.ink, fontSize: 28 },
  ovl: { alignItems: "center", justifyContent: "center", paddingHorizontal: 20, paddingBottom: 10, zIndex: 8 },
  pauseRow: { flexDirection: "row", gap: 28, alignItems: "center" },
  menu: { width: 260, gap: 10 },
  menuTitle: { color: K.ink, fontSize: 20, textAlign: "center", marginBottom: 2 },
  menuBtn: { height: 46, borderRadius: 999, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  menuText: { color: K.ink, fontSize: 15 },
  lvRow: { flexDirection: "row", justifyContent: "space-between", paddingLeft: 22, paddingRight: 7, overflow: "visible" },
  lvCtl: { flexDirection: "row", alignItems: "center", gap: 10 },
  stepBtn: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  stepText: { color: K.ink, fontSize: 18, marginTop: -1 },
  settings: { width: 250, gap: 8 },
  setLabel: { color: K.mute, fontSize: 10.5, letterSpacing: 1.26, marginTop: 4 },
  soundRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  chip: { height: 34, minWidth: 34, paddingHorizontal: 12, borderRadius: 999, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: K.edge, backgroundColor: K.glass },
  chipText: { color: K.ink, fontSize: 12.5 },
  vol: { flexDirection: "row", alignItems: "flex-end", height: 24 },
  volHit: { paddingHorizontal: 3, height: 24, justifyContent: "flex-end" },
  volPip: { width: 5, borderRadius: 3, backgroundColor: "rgba(225,238,245,0.25)" },
  seg: { flexDirection: "row", borderRadius: 999, borderWidth: 1, borderColor: K.edge, backgroundColor: K.glass, padding: 3, gap: 3 },
  segBtn: { flex: 1, height: 32, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  segText: { color: K.ink, fontSize: 12.5 },
  stepScale: { flexDirection: "row", alignItems: "center", gap: 8, height: 34, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: K.edge, backgroundColor: K.glass },
  stepDot: { width: 18, height: 18, borderRadius: 9, borderWidth: 1, borderColor: K.edge, backgroundColor: "rgba(255,255,255,0.08)" },
  obj: { paddingVertical: 10, paddingHorizontal: 22, flexDirection: "row", alignItems: "baseline", gap: 10, maxWidth: 380 },
  objText: { color: K.ink, fontSize: 14.5, flexShrink: 1 },
  objNum: { color: K.amber, fontSize: 14.5, fontVariant: ["tabular-nums"] },
  stage: { paddingVertical: 9, paddingHorizontal: 22 },
  stageText: { color: K.amber, fontSize: 11.5, letterSpacing: 2.2 },
  skipText: { color: K.ink, fontSize: 12.5, letterSpacing: 1.6 },
  checks: { position: "absolute", paddingVertical: 12, paddingHorizontal: 16, width: 196 },
  checkRow: { flexDirection: "row", alignItems: "center", gap: 9, height: 22 },
  checkDot: { width: 8, height: 8, borderRadius: 4, marginHorizontal: 3, backgroundColor: "rgba(255,255,255,0.25)" },
  checkText: { color: K.ink, fontSize: 13 },
  countWrap: { position: "absolute", top: "34%" },
  countText: { color: K.ink, fontSize: 76, textShadowColor: "rgba(0,0,0,0.45)", textShadowRadius: 18, textShadowOffset: { width: 0, height: 4 }, fontVariant: ["tabular-nums"] },
  knobShadow: { shadowOpacity: 0.55, shadowRadius: 10, shadowOffset: { width: 0, height: 2 } },
  sheetTitle: { color: K.ink, fontSize: 22, textAlign: "center" },
  cards: { flexDirection: "row", gap: 14 },
  card: { width: 230, padding: 18, borderRadius: 22, overflow: "hidden" },
  cardIcon: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", marginBottom: 10 },
  cardTitle: { color: K.ink, fontSize: 17 },
  cardBody: { color: K.mute, fontSize: 13, lineHeight: 18, marginTop: 4 },
  infoCard: { width: 420, maxWidth: "92%", padding: 22 },
  infoBody: { color: "rgba(242,255,253,0.86)", fontSize: 13.5, lineHeight: 19 },
});
