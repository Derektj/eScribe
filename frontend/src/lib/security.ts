// Device-local Start-page security.
//
// Writers can set either
//   • a 5-digit PIN (numeric), or
//   • an alphanumeric passcode up to 12 chars
// with a plain-text hint stored alongside. The secret itself is only
// kept as a SHA-256 hash inside Expo SecureStore so it can't be read
// from disk.
//
// Failed attempts are counted, and after 5 wrong tries in a row the
// Start-page prompt locks the writer out for 15 minutes. Recovery via
// the device's OS-level PIN / biometrics unlocks the app without
// exposing the secret — powered by expo-local-authentication.

import * as Crypto from "expo-crypto";
import * as LocalAuthentication from "expo-local-authentication";
import * as SecureStore from "expo-secure-store";

export type SecurityMode = "none" | "pin" | "passcode";

export type AutoLockChoice = 10 | 20 | 30; // minutes when enabled

const KEY_MODE = "mee.sec.mode";
const KEY_HASH = "mee.sec.hash";
const KEY_HINT = "mee.sec.hint";
const KEY_ATTEMPTS = "mee.sec.fails";
const KEY_LOCK_UNTIL = "mee.sec.lock_until";
const KEY_AUTOLOCK_ON = "mee.sec.auto_lock_on";
const KEY_AUTOLOCK_MIN = "mee.sec.auto_lock_min";
const KEY_RECOVERY_HASH = "mee.sec.recovery_hash";

export const MAX_ATTEMPTS = 5;
export const LOCKOUT_MS = 15 * 60 * 1000;

async function hash(input: string): Promise<string> {
  return Crypto.digestStringAsync(
    Crypto.CryptoDigestAlgorithm.SHA256,
    `mee/${input}`,
  );
}

// Read the current lock configuration. Safe to call any time; falls
// back to a "none" config if SecureStore isn't available (e.g. web).
export interface SecurityConfig {
  mode: SecurityMode;
  hint: string;
  attempts: number;
  lockUntil: number; // epoch ms, 0 when unlocked
  autoLockOn: boolean;
  autoLockMin: AutoLockChoice;
}

async function getItem(key: string): Promise<string | null> {
  try {
    return (await SecureStore.getItemAsync(key)) ?? null;
  } catch {
    return null;
  }
}
async function setItem(key: string, value: string): Promise<void> {
  try {
    await SecureStore.setItemAsync(key, value);
  } catch {
    /* ignore — web fallback */
  }
}
async function delItem(key: string): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(key);
  } catch {
    /* ignore */
  }
}

export async function readSecurity(): Promise<SecurityConfig> {
  const [mode, hint, attempts, lockUntil, autoOn, autoMin] = await Promise.all([
    getItem(KEY_MODE),
    getItem(KEY_HINT),
    getItem(KEY_ATTEMPTS),
    getItem(KEY_LOCK_UNTIL),
    getItem(KEY_AUTOLOCK_ON),
    getItem(KEY_AUTOLOCK_MIN),
  ]);
  const parsedMin = autoMin ? parseInt(autoMin, 10) : 10;
  const clampedMin: AutoLockChoice =
    parsedMin === 20 ? 20 : parsedMin === 30 ? 30 : 10;
  const until = lockUntil ? parseInt(lockUntil, 10) || 0 : 0;
  const lockedOut = until > Date.now();
  return {
    mode: (mode as SecurityMode) ?? "none",
    hint: hint ?? "",
    attempts: lockedOut || !until ? (attempts ? parseInt(attempts, 10) || 0 : 0) : 0,
    lockUntil: until,
    autoLockOn: autoOn === "1",
    autoLockMin: clampedMin,
  };
}

// Turn auto-lock on/off and set the duration. Independent from the
// PIN/passcode itself — auto-lock only kicks in when a lock is
// configured, but writers can pre-configure the timer.
export async function setAutoLock(
  on: boolean,
  minutes: AutoLockChoice,
): Promise<void> {
  await Promise.all([
    setItem(KEY_AUTOLOCK_ON, on ? "1" : "0"),
    setItem(KEY_AUTOLOCK_MIN, String(minutes)),
  ]);
}

// Enable a new lock. Overwrites any existing one.
export async function setSecurity(
  mode: SecurityMode,
  secret: string,
  hint: string,
): Promise<void> {
  if (mode === "none") {
    await clearSecurity();
    return;
  }
  const h = await hash(secret);
  await Promise.all([
    setItem(KEY_MODE, mode),
    setItem(KEY_HASH, h),
    setItem(KEY_HINT, hint ?? ""),
    setItem(KEY_ATTEMPTS, "0"),
    setItem(KEY_LOCK_UNTIL, "0"),
  ]);
  // setItem is quiet about failures; never say "locked" when it isn't.
  if ((await getItem(KEY_MODE)) !== mode || (await getItem(KEY_HASH)) !== h) {
    await clearSecurity();
    throw new Error("This phone did not store the lock. Please try again.");
  }
}

