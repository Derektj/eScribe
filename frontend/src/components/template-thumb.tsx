// A small, drawn-on-the-phone preview of any cover or monogram paper.
//
// The old previews asked the backend for /api/templates/{id}/thumbnail.png,
// which needs a Linux Chromium on the server; on a Windows backend those
// pictures never arrive and the tiles stay blank. Here:
//   - monogram papers are drawn natively from their SVG (PaperArt)
//   - covers are drawn from their own HTML in a tiny, non-interactive
//     WebView (iframe on web), scaled down from the 940px design width
// so the preview is always exactly what goes into a document.

import { useQuery } from "@tanstack/react-query";
import { memo } from "react";
import { ActivityIndicator, Platform, View, type StyleProp, type ViewStyle } from "react-native";

import { PaperArt } from "@/src/components/paper-art";
import { api } from "@/src/lib/api";
import { mee } from "@/src/theme";

let WebViewImpl: any = null;
if (Platform.OS !== "web") {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    WebViewImpl = require("react-native-webview").WebView;
  } catch {
    WebViewImpl = null;
  }
}

const COVER_W = 940; // covers are designed 940px wide

export function isPaperId(id: string) {
  return id.startsWith("monogram_");
}

function coverHtml(html: string, w: number, h: number) {
  const k = w / COVER_W;
  const srcH = Math.ceil(h / k);
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no"><style>html,body{margin:0;padding:0;width:${w}px;height:${h}px;overflow:hidden;background:#fff}.wrap{width:${COVER_W}px;height:${srcH}px;overflow:hidden;transform:scale(${k.toFixed(4)});transform-origin:0 0}.wrap>section,.wrap>.mee-cover{min-height:${srcH}px!important;height:${srcH}px;box-sizing:border-box}</style></head><body><div class="wrap">${html}</div></body></html>`;
}

const CoverHtmlThumb = memo(function CoverHtmlThumb({
  id,
  width,
  height,
  spinner,
}: {
  id: string;
  width: number;
  height: number;
  spinner: string;
}) {
  const { data, isError } = useQuery({
    queryKey: ["template", id],
    queryFn: () => api.getTemplate(id),
    staleTime: 30 * 60 * 1000,
  });
  const html = data?.html ? coverHtml(data.html, width, height) : null;
  if (!html) {
    return isError ? null : (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
        <ActivityIndicator size="small" color={spinner} />
      </View>
    );
  }
  if (WebViewImpl) {
    return (
      <WebViewImpl
        key={id}
        originWhitelist={["*"]}
        source={{ html }}
        style={{ width, height, backgroundColor: "#fff" }}
        scrollEnabled={false}
        pointerEvents="none"
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
      />
    );
  }
  return (
    <iframe
      key={id}
      srcDoc={html}
      title={id}
      width={width}
      height={height}
      style={{ border: 0, display: "block", pointerEvents: "none" } as any}
    />
  );
});

/**
 * Preview of a cover or paper, `width` x `height`. Pass `live={false}`
 * to keep a tile empty (e.g. while it is far off-screen).
 */
export const TemplateThumb = memo(function TemplateThumb({
  id,
  width,
  height,
  live = true,
  style,
  spinner = mee.orange,
}: {
  id: string;
  width: number;
  height: number;
  live?: boolean;
  style?: StyleProp<ViewStyle>;
  spinner?: string;
}) {
  return (
    <View
      style={[{ width, height, backgroundColor: "#FFFFFF", overflow: "hidden" }, style]}
      pointerEvents="none"
    >
      {!live ? null : isPaperId(id) ? (
        <PaperArt id={id} width={width} height={height} />
      ) : (
        <CoverHtmlThumb id={id} width={width} height={height} spinner={spinner} />
      )}
    </View>
  );
});
