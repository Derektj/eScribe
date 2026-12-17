// Environment tab — step 2 of the quickstart. The writer sets up the
// "room" they write in: the app background, default line spacing, and
// how pages behave when printed or exported. A live two-page preview
// shows every change the moment it is made.
//
// Layout
// • Phone, portrait: hero, live preview, then the setting cards.
// • Wide (phone sideways, iPad, big Android): two columns. The preview
//   stays pinned on the left and sizes itself to the space it has; the
//   setting cards scroll on the right.
//
// MEE is device-local only: nothing on this screen phones home.

import Feather from "@react-native-vector-icons/feather";
import * as Haptics from "expo-haptics";
import { useEffect, useState, type ReactNode } from "react";
import {
  AccessibilityInfo,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import Animated, {
  Extrapolation,
  FadeIn,
  interpolate,
  FadeOut,
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppHeader } from "@/src/components/app-header";
import { AppScrollView as ScrollView } from "@/src/components/app-scroll-view";
import {
  useBackground,
  BACKGROUNDS,
  type BackgroundKey,
} from "@/src/lib/background";
import {
  LINE_SPACINGS,
  PAGE_NUM_LOCATION_LABEL,
  useWriterPrefs,
  type LineSpacing,
  type PageNumLocation,
} from "@/src/lib/writer-prefs";
import * as themeModule from "@/src/theme";

// MEE tokens (src/theme.ts `mee` when present, else the same values).
const T: Record<string, string> = ((themeModule as any).mee ?? {}) as Record<
  string,
  string
>;
const M = {
  orange: T.orange ?? "#D2642D",
  orangeDeep: T.orangeDeep ?? "#B0501F",
  orangeInk: T.orangeInk ?? "#8A3C17",
  orangeTint: T.orangeTint ?? "#FBE6D8",
  orangeWash: T.orangeWash ?? "#FDF4ED",
  orangeLine: T.orangeLine ?? "#F2CBB2",
  lagoon: T.lagoon ?? "#1F5E5B",
  lagoonTint: T.lagoonTint ?? "#E0EFEC",
  lagoonInk: T.lagoonInk ?? "#123B39",
  paper: T.paper ?? "#FBF8F4",
  ink: T.ink ?? "#1F1B18",
  muted: "#6E6A62",
  line: "#E9E2D8",
  card: "rgba(255,255,255,0.78)",
};

const SPRING = { damping: 16, stiffness: 220, mass: 0.8 };

const tick = () => {
  if (Platform.OS === "web") return;
  void Haptics.selectionAsync().catch(() => {});
};

const BG_SHORT: Record<BackgroundKey, string> = {
  cream: "Warm paper",
  white: "Crisp and bright",
  grey: "Softest on the eyes",
  offwhite: "Cool and calm",
};

function spacingName(n: number): string {
  if (n < 1) return "Tight";
  if (n === 1) return "Single";
  if (n === 1.5) return "Comfortable";
  if (n === 2) return "Double";
  if (n <= 3) return "Roomy";
  return "Extra roomy";
}

function useReduceMotion() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((v) => alive && setReduce(!!v));
    const sub = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      setReduce,
    );
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  return reduce;
}

// ─── Screen ─────────────────────────────────────────────────────────

