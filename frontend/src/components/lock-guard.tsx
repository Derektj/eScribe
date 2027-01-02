// Keeps everything the writer made behind the PIN or passcode.
//
// While MEE is locked only the Start page and the public pages (the
// versions, the EULA, the guide) can be seen. Any other page, whether
// it was left open before an auto-lock or opened through a link such as
// mee://editor/..., is covered at once and sent back to Start.

import Feather from "@react-native-vector-icons/feather";
import { router, useSegments } from "expo-router";
import { useEffect, useState } from "react";
import { AppState, Platform, StyleSheet, View } from "react-native";

import RecentsMask from "@/modules/expo-recents-mask";
import { useAutoLock } from "@/src/lib/auto-lock";
import { useEntitlements } from "@/src/lib/entitlements";
import { startLock, useLockState } from "@/src/lib/lock-state";
import { mee, useAccent } from "@/src/theme";

const OPEN_ROUTES = new Set(["", "index", "start", "versions", "eula", "about", "docs", "licenses"]);

export function LockGuard() {
  useAccent();
  const ent = useEntitlements();
  // Until the version is known, keep to the safe side and lock.
  useAutoLock(ent.loading || ent.has("auto_lock"));
  const masksRecents = ent.loading || ent.has("locked_recents_mask");
  const { status, configured } = useLockState();
  const segments = useSegments() as string[];
  const isPrivate = !OPEN_ROUTES.has(segments[0] ?? "");
  const [away, setAway] = useState(false);

  useEffect(startLock, []);

  // Android needs telling ahead of time, and covers every page.
  const hideRecents = configured && masksRecents;
  useEffect(() => {
    if (Platform.OS === "android") RecentsMask?.setHidden(hideRecents).catch(() => {});
  }, [hideRecents]);

  // iPhone takes its app-switcher picture as the app goes inactive.
  useEffect(() => {
    if (Platform.OS !== "ios") return;
    const sub = AppState.addEventListener("change", (s) => setAway(s !== "active"));
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (status !== "locked" || !isPrivate) return;
    // Drop the pages underneath too, so a swipe back can't reach them.
    if (router.canDismiss()) router.dismissAll();
    router.replace("/start");
  }, [status, isPrivate]);

  const covered = isPrivate && (status !== "open" || (away && configured && masksRecents));
  if (!covered) return null;
  return (
    <View style={[StyleSheet.absoluteFill, styles.cover]} testID="lock-cover">
      <Feather name="lock" size={28} color={mee.orange} />
    </View>
  );
}

const styles = StyleSheet.create({
  cover: {
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 1000,
    elevation: 1000,
  },
});
