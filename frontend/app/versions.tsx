// Versions — full-page tier picker. Replaces the old bottom-sheet
// paywall. Two arrival modes:
//   • firstRun=1  → part of first-launch flow: no back arrow, chosen
//                    tier proceeds to /eula?mode=gate on success.
//   • firstRun=0  → opened from Home / Settings: back arrow returns,
//                    successful purchase just pops back to caller.
//
// Layout: four tier cards (Blueprint · Author · Studio · Carpet). Tap
// one to select. The NEXT pill at the footer morphs into either
//   "Buy <Tier> · $x.xx"  (if not owned)
//   "Continue with <Tier>" (if already owned, e.g. first-run w/ Blueprint)
// and is disabled until a tier is selected.

import Feather from "@react-native-vector-icons/feather";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { ActivityIndicator, Alert, Linking, Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useT } from "@/src/i18n";

import { iap, STORE_UNAVAILABLE, TIER_INFO, useStorePrices, type Tier } from "@/src/lib/iap";
import { PRIVACY_POLICY_URL } from "@/src/lib/legal";
import { useLicense } from "@/src/lib/license";
import {
  useEntitlements,
  type FeatureKey,
} from "@/src/lib/entitlements";
import { TIER_ORDER, tierRank, tierVersion } from "@/src/lib/tier";
import { colors, TIER_PALETTES } from "@/src/theme";
import { AppScrollView as ScrollView } from "@/src/components/app-scroll-view";

// ─────────────────────────────────────────────────────────────────────
// COPY MAPS — keys only. Rendered text now flows through the i18n
// catalog so tier bullets, templates and taglines translate alongside
// the rest of the UI. Order within each tier matches the shipped
// English copy.
// ─────────────────────────────────────────────────────────────────────

const TIER_FEATURES: Partial<Record<Tier, FeatureKey[]>> = {
  author: [
    "spellcheck_author",
    "themes_author",
    "app_lock",
    "sepia_theme",
    "tables",
    "rtf",
    "expanded_fonts",
    "templates_author",
    "multilingual_ui",
    "user_templates",
  ],
  studio: [
    "spellcheck_studio",
    "themes_studio",
    "focus_theme",
    "distraction_timer",
    "snippet_presets",
    "recovery_code",
    "cover_presets_device",
    "docx_import",
    "templates_studio",
    "print_ready_pdf",
    "version_history_studio",
  ],
  carpet: [
    "spellcheck_carpet",
    "themes_carpet",
    "auto_lock",
    "locked_recents_mask",
    "cover_preset_backup",
    "custom_font_upload",
    "templates_carpet",
    "advanced_snippets",
    "handwriting",
    "version_history_carpet",
  ],
};

const TIER_TAGLINE_KEY: Record<Tier, string> = {
  blueprint: "versions.tagline.blueprint",
  author: "versions.tagline.author",
  studio: "versions.tagline.studio",
  carpet: "versions.tagline.carpet",
};

// Plain-text bullets for every tier — the Blueprint card spells out
// the baseline, and the paid tiers describe what each version *adds*
// on top (same "+N" style used by the templates library bullets).
const TIER_BASELINE_KEYS: Partial<Record<Tier, string[]>> = {
  blueprint: [
    "versions.baseline.blueprint1",
    "versions.baseline.blueprint2",
    "versions.baseline.blueprint3",
    "versions.baseline.blueprint4",
    "versions.baseline.blueprint5",
    "versions.baseline.blueprint6",
    "versions.baseline.blueprint7",
  ],
  author: [
    "versions.baseline.author1",
    "versions.baseline.author2",
  ],
  studio: [
    "versions.baseline.studio1",
    "versions.baseline.studio2",
  ],
  carpet: [
    "versions.baseline.carpet1",
    "versions.baseline.carpet2",
  ],
};

