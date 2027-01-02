// Global auto-lock enforcer.
//
// Watches AppState transitions — when the app goes background → active
// AND a PIN/passcode lock is configured AND auto-lock is toggled on
// AND the elapsed background time exceeds the configured threshold,
// we lock the app; LockGuard then sends the writer to /start.
//
// This matches how banking apps / password managers behave: they
// re-lock when you switch to another app and come back after N
// minutes, not while you're actively using the app.

import { useEffect, useRef } from "react";
import { AppState, type AppStateStatus } from "react-native";

import { lockNow } from "@/src/lib/lock-state";
import { readSecurity } from "@/src/lib/security";

// `included` is false only once we know the version has no auto-lock.
export function useAutoLock(included: boolean) {
  const includedRef = useRef(included);
  useEffect(() => {
    includedRef.current = included;
  }, [included]);
  const lastBackgroundedAtRef = useRef<number>(0);
  const appStateRef = useRef<AppStateStatus>(AppState.currentState);

  useEffect(() => {
    const sub = AppState.addEventListener("change", async (next) => {
      const prev = appStateRef.current;
      appStateRef.current = next;

      // Went to background/inactive — record the timestamp so we can
      // measure how long we were gone when we come back.
      if (prev === "active" && next !== "active") {
        lastBackgroundedAtRef.current = Date.now();
        return;
      }

      // Back to active — check whether we crossed the threshold.
      if (next === "active" && lastBackgroundedAtRef.current > 0) {
        const elapsed = Date.now() - lastBackgroundedAtRef.current;
        lastBackgroundedAtRef.current = 0;
        const cfg = await readSecurity();
        const enabled =
          includedRef.current && cfg.mode !== "none" && cfg.autoLockOn && cfg.autoLockMin > 0;
        if (enabled) {
          const thresholdMs = cfg.autoLockMin * 60_000;
          if (elapsed >= thresholdMs) {
            lockNow();
          }
        }
      }
    });

    return () => sub.remove();
  }, []);
}
