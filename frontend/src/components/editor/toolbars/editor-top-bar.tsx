// Sticky top bar for the editor screen.
//
//   [‹]  Title                         [theme] [⋯]
//        159 words · ● Saved
//
// The status line replaces the old separate word-count row and the
// loud orange title-warning banner: a small amber note appears inline
// only when the title has characters that will change on export.
// The parent screen owns all state; this component only renders it.

import Feather from "@react-native-vector-icons/feather";
import { memo, useEffect } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";

import { useT } from "@/src/i18n";
import {
  READING_THEMES,
  type ReadingTheme,
} from "@/src/components/editor/editor-constants";
import { makeStyles, useTheme } from "@/src/theme";

interface EditorTopBarProps {
  title: string;
  onTitleChange: (next: string) => void;
  readingTheme: ReadingTheme;
  onBack: () => void;
  onOpenThemePicker: () => void;
  onOpenFileOps: () => void;
  wordCount?: number;
  showWordCount?: boolean;
  savedLabel?: string;
  saving?: boolean;
  /** Short note shown in amber when the title needs attention. */
  titleNote?: string | null;
}

function EditorTopBarBase({
  title,
  onTitleChange,
  readingTheme,
  onBack,
  onOpenThemePicker,
  onOpenFileOps,
  wordCount = 0,
  showWordCount = true,
  savedLabel,
  saving,
  titleNote,
}: EditorTopBarProps) {
  const styles = useStyles();
  const { colors } = useTheme();
  const t = useT();
  const themeIcon = READING_THEMES[readingTheme].icon as string;

  // Save dot: gentle pulse while saving, calm green once saved.
  const pulse = useSharedValue(1);
  useEffect(() => {
    if (saving) {
      pulse.value = withRepeat(
        withSequence(withTiming(0.3, { duration: 450 }), withTiming(1, { duration: 450 })),
        -1,
      );
    } else {
      pulse.value = withTiming(1, { duration: 200 });
    }
  }, [saving, pulse]);
  const dotStyle = useAnimatedStyle(() => ({ opacity: pulse.value }));

  return (
    <View style={styles.topBar}>
      <Pressable
        onPress={onBack}
        hitSlop={10}
        testID="editor-back"
        style={({ pressed }) => [styles.roundBtn, pressed && styles.pressed]}
        accessibilityLabel="Back"
      >
        <Feather name="chevron-left" size={22} color={colors.onSurface} />
      </Pressable>
      <View style={styles.titleCol}>
        <TextInput
          value={title}
          onChangeText={(v) => onTitleChange(v.slice(0, 120))}
          maxLength={120}
          style={styles.titleInput}
          placeholder={t("editor.titlePlaceholder")}
          placeholderTextColor={colors.muted}
          numberOfLines={1}
          returnKeyType="done"
          testID="editor-title"
        />
        <View style={styles.statusRow}>
          {showWordCount ? (
            <Text style={styles.status}>
              {wordCount.toLocaleString()} {wordCount === 1 ? "word" : "words"}
            </Text>
          ) : null}
          {savedLabel ? (
            <View style={styles.savedWrap} testID="editor-saved-indicator">
              <Animated.View
                style={[
                  styles.dot,
                  { backgroundColor: saving ? colors.warning : colors.success },
                  dotStyle,
                ]}
              />
              <Text style={styles.status} numberOfLines={1}>
                {savedLabel}
              </Text>
            </View>
          ) : null}
          {titleNote ? (
            <View style={styles.noteWrap} testID="editor-title-warn">
              <Feather name="alert-circle" size={11} color={colors.warning} />
              <Text style={styles.note} numberOfLines={1}>
                {titleNote}
              </Text>
            </View>
          ) : null}
        </View>
      </View>
      <Pressable
        onPress={onOpenThemePicker}
        hitSlop={8}
        style={({ pressed }) => [styles.roundBtn, pressed && styles.pressed]}
        testID="editor-theme-toggle"
        accessibilityLabel="Reading theme"
      >
        <Feather name={themeIcon as any} size={18} color={colors.onSurface} />
      </Pressable>
      <Pressable
        onPress={onOpenFileOps}
        hitSlop={8}
        style={({ pressed }) => [styles.roundBtn, pressed && styles.pressed]}
        testID="editor-more"
        accessibilityLabel={t("editor.fileMenuAccessibility")}
      >
        <Feather name="more-horizontal" size={20} color={colors.onSurface} />
      </Pressable>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingTop: 6,
    paddingBottom: 8,
    gap: 8,
  },
  roundBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surfaceSecondary,
  },
  pressed: { opacity: 0.6, transform: [{ scale: 0.94 }] },
  titleCol: { flex: 1, minWidth: 0 },
  titleInput: {
    color: colors.onSurface,
    fontSize: 17,
    fontWeight: "700",
    letterSpacing: -0.2,
    paddingVertical: 0,
  },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: 2,
    overflow: "hidden",
  },
  status: { color: colors.muted, fontSize: 11.5 },
  savedWrap: { flexDirection: "row", alignItems: "center", gap: 5, flexShrink: 1 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  noteWrap: { flexDirection: "row", alignItems: "center", gap: 3, flexShrink: 1 },
  note: { color: colors.warning, fontSize: 11, fontWeight: "600", flexShrink: 1 },
}));

export const EditorTopBar = memo(EditorTopBarBase);
