import Feather from "@react-native-vector-icons/feather";
import { Tabs } from "expo-router";
import RetroCarIcon from "@/src/components/retro-car-icon";
import { Platform, StyleSheet, Text, View } from "react-native";

import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useBackground } from "@/src/lib/background";
import { useUpdateReady } from "@/src/lib/updates-store";

// Tab bar look: one orange accent (the brand colour, not the per-tier
// tint), a soft pill behind the active icon, and small step numbers
// that turn orange on the active tab.
const TAB_ORANGE = "#EA580C";
const TAB_MUTED = "#8A817A";
const TAB_PILL = "#FFEDD5";

function Pill({
  focused,
  children,
}: {
  focused: boolean;
  children: React.ReactNode;
}) {
  return (
    <View style={[styles.pill, focused && styles.pillOn]}>{children}</View>
  );
}

// Wizard tab icon with its step number.
function StepIcon({
  step,
  name,
  color,
  focused,
}: {
  step: string;
  name: string;
  color: string;
  focused: boolean;
}) {
  return (
    <Pill focused={focused}>
      <Feather name={name as any} color={color} size={21} />
      <View
        style={[
          styles.stepBadge,
          focused ? styles.stepBadgeOn : styles.stepBadgeOff,
        ]}
      >
        <Text style={[styles.stepBadgeText, !focused && { color: TAB_MUTED }]}>
          {step}
        </Text>
      </View>
    </Pill>
  );
}

// Settings icon with an optional red "update ready" dot.
function SettingsIcon({ color, focused }: { color: string; focused: boolean }) {
  const updateReady = useUpdateReady();
  return (
    <Pill focused={focused}>
      <Feather name="settings" color={color} size={21} />
      {updateReady ? (
        <View style={styles.updateDot} testID="tab-settings-update-dot" />
      ) : null}
    </Pill>
  );
}

function TabLabel({
  label,
  color,
  focused,
}: {
  label: string;
  color: string;
  focused: boolean;
}) {
  return (
    <Text
      style={[styles.label, { color }, focused && styles.labelOn]}
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={0.8}
    >
      {label}
    </Text>
  );
}

export default function TabLayout() {
  const { tabBar } = useBackground();
  const insets = useSafeAreaInsets();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: TAB_ORANGE,
        tabBarInactiveTintColor: TAB_MUTED,
        tabBarStyle: {
          backgroundColor: tabBar,
          borderTopColor: "rgba(28,25,23,0.06)",
          borderTopWidth: StyleSheet.hairlineWidth,
          paddingTop: 6,
          shadowColor: "#7C2D12",
          shadowOpacity: 0.08,
          shadowRadius: 12,
          shadowOffset: { width: 0, height: -4 },
          elevation: 12,
          ...(Platform.OS === "web"
            ? { height: 70 }
            : { height: 62 + insets.bottom }),
        },
        tabBarItemStyle: { alignSelf: "center", paddingTop: 2 },
        tabBarIconStyle: { marginBottom: 2 },
      }}
    >
      <Tabs.Screen
        name="documents"
        options={{
          title: "Documents",
          tabBarLabel: ({ color, focused }) => (
            <TabLabel label="Documents" color={color as string} focused={focused} />
          ),
          tabBarIcon: ({ color, focused }) => (
            <StepIcon
              step="1"
              name="file-text"
              color={color as string}
              focused={focused}
            />
          ),
          tabBarButtonTestID: "tab-documents",
        }}
      />
      <Tabs.Screen
        name="environment"
        options={{
          title: "Environment",
          tabBarLabel: ({ color, focused }) => (
            <TabLabel label="Environment" color={color as string} focused={focused} />
          ),
          tabBarIcon: ({ color, focused }) => (
            <StepIcon step="2" name="layers" color={color as string} focused={focused} />
          ),
          tabBarButtonTestID: "tab-environment",
        }}
      />
      <Tabs.Screen
        name="fonts"
        options={{
          title: "Fonts",
          tabBarLabel: ({ color, focused }) => (
            <TabLabel label="Fonts" color={color as string} focused={focused} />
          ),
          tabBarIcon: ({ color, focused }) => (
            <StepIcon step="3" name="type" color={color as string} focused={focused} />
          ),
          tabBarButtonTestID: "tab-fonts",
        }}
      />
      <Tabs.Screen
        name="cover-options"
        options={{
          title: "Covers",
          tabBarLabel: ({ color, focused }) => (
            <TabLabel label="Covers" color={color as string} focused={focused} />
          ),
          tabBarIcon: ({ color, focused }) => (
            <StepIcon
              step="4"
              name="bookmark"
              color={color as string}
              focused={focused}
            />
          ),
          tabBarButtonTestID: "tab-cover-options",
        }}
      />
      <Tabs.Screen
        name="index"
        options={{
          title: "Drive",
          tabBarLabel: ({ color, focused }) => (
            <TabLabel label="Drive" color={color as string} focused={focused} />
          ),
          tabBarIcon: ({ color, focused }) => (
            <Pill focused={focused}>
              <RetroCarIcon size={24} color={color as string} />
            </Pill>
          ),
          tabBarButtonTestID: "tab-drive",
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: "Settings",
          tabBarLabel: ({ color, focused }) => (
            <TabLabel label="Settings" color={color as string} focused={focused} />
          ),
          tabBarIcon: ({ color, focused }) => (
            <SettingsIcon color={color as string} focused={focused} />
          ),
          tabBarButtonTestID: "tab-settings",
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  pill: {
    width: 50,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  pillOn: { backgroundColor: TAB_PILL },
  stepBadge: {
    position: "absolute",
    top: -3,
    right: 4,
    minWidth: 15,
    height: 15,
    borderRadius: 8,
    paddingHorizontal: 3,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
  },
  stepBadgeOn: { backgroundColor: TAB_ORANGE, borderColor: "#FFFFFF" },
  stepBadgeOff: { backgroundColor: "#F5F0E8", borderColor: "#FFFFFF" },
  stepBadgeText: {
    color: "#FFFFFF",
    fontSize: 8.5,
    fontWeight: "900",
    lineHeight: 11,
  },
  label: {
    fontSize: 10.5,
    fontWeight: "600",
    letterSpacing: 0.1,
    marginTop: 1,
  },
  labelOn: { fontWeight: "800" },
  updateDot: {
    position: "absolute",
    top: 1,
    right: 9,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#E53935",
    borderWidth: 1,
    borderColor: "#FFFFFF",
    zIndex: 2,
  },
});
