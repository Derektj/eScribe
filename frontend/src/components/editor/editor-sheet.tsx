// Shared animated bottom sheet for the editor.
//
// Why this exists: the old editor sheets were plain `<Modal
// animationType="slide">` cards pinned to the bottom of the screen.
// Two things broke them on iPhone:
//   1. Their list was an AppScrollView whose wrapper is `flex: 1`;
//      inside an auto-height sheet that collapses to 0px, so the
//      sheet rendered as a thin strip.
//   2. The editor WebView keeps the keyboard up, and the keyboard
//      window sits above every Modal — so that thin strip was hidden
//      behind the keyboard and the tap looked like it did nothing.
//
// This sheet fixes both: callers dismiss the keyboard before opening
// (see `dismissKeyboard` in the editor), the sheet has an explicit
// max height, and the content area is a plain ScrollView.
//
// Motion: backdrop fades, sheet springs up; drag the grab handle /
// header down to dismiss.

import Feather from "@react-native-vector-icons/feather";
import { type ReactNode, useEffect, useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import {
  Gesture,
  GestureDetector,
  GestureHandlerRootView,
} from "react-native-gesture-handler";
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { makeStyles, useTheme } from "@/src/theme";

export interface EditorSheetProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  icon?: string;
  /** Extra node rendered at the right of the title row. */
  headerRight?: ReactNode;
  /** Sticky node under the header (search box, tabs…). */
  stickyHeader?: ReactNode;
  /** Sticky footer (primary action). */
  footer?: ReactNode;
  /** Fraction of the screen height the sheet may use. Default 0.82. */
  maxHeightRatio?: number;
  /** When false the body is rendered as-is (caller manages scrolling). */
  scroll?: boolean;
  children: ReactNode;
  testID?: string;
}

const SPRING = { damping: 22, stiffness: 220, mass: 0.9 } as const;

export function EditorSheet({
  visible,
  onClose,
  title,
  subtitle,
  icon,
  headerRight,
  stickyHeader,
  footer,
  maxHeightRatio = 0.82,
  scroll = true,
  children,
  testID,
}: EditorSheetProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const maxHeight = Math.round(height * maxHeightRatio);

  // Keep the Modal mounted until the exit animation has finished.
  const [mounted, setMounted] = useState(visible);
  const progress = useSharedValue(0); // 0 hidden → 1 shown
  const dragY = useSharedValue(0);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      dragY.value = 0;
      progress.value = withSpring(1, SPRING);
    } else if (mounted) {
      progress.value = withTiming(
        0,
        { duration: 200, easing: Easing.in(Easing.cubic) },
        (done) => {
          if (done) runOnJS(setMounted)(false);
        },
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
  }));
  const sheetStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: (1 - progress.value) * (maxHeight + 40) + dragY.value },
    ],
  }));

  const pan = Gesture.Pan()
    .activeOffsetY(6)
    .onUpdate((e) => {
      dragY.value = Math.max(0, e.translationY);
    })
    .onEnd((e) => {
      if (dragY.value > 110 || e.velocityY > 900) {
        runOnJS(onClose)();
      } else {
        dragY.value = withSpring(0, SPRING);
      }
    });

  if (!mounted) return null;

  return (
    <Modal
      visible
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <GestureHandlerRootView style={{ flex: 1 }}>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={{ flex: 1 }}
        >
          <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, backdropStyle]}>
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={onClose}
              accessibilityLabel="Close"
            />
          </Animated.View>
          <View style={styles.anchor} pointerEvents="box-none">
            <Animated.View
              style={[
                styles.sheet,
                { maxHeight, paddingBottom: Math.max(insets.bottom, 14) },
                sheetStyle,
              ]}
              testID={testID}
            >
              <GestureDetector gesture={pan}>
                <View style={styles.grabZone}>
                  <View style={styles.handle} />
                  <View style={styles.titleRow}>
                    {icon ? (
                      <View style={styles.titleIcon}>
                        <Feather
                          name={icon as any}
                          size={16}
                          color={colors.brandPrimary}
                        />
                      </View>
                    ) : null}
                    <View style={{ flex: 1 }}>
                      <Text style={styles.title}>{title}</Text>
                      {subtitle ? (
                        <Text style={styles.subtitle}>{subtitle}</Text>
                      ) : null}
                    </View>
                    {headerRight}
                    <TouchableOpacity
                      onPress={onClose}
                      hitSlop={12}
                      style={styles.closeBtn}
                      accessibilityLabel="Close"
                      testID={testID ? `${testID}-close` : undefined}
                    >
                      <Feather name="x" size={18} color={colors.onSurfaceSecondary} />
                    </TouchableOpacity>
                  </View>
                </View>
              </GestureDetector>
              {stickyHeader ? <View style={styles.sticky}>{stickyHeader}</View> : null}
              {scroll ? (
                <ScrollView
                  style={styles.body}
                  contentContainerStyle={styles.bodyContent}
                  keyboardShouldPersistTaps="handled"
                  showsVerticalScrollIndicator={false}
                >
                  {children}
                </ScrollView>
              ) : (
                <View style={[styles.body, styles.bodyContent]}>{children}</View>
              )}
              {footer ? <View style={styles.footer}>{footer}</View> : null}
            </Animated.View>
          </View>
        </KeyboardAvoidingView>
      </GestureHandlerRootView>
    </Modal>
  );
}

/** Full-width primary action used in sheet footers. */
export function SheetPrimaryButton({
  label,
  icon,
  onPress,
  disabled,
  testID,
}: {
  label: string;
  icon?: string;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      testID={testID}
      style={({ pressed }) => [
        styles.primaryBtn,
        disabled && { opacity: 0.45 },
        pressed && { transform: [{ scale: 0.98 }], opacity: 0.9 },
      ]}
    >
      {icon ? <Feather name={icon as any} size={16} color={colors.onBrandPrimary} /> : null}
      <Text style={styles.primaryBtnText}>{label}</Text>
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => ({
  backdrop: { backgroundColor: "rgba(20,16,12,0.42)" },
  anchor: { flex: 1, justifyContent: "flex-end" },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: -6 },
    elevation: 24,
    overflow: "hidden",
  },
  grabZone: { paddingTop: 8, paddingHorizontal: 20, paddingBottom: 10 },
  handle: {
    alignSelf: "center",
    width: 38,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.borderStrong,
    marginBottom: 12,
  },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  titleIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    backgroundColor: colors.brandTertiary,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    color: colors.onSurface,
    fontSize: 19,
    fontWeight: "700",
    letterSpacing: -0.3,
  },
  subtitle: { color: colors.muted, fontSize: 12.5, marginTop: 2, lineHeight: 17 },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.surfaceSecondary,
    alignItems: "center",
    justifyContent: "center",
  },
  sticky: { paddingHorizontal: 20, paddingBottom: 10 },
  body: { flexGrow: 0, flexShrink: 1 },
  bodyContent: { paddingHorizontal: 20, paddingBottom: 12 },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
  },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    height: 50,
    borderRadius: 16,
    backgroundColor: colors.brandPrimary,
    shadowColor: colors.brandPrimary,
    shadowOpacity: 0.3,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  primaryBtnText: {
    color: colors.onBrandPrimary,
    fontSize: 15,
    fontWeight: "700",
    letterSpacing: 0.2,
  },
}));