const TIER_TEMPLATE_KEYS: Record<Tier, string[]> = {
  blueprint: [
    "versions.templates.blueprint1",
    "versions.templates.blueprint2",
    "versions.templates.blueprint3",
    "versions.templates.blueprint4",
    "versions.templates.blueprint5",
    "versions.templates.blueprint6",
    "versions.templates.blueprint7",
  ],
  author: [
    "versions.templates.author1",
    "versions.templates.author2",
    "versions.templates.author3",
    "versions.templates.author4",
  ],
  studio: [
    "versions.templates.studio1",
    "versions.templates.studio2",
    "versions.templates.studio3",
    "versions.templates.studio4",
  ],
  carpet: [
    "versions.templates.carpet1",
    "versions.templates.carpet2",
    "versions.templates.carpet3",
    "versions.templates.carpet4",
  ],
};

// Mid-card sub-sections (under baseline bullets, above the templates
// list). Each entry is a label key + ordered bullet keys. Only
// Blueprint carries these today — they advertise eScribe Tools and
// Navigation that ship at the baseline tier, so writers can see the
// "fat" they get on day one instead of assuming those are paid extras.
type TierSection = {
  labelKey: string;
  bulletKeys: string[];
};

const TIER_SECTIONS: Partial<Record<Tier, TierSection[]>> = {
  blueprint: [
    {
      labelKey: "versions.sections.escribeLabel",
      bulletKeys: [
        "versions.sections.escribe1",
        "versions.sections.escribe2",
        "versions.sections.escribe3",
        "versions.sections.escribe4",
        "versions.sections.escribe5",
      ],
    },
    {
      labelKey: "versions.sections.navigationLabel",
      bulletKeys: [
        "versions.sections.navigation1",
        "versions.sections.navigation2",
        "versions.sections.navigation3",
      ],
    },
  ],
  author: [
    {
      labelKey: "versions.sections.authorMultilingualLabel",
      bulletKeys: [
        "features.spellcheck_author",
        "features.multilingual_ui",
        "features.themes_author",
        "features.sepia_theme",
      ],
    },
    {
      labelKey: "versions.sections.authorToolsLabel",
      bulletKeys: [
        "features.tables",
        "features.rtf",
        "features.expanded_fonts",
        "features.templates_author",
        "features.user_templates",
        "features.app_lock",
      ],
    },
  ],
  studio: [
    {
      labelKey: "versions.sections.studioMultilingualLabel",
      bulletKeys: [
        "features.spellcheck_studio",
        "features.themes_studio",
        "features.focus_theme",
      ],
    },
    {
      labelKey: "versions.sections.studioProductionLabel",
      bulletKeys: [
        "features.docx_import",
        "features.print_ready_pdf",
        "features.templates_studio",
        "features.version_history_studio",
        "features.distraction_timer",
        "features.snippet_presets",
        "features.recovery_code",
        "features.cover_presets_device",
      ],
    },
  ],
  carpet: [
    {
      labelKey: "versions.sections.carpetMultilingualLabel",
      bulletKeys: [
        "features.spellcheck_carpet",
        "features.themes_carpet",
      ],
    },
    {
      labelKey: "versions.sections.carpetPolishLabel",
      bulletKeys: [
        "features.auto_lock",
        "features.locked_recents_mask",
        "features.cover_preset_backup",
        "features.custom_font_upload",
        "features.handwriting",
        "features.advanced_snippets",
        "features.templates_carpet",
        "features.version_history_carpet",
      ],
    },
  ],
};


