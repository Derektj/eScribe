// "How MEE works": a short guide that teaches getting around the app.
//
// Five small cards, each with a drawn picture of the thing it explains
// (the MEE logo menu, the numbered steps, the Start writing bar, the
// editor's Aa button, the version colours). Enough to find your way, no
// more: everything else the app explains where it happens.
//
// Shown once on first visit to Drive (GUIDE_SEEN_KEY), and any time from
// the "?" on Drive and the Guide tile on the Start page. Uses the active
// version's colour.

import Feather from "@react-native-vector-icons/feather";
import { router } from "expo-router";
import { useState } from "react";
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import Animated, { FadeIn, FadeInDown } from "react-native-reanimated";
import * as Haptics from "expo-haptics";

import RetroCarIcon from "@/src/components/retro-car-icon";
import { mee, TIER_ACCENTS, useAccent } from "@/src/theme";

export const GUIDE_SEEN_KEY = "guide.seen.v1";

const INK = "#1F1B18";
const MUTED = "#5B534C";
const PAPER = "#FBF8F4";

// The usual order through the app. Same numbers as the MEE menu badges
// and the page eyebrows. Drive (n 0) is "Start here", not a numbered step.
export const STEPS: { n: number; icon: string; label: string; line: string }[] = [
  { n: 1, icon: "file-text", label: "Documents", line: "Your writing, and Import." },
  { n: 2, icon: "layers", label: "Environment", line: "The backdrop and light you write in." },
  { n: 3, icon: "type", label: "Fonts", line: "Your font, text size and page size." },
  { n: 4, icon: "bookmark", label: "Covers", line: "A front page for your work." },
  { n: 0, icon: "car", label: "Drive", line: "Start here: pick a template and write." },
];

type Card = { key: string; title: string; body: string; art: () => React.ReactNode };

function tap() {
  if (Platform.OS === "web") return;
  void Haptics.selectionAsync().catch(() => {});
}