export default function EnvironmentScreen() {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const background = useBackground();
  const prefs = useWriterPrefs();

  // Two columns whenever there is room side by side: any phone held
  // sideways, iPad in either direction, large Android tablets.
  const wide = width > height && width >= 560;
  const short = height < 500; // phone held sideways
  const sideL = Math.max(insets.left, wide ? 20 : 16);
  const sideR = Math.max(insets.right, wide ? 20 : 16);

  const [previewBox, setPreviewBox] = useState({ w: 0, h: 0 });
  // Phone (upright) sticky preview: shrinks from full to ~55% while the
  // settings scroll underneath it.
  const scrollY = useSharedValue(0);
  const heroH = useSharedValue(0);
  const fullH = Math.min(width >= 600 ? 340 : 230, Math.max(170, height * 0.26));
  const endH = Math.round(fullH * 0.55);
  const stageAnim = useAnimatedStyle(() => ({
    height: interpolate(scrollY.value - heroH.value, [0, fullH - endH], [fullH, endH], Extrapolation.CLAMP),
  }));
  const pageAnim = useAnimatedStyle(() => ({
    transform: [
      {
        scale: interpolate(scrollY.value - heroH.value, [0, fullH - endH], [1, endH / fullH], Extrapolation.CLAMP),
      },
    ],
  }));
  const onPreviewLayout = (e: LayoutChangeEvent) => {
    const { width: w, height: h } = e.nativeEvent.layout;
    if (Math.abs(w - previewBox.w) > 1 || Math.abs(h - previewBox.h) > 1)
      setPreviewBox({ w, h });
  };

  const hero = (
    <View style={[styles.hero, short && { paddingTop: 4, paddingBottom: 8 }]}>
      <View style={styles.eyebrowRow}>
        <View style={styles.stepDot}>
          <Text style={styles.stepDotText}>2</Text>
        </View>
        <Text style={styles.eyebrow}>ENVIRONMENT</Text>
      </View>
      <Text
        style={[styles.title, short && { fontSize: 22 }]}
        accessibilityRole="header"
      >
        Where you write
      </Text>
      {!short ? (
        <Text style={styles.subtitle}>
          Set up the room before you start. Every change shows on the page
          straight away.
        </Text>
      ) : null}
    </View>
  );

  const summary = (
    <View style={styles.summaryRow}>
      <SummaryChip icon="droplet" text={BACKGROUNDS[background.key].label} />
      <SummaryChip
        icon="align-justify"
        text={`${prefs.lineSpacing.toFixed(1)}× spacing`}
      />
      {prefs.pageNumbers ? (
        <SummaryChip
          icon="hash"
          text={PAGE_NUM_LOCATION_LABEL[prefs.pageNumLocation]}
        />
      ) : null}
    </View>
  );

  const cards = (
    <View style={{ gap: 14 }}>
      <BackgroundCard
        value={background.key}
        onChange={(k) => {
          tick();
          void background.setKey(k);
        }}
        columns={
          short || (wide ? width * 0.55 : Math.min(width, 720)) >= 560 ? 4 : 2
        }
        compact={short}
      />
      <SpacingCard
        value={prefs.lineSpacing}
        onChange={(n) => {
          tick();
          prefs.setLineSpacing(n);
        }}
      />
      <PageCard />
      <Text style={styles.footNote}>
        Saved on this device. Line spacing is used for new documents; page
        options apply when you print or export.
      </Text>
    </View>
  );

  if (wide) {
    return (
      <View
        style={[
          styles.container,
          { backgroundColor: background.bg, paddingTop: insets.top },
        ]}
      >
        <AppHeader />
        <View
          style={[styles.wideRow, { paddingLeft: sideL, paddingRight: sideR }]}
        >
          <View
            style={[
              styles.wideLeft,
              { width: Math.min(Math.max(width * 0.4, 280), 460) },
            ]}
          >
            {hero}
            <View
              style={[
                styles.previewStage,
                {
                  flex: 1,
                  backgroundColor: BACKGROUNDS[background.key].tabBar,
                },
              ]}
              onLayout={onPreviewLayout}
            >
              <LivePreview box={previewBox} bg={background.bg} />
            </View>
            {!short ? summary : null}
          </View>
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{
              paddingTop: short ? 8 : 16,
              paddingBottom: short ? 90 : 120,
              paddingLeft: 4,
              paddingRight: 14,
            }}
            showsVerticalScrollIndicator
          >
            {cards}
          </ScrollView>
        </View>
      </View>
    );
  }

  const phonePreviewH = Math.min(
    width >= 600 ? 340 : 230,
    Math.max(170, height * 0.26),
  );
  const maxW = 720;
  const colStyle = { width: "100%" as const, maxWidth: maxW, alignSelf: "center" as const };
  const phoneBox = { w: Math.min(width - sideL - 28, maxW), h: phonePreviewH };
  return (
    <View
      style={[
        styles.container,
        { backgroundColor: background.bg, paddingTop: insets.top },
      ]}
    >
      <AppHeader />
      <ScrollView
        contentContainerStyle={{ paddingBottom: 120, paddingLeft: sideL }}
        // The preview pins under the header and shrinks as you scroll down
        // to the settings, so every change stays in view while you make it.
        stickyHeaderIndices={[1]}
        scrollEventThrottle={16}
        onScroll={(e) => {
          scrollY.value = e.nativeEvent.contentOffset.y;
        }}
      >
        <View
          style={colStyle}
          onLayout={(e) => {
            heroH.value = e.nativeEvent.layout.height;
          }}
        >
          {hero}
        </View>
        <View style={[colStyle, { backgroundColor: background.bg, paddingBottom: 8 }]}>
          <Animated.View
            style={[
              styles.previewStage,
              {
                backgroundColor: BACKGROUNDS[background.key].tabBar,
                alignItems: "center",
                justifyContent: "center",
              },
              stageAnim,
            ]}
            testID="env-preview-stage"
          >
            <Animated.View style={[{ width: phoneBox.w, height: phoneBox.h }, pageAnim]}>
              <LivePreview box={phoneBox} bg={background.bg} />
            </Animated.View>
          </Animated.View>
        </View>
        <View style={colStyle}>
          {summary}
          <View style={{ height: 14 }} />
          {cards}
        </View>
      </ScrollView>
    </View>
  );
}

