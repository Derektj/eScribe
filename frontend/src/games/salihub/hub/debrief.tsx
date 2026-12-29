// SaliHub Debrief: the store sheet for Elite levels (L10-L12) and
// extra pick slots. Same purchases and state as before (useElu,
// useSlotUnlock, iap.ts); only the presentation is new: a calm,
// App-Store-like sheet in the hub's cream, with each game's real art.
//
// No confetti on a money screen: a purchase shows a quiet receipt at
// the top and the row turns to "Unlocked".

import Feather from "@react-native-vector-icons/feather";
import * as Haptics from "expo-haptics";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { eliteFor } from "@/src/games/elite-levels";
import { SALIHUB_GAMES, type SaliGame } from "@/src/games/registry";
import { ArtStage, HERO } from "@/src/games/salihub/art";
import { font, hub } from "@/src/games/salihub/hub/theme";
import { missionSet } from "@/src/games/salihub/missions/data";
import { ELU_PRICE_BUNDLE_USD, ELU_PRICE_SINGLE_USD, useElu } from "@/src/lib/elu";
import {
  purchaseAsgBundle,
  purchaseAsgSingle,
  purchaseEluBundle,
  purchaseEluSingle,
  restoreUnlocks,
} from "@/src/lib/iap";
import { ASG_PRICE_SINGLE_USD, asgTopUpCostUsd, useSlotUnlock } from "@/src/lib/slot-unlock";

type Props = {
  visible: boolean;
  onClose: () => void;
  /** Current slot count from the picks API. */
  slotCount: number;
  /** Slugs the writer has locked in. */
  pickedSlugs: readonly string[];
};

const colors = { brandPrimary: hub.brand, textMuted: hub.inkFaint };
const OK = "#2F7D4F";
const ORIENTATIONS = ["portrait", "landscape", "landscape-left", "landscape-right"] as const;

/** The Elite chapter as the missions screens name it. */
function eliteChapter(slug: string): { name: string; line: string } {
  const set = missionSet(slug);
  const m = set?.missions.find((x) => x.first >= 10);
  if (m) return { name: m.name, line: m.line };
  // No Elite mission yet (Underwater): say so plainly, never "TBD".
  const meta = eliteFor(slug);
  const named = meta?.levels[0]?.name;
  return named && !/^Elite L\d/.test(named) && !/TBD/i.test(meta?.levels[0]?.teaser ?? "")
    ? { name: named, line: meta?.levels[0]?.teaser ?? "Levels 10 to 12." }
    : { name: "Elite levels", line: "Three deeper levels, arriving in an update." };
}

/** A game's own picture as an app-icon-like tile. */
function Thumb({ game, size, radius = 14 }: { game: SaliGame; size: number; radius?: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        overflow: "hidden",
        backgroundColor: HERO[game.slug]?.top ?? game.accent,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: "rgba(58,42,34,0.16)",
      }}
    >
      <ArtStage game={game} width={size} height={size} fit={1.02} />
    </View>
  );
}

/** Price button in the App Store manner: a soft pill, spinner while busy. */
function PriceButton({
  label,
  onPress,
  busy,
  disabled,
  tint,
  testID,
}: {
  label: string;
  onPress: () => void;
  busy: boolean;
  disabled: boolean;
  tint: string;
  testID?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={8}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`Buy for ${label}`}
      style={({ pressed }) => [
        s.price,
        { backgroundColor: `${tint}1A`, opacity: disabled && !busy ? 0.5 : pressed ? 0.7 : 1 },
      ]}
    >
      {busy ? (
        <ActivityIndicator size="small" color={tint} />
      ) : (
        <Text style={[s.priceText, { color: tint }]}>{label}</Text>
      )}
    </Pressable>
  );
}

function Owned() {
  return (
    <View style={s.owned}>
      <Feather name="check" size={14} color={OK} />
      <Text style={s.ownedText}>Unlocked</Text>
    </View>
  );
}

function fmtUsd(n: number): string {
  return `$${n.toFixed(2)}`;
}

