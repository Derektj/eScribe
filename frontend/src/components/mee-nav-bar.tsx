// MEE logo navigation bar.
//
// The bottom bar rests as one MEE logo button (the typewriter mark in
// miniature) with the current section named beside it. Tap the logo and
// it "types out" the menu: the logo shrinks into a close key, an ink ring
// bursts from it, and the six section icons spring out from the centre to
// their places, inner icons first, labels fading in last. Pick a section
// and the bar folds back into the logo.
//
// Details that matter:
//   • The bar keeps a fixed height, so screens never jump when it opens.
//   • Every icon is a 48pt+ target with a real label, role "tab" and a
//     selected state. The logo is a button with an expanded state.
//   • With VoiceOver / TalkBack on, the menu stays open (no hidden tabs).
//   • With Reduce Motion on, it cross-fades instead of flying.
//   • Until the writer opens it once, the logo gives a slow "tap me" pulse,
//     and now and then it spreads open by itself for a moment (a "peek").
//   • Landscape (short screens) uses a slimmer bar; wide screens cap the
//     row width so icons don't drift to the far edges.
//   • Only Reanimated drives these views (no mixing with RN Animated).

import Feather from "@react-native-vector-icons/feather";
import {
  BottomTabBarHeightCallbackContext,
  type BottomTabBarProps,
} from "expo-router/tabs";
import * as Haptics from "expo-haptics";
import { useCallback, useContext, useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import RetroCarIcon from "@/src/components/retro-car-icon";
import { useBackground } from "@/src/lib/background";
import { useUpdateReady } from "@/src/lib/updates-store";
import { mee, tierStyles, useAccent } from "@/src/theme";
import { storage } from "@/src/utils/storage";

// All nav colours in one place. The accent follows the active version
// (live `mee` tokens from src/theme.ts); the rest is fixed.
const NAV = {
  get accent() {
    return mee.orange;
  },
  get accentTint() {
    return mee.orangeTint;
  },
  ring: "#3F8A84", // mee.lagoonLight
  ink: "#1F1B18", // mee.ink
  muted: "#5B534C", // mee.inkSoft
  paper: "#FBF8F4", // mee.paper
  line: "#ECE5DD", // mee.line
  alert: "#D64535",
};

const OPENED_KEY = "nav.logo.opened.v1";

// "Peek": now and then the logo spreads open by itself for a moment and
// folds back, so people learn that it holds the sections. It plays once
// per app launch for the first few launches, then about every two days.
const PEEK_KEY = "nav.logo.peek.v1";
const PEEK_FIRST_LAUNCHES = 5;
const PEEK_EVERY_MS = 2 * 24 * 60 * 60 * 1000;
const PEEK_DELAY_MS = 2600; // after the tabs appear
const PEEK_HOLD_MS = 1700; // how long it stays open
// How long the menu stays spread after picking a section.
const PICK_HOLD_MS = 30_000;

// Section icons and labels, by route name (order comes from the router).
type ItemDef = {
  label: string;
  step?: string;
  icon: string | "car";
};
const ITEMS: Record<string, ItemDef> = {
  documents: { label: "Documents", step: "1", icon: "file-text" },
  environment: { label: "Environment", step: "2", icon: "layers" },
  fonts: { label: "Fonts", step: "3", icon: "type" },
  "cover-options": { label: "Covers", step: "4", icon: "bookmark" },
  index: { label: "Drive", icon: "car" },
  settings: { label: "Settings", icon: "settings" },
};

const STEP_COUNT = Object.values(ITEMS).filter((d) => d.step).length;

const fire = (style: "open" | "close" | "pick") => {
  if (Platform.OS === "web") return;
  const p =
    style === "pick"
      ? Haptics.selectionAsync()
      : Haptics.impactAsync(
          style === "open"
            ? Haptics.ImpactFeedbackStyle.Medium
            : Haptics.ImpactFeedbackStyle.Light,
        );
  void p.catch(() => {});
};

export function MeeNavBar({
  state,
  descriptors,
  emitter,
  navigateToTab,
}: BottomTabBarProps) {
  useAccent(); // repaint when the version (and its colour) changes
  const insets = useSafeAreaInsets();
  const onHeightChange = useContext(BottomTabBarHeightCallbackContext);
  const { width, height } = useWindowDimensions();
  const { tabBar } = useBackground();
  const updateReady = useUpdateReady();

  const short = height < 500; // phone in landscape
  const barH = short ? 52 : 64;
  const rowW = Math.min(width - insets.left - insets.right, 600);

  const [open, setOpen] = useState(false);
  const [reader, setReader] = useState(false);
  const [reduce, setReduce] = useState(false);
  const [everOpened, setEverOpened] = useState(true);

  const p = useSharedValue(0); // 0 closed → 1 open
  const burst = useSharedValue(0);
  const hint = useSharedValue(0);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Set once the writer touches the nav, so a peek never fights them.
  const touched = useRef(false);

  // Accessibility settings (and keep them in sync).
  useEffect(() => {
    let alive = true;
    // Screen-reader users start with the menu open (and it stays open
    // after a pick) so no section is ever hidden from them. The web build
    // can't tell, so it never assumes a reader.
    const onReader = (v: boolean) => {
      if (!alive) return;
      const real = v && Platform.OS !== "web";
      setReader(real);
      if (real) setOpen(true);
    };
    void AccessibilityInfo.isScreenReaderEnabled()
      .catch(() => false)
      .then(onReader);
    void AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((v) => alive && setReduce(v));
    const a = AccessibilityInfo.addEventListener("screenReaderChanged", onReader);
    const b = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduce);
    void storage.getItem<boolean>(OPENED_KEY, false).then((v) => {
      if (alive) setEverOpened(!!v);
    });
    return () => {
      alive = false;
      a.remove();
      b.remove();
    };
  }, []);

  const keepOpen = reader;
  const shown = open;

  useEffect(() => {
    if (reduce) {
      p.value = withTiming(shown ? 1 : 0, { duration: 160 });
      return;
    }
    p.value = shown
      ? withSpring(1, { damping: 15, stiffness: 190, mass: 0.9 })
      : withTiming(0, { duration: 230, easing: Easing.inOut(Easing.cubic) });
    if (shown) {
      burst.value = withSequence(
        withTiming(0, { duration: 0 }),
        withTiming(1, { duration: 520, easing: Easing.out(Easing.cubic) }),
      );
    }
  }, [shown, reduce, p, burst]);

  // Gentle pulse on the logo until the first open.
  useEffect(() => {
    if (everOpened || reduce || keepOpen) {
      hint.value = withTiming(0, { duration: 150 });
      return;
    }
    hint.value = withDelay(
      1200,
      withRepeat(
        withSequence(
          withTiming(1, { duration: 1100, easing: Easing.out(Easing.quad) }),
          withTiming(0, { duration: 0 }),
          withDelay(1600, withTiming(0, { duration: 0 })),
        ),
        -1,
      ),
    );
  }, [everOpened, reduce, keepOpen, hint]);

  useEffect(
    () => () => {
      if (closeTimer.current) clearTimeout(closeTimer.current);
    },
    [],
  );

  // The occasional self-opening peek (see PEEK_KEY). Silent: no haptic.
  useEffect(() => {
    if (keepOpen) return; // already open for screen-reader users
    let alive = true;
    let start: ReturnType<typeof setTimeout> | null = null;
    void storage
      .getItem<string>(PEEK_KEY, "0:0") // "count:lastTimestamp"
      .then((rec) => {
        if (!alive) return;
        const [n, last] = String(rec ?? "0:0").split(":").map((x) => Number(x) || 0);
        const due = n < PEEK_FIRST_LAUNCHES || Date.now() - last > PEEK_EVERY_MS;
        if (!due) return;
        start = setTimeout(() => {
          if (!alive || touched.current) return;
          void storage.setItem(PEEK_KEY, `${n + 1}:${Date.now()}`);
          setOpen(true);
          if (closeTimer.current) clearTimeout(closeTimer.current);
          closeTimer.current = setTimeout(() => {
            if (!touched.current) setOpen(false);
          }, PEEK_HOLD_MS);
        }, PEEK_DELAY_MS);
      });
    return () => {
      alive = false;
      if (start) clearTimeout(start);
    };
  }, [keepOpen]);

  const toggle = useCallback(() => {
    touched.current = true;
    if (closeTimer.current) clearTimeout(closeTimer.current);
    setOpen((o) => {
      fire(o ? "close" : "open");
      return !o;
    });
    if (!everOpened) {
      setEverOpened(true);
      void storage.setItem(OPENED_KEY, true);
    }
  }, [everOpened]);

  const routes = state.routes;
  const activeKey = routes[state.index]?.key;
  const activeName = routes[state.index]?.name ?? "index";
  const activeDef = ITEMS[activeName] ?? {
    label: descriptors[activeKey]?.options.title ?? activeName,
    icon: "circle",
  };

  // Slots: half the icons left of the logo, half right.
  const n = routes.length;
  const leftCount = Math.ceil(n / 2);
  const slotW = rowW / (n + 1);
  const slotCenter = (i: number) => {
    const col = i < leftCount ? i : i + 1; // skip the logo's column
    return slotW * col + slotW / 2 - rowW / 2; // relative to row centre
  };

  const onPick = (routeKey: string, focused: boolean) => {
    touched.current = true;
    const event = emitter.emit({
      type: "tabPress",
      target: routeKey,
      canPreventDefault: true,
    });
    fire("pick");
    if (!focused && !event.defaultPrevented) {
      navigateToTab(routeKey);
    }
    // Stay spread for a while after a pick (derek: ~30 s) so the writer can
    // hop between sections without reopening; each pick restarts the clock.
    if (closeTimer.current) clearTimeout(closeTimer.current);
    if (keepOpen) return;
    closeTimer.current = setTimeout(() => setOpen(false), PICK_HOLD_MS);
  };

  // ── Animated styles ────────────────────────────────────────────────
  const logoW = short ? 84 : 96;
  const logoH = short ? 36 : 42;
  const knobW = short ? 40 : 46;

  const logoStyle = useAnimatedStyle(() => ({
    width: interpolate(p.value, [0, 1], [logoW, knobW]),
    borderRadius: interpolate(p.value, [0, 1], [logoH / 2.6, knobW / 2]),
    height: interpolate(p.value, [0, 1], [logoH, knobW]),
    transform: [{ rotate: `${interpolate(p.value, [0, 1], [0, 45])}deg` }],
  }));
  const wordStyle = useAnimatedStyle(() => ({
    opacity: interpolate(p.value, [0, 0.45], [1, 0], "clamp"),
    transform: [{ scale: interpolate(p.value, [0, 0.5], [1, 0.5], "clamp") }],
  }));
  const closeStyle = useAnimatedStyle(() => ({
    opacity: interpolate(p.value, [0.4, 1], [0, 1], "clamp"),
    transform: [
      { rotate: `${interpolate(p.value, [0, 1], [-90, 0])}deg` },
      { scale: interpolate(p.value, [0.4, 1], [0.4, 1], "clamp") },
    ],
  }));
  const burstStyle = useAnimatedStyle(() => ({
    opacity: burst.value <= 0 || burst.value >= 1 ? 0 : 0.6 * (1 - burst.value),
    transform: [{ scale: 0.6 + burst.value * 1.6 }],
  }));
  const hintStyle = useAnimatedStyle(() => ({
    // Hidden while the menu is open (it rings the folded logo only).
    opacity: hint.value <= 0 ? 0 : 0.5 * (1 - hint.value) * (1 - p.value),
    transform: [{ scale: 1 + hint.value * 0.35 }],
  }));
  const crumbStyle = useAnimatedStyle(() => ({
    opacity: interpolate(p.value, [0, 0.3], [1, 0], "clamp"),
    transform: [
      { translateX: interpolate(p.value, [0, 0.4], [0, 18], "clamp") },
    ],
  }));

  const trailStyle = useAnimatedStyle(() => ({
    opacity: interpolate(p.value, [0, 0.3], [1, 0], "clamp"),
    transform: [
      { translateX: interpolate(p.value, [0, 0.4], [0, -18], "clamp") },
    ],
  }));

  const crumbIcon =
    activeDef.icon === "car" ? (
      <RetroCarIcon size={18} color={NAV.accent} />
    ) : (
      <Feather name={activeDef.icon as never} size={15} color={NAV.accent} />
    );

  // Tell screens how tall the bar is (useBottomTabBarHeight).
  const fullH = barH + insets.bottom;
  useEffect(() => {
    onHeightChange?.(fullH);
  }, [fullH, onHeightChange]);

  return (
    <View
      style={[
        styles.bar,
        {
          height: fullH,
          paddingBottom: insets.bottom,
          backgroundColor: tabBar,
        },
      ]}
    >
      <View style={[styles.row, { width: rowW, height: barH }]}>
        {/* Where you are, while the menu is folded. */}
        <Animated.View
          style={[styles.crumb, { right: rowW / 2 + logoW / 2 + 10 }, crumbStyle]}
          pointerEvents="none"
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
        >
          {crumbIcon}
          <Text style={styles.crumbText} numberOfLines={1}>
            {activeDef.label}
          </Text>
        </Animated.View>

        {/* Step trail, right of the logo: where this section sits in the
            usual order (1 Documents … 4 Covers; Drive is "Start here").
            Hidden on Settings. */}
        {activeName === "index" ? (
          <Animated.View
            style={[styles.trail, { left: rowW / 2 + logoW / 2 + 12 }, trailStyle]}
            pointerEvents="none"
            importantForAccessibility="no-hide-descendants"
            accessibilityElementsHidden
            testID="nav-step-trail"
          >
            <Text style={styles.trailText}>Start here</Text>
            <Text style={styles.trailOf}>Pick, then write</Text>
          </Animated.View>
        ) : activeDef.step ? (
          <Animated.View
            style={[styles.trail, { left: rowW / 2 + logoW / 2 + 12 }, trailStyle]}
            pointerEvents="none"
            importantForAccessibility="no-hide-descendants"
            accessibilityElementsHidden
            testID="nav-step-trail"
          >
            <Text style={styles.trailText}>
              Step {activeDef.step}
              <Text style={styles.trailOf}> of {STEP_COUNT}</Text>
            </Text>
            <View style={styles.trailDots}>
              {Array.from({ length: STEP_COUNT }, (_, k) => {
                const n = k + 1;
                const cur = String(n) === activeDef.step;
                const done = n < Number(activeDef.step);
                return (
                  <View
                    key={n}
                    style={[
                      styles.trailDot,
                      done && styles.trailDotDone,
                      cur && styles.trailDotOn,
                    ]}
                  />
                );
              })}
            </View>
          </Animated.View>
        ) : null}

        <View style={StyleSheet.absoluteFill} pointerEvents="box-none" accessibilityRole="tablist">
        {routes.map((route, i) => {
          const def = ITEMS[route.name] ?? {
            label: descriptors[route.key]?.options.title ?? route.name,
            icon: "circle",
          };
          const focused = route.key === activeKey;
          const x = slotCenter(i);
          // Inner icons leave first, outer ones follow.
          const rank = i < leftCount ? leftCount - 1 - i : i - leftCount;
          return (
            <NavItem
              key={route.key}
              p={p}
              x={x}
              rank={rank}
              width={slotW}
              barH={barH}
              short={short}
              def={def}
              focused={focused}
              shown={shown}
              reduce={reduce}
              showDot={route.name === "settings" && updateReady}
              testID={`tab-${route.name === "index" ? "drive" : route.name}`}
              onPress={() => onPick(route.key, focused)}
            />
          );
        })}
        </View>

        {/* The logo / close key. */}
        <View style={styles.logoSlot} pointerEvents="box-none">
          <Animated.View
            style={[styles.ring, { width: logoW, height: logoH, borderRadius: logoH / 2 }, hintStyle]}
            pointerEvents="none"
          />
          <Animated.View
            style={[styles.burst, { width: knobW, height: knobW, borderRadius: knobW / 2 }, burstStyle]}
            pointerEvents="none"
          />
          <Pressable
            onPress={toggle}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={
              shown
                  ? "Close MEE menu"
                  : `Open MEE menu. Current section: ${activeDef.label}`
            }
            accessibilityState={{ expanded: shown }}
            testID="nav-logo"
            style={({ pressed }) => [pressed && { transform: [{ scale: 0.93 }] }]}
          >
            <Animated.View style={[styles.logo, logoStyle]}>
              <Animated.View style={[styles.word, wordStyle]}>
                <Stripes h={logoH} />
                <Text style={[styles.wordText, short && { fontSize: 15 }]}>MEE</Text>
                <Stripes h={logoH} flip />
              </Animated.View>
              <Animated.View style={[StyleSheet.absoluteFill, styles.center, closeStyle]}>
                <Feather name="plus" size={22} color={NAV.paper} />
              </Animated.View>
            </Animated.View>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

function NavItem({
  p,
  x,
  rank,
  width,
  barH,
  short,
  def,
  focused,
  shown,
  reduce,
  showDot,
  testID,
  onPress,
}: {
  p: SharedValue<number>;
  x: number;
  rank: number;
  width: number;
  barH: number;
  short: boolean;
  def: ItemDef;
  focused: boolean;
  shown: boolean;
  reduce: boolean;
  showDot: boolean;
  testID: string;
  onPress: () => void;
}) {
  useAccent();
  // Each icon runs a little behind the one inside it.
  const lag = rank * 0.09;
  const style = useAnimatedStyle(() => {
    const t = Math.max(0, Math.min(1, (p.value - lag) / (1 - lag)));
    const fly = reduce ? 1 : t;
    return {
      opacity: interpolate(t, [0, 0.35], [0, 1], "clamp"),
      transform: [
        { translateX: x * fly },
        { translateY: reduce ? 0 : interpolate(t, [0, 0.6, 1], [6, -4, 0]) },
        { scale: reduce ? 1 : interpolate(t, [0, 1], [0.3, 1]) },
        { rotate: reduce ? "0deg" : `${interpolate(t, [0, 1], [x < 0 ? 120 : -120, 0])}deg` },
      ],
    };
  });
  const labelStyle = useAnimatedStyle(() => ({
    opacity: interpolate(p.value, [0.55 + lag * 0.4, 1], [0, 1], "clamp"),
  }));

  const color = focused ? NAV.accent : NAV.muted;
  const icon =
    def.icon === "car" ? (
      <RetroCarIcon size={24} color={color} />
    ) : (
      <Feather name={def.icon as never} size={21} color={color} />
    );

  return (
    <Animated.View
      style={[styles.item, { width: Math.max(width, 48), height: barH, marginLeft: -Math.max(width, 48) / 2 }, style]}
      pointerEvents={shown ? "auto" : "none"}
      importantForAccessibility={shown ? "auto" : "no-hide-descendants"}
      accessibilityElementsHidden={!shown}
    >
      <Pressable
        onPress={onPress}
        style={styles.itemHit}
        accessibilityRole="tab"
        accessibilityState={{ selected: focused }}
        // Named by its own words ("1 Documents"), so the name matches what's on screen.
        accessibilityLabel={showDot ? `${def.label}, update ready` : undefined}
        testID={testID}
      >
        {({ pressed }) => (
          <>
            <View
              style={[
                styles.pill,
                focused && styles.pillOn,
                pressed && { transform: [{ scale: 0.9 }] },
              ]}
            >
              {icon}
              {def.step ? (
                <View style={[styles.step, focused ? styles.stepOn : styles.stepOff]}>
                  <Text style={[styles.stepText, !focused && { color: NAV.accent }]}>
                    {def.step}
                  </Text>
                </View>
              ) : null}
              {showDot ? <View style={styles.dot} testID="tab-settings-update-dot" /> : null}
            </View>
            {short ? null : (
              <Animated.Text
                style={[styles.label, { color }, focused && styles.labelOn, labelStyle]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
                maxFontSizeMultiplier={1.3}
              >
                {def.label}
              </Animated.Text>
            )}
          </>
        )}
      </Pressable>
    </Animated.View>
  );
}

// The striped end caps of the MEE mark, in miniature.
function Stripes({ h, flip }: { h: number; flip?: boolean }) {
  return (
    <View style={[styles.stripes, { height: h }]}>
      {[0, 1, 2, 3].map((i) => (
        <View
          key={i}
          style={[
            styles.stripe,
            {
              height: h + 16,
              left: -6 + i * 7,
              transform: [{ rotate: flip ? "-45deg" : "45deg" }],
            },
          ]}
        />
      ))}
    </View>
  );
}

const styles = tierStyles(() => ({
  bar: {
    alignItems: "center",
    borderTopColor: "rgba(28,25,23,0.06)",
    borderTopWidth: StyleSheet.hairlineWidth,
    shadowColor: NAV.ink,
    shadowOpacity: 0.07,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: -4 },
    elevation: 12,
  },
  row: { position: "relative" },
  center: { alignItems: "center", justifyContent: "center" },
  logoSlot: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  logo: {
    backgroundColor: NAV.ink,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    shadowColor: NAV.ink,
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 6,
  },
  word: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "stretch",
    justifyContent: "space-between",
  },
  wordText: {
    color: NAV.paper,
    fontSize: 17,
    fontWeight: "900",
    letterSpacing: 2.5,
  },
  stripes: { width: 18, overflow: "hidden" },
  stripe: {
    position: "absolute",
    top: -8,
    width: 2.5,
    backgroundColor: NAV.accent,
    opacity: 0.9,
  },
  ring: {
    position: "absolute",
    borderWidth: 2,
    borderColor: NAV.accent,
  },
  burst: {
    position: "absolute",
    borderWidth: 3,
    borderColor: NAV.ring,
  },
  crumb: {
    position: "absolute",
    top: 0,
    bottom: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    maxWidth: 150,
  },
  trail: {
    position: "absolute",
    top: 0,
    bottom: 0,
    justifyContent: "center",
    gap: 4,
  },
  trailText: { color: NAV.accent, fontSize: 11.5, fontWeight: "800", letterSpacing: 0.2 },
  trailOf: { color: NAV.muted, fontWeight: "600", fontSize: 11 },
  trailDots: { flexDirection: "row", gap: 3, alignItems: "center" },
  trailDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: NAV.line },
  trailDotDone: { backgroundColor: NAV.accentTint },
  trailDotOn: { width: 14, backgroundColor: NAV.accent },
  crumbText: {
    color: NAV.ink,
    fontSize: 13,
    fontWeight: "700",
    letterSpacing: 0.1,
  },
  item: {
    position: "absolute",
    left: "50%",
    top: 0,
  },
  itemHit: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 48,
  },
  pill: {
    width: 48,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  pillOn: { backgroundColor: NAV.accentTint },
  // Order-of-steps badge (1 Documents → 4 Covers), clear on every icon.
  step: {
    position: "absolute",
    top: -5,
    right: 1,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 3,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
  },
  stepOn: { backgroundColor: NAV.accent, borderColor: "#FFFFFF" },
  stepOff: { backgroundColor: "#FFFFFF", borderColor: NAV.accent },
  stepText: { color: "#FFFFFF", fontSize: 10, fontWeight: "900", lineHeight: 12 },
  dot: {
    position: "absolute",
    top: 1,
    right: 8,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: NAV.alert,
    borderWidth: 1,
    borderColor: "#FFFFFF",
  },
  label: {
    fontSize: 10.5,
    fontWeight: "600",
    letterSpacing: 0.1,
    marginTop: 3,
    paddingHorizontal: 2,
  },
  labelOn: { fontWeight: "800" },
}));
