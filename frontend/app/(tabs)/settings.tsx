// Settings — plan / upgrade, restore purchases, security, about &
// licenses. Cloud sync was retired in the Sep 2026 offline-first
// cleanup; appearance moved to the Environment tab. Defaults (font,
// size, page, theme, background) moved to Fonts / Writer Prefs.

import Feather from "@react-native-vector-icons/feather";
import { useRouter } from "expo-router";
import * as Updates from "expo-updates";
import { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppHeader } from "@/src/components/app-header";
import { Paywall } from "@/src/components/paywall";
import { useT } from "@/src/i18n";
import { useBackground } from "@/src/lib/background";
import { useEntitlements } from "@/src/lib/entitlements";
import { iap, TIER_INFO, useStorePrices } from "@/src/lib/iap";
import { tierVersion } from "@/src/lib/tier";
import { useLicense } from "@/src/lib/license";
import { UpdatesStore, useUpdateReady } from "@/src/lib/updates-store";
import { mee, makeStyles, spacing, useTheme } from "@/src/theme";
import { AppScrollView as ScrollView } from "@/src/components/app-scroll-view";

// MEE accent tokens: the active version's colour (live, src/theme.ts `mee`).
const M = {
  get orange() {
    return mee.orange;
  },
  get orangeTint() {
    return mee.orangeTint;
  },
  get orangeInk() {
    return mee.orangeInk;
  },
  line: "#E9E2D8",
};

// Settings reads as one centred column; wide screens (phone held
// sideways, iPad, tablets) keep it to a comfortable reading width and
// stay clear of the notch / camera cut-out.
const MAX_W = 760;

