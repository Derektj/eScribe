// Languages — tier-agnostic language-profile setup screen.
// -----------------------------------------------------------------
// Dedicated /languages route. Renders all 10 profiles (8 live + 2
// reserved) as cards. The writer picks one as their active
// language; picking a live profile loads that dictionary into the
// spellcheck engine and persists the choice via AsyncStorage.
//
// Tier info is visible on each card but NOT enforced here — any
// live profile can be chosen at any tier because the screen is a
// setup selection, not a paywall surface.

import Feather from "@react-native-vector-icons/feather";
import { router, Stack } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useT } from "@/src/i18n";
import {
  LANGUAGE_PROFILES,
  LanguageProfile,
  useActiveLanguageProfile,
  useKeyboardAvailability,
} from "@/src/lib/language-profiles";
import { TIER_INFO } from "@/src/lib/iap";
import { tierVersion } from "@/src/lib/tier";
import { colors } from "@/src/theme";

// Legacy static tier label map — keeps acting as a fallback when a
// catalog is missing a specific tier. i18n `t()` takes precedence.
const TIER_LABEL_FALLBACK: Record<string, string> = {
  blueprint: "Blueprint",
  author: "Author",
  studio: "Studio",
  carpet: "Carpet",
};

export default function LanguagesScreen() {
  const t = useT();
  const api = useActiveLanguageProfile();
  const kb = useKeyboardAvailability();

  // Stat: how many profiles are live vs reserved, computed once.
  const [liveCount, blankCount] = useMemo(() => {
    let live = 0;
    let blank = 0;
    for (const p of LANGUAGE_PROFILES) {
      if (p.status === "live") live += 1;
      else blank += 1;
    }
    return [live, blank] as const;
  }, []);

  const handleActivate = useCallback(
    async (profile: LanguageProfile) => {
      if (profile.status !== "live") return;
      if (!api.isUnlocked(profile.id)) {
        // Languages open with their version.
        const tierName = TIER_INFO[profile.slatedTier].name;
        Alert.alert(
          t("languages.lockedTitle", { language: profile.name, tier: tierName }),
          t("languages.lockedBody", {
            language: profile.name,
            tier: tierName,
            version: tierVersion(profile.slatedTier),
          }),
          [
            { text: t("languages.lockedNotNow"), style: "cancel" },
            {
              text: t("languages.lockedSeeVersions"),
              onPress: () => router.push("/versions?firstRun=0" as any),
            },
          ],
        );
        return;
      }
      await api.setActive(profile.id);
    },
    [api, t],
  );

  const openDeviceSettings = useCallback(async () => {
    try {
      await Linking.openSettings();
      setTimeout(kb.refresh, 1000);
    } catch {
      Alert.alert(
        t("languages.cantOpenSettingsTitle"),
        t("languages.cantOpenSettingsBody"),
      );
    }
  }, [kb, t]);

  return (
    <SafeAreaView style={styles.screen} edges={["top", "bottom"]}>
      <Stack.Screen
        options={{
          headerShown: true,
          title: t("languages.screenTitle"),
          headerStyle: { backgroundColor: colors.surface },
          headerTitleStyle: { color: colors.onSurface, fontWeight: "800" },
          headerTintColor: colors.brandPrimary,
        }}
      />

      <ScrollView
        contentContainerStyle={styles.body}
        showsVerticalScrollIndicator={false}
      >
        {/* Hero */}
        <View style={styles.hero}>
          <Text style={styles.eyebrow}>{t("languages.eyebrow")}</Text>
          <Text style={styles.title}>{t("languages.title")}</Text>
          <Text style={styles.subtitle}>{t("languages.subtitle")}</Text>
          <View style={styles.statsRow}>
            <View style={styles.statChip}>
              <View
                style={[styles.statDot, { backgroundColor: colors.success }]}
              />
              <Text style={styles.statText}>
                {t("languages.statLive", { count: liveCount })}
              </Text>
            </View>
            <View style={styles.statChip}>
              <View
                style={[styles.statDot, { backgroundColor: colors.muted }]}
              />
              <Text style={styles.statText}>
                {t("languages.statReserved", { count: blankCount })}
              </Text>
            </View>
          </View>
        </View>

        {/* Active banner */}
        {api.activeProfile ? (
          <View style={styles.activeBanner} testID="language-active-banner">
            <Text style={styles.activeGlyph}>{api.activeProfile.glyph}</Text>
            <View style={{ flex: 1 }}>
              <Text style={styles.activeEyebrow}>
                {t("languages.activeEyebrow")}
              </Text>
              <Text style={styles.activeName}>
                {t(`languages.name.${api.activeProfile.id}`)} · {api.activeProfile.endonym}
              </Text>
              <Text style={styles.activeHint}>{t("languages.activeHint")}</Text>
            </View>
            <Feather name="check-circle" size={22} color={colors.success} />
          </View>
        ) : api.loaded ? (
          <View style={styles.activeBannerEmpty} testID="language-no-active">
            <Feather name="flag" size={14} color={colors.muted} />
            <Text style={styles.activeEmptyText}>
              {t("languages.noneActive")}
            </Text>
          </View>
        ) : null}

        {/* Profile cards */}
        <View style={styles.grid}>
          {LANGUAGE_PROFILES.map((profile) => {
            const keyboardReady =
              profile.needsSpecialKeyboard &&
              profile.spellcheckCode != null &&
              kb.detected.has(profile.spellcheckCode);
            return (
              <ProfileCard
                key={profile.id}
                profile={profile}
                isActive={api.activeId === profile.id}
                locked={profile.status === "live" && !api.isUnlocked(profile.id)}
                keyboardReady={keyboardReady}
                onActivate={() => handleActivate(profile)}
                onOpenKeyboardSettings={openDeviceSettings}
                t={t}
              />
            );
          })}
        </View>

        {/* Footer explainer */}
        <View style={styles.footer}>
          <Feather name="info" size={11} color={colors.muted} />
          <Text style={styles.footerText}>{t("languages.footer")}</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

// -----------------------------------------------------------------
// ProfileCard — one row in the grid.
// -----------------------------------------------------------------
type ProfileCardProps = {
  profile: LanguageProfile;
  isActive: boolean;
  // Above the writer's tier: the Activate button becomes a lock.
  locked: boolean;
  // True when the device already has a locale matching this
  // profile's language code (i.e. an OS keyboard is almost
  // certainly installed). Only meaningful for specialized-script
  // profiles — ignored for Latin profiles and blank slots.
  keyboardReady: boolean;
  onActivate: () => void;
  onOpenKeyboardSettings: () => void;
  t: (key: string, options?: object) => string;
};

function ProfileCard({
  profile,
  isActive,
  locked,
  keyboardReady,
  onActivate,
  onOpenKeyboardSettings,
  t,
}: ProfileCardProps) {
  const [expanded, setExpanded] = useState(false);

  // When the card is first selected, pop its details open so the
  // keyboard hint is immediately visible.
  useEffect(() => {
    if (isActive) setExpanded(true);
  }, [isActive]);

  const isBlank = profile.status === "blank";

  return (
    <View
      style={[
        styles.card,
        isActive && styles.cardActive,
        isBlank && styles.cardBlank,
      ]}
      testID={`language-card-${profile.id}`}
    >
      <Pressable
        onPress={() => {
          if (isBlank) return;
          setExpanded((e) => !e);
        }}
        style={styles.cardHead}
        accessibilityLabel={`${profile.name}, ${
          isBlank ? "reserved slot" : "tap to expand"
        }`}
      >
        <Text style={styles.cardGlyph}>{profile.glyph}</Text>
        <View style={{ flex: 1 }}>
          <View style={styles.cardTitleRow}>
            <Text style={styles.cardName} numberOfLines={1}>
              {t(`languages.name.${profile.id}`)}
            </Text>
            {!isBlank ? (
              <Text style={styles.cardEndonym} numberOfLines={1}>
                {profile.endonym}
              </Text>
            ) : null}
          </View>
          <View style={styles.cardChipRow}>
            <View
              style={[
                styles.statusChip,
                {
                  backgroundColor: isBlank
                    ? colors.surfaceSecondary
                    : "#E6F7EE",
                },
              ]}
            >
              <View
                style={[
                  styles.statusDot,
                  {
                    backgroundColor: isBlank ? colors.muted : colors.success,
                  },
                ]}
              />
              <Text
                style={[
                  styles.statusChipText,
                  { color: isBlank ? colors.muted : colors.success },
                ]}
              >
                {isBlank
                  ? t("languages.statusReserved")
                  : t("languages.statusLive")}
              </Text>
            </View>
            <View style={styles.tierChip}>
              <Feather name="award" size={9} color={colors.brandPrimary} />
              <Text style={styles.tierChipText}>
                {t(`languages.tier.${profile.slatedTier}`, {
                  defaultValue:
                    TIER_LABEL_FALLBACK[profile.slatedTier] ??
                    profile.slatedTier,
                })}
                {" · "}
                {tierVersion(profile.slatedTier as any)}
              </Text>
            </View>
            {profile.needsSpecialKeyboard ? (
              keyboardReady ? (
                <View style={styles.readyChip} testID={`language-${profile.id}-ready`}>
                  <Feather name="check" size={9} color={colors.success} />
                  <Text style={styles.readyChipText}>
                    {t("languages.chipKeyboardReady")}
                  </Text>
                </View>
              ) : (
                <View style={styles.scriptChip} testID={`language-${profile.id}-needs-kb`}>
                  <Feather name="type" size={9} color={colors.warning} />
                  <Text style={styles.scriptChipText}>
                    {t("languages.chipSpecialKeyboard")}
                  </Text>
                </View>
              )
            ) : null}
          </View>
        </View>
        {!isBlank ? (
          <Feather
            name={expanded ? "chevron-up" : "chevron-down"}
            size={16}
            color={colors.muted}
          />
        ) : (
          <Feather name="lock" size={14} color={colors.muted} />
        )}
      </Pressable>

      {expanded && !isBlank ? (
        <View style={styles.cardBody}>
          {profile.needsSpecialKeyboard && keyboardReady ? (
            <View style={[styles.hintBlock, styles.hintBlockReady]}>
              <Feather name="check-circle" size={12} color={colors.success} />
              <Text style={[styles.hintText, { color: colors.success }]}>
                {t("languages.readyHint", {
                  language: t(`languages.name.${profile.id}`),
                  endonym: profile.endonym,
                })}
              </Text>
            </View>
          ) : profile.keyboardHint ? (
            <View style={styles.hintBlock}>
              <Feather name="info" size={11} color={colors.muted} />
              <Text style={styles.hintText}>
                {t(`languages.keyboardHint.${profile.id}`, {
                  defaultValue: profile.keyboardHint,
                })}
              </Text>
            </View>
          ) : null}

          <View style={styles.cardActions}>
            {profile.needsSpecialKeyboard && !keyboardReady ? (
              <Pressable
                onPress={onOpenKeyboardSettings}
                style={({ pressed }) => [
                  styles.secondaryBtn,
                  { opacity: pressed ? 0.75 : 1 },
                ]}
                testID={`language-${profile.id}-keyboard`}
              >
                <Feather name="external-link" size={12} color={colors.brandPrimary} />
                <Text style={styles.secondaryBtnText}>
                  {t("common.openDeviceSettings")}
                </Text>
              </Pressable>
            ) : null}
            <Pressable
              onPress={onActivate}
              disabled={isActive}
              style={({ pressed }) => [
                styles.primaryBtn,
                {
                  backgroundColor: isActive
                    ? colors.success
                    : locked
                      ? colors.muted
                      : colors.brandPrimary,
                  opacity: isActive ? 1 : pressed ? 0.85 : 1,
                },
              ]}
              testID={`language-${profile.id}-activate`}
            >
              <Feather
                name={isActive ? "check" : locked ? "lock" : "play"}
                size={12}
                color="#fff"
              />
              <Text style={styles.primaryBtnText}>
                {isActive
                  ? t("common.active")
                  : locked
                    ? t("languages.lockedButton", { tier: TIER_INFO[profile.slatedTier].name })
                    : t("common.activate")}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {isBlank ? (
        <View style={styles.blankBody}>
          <Text style={styles.blankText}>{t("languages.reservedBody")}</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.background,
  },
  body: {
    paddingBottom: 40,
  },
  hero: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 8,
    gap: 6,
  },
  eyebrow: {
    color: colors.brandPrimary,
    fontSize: 11,
    letterSpacing: 1.6,
    fontWeight: "800",
  },
  title: {
    color: colors.onSurface,
    fontSize: 22,
    fontWeight: "800",
    letterSpacing: -0.3,
  },
  subtitle: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 2,
  },
  statsRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 8,
  },
  statChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
  },
  statDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  statText: {
    color: colors.onSurface,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.3,
  },

  // Active banner
  activeBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginHorizontal: 16,
    marginTop: 12,
    padding: 14,
    borderRadius: 14,
    backgroundColor: "#ECFDF5",
    borderWidth: 1,
    borderColor: colors.success,
  },
  activeGlyph: {
    fontSize: 30,
  },
  activeEyebrow: {
    color: colors.success,
    fontSize: 10,
    letterSpacing: 1.6,
    fontWeight: "900",
  },
  activeName: {
    color: colors.onSurface,
    fontSize: 15,
    fontWeight: "800",
    marginTop: 2,
  },
  activeHint: {
    color: colors.muted,
    fontSize: 11,
    marginTop: 2,
  },
  activeBannerEmpty: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: 16,
    marginTop: 12,
    padding: 10,
    borderRadius: 10,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: colors.border,
  },
  activeEmptyText: {
    color: colors.muted,
    fontSize: 12,
    flexShrink: 1,
  },

  // Card grid
  grid: {
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 14,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: "hidden",
  },
  cardActive: {
    borderColor: colors.success,
    borderWidth: 2,
  },
  cardBlank: {
    backgroundColor: colors.surfaceSecondary,
    borderStyle: "dashed",
  },
  cardHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  cardGlyph: {
    fontSize: 28,
    width: 36,
    textAlign: "center",
  },
  cardTitleRow: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 8,
  },
  cardName: {
    color: colors.onSurface,
    fontSize: 15,
    fontWeight: "800",
    flexShrink: 0,
  },
  cardEndonym: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: "600",
    flexShrink: 1,
  },
  cardChipRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 4,
    flexWrap: "wrap",
  },
  statusChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusChipText: {
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 0.3,
  },
  tierChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
  },
  tierChipText: {
    color: colors.brandPrimary,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.2,
  },
  scriptChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: "#FFF5E6",
    borderWidth: 1,
    borderColor: colors.warning,
  },
  scriptChipText: {
    color: colors.warning,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.2,
  },
  readyChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: "#E6F7EE",
    borderWidth: 1,
    borderColor: colors.success,
  },
  readyChipText: {
    color: colors.success,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.2,
  },

  cardBody: {
    paddingHorizontal: 14,
    paddingBottom: 12,
    gap: 10,
  },
  hintBlock: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 6,
    padding: 10,
    borderRadius: 10,
    backgroundColor: colors.surfaceSecondary,
  },
  hintBlockReady: {
    backgroundColor: "#E6F7EE",
    borderWidth: 1,
    borderColor: colors.success,
  },
  hintText: {
    color: colors.onSurface,
    fontSize: 11,
    lineHeight: 15,
    flexShrink: 1,
  },
  cardActions: {
    flexDirection: "row",
    gap: 8,
    flexWrap: "wrap",
  },
  primaryBtn: {
    flexGrow: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 10,
  },
  primaryBtnText: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 0.3,
  },
  secondaryBtn: {
    flexGrow: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.brandPrimary,
  },
  secondaryBtnText: {
    color: colors.brandPrimary,
    fontSize: 12,
    fontWeight: "800",
    letterSpacing: 0.3,
  },

  blankBody: {
    paddingHorizontal: 14,
    paddingBottom: 12,
  },
  blankText: {
    color: colors.muted,
    fontSize: 11,
    lineHeight: 15,
    fontStyle: "italic",
  },

  footer: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 6,
    paddingHorizontal: 22,
    paddingTop: 16,
  },
  footerText: {
    color: colors.muted,
    fontSize: 11,
    lineHeight: 15,
    flexShrink: 1,
  },
});

// Platform guard so Linking.openSettings() exists at TS level.
void Platform.OS;
