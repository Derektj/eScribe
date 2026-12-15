// Start — the branded landing screen shown on EVERY app launch.
//
// Layout (June 2026 clean rebuild):
//   ┌─────────────────────────────┐
//   │       MEE™ logo             │
//   │    My eScribe Engine        │
//   │  FREE · OPEN-SOURCE FONTS · │
//   │           OFFLINE           │
//   │                             │
//   │  ─────                      │
//   │  Version 1.0.0              │
//   │  Brought to you by GCA      │
//   │  www.gcazone.com            │
//   │  End-User License Agreement │
//   │                             │
//   │  ┌────────┐  ┌────────┐    │  ← Start (Home flow) · About
//   │  └────────┘  └────────┘    │
//   │  ┌────────┐  ┌────────┐    │  ← Versions · Exit
//   │  └────────┘  └────────┘    │
//   └─────────────────────────────┘
//
// Same layout for first-run and returning writers — only the Start
// pill's target differs:
//   • First-run (no license)  → Start opens /versions?firstRun=1
//   • Returning (has license) → Start opens /(tabs)
//
// Exit pill: short tap arms (3-second auto-disarm) so a second tap
// commits; long-press (450 ms) exits immediately on Android and
// minimises (no-op) on iOS where Apple forbids programmatic exit.
//
// If a Start-page lock (PIN / passcode) is configured, the "Enter
// PIN / Passcode" unlock pill appears above the 2x2 grid.