export async function clearSecurity(): Promise<void> {
  await Promise.all([
    delItem(KEY_MODE),
    delItem(KEY_HASH),
    delItem(KEY_HINT),
    delItem(KEY_ATTEMPTS),
    delItem(KEY_LOCK_UNTIL),
    delItem(KEY_RECOVERY_HASH),
    // Keep auto-lock preferences — they're harmless when no lock is set
    // and writers usually want them preserved for the next enable.
  ]);
}

// Generate a fresh printable recovery code, persist its hash, and
// return the raw code so the caller can render / print / share it.
// The recovery code lets a writer bypass the PIN entirely (single-use
// per generation cycle). We store the hash only, and regenerating a
// new one supersedes the old.
export async function generateRecoveryCode(): Promise<string> {
  // Format: 4 groups of 4 uppercase alphanumerics — 16 chars, ~74
  // bits of entropy after O and 0 / I and 1 are folded together.
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = await Crypto.getRandomBytesAsync(16);
  let raw = "";
  for (let i = 0; i < 16; i++) {
    raw += alphabet[bytes[i] % alphabet.length];
    if (i % 4 === 3 && i !== 15) raw += "-";
  }
  const h = await hash(raw);
  await setItem(KEY_RECOVERY_HASH, h);
  return raw;
}

export async function hasRecoveryCode(): Promise<boolean> {
  const h = await getItem(KEY_RECOVERY_HASH);
  return !!h;
}

// Try a recovery code. On success we reset attempts AND clear the
// stored hash so the code is single-use.
export async function attemptRecovery(code: string): Promise<boolean> {
  const expected = await getItem(KEY_RECOVERY_HASH);
  if (!expected) return false;
  const provided = await hash(code.toUpperCase().replace(/[^A-Z0-9\-]/g, ""));
  if (provided !== expected) return false;
  await Promise.all([
    delItem(KEY_RECOVERY_HASH),
    setItem(KEY_ATTEMPTS, "0"),
    setItem(KEY_LOCK_UNTIL, "0"),
  ]);
  return true;
}

export interface AttemptResult {
  ok: boolean;
  attempts: number;
  lockUntil: number;
}

// Try a secret. On success, resets the attempt counter and returns
// `{ ok: true }`. On failure, increments attempts and, on the 5th
// miss, sets a 15-min lockout.
export async function attemptUnlock(secret: string): Promise<AttemptResult> {
  const [modeRaw, expectedHash, attemptsRaw, lockUntilRaw] = await Promise.all([
    getItem(KEY_MODE),
    getItem(KEY_HASH),
    getItem(KEY_ATTEMPTS),
    getItem(KEY_LOCK_UNTIL),
  ]);
  const mode = (modeRaw as SecurityMode) ?? "none";
  if (mode === "none" || !expectedHash) {
    return { ok: true, attempts: 0, lockUntil: 0 };
  }
  const now = Date.now();
  const lockUntil = lockUntilRaw ? parseInt(lockUntilRaw, 10) || 0 : 0;
  if (lockUntil > now) {
    return { ok: false, attempts: MAX_ATTEMPTS, lockUntil };
  }

  const provided = await hash(secret);
  if (provided === expectedHash) {
    await Promise.all([setItem(KEY_ATTEMPTS, "0"), setItem(KEY_LOCK_UNTIL, "0")]);
    return { ok: true, attempts: 0, lockUntil: 0 };
  }
  // A finished lockout gives a fresh set of tries.
  const before = lockUntil > 0 ? 0 : attemptsRaw ? parseInt(attemptsRaw, 10) || 0 : 0;
  const attempts = before + 1;
  const newLock = attempts >= MAX_ATTEMPTS ? now + LOCKOUT_MS : 0;
  await Promise.all([
    setItem(KEY_ATTEMPTS, String(attempts)),
    setItem(KEY_LOCK_UNTIL, String(newLock)),
  ]);
  return { ok: false, attempts, lockUntil: newLock };
}

// Force-clear the lockout after a successful device-level auth or a
// deliberate PIN reset.
export async function resetAttempts(): Promise<void> {
  await Promise.all([setItem(KEY_ATTEMPTS, "0"), setItem(KEY_LOCK_UNTIL, "0")]);
}

// Ask the OS to authenticate the user via device PIN / biometrics.
// Returns true only if the OS gave a positive result.
export async function unlockWithDevice(): Promise<boolean> {
  try {
    const hasHw = await LocalAuthentication.hasHardwareAsync();
    if (!hasHw) return false;
    const enrolled = await LocalAuthentication.isEnrolledAsync();
    if (!enrolled) return false;
    const res = await LocalAuthentication.authenticateAsync({
      promptMessage: "Unlock My eScribe Engine",
      // Fall back to the device passcode so writers without biometrics
      // can still get in — that's the whole point of the recovery flow.
      disableDeviceFallback: false,
      cancelLabel: "Cancel",
    });
    if (res.success) {
      await resetAttempts();
      return true;
    }
    return false;
  } catch {
    return false;
  }
}
