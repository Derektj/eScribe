// "Your next document" sheet, opened from the orange card on Drive.
//
// The card used to say "Tap to change" and do nothing. Now one tap
// opens this sheet with everything Start writing will use:
//   • Template: a sideways strip of every template you can use, your
//     own ones included, with the current one centred.
//   • Settings: text size, spacing, line spacing, page size and page
//     numbers, changed right here.
//   • Look: cover, paper and font, each one tap from its exact spot.
// Everything saves as you tap, so closing the sheet never loses work.

import Feather from "@react-native-vector-icons/feather";
import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useRef } from "react";
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { DENSITIES, DENSITY_LABEL } from "@/src/lib/density-scale";
import {
  FONT_SIZES,
  PAGE_SIZES,
  type FontSize,
  type LineSpacing,
  useWriterPrefs,
} from "@/src/lib/writer-prefs";
import type { ThemeColors } from "@/src/theme";

export type SheetTemplate = {
  id: string;
  name: string;
  icon: string;
  meta: string;
};

const CARD_W = 124;
const CARD_GAP = 10;
const LINE_CHOICES: LineSpacing[] = [1.0, 1.5, 2.0, 2.5];

function tick() {
  if (Platform.OS !== "web") Haptics.selectionAsync().catch(() => {});
}

