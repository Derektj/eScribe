import { Tabs } from "expo-router";

import { MeeNavBar } from "@/src/components/mee-nav-bar";

// The bottom bar is the MEE logo: tap it and it spreads out into the
// section icons (see src/components/mee-nav-bar.tsx). The icons, labels
// and step numbers live there; each screen here only sets its title.

export default function TabLayout() {
  return (
    <Tabs
      tabBar={(props) => <MeeNavBar {...props} />}
      screenOptions={{ headerShown: false }}
    >
      <Tabs.Screen name="documents" options={{ title: "Documents" }} />
      <Tabs.Screen name="environment" options={{ title: "Environment" }} />
      <Tabs.Screen name="fonts" options={{ title: "Fonts" }} />
      <Tabs.Screen name="cover-options" options={{ title: "Covers" }} />
      <Tabs.Screen name="index" options={{ title: "Drive" }} />
      <Tabs.Screen name="settings" options={{ title: "Settings" }} />
    </Tabs>
  );
}