export function AppGuide({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const a = useAccent();
  const { width, height } = useWindowDimensions();
  const short = height < 520; // phone on its side
  const [i, setI] = useState(0);

  const cards: Card[] = [
    {
      key: "menu",
      title: "The MEE logo is your menu",
      body: "Tap the MEE logo at the bottom and it opens into every section. Tap one to go there, or × to fold it away.",
      art: () => <MenuArt />,
    },
    {
      key: "steps",
      title: "Follow the numbers",
      body: "Drive is where you start. The numbers 1 to 4 show the usual order for the rest. Every step is optional.",
      art: () => <StepsArt />,
    },
    {
      key: "drive",
      title: "Start writing from Drive",
      body: "Pick a template (Freestyle is a blank page), then tap Start writing. The dark bar always says what you'll get.",
      art: () => <DockArt />,
    },
    {
      key: "editor",
      title: "In the editor",
      body: "Tap Aa for fonts, cover, paper and writing tools. Your work saves as you type. Swipe from the left edge to go back.",
      art: () => <EditorArt />,
    },
    {
      key: "colour",
      title: "Your version, your colour",
      body: "MEE wears the colour of the version you're using. Tap ? on Drive or Guide on the Start page to see this again.",
      art: () => <ColourArt active={a.tier} />,
    },
  ];

  const last = i === cards.length - 1;
  const c = cards[i];
  const finish = () => {
    onClose();
    setTimeout(() => setI(0), 400); // a replay starts at the beginning
  };
  const cardW = Math.min(width - 32, short ? 640 : 420);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      supportedOrientations={["portrait", "landscape"]}
      onRequestClose={finish}
    >
      <View style={s.backdrop}>
        <Animated.View
          key={c.key}
          entering={FadeInDown.duration(240)}
          style={[s.card, { width: cardW }, short && s.cardWide]}
          testID="app-guide"
          accessibilityViewIsModal
        >
          <View
            style={[
              s.art,
              { backgroundColor: a.orangeWash, borderColor: a.orangeLine },
              short && s.artWide,
            ]}
          >
            <Text style={[s.count, { color: a.orangeInk }]}>
              {i + 1} / {cards.length}
            </Text>
            {c.art()}
          </View>
          <View style={[s.body, short && s.bodyWide]}>
            <ScrollView bounces={false} contentContainerStyle={{ flexGrow: 1 }}>
              <Text style={s.title} accessibilityRole="header">
                {c.title}
              </Text>
              <Text style={s.text}>{c.body}</Text>
              {last ? (
                <Pressable
                  onPress={() => {
                    finish();
                    setTimeout(() => router.push("/docs" as never), 350);
                  }}
                  accessibilityRole="link"
                  style={s.manual}
                  testID="app-guide-manual"
                >
                  <Feather name="book-open" size={13} color={a.orangeInk} />
                  <Text style={[s.manualText, { color: a.orangeInk }]}>
                    Full user manual
                  </Text>
                </Pressable>
              ) : null}
            </ScrollView>
            <View style={s.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              {cards.map((k, n) => (
                <View
                  key={k.key}
                  style={[
                    s.dot,
                    n === i
                      ? { width: 20, backgroundColor: a.orange }
                      : { backgroundColor: n < i ? a.orangeSoft : "#E5E0D8" },
                  ]}
                />
              ))}
            </View>
            <View style={s.btns}>
              {last ? (
                <View style={{ flex: 1 }} />
              ) : (
                <Pressable onPress={finish} style={s.skip} testID="app-guide-skip" hitSlop={8}>
                  <Text style={s.skipText}>Skip</Text>
                </Pressable>
              )}
              {i > 0 ? (
                <Pressable
                  onPress={() => {
                    tap();
                    setI(i - 1);
                  }}
                  style={s.back}
                  accessibilityRole="button"
                  accessibilityLabel="Back"
                  testID="app-guide-back"
                >
                  <Feather name="arrow-left" size={17} color={INK} />
                </Pressable>
              ) : null}
              <Pressable
                onPress={() => {
                  tap();
                  if (last) finish();
                  else setI(i + 1);
                }}
                style={({ pressed }) => [
                  s.next,
                  { backgroundColor: a.orange },
                  pressed && { transform: [{ scale: 0.96 }] },
                ]}
                accessibilityRole="button"
                testID="app-guide-next"
              >
                <Text style={s.nextText}>{last ? "Got it" : "Next"}</Text>
                <Feather name={last ? "check" : "arrow-right"} size={16} color="#FFFFFF" />
              </Pressable>
            </View>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

// ─── Pictures ────────────────────────────────────────────────────────────

/** The bottom bar spread open: numbered icons around the × key. */
function MenuArt() {
  const items = STEPS.slice(0, 3);
  const right = [STEPS[3], STEPS[4]];
  return (
    <Animated.View entering={FadeIn.duration(400)} style={art.menuBar}>
      {items.map((st) => (
        <MiniIcon key={st.n} step={st} />
      ))}
      <View style={[art.knob, { backgroundColor: INK }]}>
        <Feather name="x" size={18} color={PAPER} />
      </View>
      {right.map((st) => (
        <MiniIcon key={st.n} step={st} on={st.n === 0} />
      ))}
      <View style={art.iconCol}>
        <View style={art.iconPill}>
          <Feather name="settings" size={16} color={MUTED} />
        </View>
        <Text style={art.iconLabel}>Settings</Text>
      </View>
    </Animated.View>
  );
}

function MiniIcon({ step, on }: { step: (typeof STEPS)[number]; on?: boolean }) {
  return (
    <View style={art.iconCol}>
      <View style={[art.iconPill, on && { backgroundColor: mee.orangeTint }]}>
        {step.icon === "car" ? (
          <RetroCarIcon size={17} color={on ? mee.orange : MUTED} />
        ) : (
          <Feather name={step.icon as never} size={16} color={on ? mee.orange : MUTED} />
        )}
        {step.n > 0 ? <StepBadge n={step.n} on={on} /> : null}
      </View>
      <Text style={[art.iconLabel, on && { color: mee.orange, fontWeight: "800" }]} numberOfLines={1}>
        {step.label}
      </Text>
    </View>
  );
}

export function StepBadge({ n, on, size = 16 }: { n: number; on?: boolean; size?: number }) {
  return (
    <View
      style={[
        art.badge,
        { width: size, height: size, borderRadius: size / 2 },
        on
          ? { backgroundColor: mee.orange, borderColor: "#FFFFFF" }
          : { backgroundColor: "#FFFFFF", borderColor: mee.orange },
      ]}
    >
      <Text style={[art.badgeText, { color: on ? "#FFFFFF" : mee.orange, fontSize: size * 0.58 }]}>
        {n}
      </Text>
    </View>
  );
}

/** The five steps as a numbered trail. */
function StepsArt() {
  return (
    <View style={art.steps}>
      {[STEPS[4], ...STEPS.slice(0, 4)].map((st, k) => (
        <Animated.View
          key={st.n}
          entering={FadeInDown.delay(60 * k).duration(260)}
          style={art.stepRow}
        >
          <View style={[art.stepNum, { backgroundColor: st.n ? mee.orange : INK }]}>
            {st.n ? (
              <Text style={art.stepNumText}>{st.n}</Text>
            ) : (
              <Feather name="play" size={11} color="#FFFFFF" style={{ marginLeft: 1 }} />
            )}
          </View>
          <Text style={art.stepLabel}>{st.label}</Text>
          <Text style={art.stepLine} numberOfLines={1}>
            {st.line}
          </Text>
        </Animated.View>
      ))}
    </View>
  );
}

/** Drive's dark "Start writing" bar. */
function DockArt() {
  return (
    <View style={{ width: "100%", alignItems: "center", gap: 10 }}>
      <View style={art.tplRow}>
        {["Freestyle", "Letter", "Essay"].map((t, k) => (
          <View
            key={t}
            style={[art.tpl, k === 0 && { borderColor: mee.orange, borderWidth: 2 }]}
          >
            <View style={art.tplLines}>
              <View style={[art.tplLine, { width: "70%" }]} />
              <View style={art.tplLine} />
              <View style={[art.tplLine, { width: "55%" }]} />
            </View>
            <Text style={art.tplName}>{t}</Text>
            {k === 0 ? (
              <View style={[art.tick, { backgroundColor: mee.orange }]}>
                <Feather name="check" size={10} color="#FFFFFF" />
              </View>
            ) : null}
          </View>
        ))}
      </View>
      <View style={art.dock}>
        <View style={{ flex: 1 }}>
          <Text style={art.dockSmall}>Freestyle · Letter page</Text>
          <Text style={art.dockBig}>Start writing</Text>
        </View>
        <View style={[art.play, { backgroundColor: mee.orange }]}>
          <Feather name="play" size={15} color="#FFFFFF" />
        </View>
      </View>
    </View>
  );
}

/** Editor top bar with the Aa button picked out, and the swipe-back edge. */
function EditorArt() {
  return (
    <View style={art.editor}>
      <View style={art.edBar}>
        <Feather name="chevron-left" size={16} color={MUTED} />
        <Text style={art.edTitle}>My story</Text>
        <View style={[art.aa, { borderColor: mee.orange, backgroundColor: mee.orangeTint }]}>
          <Text style={[art.aaText, { color: mee.orangeInk }]}>Aa</Text>
        </View>
      </View>
      <View style={art.edPage}>
        <View style={[art.edEdge, { backgroundColor: mee.orangeSoft }]} />
        <View style={{ flex: 1, gap: 6 }}>
          <View style={[art.tplLine, { width: "60%", height: 6, backgroundColor: "#CFC8BE" }]} />
          <View style={art.tplLine} />
          <View style={art.tplLine} />
          <View style={[art.tplLine, { width: "80%" }]} />
        </View>
        <View style={art.saved}>
          <Feather name="check-circle" size={10} color="#3E6649" />
          <Text style={art.savedText}>Saved</Text>
        </View>
      </View>
    </View>
  );
}

/** The four version colours, with the active one raised. */
function ColourArt({ active }: { active: string }) {
  const tiers: { key: keyof typeof TIER_ACCENTS; label: string }[] = [
    { key: "blueprint", label: "Blueprint" },
    { key: "author", label: "Author" },
    { key: "studio", label: "Studio" },
    { key: "carpet", label: "Carpet" },
  ];
  return (
    <View style={art.swatches}>
      {tiers.map((t) => {
        const on = t.key === active;
        return (
          <View key={t.key} style={art.swatchCol}>
            <View
              style={[
                art.swatch,
                { backgroundColor: TIER_ACCENTS[t.key].orange },
                on && art.swatchOn,
              ]}
            >
              {on ? <Feather name="check" size={16} color="#FFFFFF" /> : null}
            </View>
            <Text style={[art.swatchLabel, on && { color: INK, fontWeight: "800" }]}>
              {t.label}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────

const s = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(20,16,12,0.55)",
    alignItems: "center",
    justifyContent: "center",
    padding: 16,
  },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 26,
    overflow: "hidden",
    maxHeight: "92%",
    shadowColor: "#000",
    shadowOpacity: 0.22,
    shadowRadius: 30,
    shadowOffset: { width: 0, height: 14 },
    elevation: 12,
  },
  cardWide: { flexDirection: "row" },
  art: {
    height: 196,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
    borderBottomWidth: 1,
  },
  artWide: { height: "auto", width: "48%", borderBottomWidth: 0, borderRightWidth: 1 },
  count: {
    position: "absolute",
    top: 12,
    left: 16,
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 0.4,
  },
  body: { padding: 20, paddingTop: 18, gap: 12 },
  bodyWide: { flex: 1, paddingVertical: 14 },
  title: { color: INK, fontSize: 21, fontWeight: "800", letterSpacing: -0.3, marginBottom: 6 },
  text: { color: "#3A3530", fontSize: 15.5, lineHeight: 22 },
  manual: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 12, minHeight: 32 },
  manualText: { fontSize: 13.5, fontWeight: "700", textDecorationLine: "underline" },
  dots: { flexDirection: "row", gap: 5, alignItems: "center" },
  dot: { width: 7, height: 7, borderRadius: 4 },
  btns: { flexDirection: "row", alignItems: "center", gap: 10 },
  skip: { flex: 1, minHeight: 44, justifyContent: "center" },
  skipText: { color: MUTED, fontSize: 15, fontWeight: "700" },
  back: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: "#E5E0D8",
    alignItems: "center",
    justifyContent: "center",
  },
  next: {
    height: 48,
    borderRadius: 24,
    paddingHorizontal: 22,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  nextText: { color: "#FFFFFF", fontSize: 15.5, fontWeight: "800" },
});

const art = StyleSheet.create({
  menuBar: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#FFFFFF",
    borderRadius: 22,
    paddingVertical: 10,
    paddingHorizontal: 6,
    gap: 2,
    shadowColor: "#000",
    shadowOpacity: 0.08,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  iconCol: { alignItems: "center", width: 46, gap: 3 },
  iconPill: {
    width: 38,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  iconLabel: { fontSize: 8, color: MUTED, fontWeight: "600" },
  knob: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    marginHorizontal: 2,
  },
  badge: {
    position: "absolute",
    top: -5,
    right: -1,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: { fontWeight: "900" },
  steps: { gap: 6, width: "100%", paddingTop: 16 },
  stepRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  stepNum: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  stepNumText: { color: "#FFFFFF", fontSize: 12, fontWeight: "900" },
  stepLabel: { color: INK, fontSize: 13, fontWeight: "800", width: 86 },
  stepLine: { color: MUTED, fontSize: 11.5, flex: 1 },
  tplRow: { flexDirection: "row", gap: 10 },
  tpl: {
    width: 70,
    height: 84,
    borderRadius: 12,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E5E0D8",
    padding: 8,
    justifyContent: "space-between",
  },
  tplLines: { gap: 4 },
  tplLine: { height: 4, borderRadius: 2, backgroundColor: "#E5E0D8", width: "100%" },
  tplName: { fontSize: 9.5, fontWeight: "700", color: INK },
  tick: {
    position: "absolute",
    top: -6,
    right: -6,
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  dock: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: INK,
    borderRadius: 18,
    paddingVertical: 9,
    paddingLeft: 16,
    paddingRight: 9,
    width: 250,
  },
  dockSmall: { color: "#CFC8BE", fontSize: 10 },
  dockBig: { color: "#FFFFFF", fontSize: 15, fontWeight: "800" },
  play: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  editor: {
    width: 250,
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#E5E0D8",
  },
  edBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: "#EFEAE3",
  },
  edTitle: { flex: 1, fontSize: 12, fontWeight: "700", color: INK },
  aa: { borderWidth: 1.5, borderRadius: 9, paddingHorizontal: 8, paddingVertical: 2 },
  aaText: { fontSize: 13, fontWeight: "900" },
  edPage: { flexDirection: "row", padding: 12, paddingLeft: 0, gap: 12, height: 96 },
  edEdge: { width: 4, borderTopRightRadius: 3, borderBottomRightRadius: 3, opacity: 0.8 },
  saved: {
    position: "absolute",
    right: 10,
    bottom: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
  },
  savedText: { fontSize: 9.5, color: "#3E6649", fontWeight: "700" },
  swatches: { flexDirection: "row", gap: 14, alignItems: "flex-end" },
  swatchCol: { alignItems: "center", gap: 6 },
  swatch: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 3,
    borderColor: "#FFFFFF",
  },
  swatchOn: {
    width: 58,
    height: 58,
    borderRadius: 29,
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  swatchLabel: { fontSize: 11, color: MUTED, fontWeight: "600" },
});
