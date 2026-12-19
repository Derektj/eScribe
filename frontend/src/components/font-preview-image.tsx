// Font preview drawn on the phone in the real font.
//
// This used to be a PNG rendered by the MEE server, because Expo Go
// on Android could not show runtime-loaded fonts. Store builds can,
// and MEE has no server any more, so the preview is plain text set in
// the family once it has loaded (fonts ship inside the app).

import { useEffect, useState } from "react";
import { StyleSheet, Text, View, type ImageStyle, type StyleProp } from "react-native";

import { isFontLoaded, loadGoogleFont } from "@/src/lib/font-loader";
import { useTheme } from "@/src/theme";

interface Props {
  family: string;
  /** Text to render. Default is the family name plus a glyph showcase. */
  text?: string;
  /** Point height of the component. */
  height?: number;
  width?: number;
  /** On-glyph text size in points, defaults to ~height * 0.72. */
  fontSize?: number;
  /** Override foreground / background colors. */
  fg?: string;
  bg?: string;
  style?: StyleProp<ImageStyle>;
  testID?: string;
}

export function useFontReady(family: string): boolean {
  // Remembers which family finished loading; a new family starts
  // "not ready" until its own load resolves.
  const [loadedFamily, setLoadedFamily] = useState<string | null>(null);
  const already = isFontLoaded(family);
  useEffect(() => {
    if (already) return;
    let alive = true;
    loadGoogleFont(family).then((ok) => {
      if (alive && ok) setLoadedFamily(family);
    });
    return () => {
      alive = false;
    };
  }, [family, already]);
  return already || loadedFamily === family;
}

export function FontPreviewImage({
  family,
  text,
  height = 56,
  width,
  fontSize,
  fg,
  bg,
  style,
  testID,
}: Props) {
  const { colors } = useTheme();
  const ready = useFontReady(family);

  const displayText = text ?? `${family} — Aa Gg Qq Rr &`;
  const resolvedHeight = Math.max(32, Math.round(height));
  const resolvedWidth = Math.max(80, Math.round(width ?? 640));
  const resolvedFontSize = Math.round(fontSize ?? resolvedHeight * 0.72);

  return (
    <View
      style={[
        styles.box,
        { width: resolvedWidth, height: resolvedHeight, backgroundColor: bg ?? "transparent" },
        style as object,
      ]}
      testID={testID ?? `font-preview-${family}`}
    >
      <Text
        numberOfLines={1}
        allowFontScaling={false}
        style={{
          color: fg ?? colors.onSurface,
          fontSize: resolvedFontSize,
          fontFamily: ready ? family : undefined,
          opacity: ready ? 1 : 0.45,
          paddingHorizontal: 8,
        }}
      >
        {displayText}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    justifyContent: "center",
    overflow: "hidden",
  },
});
