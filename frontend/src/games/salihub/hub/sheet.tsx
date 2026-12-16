// SALIHUB hub — bottom sheet.
// -----------------------------------------------------------------
// A plain RN Modal with a fading scrim and a sheet that springs up
// from the bottom. Used for the game details, the "How picks work"
// rules and the spin result's sibling sheets. Built on Modal (not a
// third-party sheet) so it behaves the same on iOS, Android and web.

import { useEffect, useState, type ReactNode } from "react";
import {
  Animated,
  Easing,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { hub } from "./theme";
import { withFeel } from "../feel";

type Props = {
  visible: boolean;
  onClose: () => void;
  children: ReactNode;
  testID?: string;
  closeLabel?: string;
};

export default function HubSheet({
  visible,
  onClose,
  children,
  testID,
  closeLabel = "Close",
}: Props) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const rise = useState(() => new Animated.Value(0))[0];

  useEffect(() => {
    if (!visible) {
      rise.setValue(0);
      return;
    }
    Animated.timing(rise, {
      toValue: 1,
      duration: 280,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [visible, rise]);

  const translateY = rise.interpolate({
    inputRange: [0, 1],
    outputRange: [320, 0],
  });

  return (
    <Modal
      supportedOrientations={["portrait", "landscape", "landscape-left", "landscape-right"]}
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <View style={styles.root}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={withFeel(onClose)}
          accessibilityRole="button"
          accessibilityLabel={closeLabel}
        >
          <View
            style={[StyleSheet.absoluteFill, { backgroundColor: hub.scrim }]}
          />
        </Pressable>
        <Animated.View
          testID={testID}
          style={[
            styles.sheet,
            {
              maxHeight: height * 0.86,
              paddingBottom: Math.max(22, insets.bottom + 10),
              transform: [{ translateY }],
            },
          ]}
        >
          <View style={styles.grabber} />
          <ScrollView bounces={false} showsVerticalScrollIndicator={false}>
            {children}
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: "flex-end",
  },
  sheet: {
    width: "100%",
    maxWidth: 520,
    alignSelf: "center",
    backgroundColor: hub.sheet,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingTop: 10,
    paddingHorizontal: 22,
    boxShadow: "0px -8px 30px rgba(0, 0, 0, 0.18)",
  },
  grabber: {
    width: 40,
    height: 5,
    borderRadius: 3,
    backgroundColor: "#E2D2C2",
    alignSelf: "center",
    marginBottom: 14,
  },
});
