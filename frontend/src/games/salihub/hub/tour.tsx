// SALIHUB hub — the first-time tour.
// -----------------------------------------------------------------
// The first time someone opens SaliHub, a short guided tour points at
// the four things they must not miss, one at a time: the wheel, their
// picks, the info button and the rest of the page below. The page
// dims, a soft cut-out frames the part being explained, and a small
// card says what it does. Next / Skip; it never shows again once
// finished or skipped.
//
// Targets are measured in window coordinates, and the tour lives in
// its own full-screen Modal so those coordinates line up exactly on
// every device and in landscape.

import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { useCallback, useEffect, useState } from "react";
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

import { useT } from "@/src/i18n";
import { feel } from "../feel";
import { useReduceMotion } from "../heroes/motion";
import { font, hub } from "./theme";

const TOUR_KEY = "salihub.tour.v1";
let tourDone: boolean | null = null;

/** Whether the tour should run, plus a way to mark it done. */
export function useTourState(): [boolean, () => void, () => void] {
  const [due, setDue] = useState(tourDone === false);
  useEffect(() => {
    if (tourDone != null) return;
    AsyncStorage.getItem(TOUR_KEY)
      .then((v) => {
        tourDone = v === "1";
        setDue(!tourDone);
      })
      .catch(() => {});
  }, []);
  const finish = useCallback(() => {
    tourDone = true;
    setDue(false);
    AsyncStorage.setItem(TOUR_KEY, "1").catch(() => {});
  }, []);
  const replay = useCallback(() => setDue(true), []);
  return [due, finish, replay];
}

export type TourStep = {
  title: string;
  body: string;
  /** Key into `targets`; none for a centred card. */
  target?: string;
  /** Trim a wide target to a square around its centre (the wheel). */
  square?: boolean;
  /** Round cut-out (for a button) instead of a rounded rectangle. */
  round?: boolean;
};

type Rect = { x: number; y: number; w: number; h: number };
const PAD = 8;

type Target = React.RefObject<React.ComponentRef<typeof View> | null>;

