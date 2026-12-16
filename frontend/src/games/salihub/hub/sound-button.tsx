// SaliHub sound button and its panel.
// -----------------------------------------------------------------
// The button is a round chip with a tiny live equaliser: three bars
// that breathe slowly while sound is on and settle to dots when it is
// off, so the state reads at a glance without a crossed-out speaker.
//
// Tapping it opens a small panel anchored under the button with two
// switches: the SaliHub page's music, and all SaliHub sound. Changes
// apply instantly (music fades rather than cuts) and are remembered.
// The same button sits on the missions list, in that game's colours.

import Feather from "@react-native-vector-icons/feather";
import React, { useEffect, useRef, useState } from "react";
import {
  Animated,
  Easing,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";

import { feel } from "@/src/games/salihub/feel";
import { font, hub, softShadow } from "@/src/games/salihub/hub/theme";
import { setSoundPrefs, useSoundPrefs } from "@/src/games/salihub/sound-prefs";

const ORIENTATIONS = ["portrait", "landscape", "landscape-left", "landscape-right"] as const;

export type SoundTone = {
  face: string;
  line: string;
  ink: string;
  /** Panel colours. */
  card: string;
  text: string;
  sub: string;
  accent: string;
  track: string;
};

export const CREAM_TONE: SoundTone = {
  face: hub.card,
  line: hub.line,
  ink: hub.ink,
  card: "#FFFDF9",
  text: hub.ink,
  sub: hub.inkMuted,
  accent: hub.brand,
  track: "#E6D6C6",
};

/** Three bars; breathing when on, resting dots when off. */
function Equaliser({ on, color }: { on: boolean; color: string }) {
  const [p] = useState(() => [0, 1, 2].map(() => new Animated.Value(0)));
  const [lvl] = useState(() => new Animated.Value(on ? 1 : 0));
  useEffect(() => {
    Animated.timing(lvl, {
      toValue: on ? 1 : 0,
      duration: 320,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [on, lvl]);
  useEffect(() => {
    if (!on) return undefined;
    const loops = p.map((v, i) =>
      Animated.loop(
        Animated.sequence([
          Animated.timing(v, { toValue: 1, duration: 620 + i * 170, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          Animated.timing(v, { toValue: 0, duration: 620 + i * 170, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        ]),
      ),
    );
    loops.forEach((l, i) => setTimeout(() => l.start(), i * 140));
    return () => loops.forEach((l) => l.stop());
  }, [on, p]);
  const base = [0.55, 1, 0.75];
  return (
    <View style={s.eq}>
      {p.map((v, i) => {
        const live = v.interpolate({ inputRange: [0, 1], outputRange: [base[i] * 0.6, base[i]] });
        const scaleY = Animated.add(Animated.multiply(lvl, live), Animated.multiply(Animated.subtract(1, lvl), 0.22));
        return <Animated.View key={i} style={[s.bar, { backgroundColor: color, transform: [{ scaleY }] }]} />;
      })}
    </View>
  );
}

function Switch({ on, disabled, onToggle, tone, testID }: { on: boolean; disabled?: boolean; onToggle: () => void; tone: SoundTone; testID?: string }) {
  const [x] = useState(() => new Animated.Value(on ? 1 : 0));
  useEffect(() => {
    Animated.spring(x, { toValue: on ? 1 : 0, useNativeDriver: false, speed: 18, bounciness: 6 }).start();
  }, [on, x]);
  const bg = x.interpolate({ inputRange: [0, 1], outputRange: [tone.track, tone.accent] });
  const tx = x.interpolate({ inputRange: [0, 1], outputRange: [2, 22] });
  return (
    <Pressable
      onPress={onToggle}
      disabled={disabled}
      hitSlop={10}
      testID={testID}
      accessibilityRole="switch"
      accessibilityState={{ checked: on, disabled }}
      style={{ opacity: disabled ? 0.4 : 1 }}
    >
      <Animated.View style={[s.track, { backgroundColor: bg }]}>
        <Animated.View style={[s.knob, { transform: [{ translateX: tx }] }]} />
      </Animated.View>
    </Pressable>
  );
}

export function SoundButton({
  tone = CREAM_TONE,
  testID = "salihub-sound",
  game,
}: {
  tone?: SoundTone;
  testID?: string;
  /** On a game's missions list: the first switch is that game's music. */
  game?: string;
}) {
  const prefs = useSoundPrefs();
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<{ x: number; y: number; w: number } | null>(null);
  const ref = useRef<React.ComponentRef<typeof View>>(null);
  const { width: W } = useWindowDimensions();
  const [pop] = useState(() => new Animated.Value(0));
  const playing = prefs.all;

  const show = () => {
    feel("select");
    ref.current?.measureInWindow((x, y, w, h) => {
      setAt({ x, y: y + h + 8, w });
      setOpen(true);
      pop.setValue(0);
      Animated.spring(pop, { toValue: 1, useNativeDriver: true, speed: 16, bounciness: 7 }).start();
    });
  };
  const hide = () => {
    Animated.timing(pop, { toValue: 0, duration: 160, useNativeDriver: true }).start(() => setOpen(false));
  };

  const cardW = Math.min(300, W - 24);
  const left = at ? Math.max(12, Math.min(W - cardW - 12, at.x + at.w - cardW)) : 12;

  return (
    <>
      <Pressable
        ref={ref}
        onPress={show}
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={playing ? "Sound on. Open sound settings" : "Sound off. Open sound settings"}
        style={({ pressed }) => [s.btn, { backgroundColor: tone.face, borderColor: tone.line }, pressed && { transform: [{ scale: 0.94 }] }]}
      >
        <Equaliser on={playing} color={tone.ink} />
      </Pressable>
      <Modal visible={open} transparent animationType="none" onRequestClose={hide} supportedOrientations={[...ORIENTATIONS]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={hide} testID={`${testID}-scrim`} />
        <Animated.View
          style={[
            s.card,
            {
              width: cardW,
              left,
              top: at?.y ?? 80,
              backgroundColor: tone.card,
              opacity: pop,
              transform: [
                { translateY: pop.interpolate({ inputRange: [0, 1], outputRange: [-8, 0] }) },
                { scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) },
              ],
            },
          ]}
          testID={`${testID}-panel`}
        >
          <Text style={[s.title, { color: tone.text }]}>Sound</Text>
          <View style={s.row}>
            <View style={[s.icon, { backgroundColor: `${tone.accent}1F` }]}>
              <Feather name="music" size={16} color={tone.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[s.rowTitle, { color: tone.text }]}>{game ? "Game music" : "SaliHub music"}</Text>
              <Text style={[s.rowSub, { color: tone.sub }]}>
                {game ? "Each game's theme, here and on its page" : "The theme on the SaliHub page"}
              </Text>
            </View>
            <Switch
              on={(game ? prefs.games : prefs.music) && prefs.all}
              disabled={!prefs.all}
              tone={tone}
              testID={`${testID}-music`}
              onToggle={() => {
                feel("select");
                if (game) setSoundPrefs({ games: !prefs.games });
                else setSoundPrefs({ music: !prefs.music });
              }}
            />
          </View>
          <View style={[s.sep, { backgroundColor: tone.line }]} />
          <View style={s.row}>
            <View style={[s.icon, { backgroundColor: `${tone.accent}1F` }]}>
              <Feather name={prefs.all ? "volume-2" : "volume-x"} size={16} color={tone.accent} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[s.rowTitle, { color: tone.text }]}>All SaliHub sound</Text>
              <Text style={[s.rowSub, { color: tone.sub }]}>Game themes, picks and effects</Text>
            </View>
            <Switch
              on={prefs.all}
              tone={tone}
              testID={`${testID}-all`}
              onToggle={() => {
                feel("select");
                setSoundPrefs({ all: !prefs.all });
              }}
            />
          </View>
          <Text style={[s.foot, { color: tone.sub }]}>Haptics stay on either way.</Text>
        </Animated.View>
      </Modal>
    </>
  );
}

const s = StyleSheet.create({
  btn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    ...softShadow,
  },
  eq: { flexDirection: "row", alignItems: "center", gap: 3, height: 16 },
  bar: { width: 3, height: 16, borderRadius: 1.5 },
  card: {
    position: "absolute",
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 12,
    boxShadow: "0px 18px 40px rgba(40,20,10,0.28)",
  },
  title: { ...font.display, fontSize: 18, marginBottom: 6 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 },
  icon: { width: 32, height: 32, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  rowTitle: { ...font.bodyHeavy, fontSize: 15 },
  rowSub: { ...font.body, fontSize: 12.5, marginTop: 1 },
  sep: { height: StyleSheet.hairlineWidth, marginLeft: 44 },
  track: { width: 46, height: 26, borderRadius: 13, justifyContent: "center" },
  knob: { width: 22, height: 22, borderRadius: 11, backgroundColor: "#fff", boxShadow: "0px 2px 4px rgba(0,0,0,0.22)" },
  foot: { ...font.body, fontSize: 12, marginTop: 6 },
});
