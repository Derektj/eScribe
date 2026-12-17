// Small live preview of a cover (or body) template for the editor's
// Aa menus. Takes raw template HTML (so Cover Studio presets, which
// only exist as rendered HTML, preview too) and draws it in a tiny,
// non-interactive WebView (iframe on web).
//
// Covers are designed 940px wide. The old version laid them out at
// 816px and relied on the viewport meta to shrink them, which iOS
// WebViews ignore: thumbnails came out cropped (half a title) or blank.
// Now the page is laid out at its design width and scaled with an
// explicit transform to exactly the tile size, the same way
// TemplateThumb and the editor's cover fit do it.

import { useMemo } from "react";
import { Platform, StyleSheet, View } from "react-native";
import { WebView } from "react-native-webview";

type Props = {
  html: string;
  width?: number;
  height?: number;
  /** Design width of the template (covers are 940px). */
  sourceWidth?: number;
};

export function CoverThumb({ html, width = 118, height = 152, sourceWidth = 940 }: Props) {
  const doc = useMemo(
    () => wrapForThumbnail(html, width, height, sourceWidth),
    [html, width, height, sourceWidth],
  );

  if (Platform.OS === "web") {
    return (
      <View style={[styles.frame, { width, height }]}>
        <iframe
          srcDoc={doc}
          width={width}
          height={height}
          style={{ border: 0, display: "block", pointerEvents: "none" }}
          scrolling="no"
          title="cover thumbnail"
        />
      </View>
    );
  }

  return (
    <View style={[styles.frame, { width, height }]} pointerEvents="none">
      <WebView
        source={{ html: doc }}
        style={{ width, height, backgroundColor: "transparent" }}
        scrollEnabled={false}
        pointerEvents="none"
        originWhitelist={["*"]}
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
      />
    </View>
  );
}

function wrapForThumbnail(html: string, w: number, h: number, srcW: number): string {
  const k = w / srcW;
  const srcH = Math.ceil(h / k);
  // Covers often say min-height:100vh, which inside a tiny WebView
  // means "the tile's height" and squashes the design.
  const body = (html || "").replace(/min-height\s*:\s*100vh/gi, `min-height:${srcH}px`);
  return `<!doctype html><html><head><meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no"/>
<style>
  html, body { margin: 0; padding: 0; width: ${w}px; height: ${h}px; overflow: hidden; background: #fff; }
  .wrap { width: ${srcW}px; height: ${srcH}px; overflow: hidden; transform: scale(${k.toFixed(5)}); transform-origin: 0 0; }
  .wrap > section, .wrap > .mee-cover { width: 100% !important; max-width: none !important; min-height: ${srcH}px !important;
    height: ${srcH}px; margin: 0 !important; box-sizing: border-box; aspect-ratio: auto !important; }
  .wrap > :not(section) { padding: 0 56px; }
</style></head><body><div class="wrap">${body}</div></body></html>`;
}

const styles = StyleSheet.create({
  frame: {
    backgroundColor: "#FFFDF7",
    borderRadius: 8,
    overflow: "hidden",
  },
});
