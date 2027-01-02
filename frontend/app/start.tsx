// Start — the branded landing screen shown on EVERY app launch.
//
// Layout (June 2026 clean rebuild):
//   ┌─────────────────────────────┐
//   │       MEE™ logo             │
//   │    My eScribe Engine        │
//   │  OPEN-SOURCE FONTS · OFFLINE│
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
//   • Not bought yet (no license) → Start opens /versions?firstRun=1,
//     where the writer picks and pays for a version. There is no free
//     version and no trial.
//   • Bought a version            → Start opens /(tabs)
//
// Exit pill: short tap arms (3-second auto-disarm) so a second tap
// commits; long-press (450 ms) exits immediately. Hidden on iOS, where
// Apple does not let an app close itself.
//
// If a Start-page lock (PIN / passcode) is configured, the "Enter
// PIN / Passcode" unlock pill appears above the 2x2 grid, and Start and
// Kick Start ask for it before they open anything.

import Feather from "@react-native-vector-icons/feather";
import Constants from "expo-constants";
import { LinearGradient } from "expo-linear-gradient";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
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
  useWindowDimensions,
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
import { markUnlocked, useLockState } from "@/src/lib/lock-state";
import { useT } from "@/src/i18n";
import { colors, hexAlpha, mee, tierStyles, useAccent } from "@/src/theme";
import { AppGuide } from "@/src/components/app-guide";

const GCA_URL = "https://www.gcazone.com";

