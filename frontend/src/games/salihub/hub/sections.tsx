// SALIHUB hub — building blocks used by app/salihub/index.tsx.
// Each block is presentational: state and side effects stay in the
// screen so the flow (spin → result → lock-in) reads in one place.

import { Fragment, useEffect, useState } from "react";
import {
  Animated,
  Easing,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Svg, { Circle, Path, Rect } from "react-native-svg";

import type { SaliGame } from "@/src/games/registry";
import { useT } from "@/src/i18n";
import { ELITE_ON_SALE } from "@/src/lib/elu";
import GameIcon from "./game-icon";
import { ArtStage } from "../art";
import { withFeel } from "../feel";
import { useReduceMotion } from "../heroes/motion";
import HubSheet from "./sheet";
import { bestLabel, type GameStat } from "./stats";
import { PickTile } from "./touch";
import { font, hub, liftShadow, softShadow } from "./theme";

// ---------------------------------------------------------------
// Shared bits
// ---------------------------------------------------------------

export function RibbonIcon({
  size = 20,
  color = "#FFFFFF",
}: {
  size?: number;
  color?: string;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx="12" cy="9" r="6" stroke={color} strokeWidth={2.2} />
      <Path
        d="M8.5 14L7 22l5-3 5 3-1.5-8"
        stroke={color}
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function InfoIcon({
  size = 20,
  color = hub.ink,
}: {
  size?: number;
  color?: string;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx="12" cy="12" r="9.5" stroke={color} strokeWidth={2.2} />
      <Path
        d="M12 11v6"
        stroke={color}
        strokeWidth={2.2}
        strokeLinecap="round"
      />
      <Circle cx="12" cy="7.5" r="1.1" fill={color} />
    </Svg>
  );
}

function SpinIcon({ size = 20 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M21 12a9 9 0 1 1-3-6.7"
        stroke="#FFFFFF"
        strokeWidth={2.4}
        strokeLinecap="round"
      />
      <Path
        d="M21 4v5h-5"
        stroke="#FFFFFF"
        strokeWidth={2.4}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function LockIcon({
  size = 13,
  color = hub.inkFaint,
}: {
  size?: number;
  color?: string;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect
        x="5"
        y="11"
        width="14"
        height="10"
        rx="2"
        stroke={color}
        strokeWidth={2.4}
      />
      <Path
        d="M8 11V8a4 4 0 0 1 8 0v3"
        stroke={color}
        strokeWidth={2.4}
        strokeLinecap="round"
      />
    </Svg>
  );
}

function Chevron({
  dir = "right",
  size = 18,
  color = hub.inkMuted,
}: {
  dir?: "right" | "down";
  size?: number;
  color?: string;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d={dir === "right" ? "M9 6l6 6-6 6" : "M6 9l6 6 6-6"}
        stroke={color}
        strokeWidth={2.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/** Round icon button used in the screen header. */
export function HeaderIconButton({
  onPress,
  label,
  children,
  badge,
  testID,
}: {
  onPress: () => void;
  label: string;
  children: React.ReactNode;
  badge?: boolean;
  testID?: string;
}) {
  return (
    <Pressable
      onPress={withFeel(onPress, "tap")}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      testID={testID}
      style={({ pressed }) => [styles.headerBtn, pressed && styles.pressed]}
    >
      {children}
      {badge ? <PulseDot style={styles.headerBadge} /> : null}
    </Pressable>
  );
}

/**
 * The info button, slowly taking on the colour of the reader's plan.
 * Over the first seven seconds on the page the white face warms into
 * the plan's soft tint, the glyph shifts into the plan colour and a
 * faint halo of the same colour gathers behind it. One slow ease, no
 * loop, so it reads as the page settling rather than a notification.
 */
/** The 0 → 1 glow shared by the header buttons, so every button
 *  that uses it warms into the plan colour together, in step. */
export function usePlanGlow(tint: string, glyph: string): Animated.Value {
  const reduce = useReduceMotion();
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduce) {
      v.setValue(1);
      return;
    }
    v.setValue(0);
    const run = Animated.timing(v, {
      toValue: 1,
      duration: 7000,
      delay: 400,
      easing: Easing.bezier(0.6, 0, 0.3, 1),
      useNativeDriver: true,
    });
    run.start();
    return () => run.stop();
  }, [v, reduce, tint, glyph]);
  return v;
}

export function PlanGlowInfoButton({
  onPress,
  label,
  testID,
  tint,
  glyph,
  buttonRef,
  glow,
  icon,
  badge,
}: {
  /** Shared glow from usePlanGlow; without it the button runs its own. */
  glow?: Animated.Value;
  /** Draws the glyph in a colour; defaults to the info glyph. */
  icon?: (color?: string) => React.ReactNode;
  badge?: boolean;
  buttonRef?: React.Ref<React.ComponentRef<typeof View>>;
  onPress: () => void;
  label: string;
  testID?: string;
  /** Soft plan tint for the face. */
  tint: string;
  /** Plan colour for the glyph and halo. */
  glyph: string;
}) {
  const own = usePlanGlow(tint, glyph);
  const v = glow ?? own;
  const draw = icon ?? ((c?: string) => <InfoIcon color={c} />);

  const halo = v.interpolate({
    inputRange: [0, 0.4, 1],
    outputRange: [0, 0.1, 0.38],
  });
  return (
    <Pressable
      onPress={withFeel(onPress, "tap")}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      testID={testID}
      ref={buttonRef}
      style={({ pressed }) => [styles.glowWrap, pressed && styles.pressed]}
    >
      <Animated.View
        pointerEvents="none"
        style={[
          styles.glowHalo,
          {
            backgroundColor: glyph,
            boxShadow: `0px 0px 12px 2px ${glyph}`,
            opacity: halo,
          },
        ]}
      />
      <View style={styles.headerBtn}>
        <Animated.View
          pointerEvents="none"
          style={[styles.glowFace, { backgroundColor: tint, opacity: v }]}
        />
        {draw()}
        <Animated.View
          pointerEvents="none"
          style={[styles.glowGlyph, { opacity: v }]}
        >
          {draw(glyph)}
        </Animated.View>
      </View>
      {badge ? <PulseDot style={styles.headerBadge} /> : null}
    </Pressable>
  );
}

function PulseDot({ style }: { style?: object }) {
  const v = useState(() => new Animated.Value(0))[0];
  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(v, {
        toValue: 1,
        duration: 1400,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [v]);
  const ringScale = v.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 2.4],
  });
  const ringOpacity = v.interpolate({
    inputRange: [0, 1],
    outputRange: [0.55, 0],
  });
  return (
    <View
      style={[styles.dotWrap, style]}
      pointerEvents="none"
      testID="salihub-debrief-badge"
    >
      <Animated.View
        style={[
          styles.dotRing,
          { opacity: ringOpacity, transform: [{ scale: ringScale }] },
        ]}
      />
      <View style={styles.dot} />
    </View>
  );
}

// ---------------------------------------------------------------
// Tier chip under the header
// ---------------------------------------------------------------

export function TierChip({
  tierName,
  slots,
}: {
  tierName: string;
  slots: number;
}) {
  return (
    <View style={styles.tierChip}>
      <Text style={styles.tierChipTier}>{tierName}</Text>
      <Text style={styles.tierChipText}>{slots} pick slots</Text>
    </View>
  );
}

// ---------------------------------------------------------------
// Spin button + hint / passed-on line
// ---------------------------------------------------------------

export function SpinBlock({
  label,
  disabled,
  done,
  onPress,
  hint,
  passed,
}: {
  label: string;
  disabled: boolean;
  done: boolean;
  onPress: () => void;
  hint: string;
  passed: readonly SaliGame[];
}) {
  const t = useT();
  return (
    <View style={styles.spinBlock} testID="salihub-spin-block">
      <Pressable
        onPress={onPress}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={t("salihub.a11ySpin")}
        accessibilityState={{ disabled }}
        testID="salihub-spin-button"
        style={({ pressed }) => [
          styles.spinBtn,
          {
            backgroundColor: done ? hub.disabled : hub.brand,
            boxShadow: `0px 4px 0px ${done ? hub.disabledShadow : hub.brandPressed}, 0px 8px 18px rgba(120, 50, 20, 0.22)`,
            opacity: disabled && !done ? 0.75 : 1,
          },
          pressed && !disabled && styles.pressedDown,
        ]}
      >
        <SpinIcon />
        <Text style={styles.spinText} numberOfLines={1}>
          {label}
        </Text>
      </Pressable>
      <View style={styles.hintRow}>
        {passed.length > 0 ? (
          <View style={styles.passedRow} testID="salihub-spin-history">
            <Text style={styles.passedLabel}>{t("salihub.hub.passedOn")}</Text>
            {passed.map((g, i) => (
              <View
                key={`${g.slug}-${i}`}
                testID={`salihub-history-${g.slug}`}
                style={[
                  styles.passedChip,
                  {
                    backgroundColor: g.accentSoft,
                    opacity: i === passed.length - 1 ? 1 : 0.65,
                  },
                ]}
              >
                <Text style={[styles.passedLetter, { color: g.accent }]}>
                  {g.letter}
                </Text>
                <Text
                  style={[styles.passedTitle, { color: g.accent }]}
                  numberOfLines={1}
                >
                  {g.title.split(" ")[0]}
                </Text>
              </View>
            ))}
          </View>
        ) : (
          <Text style={styles.hintText} numberOfLines={2}>
            {hint}
          </Text>
        )}
      </View>
    </View>
  );
}

// ---------------------------------------------------------------
// Your picks
// ---------------------------------------------------------------

export function PicksBlock({
  slotCount,
  picks,
  games,
  flashSlug,
  nextTiers,
  showTopUp,
  showNextRow,
  compact,
  stats,
  showHint,
  onOpen,
  onHold,
}: {
  slotCount: number;
  picks: readonly string[];
  games: readonly SaliGame[];
  flashSlug: string | null;
  nextTiers: readonly string[];
  showTopUp: boolean;
  showNextRow: boolean;
  compact: boolean;
  stats: Record<string, GameStat>;
  showHint: boolean;
  onOpen: (g: SaliGame) => void;
  onHold: (g: SaliGame) => void;
}) {
  const t = useT();
  const done = picks.length >= slotCount;
  const cols = slotCount <= 5 ? slotCount : 4;
  const tileH = compact ? 60 : 78;
  const more =
    nextTiers.length > 0
      ? t("salihub.hub.moreSlotsNext", { tier: nextTiers[0] })
      : showTopUp
        ? t("salihub.hub.moreSlotsElite")
        : null;
  return (
    <View style={styles.picks} testID="salihub-slots">
      <View style={styles.picksHead}>
        <Text style={styles.picksTitle}>{t("salihub.hub.yourPicks")}</Text>
        <Text style={styles.picksCount}>
          {done
            ? t("salihub.hub.allLocked")
            : t("salihub.hub.lockedCount", {
                current: picks.length,
                total: slotCount,
              })}
        </Text>
      </View>
      <View style={styles.slotGrid}>
        {Array.from({ length: slotCount }).map((_, i) => {
          const g = picks[i]
            ? games.find((x) => x.slug === picks[i])
            : undefined;
          const basis = `${100 / cols}%` as const;
          return (
            <View key={`slot-${i}`} style={[styles.slotCell, { width: basis }]}>
              {g ? (
                <PickTile
                  game={g}
                  best={bestLabel(stats[g.slug])}
                  height={tileH}
                  showBest={!compact}
                  showTitle={cols <= 3}
                  flash={flashSlug === g.slug}
                  sheenDelay={i * 1300}
                  onTap={() => onOpen(g)}
                  onHold={() => onHold(g)}
                  testID={`salihub-slot-${i}`}
                />
              ) : (
                <View
                  style={[styles.slotEmpty, { height: tileH }]}
                  testID={`salihub-slot-${i}`}
                >
                  <Text style={styles.slotEmptyTitle}>
                    {t("salihub.hub.slotN", { n: i + 1 })}
                  </Text>
                  {cols <= 3 ? (
                    <Text style={styles.slotEmptySub}>
                      {t("salihub.hub.spinToFill")}
                    </Text>
                  ) : null}
                </View>
              )}
            </View>
          );
        })}
      </View>
      {showNextRow ? (
        <View style={styles.nextRow}>
          <Text style={styles.nextLabel} numberOfLines={1}>
            {showHint && picks.length > 0 ? t("salihub.hub.peekHint") : ""}
          </Text>
          {more ? (
            <View style={styles.nextMore}>
              <LockIcon />
              <Text style={styles.nextLabel} numberOfLines={1}>
                {more}
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

// ---------------------------------------------------------------
// Elite Debrief row
// ---------------------------------------------------------------

export function EliteRow({
  unlocked,
  waiting,
  onPress,
}: {
  unlocked: number;
  waiting: number;
  onPress: () => void;
}) {
  const t = useT();
  const title = !ELITE_ON_SALE
    ? t("salihub.hub.slotsTitle")
    : unlocked >= 7
      ? t("salihub.hub.eliteAll")
      : unlocked > 0
        ? t("salihub.hub.eliteCount", { count: unlocked })
        : t("salihub.hub.eliteTitle");
  const body = !ELITE_ON_SALE
    ? t("salihub.hub.slotsBody")
    : waiting === 1
      ? t("salihub.hub.eliteWaitingOne")
      : waiting > 1
        ? t("salihub.hub.eliteWaitingOther", { count: waiting })
        : unlocked >= 7
          ? t("salihub.hub.eliteAllBody")
          : t("salihub.hub.eliteBody");
  return (
    <Pressable
      onPress={withFeel(onPress, "tap")}
      accessibilityRole="button"
      testID="salihub-debrief-open"
      style={({ pressed }) => [styles.elite, pressed && styles.pressedDown]}
    >
      <View style={styles.eliteIcon}>
        <RibbonIcon />
      </View>
      <View style={styles.eliteTexts}>
        <View style={styles.eliteTitleRow}>
          <Text style={styles.eliteTitle} numberOfLines={1}>
            {title}
          </Text>
          {unlocked > 0 && unlocked < 7 ? (
            <View style={styles.eliteBar}>
              {Array.from({ length: 7 }).map((_, i) => (
                <View
                  key={i}
                  style={[
                    styles.eliteBarCell,
                    { backgroundColor: i < unlocked ? hub.brand : hub.line },
                  ]}
                />
              ))}
            </View>
          ) : null}
        </View>
        <Text
          style={[styles.eliteBody, waiting > 0 && { color: hub.brand }]}
          numberOfLines={1}
        >
          {body}
        </Text>
      </View>
      {waiting > 0 ? <PulseDot /> : null}
      <Chevron />
    </Pressable>
  );
}

// ---------------------------------------------------------------
// Scroll cue at the bottom of the first screen
// ---------------------------------------------------------------

export function ScrollCue({ onPress }: { onPress: () => void }) {
  const t = useT();
  const bob = useState(() => new Animated.Value(0))[0];
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(bob, {
          toValue: 1,
          duration: 900,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(bob, {
          toValue: 0,
          duration: 900,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [bob]);
  const translateY = bob.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 3],
  });
  return (
    <Pressable
      onPress={withFeel(onPress, "select")}
      accessibilityRole="button"
      style={styles.cue}
      hitSlop={8}
      testID="salihub-scroll-cue"
    >
      <Animated.View style={[styles.cueInner, { transform: [{ translateY }] }]}>
        <Text style={styles.cueText}>{t("salihub.hub.scrollCue")}</Text>
        <Chevron dir="down" size={14} color={hub.inkFaint} />
      </Animated.View>
    </Pressable>
  );
}

// ---------------------------------------------------------------
// How picks work (tier track) — used inline and in the info sheet
// ---------------------------------------------------------------

export type LadderStep = { count: string; name: string; have: boolean };

export function TierTrack({ steps }: { steps: readonly LadderStep[] }) {
  const t = useT();
  return (
    <View style={styles.track} testID="salihub-rules">
      {steps.map((s) => (
        <View
          key={s.name}
          style={[
            styles.trackStep,
            { backgroundColor: s.have ? hub.brandTint : "#F8F4EF" },
          ]}
        >
          <View
            style={[
              styles.trackBadge,
              { backgroundColor: s.have ? hub.brand : "#E5D8CB" },
            ]}
          >
            <Text
              style={[
                styles.trackBadgeText,
                { color: s.have ? "#FFFFFF" : hub.inkMuted },
              ]}
            >
              {s.count}
            </Text>
          </View>
          <Text style={styles.trackName} numberOfLines={1}>
            {s.name}
          </Text>
          <Text
            style={[
              styles.trackState,
              { color: s.have ? hub.okInk : hub.inkFaint },
            ]}
            numberOfLines={1}
          >
            {s.have ? t("salihub.hub.tierYours") : t("salihub.hub.tierUpgrade")}
          </Text>
        </View>
      ))}
    </View>
  );
}

// ---------------------------------------------------------------
// Sheets
// ---------------------------------------------------------------

export function InfoSheet({
  visible,
  steps,
  onClose,
}: {
  visible: boolean;
  steps: readonly LadderStep[];
  onClose: () => void;
}) {
  const t = useT();
  return (
    <HubSheet
      visible={visible}
      onClose={onClose}
      testID="salihub-info-sheet"
      closeLabel={t("salihub.hub.close")}
    >
      <View style={styles.sheetBody}>
        <Text style={styles.sheetTitle}>{t("salihub.rulesHeader")}</Text>
        <TierTrack steps={steps} />
        <Text style={styles.sheetText}>{t("salihub.hub.infoBody")}</Text>
        <PrimaryButton label={t("salihub.hub.gotIt")} onPress={onClose} />
      </View>
    </HubSheet>
  );
}

function PrimaryButton({
  label,
  onPress,
  disabled,
  color = hub.brand,
  testID,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  color?: string;
  testID?: string;
}) {
  return (
    <Pressable
      onPress={withFeel(onPress, "tap")}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      testID={testID}
      style={({ pressed }) => [
        styles.primary,
        { backgroundColor: disabled ? hub.disabled : color },
        pressed && !disabled && styles.pressedDown,
      ]}
    >
      <Text style={styles.primaryText}>{label}</Text>
    </Pressable>
  );
}

function SecondaryButton({
  label,
  onPress,
  disabled,
  testID,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
}) {
  return (
    <Pressable
      onPress={withFeel(onPress, "tap")}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      testID={testID}
      style={({ pressed }) => [
        styles.secondary,
        pressed && !disabled && styles.pressedDown,
      ]}
    >
      <Text style={[styles.secondaryText, disabled && { color: "#B5A496" }]}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Game details sheet with a two-step, in-sheet lock-in confirm (so
 *  it works the same on web, where Alert.alert is a no-op). */
export function GameSheet({
  game,
  picked,
  slotsLeft,
  nextSlot,
  totalSlots,
  stat,
  onClose,
  onPlay,
  onLock,
}: {
  game: SaliGame | null;
  stat?: GameStat;
  picked: boolean;
  slotsLeft: number;
  nextSlot: number;
  totalSlots: number;
  onClose: () => void;
  onPlay: (g: SaliGame) => void;
  onLock: (g: SaliGame) => void;
}) {
  const t = useT();
  return (
    <HubSheet
      visible={game != null}
      onClose={onClose}
      testID={game ? `salihub-descriptor-${game.slug}` : undefined}
      closeLabel={t("salihub.a11yCloseDescriptor")}
    >
      {game ? (
        <GameSheetBody
          key={game.slug}
          game={game}
          picked={picked}
          slotsLeft={slotsLeft}
          nextSlot={nextSlot}
          totalSlots={totalSlots}
          stat={stat}
          onPlay={onPlay}
          onLock={onLock}
        />
      ) : null}
    </HubSheet>
  );
}

function GameSheetBody({
  game,
  picked,
  slotsLeft,
  nextSlot,
  totalSlots,
  stat,
  onPlay,
  onLock,
}: {
  game: SaliGame;
  picked: boolean;
  slotsLeft: number;
  nextSlot: number;
  totalSlots: number;
  stat?: GameStat;
  onPlay: (g: SaliGame) => void;
  onLock: (g: SaliGame) => void;
}) {
  const t = useT();
  const [confirming, setConfirming] = useState(false);
  const [artW, setArtW] = useState(0);
  const best = bestLabel(stat);
  return (
    <View style={styles.sheetBody}>
      <View
        style={styles.sheetArt}
        onLayout={(e) => setArtW(Math.round(e.nativeEvent.layout.width))}
      >
        {artW > 0 ? (
          <ArtStage game={game} width={artW} height={150} fit={0.72} />
        ) : null}
      </View>
      <View style={styles.gameHead}>
        <View style={[styles.gameHeadTile, { backgroundColor: game.accent }]}>
          <Text style={styles.gameHeadLetter}>{game.letter}</Text>
        </View>
        <View style={styles.gameHeadTexts}>
          <Text style={styles.sheetTitle}>{game.title}</Text>
          <Text style={styles.gameHeadTag}>{game.tagline}</Text>
        </View>
        <GameIcon slug={game.slug} size={26} color={game.accent} />
      </View>
      <Text style={styles.sheetText}>{game.hero}</Text>
      {stat && stat.best != null ? (
        <View style={styles.sheetStats}>
          <View style={styles.sheetStat}>
            <Text style={styles.sheetStatLabel}>
              {t("salihub.hub.sheetBest")}
            </Text>
            <Text style={styles.sheetStatValue}>{best}</Text>
          </View>
          <View style={styles.sheetStat}>
            <Text style={styles.sheetStatLabel}>
              {t("salihub.hub.sheetTop")}
            </Text>
            <Text style={styles.sheetStatValue}>{stat.topLevel}</Text>
          </View>
        </View>
      ) : null}
      {picked ? (
        <PrimaryButton
          label={`${t("salihub.play")} ${game.title}`}
          onPress={() => onPlay(game)}
          testID="salihub-descriptor-cta"
        />
      ) : slotsLeft > 0 ? (
        confirming ? (
          <Fragment>
            <View style={styles.confirmBox}>
              <Text style={styles.confirmText}>
                {t("salihub.lockInBody", {
                  title: game.title,
                  index: nextSlot,
                  total: totalSlots,
                })}
              </Text>
            </View>
            <PrimaryButton
              label={t("salihub.hub.confirmLock", { title: game.title })}
              onPress={() => onLock(game)}
              testID="salihub-descriptor-confirm"
            />
            <SecondaryButton
              label={t("common.cancel")}
              onPress={() => setConfirming(false)}
            />
          </Fragment>
        ) : (
          <Fragment>
            <PrimaryButton
              label={t("salihub.hub.lockIntoSlot", { n: nextSlot })}
              onPress={() => setConfirming(true)}
              testID="salihub-descriptor-cta"
            />
            <Text style={styles.sheetNote}>{t("salihub.hub.permanent")}</Text>
          </Fragment>
        )
      ) : (
        <Fragment>
          <PrimaryButton
            label={t("salihub.hub.noSlots")}
            onPress={() => {}}
            disabled
          />
          <Text style={styles.sheetNote}>{t("salihub.hub.noSlotsNote")}</Text>
        </Fragment>
      )}
    </View>
  );
}

/** "The wheel landed on…" card. */
export function SpinResult({
  game,
  streak,
  nextSlot,
  totalSlots,
  remainingAfter,
  canRespin,
  onLock,
  onRespin,
  onDismiss,
}: {
  game: SaliGame | null;
  streak: number;
  nextSlot: number;
  totalSlots: number;
  remainingAfter: number;
  canRespin: boolean;
  onLock: () => void;
  onRespin: () => void;
  onDismiss: () => void;
}) {
  const t = useT();
  const pop = useState(() => new Animated.Value(0))[0];
  useEffect(() => {
    if (!game) return;
    pop.setValue(0);
    Animated.spring(pop, {
      toValue: 1,
      friction: 7,
      tension: 80,
      useNativeDriver: true,
    }).start();
  }, [game, pop]);
  if (!game) return null;
  const scale = pop.interpolate({ inputRange: [0, 1], outputRange: [0.86, 1] });
  return (
    <Modal
      supportedOrientations={["portrait", "landscape", "landscape-left", "landscape-right"]}
      visible
      transparent
      animationType="fade"
      onRequestClose={onDismiss}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <View style={styles.resultRoot} testID="salihub-spin-result">
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={withFeel(onDismiss)}
          accessibilityRole="button"
          accessibilityLabel={t("salihub.a11yCloseNoPick")}
          testID="salihub-result-close"
        >
          <View
            style={[StyleSheet.absoluteFill, { backgroundColor: hub.scrim }]}
          />
        </Pressable>
        <Animated.View
          style={[styles.resultCard, { opacity: pop, transform: [{ scale }] }]}
        >
          <View style={[styles.resultHead, { backgroundColor: game.accent }]}>
            <Text style={styles.resultKicker}>{t("salihub.hub.landedOn")}</Text>
            <View style={styles.resultTitleRow}>
              <Text style={styles.resultLetter}>{game.letter}</Text>
              <View style={styles.resultTitles}>
                <Text style={styles.resultTitle} numberOfLines={1}>
                  {game.title}
                </Text>
                <Text style={styles.resultTag} numberOfLines={1}>
                  {game.tagline}
                </Text>
              </View>
              <GameIcon slug={game.slug} size={30} />
            </View>
            {streak > 0 ? (
              <View style={styles.streak} testID="salihub-result-streak">
                <Text style={[styles.streakText, { color: game.accent }]}>
                  {t("salihub.hub.streak", { count: streak })}
                </Text>
              </View>
            ) : null}
          </View>
          <View style={styles.resultBody}>
            <Text style={styles.sheetText}>{game.hero}</Text>
            <PrimaryButton
              label={t("salihub.hub.lockAs", {
                n: nextSlot,
                total: totalSlots,
              })}
              onPress={onLock}
              testID="salihub-result-lock"
            />
            <SecondaryButton
              label={
                canRespin
                  ? t("salihub.hub.passSpin")
                  : t("salihub.hub.noOthers")
              }
              onPress={onRespin}
              disabled={!canRespin}
              testID="salihub-result-respin"
            />
            <Text style={styles.sheetNote}>
              {remainingAfter > 0
                ? t("salihub.hub.resultMore", { count: remainingAfter })
                : t("salihub.hub.resultFinal")}
            </Text>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

// ---------------------------------------------------------------
// Styles
// ---------------------------------------------------------------

const styles = StyleSheet.create({
  pressed: { opacity: 0.85 },
  pressedDown: { transform: [{ translateY: 2 }] },

  headerBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: hub.line,
    backgroundColor: hub.card,
    alignItems: "center",
    justifyContent: "center",
    ...softShadow,
  },
  headerBadge: { position: "absolute", top: 4, right: 4 },
  glowWrap: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  glowHalo: {
    position: "absolute",
    width: 40,
    height: 40,
    borderRadius: 20,
  },
  glowFace: {
    position: "absolute",
    left: 0,
    top: 0,
    right: 0,
    bottom: 0,
    borderRadius: 20,
  },
  glowGlyph: {
    position: "absolute",
    left: 0,
    top: 0,
    right: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  dotWrap: {
    width: 10,
    height: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: hub.brand,
    borderWidth: 1.5,
    borderColor: "#FFFFFF",
  },
  dotRing: {
    position: "absolute",
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: hub.brand,
  },

  tierChip: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "center",
    gap: 8,
    paddingLeft: 5,
    paddingRight: 12,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: hub.card,
    borderWidth: 1,
    borderColor: hub.line,
  },
  tierChipTier: {
    ...font.bodyHeavy,
    fontSize: 12,
    color: "#FFFFFF",
    backgroundColor: hub.brand,
    borderRadius: 999,
    overflow: "hidden",
    paddingHorizontal: 9,
    paddingVertical: 2,
  },
  tierChipText: { ...font.bodyBold, fontSize: 13, color: hub.inkMuted },

  spinBlock: { alignItems: "center", paddingHorizontal: 20, paddingTop: 16 },
  spinBtn: {
    width: "100%",
    maxWidth: 340,
    height: 54,
    borderRadius: 27,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  spinText: { ...font.bodyHeavy, fontSize: 17, color: "#FFFFFF" },
  hintRow: {
    minHeight: 30,
    justifyContent: "center",
    alignItems: "center",
    marginTop: 8,
  },
  hintText: {
    ...font.body,
    fontSize: 13,
    color: hub.inkMuted,
    textAlign: "center",
  },
  passedRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexWrap: "nowrap",
  },
  passedLabel: {
    ...font.bodyHeavy,
    fontSize: 11,
    letterSpacing: 0.6,
    color: hub.inkFaint,
  },
  passedChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    height: 24,
    paddingHorizontal: 8,
    borderRadius: 12,
    maxWidth: 96,
  },
  passedLetter: { ...font.display, fontSize: 13 },
  passedTitle: { ...font.bodyHeavy, fontSize: 12, flexShrink: 1 },

  picks: { paddingHorizontal: 20, paddingTop: 8 },
  picksHead: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
    marginBottom: 8,
  },
  picksTitle: { ...font.displaySemi, fontSize: 17, color: hub.ink },
  picksCount: { ...font.bodyBold, fontSize: 13, color: hub.inkMuted },
  slotGrid: { flexDirection: "row", flexWrap: "wrap", marginHorizontal: -4 },
  slotCell: { padding: 4 },
  slotEmpty: {
    height: 60,
    borderRadius: 16,
    borderWidth: 2,
    borderStyle: "dashed",
    borderColor: hub.lineDashed,
    backgroundColor: "rgba(255,255,255,0.6)",
    alignItems: "center",
    justifyContent: "center",
  },
  slotEmptyTitle: { ...font.bodyHeavy, fontSize: 12, color: hub.inkFaint },
  slotEmptySub: { ...font.body, fontSize: 12, color: hub.inkFaint },
  nextRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    marginTop: 8,
  },
  nextMore: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexShrink: 1,
  },
  nextLabel: { ...font.bodyBold, fontSize: 12, color: hub.inkFaint },

  elite: {
    marginHorizontal: 20,
    marginTop: 12,
    height: 62,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: hub.line,
    backgroundColor: hub.card,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    ...softShadow,
  },
  eliteIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: hub.brand,
    alignItems: "center",
    justifyContent: "center",
  },
  eliteTexts: { flex: 1, minWidth: 0, gap: 2 },
  eliteTitleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  eliteTitle: {
    ...font.bodyHeavy,
    fontSize: 15,
    color: hub.ink,
    flexShrink: 1,
  },
  eliteBar: { flexDirection: "row", gap: 2 },
  eliteBarCell: { width: 7, height: 7, borderRadius: 2 },
  eliteBody: { ...font.body, fontSize: 13, color: hub.inkMuted },

  cue: { alignSelf: "center", paddingVertical: 6, paddingHorizontal: 12 },
  cueInner: { flexDirection: "row", alignItems: "center", gap: 4 },
  cueText: {
    ...font.bodyHeavy,
    fontSize: 12,
    letterSpacing: 0.3,
    color: hub.inkFaint,
  },

  card: {
    backgroundColor: hub.card,
    borderWidth: 1,
    borderColor: hub.line,
    borderRadius: 22,
    padding: 18,
    gap: 14,
  },
  cardHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  cardHeadLeft: { flexDirection: "row", alignItems: "center", gap: 8 },
  cardTitle: { ...font.displaySemi, fontSize: 19, color: hub.ink },
  cardKicker: {
    ...font.bodyHeavy,
    fontSize: 11,
    letterSpacing: 0.8,
    color: hub.inkFaint,
  },
  cardNote: { ...font.body, fontSize: 13, lineHeight: 19, color: hub.inkMuted },
  cardBody: { ...font.body, fontSize: 14, lineHeight: 21, color: hub.inkSoft },

  section: { gap: 6 },
  eyebrow: {
    ...font.bodyHeavy,
    fontSize: 12,
    letterSpacing: 1.4,
    color: hub.brand,
  },
  sectionTitle: { ...font.displaySemi, fontSize: 22, color: hub.ink },
  sectionBody: { ...font.body, fontSize: 14, lineHeight: 21, color: "#5A4034" },

  track: { flexDirection: "row", gap: 6 },
  trackStep: {
    flex: 1,
    alignItems: "center",
    gap: 5,
    paddingVertical: 10,
    paddingHorizontal: 2,
    borderRadius: 14,
  },
  trackBadge: {
    minWidth: 36,
    borderRadius: 999,
    paddingVertical: 3,
    alignItems: "center",
  },
  trackBadgeText: { ...font.bodyHeavy, fontSize: 14 },
  trackName: { ...font.bodyHeavy, fontSize: 12, color: hub.ink },
  trackState: { ...font.bodyBold, fontSize: 11 },

  sheetBody: { gap: 14, paddingBottom: 4 },
  sheetArt: { height: 150, borderRadius: 20, overflow: "hidden" },
  sheetStats: { flexDirection: "row", gap: 10 },
  sheetStat: {
    flex: 1,
    padding: 12,
    borderRadius: 16,
    backgroundColor: hub.card,
    borderWidth: 1,
    borderColor: hub.line,
  },
  sheetStatLabel: {
    ...font.bodyHeavy,
    fontSize: 11,
    letterSpacing: 1,
    color: hub.inkFaint,
  },
  sheetStatValue: {
    ...font.bodyHeavy,
    fontSize: 17,
    color: hub.ink,
    marginTop: 2,
  },
  sheetTitle: { ...font.display, fontSize: 22, color: hub.ink },
  sheetText: { ...font.body, fontSize: 15, lineHeight: 22, color: hub.inkSoft },
  sheetNote: {
    ...font.body,
    fontSize: 13,
    lineHeight: 18,
    color: hub.inkMuted,
    textAlign: "center",
  },
  gameHead: { flexDirection: "row", alignItems: "center", gap: 12 },
  gameHeadTile: {
    width: 54,
    height: 54,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  gameHeadLetter: { ...font.display, fontSize: 30, color: "#FFFFFF" },
  gameHeadTexts: { flex: 1, minWidth: 0 },
  gameHeadTag: { ...font.bodyBold, fontSize: 14, color: hub.inkMuted },
  confirmBox: { backgroundColor: hub.brandTint, borderRadius: 14, padding: 12 },
  confirmText: {
    ...font.bodyBold,
    fontSize: 14,
    lineHeight: 20,
    color: hub.ink,
  },

  primary: {
    height: 52,
    borderRadius: 26,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
    ...liftShadow,
  },
  primaryText: {
    ...font.bodyHeavy,
    fontSize: 16,
    color: "#FFFFFF",
    textAlign: "center",
  },
  secondary: {
    height: 48,
    borderRadius: 24,
    borderWidth: 2,
    borderColor: "#E2CDB8",
    backgroundColor: hub.card,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  secondaryText: {
    ...font.bodyHeavy,
    fontSize: 15,
    color: hub.brand,
    textAlign: "center",
  },

  resultRoot: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  resultCard: {
    width: "100%",
    maxWidth: 360,
    backgroundColor: hub.sheet,
    borderRadius: 26,
    overflow: "hidden",
    boxShadow: "0px 20px 50px rgba(0, 0, 0, 0.3)",
  },
  resultHead: { paddingHorizontal: 18, paddingTop: 16, paddingBottom: 18 },
  resultKicker: {
    ...font.bodyHeavy,
    fontSize: 12,
    letterSpacing: 1.4,
    color: "rgba(255,255,255,0.92)",
  },
  resultTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 10,
  },
  resultLetter: {
    ...font.display,
    fontSize: 52,
    lineHeight: 58,
    color: "#FFFFFF",
  },
  resultTitles: { flex: 1, minWidth: 0 },
  resultTitle: { ...font.display, fontSize: 24, color: "#FFFFFF" },
  resultTag: {
    ...font.bodyBold,
    fontSize: 14,
    color: "rgba(255,255,255,0.92)",
  },
  streak: {
    alignSelf: "flex-start",
    marginTop: 10,
    backgroundColor: "rgba(255,255,255,0.95)",
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  streakText: { ...font.bodyHeavy, fontSize: 12 },
  resultBody: { padding: 18, gap: 12 },
});
