// Draws a monogram paper (Botanical, Deco, Quill, Ribbon, Swoosh) on the
// phone. The art comes from src/lib/stationery.ts, the same generator
// the editor and PDF export use, so a tile shows exactly the sheet the
// writer will type on: the design round all four edges at this size.
// Drawn locally, so it works offline and never waits on the server.

import { memo, useMemo } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { SvgXml } from "react-native-svg";

import { STATIONERY_H, STATIONERY_W, isStationeryId, stationerySvg } from "@/src/lib/stationery";

export const PAPER_W = STATIONERY_W;
export const PAPER_H = STATIONERY_H;

/** A paper drawn to `width` x `height`, framed like a full page. */
export const PaperArt = memo(function PaperArt({
  id,
  width,
  height,
  style,
  fallback = "#FFFFFF",
}: {
  id: string | null | undefined;
  width: number;
  height: number;
  style?: StyleProp<ViewStyle>;
  fallback?: string;
}) {
  const xml = useMemo(
    () => (isStationeryId(id) ? stationerySvg(id, { width, height }) : null),
    [id, width, height],
  );
  return (
    <View style={[{ width, height, backgroundColor: fallback, overflow: "hidden" }, style]} pointerEvents="none">
      {xml ? <SvgXml xml={xml} width={width} height={height} /> : null}
    </View>
  );
});
