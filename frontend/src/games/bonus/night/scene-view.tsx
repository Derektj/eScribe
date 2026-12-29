// BABY BASHA GERM — hosts ./scene.html: a WebView on phones, an iframe on web.
// -----------------------------------------------------------------
// The scene draws the night house: rooms, the officer, germs,
// bosses and effects. This wrapper only moves messages:
//   console -> scene   send({ t: "input", ... }) etc.
//   scene -> console   onMessage({ t: "tele" | "ev" | "pts" | ... })
// Messages sent before the page says "ready" are queued.
// Touches never reach the page: the console's controls sit above it.

import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
} from "react";
import { Platform, StyleSheet, View } from "react-native";
import { WebView } from "react-native-webview";

import { BBG_SCENE_HTML } from "./scene-html";

export type SceneMsg = { t: string; [k: string]: unknown };
export type SceneHandle = { send: (m: SceneMsg) => void };

type Props = { onMessage: (m: SceneMsg) => void };

export const SceneView = forwardRef<SceneHandle, Props>(function SceneView(
  { onMessage },
  ref,
) {
  // Only these two methods are used; the ref is set by callback
  // because WebView's class typings don't accept a plain RefObject.
  const web = useRef<{
    injectJavaScript: (js: string) => void;
    reload: () => void;
  } | null>(null);
  const frame = useRef<HTMLIFrameElement | null>(null);
  const ready = useRef(false);
  const queue = useRef<SceneMsg[]>([]);
  const onMsg = useRef(onMessage);
  onMsg.current = onMessage;

  const deliver = useCallback((m: SceneMsg) => {
    if (Platform.OS === "web") {
      frame.current?.contentWindow?.postMessage({ bbgIn: m }, "*");
    } else {
      web.current?.injectJavaScript(
        `window.__in&&window.__in(${JSON.stringify(m)});true;`,
      );
    }
  }, []);

  const receive = useCallback(
    (m: SceneMsg) => {
      if (m.t === "ready") {
        ready.current = true;
        const q = queue.current;
        queue.current = [];
        q.forEach(deliver);
      }
      onMsg.current(m);
    },
    [deliver],
  );

  useImperativeHandle(
    ref,
    () => ({
      send: (m) => {
        if (!ready.current) {
          // Only the latest input matters; everything else keeps order.
          if (m.t === "input")
            queue.current = queue.current.filter((q) => q.t !== "input");
          queue.current.push(m);
          return;
        }
        deliver(m);
      },
    }),
    [deliver],
  );

  // Web: the iframe posts to this window.
  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    const on = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      const d = e.data as { bbg?: SceneMsg } | null;
      if (d && d.bbg && typeof d.bbg.t === "string") receive(d.bbg);
    };
    window.addEventListener("message", on);
    return () => window.removeEventListener("message", on);
  }, [receive]);

  if (Platform.OS === "web") {
    return (
      <View style={styles.fill} pointerEvents="none">
        {React.createElement("iframe", {
          ref: frame,
          srcDoc: BBG_SCENE_HTML,
          title: "Baby Basha Germ",
          tabIndex: -1,
          "aria-hidden": true,
          style: {
            border: 0,
            width: "100%",
            height: "100%",
            display: "block",
            background: "#12072b",
            pointerEvents: "none",
          },
        })}
      </View>
    );
  }

  return (
    <View style={styles.fill} pointerEvents="none">
      <WebView
        ref={(r: unknown) => {
          web.current = r as typeof web.current;
        }}
        source={{ html: BBG_SCENE_HTML }}
        originWhitelist={["*"]}
        javaScriptEnabled
        scrollEnabled={false}
        bounces={false}
        overScrollMode="never"
        showsHorizontalScrollIndicator={false}
        showsVerticalScrollIndicator={false}
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction
        setSupportMultipleWindows={false}
        androidLayerType="hardware"
        automaticallyAdjustContentInsets={false}
        contentInsetAdjustmentBehavior="never"
        style={styles.web}
        containerStyle={styles.web}
        onMessage={(e: { nativeEvent: { data: string } }) => {
          try {
            const m = JSON.parse(e.nativeEvent.data) as SceneMsg;
            if (m && typeof m.t === "string") receive(m);
          } catch {}
        }}
        onContentProcessDidTerminate={() => {
          // iOS dropped the page under memory pressure: reload it.
          ready.current = false;
          web.current?.reload();
        }}
        onRenderProcessGone={() => {
          ready.current = false;
          web.current?.reload();
        }}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  fill: {
    position: "absolute",
    left: 0,
    top: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "#12072b",
  },
  web: { flex: 1, backgroundColor: "#12072b" },
});