// ─── Live two-page preview ──────────────────────────────────────────

function LivePreview({
  box,
  bg,
}: {
  box: { w: number; h: number };
  bg: string;
}) {
  const prefs = useWriterPrefs();
  const reduce = useReduceMotion();
  if (box.w < 20 || box.h < 20) return null;

  // Two A-series pages side by side, sized to fit the stage.
  const pad = 14;
  const gap = Math.max(10, box.w * 0.05);
  const ratio = 1.414;
  const byH = box.h - pad * 2 - 18; // room for the caption
  const byW = (box.w - pad * 2 - gap) / 2 / (1 / ratio);
  const pageH = Math.max(60, Math.min(byH, byW, 380));
  const pageW = pageH / ratio;

  return (
    <View
      style={styles.previewInner}
      accessible
      accessibilityLabel={describePreview(prefs)}
    >
      <View style={[styles.pagesRow, { gap }]}>
        <MiniPage
          w={pageW}
          h={pageH}
          number={1}
          showTitle
          spacing={prefs.lineSpacing}
          numberAt={prefs.pageNumbers ? prefs.pageNumLocation : null}
          landscape={false}
          reduce={reduce}
          tint={bg}
        />
        <MiniPage
          w={pageW}
          h={pageH}
          number={2}
          showTitle={prefs.repeatTitle}
          spacing={prefs.lineSpacing}
          numberAt={prefs.pageNumbers ? prefs.pageNumLocation : null}
          landscape={prefs.pageRotation}
          reduce={reduce}
          tint={bg}
        />
      </View>
      <Text style={styles.previewCaption}>
        {prefs.pageRotation ? "Page 2 turned sideways" : "Live preview"}
      </Text>
    </View>
  );
}

function describePreview(p: ReturnType<typeof useWriterPrefs>) {
  const parts = [`Preview: ${p.lineSpacing.toFixed(1)} line spacing`];
  parts.push(p.repeatTitle ? "title on every page" : "title on page one only");
  if (p.pageNumbers)
    parts.push(`page numbers ${PAGE_NUM_LOCATION_LABEL[p.pageNumLocation]}`);
  if (p.pageRotation) parts.push("page rotation on");
  return parts.join(", ");
}

const LINE_WIDTHS = [
  1, 0.92, 0.97, 0.7, 1, 0.88, 0.95, 0.6, 1, 0.9, 0.82, 0.96, 0.74, 1, 0.86,
];

