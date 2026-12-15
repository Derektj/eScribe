// SALIHUB hub — local design tokens.
// -----------------------------------------------------------------
// The hub has its own warm "game-show" look (cream ground, gold rim,
// terracotta actions) that must render identically on every phone,
// so it does NOT follow the app's tier-tinted brand accent and does
// NOT rely on the platform's system font. Fredoka (display) and
// Nunito (body) ship as static TTFs under assets/fonts/salihub and
// are loaded by `useHubFonts()` on the hub screen only, so the rest
// of the app (and Nifemi's shared theme) is untouched.

import { useFonts } from "expo-font";
import type { TextStyle } from "react-native";

export const hub = {
  ground: "#FBF3E8",
  groundDeep: "#F7E7D5",
  wash: "#F5E2CF",
  card: "#FFFFFF",
  sheet: "#FFFDF9",
  line: "#EAD9C6",
  lineDashed: "#D9B99A",
  ink: "#3A2A22",
  inkSoft: "#4A3428",
  inkMuted: "#6B4A3A",
  inkFaint: "#8A6A55",
  brand: "#A44D33",
  brandPressed: "#7E3823",
  brandTint: "#FBEFE6",
  disabled: "#C9B8A8",
  disabledShadow: "#AE9C8C",
  gold: "#E9B866",
  goldLight: "#F7D58F",
  goldMid: "#D89A45",
  goldDeep: "#F2C46F",
  peg: "#4A2A12",
  heart: "#C0392B",
  warnBg: "#FFF4E0",
  warnInk: "#7A4F12",
  okInk: "#3E6649",
  scrim: "rgba(40,20,10,0.42)",
} as const;

export const HUB_FONT_FILES = {
  "SaliFredoka-SemiBold": require("@/assets/fonts/salihub/Fredoka_600SemiBold.ttf"),
  "SaliFredoka-Bold": require("@/assets/fonts/salihub/Fredoka_700Bold.ttf"),
  "SaliNunito-SemiBold": require("@/assets/fonts/salihub/Nunito_600SemiBold.ttf"),
  "SaliNunito-Bold": require("@/assets/fonts/salihub/Nunito_700Bold.ttf"),
  "SaliNunito-ExtraBold": require("@/assets/fonts/salihub/Nunito_800ExtraBold.ttf"),
};

/** Loads the hub fonts. Returns true once they can be used. A load
 *  failure falls back to the system font rather than blocking. */
export function useHubFonts(): boolean {
  const [loaded, error] = useFonts(HUB_FONT_FILES);
  return loaded || error != null;
}

// Each weight is its own family so Android never synthesises a
// faux-bold. fontWeight is deliberately left unset on these.
export const font = {
  display: { fontFamily: "SaliFredoka-Bold" } as TextStyle,
  displaySemi: { fontFamily: "SaliFredoka-SemiBold" } as TextStyle,
  body: { fontFamily: "SaliNunito-SemiBold" } as TextStyle,
  bodyBold: { fontFamily: "SaliNunito-Bold" } as TextStyle,
  bodyHeavy: { fontFamily: "SaliNunito-ExtraBold" } as TextStyle,
};

// Shadows use the cross-platform `boxShadow` style (RN 0.76+, new
// architecture), so iOS, Android and web draw the same shadow.
export const softShadow = {
  boxShadow: "0px 2px 8px rgba(120, 60, 30, 0.08)",
} as const;
export const liftShadow = {
  boxShadow: "0px 8px 18px rgba(120, 50, 20, 0.22)",
} as const;