export default function SettingsScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();
  const short = winH < 500 && winW > winH;
  const router = useRouter();
  const ent = useEntitlements();
  const { bg } = useBackground();
  const t = useT();
  const priceOf = useStorePrices();
  const [showPaywall, setShowPaywall] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const updateReady = useUpdateReady();
  const _lic = useLicense();
  void _lic;

  // Trial banner retired (June 2026) — the docs/words counter felt like
  // surveillance on writers' own devices. An upgrade-trial pill that
  // shows only "N days left" can slot back in here when we wire the
  // upgrade-trial UX. `trialCountdown` intentionally kept `null` for now
  // so the settings row simply doesn't render.
  const trialCountdown: string | null = null;

  const currentPrice = ent.nextTier
    ? priceOf(TIER_INFO[ent.nextTier].productId, TIER_INFO[ent.nextTier].priceUSD)
    : "";

  const checkForUpdates = async () => {
    if (checkingUpdate) return;

    // If we've already fetched a bundle earlier this session, skip
    // the network round-trip and go straight to the reload prompt.
    if (updateReady) {
      Alert.alert(
        "Update ready",
        "A new version is downloaded and waiting. Reload now to apply it, or continue and it'll apply on next launch.",
        [
          { text: "Later", style: "cancel" },
          {
            text: "Reload now",
            style: "default",
            onPress: async () => {
              try {
                UpdatesStore.clear();
                await Updates.reloadAsync();
              } catch {
                // reload can fail on some sim/dev environments — swallow.
              }
            },
          },
        ],
      );
      return;
    }

    setCheckingUpdate(true);
    try {
      // In dev / Expo Go / web, expo-updates isn't wired to a channel.
      // Give the writer a truthful, non-scary message rather than throwing.
      if (!Updates.isEnabled) {
        Alert.alert(
          "Updates unavailable here",
          "Over-the-air updates apply to published builds. You're running a development build, so there's nothing to fetch.",
        );
        return;
      }
      const check = await Updates.checkForUpdateAsync();
      if (!check.isAvailable) {
        Alert.alert(
          "You're up to date",
          `My eScribe Engine™ v${Updates.runtimeVersion ?? "1.0.0"} — no new update available.`,
        );
        return;
      }
      await Updates.fetchUpdateAsync();
      // Flip the shared store so the Settings tab dot lights up, in
      // case the writer taps away before reloading.
      UpdatesStore.setReady(true);
      Alert.alert(
        "Update ready",
        "A new version has been downloaded. Reload now to apply it, or continue and it'll apply on next launch.",
        [
          { text: "Later", style: "cancel" },
          {
            text: "Reload now",
            style: "default",
            onPress: async () => {
              try {
                UpdatesStore.clear();
                await Updates.reloadAsync();
              } catch {
                // reload can fail on some sim/dev environments — swallow.
              }
            },
          },
        ],
      );
    } catch (e: any) {
      Alert.alert(
        "Couldn't check for updates",
        e?.message
          ? String(e.message)
          : "Something went wrong reaching the update server. Please try again later.",
      );
    } finally {
      setCheckingUpdate(false);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: bg, paddingTop: insets.top }]}>
      <AppHeader />
      <ScrollView contentContainerStyle={{ paddingBottom: short ? 90 : 120, paddingLeft: insets.left }}>
        <View style={{ width: "100%", maxWidth: MAX_W, alignSelf: "center", paddingRight: insets.right }}>
        <View style={[styles.header, short && { paddingTop: spacing.sm }]}>
          <Text style={styles.eyebrow}>{t("settings.eyebrow")}</Text>
          <Text style={styles.title}>{t("settings.title")}</Text>
          <Text style={styles.subtitle}>{t("settings.subtitle")}</Text>
        </View>

        {/* --- Basic trial countdown (shown only while the 10-day
             onboarding trial is still ticking). --- */}
        {trialCountdown ? (
          <View style={styles.trialBanner} testID="settings-trial-banner">
            <Feather name="clock" size={13} color={colors.brandPrimary} />
            <Text style={styles.trialBannerText}>
              {t("settings.trialBanner", { countdown: trialCountdown })}
            </Text>
          </View>
        ) : null}

        {/* --- Upgrade Your Editor hero card --- */}
        {ent.tier !== "carpet" ? (
          <TouchableOpacity
            style={styles.upgradeCard}
            onPress={() => setShowPaywall(true)}
            testID="setting-upgrade"
          >
            <View style={styles.upgradeIcon}>
              <Feather name="award" size={22} color={colors.onBrandPrimary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.upgradeTitle}>
                {t("settings.upgrade.title")}
              </Text>
              <Text style={styles.upgradeHint}>
                {t("settings.upgrade.hint", {
                  current: TIER_INFO[ent.tier].name,
                })}
                {ent.isTrialActive && ent.trialTier
                  ? ` · ${TIER_INFO[ent.trialTier].name} trial`
                  : ""}
                {ent.nextTier
                  ? ` · ${TIER_INFO[ent.nextTier].name} · ${currentPrice}`
                  : ""}
              </Text>
            </View>
            <Feather name="chevron-right" size={20} color={colors.onBrandPrimary} />
          </TouchableOpacity>
        ) : (
          <View style={styles.upgradeCard}>
            <View style={styles.upgradeIcon}>
              <Feather name="award" size={22} color={colors.onBrandPrimary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.upgradeTitle}>
                {t("settings.upgrade.topTitle")}
              </Text>
              <Text style={styles.upgradeHint}>
                {t("settings.upgrade.topHint")}
              </Text>
            </View>
          </View>
        )}

        <Text style={styles.sectionTitle}>{t("settings.sectionPlan")}</Text>
        <View style={styles.card}>
          <TouchableOpacity
            style={styles.row}
            onPress={async () => {
              const r = await iap.restorePurchases();
              const found = r.ok && (await iap.hasAnyPurchase());
              Alert.alert(
                t(
                  !r.ok
                    ? "versions.alerts.restoreFailedTitle"
                    : found
                      ? "versions.alerts.restoredTitle"
                      : "versions.alerts.restoredNoneTitle",
                ),
                !r.ok
                  ? t("versions.alerts.storeUnavailable")
                  : found
                    ? t("versions.alerts.restoredTier", { tier: TIER_INFO[r.tier].name })
                    : t("versions.alerts.restoredNone"),
              );
            }}
            testID="setting-restore"
          >
            <Feather name="refresh-ccw" size={16} color={colors.onSurface} />
            <View style={{ flex: 1 }}>
              <Text style={styles.rowLabel}>
                {t("settings.restore.label")}
              </Text>
              <Text style={styles.rowSubtitle}>
                {t("settings.restore.subtitle")}
              </Text>
            </View>
            <Feather name="chevron-right" size={16} color={colors.muted} />
          </TouchableOpacity>
          {/* "Preview as…" quick toggle — shown when the writer is
              currently previewing a lower tier than they own. One tap
              puts them back on their real highest tier. */}
          {ent.activeOverride && ent.activeOverride !== ent.highestOwned ? (
            <>
              <View style={styles.rowDivider} />
              <TouchableOpacity
                style={styles.row}
                onPress={async () => {
                  await ent.setActiveTier(null);
                  Alert.alert(
                    "Preview cleared",
                    `You're back on ${TIER_INFO[ent.highestOwned].name}.`,
                  );
                }}
                testID="setting-clear-preview-tier"
              >
                <Feather name="eye-off" size={16} color={colors.brandPrimary} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowLabel}>
                    Previewing as {TIER_INFO[ent.activeOverride].name}
                  </Text>
                  <Text style={styles.rowSubtitle}>
                    Tap to return to {TIER_INFO[ent.highestOwned].name}.
                  </Text>
                </View>
                <Feather name="chevron-right" size={16} color={colors.muted} />
              </TouchableOpacity>
            </>
          ) : null}
          {/* Dev-only: wipe the local paid/trial/override store so
              the paywall flow, first-run picker and tier-preview
              switch can be replayed from a clean slate. Hidden in
              production builds (__DEV__ === false). */}
          {__DEV__ ? (
            <>
              <View style={styles.rowDivider} />
              <TouchableOpacity
                style={styles.row}
                onPress={() => {
                  Alert.alert(
                    "Reset tier state?",
                    "Clears your mock paid tier, any active trial, and the preview-as-tier override. The paywall demo will replay from Blueprint on next launch.",
                    [
                      { text: "Cancel", style: "cancel" },
                      {
                        text: "Reset",
                        style: "destructive",
                        onPress: async () => {
                          await iap._devReset();
                          Alert.alert(
                            "Tier reset",
                            "You're back on Blueprint. Open Versions to pick again.",
                          );
                        },
                      },
                    ],
                  );
                }}
                testID="setting-dev-reset-tier"
              >
                <Feather
                  name="rotate-ccw"
                  size={16}
                  color={colors.error ?? colors.onSurface}
                />
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowLabel}>Reset tier (dev only)</Text>
                  <Text style={styles.rowSubtitle}>
                    Replays the paywall demo from Blueprint.
                  </Text>
                </View>
                <Feather name="chevron-right" size={16} color={colors.muted} />
              </TouchableOpacity>
            </>
          ) : null}
        </View>

        <Text style={styles.sectionTitle}>{t("settings.sectionSecurity")}</Text>
        <View style={styles.card}>
          <TouchableOpacity
            style={styles.row}
            onPress={() => router.push("/security" as any)}
            testID="setting-security"
          >
            <Feather name="lock" size={16} color={colors.brandPrimary} />
            <View style={{ flex: 1 }}>
              <Text style={styles.rowLabel}>{t("settings.lockRow.label")}</Text>
              <Text style={styles.rowValue}>
                {t("settings.lockRow.subtitle")}
              </Text>
            </View>
            <Feather name="chevron-right" size={18} color={colors.muted} />
          </TouchableOpacity>
          <View style={styles.rowDivider} />
          <TouchableOpacity
            style={styles.row}
            onPress={() => router.push("/languages" as any)}
            testID="setting-languages"
          >
            <Feather name="globe" size={16} color={colors.brandPrimary} />
            <View style={{ flex: 1 }}>
              <Text style={styles.rowLabel}>
                {t("settings.languagesRow.label")}
              </Text>
              <Text style={styles.rowValue}>
                {t("settings.languagesRow.subtitle")}
              </Text>
            </View>
            <Feather name="chevron-right" size={18} color={colors.muted} />
          </TouchableOpacity>
        </View>

        <Text style={styles.sectionTitle}>{t("settings.sectionAbout")}</Text>
        <View style={styles.card}>
          <TouchableOpacity
            style={styles.row}
            onPress={() => router.push("/preview-gallery" as any)}
            testID="setting-preview-gallery"
          >
            <Feather name="grid" size={16} color={colors.brandPrimary} />
            <View style={{ flex: 1 }}>
              <Text style={styles.rowLabel}>
                {t("settings.previewGallery.label")}
              </Text>
              <Text style={styles.rowValue}>
                {t("settings.previewGallery.subtitle")}
              </Text>
            </View>
            <Feather name="chevron-right" size={18} color={colors.muted} />
          </TouchableOpacity>
          <View style={styles.rowDivider} />
          <TouchableOpacity
            style={styles.row}
            onPress={() => router.push("/feature-card?mode=6" as any)}
            testID="setting-feature-card-6"
          >
            <Feather name="columns" size={16} color={colors.brandPrimary} />
            <View style={{ flex: 1 }}>
              <Text style={styles.rowLabel}>
                {t("settings.featureCardV6.label")}
              </Text>
              <Text style={styles.rowValue}>
                {t("settings.featureCardV6.subtitle")}
              </Text>
            </View>
            <Feather name="chevron-right" size={18} color={colors.muted} />
          </TouchableOpacity>
          <View style={styles.rowDivider} />
          <TouchableOpacity
            style={styles.row}
            onPress={() => router.push("/feature-card?mode=4" as any)}
            testID="setting-feature-card-4"
          >
            <Feather name="columns" size={16} color={colors.brandPrimary} />
            <View style={{ flex: 1 }}>
              <Text style={styles.rowLabel}>
                {t("settings.featureCardV4.label")}
              </Text>
              <Text style={styles.rowValue}>
                {t("settings.featureCardV4.subtitle")}
              </Text>
            </View>
            <Feather name="chevron-right" size={18} color={colors.muted} />
          </TouchableOpacity>
          <View style={styles.rowDivider} />
          <TouchableOpacity
            style={styles.row}
            onPress={() => router.push("/licenses")}
            testID="setting-licenses"
          >
            <Feather name="file-text" size={16} color={colors.brandPrimary} />
            <View style={{ flex: 1 }}>
              <Text style={styles.rowLabel}>
                {t("settings.licensesRow.label")}
              </Text>
              <Text style={styles.rowValue}>
                {t("settings.licensesRow.subtitle")}
              </Text>
            </View>
            <Feather name="chevron-right" size={18} color={colors.muted} />
          </TouchableOpacity>
          <View style={styles.rowDivider} />
          <TouchableOpacity
            style={styles.row}
            onPress={checkForUpdates}
            disabled={checkingUpdate}
            testID="setting-check-updates"
          >
            <Feather name="download-cloud" size={16} color={colors.brandPrimary} />
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Text style={styles.rowLabel}>
                  {t("settings.updatesRow.label")}
                </Text>
                {updateReady ? (
                  <View style={styles.updatePill} testID="setting-update-pill">
                    <Text style={styles.updatePillText}>
                      {t("settings.updatesRow.readyPill")}
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text style={styles.rowValue}>
                {checkingUpdate
                  ? t("common.loading")
                  : updateReady
                    ? t("settings.updatesRow.subtitleDownloaded")
                    : t("settings.updatesRow.subtitleIdle")}
              </Text>
            </View>
            {checkingUpdate ? (
              <ActivityIndicator accessibilityLabel="Loading" size="small" color={colors.brandPrimary} />
            ) : (
              <Feather name="chevron-right" size={18} color={colors.muted} />
            )}
          </TouchableOpacity>
          <View style={styles.rowDivider} />
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowLabel}>{t("settings.appRow.label")}</Text>
              <Text style={styles.rowValue}>{t("settings.appRow.value")}</Text>
            </View>
          </View>
          <View style={styles.rowDivider} />
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowLabel}>
                {t("settings.appBuild.label")}
              </Text>
              <Text style={styles.rowValue}>
                1.0.0 (semantic build; separate from the tier version)
              </Text>
            </View>
          </View>
          <View style={styles.rowDivider} />
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowLabel}>
                {t("settings.tierVersion.label")}
              </Text>
              <Text style={styles.rowValue}>
                {TIER_INFO[ent.tier].name} · {tierVersion(ent.tier)}
              </Text>
            </View>
          </View>
        </View>

        <Text style={styles.sectionTitle}>{t("settings.sectionNavigate")}</Text>
        <View style={styles.card}>
          <TouchableOpacity
            style={styles.row}
            onPress={() => router.push("/start" as any)}
            testID="settings-return-start"
          >
            <Feather name="log-in" size={16} color={colors.onSurface} />
            <View style={{ flex: 1 }}>
              <Text style={styles.rowLabel}>
                {t("settings.returnToStart.label")}
              </Text>
              <Text style={styles.rowSubtitle}>
                {t("settings.returnToStart.subtitle")}
              </Text>
            </View>
            <Feather name="chevron-right" size={16} color={colors.muted} />
          </TouchableOpacity>
        </View>

        <View style={styles.aboutBox}>
          <Feather name="info" size={16} color={colors.brandPrimary} />
          <Text style={styles.aboutText}>
            {t("settings.aboutCopy", {
              formats: t("settings.aboutFormats"),
            })}
          </Text>
        </View>

        <View style={styles.copyrightBox}>
          <Text style={styles.copyrightText}>{t("settings.copyright")}</Text>
          <TouchableOpacity
            onPress={() => Linking.openURL("https://www.gcazone.com")}
            hitSlop={8}
            testID="setting-gca-link"
          >
            <Text style={styles.copyrightLink}>
              {t("settings.copyrightSite")}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => router.push("/eula" as any)}
            hitSlop={8}
            testID="setting-eula-link"
          >
            <Text style={styles.copyrightEulaLink}>
              {t("settings.copyrightEula")}
            </Text>
          </TouchableOpacity>
        </View>
        </View>
      </ScrollView>

      <Modal
        visible={showPaywall}
        transparent
        animationType="slide"
        onRequestClose={() => setShowPaywall(false)}
      >
        <Paywall visible={showPaywall} onClose={() => setShowPaywall(false)} />
      </Modal>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  container: { flex: 1, backgroundColor: colors.surface },
  header: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.xl,
    paddingBottom: spacing.lg,
  },
  eyebrow: {
    color: colors.brandPrimary,
    fontSize: 11,
    letterSpacing: 2,
    fontWeight: "600",
    marginBottom: 6,
  },
  title: { color: colors.onSurface, fontSize: 30, fontWeight: "700", letterSpacing: -0.5 },
  subtitle: { color: colors.muted, fontSize: 13, marginTop: 4, lineHeight: 18 },

  upgradeCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    marginHorizontal: spacing.xl,
    padding: spacing.lg,
    borderRadius: 22,
    backgroundColor: M.orange,
  },
  upgradeIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: "rgba(255,255,255,0.18)",
    alignItems: "center",
    justifyContent: "center",
  },
  upgradeTitle: { color: colors.onBrandPrimary, fontSize: 17, fontWeight: "700" },
  upgradeHint: { color: colors.onBrandPrimary, opacity: 0.85, fontSize: 12, marginTop: 3 },

  trialBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: spacing.xl,
    marginBottom: spacing.sm,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.brandPrimary,
    backgroundColor: colors.brandTertiary,
  },
  trialBannerText: {
    color: colors.onBrandTertiary,
    fontSize: 12,
    flex: 1,
    lineHeight: 17,
  },
  trialBannerBold: {
    fontWeight: "700",
    color: colors.brandPrimary,
  },

  sectionTitle: {
    color: colors.muted,
    fontSize: 11,
    letterSpacing: 2,
    fontWeight: "600",
    paddingHorizontal: spacing.xl,
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
  },
  card: {
    backgroundColor: "rgba(255,255,255,0.78)",
    marginHorizontal: spacing.xl,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: M.line,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md + 2,
    gap: spacing.md,
  },
  rowDivider: { height: StyleSheet.hairlineWidth, backgroundColor: M.line, marginLeft: 48 },
  rowLabel: { color: colors.onSurface, fontSize: 15, fontWeight: "500" },
  rowSubtitle: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 16,
    marginTop: 2,
  },
  rowValue: { color: colors.muted, fontSize: 13, marginTop: 2 },
  updatePill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: "#E53935",
  },
  updatePillText: {
    color: "#FFFFFF",
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 0.6,
  },
  aboutBox: {
    flexDirection: "row",
    gap: spacing.sm,
    marginHorizontal: spacing.xl,
    marginTop: spacing.xl,
    padding: spacing.lg,
    borderRadius: 18,
    backgroundColor: M.orangeTint,
  },
  aboutText: { flex: 1, color: M.orangeInk, fontSize: 13, lineHeight: 19 },
  aboutBold: { fontWeight: "700" },
  copyrightBox: {
    alignItems: "center",
    justifyContent: "center",
    marginTop: spacing.xl,
    paddingBottom: spacing.lg,
    gap: 4,
  },
  copyrightText: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: "500",
    letterSpacing: 0.5,
  },
  copyrightLink: {
    color: colors.brandPrimary,
    fontSize: 12,
    fontWeight: "600",
    textDecorationLine: "underline",
  },
  copyrightEulaLink: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.4,
    textDecorationLine: "underline",
    marginTop: 2,
  },
}));
