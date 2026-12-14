// Tool chip row underneath the editor's top bar.
//
// One calm, horizontally scrolling row replaces the old three rows
// (font / eScribe / chapter pills, word-count line, sections strip):
//
//   [T Fraunces] [≡ Outline 3] [✦ eScribe tools] [+ Chapter] …
//
// Every chip shares one shape so the row reads as a single toolset.
// Word count and save status moved into the top bar's status line.

import Feather from "@react-native-vector-icons/feather";
import { memo } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import Animated, { FadeInRight } from "react-native-reanimated";

import { useT } from "@/src/i18n";
import { makeStyles, useTheme } from "@/src/theme";
import type { EditRequest } from "@/src/lib/editor-paginator";

interface EditorSubBarProps {
  fontFamily: string;
  showFontSelectorPill: boolean;
  /** Number of headings + sections, shown as a badge on Outline. */
  outlineCount: number;
  activeHeader: EditRequest | null;
  pageRotation: boolean;
  pageNumbers: boolean;
  onOpenFontPicker: () => void;
  onOpenOutline: () => void;
  onOpenPublisherTools: () => void;
  onInsertNewChapter: () => void;
  onClearActiveHeader: (pillId: string) => void;
  onOpenRotationMenu: () => void;
  onOpenNumberingMenu: () => void;
}

function Chip({
  icon,
  label,
  onPress,
  testID,
  tone = "plain",
  badge,
  labelFont,
  index,
  accessibilityLabel,
  trailingIcon,
}: {
  icon: string;
  label: string;
  onPress: () => void;
  testID: string;
  tone?: "plain" | "accent" | "solid";
  badge?: number;
  labelFont?: string;
  index: number;
  accessibilityLabel?: string;
  trailingIcon?: string;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const fg =
    tone === "solid" ? colors.onBrandPrimary : tone === "accent" ? colors.brandPrimary : colors.onSurface;
  return (
    <Animated.View entering={FadeInRight.delay(60 + index * 40).springify().damping(18)}>
      <Pressable
        onPress={onPress}
        testID={testID}
        accessibilityLabel={accessibilityLabel ?? label}
        style={({ pressed }) => [
          styles.chip,
          tone === "accent" && styles.chipAccent,
          tone === "solid" && styles.chipSolid,
          pressed && styles.pressed,
        ]}
      >
        <Feather name={icon as any} size={14} color={fg} />
        <Text
          style={[styles.chipText, { color: fg }, labelFont ? { fontFamily: labelFont } : null]}
          numberOfLines={1}
        >
          {label}
        </Text>
        {badge ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{badge}</Text>
          </View>
        ) : null}
        {trailingIcon ? <Feather name={trailingIcon as any} size={12} color={fg} /> : null}
      </Pressable>
    </Animated.View>
  );
}

function EditorSubBarBase({
  fontFamily,
  showFontSelectorPill,
  outlineCount,
  activeHeader,
  pageRotation,
  pageNumbers,
  onOpenFontPicker,
  onOpenOutline,
  onOpenPublisherTools,
  onInsertNewChapter,
  onClearActiveHeader,
  onOpenRotationMenu,
  onOpenNumberingMenu,
}: EditorSubBarProps) {
  const styles = useStyles();
  const t = useT();
  const headerText = activeHeader?.text ?? "";
  let i = 0;

  return (
    <View style={styles.wrap}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.row}
        keyboardShouldPersistTaps="always"
      >
        {showFontSelectorPill ? (
          <Chip
            index={i++}
            icon="type"
            label={fontFamily}
            onPress={onOpenFontPicker}
            testID="editor-font-pill"
            accessibilityLabel={`Font: ${fontFamily}. Tap to change.`}
            trailingIcon="chevron-down"
          />
        ) : null}
        <Chip
          index={i++}
          icon="list"
          label="Outline"
          badge={outlineCount}
          onPress={onOpenOutline}
          testID="editor-open-outline"
        />
        <Chip
          index={i++}
          icon="feather"
          label="eScribe tools"
          tone="accent"
          onPress={onOpenPublisherTools}
          testID="editor-escribe-pill"
        />
        <Chip
          index={i++}
          icon="plus"
          label="Chapter"
          onPress={onInsertNewChapter}
          testID="editor-new-chapter-pill"
          accessibilityLabel="Insert new chapter"
        />
        {activeHeader && headerText ? (
          <Chip
            index={i++}
            icon="bookmark"
            label={headerText.length > 22 ? `${headerText.slice(0, 22)}…` : headerText}
            tone="solid"
            trailingIcon="x"
            onPress={() => onClearActiveHeader(activeHeader.pillId)}
            testID="editor-active-header-chip"
            accessibilityLabel={`Running header: ${headerText}. Tap to clear.`}
          />
        ) : null}
        {pageRotation ? (
          <Chip
            index={i++}
            icon="rotate-cw"
            label={t("editor.pills.rotation")}
            onPress={onOpenRotationMenu}
            testID="editor-rotation-pill"
          />
        ) : null}
        {pageNumbers ? (
          <Chip
            index={i++}
            icon="hash"
            label={t("editor.pills.numbering")}
            onPress={onOpenNumberingMenu}
            testID="editor-numbering-pill"
          />
        ) : null}
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  wrap: { paddingBottom: 8 },
  row: { paddingHorizontal: 12, gap: 8, alignItems: "center" },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 34,
    paddingHorizontal: 13,
    borderRadius: 17,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipAccent: {
    backgroundColor: colors.brandTertiary,
    borderColor: "transparent",
  },
  chipSolid: { backgroundColor: colors.brandPrimary, borderColor: colors.brandPrimary },
  pressed: { opacity: 0.7, transform: [{ scale: 0.96 }] },
  chipText: { fontSize: 13, fontWeight: "600", maxWidth: 160 },
  badge: {
    minWidth: 18,
    height: 18,
    paddingHorizontal: 5,
    borderRadius: 9,
    backgroundColor: colors.onSurface,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: { color: colors.surface, fontSize: 10.5, fontWeight: "800" },
}));

export const EditorSubBar = memo(EditorSubBarBase);
