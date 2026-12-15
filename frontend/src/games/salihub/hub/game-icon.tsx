// Line icons for the seven SALIHUB games, drawn as SVG so they look
// identical on iOS, Android and web (emoji glyphs differ per OS and
// some Android builds render them as empty boxes).

import Svg, { Path } from "react-native-svg";

// 24×24 stroke paths, keyed by game slug.
export const GAME_ICON_PATHS: Record<string, string> = {
  space: "M12 2 L14.2 9.8 L22 12 L14.2 14.2 L12 22 L9.8 14.2 L2 12 L9.8 9.8 Z",
  air: "M2 12.5 L22 4 L15 21 L11.5 13.5 Z M11.5 13.5 L22 4",
  land: "M5 22 V3 M5 4 H19 L16 8.5 L19 13 H5",
  innards: "M8 8 a4 4 0 0 1 8 0 v8 a4 4 0 0 1 -8 0 Z M8 12 H16",
  "high-seas": "M3 17 H21 L18 21 H6 Z M12 3 V17 M12 4 L19 14 H12",
  underwater:
    "M4 15 a4.5 4.5 0 1 0 9 0 a4.5 4.5 0 1 0 -9 0 M14 7 a3 3 0 1 0 6 0 a3 3 0 1 0 -6 0 M15.5 18 a2 2 0 1 0 4 0 a2 2 0 1 0 -4 0",
  bonus:
    "M8 12 a4 4 0 1 0 8 0 a4 4 0 1 0 -8 0 M12 2 V6 M12 18 V22 M2 12 H6 M18 12 H22 M5 5 L8 8 M16 16 L19 19 M19 5 L16 8 M8 16 L5 19",
};

type Props = {
  slug: string;
  size: number;
  color?: string;
  strokeWidth?: number;
};

export default function GameIcon({
  slug,
  size,
  color = "#FFFFFF",
  strokeWidth = 2,
}: Props) {
  const d = GAME_ICON_PATHS[slug];
  if (!d) return null;
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" pointerEvents="none">
      <Path
        d={d}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
