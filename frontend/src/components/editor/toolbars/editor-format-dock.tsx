// Floating formatting dock for the native editor.
//
// Replaces pell's stock RichToolbar (grey bar of small PNG icons)
// with a rounded, floating dock of grouped buttons:
//
//   [⌄] | ↶ ↷ | B I U S | H1 H2 H3 | • 1. ❝ | ⟸ ≡ ⟹ ☰ | ⇤ ⇥ | ⊞ | Tx
//
// Buttons that match the formatting under the caret are highlighted
// (we subscribe to pell's selection-change feed via registerToolbar).
// The "hide keyboard" button only shows while the keyboard is up.
// When the caret is inside a table, a table bar slides in above the
// dock with add/remove row and column, delete table and "exit table".

import Feather from "@react-native-vector-icons/feather";
import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";
import { memo, type ReactNode, type RefObject, useEffect, useState } from "react";
import { Platform, Pressable, ScrollView, Text, View } from "react-native";
import { actions, type RichEditor } from "react-native-pell-rich-editor";
import Animated, { FadeIn, FadeOut, LinearTransition } from "react-native-reanimated";

import { makeStyles, useTheme } from "@/src/theme";

type Btn = {
  action: string;
  label: string;
  render: (color: string) => ReactNode;
};

export type TableOp =
  | "rowAbove"
  | "rowBelow"
  | "colLeft"
  | "colRight"
  | "delRow"
  | "delCol"
  | "delTable"
  | "exit";

interface Props {
  editorRef: RefObject<RichEditor | null>;
  keyboardVisible: boolean;
  /** True while the caret is inside a table cell. */
  tableActive?: boolean;
  onTableAction?: (op: TableOp) => void;
  onHideKeyboard: () => void;
  onInsertTable: () => void;
  tableLocked: boolean;
  bottomInset: number;
}

const tap = () => {
  if (Platform.OS === "ios") Haptics.selectionAsync().catch(() => {});
};