function MiniPage({
  w,
  h,
  number,
  showTitle,
  spacing,
  numberAt,
  landscape,
  reduce,
  tint,
}: {
  w: number;
  h: number;
  number: number;
  showTitle: boolean;
  spacing: number;
  numberAt: PageNumLocation | null;
  landscape: boolean;
  reduce: boolean;
  tint: string;
}) {
  const rot = useSharedValue(landscape ? 1 : 0);
  useEffect(() => {
    rot.value = reduce
      ? withTiming(landscape ? 1 : 0, { duration: 120 })
      : withSpring(landscape ? 1 : 0, SPRING);
  }, [landscape, reduce, rot]);
  // Sideways page 2: same paper turned on its side, a little smaller so
  // both pages still fit the stage. Lines reflow instead of rotating.
  const lw = h * 0.72;
  const lh = w * 0.72;
  const turn = useAnimatedStyle(() => ({
    width: w + (lw - w) * rot.value,
    height: h + (lh - h) * rot.value,
  }));

  const u = h / 160; // design unit: page drawn at 160 tall
  const lineH = Math.max(2, 3 * u);
  const lineGap = Math.max(1, (2 + spacing * 3.2) * u);
  const padX = 12 * u;
  const top = 14 * u;

  const vert = numberAt?.startsWith("top") ? "top" : "bottom";
  const horiz = numberAt?.endsWith("Left")
    ? "left"
    : numberAt?.endsWith("Right")
      ? "right"
      : "center";

  return (
    <Animated.View style={turn}>
      <View style={[styles.miniPage, { borderRadius: Math.max(3, 4 * u) }]}>
        <View style={[styles.miniTint, { backgroundColor: tint }]} />
        {/* Header strip */}
        <View
          style={{
            height: top + 10 * u,
            paddingHorizontal: padX,
            justifyContent: "flex-end",
          }}
        >
          {showTitle ? (
            <Animated.View
              entering={reduce ? undefined : FadeIn.duration(180)}
              exiting={reduce ? undefined : FadeOut.duration(140)}
              style={{ flexDirection: "row", alignItems: "center", gap: 3 * u }}
            >
              <View
                style={{
                  width: 5 * u,
                  height: 5 * u,
                  borderRadius: 3 * u,
                  backgroundColor: M.orange,
                }}
              />
              <View
                style={{
                  height: 4 * u,
                  width: "55%",
                  borderRadius: 2 * u,
                  backgroundColor: M.ink,
                  opacity: 0.8,
                }}
              />
            </Animated.View>
          ) : null}
        </View>
        {/* Body lines */}
        <View
          style={{
            flex: 1,
            paddingHorizontal: padX,
            paddingTop: 8 * u,
            overflow: "hidden",
          }}
        >
          {LINE_WIDTHS.map((lw, i) => (
            <Animated.View
              key={i}
              layout={
                reduce
                  ? undefined
                  : LinearTransition.springify().damping(18).stiffness(200)
              }
              style={{
                height: lineH,
                width: `${lw * 100}%`,
                borderRadius: lineH,
                backgroundColor: "#CFC7BC",
                marginBottom: lineGap,
              }}
            />
          ))}
        </View>
        <View style={{ height: 16 * u }} />
        {numberAt ? (
          <Animated.View
            key={numberAt}
            entering={reduce ? undefined : FadeIn.duration(200)}
            style={[
              styles.pageNum,
              {
                [vert]: 5 * u,
                paddingHorizontal: padX - 2 * u,
                justifyContent:
                  horiz === "left"
                    ? "flex-start"
                    : horiz === "right"
                      ? "flex-end"
                      : "center",
              },
            ]}
          >
            <View
              style={[
                styles.pageNumPill,
                { height: 12 * u, minWidth: 12 * u, borderRadius: 6 * u },
              ]}
            >
              <Text
                style={[styles.pageNumText, { fontSize: Math.max(7, 7.5 * u) }]}
              >
                {number}
              </Text>
            </View>
          </Animated.View>
        ) : null}
      </View>
    </Animated.View>
  );
}

// ─── Building blocks ────────────────────────────────────────────────

function Tap({
  onPress,
  children,
  style,
  testID,
  accessibilityLabel,
  accessibilityRole = "button",
  accessibilityState,
}: {
  onPress: () => void;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  accessibilityLabel?: string;
  accessibilityRole?: "button" | "radio" | "switch";
  accessibilityState?: {
    selected?: boolean;
    checked?: boolean;
    disabled?: boolean;
  };
}) {
  const s = useSharedValue(1);
  const a = useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
  return (
    <Pressable
      onPress={onPress}
      onPressIn={() => (s.value = withSpring(0.95, SPRING))}
      onPressOut={() => (s.value = withSpring(1, SPRING))}
      testID={testID}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole={accessibilityRole}
      accessibilityState={accessibilityState}
      hitSlop={4}
    >
      <Animated.View style={[style, a]}>{children}</Animated.View>
    </Pressable>
  );
}