function formatLockTimeLeft(untilMs: number): string {
  const s = Math.max(0, Math.round((untilMs - Date.now()) / 1000));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, "0")}`;
}

export default function StartScreen() {
  useAccent(); // the Start page wears the active version's colour
  const [guideOpen, setGuideOpen] = useState(false);
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();
  const t = useT();
  const lic = useLicense();
  const [sec, setSec] = useState<SecurityConfig>({
    mode: "none",
    hint: "",
    attempts: 0,
    lockUntil: 0,
    autoLockOn: false,
    autoLockMin: 10,
  });
  const [unlockOpen, setUnlockOpen] = useState(false);
  const [exitArmed, setExitArmed] = useState(false);
  // Language profile picker — opened by the globe chip.
  const [showLangPicker, setShowLangPicker] = useState(false);
  // Engine-start chime player — the audio half of the retro-car
  // Start pill tap ritual. Paired with `hapticHorn()` below.
  const playEngineChime = useEngineChime();

  const version = (Constants.expoConfig?.version ??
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

  const lock = useLockState();
  const locked = lock.status === "locked";

  // Opening the app while locked asks for the PIN first, then carries on
  // to where the writer was going.
  const afterUnlock = useRef<(() => void) | null>(null);
  const whenUnlocked = (go: () => void) => {
    if (lock.status === "checking") return;
    if (!locked) {
      go();
      return;
    }
    afterUnlock.current = go;
    setUnlockOpen(true);
  };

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
      whenUnlocked(() => router.replace("/(tabs)"));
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
      whenUnlocked(() => router.replace("/(tabs)/documents"));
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
  const startPillLabel = lic.loading ? t("start.loading") : t("start.start");

  const startPillHint = lic.loading
    ? t("start.checkingKit")
    : lic.hasLicense
      ? t("start.kickStart")
      : t("start.pickVersion");

  const wide = winW > winH && winH < 520;
  const ownedLine =
    !lic.loading && lic.hasLicense
      ? `${TIER_INFO[lic.paidTier].name} · ${tierVersion(lic.paidTier)}`
      : `App build ${version}`;

  const hero = (
    <View style={[styles.hero, wide && { flex: 1 }]}>
      <TypewriterMark title={t("start.title")} titleStyle={styles.name} />
      <Text style={styles.tagline}>{t("start.tagline")}</Text>

      {/* Owned-tier chip, only for licensed writers. */}
      {!lic.loading && lic.hasLicense ? (
        <View style={styles.ownedChip} testID="start-owned-chip">
          <LinearGradient
            colors={[mee.orangeWash, mee.orangeTint]}
            start={{ x: 0, y: 0 }}
            end={{ x: 0, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.ownedTick}>
            <Feather name="check" size={9} color="#fff" />
          </View>
          <Text style={styles.ownedChipText}>
            {TIER_INFO[lic.paidTier].name} · {t("versions.ownedChip")}
          </Text>
        </View>
      ) : null}
    </View>
  );

  const dock = (
    <View style={[styles.dock, wide && styles.dockWide]}>
      {/* Unlock pill: only when a lock is set and not yet unlocked. */}
      {locked ? (
        <Squishy
          style={styles.unlockPill}
          onPress={() => {
            afterUnlock.current = null;
            setUnlockOpen(true);
          }}
          testID="start-pill-unlock"
        >
          <Feather name="lock" size={15} color={mee.orange} />
          <Text style={styles.unlockPillText}>
            Enter {sec.mode === "pin" ? "PIN" : "Passcode"}
          </Text>
        </Squishy>
      ) : null}

      {/* Primary: Start (turn the key → Drive, or pick a version). */}
      <Squishy
        style={styles.startBtn}
        onPress={goStart}
        disabled={lic.loading}
        testID="start-pill-start"
      >
        <LinearGradient
          colors={[mee.orangeLight, mee.orange, mee.orangeDeep]}
          locations={[0, 0.55, 1]}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <LinearGradient
          colors={["rgba(255,255,255,0.28)", "rgba(255,255,255,0)"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 0.6 }}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />
        <View style={styles.startIcon}>
          {lic.loading ? (
            <ActivityIndicator accessibilityLabel="Loading" color="#fff" size="small" />
          ) : lic.hasLicense ? (
            <RetroCarIcon size={20} color="#fff" />
          ) : (
            <Feather name="arrow-right" size={18} color="#fff" />
          )}
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.startText}>{startPillLabel}</Text>
          <Text style={styles.startSub} numberOfLines={1}>
            {lic.loading
              ? t("start.checkingKit")
              : lic.hasLicense
                ? "Pick a template and write"
                : "Choose your version to begin"}
          </Text>
        </View>
        <Feather name="chevron-right" size={20} color="rgba(255,255,255,0.9)" />
      </Squishy>

      {/* Fast lane: straight to the library (Kick Start). */}
      {!lic.loading && lic.hasLicense ? (
        <Squishy
          style={styles.kickBtn}
          onPress={goKickStart}
          testID="start-pill-kick-start"
          accessibilityRole="button"
          accessibilityLabel={startPillHint}
        >
          <Feather name="zap" size={14} color={mee.orange} />
          <Text style={styles.kickText}>{startPillHint}</Text>
          <Text style={styles.kickSub}>· your library</Text>
        </Squishy>
      ) : null}

      {/* Secondary tiles */}
      <View style={styles.tileRow}>
        <Tile
          icon="info"
          label={t("start.about")}
          onPress={goAbout}
          testID="start-pill-about"
        />
        <Tile
          icon="layers"
          label={t("start.versions")}
          onPress={goVersions}
          testID="start-pill-versions"
        />
        <Tile
          icon="book-open"
          label="Guide"
          onPress={() => setGuideOpen(true)}
          testID="start-pill-docs"
        />
        <Tile
          icon="globe"
          label="Language"
          onPress={() => setShowLangPicker(true)}
          testID="start-pill-globe"
          accessibilityLabel="Change language profile"
        />
      </View>

      {/* Exit: tap arms (3 s), tap again or long-press quits. Apple does
          not let an app close itself, so iPhones don't show it. */}
      {Platform.OS === "ios" ? null : (
      <Pressable
        onPress={onExitPress}
        onLongPress={onExitLongPress}
        delayLongPress={450}
        hitSlop={8}
        style={[styles.exitBtn, exitArmed && styles.exitBtnArmed]}
        testID="start-pill-exit"
      >
        <Feather
          name={exitArmed ? "power" : "x"}
          size={13}
          color={exitArmed ? "#fff" : MUTED}
        />
        <Text style={[styles.exitText, exitArmed && { color: "#fff" }]}>
          {exitArmed ? t("common.retry") : t("start.exit")}
        </Text>
      </Pressable>
      )}
    </View>
  );

  return (
    <View style={styles.wrap} testID="start-screen">
      {/* Warm glossy wash, same as the loading screen. */}
      <LinearGradient
        colors={[
          hexAlpha(mee.orangeSoft, 0),
          hexAlpha(mee.orangeSoft, 0.14),
          hexAlpha(mee.orangeSoft, 0.2),
          hexAlpha(mee.orangeSoft, 0.05),
          hexAlpha(mee.orangeSoft, 0),
        ]}
        locations={[0, 0.25, 0.4, 0.62, 1]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />

      <View
        style={[
          styles.body,
          {
            paddingTop: insets.top + (wide ? 8 : 12),
            paddingBottom: Math.max(insets.bottom, 14),
            paddingLeft: insets.left + 20,
            paddingRight: insets.right + 20,
          },
          wide && styles.bodyWide,
        ]}
      >
        {hero}
        <View style={wide ? { flex: 1, justifyContent: "center" } : undefined}>
          {dock}
          <View style={styles.meta}>
            <Text style={styles.version} testID="start-version">
              {ownedLine}
            </Text>
            <Text style={styles.metaDot}>·</Text>
            <Text style={styles.credit}>{t("start.credit")}</Text>
          </View>
          <View style={styles.meta}>
            <Pressable onPress={openGca} hitSlop={8} testID="start-website">
              <Text style={styles.website}>gcazone.com</Text>
            </Pressable>
            <Text style={styles.metaDot}>·</Text>
            <Pressable
              onPress={() => router.push("/eula" as any)}
              hitSlop={8}
              testID="start-eula-link"
            >
              <Text style={styles.eulaLink}>{t("start.eulaLink")}</Text>
            </Pressable>
          </View>
        </View>
      </View>

      <UnlockSheet
        visible={unlockOpen}
        config={sec}
        onClose={() => setUnlockOpen(false)}
        onUnlocked={async () => {
          markUnlocked();
          setUnlockOpen(false);
          const go = afterUnlock.current;
          afterUnlock.current = null;
          go?.();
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
      <AppGuide visible={guideOpen} onClose={() => setGuideOpen(false)} />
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
  useAccent();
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
            {locked
              ? "MEE is locked for a few minutes."
              : `${remaining} tr${remaining === 1 ? "y" : "ies"} left before a 15-minute lockout.`}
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
              <ActivityIndicator accessibilityLabel="Loading" color={colors.onBrandPrimary} size="small" />
            ) : (
              <>
                <Feather
                  name="unlock"
                  size={14}
                  color={colors.onBrandPrimary}
                />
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
                  <Feather
                    name="check"
                    size={13}
                    color={colors.onBrandPrimary}
                  />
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

const INK = "#1C1917";
const MUTED = "#78716C";
const SHADOW = {
  shadowColor: "#7C2D12",
  shadowOpacity: 0.1,
  shadowRadius: 18,
  shadowOffset: { width: 0, height: 8 },
  elevation: 4,
};

/** Pressable that squishes a little on touch. */
function Squishy({
  style,
  children,
  ...rest
}: React.ComponentProps<typeof Pressable> & {
  style?: any;
  children: React.ReactNode;
}) {
  return (
    <Pressable
      {...rest}
      style={({ pressed }) => [
        style,
        pressed && { transform: [{ scale: 0.97 }], opacity: 0.92 },
        rest.disabled && { opacity: 0.6 },
      ]}
    >
      {children}
    </Pressable>
  );
}

function Tile({
  icon,
  label,
  onPress,
  testID,
  accessibilityLabel,
}: {
  icon: string;
  label: string;
  onPress: () => void;
  testID: string;
  accessibilityLabel?: string;
}) {
  useAccent();
  return (
    <Squishy
      style={styles.tile}
      onPress={onPress}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
    >
      <View style={styles.tileIcon}>
        <Feather name={icon as any} size={17} color={mee.orange} />
      </View>
      <Text style={styles.tileText} numberOfLines={1}>
        {label}
      </Text>
    </Squishy>
  );
}

const styles = tierStyles(() => ({
  wrap: { flex: 1, backgroundColor: "#FBF6E9" },
  body: { flex: 1, justifyContent: "space-between" },
  bodyWide: { flexDirection: "row", alignItems: "center", gap: 24 },
  hero: { flex: 1, alignItems: "center", justifyContent: "center" },
  name: {
    color: INK,
    fontSize: 28,
    fontWeight: "800",
    letterSpacing: -0.6,
    textAlign: "center",
  },
  tagline: {
    color: mee.orange,
    fontSize: 10.5,
    letterSpacing: 2.4,
    marginTop: 10,
    textTransform: "uppercase",
    fontWeight: "800",
    textAlign: "center",
  },
  ownedChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 16,
    paddingLeft: 6,
    paddingRight: 12,
    paddingVertical: 5,
    borderRadius: 999,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: mee.orangeLine,
  },
  ownedTick: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: mee.orange,
    alignItems: "center",
    justifyContent: "center",
  },
  ownedChipText: {
    color: mee.orangeInk,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.8,
    textTransform: "uppercase",
  },

  dock: {
    width: "100%",
    maxWidth: 440,
    alignSelf: "center",
    padding: 14,
    gap: 10,
    borderRadius: 28,
    backgroundColor: "rgba(255,255,255,0.82)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.9)",
    ...SHADOW,
  },
  dockWide: { maxWidth: 400 },
  unlockPill: {
    height: 48,
    borderRadius: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderWidth: 1.5,
    borderColor: mee.orange,
    backgroundColor: mee.orangeWash,
  },
  unlockPillText: { color: mee.orange, fontSize: 15, fontWeight: "800" },
  startBtn: {
    height: 68,
    borderRadius: 20,
    overflow: "hidden",
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    shadowColor: mee.orange,
    shadowOpacity: 0.35,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  startIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.2)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.3)",
  },
  startText: {
    color: "#fff",
    fontSize: 19,
    fontWeight: "900",
    letterSpacing: -0.2,
  },
  startSub: {
    color: "rgba(255,255,255,0.85)",
    fontSize: 12,
    fontWeight: "600",
    marginTop: 1,
  },
  kickBtn: {
    height: 44,
    borderRadius: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    backgroundColor: mee.orangeTint,
  },
  kickText: { color: mee.orangeInk, fontSize: 14, fontWeight: "800" },
  kickSub: { color: mee.orangeDeep, fontSize: 13, fontWeight: "600", opacity: 0.75 },
  tileRow: { flexDirection: "row", gap: 8 },
  tile: {
    flex: 1,
    minWidth: 0,
    alignItems: "center",
    gap: 6,
    paddingVertical: 10,
    borderRadius: 16,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "rgba(28,25,23,0.06)",
  },
  tileIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: mee.orangeWash,
  },
  tileText: {
    color: INK,
    fontSize: 11.5,
    fontWeight: "700",
    paddingHorizontal: 2,
  },
  exitBtn: {
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
  },
  exitBtnArmed: { backgroundColor: "#DC2626" },
  exitText: { color: MUTED, fontSize: 12.5, fontWeight: "700" },

  meta: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 8,
  },
  metaDot: { color: "#D6D3D1", fontSize: 11 },
  version: {
    color: MUTED,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.4,
  },
  credit: { color: MUTED, fontSize: 11, fontWeight: "600" },
  website: { color: mee.orange, fontSize: 11.5, fontWeight: "800" },
  eulaLink: {
    color: MUTED,
    fontSize: 11,
    fontWeight: "600",
    textDecorationLine: "underline",
  },
}));

const sheetStyles = tierStyles(() => ({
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
}));
