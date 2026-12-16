// Draws a monogram paper (Botanical, Deco, Quill, Ribbon, Swoosh) on the
// phone from the same SVG the server puts into new documents
// (backend/paper_art.py, GET /api/papers/<id>.svg). Native SVG means it
// stays sharp at any size and one fetch per paper serves every preview.

import { useQuery } from "@tanstack/react-query";
import { memo } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { SvgXml } from "react-native-svg";

export const PAPER_W = 816;
export const PAPER_H = 1056;

async function fetchPaperSvg(id: string): Promise<string> {
  const base = process.env.EXPO_PUBLIC_BACKEND_URL ?? "";
  const res = await fetch(`${base}/api/papers/${encodeURIComponent(id)}.svg`);
  if (!res.ok) throw new Error(`paper ${res.status}`);
  return res.text();
}

export function usePaperSvg(id: string | null | undefined) {
  return useQuery({
    queryKey: ["paper-svg", id],
    queryFn: () => fetchPaperSvg(id as string),
    enabled: !!id,
    staleTime: Infinity,
    gcTime: 24 * 60 * 60 * 1000,
    retry: 1,
  });
}

/** A paper drawn to `width` x `height` (cropped to fill, like a page). */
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
  const { data } = usePaperSvg(id);
  return (
    <View style={[{ width, height, backgroundColor: fallback, overflow: "hidden" }, style]} pointerEvents="none">
      {id && data ? <SvgXml xml={data} width={width} height={height} /> : null}
    </View>
  );
});