function Card({
  icon,
  title,
  hint,
  right,
  children,
  testID,
}: {
  icon: React.ComponentProps<typeof Feather>["name"];
  title: string;
  hint?: string;
  right?: ReactNode;
  children?: ReactNode;
  testID?: string;
}) {
  return (
    <Animated.View
      layout={LinearTransition.duration(220)}
      style={styles.card}
      testID={testID}
    >
      <View style={styles.cardHead}>
        <View style={styles.cardIcon}>
          <Feather name={icon} size={17} color={M.orange} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.cardTitle} accessibilityRole="header">
            {title}
          </Text>
          {hint ? <Text style={styles.cardHint}>{hint}</Text> : null}
        </View>
        {right}
      </View>
      {children}
    </Animated.View>
  );
}

function SummaryChip({
  icon,
  text,
}: {
  icon: React.ComponentProps<typeof Feather>["name"];
  text: string;
}) {
  return (
    <View style={styles.summaryChip}>
      <Feather name={icon} size={12} color={M.lagoon} />
      <Text style={styles.summaryText} numberOfLines={1}>
        {text}
      </Text>
    </View>
  );
}

// ─── Background ─────────────────────────────────────────────────────

function BackgroundCard({
  value,
  onChange,
  columns,
  compact,
}: {
  value: BackgroundKey;
  onChange: (k: BackgroundKey) => void;
  columns: number;
  compact?: boolean;
}) {
  const cols = columns;
  const keys = Object.keys(BACKGROUNDS) as BackgroundKey[];
  return (
    <Card
      icon="droplet"
      title="Background"
      hint="The colour behind every screen in MEE."
    >
      <View style={styles.swatchGrid} accessibilityRole="radiogroup">
        {keys.map((k) => {
          const info = BACKGROUNDS[k];
          const active = value === k;
          return (
            <View key={k} style={{ width: `${100 / cols}%`, padding: 5 }}>
              <Tap
                onPress={() => onChange(k)}
                testID={`env-bg-${k}`}
                accessibilityRole="radio"
                accessibilityState={{ checked: active }}
                aria-checked={active}
                accessibilityLabel={`${info.label} background. ${BG_SHORT[k]}`}
                style={[styles.swatch, active && styles.swatchActive]}
              >
                <View
                  style={[
                    styles.swatchFill,
                    compact && { height: 50 },
                    { backgroundColor: info.bg },
                  ]}
                >
                  <View style={styles.swatchSheet}>
                    <View style={[styles.swatchLine, { width: "70%" }]} />
                    <View style={styles.swatchLine} />
                    <View style={[styles.swatchLine, { width: "85%" }]} />
                  </View>
                  {active ? (
                    <Animated.View
                      entering={FadeIn.duration(160)}
                      style={styles.swatchCheck}
                    >
                      <Feather name="check" size={12} color="#FFFFFF" />
                    </Animated.View>
                  ) : null}
                </View>
                <Text
                  style={[styles.swatchLabel, active && { color: M.orangeInk }]}
                  numberOfLines={1}
                >
                  {info.label}
                </Text>
                {!compact ? (
                  <Text style={styles.swatchSub} numberOfLines={1}>
                    {BG_SHORT[k]}
                  </Text>
                ) : null}
              </Tap>
            </View>
          );
        })}
      </View>
    </Card>
  );
}

// ─── Line spacing ───────────────────────────────────────────────────