export function NextDocSheet({
  visible,
  onClose,
  colors,
  accent,
  templates,
  selectedId,
  onPickTemplate,
  coverName,
  paperName,
  onCover,
  onPaper,
  onFont,
  onStart,
}: {
  visible: boolean;
  onClose: () => void;
  colors: ThemeColors;
  /** Third app colour, used for the settings icons. */
  accent: string;
  templates: SheetTemplate[];
  selectedId: string;
  onPickTemplate: (id: string) => void;
  coverName: string;
  paperName: string;
  onCover: () => void;
  onPaper: () => void;
  onFont: () => void;
  onStart: () => void;
}) {
  const insets = useSafeAreaInsets();
  const prefs = useWriterPrefs();
  const stripRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  const current =
    templates.find((x) => x.id === selectedId) ?? templates[0] ?? null;
  const sizeIdx = Math.max(0, FONT_SIZES.indexOf(prefs.fontSize));
  const stepSize = (d: number) => {
    const next =
      FONT_SIZES[Math.min(FONT_SIZES.length - 1, Math.max(0, sizeIdx + d))];
    if (next !== prefs.fontSize) {
      tick();
      prefs.setFontSize(next as FontSize);
    }
  };
  const lines = LINE_CHOICES.includes(prefs.lineSpacing)
    ? LINE_CHOICES
    : [...LINE_CHOICES, prefs.lineSpacing].sort((a, b) => a - b);

  // Centre the picked template when the sheet opens.
  useEffect(() => {
    if (!visible) return;
    const i = Math.max(
      0,
      templates.findIndex((x) => x.id === selectedId),
    );
    const id = setTimeout(() => {
      stripRef.current?.scrollTo({
        x: Math.max(0, i * (CARD_W + CARD_GAP) - CARD_W),
        animated: false,
      });
    }, 30);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const brand = colors.brandPrimary;
  const tint = colors.brandTertiary;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={st.root}>
        <Pressable
          style={st.scrim}
          onPress={onClose}
          accessibilityLabel="Close"
        />
        <View
          style={[
            st.sheet,
            {
              backgroundColor: colors.surface,
              paddingBottom: Math.max(insets.bottom, 12),
            },
          ]}
          testID="home-next-doc-sheet"
        >
          <View style={st.grabber} />
          <View style={st.head}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[st.eyebrow, { color: brand }]}>
                YOUR NEXT DOCUMENT
              </Text>
              <Text
                style={[st.title, { color: colors.onSurface }]}
                numberOfLines={1}
              >
                {current?.name ?? "Freestyle"}
              </Text>
            </View>
            <Pressable
              onPress={onClose}
              style={[st.close, { backgroundColor: colors.surfaceTertiary }]}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Done"
              testID="home-next-doc-close"
            >
              <Text style={[st.closeText, { color: colors.onSurface }]}>
                Done
              </Text>
            </Pressable>
          </View>

          <ScrollView
            style={{ flexShrink: 1 }}
            contentContainerStyle={{ paddingBottom: 12 }}
            showsVerticalScrollIndicator={false}
          >
            {/* Template */}
            <Text style={[st.label, { color: colors.muted }]}>TEMPLATE</Text>
            <ScrollView
              ref={stripRef}
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={st.strip}
              testID="home-next-doc-templates"
            >
              {templates.map((tpl) => {
                const on = tpl.id === (current?.id ?? "");
                return (
                  <Pressable
                    key={tpl.id}
                    onPress={() => {
                      tick();
                      onPickTemplate(tpl.id);
                    }}
                    style={({ pressed }) => [
                      st.tpl,
                      {
                        borderColor: on ? brand : colors.border,
                        backgroundColor: on ? tint : colors.surface,
                      },
                      pressed && { transform: [{ scale: 0.96 }] },
                    ]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={`${tpl.name}, ${tpl.meta}`}
                    testID={`home-next-doc-tpl-${tpl.id}`}
                  >
                    <View
                      style={[
                        st.tplIcon,
                        { backgroundColor: on ? brand : tint },
                      ]}
                    >
                      <Feather
                        name={tpl.icon as any}
                        size={16}
                        color={on ? "#fff" : brand}
                      />
                    </View>
                    <Text
                      style={[st.tplName, { color: colors.onSurface }]}
                      numberOfLines={2}
                    >
                      {tpl.name}
                    </Text>
                    <Text
                      style={[st.tplMeta, { color: colors.muted }]}
                      numberOfLines={1}
                    >
                      {tpl.meta}
                    </Text>
                    {on ? (
                      <View style={[st.tplCheck, { backgroundColor: brand }]}>
                        <Feather name="check" size={11} color="#fff" />
                      </View>
                    ) : null}
                  </Pressable>
                );
              })}
            </ScrollView>

            {/* Settings */}
            <Text style={[st.label, { color: colors.muted }]}>SETTINGS</Text>
            <View
              style={[
                st.group,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                },
              ]}
            >
              <Row icon="type" title="Text size" accent={accent} colors={colors}>
                <View style={st.stepper}>
                  <Step
                    icon="minus"
                    disabled={sizeIdx === 0}
                    onPress={() => stepSize(-1)}
                    colors={colors}
                    label="Smaller text"
                  />
                  <Text
                    style={[st.stepValue, { color: colors.onSurface }]}
                    accessibilityLabel={`${prefs.fontSize} point`}
                  >
                    {prefs.fontSize}
                    <Text style={{ fontSize: 11, color: colors.muted }}> pt</Text>
                  </Text>
                  <Step
                    icon="plus"
                    disabled={sizeIdx === FONT_SIZES.length - 1}
                    onPress={() => stepSize(1)}
                    colors={colors}
                    label="Bigger text"
                  />
                </View>
              </Row>
              <Divider colors={colors} />
              <Row
                icon="align-justify"
                title="Spacing"
                accent={accent}
                colors={colors}
                stacked
              >
                <Chips
                  colors={colors}
                  options={DENSITIES.map((d) => ({
                    key: d,
                    label: DENSITY_LABEL[d],
                  }))}
                  value={prefs.density}
                  onChange={(d) => prefs.setDensity(d)}
                  testID="home-next-doc-density"
                />
              </Row>
              <Divider colors={colors} />
              <Row
                icon="menu"
                title="Line spacing"
                accent={accent}
                colors={colors}
                stacked
              >
                <Chips
                  colors={colors}
                  options={lines.map((n) => ({
                    key: String(n),
                    label: `${n.toFixed(1)}×`,
                  }))}
                  value={String(prefs.lineSpacing)}
                  onChange={(k) => prefs.setLineSpacing(Number(k) as LineSpacing)}
                />
              </Row>
              <Divider colors={colors} />
              <Row
                icon="file"
                title="Page size"
                accent={accent}
                colors={colors}
                stacked
              >
                <Chips
                  colors={colors}
                  options={PAGE_SIZES.map((p) => ({ key: p, label: p }))}
                  value={prefs.pageSize}
                  onChange={(p) => prefs.setPageSize(p)}
                />
              </Row>
              <Divider colors={colors} />
              <Row icon="hash" title="Page numbers" accent={accent} colors={colors}>
                <Switch
                  value={prefs.pageNumbers}
                  onValueChange={(v) => {
                    tick();
                    prefs.setPageNumbers(v);
                  }}
                  trackColor={{ true: brand, false: colors.surfaceTertiary }}
                  thumbColor="#fff"
                  ios_backgroundColor={colors.surfaceTertiary}
                  accessibilityLabel="Page numbers"
                />
              </Row>
            </View>

            {/* Look */}
            <Text style={[st.label, { color: colors.muted }]}>LOOK</Text>
            <View
              style={[
                st.group,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                },
              ]}
            >
              <LinkRow
                icon="bookmark"
                title="Cover"
                value={coverName || "None"}
                onPress={onCover}
                colors={colors}
                accent={accent}
              />
              <Divider colors={colors} />
              <LinkRow
                icon="droplet"
                title="Paper"
                value={paperName || "None"}
                onPress={onPaper}
                colors={colors}
                accent={accent}
              />
              <Divider colors={colors} />
              <LinkRow
                icon="feather"
                title="Font"
                value={prefs.fontFamily || "Default"}
                onPress={onFont}
                colors={colors}
                accent={accent}
              />
            </View>
          </ScrollView>

          <Pressable
            onPress={onStart}
            style={({ pressed }) => [
              st.start,
              pressed && { transform: [{ scale: 0.98 }] },
            ]}
            accessibilityRole="button"
            accessibilityLabel={`Start writing: opens ${current?.name ?? "Freestyle"}`}
            testID="home-next-doc-start"
          >
            <LinearGradient
              colors={[colors.brandSecondary, colors.brandPrimary]}
              start={{ x: 0, y: 0 }}
              end={{ x: 0, y: 1 }}
              style={StyleSheet.absoluteFill}
            />
            <Feather name="play" size={16} color="#fff" />
            <Text style={st.startText}>Start writing</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function Row({
  icon,
  title,
  accent,
  colors,
  stacked,
  children,
}: {
  icon: string;
  title: string;
  accent: string;
  colors: ThemeColors;
  stacked?: boolean;
  children: React.ReactNode;
}) {
  return (
    <View style={[st.row, stacked && st.rowStacked]}>
      <View style={st.rowHead}>
        <View style={[st.rowIcon, { backgroundColor: accent + "1A" }]}>
          <Feather name={icon as any} size={14} color={accent} />
        </View>
        <Text style={[st.rowTitle, { color: colors.onSurface }]}>{title}</Text>
      </View>
      {children}
    </View>
  );
}

function LinkRow({
  icon,
  title,
  value,
  onPress,
  colors,
  accent,
}: {
  icon: string;
  title: string;
  value: string;
  onPress: () => void;
  colors: ThemeColors;
  accent: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        st.row,
        pressed && { backgroundColor: colors.surfaceTertiary },
      ]}
      accessibilityRole="button"
      accessibilityLabel={`${title}: ${value}. Opens ${title} settings`}
      testID={`home-next-doc-${title.toLowerCase()}`}
    >
      <View style={st.rowHead}>
        <View style={[st.rowIcon, { backgroundColor: accent + "1A" }]}>
          <Feather name={icon as any} size={14} color={accent} />
        </View>
        <Text style={[st.rowTitle, { color: colors.onSurface }]}>{title}</Text>
      </View>
      <View style={st.linkRight}>
        <Text
          style={[st.linkValue, { color: colors.muted }]}
          numberOfLines={1}
        >
          {value}
        </Text>
        <Feather name="chevron-right" size={18} color={colors.muted} />
      </View>
    </Pressable>
  );
}

