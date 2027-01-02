// Security settings — pick between "No lock", "5-digit PIN" and
// "Alphanumeric passcode (up to 12 chars)". Both flavours keep an
// optional hint the writer can leave for their future self. Values
// are hashed by `src/lib/security.ts` before they hit disk.

import Feather from "@react-native-vector-icons/feather";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, KeyboardAvoidingView, Platform, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppHeader } from "@/src/components/app-header";
import { TierLockButton } from "@/src/components/tier-lock-button";
import { useBackground } from "@/src/lib/background";
import { listCoverPresets } from "@/src/lib/cover-presets";
import {
  exportCoverPresets,
  importCoverPresets,
} from "@/src/lib/cover-presets-backup";
import {
  clearSecurity,
  generateRecoveryCode,
  hasRecoveryCode,
  readSecurity,
  setAutoLock,
  setSecurity,
  type AutoLockChoice,
  type SecurityMode,
} from "@/src/lib/security";
import { useEntitlements } from "@/src/lib/entitlements";
import { setLockConfigured } from "@/src/lib/lock-state";
import { makeStyles, spacing, useTheme } from "@/src/theme";
import { AppScrollView as ScrollView } from "@/src/components/app-scroll-view";

const PIN_LEN = 5;
const PASS_MAX = 12;