import Feather from "@react-native-vector-icons/feather";
import Constants from "expo-constants";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import RetroCarIcon from "@/src/components/retro-car-icon";
import { hapticHorn } from "@/src/games/space/haptics";
import { useEngineChime } from "@/src/utils/engine-chime";
import {
  ActivityIndicator,
  BackHandler,
  Linking,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { TypewriterMark } from "@/src/components/typewriter-mark";
import { LanguageProfilePicker } from "@/src/components/language-profile-picker";
import { TIER_INFO } from "@/src/lib/iap";
import { useLicense } from "@/src/lib/license";
import { tierVersion } from "@/src/lib/tier";
import {
  attemptRecovery,
  attemptUnlock,
  hasRecoveryCode,
  MAX_ATTEMPTS,
  readSecurity,
  unlockWithDevice,
  type SecurityConfig,
} from "@/src/lib/security";
import { useT } from "@/src/i18n";
import { colors } from "@/src/theme";

const GCA_URL = "https://www.gcazone.com";
// iOS forbids programmatic exit, so the pill just reads "Minimize"
// there (writer uses the home indicator manually). Everywhere else
// short-tap arms + second tap or long-press quits.
function useExitLabel() {
  const t = useT();
  return Platform.OS === "ios" ? t("start.minimize") : t("start.exit");
}

function formatLockTimeLeft(untilMs: number): string {
  const s = Math.max(0, Math.round((untilMs - Date.now()) / 1000));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, "0")}`;
}

export default function StartScreen() {
  const insets = useSafeAreaInsets();
  const t = useT();
  const EXIT_LABEL = useExitLabel();
  const lic = useLicense();
  const [sec, setSec] = useState<SecurityConfig>({
    mode: "none",
    hint: "",
    attempts: 0,
    lockUntil: 0,
  });
  const [unlocked, setUnlocked] = useState(false);
  const [unlockOpen, setUnlockOpen] = useState(false);
  const [exitArmed, setExitArmed] = useState(false);
  // Language profile picker — opened by the globe chip.
  const [showLangPicker, setShowLangPicker] = useState(false);
  // Engine-start chime player — the audio half of the retro-car
  // Start pill tap ritual. Paired with `hapticHorn()` below.
  const playEngineChime = useEngineChime();

  const version =
    (Constants.expoConfig?.version ??
      // @ts-expect-error Constants.manifest is loose typed on older SDKs
      Constants.manifest?.version ??
      "1.0.0") as string;

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      (async () => {
        const cfg = await readSecurity();
        if (alive) setSec(cfg);
      })();
      return () => {
        alive = false;
      };
    }, []),
  );

  // ─── Auto-disarm the Exit pill after 3s so a stray tap doesn't
  //     leave the app in "one tap to quit" state indefinitely.
  useEffect(() => {
    if (!exitArmed) return;
    const t = setTimeout(() => setExitArmed(false), 3000);
    return () => clearTimeout(t);
  }, [exitArmed]);

  const locked = sec.mode !== "none" && !unlocked;

  // ─── Actions ────────────────────────────────────────────────────

  const goStart = () => {
    // First-time writers have no license — send them into the buy
    // flow (Versions). Returning writers with a license have the
    // engine already running, so "Start" fires them straight into
    // Drive (the template picker) — pick a template → Go.
    if (lic.loading) return;
    // Beep-beep + vroom! The retro-car pill lives on this handler,
    // so we fire the horn haptic AND the short engine-start chime
    // every tap. Writers without a license still get the full
    // ritual — treat it as "the engine's ready, time to buy a tier
    // so you can actually drive it."
    hapticHorn();
    playEngineChime();
    if (lic.hasLicense) {
      router.replace("/(tabs)");
    } else {
      router.push("/versions?firstRun=1" as any);
    }
  };

  // "Kick Start" (middle centre pill) is for licensed writers who
  // want to jump past the template picker and go straight to their
  // existing documents — the Documents tab is step 1 of the tab
  // row. Without a license we fall back to the version-pick flow
  // for parity with goStart().
  const goKickStart = () => {
    if (lic.loading) return;
    if (lic.hasLicense) {
      router.replace("/(tabs)/documents");
    } else {
      router.push("/versions?firstRun=1" as any);
    }
  };

  const goAbout = () => router.push("/about" as any);

  const goVersions = () => {
    // If the writer has no license we treat this as a first-run
    // pick — no back arrow, forces them through the EULA gate.
    if (!lic.loading && !lic.hasLicense) {
      router.push("/versions?firstRun=1" as any);
    } else {
      router.push("/versions?firstRun=0" as any);
    }
  };

  const openGca = () => {
    Linking.openURL(GCA_URL).catch(() => {});
  };

  const commitExit = () => {
    if (Platform.OS === "web") {
      const w: any = globalThis as any;
      if (w?.window?.close) w.window.close();
      if (w?.history?.length > 1) w.history.back();
      return;
    }
    if (Platform.OS === "android") {
      BackHandler.exitApp();
      return;
    }
    // iOS: Apple forbids programmatic exit; there is no way to
    // background from JS. The Minimize label sets the writer's
    // expectation so they can hit the home indicator manually.
  };

  const onExitPress = () => {
    if (exitArmed) {
      commitExit();
      setExitArmed(false);
    } else {
      setExitArmed(true);
    }
  };

  const onExitLongPress = () => commitExit();

  // Pill & hint labels — pull from i18n so a writer who switched
  // their language profile sees "Starten", "開始", etc. instead of
  // the baseline English.
  const startPillLabel = lic.loading
    ? t("start.loading")
    : t("start.start");

  const startPillHint = lic.loading
    ? t("start.checkingKit")
    : lic.hasLicense
      ? t("start.kickStart")
      : t("start.pickVersion");

  return (
    <View
      style={[
        styles.wrap,
        {
          paddingTop: insets.top,
          paddingBottom: Math.max(insets.bottom, 20),
        },
      ]}
      testID="start-screen"
    >
      <View style={styles.content}>
        <TypewriterMark title={t("start.title")} titleStyle={styles.name} />
        <Text style={styles.tagline}>{t("start.tagline")}</Text>

        {/* Owned-tier chip — only shown for licensed writers so they
            can see what they own at a glance without opening the
            Versions page. First-run writers see nothing here. */}
        {!lic.loading && lic.hasLicense ? (
          <View style={styles.ownedChip} testID="start-owned-chip">
            <Feather name="check" size={10} color={colors.onSuccess} />
            <Text style={styles.ownedChipText}>
              {TIER_INFO[lic.paidTier].name} · {t("versions.ownedChip")}
            </Text>
          </View>
        ) : null}

        <View style={styles.rule} />
        <Text style={styles.version} testID="start-version">
          {!lic.loading && lic.hasLicense
            ? `${TIER_INFO[lic.paidTier].name} · ${tierVersion(lic.paidTier)}`
            : `App build ${version}`}
        </Text>
        <Text style={styles.credit}>{t("start.credit")}</Text>
        <Pressable onPress={openGca} hitSlop={8} testID="start-website">
          <Text style={styles.website}>www.gcazone.com</Text>
        </Pressable>
        <Pressable
          onPress={() => router.push("/eula" as any)}
          hitSlop={8}
          testID="start-eula-link"
        >
          <Text style={styles.eulaLink}>{t("start.eulaLink")}</Text>
        </Pressable>
      </View>

      <View style={styles.footer}>
        {/* Unlock pill — only when a lock is configured AND the
            session hasn't unlocked yet. */}
        {locked ? (
          <TouchableOpacity
            style={styles.unlockPill}
            onPress={() => setUnlockOpen(true)}
            testID="start-pill-unlock"
          >
            <Feather name="lock" size={14} color={colors.onBrandPrimary} />
            <Text style={styles.unlockPillText}>
              Enter {sec.mode === "pin" ? "PIN" : "Passcode"}
            </Text>
          </TouchableOpacity>
        ) : null}

        <View style={styles.pillGrid}>
          {/* Row 0 — centered language chip sitting above the gap
              between Start and About. A simple globe icon is the
              universally recognized affordance for "change
              language" (seen in browsers, OS keyboards, and nearly
              every multi-language app on the planet). */}
          <TouchableOpacity
            style={styles.pillSpeaker}
            onPress={() => setShowLangPicker(true)}
            hitSlop={8}
            accessibilityLabel="Change language profile"
            testID="start-pill-globe"
          >
            <Feather
              name="globe"
              size={22}
              color={colors.brandPrimary}
            />
          </TouchableOpacity>

          {/* Row 1 — Start (primary) · About */}
          <View style={styles.pillRow}>
            <TouchableOpacity
              style={[styles.pill, styles.pillPrimary]}
              onPress={goStart}
              disabled={lic.loading}
              testID="start-pill-start"
            >
              {lic.hasLicense ? (
                <RetroCarIcon size={16} color={colors.onBrandPrimary} />
              ) : (
                <Feather
                  name="arrow-right"
                  size={13}
                  color={colors.onBrandPrimary}
                />
              )}
              <Text style={styles.pillPrimaryText}>{startPillLabel}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.pill, styles.pillSecondary]}
              onPress={goAbout}
              testID="start-pill-about"
            >
              <Feather name="info" size={13} color={colors.onSurface} />
              <Text style={styles.pillSecondaryText}>{t("start.about")}</Text>
            </TouchableOpacity>
          </View>

          {/* Middle centre pill — "Kick Start". A fast-lane for
              returning writers who want to jump past the template
              picker and land in their existing Documents tab (step
              1) instead of Drive (template selection). The engine
              metaphor: Start = turn the key → Drive. Kick Start =
              skip the warm-up, straight to your library. Hidden
              while the licence check is in flight. */}
          {!lic.loading ? (
            <TouchableOpacity
              style={styles.pillCentre}
              onPress={goKickStart}
              hitSlop={6}
              testID="start-pill-kick-start"
              accessibilityRole="button"
              accessibilityLabel={startPillHint}
            >
              <Text style={styles.pillCentreText}>{startPillHint}</Text>
            </TouchableOpacity>
          ) : (
            <Text style={styles.pillHint}> </Text>
          )}

          {/* Row 2 — Versions · Exit */}
          <View style={styles.pillRow}>
            <TouchableOpacity
              style={[styles.pill, styles.pillSecondary]}
              onPress={goVersions}
              testID="start-pill-versions"
            >
              <Feather name="layers" size={13} color={colors.onSurface} />
              <Text style={styles.pillSecondaryText}>{t("start.versions")}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[
                styles.pill,
                exitArmed ? styles.pillDanger : styles.pillSecondary,
              ]}
              onPress={onExitPress}
              onLongPress={onExitLongPress}
              delayLongPress={450}
              testID="start-pill-exit"
            >
              <Feather
                name={exitArmed ? "power" : "x"}
                size={13}
                color={exitArmed ? colors.onBrandPrimary : colors.onSurface}
              />
              <Text
                style={
                  exitArmed
                    ? styles.pillPrimaryText
                    : styles.pillSecondaryText
                }
              >
                {exitArmed ? t("common.retry") : EXIT_LABEL}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Bottom centre pill — Documentation / user manual.
              Opens /docs, which renders the English manual and
              lets writers download it as a .txt. Localized label
              per profile so every writer, regardless of tier,
              can find the manual in their own language. */}
          <TouchableOpacity
            style={styles.pillCentre}
            onPress={() => router.push("/docs" as any)}
            hitSlop={6}
            testID="start-pill-docs"
            accessibilityRole="button"
            accessibilityLabel={t("start.documentation")}
          >
            <Feather name="book-open" size={12} color={colors.onSurface} />
            <Text style={styles.pillCentreText}>
              {t("start.documentation")}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      <UnlockSheet
        visible={unlockOpen}
        config={sec}
        onClose={() => setUnlockOpen(false)}
        onUnlocked={async () => {
          setUnlocked(true);
          setUnlockOpen(false);
          setSec(await readSecurity());
        }}
        onConfigChange={async () => setSec(await readSecurity())}
      />

      {/* Language profile picker — opened by the globe chip
          above the Start/About row. Mounts here so it
          appears above every other Start-screen affordance. */}
      <LanguageProfilePicker
        visible={showLangPicker}
        onClose={() => setShowLangPicker(false)}
      />
    </View>
  );
}

// ---------------------------------------------------------------------
// Unlock sheet — unchanged.
// ---------------------------------------------------------------------

function UnlockSheet({
  visible,
  config,
  onClose,
  onUnlocked,
  onConfigChange,
}: {
  visible: boolean;
  config: SecurityConfig;
  onClose: () => void;
  onUnlocked: () => void;
  onConfigChange: () => void;
}) {
  const [secret, setSecret] = useState("");
  const [attempts, setAttempts] = useState(config.attempts);
  const [lockUntil, setLockUntil] = useState(config.lockUntil);
  const [showHint, setShowHint] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [nowTick, setNowTick] = useState(Date.now());
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const [recoveryInput, setRecoveryInput] = useState("");
  const [hasRecovery, setHasRecovery] = useState(false);

  useEffect(() => {
    if (visible) {
      setSecret("");
      setAttempts(config.attempts);
      setLockUntil(config.lockUntil);
      setShowHint(false);
      setErrorMsg("");
      setRecoveryOpen(false);
      setRecoveryInput("");
      hasRecoveryCode().then(setHasRecovery);
    }
  }, [visible, config]);

  useEffect(() => {
    if (!visible) return;
    if (lockUntil <= Date.now()) return;
    const t = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(t);
  }, [visible, lockUntil]);

  const locked = lockUntil > nowTick;
  const remaining = Math.max(0, MAX_ATTEMPTS - attempts);

  const submit = async () => {
    if (!secret || busy || locked) return;
    setBusy(true);
    setErrorMsg("");
    try {
      const res = await attemptUnlock(secret);
      if (res.ok) {
        onUnlocked();
        return;
      }
      setAttempts(res.attempts);
      setLockUntil(res.lockUntil);
      setSecret("");
      setErrorMsg(
        res.lockUntil > Date.now()
          ? "Too many tries. Locked for 15 minutes."
          : `Wrong ${config.mode === "pin" ? "PIN" : "passcode"}. ${MAX_ATTEMPTS - res.attempts} tries left.`,
      );
      onConfigChange();
    } finally {
      setBusy(false);
    }
  };

  const recoverWithDevice = async () => {
    if (busy) return;
    setBusy(true);
    setErrorMsg("");
    try {
      const ok = await unlockWithDevice();
      if (ok) {
        onUnlocked();
        return;
      }
      setErrorMsg(
        "Device unlock cancelled or unavailable. Try your PIN or passcode.",
      );
    } finally {
      setBusy(false);
    }
  };

  const submitRecovery = async () => {
    if (busy || !recoveryInput.trim()) return;
    setBusy(true);
    setErrorMsg("");
    try {
      const ok = await attemptRecovery(recoveryInput.trim());
      if (ok) {
        onUnlocked();
        return;
      }
      setErrorMsg(
        "That recovery code doesn’t match. Double-check every character.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <Pressable style={sheetStyles.backdrop} onPress={onClose}>
        <Pressable style={sheetStyles.sheet} onPress={() => {}}>
          <View style={sheetStyles.handle} />
          <Text style={sheetStyles.title}>
            Enter your {config.mode === "pin" ? "5-digit PIN" : "passcode"}
          </Text>
          <Text style={sheetStyles.subtitle}>
            Only {remaining} tr{remaining === 1 ? "y" : "ies"} left before a
            15-minute lockout.
          </Text>

          <TextInput
            style={sheetStyles.field}
            value={secret}
            onChangeText={(v) => {
              if (config.mode === "pin") {
                setSecret(v.replace(/\D/g, "").slice(0, 5));
              } else {
                setSecret(v.replace(/[^A-Za-z0-9]/g, "").slice(0, 12));
              }
            }}
            placeholder={config.mode === "pin" ? "•••••" : "••••••"}
            placeholderTextColor={colors.muted}
            keyboardType={config.mode === "pin" ? "number-pad" : "default"}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            editable={!locked && !busy}
            onSubmitEditing={submit}
            testID="unlock-secret-input"
          />

          {config.hint ? (
            <TouchableOpacity
              style={sheetStyles.hintBtn}
              onPress={() => setShowHint((v) => !v)}
              testID="unlock-hint-toggle"
            >
              <Feather
                name={showHint ? "eye-off" : "eye"}
                size={12}
                color={colors.brandPrimary}
              />
              <Text style={sheetStyles.hintBtnText}>
                {showHint ? "Hide hint" : "Show hint"}
              </Text>
            </TouchableOpacity>
          ) : null}
          {showHint ? (
            <Text style={sheetStyles.hintText} testID="unlock-hint-text">
              {config.hint}
            </Text>
          ) : null}

          {locked ? (
            <View style={sheetStyles.lockBox}>
              <Feather name="alert-triangle" size={14} color={colors.danger} />
              <Text style={sheetStyles.lockText}>
                Locked. Try again in {formatLockTimeLeft(lockUntil)} or unlock
                with your device PIN.
              </Text>
            </View>
          ) : errorMsg ? (
            <Text style={sheetStyles.errorText}>{errorMsg}</Text>
          ) : null}

          <TouchableOpacity
            style={[
              sheetStyles.submit,
              (!secret || locked || busy) && { opacity: 0.5 },
            ]}
            disabled={!secret || locked || busy}
            onPress={submit}
            testID="unlock-submit"
          >
            {busy ? (
              <ActivityIndicator color={colors.onBrandPrimary} size="small" />
            ) : (
              <>
                <Feather name="unlock" size={14} color={colors.onBrandPrimary} />
                <Text style={sheetStyles.submitText}>Unlock</Text>
              </>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={sheetStyles.deviceBtn}
            onPress={recoverWithDevice}
            disabled={busy}
            testID="unlock-device"
          >
            <Feather name="smartphone" size={13} color={colors.onSurface} />
            <Text style={sheetStyles.deviceBtnText}>
              Recover with device PIN / biometrics
            </Text>
          </TouchableOpacity>

          {hasRecovery ? (
            recoveryOpen ? (
              <View style={sheetStyles.recoveryOpen}>
                <TextInput
                  style={sheetStyles.recoveryInput}
                  value={recoveryInput}
                  onChangeText={setRecoveryInput}
                  placeholder="XXXX-XXXX-XXXX-XXXX"
                  placeholderTextColor={colors.muted}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  editable={!busy}
                  onSubmitEditing={submitRecovery}
                  testID="unlock-recovery-input"
                />
                <TouchableOpacity
                  style={sheetStyles.recoverySubmit}
                  onPress={submitRecovery}
                  disabled={busy || !recoveryInput.trim()}
                  testID="unlock-recovery-submit"
                >
                  <Feather name="check" size={13} color={colors.onBrandPrimary} />
                  <Text style={sheetStyles.recoverySubmitText}>
                    Use recovery code
                  </Text>
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity
                style={sheetStyles.deviceBtn}
                onPress={() => setRecoveryOpen(true)}
                disabled={busy}
                testID="unlock-recovery-open"
              >
                <Feather name="key" size={13} color={colors.onSurface} />
                <Text style={sheetStyles.deviceBtnText}>
                  I have a backup recovery code
                </Text>
              </TouchableOpacity>
            )
          ) : null}

          <TouchableOpacity
            style={sheetStyles.cancel}
            onPress={onClose}
            testID="unlock-cancel"
          >
            <Text style={sheetStyles.cancelText}>Cancel</Text>
          </TouchableOpacity>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

// ---------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    backgroundColor: "#FBF6E9",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 24,
  },
  content: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    width: "100%",
    maxWidth: 360,
  },
  logoBox: {
    width: 240,
    height: 50,
    marginBottom: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  name: {
    color: colors.onSurface,
    fontSize: 26,
    fontWeight: "700",
    letterSpacing: -0.4,
    textAlign: "center",
  },
  tagline: {
    color: colors.muted,
    fontSize: 11,
    letterSpacing: 2.2,
    marginTop: 8,
    textTransform: "uppercase",
    fontWeight: "600",
    textAlign: "center",
  },
  ownedChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: colors.success,
  },
  ownedChipText: {
    color: colors.onSuccess,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  rule: {
    width: 40,
    height: 2,
    backgroundColor: colors.brandPrimary,
    marginTop: 22,
    marginBottom: 10,
  },
  version: {
    color: colors.muted,
    fontSize: 12,
    letterSpacing: 1.6,
    fontWeight: "700",
  },
  credit: {
    color: colors.onSurface,
    fontSize: 12,
    fontWeight: "600",
    marginTop: 8,
    letterSpacing: 0.4,
  },
  website: {
    color: colors.brandPrimary,
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.4,
    marginTop: 4,
    textDecorationLine: "underline",
  },
  eulaLink: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.4,
    marginTop: 6,
    textDecorationLine: "underline",
  },
  footer: {
    width: "100%",
    maxWidth: 360,
    alignItems: "stretch",
    gap: 8,
  },
  unlockPill: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 12,
    borderRadius: 999,
    backgroundColor: colors.brandPrimary,
  },
  unlockPillText: {
    color: colors.onBrandPrimary,
    fontSize: 14,
    fontWeight: "700",
    letterSpacing: 0.4,
  },
  pillGrid: {
    gap: 10,
  },
  // Centered globe chip sitting above the gap between Start
  // and About. A circular affordance so it reads as the
  // universal "change language" icon, not as a ladder pill.
  pillSpeaker: {
    alignSelf: "center",
    alignItems: "center",
    justifyContent: "center",
    width: 40,
    height: 40,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    marginBottom: 2,
  },
  // Centre-line single-pill chip. Used by "Kick Start" (middle)
  // and "Documentation" (bottom) so the Start screen reads as
  // 3 single pills alternating with 2 rows of 2. Smaller than the
  // primary pills so it clearly ranks as a secondary affordance.
  pillCentre: {
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  pillCentreText: {
    color: colors.onSurface,
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.3,
  },
  pillRow: {
    flexDirection: "row",
    gap: 10,
  },
  pill: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 14,
    borderRadius: 999,
  },
  pillPrimary: {
    backgroundColor: colors.brandPrimary,
  },
  pillPrimaryText: {
    color: colors.onBrandPrimary,
    fontSize: 15,
    fontWeight: "800",
    letterSpacing: 0.3,
  },
  pillSecondary: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: "rgba(255,255,255,0.55)",
  },
  pillSecondaryText: {
    color: colors.onSurface,
    fontSize: 15,
    fontWeight: "700",
    letterSpacing: 0.3,
  },
  pillDanger: {
    backgroundColor: colors.danger,
  },
  pillHint: {
    color: colors.muted,
    fontSize: 11,
    textAlign: "center",
    marginTop: 4,
    fontStyle: "italic",
  },
});

const sheetStyles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 14,
    borderTopRightRadius: 14,
    padding: 20,
    paddingBottom: 34,
  },
  handle: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.divider,
    marginBottom: 12,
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
    lineHeight: 17,
    marginTop: 2,
    marginBottom: 14,
  },
  field: {
    height: 48,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    color: colors.onSurface,
    backgroundColor: colors.surfaceSecondary,
    fontSize: 20,
    letterSpacing: 4,
    textAlign: "center",
  },
  hintBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginTop: 10,
    alignSelf: "flex-start",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
    backgroundColor: colors.brandTertiary,
  },
  hintBtnText: {
    color: colors.brandPrimary,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.4,
  },
  hintText: {
    color: colors.onSurface,
    fontSize: 13,
    fontStyle: "italic",
    marginTop: 6,
  },
  errorText: {
    color: colors.danger,
    fontSize: 12,
    marginTop: 10,
  },
  lockBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 12,
    padding: 10,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.danger,
    backgroundColor: "rgba(200,60,60,0.06)",
  },
  lockText: {
    color: colors.onSurface,
    fontSize: 12,
    fontWeight: "600",
    flex: 1,
  },
  submit: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 14,
    borderRadius: 6,
    backgroundColor: colors.brandPrimary,
    marginTop: 14,
  },
  submitText: {
    color: colors.onBrandPrimary,
    fontSize: 15,
    fontWeight: "700",
    letterSpacing: 0.3,
  },
  deviceBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 12,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSecondary,
    marginTop: 8,
  },
  deviceBtnText: {
    color: colors.onSurface,
    fontSize: 13,
    fontWeight: "700",
    letterSpacing: 0.3,
  },
  recoveryOpen: {
    marginTop: 8,
    gap: 6,
  },
  recoveryInput: {
    height: 44,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: colors.brandPrimary,
    borderRadius: 6,
    color: colors.onSurface,
    backgroundColor: colors.surfaceSecondary,
    fontSize: 15,
    letterSpacing: 2,
    textAlign: "center",
  },
  recoverySubmit: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: colors.brandPrimary,
  },
  recoverySubmitText: {
    color: colors.onBrandPrimary,
    fontSize: 13,
    fontWeight: "700",
    letterSpacing: 0.3,
  },
  cancel: {
    marginTop: 10,
    paddingVertical: 8,
    alignItems: "center",
  },
  cancelText: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.4,
  },
});