function SpacingCard({
  value,
  onChange,
}: {
  value: LineSpacing;
  onChange: (n: LineSpacing) => void;
}) {
  const list = LINE_SPACINGS as readonly number[];
  const idx = Math.max(0, list.indexOf(value));
  const step = (d: number) => {
    const next = list[Math.min(list.length - 1, Math.max(0, idx + d))];
    if (next !== value) onChange(next as LineSpacing);
  };
  return (
    <Card
      icon="align-justify"
      title="Line spacing"
      hint="How much air sits between lines in new documents."
    >
      <View
        style={styles.stepperRow}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Default line spacing"
        accessibilityValue={{
          min: list[0],
          max: list[list.length - 1],
          now: value,
          text: `${value.toFixed(1)}, ${spacingName(value)}`,
        }}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(e) =>
          step(e.nativeEvent.actionName === "increment" ? 1 : -1)
        }
      >
        <Tap
          onPress={() => step(-1)}
          style={[styles.stepBtn, idx === 0 && styles.stepBtnOff]}
          accessibilityLabel="Less space"
          testID="env-spacing-minus"
        >
          <Feather
            name="minus"
            size={20}
            color={idx === 0 ? "#B9B2A8" : M.orangeInk}
          />
        </Tap>
        <View style={{ flex: 1, alignItems: "center" }}>
          <Text style={styles.stepValue}>
            {value.toFixed(1)}
            <Text style={styles.stepX}>×</Text>
          </Text>
          <Text style={styles.stepName}>{spacingName(value)}</Text>
        </View>
        <Tap
          onPress={() => step(1)}
          style={[styles.stepBtn, idx === list.length - 1 && styles.stepBtnOff]}
          accessibilityLabel="More space"
          testID="env-spacing-plus"
        >
          <Feather
            name="plus"
            size={20}
            color={idx === list.length - 1 ? "#B9B2A8" : M.orangeInk}
          />
        </Tap>
      </View>
      <View style={styles.track} testID="env-line-spacing-chips">
        {list.map((n, i) => {
          const active = n === value;
          const filled = i <= idx;
          return (
            <Pressable
              key={n}
              onPress={() => onChange(n as LineSpacing)}
              style={styles.trackHit}
              testID={`spacing-chip-${n}`}
              accessibilityRole="button"
              accessibilityLabel={`${n.toFixed(1)} line spacing`}
              accessibilityState={{ selected: active }}
              hitSlop={{ top: 10, bottom: 10 }}
            >
              <View
                style={[
                  styles.trackBar,
                  { height: 8 + i * 2.2 },
                  filled && { backgroundColor: M.orangeLine },
                  active && { backgroundColor: M.orange },
                ]}
              />
            </Pressable>
          );
        })}
      </View>
      <View style={styles.trackLabels}>
        <Text style={styles.trackLabel}>0.5 tight</Text>
        <Text style={styles.trackLabel}>5.0 roomy</Text>
      </View>
    </Card>
  );
}

// ─── Page behaviour ─────────────────────────────────────────────────

function Toggle({
  value,
  onChange,
  testID,
  label,
}: {
  value: boolean;
  onChange: (v: boolean) => void;
  testID: string;
  label: string;
}) {
  return (
    <Switch
      value={value}
      onValueChange={(v) => {
        tick();
        onChange(v);
      }}
      trackColor={{ true: M.orange, false: "#D9D2C8" }}
      thumbColor={
        Platform.OS === "android" ? (value ? "#FFFFFF" : "#F4F1EC") : undefined
      }
      ios_backgroundColor="#D9D2C8"
      testID={testID}
      accessibilityLabel={label}
    />
  );
}

function PageCard() {
  const prefs = useWriterPrefs();
  return (
    <Card
      icon="file-text"
      title="Pages"
      hint="Used when you print or export to PDF or Word."
    >
      <SettingRow
        icon="type"
        label="Title on every page"
        desc={
          prefs.repeatTitle
            ? "The document title sits at the top of each page."
            : "The title shows once, on page one."
        }
      >
        <Toggle
          value={prefs.repeatTitle}
          onChange={prefs.setRepeatTitle}
          testID="env-repeat-title-toggle"
          label="Title on every page"
        />
      </SettingRow>
      <View style={styles.divider} />
      <SettingRow
        icon="hash"
        label="Page numbers"
        desc={
          prefs.pageNumbers
            ? `Shown ${PAGE_NUM_LOCATION_LABEL[prefs.pageNumLocation].toLowerCase()}. Tap a spot to move it.`
            : "Number each printed or exported page."
        }
      >
        <Toggle
          value={prefs.pageNumbers}
          onChange={prefs.setPageNumbers}
          testID="env-page-numbers-toggle"
          label="Page numbers"
        />
      </SettingRow>
      {prefs.pageNumbers ? (
        <Animated.View
          entering={FadeIn.duration(220)}
          exiting={FadeOut.duration(120)}
        >
          <NumberSpotPicker
            value={prefs.pageNumLocation}
            onChange={(l) => {
              tick();
              prefs.setPageNumLocation(l);
            }}
          />
        </Animated.View>
      ) : null}
      <View style={styles.divider} />
      <SettingRow
        icon="rotate-cw"
        label="Page rotation"
        desc="Turn single pages sideways in a document with the rotate commands."
      >
        <Toggle
          value={prefs.pageRotation}
          onChange={prefs.setPageRotation}
          testID="env-page-rotation-toggle"
          label="Page rotation"
        />
      </SettingRow>
    </Card>
  );
}

