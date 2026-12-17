// Writing tools for the editor's Aa panel: things that help a writer
// get words down, not just format them.
//
//   • Focus mode: every paragraph but the one you are in fades back
//     (window.__meeFocus in SURFACE_SCRIPT; nothing is saved).
//   • Word goal: a target for this document (kept per document on the
//     device) with a progress pill at the top of the page.
//   • Writing sprint: 10 / 15 / 25 minutes against the clock; the pill
//     counts down and shows the words written, and a note at the end
//     says how it went.
//   • At a glance: words, reading time and speaking time.
//
// useWritingTools owns the state; WritingToolsSection is the panel
// block; WritingPill floats at the top of the page.

import Feather from "@react-native-vector-icons/feather";
import * as Haptics from "expo-haptics";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  Modal,
  Platform,
  Pressable,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";

import { storage } from "@/src/utils/storage";
import { mee, tierStyles, useAccent } from "@/src/theme";

const INK = "#1F1B18";
const MUTED = "#6E6A62";
const LINE = "#EDE6DD";

const GOALS = [250, 500, 1000, 1500, 2000, 3000];
const SPRINTS = [10, 15, 25, 45];

type Sprint = { endsAt: number; minutes: number; startWords: number };

export type WritingTools = {
  focus: boolean;
  toggleFocus: () => void;
  goal: number | null;
  setGoal: (n: number | null) => void;
  sprint: Sprint | null;
  startSprint: (minutes: number) => void;
  stopSprint: () => void;
  words: number;
  now: number;
};

export function useWritingTools(opts: {
  docId: string;
  words: number;
  runScript: (js: string) => void;
}): WritingTools {
  const { docId, words, runScript } = opts;
  const [focus, setFocus] = useState(false);
  const [goal, setGoalState] = useState<number | null>(null);
  const [sprint, setSprint] = useState<Sprint | null>(null);
  const [now, setNow] = useState(Date.now());
  const wordsRef = useRef(words);
  wordsRef.current = words;
  const goalKey = `editor.goal.${docId}`;

  useEffect(() => {
    let alive = true;
    void storage.getItem<number>(goalKey, 0).then((v) => {
      if (alive) setGoalState(v && v > 0 ? Number(v) : null);
    });
    void storage.getItem<boolean>("editor.focus_mode", false).then((v) => {
      if (alive && v) setFocus(true);
    });
    return () => {
      alive = false;
    };
  }, [goalKey]);

  // Keep the page in step (also after the editor reloads its content).
  useEffect(() => {
    const js = `window.__meeFocus && window.__meeFocus(${focus ? "true" : "false"}); true;`;
    runScript(js);
    const t = setTimeout(() => runScript(js), 900);
    return () => clearTimeout(t);
  }, [focus, runScript]);

  const toggleFocus = useCallback(() => {
    setFocus((f) => {
      void storage.setItem("editor.focus_mode", !f);
      return !f;
    });
    if (Platform.OS !== "web") Haptics.selectionAsync().catch(() => {});
  }, []);

  const setGoal = useCallback(
    (n: number | null) => {
      setGoalState(n);
      void storage.setItem(goalKey, n ?? 0);
    },
    [goalKey],
  );

  // A goal reached gets one small celebration per session.
  const celebrated = useRef(false);
  useEffect(() => {
    if (!goal || celebrated.current) return;
    if (words >= goal) {
      celebrated.current = true;
      if (Platform.OS !== "web")
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }
  }, [words, goal]);

  const finishSprint = useCallback((s: Sprint) => {
    const wrote = Math.max(0, wordsRef.current - s.startWords);
    const perMin = Math.round(wrote / s.minutes);
    if (Platform.OS !== "web")
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    Alert.alert(
      "Sprint done",
      wrote > 0
        ? `You wrote ${wrote} word${wrote === 1 ? "" : "s"} in ${s.minutes} minutes (about ${perMin} a minute).`
        : `${s.minutes} minutes are up. Every sprint counts, even a thinking one.`,
    );
  }, []);

  // Tick once a second while a sprint runs.
  useEffect(() => {
    if (!sprint) return;
    const t = setInterval(() => {
      const n = Date.now();
      setNow(n);
      if (n >= sprint.endsAt) {
        setSprint(null);
        finishSprint(sprint);
      }
    }, 1000);
    return () => clearInterval(t);
  }, [sprint, finishSprint]);

  const startSprint = useCallback((minutes: number) => {
    const n = Date.now();
    setNow(n);
    setSprint({ endsAt: n + minutes * 60_000, minutes, startWords: wordsRef.current });
    if (Platform.OS !== "web") Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
  }, []);
  const stopSprint = useCallback(() => setSprint(null), []);

  return { focus, toggleFocus, goal, setGoal, sprint, startSprint, stopSprint, words, now };
}

