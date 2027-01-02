// Root layout. Wires up all app-wide providers, kicks off the OTA
// update poller, and mounts the Stack navigator. As of the June 2026
// flow rebuild there is NO paywall overlay here — every launch lands on
// /start (via app/index.tsx) which then routes forward to /versions,
// /eula, or /(tabs) depending on license + EULA state. LicenseGuard
// (renders nothing) only redirects unpaid writers back to /start.

import * as Updates from "expo-updates";
import { QueryClientProvider } from "@tanstack/react-query";
import { Stack } from "expo-router";
import { useEffect, useState } from "react";
import { LogBox, Platform, ScrollView, StatusBar, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { BootSplash, shouldSkipBootSplash } from "@/src/components/boot-splash";
import { ErrorBoundary } from "@/src/components/error-boundary";
import { LanguageTierGuard } from "@/src/components/language-tier-guard";
import { LicenseGuard } from "@/src/components/license-guard";
import { LockGuard } from "@/src/components/lock-guard";
import { NavHistoryTracker } from "@/src/components/nav-history-tracker";
import { SwipeBack } from "@/src/components/swipe-back";
import { BackgroundProvider } from "@/src/lib/background";
import { ensureCustomFontsLoaded } from "@/src/lib/custom-fonts";
import { hydrateActiveLocale } from "@/src/lib/i18n-bootstrap";
import { initIAP } from "@/src/lib/iap";
import { UpdatesStore } from "@/src/lib/updates-store";
import { WriterPrefsProvider } from "@/src/lib/writer-prefs";
import { AccentProvider } from "@/src/theme";
import { queryClient } from "@/src/query-client";

LogBox.ignoreAllLogs(true);

// On web the Expo dev client surfaces every `console.error` as a
// red toast at the bottom of the screen. react-native-web's
// Animated.View leaks the native-only `collapsable` prop onto its
// DOM node, which React flags as an invalid attribute. It's purely
// cosmetic (zero functional impact, zero presence on native) so we
// swallow just that one message at the source. Any other error
// still reaches the toast and the console.
if (Platform.OS === "web") {
  const origConsoleError = console.error;
  console.error = (...args: unknown[]) => {
    const first = args[0];
    if (typeof first === "string") {
      if (
        first.includes("non-boolean attribute") ||
        first.includes("collapsable")
      ) {
        return;
      }
    }
    origConsoleError(...(args as Parameters<typeof console.error>));
  };
}

// Make the Android native scrollbar sticky on every ScrollView in the app
// (iOS auto-fades it per platform convention; web is handled via the
// runtime <style> injection below). We only patch defaultProps once at
// module scope so instances created later inherit the override.
if (Platform.OS === "android") {
  const existing = (ScrollView as any).defaultProps || {};
  (ScrollView as any).defaultProps = { ...existing, persistentScrollbar: true };
}

// On web the Expo dev server serves a bare HTML shell (our +html.tsx
// customisations only apply to production static builds), so we inject
// the global "always-visible, thick, right-side" scrollbar styles at
// runtime instead. Guarded against being installed twice.
if (Platform.OS === "web" && typeof document !== "undefined") {
  const STYLE_ID = "mee-global-scrollbars";
  if (!document.getElementById(STYLE_ID)) {
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
      /* Opt the whole app out of overlay/auto-hiding scrollbars so our
         custom thick-bar styles take effect on Chromium, Safari, and
         Firefox alike. Linux/ChromeOS default to zero-width overlay
         bars which would otherwise ignore ::-webkit-scrollbar widths. */
      html, body, * {
        scrollbar-color: rgba(0,0,0,0.55) rgba(0,0,0,0.08) !important;
      }
      *::-webkit-scrollbar {
        -webkit-appearance: none !important;
        appearance: none !important;
        width: 16px !important;
        height: 16px !important;
        display: block !important;
        background: rgba(0,0,0,0.08) !important;
      }
      *::-webkit-scrollbar-track {
        background: rgba(0,0,0,0.08) !important;
        border-radius: 10px !important;
      }
      *::-webkit-scrollbar-thumb {
        background-color: rgba(0,0,0,0.55) !important;
        border-radius: 10px !important;
        border: 3px solid transparent !important;
        background-clip: content-box !important;
        min-height: 40px !important;
      }
      *::-webkit-scrollbar-thumb:hover {
        background-color: rgba(0,0,0,0.78) !important;
        background-clip: content-box !important;
      }
      *::-webkit-scrollbar-corner {
        background: rgba(0,0,0,0.08) !important;
      }
      @media (prefers-color-scheme: dark) {
        html, body, * {
          scrollbar-color: rgba(255,255,255,0.55) rgba(255,255,255,0.1) !important;
        }
        *::-webkit-scrollbar,
        *::-webkit-scrollbar-track,
        *::-webkit-scrollbar-corner {
          background: rgba(255,255,255,0.1) !important;
        }
        *::-webkit-scrollbar-thumb {
          background-color: rgba(255,255,255,0.55) !important;
        }
        *::-webkit-scrollbar-thumb:hover {
          background-color: rgba(255,255,255,0.78) !important;
        }
      }
    `;
    document.head.appendChild(style);
  }
}

// Kick off an OTA update check on cold launch. This is best-effort —
// on dev / web / Expo Go the call throws and we silently no-op. When
// running from an EAS-produced build with `expo-updates` configured
// (Emergent's Publish flow does this) new JS bundles are fetched here
// and applied on the next launch, or immediately via reloadAsync().
async function pollForOtaUpdate() {
  try {
    if (!Updates.isEnabled) return;
    const check = await Updates.checkForUpdateAsync();
    if (check.isAvailable) {
      await Updates.fetchUpdateAsync();
      // A new bundle is now on disk waiting to be applied. Flip the
      // shared store so the Settings tab renders its "update ready"
      // dot — the writer decides when to reload.
      UpdatesStore.setReady(true);
      // We don't call reloadAsync() automatically — that yanks the app
      // out from under the writer. The bundle will apply on next open.
    }
  } catch {
    // Not available in this environment (dev / preview / Expo Go).
  }
}

export default function RootLayout() {
  const [splashDone, setSplashDone] = useState(shouldSkipBootSplash);

  useEffect(() => {
    void initIAP();
    void pollForOtaUpdate();
    // Hydrate the active language profile BEFORE routes render so
    // every screen opens in the writer's chosen locale, not English.
    void hydrateActiveLocale();
    // Re-register any writer-uploaded (Carpet) fonts with expo-font so
    // every Text that references them renders in the right typeface on
    // this launch, not just the one they were uploaded in.
    void ensureCustomFontsLoaded();
  }, []);

  return (
    <ErrorBoundary>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <SafeAreaProvider>
          <QueryClientProvider client={queryClient}>
            <AccentProvider>
            <BackgroundProvider>
              <WriterPrefsProvider>
                <KeyboardProvider>
                  <StatusBar barStyle="dark-content" />
                  <View style={{ flex: 1 }}>
                    <Stack
                      screenOptions={{
                        headerShown: false,
                        // Swipe right to leave any page. On iPhone/iPad the
                        // swipe works from anywhere on the page, not just
                        // the thin left edge (Android: see SwipeBack).
                        gestureEnabled: true,
                        fullScreenGestureEnabled: true,
                      }}
                    >
                      {/* The editor page has drawing, text selection and
                          a scroll rail, so its swipe starts from a wider
                          left edge instead of anywhere. */}
                      <Stack.Screen
                        name="editor/[id]"
                        options={{
                          fullScreenGestureEnabled: false,
                          gestureResponseDistance: { start: 48 },
                        }}
                      />
                      {/* In a game the screen belongs to the game. */}
                      <Stack.Screen
                        name="salihub/[slug]/play"
                        options={{ fullScreenGestureEnabled: false }}
                      />
                    </Stack>
                    <SwipeBack />
                    <LicenseGuard />
                    <LanguageTierGuard />
                    <NavHistoryTracker />
                    <LockGuard />
                    {!splashDone ? (
                      <BootSplash onDone={() => setSplashDone(true)} />
                    ) : null}
                  </View>
                </KeyboardProvider>
              </WriterPrefsProvider>
            </BackgroundProvider>
            </AccentProvider>
          </QueryClientProvider>
        </SafeAreaProvider>
      </GestureHandlerRootView>
    </ErrorBoundary>
  );
}