function SettingRow({
  icon,
  label,
  desc,
  children,
}: {
  icon: React.ComponentProps<typeof Feather>["name"];
  label: string;
  desc: string;
  children: ReactNode;
}) {
  return (
    <View style={styles.settingRow}>
      <Feather
        name={icon}
        size={16}
        color={M.lagoon}
        style={{ marginTop: 2 }}
      />
      <View style={{ flex: 1 }}>
        <Text style={styles.settingLabel}>{label}</Text>
        <Text style={styles.settingDesc}>{desc}</Text>
      </View>
      {children}
    </View>
  );
}

const TOP: PageNumLocation[] = ["topLeft", "topCenter", "topRight"];
const BOTTOM: PageNumLocation[] = ["bottomLeft", "bottomCenter", "bottomRight"];

function NumberSpotPicker({
  value,
  onChange,
}: {
  value: PageNumLocation;
  onChange: (l: PageNumLocation) => void;
}) {
  const spot = (loc: PageNumLocation) => {
    const active = loc === value;
    return (
      <Pressable
        key={loc}
        onPress={() => onChange(loc)}
        style={styles.spotHit}
        testID={`env-page-loc-${loc}`}
        accessibilityRole="radio"
        accessibilityState={{ selected: active }}
        accessibilityLabel={`Page number ${PAGE_NUM_LOCATION_LABEL[loc]}`}
        hitSlop={6}
      >
        <View style={[styles.spot, active && styles.spotActive]}>
          {active ? <Text style={styles.spotText}>1</Text> : null}
        </View>
      </Pressable>
    );
  };
  return (
    <View
      style={styles.spotWrap}
      testID="env-page-num-location-grid"
      accessibilityRole="radiogroup"
    >
      <View style={styles.spotPage}>
        <View style={styles.spotRow}>{TOP.map(spot)}</View>
        <View
          style={{
            flex: 1,
            justifyContent: "center",
            paddingHorizontal: 18,
            gap: 6,
          }}
        >
          {[0.9, 1, 0.75, 0.95, 0.6].map((w, i) => (
            <View key={i} style={[styles.spotLine, { width: `${w * 100}%` }]} />
          ))}
        </View>
        <View style={styles.spotRow}>{BOTTOM.map(spot)}</View>
      </View>
    </View>
  );
}

// ─── Styles ─────────────────────────────────────────────────────────

const shadow = Platform.select<ViewStyle>({
  ios: {
    shadowColor: "#5A3A22",
    shadowOpacity: 0.08,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
  },
  android: { elevation: 2 },
  default: { boxShadow: "0 6px 18px rgba(90,58,34,0.08)" } as ViewStyle,
});