export default function HubTour({
  steps,
  targets,
  visible,
  onDone,
}: {
  steps: TourStep[];
  targets: Record<string, Target>;
  visible: boolean;
  onDone: () => void;
}) {
  const t = useT();
  const reduce = useReduceMotion();
  const { width: W, height: H } = useWindowDimensions();
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const [fade] = useState(() => new Animated.Value(0));
  const step = steps[Math.min(i, steps.length - 1)];

  // Measure the current step's target (again on rotation).
  useEffect(() => {
    if (!visible) return;
    let live = true;
    fade.setValue(0);
    const show = (r: Rect | null) => {
      if (!live) return;
      setRect(r);
      Animated.timing(fade, {
        toValue: 1,
        duration: reduce ? 0 : 260,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    };
    const node = step?.target ? targets[step.target]?.current : null;
    if (node)
      node.measureInWindow((x, y, w, h) => {
        if (!(w > 0 && h > 0)) return show(null);
        if (step.square && w > h) show({ x: x + (w - h) / 2, y, w: h, h });
        else show({ x, y, w, h });
      });
    else show(null);
    return () => {
      live = false;
    };
  }, [visible, step, targets, fade, reduce, W, H]);

  if (!visible || !step) return null;

  const last = i >= steps.length - 1;
  const next = () => {
    feel("select");
    if (last) {
      setI(0);
      onDone();
    } else setI(i + 1);
  };
  const skip = () => {
    feel("tap");
    setI(0);
    onDone();
  };

  // Hole around the target, clamped to the screen.
  const hole = rect
    ? {
        x: Math.max(4, rect.x - PAD),
        y: Math.max(4, rect.y - PAD),
        w: Math.min(W - 8, rect.w + PAD * 2),
        h: Math.min(H - 8, rect.h + PAD * 2),
      }
    : null;
  const BASE_W = Math.min(340, W - 32);
  // Put the card below the target, else above it, else (landscape,
  // tall target) beside it, vertically centred.
  const CARD_H = 200;
  const roomBelow = hole ? H - (hole.y + hole.h) : H;
  const roomAbove = hole ? hole.y : H;
  const place = !hole
    ? "centre"
    : roomBelow >= CARD_H + 20
      ? "below"
      : roomAbove >= CARD_H + 20
        ? "above"
        : "side";
  const cardTop =
    place === "below"
      ? hole!.y + hole!.h + 14
      : place === "centre" || place === "side"
        ? Math.max(16, H / 2 - CARD_H / 2)
        : undefined;
  const cardBottom = place === "above" ? H - hole!.y + 14 : undefined;
  const roomR = hole ? W - (hole.x + hole.w) : 0;
  const roomL = hole ? hole.x : 0;
  const CARD_W =
    place === "side"
      ? Math.max(220, Math.min(BASE_W, Math.max(roomL, roomR) - 32))
      : BASE_W;
  const sideLeft =
    hole && W - (hole.x + hole.w) >= CARD_W + 24
      ? hole.x + hole.w + 16
      : hole
        ? Math.max(16, hole.x - CARD_W - 16)
        : 16;
  const cardLeft =
    place === "side"
      ? sideLeft
      : hole && place !== "centre"
        ? Math.min(
            W - CARD_W - 16,
            Math.max(16, hole.x + hole.w / 2 - CARD_W / 2),
          )
        : (W - CARD_W) / 2;

  const SCRIM = "rgba(30,18,10,0.62)";
  return (
    <Modal
      visible
      transparent
      animationType="none"
      statusBarTranslucent
      supportedOrientations={["portrait", "landscape", "landscape-left", "landscape-right"]}
      onRequestClose={skip}
    >
      <Animated.View
        style={[StyleSheet.absoluteFill, { opacity: fade }]}
        testID="salihub-tour"
      >
        {hole ? (
          <>
            <View
              style={[
                styles.s,
                {
                  left: 0,
                  top: 0,
                  right: 0,
                  height: hole.y,
                  backgroundColor: SCRIM,
                },
              ]}
            />
            <View
              style={[
                styles.s,
                {
                  left: 0,
                  top: hole.y + hole.h,
                  right: 0,
                  bottom: 0,
                  backgroundColor: SCRIM,
                },
              ]}
            />
            <View
              style={[
                styles.s,
                {
                  left: 0,
                  top: hole.y,
                  width: hole.x,
                  height: hole.h,
                  backgroundColor: SCRIM,
                },
              ]}
            />
            <View
              style={[
                styles.s,
                {
                  left: hole.x + hole.w,
                  top: hole.y,
                  right: 0,
                  height: hole.h,
                  backgroundColor: SCRIM,
                },
              ]}
            />
            <View
              pointerEvents="none"
              style={[
                styles.ring,
                {
                  left: hole.x,
                  top: hole.y,
                  width: hole.w,
                  height: hole.h,
                  borderRadius: step.round ? hole.h / 2 : 22,
                },
              ]}
            />
          </>
        ) : (
          <View style={[StyleSheet.absoluteFill, { backgroundColor: SCRIM }]} />
        )}

        <View
          style={[
            styles.card,
            { width: CARD_W, left: cardLeft, top: cardTop, bottom: cardBottom },
          ]}
          accessibilityViewIsModal
        >
          <Text style={styles.count}>
            {t("salihub.hub.tourCount", { n: i + 1, total: steps.length })}
          </Text>
          <Text style={styles.title}>{step.title}</Text>
          <Text style={styles.body}>{step.body}</Text>
          <View style={styles.row}>
            {!last ? (
              <Pressable
                onPress={skip}
                hitSlop={8}
                accessibilityRole="button"
                testID="salihub-tour-skip"
              >
                <Text style={styles.skip}>{t("salihub.hub.tourSkip")}</Text>
              </Pressable>
            ) : (
              <View />
            )}
            <Pressable
              onPress={next}
              accessibilityRole="button"
              testID="salihub-tour-next"
              style={({ pressed }) => [
                styles.next,
                pressed && { opacity: 0.85 },
              ]}
            >
              <Text style={styles.nextText}>
                {last ? t("salihub.hub.tourDone") : t("salihub.hub.tourNext")}
              </Text>
            </Pressable>
          </View>
        </View>
      </Animated.View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  s: { position: "absolute" },
  ring: {
    position: "absolute",
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.9)",
  },
  card: {
    position: "absolute",
    backgroundColor: hub.card,
    borderRadius: 20,
    padding: 18,
    boxShadow: "0px 12px 30px rgba(0,0,0,0.25)",
  },
  count: {
    ...font.bodyHeavy,
    fontSize: 11,
    letterSpacing: 1.4,
    color: hub.brand,
  },
  title: { ...font.displaySemi, fontSize: 20, color: hub.ink, marginTop: 4 },
  body: {
    ...font.body,
    fontSize: 15,
    lineHeight: 21,
    color: "#5A4034",
    marginTop: 6,
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 16,
  },
  skip: { ...font.bodyBold, fontSize: 15, color: hub.inkFaint },
  next: {
    backgroundColor: hub.brand,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 999,
  },
  nextText: { ...font.bodyHeavy, fontSize: 15, color: "#FFFFFF" },
});