function Chips<K extends string>({
  options,
  value,
  onChange,
  colors,
  testID,
}: {
  options: { key: K; label: string }[];
  value: string;
  onChange: (k: K) => void;
  colors: ThemeColors;
  testID?: string;
}) {
  return (
    <View
      style={[st.chips, { backgroundColor: colors.surfaceTertiary }]}
      testID={testID}
    >
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable
            key={o.key}
            onPress={() => {
              if (on) return;
              tick();
              onChange(o.key);
            }}
            style={[
              st.chip,
              on && {
                backgroundColor: colors.surface,
                shadowColor: "#000",
                shadowOpacity: 0.08,
                shadowRadius: 4,
                shadowOffset: { width: 0, height: 1 },
                elevation: 1,
              },
            ]}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
          >
            <Text
              style={[
                st.chipText,
                {
                  color: on ? colors.brandPrimary : colors.onSurfaceSecondary,
                },
              ]}
              numberOfLines={1}
            >
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function Step({
  icon,
  onPress,
  disabled,
  colors,
  label,
}: {
  icon: string;
  onPress: () => void;
  disabled: boolean;
  colors: ThemeColors;
  label: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={6}
      style={({ pressed }) => [
        st.step,
        { backgroundColor: colors.brandTertiary },
        disabled && { opacity: 0.4 },
        pressed && { transform: [{ scale: 0.9 }] },
      ]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Feather name={icon as any} size={16} color={colors.brandPrimary} />
    </Pressable>
  );
}

function Divider({ colors }: { colors: ThemeColors }) {
  return <View style={[st.divider, { backgroundColor: colors.border }]} />;
}

const st = StyleSheet.create({
  root: { flex: 1, justifyContent: "flex-end" },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: "rgba(20,12,8,0.45)" },
  sheet: {
    maxHeight: "90%",
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 8,
    paddingHorizontal: 16,
    width: "100%",
    maxWidth: 640,
    alignSelf: "center",
  },
  grabber: {
    alignSelf: "center",
    width: 40,
    height: 5,
    borderRadius: 3,
    backgroundColor: "rgba(0,0,0,0.15)",
    marginBottom: 10,
  },
  head: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 6 },
  eyebrow: { fontSize: 10, fontWeight: "800", letterSpacing: 1.6 },
  title: { fontSize: 22, fontWeight: "800", letterSpacing: -0.4, marginTop: 1 },
  close: {
    height: 36,
    paddingHorizontal: 16,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  closeText: { fontSize: 14, fontWeight: "700" },
  label: {
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1.4,
    marginTop: 16,
    marginBottom: 8,
    marginLeft: 4,
  },
  strip: { gap: CARD_GAP, paddingRight: 8, paddingVertical: 2 },
  tpl: {
    width: CARD_W,
    height: 116,
    borderRadius: 18,
    borderWidth: 1.5,
    padding: 11,
  },
  tplIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  tplName: { fontSize: 13, fontWeight: "800", lineHeight: 17 },
  tplMeta: { fontSize: 11, marginTop: 2 },
  tplCheck: {
    position: "absolute",
    top: 9,
    right: 9,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  group: { borderRadius: 20, borderWidth: 1, overflow: "hidden" },
  row: {
    minHeight: 54,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  rowStacked: { flexDirection: "column", alignItems: "stretch", gap: 10 },
  rowHead: { flexDirection: "row", alignItems: "center", gap: 10, flexShrink: 1 },
  rowIcon: {
    width: 28,
    height: 28,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  rowTitle: { fontSize: 15, fontWeight: "700" },
  stepper: { flexDirection: "row", alignItems: "center", gap: 10 },
  step: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  stepValue: { fontSize: 18, fontWeight: "800", minWidth: 50, textAlign: "center" },
  chips: { flexDirection: "row", borderRadius: 14, padding: 3, gap: 3 },
  chip: {
    flex: 1,
    height: 36,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  chipText: { fontSize: 13, fontWeight: "700" },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: 52 },
  linkRight: { flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 1, maxWidth: "60%" },
  linkValue: { fontSize: 13, fontWeight: "600", flexShrink: 1 },
  start: {
    marginTop: 8,
    height: 54,
    borderRadius: 18,
    overflow: "hidden",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  startText: { color: "#fff", fontSize: 16, fontWeight: "800" },
});