const styles = StyleSheet.create({
  container: { flex: 1 },

  hero: { paddingTop: 14, paddingBottom: 14 },
  eyebrowRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 6,
  },
  stepDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: M.orange,
    alignItems: "center",
    justifyContent: "center",
  },
  stepDotText: { color: "#FFFFFF", fontSize: 11, fontWeight: "800" },
  eyebrow: {
    color: M.orangeDeep,
    fontSize: 11,
    letterSpacing: 2,
    fontWeight: "700",
  },
  title: { color: M.ink, fontSize: 28, fontWeight: "800", letterSpacing: -0.6 },
  subtitle: {
    color: M.muted,
    fontSize: 14,
    marginTop: 6,
    lineHeight: 20,
    maxWidth: 440,
  },

  wideRow: { flex: 1, flexDirection: "row", gap: 18 },
  wideLeft: { paddingBottom: 72 },

  previewStage: {
    borderRadius: 24,
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(0,0,0,0.06)",
  },
  previewInner: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 10,
  },
  pagesRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
  },
  previewCaption: {
    marginTop: 8,
    color: M.muted,
    fontSize: 11,
    fontWeight: "600",
    letterSpacing: 0.4,
  },
  miniPage: {
    flex: 1,
    backgroundColor: "#FFFFFF",
    overflow: "hidden",
    ...Platform.select<ViewStyle>({
      ios: {
        shadowColor: "#000",
        shadowOpacity: 0.12,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 4 },
      },
      android: { elevation: 3 },
      default: { boxShadow: "0 4px 12px rgba(0,0,0,0.12)" } as ViewStyle,
    }),
  },
  miniTint: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    opacity: 0.35,
  },
  pageNum: { position: "absolute", left: 0, right: 0, flexDirection: "row" },
  pageNumPill: {
    backgroundColor: M.orange,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3,
  },
  pageNumText: { color: "#FFFFFF", fontWeight: "800" },

  summaryRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 10 },
  summaryChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: M.lagoonTint,
  },
  summaryText: { color: M.lagoonInk, fontSize: 12, fontWeight: "600" },

  card: {
    backgroundColor: M.card,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: M.line,
    padding: 16,
    ...shadow,
  },
  cardHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 12,
  },
  cardIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: M.orangeTint,
    alignItems: "center",
    justifyContent: "center",
  },
  cardTitle: {
    color: M.ink,
    fontSize: 17,
    fontWeight: "700",
    letterSpacing: -0.2,
  },
  cardHint: { color: M.muted, fontSize: 13, marginTop: 1, lineHeight: 18 },

  swatchGrid: { flexDirection: "row", flexWrap: "wrap", margin: -5 },
  swatch: {
    borderRadius: 18,
    borderWidth: 2,
    borderColor: "transparent",
    padding: 5,
    backgroundColor: "rgba(255,255,255,0.6)",
  },
  swatchActive: { borderColor: M.orange, backgroundColor: M.orangeWash },
  swatchFill: {
    height: 74,
    borderRadius: 13,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(0,0,0,0.12)",
    alignItems: "center",
    justifyContent: "flex-end",
    overflow: "hidden",
  },
  swatchSheet: {
    width: "56%",
    height: "70%",
    backgroundColor: "rgba(255,255,255,0.9)",
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
    padding: 7,
    gap: 4,
  },
  swatchLine: {
    height: 3,
    borderRadius: 2,
    backgroundColor: "#D8D1C6",
    width: "100%",
  },
  swatchCheck: {
    position: "absolute",
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: M.orange,
    alignItems: "center",
    justifyContent: "center",
  },
  swatchLabel: {
    color: M.ink,
    fontSize: 13,
    fontWeight: "700",
    marginTop: 7,
    paddingHorizontal: 3,
  },
  swatchSub: {
    color: M.muted,
    fontSize: 11,
    marginTop: 1,
    paddingHorizontal: 3,
    marginBottom: 2,
  },

  stepperRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: M.orangeWash,
    borderRadius: 18,
    padding: 8,
  },
  stepBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: M.orangeLine,
  },
  stepBtnOff: { opacity: 0.6 },
  stepValue: {
    color: M.orangeInk,
    fontSize: 30,
    fontWeight: "800",
    letterSpacing: -0.5,
  },
  stepX: { fontSize: 20, fontWeight: "700" },
  stepName: { color: M.muted, fontSize: 12, fontWeight: "600", marginTop: -2 },
  track: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 5,
    marginTop: 14,
    height: 36,
    paddingHorizontal: 2,
  },
  trackHit: { flex: 1, height: 36, justifyContent: "flex-end" },
  trackBar: { borderRadius: 6, backgroundColor: "#E7E0D6" },
  trackLabels: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 6,
  },
  trackLabel: { color: M.muted, fontSize: 11, fontWeight: "600" },

  settingRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
    paddingVertical: 10,
  },
  settingLabel: { color: M.ink, fontSize: 15, fontWeight: "600" },
  settingDesc: { color: M.muted, fontSize: 13, marginTop: 2, lineHeight: 18 },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: M.line,
    marginLeft: 28,
  },

  spotWrap: { alignItems: "center", paddingTop: 4, paddingBottom: 12 },
  spotPage: {
    width: 170,
    height: 210,
    borderRadius: 14,
    backgroundColor: "#FFFFFF",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: M.line,
    paddingVertical: 6,
    ...shadow,
  },
  spotRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 4,
  },
  spotHit: {
    width: 48,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  spot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: "#C9C0B4",
    alignItems: "center",
    justifyContent: "center",
  },
  spotActive: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderStyle: "solid",
    borderColor: M.orange,
    backgroundColor: M.orange,
  },
  spotText: { color: "#FFFFFF", fontSize: 13, fontWeight: "800" },
  spotLine: { height: 4, borderRadius: 2, backgroundColor: "#E4DDD2" },

  footNote: {
    color: M.muted,
    fontSize: 12,
    lineHeight: 17,
    paddingHorizontal: 6,
    marginTop: 2,
  },
});