export function DebriefSheet({ visible, onClose, slotCount, pickedSlugs }: Props) {
  const elu = useElu();
  const asg = useSlotUnlock();
  const [busy, setBusy] = useState<string | null>(null);
  // Receipt banner shown at the top of the modal after a successful
  // purchase. { label, accent }. Auto-clears in ~2.4s.
  const [receipt, setReceipt] = useState<{ label: string; accent: string } | null>(null);

  const allElu = useMemo(
    () => SALIHUB_GAMES.every((g) => elu.has(g.slug)),
    [elu],
  );

  // Remaining Elite slots = games where ELU is not yet owned.
  const remainingElu = useMemo(
    () => SALIHUB_GAMES.filter((g) => !elu.has(g.slug)),
    [elu],
  );

  // ASG Top-Up applies only when the tier + any prior ASG still
  // leaves the writer below 7 slots. Excludes slugs that are
  // already picked (so the writer doesn't double-pay for a slot
  // they already hold via their tier).
  const canTopUpSlots = slotCount < 7;
  const topUpCost = asgTopUpCostUsd(slotCount);
  const remainingSlugs = useMemo(() => {
    const picked = new Set(pickedSlugs);
    const extra = new Set(asg.extraSlugs);
    return SALIHUB_GAMES.filter((g) => !picked.has(g.slug) && !extra.has(g.slug));
  }, [pickedSlugs, asg.extraSlugs]);

  // Fire the receipt toast + a confetti burst in one call, tinted
  // with whichever accent fits the purchase (ELU → warm gold;
  // ASG → the specific game's registry accent; bundle → brand).
  // `variant` defaults to "single"; pass "bundle" on full-bundle
  // unlocks for the longer, denser cascade.
  const celebrate = useCallback(
    (label: string, accent: string, variant: "single" | "bundle" = "single") => {
      setReceipt({ label, accent });
      void variant;
      if (Platform.OS !== "web") {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
          () => {},
        );
      }
    },
    [],
  );

  // Clear the receipt pill after a short display window. The
  // confetti burst clears itself via its `onComplete` callback.
  useEffect(() => {
    if (!receipt) return;
    const t = setTimeout(() => setReceipt(null), 3400);
    return () => clearTimeout(t);
  }, [receipt]);

  const runPurchase = useCallback(
    async (
      key: string,
      action: () => Promise<boolean>,
      onOk: () => Promise<void>,
      success?: { label: string; accent: string; variant?: "single" | "bundle" },
    ) => {
      if (busy) return;
      setBusy(key);
      try {
        const ok = await action();
        if (ok) {
          await onOk();
          if (success) celebrate(success.label, success.accent, success.variant ?? "single");
        } else {
          Alert.alert(
            "Purchase cancelled",
            "The purchase was not completed. Nothing was charged.",
          );
        }
      } catch (e) {
        Alert.alert(
          "Purchase failed",
          e instanceof Error ? e.message : "Something went wrong — please try again.",
        );
      } finally {
        setBusy(null);
      }
    },
    [busy, celebrate],
  );

  const onBuyBundle = useCallback(
    () =>
      runPurchase(
        "elu-bundle",
        purchaseEluBundle,
        async () => {
          await elu.grantAll();
        },
        {
          label: "Elite unlocked across all 7 games",
          accent: "#D4A24A",
          variant: "bundle",
        },
      ),
    [runPurchase, elu],
  );

  const onBuySingle = useCallback(
    (slug: string) => {
      const game = SALIHUB_GAMES.find((g) => g.slug === slug);
      return runPurchase(
        `elu-${slug}`,
        () => purchaseEluSingle(slug),
        async () => {
          await elu.grant(slug);
        },
        {
          label: `Elite unlocked · ${game?.title ?? slug}`,
          accent: game?.accent ?? colors.brandPrimary,
        },
      );
    },
    [runPurchase, elu],
  );

  const onBuySlotBundle = useCallback(
    () =>
      runPurchase(
        "asg-bundle",
        purchaseAsgBundle,
        async () => {
          await asg.grantRemaining([...pickedSlugs, ...asg.extraSlugs]);
        },
        {
          label: "All remaining slots unlocked",
          accent: colors.brandPrimary,
          variant: "bundle",
        },
      ),
    [runPurchase, asg, pickedSlugs],
  );

  const onBuySlotSingle = useCallback(
    (slug: string) => {
      const game = SALIHUB_GAMES.find((g) => g.slug === slug);
      return runPurchase(
        `asg-${slug}`,
        () => purchaseAsgSingle(slug),
        async () => {
          await asg.grant(slug);
        },
        {
          label: `Slot unlocked · ${game?.title ?? slug}`,
          accent: game?.accent ?? colors.brandPrimary,
        },
      );
    },
    [runPurchase, asg],
  );

  // Pull back ELU / ASG non-consumables after a reinstall or on a
  // new device. On native builds this hits RevenueCat; on web /
  // Expo Go / mock it rereads the local AsyncStorage so any hook
  // that mounted before the cache finished loading refreshes.
  // Always shows a receipt toast — either "Restored X unlocks" or
  // "Nothing to restore" so the writer always gets feedback.
  const onRestore = useCallback(async () => {
    if (busy) return;
    setBusy("restore");
    try {
      const { elu: eluCount, asg: asgCount } = await restoreUnlocks();
      const total = eluCount + asgCount;
      let label: string;
      if (total === 0) {
        label = "Nothing to restore yet";
      } else {
        const parts: string[] = [];
        if (eluCount > 0) {
          parts.push(`${eluCount} Elite`);
        }
        if (asgCount > 0) {
          parts.push(`${asgCount} Slot`);
        }
        label = `Restored · ${parts.join(" + ")} unlock${total === 1 ? "" : "s"}`;
      }
      // Use the warm-gold ELU accent when Elite was restored,
      // otherwise the brand blue, otherwise a neutral muted dot.
      const accent =
        eluCount > 0
          ? "#D4A24A"
          : asgCount > 0
            ? colors.brandPrimary
            : colors.textMuted;
      setReceipt({ label, accent });
      if (Platform.OS !== "web") {
        Haptics.notificationAsync(
          total > 0
            ? Haptics.NotificationFeedbackType.Success
            : Haptics.NotificationFeedbackType.Warning,
        ).catch(() => {});
      }
    } catch (e) {
      Alert.alert(
        "Couldn't restore",
        e instanceof Error ? e.message : "Something went wrong — please try again.",
      );
    } finally {
      setBusy(null);
    }
  }, [busy]);


  const { width: W, height: H } = useWindowDimensions();
  const side = W > H && W >= 640;
  const close = () => {
    setReceipt(null);
    onClose();
  };
  const fullPrice = ELU_PRICE_SINGLE_USD * SALIHUB_GAMES.length;
  const saving = fullPrice - ELU_PRICE_BUNDLE_USD;
  const owned = new Set([...pickedSlugs, ...asg.extraSlugs]);
  const filled = SALIHUB_GAMES.filter((g) => owned.has(g.slug));
  const openCount = Math.max(0, 7 - Math.max(slotCount, filled.length));

  const bundleW = side ? Math.min(380, W * 0.42) - 40 : Math.min(W, 620) - 40;
  const tileW = (bundleW - 6 * 6 - 32) / 7;

  const bundle = (
    <View style={s.bundle}>
      <View style={s.mosaic}>
        {SALIHUB_GAMES.map((g) => (
          <Thumb key={g.slug} game={g} size={tileW} radius={10} />
        ))}
      </View>
      <Text style={s.bTitle}>Elite, every game</Text>
      <Text style={s.bSub}>Levels 10 to 12 in all seven games</Text>
      {allElu ? (
        <View style={[s.bOwned]}>
          <Feather name="check-circle" size={18} color="#9BD3AE" />
          <Text style={s.bOwnedText}>Every Elite level is yours.</Text>
        </View>
      ) : (
        <>
          <View style={s.bPriceRow}>
            <Text style={s.bPrice}>{fmtUsd(ELU_PRICE_BUNDLE_USD)}</Text>
            <Text style={s.bWas}>{fmtUsd(fullPrice)}</Text>
            <View style={s.save}>
              <Text style={s.saveText}>Save {fmtUsd(saving)}</Text>
            </View>
          </View>
          <Pressable
            onPress={onBuyBundle}
            disabled={!!busy}
            testID="elite-bundle-buy"
            accessibilityRole="button"
            style={({ pressed }) => [s.bCta, { opacity: busy && busy !== "elu-bundle" ? 0.55 : pressed ? 0.85 : 1 }]}
          >
            {busy === "elu-bundle" ? (
              <ActivityIndicator color="#2B1E17" />
            ) : (
              <Text style={s.bCtaText}>Unlock everything</Text>
            )}
          </Pressable>
          <Text style={s.bFine}>Paid once. No subscription.</Text>
        </>
      )}
    </View>
  );

  const games = (
    <View>
      <View style={s.secHead}>
        <Text style={s.secTitle}>One game at a time</Text>
        <Text style={s.secNote}>{fmtUsd(ELU_PRICE_SINGLE_USD)} each</Text>
      </View>
      <View style={s.group}>
        {SALIHUB_GAMES.map((g, i) => {
          const ch = eliteChapter(g.slug);
          const has = elu.has(g.slug);
          return (
            <View key={g.slug} style={[s.row, i > 0 && s.rowLine]}>
              <Thumb game={g} size={58} />
              <View style={s.rowText}>
                <Text style={s.rowTitle}>{g.title}</Text>
                <Text style={[s.rowChapter, { color: HERO[g.slug]?.ink ?? g.accent }]}>
                  {ch.name}
                </Text>
                <Text style={s.rowLine2} numberOfLines={2}>
                  {ch.line}
                </Text>
              </View>
              {has ? (
                <Owned />
              ) : (
                <PriceButton
                  label={fmtUsd(ELU_PRICE_SINGLE_USD)}
                  tint={HERO[g.slug]?.ink ?? g.accent}
                  busy={busy === `elu-${g.slug}`}
                  disabled={!!busy}
                  onPress={() => onBuySingle(g.slug)}
                  testID={`elu-single-${g.slug}`}
                />
              )}
            </View>
          );
        })}
      </View>
      {remainingElu.length === 0 ? null : (
        <Text style={s.foot}>Levels 1 to 9 are always free in every game.</Text>
      )}
    </View>
  );

  const slots = canTopUpSlots ? (
    <View>
      <View style={s.secHead}>
        <Text style={s.secTitle}>Pick all seven</Text>
        <Text style={s.secNote}>{fmtUsd(ASG_PRICE_SINGLE_USD)} a slot</Text>
      </View>
      <View style={s.group}>
        <View style={s.slotRow}>
          {filled.map((g) => (
            <Thumb key={g.slug} game={g} size={tileW + 4} radius={11} />
          ))}
          {Array.from({ length: openCount }).map((_, i) => (
            <View key={`o${i}`} style={[s.slotOpen, { width: tileW + 4, height: tileW + 4 }]}>
              <Feather name="plus" size={14} color={hub.lineDashed} />
            </View>
          ))}
        </View>
        <Text style={s.slotText}>
          You can pick {slotCount} of 7 games. Open the rest without changing your plan.
        </Text>
        <Pressable
          onPress={onBuySlotBundle}
          disabled={!!busy}
          testID="asg-bundle-buy"
          accessibilityRole="button"
          style={({ pressed }) => [s.dark, { opacity: busy && busy !== "asg-bundle" ? 0.55 : pressed ? 0.85 : 1 }]}
        >
          {busy === "asg-bundle" ? (
            <ActivityIndicator color="#FBF3E8" />
          ) : (
            <Text style={s.darkText}>
              Open {7 - slotCount} slot{7 - slotCount === 1 ? "" : "s"} · {fmtUsd(topUpCost)}
            </Text>
          )}
        </Pressable>
        {remainingSlugs.map((g) => (
          <View key={g.slug} style={[s.row, s.rowLine]}>
            <Thumb game={g} size={44} radius={11} />
            <View style={s.rowText}>
              <Text style={s.rowTitle}>{g.title}</Text>
              <Text style={s.rowLine2}>A slot for this game only</Text>
            </View>
            <PriceButton
              label={fmtUsd(ASG_PRICE_SINGLE_USD)}
              tint={hub.ink}
              busy={busy === `asg-${g.slug}`}
              disabled={!!busy}
              onPress={() => onBuySlotSingle(g.slug)}
              testID={`asg-single-${g.slug}`}
            />
          </View>
        ))}
      </View>
    </View>
  ) : null;

  const trust = (
    <View style={s.trust}>
      <Feather name="lock" size={15} color={hub.inkMuted} />
      <Text style={s.trustText}>
        One-time purchases through your {Platform.OS === "android" ? "Google Play" : "App Store"} account.
        New phone or reinstall? Tap Restore at the top.
        {Platform.OS === "web" ? " Web preview uses a mock checkout." : ""}
      </Text>
    </View>
  );

  const header = (
    <View style={s.header}>
      <Pressable
        onPress={close}
        hitSlop={12}
        style={({ pressed }) => [s.close, { opacity: pressed ? 0.6 : 1 }]}
        testID="elite-debrief-close"
        accessibilityLabel="Close"
      >
        <Feather name="x" size={18} color={hub.ink} />
      </Pressable>
      <Pressable
        onPress={onRestore}
        disabled={!!busy}
        hitSlop={10}
        testID="elite-debrief-restore"
        accessibilityRole="button"
        accessibilityLabel="Restore purchases"
      >
        {busy === "restore" ? (
          <ActivityIndicator size="small" color={hub.brand} />
        ) : (
          <Text style={s.restore}>Restore</Text>
        )}
      </Pressable>
    </View>
  );

  const titleBlock = (
    <View style={{ marginBottom: 16 }}>
      <Text style={s.eyebrow}>SaliHub</Text>
      <Text style={s.title}>Debrief</Text>
      <Text style={s.lede}>Go further in the games you love.</Text>
    </View>
  );

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle={side ? "fullScreen" : "pageSheet"}
      supportedOrientations={[...ORIENTATIONS]}
      onRequestClose={close}
    >
      <SafeAreaView style={s.root} edges={["top", "bottom", "left", "right"]}>
        {side ? (
          <View style={{ flex: 1, flexDirection: "row" }}>
            <ScrollView
              style={{ width: Math.min(380, W * 0.42), flexGrow: 0 }}
              contentContainerStyle={s.pad}
              showsVerticalScrollIndicator={false}
            >
              {header}
              {titleBlock}
              {bundle}
              {trust}
            </ScrollView>
            <ScrollView style={{ flex: 1 }} contentContainerStyle={[s.pad, { paddingTop: 18 }]} showsVerticalScrollIndicator={false}>
              {games}
              {slots}
            </ScrollView>
          </View>
        ) : (
          <ScrollView contentContainerStyle={[s.pad, { alignSelf: "center", width: Math.min(W, 620) }]} showsVerticalScrollIndicator={false}>
            {header}
            {titleBlock}
            {bundle}
            {games}
            {slots}
            {trust}
          </ScrollView>
        )}
        {receipt ? (
          <View style={s.receipt} testID="elite-debrief-receipt" pointerEvents="none">
            <View style={[s.receiptDot, { backgroundColor: receipt.accent }]}>
              <Feather name="check" size={14} color="#fff" />
            </View>
            <Text style={s.receiptText} numberOfLines={2}>
              {receipt.label}
            </Text>
          </View>
        ) : null}
      </SafeAreaView>
    </Modal>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: hub.ground },
  pad: { paddingHorizontal: 20, paddingBottom: 32 },
  header: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingTop: 10, marginBottom: 10 },
  close: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: "rgba(58,42,34,0.08)",
    alignItems: "center",
    justifyContent: "center",
  },
  restore: { ...font.bodyHeavy, fontSize: 15, color: hub.brand },
  eyebrow: { ...font.bodyHeavy, fontSize: 13, color: hub.inkFaint },
  title: { ...font.display, fontSize: 34, color: hub.ink, marginTop: 1 },
  lede: { ...font.body, fontSize: 15, color: hub.inkMuted, marginTop: 2 },
  bundle: {
    borderRadius: 24,
    padding: 16,
    backgroundColor: "#2F221B",
    boxShadow: "0px 14px 28px rgba(58,42,34,0.26)",
  },
  mosaic: { flexDirection: "row", gap: 6, marginBottom: 16 },
  bTitle: { ...font.display, fontSize: 24, color: "#FBF3E8" },
  bSub: { ...font.body, fontSize: 14, color: "#D8C3AF", marginTop: 2 },
  bPriceRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 14, marginBottom: 14 },
  bPrice: { ...font.display, fontSize: 30, color: "#FFFFFF" },
  bWas: { ...font.bodyBold, fontSize: 15, color: "#A88E7A", textDecorationLine: "line-through" },
  save: { backgroundColor: "rgba(242,196,111,0.18)", borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
  saveText: { ...font.bodyHeavy, fontSize: 12, color: "#F2C46F" },
  bCta: { backgroundColor: "#F2C46F", borderRadius: 14, paddingVertical: 14, alignItems: "center" },
  bCtaText: { ...font.displaySemi, fontSize: 17, color: "#2B1E17" },
  bFine: { ...font.body, fontSize: 12.5, color: "#B9A08C", textAlign: "center", marginTop: 9 },
  bOwned: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 14 },
  bOwnedText: { ...font.bodyBold, fontSize: 15, color: "#DDEFE3" },
  secHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", marginTop: 26, marginBottom: 10 },
  secTitle: { ...font.displaySemi, fontSize: 20, color: hub.ink },
  secNote: { ...font.bodyBold, fontSize: 13, color: hub.inkFaint },
  group: {
    backgroundColor: hub.card,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 4,
    boxShadow: "0px 2px 10px rgba(120,60,30,0.07)",
  },
  row: { flexDirection: "row", alignItems: "center", gap: 13, paddingVertical: 11 },
  rowLine: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: hub.line },
  rowText: { flex: 1 },
  rowTitle: { ...font.displaySemi, fontSize: 16, color: hub.ink },
  rowChapter: { ...font.bodyHeavy, fontSize: 13, marginTop: 1 },
  rowLine2: { ...font.body, fontSize: 13, color: hub.inkMuted, lineHeight: 17, marginTop: 1 },
  price: { minWidth: 72, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", paddingHorizontal: 12 },
  priceText: { ...font.bodyHeavy, fontSize: 14 },
  owned: { flexDirection: "row", alignItems: "center", gap: 4 },
  ownedText: { ...font.bodyHeavy, fontSize: 13, color: OK },
  foot: { ...font.body, fontSize: 12.5, color: hub.inkFaint, marginTop: 8, marginLeft: 4 },
  slotRow: { flexDirection: "row", gap: 6, paddingTop: 12, flexWrap: "wrap" },
  slotOpen: {
    borderRadius: 11,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: hub.lineDashed,
    alignItems: "center",
    justifyContent: "center",
  },
  slotText: { ...font.body, fontSize: 14, color: hub.inkMuted, marginTop: 12, marginBottom: 12 },
  dark: { backgroundColor: hub.ink, borderRadius: 14, paddingVertical: 13, alignItems: "center", marginBottom: 8 },
  darkText: { ...font.displaySemi, fontSize: 16, color: "#FBF3E8" },
  trust: {
    flexDirection: "row",
    gap: 10,
    marginTop: 22,
    padding: 14,
    borderRadius: 16,
    backgroundColor: hub.groundDeep,
  },
  trustText: { ...font.body, flex: 1, fontSize: 13, lineHeight: 18, color: hub.inkMuted },
  receipt: {
    position: "absolute",
    top: 54,
    left: 16,
    right: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    padding: 14,
    boxShadow: "0px 14px 34px rgba(58,42,34,0.22)",
  },
  receiptDot: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  receiptText: { ...font.bodyBold, flex: 1, fontSize: 15, color: hub.ink },
});
