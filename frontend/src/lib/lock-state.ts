// Is MEE locked right now? One answer for the whole app.
//
// The PIN itself lives in security.ts. This module only remembers, for
// as long as the app runs, whether the writer has unlocked it. A fresh
// launch always starts locked when a PIN or passcode is set.

import AsyncStorage from "@react-native-async-storage/async-storage";
import { useSyncExternalStore } from "react";

import { clearSecurity, readSecurity } from "@/src/lib/security";

export type LockState = {
  /** "checking" until the phone's secure store has answered. */
  status: "checking" | "locked" | "open";
  /** A PIN or passcode is set (whether or not it is unlocked now). */
  configured: boolean;
};

let state: LockState = { status: "checking", configured: false };
const listeners = new Set<() => void>();

function set(next: LockState) {
  if (next.status === state.status && next.configured === state.configured) return;
  state = next;
  for (const l of listeners) l();
}

// iOS keeps secure items after an app is deleted. Without this, someone
// who reinstalls MEE would face a PIN from the old install.
const INSTALLED_KEY = "mee.installed.v1";
async function dropLockFromOldInstall(): Promise<void> {
  try {
    if (await AsyncStorage.getItem(INSTALLED_KEY)) return;
    await clearSecurity();
    await AsyncStorage.setItem(INSTALLED_KEY, "1");
  } catch {
    // Can't tell, so keep the lock.
  }
}

let started = false;
/** Reads the lock once per launch. */
export function startLock(): void {
  if (started) return;
  started = true;
  void (async () => {
    await dropLockFromOldInstall();
    const configured = (await readSecurity()).mode !== "none";
    if (state.status === "checking") {
      set({ configured, status: configured ? "locked" : "open" });
    }
  })();
}

export function lockNow(): void {
  if (state.configured) set({ configured: true, status: "locked" });
}

export function markUnlocked(): void {
  set({ ...state, status: "open" });
}

/** Call after a PIN is set or removed. The current visit stays open. */
export function setLockConfigured(configured: boolean): void {
  set({ configured, status: "open" });
}

export function getLockState(): LockState {
  return state;
}

export function useLockState(): LockState {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    getLockState,
    getLockState,
  );
}