export default function VersionsScreen() {
  const insets = useSafeAreaInsets();
  const t = useT();
  const ent = useEntitlements();
  const params = useLocalSearchParams<{ firstRun?: string }>();
  const isFirstRun = params?.firstRun === "1";

  // Default selection = the tier the user would most likely want:
  //   • First run  → Blueprint (starter)
  //   • Otherwise  → the tier they're currently previewing as (which
  //                  is the active override if any, else their owned
  //                  tier) so "Continue" is one tap.
  const initialSelection: Tier = isFirstRun ? "blueprint" : ent.effectiveTier;
  const [selected, setSelected] = useState<Tier | null>(initialSelection);
  const priceOf = useStorePrices();
  const [busy, setBusy] = useState(false);
  // "What does Restore Purchases do?" — small explainer popover
  // written for non-technical writers. Apple/Google require the
  // Restore button on every IAP app but almost no writer knows why
  // it's there, so this info tap sets expectations before they
  // trigger a real receipt refresh.
  const [restoreInfoOpen, setRestoreInfoOpen] = useState(false);

  // Nothing is owned until a version has actually been bought: a
  // fresh install reports "blueprint" but must still pay for it.
  const lic = useLicense();
  const ownedTier = ent.tier;
  const selectionOwned = useMemo(
    () => (selected && lic.hasLicense ? tierRank(ownedTier) >= tierRank(selected) : false),
    [selected, ownedTier, lic.hasLicense],
  );

  const proceed = useCallback(async () => {
    if (!selected || busy) return;
    setBusy(true);
    try {
      if (selectionOwned) {
        // Already own it — no purchase needed. Also set the "active
        // tier" override so the Home hero, versions pill, preview
        // gallery and tier-gated features all repaint as this tier.
        // Tapping the highest-owned tier clears the override, which
        // puts the writer back on their real tier.
        await ent.setActiveTier(selected);
        if (isFirstRun) {
          router.replace({ pathname: "/eula", params: { mode: "gate" } });
        } else {
          router.back();
        }
        return;
      }
      const r = await iap.purchaseTier(selected);
      if (!r.ok) {
        if (r.reason === "cancelled") return;
        if (r.reason === "pending") {
          Alert.alert(t("versions.alerts.pendingTitle"), t("versions.alerts.pendingBody"));
          return;
        }
        Alert.alert(
          t("versions.alerts.purchaseFailedTitle"),
          t(
            r.reason === "not_unlocked" || r.reason === "owned"
              ? "versions.alerts.tapRestore"
              : r.reason === "unavailable" || r.reason === STORE_UNAVAILABLE
                ? "versions.alerts.storeUnavailable"
                : "versions.alerts.purchaseFailedBody",
          ),
        );
        return;
      }
      // A fresh purchase always makes this the active tier — clear
      // any stale preview override that would otherwise pin the UI
      // to a lower version.
      await ent.setActiveTier(selected);
      Alert.alert(
        t("versions.alerts.unlockedTitle"),
        t("versions.alerts.unlockedBody", { tier: TIER_INFO[selected].name }),
      );
      if (isFirstRun) {
        router.replace({ pathname: "/eula", params: { mode: "gate" } });
      } else {
        router.back();
      }
    } finally {
      setBusy(false);
    }
  }, [selected, selectionOwned, isFirstRun, busy, t, ent]);

  const restore = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await iap.restorePurchases();
      // Blueprint is a paid version too, so ask whether anything was
      // bought rather than comparing against the lowest tier.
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
          : !found
          ? t("versions.alerts.restoredNone")
          : t("versions.alerts.restoredTier", { tier: TIER_INFO[r.tier].name }),
      );
      if (found && isFirstRun) {
        // Restored a real purchase during first run — carry on to EULA.
        router.replace({ pathname: "/eula", params: { mode: "gate" } });
      }
    } finally {
      setBusy(false);
    }
  }, [busy, isFirstRun, t]);

  const back = () => {
    if (isFirstRun) {
      // In first-run, back returns to /start (writer chose to look
      // through again). Never let them slip into /(tabs) without
      // picking a version.
      router.replace("/start");
    } else {
      if (router.canGoBack()) router.back();
      else router.replace("/(tabs)");
    }
  };

  const ctaLabel = (() => {
    if (!selected) return t("versions.ctaPick");
    const tierName = TIER_INFO[selected].name;
    if (selectionOwned) return t("versions.ctaContinue", { tier: tierName });
    const price = priceOf(TIER_INFO[selected].productId, TIER_INFO[selected].priceUSD);
    return t("versions.ctaBuy", { tier: tierName, price });
  })();

  // Live "preview tier" — the whole intro block re-paints in this
  // tier's palette the moment a writer taps a card. Falls back to
  // their currently-active (possibly-overridden) tier when no
  // selection exists — in practice we pre-seed `selected` on mount
  // so this is a belt-and-braces fallback.
  const previewTier: Tier = selected ?? ent.effectiveTier ?? "blueprint";
  const previewPalette = TIER_PALETTES[previewTier];
  const previewName = TIER_INFO[previewTier].name;
  const previewVersion = tierVersion(previewTier);
  const previewTagline = t(TIER_TAGLINE_KEY[previewTier]);

  return (
    <View
      style={[
        styles.wrap,
        {
          paddingTop: insets.top + 12,
          paddingBottom: Math.max(insets.bottom, 20),
        },
      ]}
      testID="versions-screen"
    >
      <View style={styles.header}>
        <TouchableOpacity
          onPress={back}
          hitSlop={12}
          style={styles.headerBtn}
          testID="versions-back"
        >
          <Feather
            name={isFirstRun ? "arrow-left" : "x"}
            size={22}
            color={colors.onSurface}
          />
        </TouchableOpacity>
        <View style={{ flex: 1 }} />
      </View>

      <View style={styles.introBlock}>
        <View
          style={[
            styles.previewChip,
            { backgroundColor: previewPalette.brandTertiary },
          ]}
        >
          <View
            style={[
              styles.previewChipDot,
              { backgroundColor: previewPalette.brandPrimary },
            ]}
          />
          <Text
            style={[
              styles.previewChipText,
              { color: previewPalette.onBrandTertiary },
            ]}
            numberOfLines={1}
          >
            {isFirstRun
              ? t("versions.eyebrowFirstRun")
              : `${t("versions.eyebrow")} · ${previewVersion} ${previewName}`}
          </Text>
        </View>
        <Text style={styles.title}>
          {isFirstRun ? t("versions.titleFirstRun") : previewName}
        </Text>
        <Text style={styles.subtitle} numberOfLines={2}>
          {isFirstRun
            ? t("versions.subtitleFirstRun")
            : // Returning user: subtitle now reflects the SELECTED tier's
              // tagline so tapping another card gives immediate preview
              // feedback. The "You own X" context still lives on each card
              // via the owned chip + is clear from the footer CTA.
              previewTagline}
        </Text>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator
      >
        {TIER_ORDER.map((tier) => {
          const owned = lic.hasLicense && tierRank(ownedTier) >= tierRank(tier);
          const isSelected = selected === tier;
          const bullets = TIER_FEATURES[tier] ?? [];
          const baselineKeys = TIER_BASELINE_KEYS[tier] ?? [];
          const templateKeys = TIER_TEMPLATE_KEYS[tier] ?? [];
          const sections = TIER_SECTIONS[tier] ?? [];
          const version = tierVersion(tier);
          const price = priceOf(TIER_INFO[tier].productId, TIER_INFO[tier].priceUSD);
          // Per-tier palette drives every accent on this card — the
          // version chip fill, the selection border, the bullet ticks,
          // the price colour, and the "templates included" eyebrow.
          // Match to the tinting the writer sees inside the tabs once
          // they've bought this version.
          const palette = TIER_PALETTES[tier];
          return (
            <TouchableOpacity
              key={tier}
              activeOpacity={0.85}
              onPress={() => setSelected(tier)}
              style={[
                styles.card,
                isSelected && styles.cardSelected,
                isSelected && { borderColor: palette.brandPrimary },
                { backgroundColor: isSelected ? palette.brandTertiary : "rgba(255,255,255,0.55)" },
              ]}
              testID={`versions-card-${tier}`}
            >
              <View style={styles.cardHead}>
                <View style={{ flex: 1 }}>
                  <View style={styles.cardNameRow}>
                    <Text style={styles.cardName}>{TIER_INFO[tier].name}</Text>
                    <View
                      style={[
                        styles.versionChip,
                        { backgroundColor: palette.brandTertiary },
                      ]}
                    >
                      <Text
                        style={[
                          styles.versionChipText,
                          { color: palette.onBrandTertiary },
                        ]}
                      >
                        {version}
                      </Text>
                    </View>
                    {tier === "blueprint" ? (
                      <View style={styles.starterChip}>
                        <Text style={styles.starterChipText}>{t("versions.starterChip")}</Text>
                      </View>
                    ) : null}
                    {owned ? (
                      <View style={styles.ownedChip}>
                        <Feather name="check" size={9} color={colors.onSuccess} />
                        <Text style={styles.ownedChipText}>{t("versions.ownedChip")}</Text>
                      </View>
                    ) : null}
                  </View>
                  {/* Tagline moved out of the card — the intro block
                      above already shows the selected tier's tagline
                      as its subtitle, so repeating it here only
                      stretched the card off-screen on Blueprint. */}
                </View>
                <View style={styles.priceBox}>
                  <Text
                    style={[styles.priceMain, { color: palette.brandPrimary }]}
                  >
                    {price}
                  </Text>
                  <Text style={styles.priceHint}>{t("versions.oneTime")}</Text>
                </View>
              </View>

              {baselineKeys.length > 0 ? (
                <View style={styles.bulletBox}>
                  {baselineKeys.map((bKey) => {
                    const b = t(bKey);
                    const previewLinkLabel = t("versions.previewGalleryLinkText");
                    // Special-case the Preview Gallery bullet: tap the
                    // translated "Preview Gallery" words to jump
                    // straight into the version-grouped gallery.
                    const previewLink = b.includes(previewLinkLabel);
                    if (previewLink) {
                      const [prefix] = b.split(previewLinkLabel);
                      return (
                        <View key={bKey} style={styles.bulletRow}>
                          <Feather
                            name="check"
                            size={13}
                            color={palette.brandPrimary}
                          />
                          <Text style={styles.bulletText}>
                            {prefix}
                            <Text
                              style={[
                                styles.bulletLink,
                                { color: palette.brandPrimary },
                              ]}
                              onPress={() =>
                                router.push(
                                  `/preview-gallery?from=versions` as any,
                                )
                              }
                              testID={`versions-${tier}-open-gallery`}
                            >
                              {previewLinkLabel}
                            </Text>
                          </Text>
                        </View>
                      );
                    }
                    return (
                      <View key={bKey} style={styles.bulletRow}>
                        <Feather
                          name="check"
                          size={13}
                          color={palette.brandPrimary}
                        />
                        <Text style={styles.bulletText}>{b}</Text>
                      </View>
                    );
                  })}
                </View>
              ) : null}

              {bullets.length > 0 && sections.length === 0 ? (
                <View style={styles.bulletBox}>
                  {bullets.map((f) => (
                    <View key={f} style={styles.bulletRow}>
                      <Feather
                        name="check"
                        size={13}
                        color={palette.brandPrimary}
                      />
                      <Text style={styles.bulletText}>{t(`features.${f}`)}</Text>
                    </View>
                  ))}
                </View>
              ) : null}

              {sections.map((section) => (
                <View key={section.labelKey} style={styles.sectionBox}>
                  <Text
                    style={[
                      styles.sectionLabel,
                      { color: palette.brandPrimary },
                    ]}
                  >
                    {t(section.labelKey)}
                  </Text>
                  {section.bulletKeys.map((bKey) => (
                    <View key={bKey} style={styles.bulletRow}>
                      <Feather
                        name="check"
                        size={13}
                        color={palette.brandPrimary}
                      />
                      <Text style={styles.bulletText}>{t(bKey)}</Text>
                    </View>
                  ))}
                </View>
              ))}

              {templateKeys.length > 0 ? (
                <View style={styles.templatesBox}>
                  <Text
                    style={[
                      styles.templatesLabel,
                      { color: palette.brandPrimary },
                    ]}
                  >
                    {tier === "blueprint"
                      ? t("versions.templatesIncluded", { version: version.toUpperCase() })
                      : t("versions.newTemplates", { version: version.toUpperCase() })}
                  </Text>
                  <View style={styles.templatesGrid}>
                    {templateKeys.map((nameKey) => (
                      <View key={nameKey} style={styles.templateRow}>
                        <Feather
                          name={owned ? "check-circle" : "lock"}
                          size={11}
                          color={owned ? palette.brandPrimary : colors.muted}
                          style={styles.templateIcon}
                        />
                        <Text style={styles.templateText}>{t(nameKey)}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              ) : null}
            </TouchableOpacity>
          );
        })}

        <View style={styles.restoreRow}>
          <TouchableOpacity
            onPress={restore}
            style={styles.restoreBtn}
            disabled={busy}
            testID="versions-restore"
          >
            <Feather name="refresh-cw" size={12} color={colors.brandPrimary} />
            <Text style={styles.restoreBtnText}>{t("versions.restoreCta")}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => setRestoreInfoOpen(true)}
            style={styles.restoreInfoBtn}
            hitSlop={10}
            accessibilityLabel="What does Restore Purchases do?"
            testID="versions-restore-info"
          >
            <Feather
              name="help-circle"
              size={16}
              color={colors.brandPrimary}
            />
          </TouchableOpacity>
        </View>
        <Text style={styles.footNote}>
          {t("versions.footNote")}
        </Text>
        {/* Terms and privacy must be readable before paying. */}
        <View style={styles.legalRow}>
          <TouchableOpacity
            onPress={() => router.push("/eula" as any)}
            hitSlop={8}
            accessibilityRole="link"
            testID="versions-eula-link"
          >
            <Text style={styles.legalLink}>{t("settings.copyrightEula")}</Text>
          </TouchableOpacity>
          {PRIVACY_POLICY_URL ? (
            <TouchableOpacity
              onPress={() => Linking.openURL(PRIVACY_POLICY_URL)}
              hitSlop={8}
              accessibilityRole="link"
              testID="versions-privacy-link"
            >
              <Text style={styles.legalLink}>{t("settings.privacyPolicy")}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </ScrollView>

      <View style={styles.footerBar}>
        <TouchableOpacity
          style={[
            styles.ctaPill,
            (!selected || busy) && styles.ctaPillDisabled,
            // Tint the CTA to match the selected tier — reinforces
            // "you're about to buy THIS version" visually.
            selected && !busy
              ? { backgroundColor: TIER_PALETTES[selected].brandPrimary }
              : null,
          ]}
          disabled={!selected || busy}
          onPress={proceed}
          testID="versions-cta"
        >
          {busy ? (
            <ActivityIndicator color={colors.onBrandPrimary} />
          ) : (
            <>
              <Feather
                name={
                  !selected
                    ? "chevrons-right"
                    : selectionOwned
                      ? "arrow-right"
                      : "shopping-cart"
                }
                size={15}
                color={
                  !selected ? colors.muted : colors.onBrandPrimary
                }
              />
              <Text
                style={[
                  styles.ctaPillText,
                  !selected && styles.ctaPillTextDisabled,
                ]}
              >
                {ctaLabel}
              </Text>
            </>
          )}
        </TouchableOpacity>
      </View>

      {/* Info popover — explains Restore Purchases in plain English.
          Kept as a centered card (not a bottom sheet) so it feels
          like a tooltip rather than another buy step. */}
      <Modal
        visible={restoreInfoOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setRestoreInfoOpen(false)}
      >
        <Pressable
          style={infoStyles.backdrop}
          onPress={() => setRestoreInfoOpen(false)}
          testID="restore-info-backdrop"
        >
          <Pressable style={infoStyles.card} onPress={() => {}}>
            <View style={infoStyles.iconWrap}>
              <Feather
                name="help-circle"
                size={22}
                color={colors.brandPrimary}
              />
            </View>
            <Text style={infoStyles.title}>{t("versions.restoreExplainerTitle")}</Text>
            <Text style={infoStyles.body}>
              {t("versions.restoreExplainerBody")}
            </Text>
            <View style={infoStyles.bulletRow}>
              <Feather name="check" size={13} color={colors.brandPrimary} />
              <Text style={infoStyles.bulletText}>
                {t("versions.restoreExplainerBullet1")}
              </Text>
            </View>
            <View style={infoStyles.bulletRow}>
              <Feather name="check" size={13} color={colors.brandPrimary} />
              <Text style={infoStyles.bulletText}>
                {t("versions.restoreExplainerBullet2")}
              </Text>
            </View>
            <View style={infoStyles.bulletRow}>
              <Feather name="check" size={13} color={colors.brandPrimary} />
              <Text style={infoStyles.bulletText}>
                {t("versions.restoreExplainerBullet3")}
              </Text>
            </View>
            <TouchableOpacity
              style={infoStyles.gotIt}
              onPress={() => setRestoreInfoOpen(false)}
              testID="restore-info-close"
            >
              <Text style={infoStyles.gotItText}>{t("versions.restoreExplainerOk")}</Text>
            </TouchableOpacity>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    backgroundColor: "#FBF6E9",
    paddingHorizontal: 18,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingBottom: 4,
  },
  headerBtn: {
    padding: 6,
    marginLeft: -6,
  },
  introBlock: {
    marginBottom: 8,
  },
  // Live preview chip that re-paints in the currently-selected tier's
  // palette. Gives writers an instant visual confirmation that their
  // tap on a tier card actually registered — the whole header hue
  // flips to that tier's accents.
  previewChip: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    marginBottom: 6,
    maxWidth: "100%",
  },
  previewChipDot: {
    width: 7,
    height: 7,
    borderRadius: 999,
  },
  previewChipText: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1.6,
    textTransform: "uppercase",
  },
  eyebrow: {
    color: colors.brandPrimary,
    fontSize: 10,
    letterSpacing: 2,
    fontWeight: "800",
    marginBottom: 4,
  },
  title: {
    color: colors.onSurface,
    fontSize: 20,
    fontWeight: "700",
    letterSpacing: -0.3,
  },
  subtitle: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 16,
    marginTop: 2,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingTop: 4,
    paddingBottom: 20,
  },
  card: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    padding: 12,
    marginBottom: 10,
    backgroundColor: "rgba(255,255,255,0.55)",
  },
  cardSelected: {
    borderColor: colors.brandPrimary,
    borderWidth: 2,
    backgroundColor: "rgba(255,255,255,0.85)",
  },
  cardHead: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  cardNameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    flexWrap: "wrap",
  },
  cardName: {
    color: colors.onSurface,
    fontSize: 18,
    fontWeight: "700",
  },
  versionChip: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    backgroundColor: colors.brandTertiary,
  },
  versionChipText: {
    color: colors.onBrandTertiary,
    fontSize: 9,
    fontWeight: "700",
    letterSpacing: 0.5,
  },
  starterChip: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    backgroundColor: colors.success,
  },
  starterChipText: {
    color: colors.onSuccess,
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 0.8,
  },
  ownedChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    backgroundColor: colors.success,
  },
  ownedChipText: {
    color: colors.onSuccess,
    fontSize: 9,
    fontWeight: "800",
    letterSpacing: 0.6,
  },
  tagline: {
    color: colors.muted,
    fontSize: 12,
    marginTop: 4,
    lineHeight: 17,
  },
  priceBox: {
    alignItems: "flex-end",
  },
  priceMain: {
    color: colors.onSurface,
    fontSize: 22,
    fontWeight: "700",
  },
  priceHint: {
    color: colors.muted,
    fontSize: 10,
    letterSpacing: 1,
  },
  bulletBox: {
    marginTop: 8,
    gap: 4,
  },
  bulletRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  bulletText: {
    color: colors.onSurfaceSecondary,
    fontSize: 12,
    lineHeight: 16,
    flex: 1,
    flexWrap: "wrap",
  },
  bulletLink: {
    fontSize: 12,
    fontWeight: "900",
    textDecorationLine: "underline",
  },
  templatesBox: {
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
  },
  templatesLabel: {
    color: colors.brandPrimary,
    fontSize: 10,
    letterSpacing: 1.5,
    fontWeight: "700",
    marginBottom: 4,
  },
  // Two-column grid for the templates list — keeps the Blueprint
  // card above the fold on a 390×844 phone. Each cell takes just
  // under half the width (48% leaves breathing room for the
  // row gap) and rows stagger naturally via marginBottom.
  templatesGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
  },
  sectionBox: {
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
    gap: 4,
  },
  sectionLabel: {
    color: colors.brandPrimary,
    fontSize: 10,
    letterSpacing: 1.5,
    fontWeight: "700",
    marginBottom: 2,
  },
  templateRow: {
    width: "48%",
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 6,
    marginBottom: 4,
  },
  templateIcon: {
    marginTop: 2,
  },
  templateText: {
    color: colors.onSurfaceSecondary,
    fontSize: 11,
    lineHeight: 15,
    flex: 1,
    flexWrap: "wrap",
  },
  restoreRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    marginTop: 8,
  },
  restoreBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 10,
  },
  restoreBtnText: {
    color: colors.brandPrimary,
    fontSize: 12,
    fontWeight: "700",
  },
  restoreInfoBtn: {
    padding: 6,
  },
  footNote: {
    color: colors.muted,
    fontSize: 11,
    textAlign: "center",
    marginTop: 4,
  },
  legalRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    columnGap: 20,
    rowGap: 8,
    marginTop: 12,
  },
  legalLink: { color: colors.brandPrimary, fontSize: 13, fontWeight: "600", textDecorationLine: "underline" },
  footerBar: {
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
  },
  ctaPill: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 14,
    borderRadius: 999,
    backgroundColor: colors.brandPrimary,
  },
  ctaPillDisabled: {
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
  },
  ctaPillText: {
    color: colors.onBrandPrimary,
    fontSize: 15,
    fontWeight: "800",
    letterSpacing: 0.3,
  },
  ctaPillTextDisabled: {
    color: colors.muted,
  },
});


const infoStyles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  card: {
    width: "100%",
    maxWidth: 340,
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 22,
    alignItems: "stretch",
    gap: 8,
  },
  iconWrap: {
    alignSelf: "center",
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.brandTertiary,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 6,
  },
  title: {
    color: colors.onSurface,
    fontSize: 18,
    fontWeight: "800",
    textAlign: "center",
    letterSpacing: -0.3,
    marginBottom: 4,
  },
  body: {
    color: colors.onSurface,
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 6,
  },
  bulletRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    paddingVertical: 3,
  },
  bulletText: {
    color: colors.onSurfaceSecondary,
    fontSize: 12,
    lineHeight: 17,
    flex: 1,
    flexWrap: "wrap",
  },
  gotIt: {
    marginTop: 14,
    paddingVertical: 12,
    borderRadius: 999,
    backgroundColor: colors.brandPrimary,
    alignItems: "center",
  },
  gotItText: {
    color: colors.onBrandPrimary,
    fontSize: 14,
    fontWeight: "800",
    letterSpacing: 0.4,
  },
});