export default function SecurityScreen() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { bg } = useBackground();
  // A lock that is already on can always be turned off, whatever the
  // version, so nobody gets stuck behind one.
  const ent = useEntitlements();
  const canLock = ent.has("app_lock");
  const canRecover = ent.has("recovery_code");
  const canAutoLock = ent.has("auto_lock");
  const canBackUp = ent.has("cover_preset_backup");

  const [mode, setMode] = useState<SecurityMode>("none");
  const [savedMode, setSavedMode] = useState<SecurityMode>("none");
  const [savedHint, setSavedHint] = useState("");
  const [secret, setSecret] = useState("");
  const [hint, setHint] = useState("");
  const [autoLockOn, setAutoLockOn] = useState(false);
  const [autoLockMin, setAutoLockMinState] = useState<AutoLockChoice>(10);
  const [busy, setBusy] = useState(false);
  const [recoveryCode, setRecoveryCode] = useState("");
  const [hasRecovery, setHasRecovery] = useState(false);
  const [presetCount, setPresetCount] = useState(0);
  const [presetBusy, setPresetBusy] = useState(false);

  useEffect(() => {
    (async () => {
      const cfg = await readSecurity();
      setSavedMode(cfg.mode);
      setSavedHint(cfg.hint);
      setMode(cfg.mode === "none" ? "pin" : cfg.mode);
      setHint(cfg.hint ?? "");
      setAutoLockOn(cfg.autoLockOn);
      setAutoLockMinState(cfg.autoLockMin);
      setHasRecovery(await hasRecoveryCode());
      const presets = await listCoverPresets();
      setPresetCount(presets.length);
    })();
  }, []);

  const refreshPresetCount = async () => {
    const presets = await listCoverPresets();
    setPresetCount(presets.length);
  };

  const backupPresets = async () => {
    if (presetBusy || !canBackUp) return;
    setPresetBusy(true);
    try {
      const res = await exportCoverPresets();
      if (!res.ok) {
        if (res.reason === "no-presets") {
          Alert.alert(
            "Nothing to back up yet",
            "Save a cover preset from the Covers tab first, then come back to export it.",
          );
        } else if (res.reason === "share-unavailable") {
          Alert.alert(
            "Sharing unavailable",
            "This device doesn't expose a share sheet. Try again from a phone or tablet.",
          );
        } else {
          Alert.alert("Couldn't back up", res.reason ?? "Please try again.");
        }
      }
    } finally {
      setPresetBusy(false);
    }
  };

  const restorePresets = async () => {
    if (presetBusy || !canBackUp) return;
    setPresetBusy(true);
    try {
      const res = await importCoverPresets();
      if (!res.ok) {
        // Silent for cancel — writer intentionally backed out.
        if (res.reason === "cancelled") return;
        const msg =
          res.reason === "wrong-shape"
            ? "That file doesn't look like a My eScribe Engine preset backup."
            : res.reason === "invalid-json"
              ? "That file isn't valid JSON. Pick a .json backup exported from this app."
              : res.reason;
        Alert.alert("Couldn't restore", msg);
        return;
      }
      await refreshPresetCount();
      const noun = res.imported === 1 ? "preset" : "presets";
      Alert.alert(
        "Presets restored",
        `Imported ${res.imported} ${noun}${res.skipped > 0 ? ` (skipped ${res.skipped} already-present or malformed).` : "."}`,
      );
    } finally {
      setPresetBusy(false);
    }
  };

  const makeRecovery = async () => {
    if (!canRecover) return;
    setBusy(true);
    try {
      const code = await generateRecoveryCode();
      setRecoveryCode(code);
      setHasRecovery(true);
      Alert.alert(
        "Recovery code ready",
        "Write this down or print it now. It won’t be shown again after you dismiss this screen, and generating a new one invalidates the old.",
      );
    } finally {
      setBusy(false);
    }
  };

  const persistAutoLock = async (on: boolean, m: AutoLockChoice) => {
    setAutoLockOn(on);
    setAutoLockMinState(m);
    await setAutoLock(on, m);
  };

  const isValid =
    (mode === "pin" && /^\d{5}$/.test(secret)) ||
    (mode === "passcode" &&
      secret.length >= 4 &&
      secret.length <= PASS_MAX &&
      /^[A-Za-z0-9]+$/.test(secret));

  const save = async () => {
    if (!isValid || !canLock) return;
    setBusy(true);
    try {
      await setSecurity(mode, secret, hint.trim().slice(0, 60));
      setLockConfigured(true);
      setSavedMode(mode);
      setSavedHint(hint.trim().slice(0, 60));
      setSecret("");
      Alert.alert(
        "Lock enabled",
        mode === "pin"
          ? "Your 5-digit PIN is set."
          : "Your passcode is set.",
      );
    } catch (e) {
      Alert.alert("Couldn’t save", (e as Error)?.message ?? "Try again.");
    } finally {
      setBusy(false);
    }
  };

  const removeLock = () => {
    Alert.alert(
      "Turn off Start-page lock?",
      "Anyone holding your phone will be able to open MEE and read your documents.",
      [
        { text: "Keep it on", style: "cancel" },
        {
          text: "Turn off",
          style: "destructive",
          onPress: async () => {
            setBusy(true);
            try {
              await clearSecurity();
              setLockConfigured(false);
              setSavedMode("none");
              setSavedHint("");
              setSecret("");
              setHint("");
            } finally {
              setBusy(false);
            }
          },
        },
      ],
    );
  };

  return (
    <View
      style={[styles.container, { backgroundColor: bg, paddingTop: insets.top }]}
    >
      <AppHeader />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={{
            padding: spacing.xl,
            paddingBottom: 40,
          }}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={styles.eyebrow}>SECURITY</Text>
          <Text style={styles.title}>Start-page lock</Text>
          <Text style={styles.subtitle}>
            MEE asks for your PIN or passcode each time it opens, before
            anyone can see your documents. 5 wrong tries locks it for 15
            minutes; recovery uses your phone&apos;s PIN or biometrics.
          </Text>

          <View style={styles.statusPill}>
            <Feather
              name={savedMode === "none" ? "unlock" : "lock"}
              size={13}
              color={
                savedMode === "none" ? colors.muted : colors.brandPrimary
              }
            />
            <Text style={styles.statusPillText}>
              Currently:{" "}
              {savedMode === "none"
                ? "off"
                : savedMode === "pin"
                  ? "5-digit PIN"
                  : "Alphanumeric passcode"}
            </Text>
            {savedMode !== "none" ? (
              <TouchableOpacity
                onPress={removeLock}
                style={styles.removePill}
                testID="security-remove"
              >
                <Text style={styles.removePillText}>Turn off</Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {canLock ? (
          <>
          <Text style={styles.groupLabel}>PICK A METHOD</Text>
          <View style={styles.segmentRow}>
            {(["pin", "passcode"] as SecurityMode[]).map((m) => {
              const active = mode === m;
              return (
                <TouchableOpacity
                  key={m}
                  style={[styles.segment, active && styles.segmentActive]}
                  onPress={() => {
                    setMode(m);
                    setSecret("");
                  }}
                  testID={`security-mode-${m}`}
                >
                  <Feather
                    name={m === "pin" ? "hash" : "key"}
                    size={14}
                    color={active ? colors.onBrandPrimary : colors.onSurface}
                  />
                  <Text
                    style={[
                      styles.segmentText,
                      active && styles.segmentTextActive,
                    ]}
                  >
                    {m === "pin" ? "5-digit PIN" : "Alphanumeric passcode"}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={styles.groupLabel}>
            {mode === "pin" ? "NEW PIN" : "NEW PASSCODE"}
          </Text>
          <TextInput
            style={styles.field}
            value={secret}
            onChangeText={(v) => {
              if (mode === "pin") {
                setSecret(v.replace(/\D/g, "").slice(0, PIN_LEN));
              } else {
                setSecret(v.replace(/[^A-Za-z0-9]/g, "").slice(0, PASS_MAX));
              }
            }}
            placeholder={
              mode === "pin"
                ? "5 digits (0-9)"
                : "Up to 12 letters or numbers"
            }
            placeholderTextColor={colors.muted}
            keyboardType={mode === "pin" ? "number-pad" : "default"}
            secureTextEntry
            maxLength={mode === "pin" ? PIN_LEN : PASS_MAX}
            autoCapitalize="none"
            autoCorrect={false}
            testID="security-secret-input"
          />
          <Text style={styles.hintNote}>
            {mode === "pin"
              ? `Exactly ${PIN_LEN} digits.`
              : `4-${PASS_MAX} letters and numbers, no spaces or symbols.`}
          </Text>

          <Text style={styles.groupLabel}>HINT (OPTIONAL)</Text>
          <TextInput
            style={styles.field}
            value={hint}
            onChangeText={(v) => setHint(v.slice(0, 60))}
            placeholder="e.g. Wedding year"
            placeholderTextColor={colors.muted}
            maxLength={60}
            testID="security-hint-input"
          />
          <Text style={styles.hintNote}>
            Shown on the Start page — keep it vague, please.
          </Text>

          <TouchableOpacity
            style={[styles.saveBtn, !isValid && { opacity: 0.5 }]}
            disabled={!isValid || busy}
            onPress={save}
            testID="security-save"
          >
            <Feather name="check" size={14} color={colors.onBrandPrimary} />
            <Text style={styles.saveBtnText}>
              {savedMode === "none"
                ? "Enable lock"
                : "Update lock"}
            </Text>
          </TouchableOpacity>
          </>
          ) : (
            <TierLockButton feature="app_lock" />
          )}

          {savedMode !== "none" && savedHint ? (
            <Text style={styles.currentHint}>
              Current hint: <Text style={{ fontWeight: "700" }}>{savedHint}</Text>
            </Text>
          ) : null}

          {/* Backup recovery code — one-tap generate a 16-char code
              (grouped 4-4-4-4) writers can stash offline in case
              biometrics ever fail or the device is replaced. */}
          {savedMode !== "none" ? (
            <View style={styles.recoveryBox} testID="security-recovery-box">
              <Text style={styles.recoveryTitle}>Backup recovery code</Text>
              <Text style={styles.recoveryHint}>
                Generate a one-time code you can print or write down.
                It unlocks the app without your PIN — keep it somewhere
                safe. Generating a new one invalidates the old.
              </Text>
              {recoveryCode ? (
                <View style={styles.recoveryCodeCard}>
                  <Text
                    selectable
                    style={styles.recoveryCode}
                    testID="security-recovery-code"
                  >
                    {recoveryCode}
                  </Text>
                  <Text style={styles.recoveryCodeHint}>
                    Copy or print this now — it won&apos;t be shown again
                    once you leave this screen.
                  </Text>
                </View>
              ) : hasRecovery ? (
                <Text style={styles.recoveryStatus}>
                  ✓ A recovery code is on file. Generate a new one to
                  replace it.
                </Text>
              ) : (
                <Text style={styles.recoveryStatus}>
                  No recovery code yet.
                </Text>
              )}
              {canRecover ? (
              <TouchableOpacity
                style={styles.recoveryBtn}
                onPress={makeRecovery}
                disabled={busy}
                testID="security-recovery-generate"
              >
                <Feather name="key" size={13} color={colors.onBrandPrimary} />
                <Text style={styles.recoveryBtnText}>
                  {hasRecovery ? "Generate a new code" : "Generate code"}
                </Text>
              </TouchableOpacity>
              ) : (
                <TierLockButton feature="recovery_code" />
              )}
            </View>
          ) : null}

          {/* Cover preset backup — a lightweight companion to the
              recovery code. Snapshots the writer's saved cover-page
              looks to a shareable JSON so they can restore them on a
              new device without losing their templates. */}
          <View style={styles.recoveryBox} testID="cover-presets-backup-box">
            <Text style={styles.recoveryTitle}>Cover preset backup</Text>
            <Text style={styles.recoveryHint}>
              Export every saved cover-page preset to a JSON file you
              can email, drop in Drive / iCloud, or copy off-device.
              Restore it later on this phone or on a new one — nothing
              leaves your device except the file you share.
            </Text>
            <Text style={styles.recoveryStatus}>
              {presetCount === 0
                ? "No cover presets saved yet."
                : `${presetCount} preset${presetCount === 1 ? "" : "s"} saved on this device.`}
            </Text>
            {canBackUp ? (
            <View style={styles.presetBtnRow}>
              <TouchableOpacity
                style={[
                  styles.recoveryBtn,
                  presetBusy && { opacity: 0.5 },
                  { flex: 1 },
                ]}
                onPress={backupPresets}
                disabled={presetBusy}
                testID="cover-presets-backup"
              >
                <Feather
                  name="download"
                  size={13}
                  color={colors.onBrandPrimary}
                />
                <Text style={styles.recoveryBtnText}>Back up</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.recoveryBtn,
                  styles.recoveryBtnGhost,
                  presetBusy && { opacity: 0.5 },
                  { flex: 1 },
                ]}
                onPress={restorePresets}
                disabled={presetBusy}
                testID="cover-presets-restore"
              >
                <Feather
                  name="upload"
                  size={13}
                  color={colors.brandPrimary}
                />
                <Text
                  style={[
                    styles.recoveryBtnText,
                    { color: colors.brandPrimary },
                  ]}
                >
                  Restore
                </Text>
              </TouchableOpacity>
            </View>
            ) : (
              <TierLockButton feature="cover_preset_backup" />
            )}
          </View>

          {/* Auto-lock — global toggle plus a duration picker. Kept
              simple for occasional heavy thinkers / researchers who
              sit still for hours and don't want their reading
              interrupted. */}
          <View style={styles.autoLockRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.autoLockTitle}>Auto-lock on inactivity</Text>
              <Text style={styles.autoLockHint}>
                Locks MEE again when you come back after being in other
                apps for this long. It never interrupts you while you write.
              </Text>
            </View>
            {canAutoLock ? (
            <Switch
              value={autoLockOn}
              onValueChange={(v) => persistAutoLock(v, autoLockMin)}
              trackColor={{ true: colors.brandPrimary, false: colors.border }}
              thumbColor={
                Platform.OS === "android"
                  ? autoLockOn
                    ? colors.onBrandPrimary
                    : colors.surface
                  : undefined
              }
              testID="auto-lock-toggle"
            />
            ) : null}
          </View>
          {canAutoLock ? null : <TierLockButton feature="auto_lock" />}

          {canAutoLock && autoLockOn ? (
            <View style={styles.autoLockChips}>
              {([10, 20, 30] as AutoLockChoice[]).map((m) => {
                const active = autoLockMin === m;
                return (
                  <TouchableOpacity
                    key={m}
                    style={[
                      styles.autoLockChip,
                      active && styles.autoLockChipActive,
                    ]}
                    onPress={() => persistAutoLock(true, m)}
                    testID={`auto-lock-${m}`}
                  >
                    <Text
                      style={[
                        styles.autoLockChipText,
                        active && styles.autoLockChipTextActive,
                      ]}
                    >
                      {m} min
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : null}

          {canAutoLock && autoLockOn && savedMode === "none" ? (
            <Text style={styles.autoLockNote}>
              Set a PIN or passcode above to actually gate the app.
              Auto-lock is inert without one.
            </Text>
          ) : null}

          <TouchableOpacity
            onPress={() => router.back()}
            style={styles.backBtn}
            testID="security-back"
          >
            <Feather name="chevron-left" size={14} color={colors.muted} />
            <Text style={styles.backBtnText}>Back to Settings</Text>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  container: { flex: 1 },
  eyebrow: {
    color: colors.brandPrimary,
    fontSize: 11,
    letterSpacing: 2,
    fontWeight: "700",
    marginBottom: 4,
  },
  title: {
    color: colors.onSurface,
    fontSize: 26,
    fontWeight: "700",
    letterSpacing: -0.5,
  },
  subtitle: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 18,
    marginTop: 6,
    marginBottom: spacing.md,
  },
  statusPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
    marginTop: 6,
    flexWrap: "wrap",
  },
  statusPillText: {
    color: colors.onSurface,
    fontSize: 13,
    fontWeight: "600",
    flex: 1,
  },
  removePill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: colors.danger,
  },
  removePillText: {
    color: colors.danger,
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.4,
  },
  groupLabel: {
    color: colors.muted,
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 2,
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
  },
  segmentRow: { flexDirection: "row", gap: spacing.sm },
  segment: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 12,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSecondary,
  },
  segmentActive: {
    borderColor: colors.brandPrimary,
    backgroundColor: colors.brandPrimary,
  },
  segmentText: {
    color: colors.onSurface,
    fontSize: 13,
    fontWeight: "700",
  },
  segmentTextActive: { color: colors.onBrandPrimary },
  field: {
    height: 46,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 6,
    color: colors.onSurface,
    backgroundColor: colors.surfaceSecondary,
    fontSize: 15,
  },
  hintNote: {
    color: colors.muted,
    fontSize: 11,
    marginTop: 4,
  },
  saveBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 14,
    borderRadius: 6,
    backgroundColor: colors.brandPrimary,
    marginTop: spacing.lg,
  },
  saveBtnText: {
    color: colors.onBrandPrimary,
    fontSize: 15,
    fontWeight: "700",
    letterSpacing: 0.3,
  },
  currentHint: {
    color: colors.muted,
    fontSize: 12,
    marginTop: 10,
    textAlign: "center",
  },
  recoveryBox: {
    marginTop: spacing.lg,
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSecondary,
  },
  recoveryTitle: {
    color: colors.onSurface,
    fontSize: 14,
    fontWeight: "700",
  },
  recoveryHint: {
    color: colors.muted,
    fontSize: 11,
    lineHeight: 15,
    marginTop: 2,
  },
  recoveryCodeCard: {
    marginTop: 10,
    padding: 12,
    borderRadius: 6,
    backgroundColor: "#FBF6E9",
    borderWidth: 1,
    borderColor: colors.brandPrimary,
    alignItems: "center",
  },
  recoveryCode: {
    color: "#1B0F02",
    fontSize: 18,
    fontWeight: "800",
    letterSpacing: 3,
    fontVariant: ["tabular-nums"],
  },
  recoveryCodeHint: {
    color: colors.muted,
    fontSize: 10,
    marginTop: 6,
    textAlign: "center",
  },
  recoveryStatus: {
    color: colors.muted,
    fontSize: 12,
    fontStyle: "italic",
    marginTop: 8,
  },
  recoveryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    marginTop: 10,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: colors.brandPrimary,
  },
  recoveryBtnText: {
    color: colors.onBrandPrimary,
    fontSize: 13,
    fontWeight: "700",
    letterSpacing: 0.3,
  },
  recoveryBtnGhost: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.brandPrimary,
  },
  presetBtnRow: {
    flexDirection: "row",
    gap: 8,
  },
  autoLockRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: spacing.xl,
    paddingTop: spacing.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
  },
  autoLockTitle: {
    color: colors.onSurface,
    fontSize: 14,
    fontWeight: "700",
  },
  autoLockHint: {
    color: colors.muted,
    fontSize: 11,
    lineHeight: 15,
    marginTop: 2,
  },
  autoLockChips: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  autoLockChip: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSecondary,
    alignItems: "center",
  },
  autoLockChipActive: {
    borderColor: colors.brandPrimary,
    backgroundColor: colors.brandPrimary,
  },
  autoLockChipText: {
    color: colors.onSurface,
    fontSize: 13,
    fontWeight: "700",
    letterSpacing: 0.3,
  },
  autoLockChipTextActive: { color: colors.onBrandPrimary },
  autoLockNote: {
    color: colors.muted,
    fontSize: 11,
    lineHeight: 15,
    marginTop: 8,
    fontStyle: "italic",
  },
  backBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    marginTop: spacing.lg,
    paddingVertical: 10,
  },
  backBtnText: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.4,
  },
}));
