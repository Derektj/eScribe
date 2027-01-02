// Hides MEE's picture in Android's recent-apps screen. Only present in
// an Android build: Expo Go, iPhone and web get null. iPhone is covered
// in src/components/lock-guard.tsx instead.

import { requireOptionalNativeModule } from "expo-modules-core";

export type RecentsMaskModule = { setHidden(hidden: boolean): Promise<void> };

export default requireOptionalNativeModule<RecentsMaskModule>("RecentsMask");