function EditorFormatDockBase({
  editorRef,
  keyboardVisible,
  tableActive = false,
  onTableAction,
  onHideKeyboard,
  onInsertTable,
  tableLocked,
  bottomInset,
}: Props) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [selected, setSelected] = useState<any[]>([]);

  // Subscribe to pell's selection feed so active styles light up.
  useEffect(() => {
    let alive = true;
    let tries = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const attach = () => {
      const ed: any = editorRef.current;
      if (ed?.registerToolbar) {
        ed.registerToolbar((items: any[]) => {
          if (alive) setSelected(items ?? []);
        });
        return;
      }
      if (tries++ < 20) timer = setTimeout(attach, 250);
    };
    attach();
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [editorRef]);

  const isOn = (action: string) =>
    selected.includes(action) || selected.some((s) => s && s.type === action);

  const txt = (s: string, extra?: object) =>
    function renderGlyph(c: string) {
      return <Text style={[styles.glyph, { color: c }, extra]}>{s}</Text>;
    };
  const ico = (name: string) =>
    function renderIcon(c: string) {
      return <Feather name={name as any} size={17} color={c} />;
    };

  const groups: Btn[][] = [
    [
      { action: "__caret:left", label: "Move cursor left (hold for a word)", render: ico("chevron-left") },
      { action: "__caret:right", label: "Move cursor right (hold for a word)", render: ico("chevron-right") },
      { action: "__caret:selectWord", label: "Select word (tap again for the next word)", render: txt("Word", { fontSize: 12, fontWeight: "800" }) },
      { action: "__caret:deleteWord", label: "Delete the word before the cursor", render: ico("delete") },
    ],
    [
      { action: actions.undo, label: "Undo", render: ico("corner-up-left") },
      { action: actions.redo, label: "Redo", render: ico("corner-up-right") },
    ],
    [
      { action: actions.setBold, label: "Bold", render: txt("B", { fontWeight: "800" }) },
      { action: actions.setItalic, label: "Italic", render: txt("I", { fontStyle: "italic", fontFamily: Platform.OS === "ios" ? "Georgia" : "serif" }) },
      { action: actions.setUnderline, label: "Underline", render: txt("U", { textDecorationLine: "underline" }) },
      { action: actions.setStrikethrough, label: "Strikethrough", render: txt("S", { textDecorationLine: "line-through" }) },
    ],
    [
      { action: actions.setParagraph, label: "Body text", render: txt("¶", { fontSize: 18, fontWeight: "700" }) },
      { action: actions.heading1, label: "Heading 1", render: txt("H1", { fontSize: 13, fontWeight: "800" }) },
      { action: actions.heading2, label: "Heading 2", render: txt("H2", { fontSize: 13, fontWeight: "800" }) },
      { action: actions.heading3, label: "Heading 3", render: txt("H3", { fontSize: 13, fontWeight: "800" }) },
    ],
    [
      { action: actions.insertBulletsList, label: "Bulleted list", render: ico("list") },
      {
        action: actions.insertOrderedList,
        label: "Numbered list",
        render: (c) => (
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <Text style={[styles.glyph, { color: c, fontSize: 11, fontWeight: "800", marginRight: 1 }]}>1.</Text>
            <Feather name="menu" size={14} color={c} />
          </View>
        ),
      },
      { action: actions.blockquote, label: "Quote", render: txt("❝", { fontSize: 20 }) },
    ],
    [
      { action: actions.alignLeft, label: "Align left", render: ico("align-left") },
      { action: actions.alignCenter, label: "Align center", render: ico("align-center") },
      { action: actions.alignRight, label: "Align right", render: ico("align-right") },
      { action: actions.alignFull, label: "Justify", render: ico("align-justify") },
    ],
    [
      { action: actions.outdent, label: "Outdent", render: ico("chevrons-left") },
      { action: actions.indent, label: "Indent", render: ico("chevrons-right") },
    ],
    [
      { action: "__table", label: "Insert table", render: ico("grid") },
      { action: actions.removeFormat, label: "Clear formatting", render: txt("Tx", { fontSize: 13, fontWeight: "700", textDecorationLine: "line-through" }) },
    ],
  ];

  const caret = (op: string) => {
    const ed: any = editorRef.current;
    ed?.injectJavascript?.(`window.__meeCaret && window.__meeCaret(${JSON.stringify(op)}); true;`);
  };

  const press = (action: string) => {
    tap();
    if (action.startsWith("__caret:")) {
      caret(action.slice(8));
      return;
    }
    if (action === "__table") {
      onInsertTable();
      return;
    }
    const ed: any = editorRef.current;
    if (!ed) return;
    ed.showAndroidKeyboard?.();
    ed.sendAction?.(action, "result");
  };

  const tableTools: { op: TableOp; label: string; icon: string; text: string; danger?: boolean }[] = [
    { op: "rowBelow", label: "Add row below", icon: "plus", text: "Row" },
    { op: "colRight", label: "Add column to the right", icon: "plus", text: "Column" },
    { op: "delRow", label: "Delete row", icon: "minus", text: "Row" },
    { op: "delCol", label: "Delete column", icon: "minus", text: "Column" },
    { op: "delTable", label: "Delete table", icon: "trash-2", text: "Table", danger: true },
  ];

  return (
    <View style={[styles.outer, { paddingBottom: keyboardVisible ? 6 : Math.max(bottomInset, 8) }]}>
      {tableActive && onTableAction ? (
        <Animated.View
          entering={FadeIn.duration(160)}
          exiting={FadeOut.duration(120)}
          style={styles.tableBar}
          testID="editor-table-bar"
        >
          <View style={styles.tableTag}>
            <Feather name="grid" size={13} color={colors.onBrandPrimary} />
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="always"
            contentContainerStyle={styles.tableScroll}
          >
            {tableTools.map((tt) => (
              <Pressable
                key={tt.op}
                onPress={() => {
                  tap();
                  onTableAction(tt.op);
                }}
                accessibilityLabel={tt.label}
                testID={`table-${tt.op}`}
                style={({ pressed }) => [styles.tableBtn, pressed && styles.pressed]}
              >
                <Feather
                  name={tt.icon as any}
                  size={13}
                  color={tt.danger ? colors.error : colors.onSurface}
                />
                <Text
                  style={[
                    styles.tableBtnText,
                    tt.danger && { color: colors.error },
                  ]}
                >
                  {tt.text}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
          <Pressable
            onPress={() => {
              tap();
              onTableAction("exit");
            }}
            accessibilityLabel="Continue writing below the table"
            testID="table-exit"
            style={({ pressed }) => [styles.tableDone, pressed && styles.pressed]}
          >
            <Text style={styles.tableDoneText}>Below</Text>
            <Feather name="corner-down-left" size={13} color={colors.onBrandPrimary} />
          </Pressable>
        </Animated.View>
      ) : null}
      <View style={styles.dock} testID="editor-format-dock">
        {keyboardVisible ? (
          <Animated.View entering={FadeIn.duration(160)} exiting={FadeOut.duration(120)}>
            <Pressable
              onPress={() => {
                tap();
                onHideKeyboard();
              }}
              style={({ pressed }) => [styles.hideKb, pressed && styles.pressed]}
              accessibilityLabel="Hide keyboard"
              testID="editor-hide-keyboard"
            >
              <Feather name="chevron-down" size={18} color={colors.onBrandPrimary} />
            </Pressable>
          </Animated.View>
        ) : null}
        <Animated.View layout={LinearTransition.duration(180)} style={{ flex: 1 }}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="always"
            contentContainerStyle={styles.scroll}
          >
            {(keyboardVisible ? groups : groups.slice(1)).map((g) => (
              <View key={g[0].action} style={styles.group}>
                {g.map((b) => {
                  const on = isOn(b.action);
                  const color = on ? colors.onBrandPrimary : colors.onSurfaceSecondary;
                  return (
                    <Pressable
                      key={b.action}
                      onPress={() => press(b.action)}
                      // Hold an arrow to jump a whole word at a time.
                      onLongPress={
                        b.action === "__caret:left" || b.action === "__caret:right"
                          ? () => {
                              tap();
                              caret(b.action === "__caret:left" ? "wordLeft" : "wordRight");
                            }
                          : undefined
                      }
                      delayLongPress={320}
                      accessibilityLabel={b.label}
                      testID={`dock-${b.action}`}
                      style={({ pressed }) => [
                        styles.btn,
                        on && styles.btnOn,
                        pressed && styles.pressed,
                      ]}
                    >
                      {b.render(color)}
                      {b.action === "__table" && tableLocked ? (
                        <View style={styles.lock}>
                          <Feather name="lock" size={8} color={colors.onSurface} />
                        </View>
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </ScrollView>
          {/* Soft fade on the right edge: shows there are more tools to
              scroll to, instead of a hard clipped button. */}
          <LinearGradient
            pointerEvents="none"
            colors={[`${colors.surface}00`, colors.surface]}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={styles.edgeFade}
          />
        </Animated.View>
      </View>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  // Centred and capped on wide screens (iPad, phone on its side) so
  // the dock sits under the page instead of stretching edge to edge.
  outer: { paddingHorizontal: 10, paddingTop: 6, width: "100%", maxWidth: 780, alignSelf: "center" },
  dock: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    padding: 5,
    borderRadius: 20,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: "#2B1A10",
    shadowOpacity: 0.12,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  scroll: { gap: 6, alignItems: "center", paddingRight: 22 },
  edgeFade: { position: "absolute", top: 0, bottom: 0, right: 0, width: 28 },
  group: {
    flexDirection: "row",
    alignItems: "center",
    gap: 1,
    padding: 2,
    borderRadius: 14,
    backgroundColor: colors.surfaceSecondary,
  },
  btn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  btnOn: { backgroundColor: colors.brandPrimary },
  pressed: { opacity: 0.6, transform: [{ scale: 0.92 }] },
  glyph: { fontSize: 17, fontWeight: "600" },
  hideKb: {
    width: 42,
    height: 42,
    borderRadius: 15,
    backgroundColor: colors.brandPrimary,
    alignItems: "center",
    justifyContent: "center",
  },
  tableBar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: 6,
    padding: 4,
    borderRadius: 16,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: "#2B1A10",
    shadowOpacity: 0.1,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 5,
  },
  tableTag: {
    width: 30,
    height: 30,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.brandPrimary,
  },
  tableScroll: { gap: 4, alignItems: "center", paddingRight: 4 },
  tableBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    height: 32,
    paddingHorizontal: 10,
    borderRadius: 11,
    backgroundColor: colors.surfaceSecondary,
  },
  tableBtnText: { color: colors.onSurface, fontSize: 12.5, fontWeight: "600" },
  tableDone: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    height: 32,
    paddingHorizontal: 11,
    borderRadius: 11,
    backgroundColor: colors.brandPrimary,
  },
  tableDoneText: { color: colors.onBrandPrimary, fontSize: 12.5, fontWeight: "700" },
  lock: {
    position: "absolute",
    top: 3,
    right: 3,
    width: 13,
    height: 13,
    borderRadius: 7,
    backgroundColor: colors.brandTertiary,
    alignItems: "center",
    justifyContent: "center",
  },
}));

export const EditorFormatDock = memo(EditorFormatDockBase);