function mmss(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function readMinutes(words: number, perMin: number) {
  if (words === 0) return "0 min";
  const m = words / perMin;
  return m < 1 ? "< 1 min" : `${Math.round(m)} min`;
}

/** The "Writing" block of the Aa panel. */
export function WritingToolsSection({ tools }: { tools: WritingTools }) {
  useAccent();
  const [sheet, setSheet] = useState<"goal" | "sprint" | null>(null);
  const [custom, setCustom] = useState("");
  const { focus, toggleFocus, goal, setGoal, sprint, startSprint, stopSprint, words, now } = tools;
  const pct = goal ? Math.min(1, words / goal) : 0;

  return (
    <View>
      <View style={s.row}>
        <View style={s.rowIcon}>
          <Feather name="crosshair" size={14} color={mee.orange} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.rowLabel}>Focus mode</Text>
          <Text style={s.rowValue} numberOfLines={1}>
            Fade the rest of the page
          </Text>
        </View>
        <Switch
          value={focus}
          onValueChange={toggleFocus}
          trackColor={{ true: mee.orange, false: "#D9D3CA" }}
          thumbColor="#FFFFFF"
          ios_backgroundColor="#D9D3CA"
          style={{ transform: [{ scale: 0.8 }] }}
          testID="writing-focus-toggle"
        />
      </View>

      <TouchableOpacity style={s.row} onPress={() => setSheet("goal")} testID="writing-goal-open">
        <View style={s.rowIcon}>
          <Feather name="target" size={14} color={mee.orange} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.rowLabel}>Word goal</Text>
          <Text style={s.rowValue} numberOfLines={1}>
            {goal ? `${words.toLocaleString()} / ${goal.toLocaleString()}` : "Set a target"}
          </Text>
          {goal ? (
            <View style={s.bar}>
              <View style={[s.barFill, { width: `${Math.round(pct * 100)}%` }]} />
            </View>
          ) : null}
        </View>
        <Feather name="chevron-right" size={15} color={MUTED} />
      </TouchableOpacity>

      <TouchableOpacity
        style={s.row}
        onPress={() => (sprint ? stopSprint() : setSheet("sprint"))}
        testID="writing-sprint-open"
      >
        <View style={s.rowIcon}>
          <Feather name={sprint ? "pause-circle" : "clock"} size={14} color={mee.orange} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.rowLabel}>Writing sprint</Text>
          <Text style={s.rowValue} numberOfLines={1}>
            {sprint
              ? `${mmss(sprint.endsAt - now)} left · +${Math.max(0, words - sprint.startWords)} · tap to stop`
              : "Beat the clock"}
          </Text>
        </View>
        {!sprint ? <Feather name="chevron-right" size={15} color={MUTED} /> : null}
      </TouchableOpacity>

      <View style={s.stats}>
        <Text style={s.statsText}>
          {words.toLocaleString()} words · {readMinutes(words, 230)} read · {readMinutes(words, 140)} aloud
        </Text>
      </View>

      <Modal visible={sheet !== null} transparent animationType="fade" onRequestClose={() => setSheet(null)}>
        <Pressable style={s.backdrop} onPress={() => setSheet(null)}>
          <Pressable style={s.card} onPress={() => {}}>
            <View style={s.cardHead}>
              <Text style={s.cardTitle}>{sheet === "goal" ? "Word goal" : "Writing sprint"}</Text>
              <TouchableOpacity onPress={() => setSheet(null)} hitSlop={10}>
                <Feather name="x" size={18} color={INK} />
              </TouchableOpacity>
            </View>
            <Text style={s.cardHint}>
              {sheet === "goal"
                ? "A target for this document. The bar at the top of the page fills as you write."
                : "Pick a time and just write. No editing, no stopping. You will see your words when the time is up."}
            </Text>
            <View style={s.chips}>
              {(sheet === "goal" ? GOALS : SPRINTS).map((n) => {
                const on = sheet === "goal" && goal === n;
                return (
                  <TouchableOpacity
                    key={n}
                    style={[s.chip, on && s.chipOn]}
                    onPress={() => {
                      if (sheet === "goal") setGoal(on ? null : n);
                      else startSprint(n);
                      setSheet(null);
                    }}
                    testID={`writing-${sheet}-${n}`}
                  >
                    <Text style={[s.chipText, on && s.chipTextOn]}>
                      {sheet === "goal" ? n.toLocaleString() : `${n} min`}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            {sheet === "goal" ? (
              <View style={s.customRow}>
                <TextInput
                  value={custom}
                  onChangeText={(t) => setCustom(t.replace(/[^0-9]/g, "").slice(0, 6))}
                  placeholder="Your own number"
                  placeholderTextColor={MUTED}
                  keyboardType="number-pad"
                  returnKeyType="done"
                  style={s.input}
                  onSubmitEditing={() => {
                    const n = Number(custom);
                    if (n > 0) {
                      setGoal(n);
                      setSheet(null);
                    }
                  }}
                />
                <TouchableOpacity
                  style={[s.setBtn, !(Number(custom) > 0) && { opacity: 0.4 }]}
                  disabled={!(Number(custom) > 0)}
                  onPress={() => {
                    setGoal(Number(custom));
                    setSheet(null);
                  }}
                >
                  <Text style={s.setBtnText}>Set</Text>
                </TouchableOpacity>
              </View>
            ) : null}
            {sheet === "goal" && goal ? (
              <TouchableOpacity
                style={s.clear}
                onPress={() => {
                  setGoal(null);
                  setSheet(null);
                }}
              >
                <Feather name="x-circle" size={13} color={mee.orange} />
                <Text style={s.clearText}>Remove goal</Text>
              </TouchableOpacity>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

/** Small progress pill at the top of the page (goal and/or sprint). */
export function WritingPill({ tools, top = 8 }: { tools: WritingTools; top?: number }) {
  useAccent();
  const { goal, sprint, words, now } = tools;
  if (!goal && !sprint) return null;
  const pct = goal ? Math.min(1, words / goal) : 0;
  const done = goal ? words >= goal : false;
  return (
    <Animated.View
      entering={FadeIn.duration(200)}
      exiting={FadeOut.duration(160)}
      pointerEvents="none"
      style={[s.pill, { top }]}
    >
      {sprint ? (
        <View style={s.pillPart}>
          <Feather name="clock" size={11} color={mee.orangeInk} />
          <Text style={s.pillText}>
            {mmss(sprint.endsAt - now)} · +{Math.max(0, words - sprint.startWords)}
          </Text>
        </View>
      ) : null}
      {goal ? (
        <View style={s.pillPart}>
          <Feather name={done ? "check-circle" : "target"} size={11} color={mee.orangeInk} />
          <Text style={s.pillText}>
            {done ? "Goal reached" : `${words.toLocaleString()} / ${goal.toLocaleString()}`}
          </Text>
          <View style={s.pillBar}>
            <View style={[s.pillFill, { width: `${Math.round(pct * 100)}%` }]} />
          </View>
        </View>
      ) : null}
    </Animated.View>
  );
}

const s = tierStyles(() => ({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: "#F6F2EC",
    marginBottom: 6,
    minHeight: 48,
  },
  rowIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: mee.orangeTint,
    alignItems: "center",
    justifyContent: "center",
  },
  rowLabel: { color: MUTED, fontSize: 10, fontWeight: "700", letterSpacing: 0.3, textTransform: "uppercase" },
  rowValue: { color: INK, fontSize: 12.5, fontWeight: "600", marginTop: 1 },
  bar: { height: 4, borderRadius: 2, backgroundColor: LINE, marginTop: 5, overflow: "hidden" },
  barFill: { height: 4, borderRadius: 2, backgroundColor: mee.orange },
  stats: { paddingHorizontal: 4, paddingTop: 2, paddingBottom: 2 },
  statsText: { color: MUTED, fontSize: 11, lineHeight: 15 },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.35)", justifyContent: "center", alignItems: "center", padding: 24 },
  card: {
    width: "100%",
    maxWidth: 360,
    backgroundColor: "#FFFDF9",
    borderRadius: 20,
    padding: 18,
    shadowColor: "#2B1A10",
    shadowOpacity: 0.2,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
  cardHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  cardTitle: { color: INK, fontSize: 17, fontWeight: "800" },
  cardHint: { color: MUTED, fontSize: 13, lineHeight: 19, marginTop: 6, marginBottom: 14 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    minWidth: 72,
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: "#F6F2EC",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: "transparent",
  },
  chipOn: { backgroundColor: mee.orangeTint, borderColor: mee.orange },
  chipText: { color: INK, fontSize: 14, fontWeight: "700" },
  chipTextOn: { color: mee.orangeInk },
  customRow: { flexDirection: "row", gap: 8, marginTop: 12 },
  input: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: "#F6F2EC",
    paddingHorizontal: 12,
    color: INK,
    fontSize: 15,
  },
  setBtn: { minHeight: 44, paddingHorizontal: 18, borderRadius: 12, backgroundColor: mee.orange, justifyContent: "center" },
  setBtnText: { color: "#FFFFFF", fontWeight: "800", fontSize: 14 },
  clear: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 14, alignSelf: "flex-start" },
  clearText: { color: mee.orange, fontWeight: "700", fontSize: 13 },
  pill: {
    position: "absolute",
    alignSelf: "center",
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: "rgba(255,253,249,0.96)",
    borderWidth: 1,
    borderColor: mee.orangeLine,
    shadowColor: "#2B1A10",
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
    zIndex: 15,
  },
  pillPart: { flexDirection: "row", alignItems: "center", gap: 5 },
  pillText: { color: mee.orangeInk, fontSize: 11.5, fontWeight: "800", fontVariant: ["tabular-nums"] },
  pillBar: { width: 44, height: 4, borderRadius: 2, backgroundColor: LINE, overflow: "hidden" },
  pillFill: { height: 4, borderRadius: 2, backgroundColor: mee.orange },
}));
