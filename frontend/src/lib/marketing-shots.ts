// Marketing-shot registry — the eight screens we consider
// store-ready for App Store / Play Store / press-kit use.
//
// Why this file exists: the app has dozens of screens, and
// without a canonical list every marketer / contributor had to
// guess which ones to grab. This file is that canonical list.
//
// Rules for what belongs here:
//   • Shows real product value in one glance.
//   • Does not require test-mode state (no "Pro unlocked" strings,
//     no debug toggles, no empty-state language).
//   • The caption copy below reads the way it would read on an
//     App Store screenshot caption bar (short, benefit-led).
//
// This registry is DATA ONLY — no React / no imports from the UI.
// A future `app/marketing-gallery.tsx` can render it; tooling
// (fastlane, Playwright) can consume it to automate captures.

export type MarketingShotOrientation = "portrait" | "landscape";

export type MarketingShot = {
  /** Stable slug used as the output filename stem (`mkt-01-start.png`). */
  slug: string;
  /** Order shown in App Store / Play Store screenshots carousel. */
  order: number;
  /** Short title — shows above the caption on the listing. */
  title: string;
  /** One-line caption — ≤ 50 chars reads best on store cards. */
  caption: string;
  /**
   * Route to navigate to in the running app. Relative to the Expo
   * Router root. Deep links like `/salihub/space/play` are allowed.
   */
  route: string;
  /** Portrait on phones, landscape for games. */
  orientation: MarketingShotOrientation;
  /**
   * Minimum journey a tester must perform to reach the shot —
   * written in plain English so a non-dev can reproduce it on a
   * simulator or device. Keep each step to one action.
   */
  captureNotes: string[];
  /**
   * Which store(s) this shot is intended for. All eight are
   * iOS/Android cross-usable, but some screens only exist on one
   * surface (none right now — field reserved for the future).
   */
  stores: ("ios" | "android")[];
  /**
   * Whether this shot is in the "preselected 8" (the recommended
   * set the main agent proposes when asked for marketing shots).
   * Extra shots may live in this registry later (e.g. seasonal
   * or regional variants) with `recommended: false`.
   */
  recommended: boolean;
};

/**
 * Required App Store / Play Store pixel sizes a submitter MUST
 * capture against. The preview web renderer cannot reach these —
 * use a simulator or device. Kept here so the registry is the
 * single place both "which screens" and "at what size" live.
 */
export const MARKETING_TARGET_SIZES = {
  iosPhone6_9: { label: 'iPhone 6.9" (16 Pro Max)', width: 1320, height: 2868 },
  iosPhone6_7: { label: 'iPhone 6.7" (14/15 Pro Max)', width: 1290, height: 2796 },
  iosIpad13: { label: 'iPad 13"', width: 2064, height: 2752 },
  androidPhone: { label: "Android phone (min)", width: 1080, height: 1920 },
} as const;

export const MARKETING_SHOTS: MarketingShot[] = [
  {
    slug: "01-start-gateway",
    order: 1,
    title: "Your writing engine, started.",
    caption: "Six pills. One gateway. Get going.",
    route: "/start",
    orientation: "portrait",
    captureNotes: [
      "Launch the app from a clean state.",
      "Wait for the gateway screen to fully render.",
    ],
    stores: ["ios", "android"],
    recommended: true,
  },
  {
    slug: "02-drive-templates",
    order: 2,
    title: "Pick a template, start writing.",
    caption: "Drive — daily use starts here.",
    route: "/",
    orientation: "portrait",
    captureNotes: [
      "Accept the EULA if first run.",
      "Tap Start on the gateway to reach Drive.",
      "Scroll so the templates grid is centered in frame.",
    ],
    stores: ["ios", "android"],
    recommended: true,
  },
  {
    slug: "03-editor-at-work",
    order: 3,
    title: "The editor that doesn't fight you.",
    caption: "Fonts, sizes, and papers — in one tap.",
    route: "/editor/[id]",
    orientation: "portrait",
    captureNotes: [
      "Open any existing Freestyle document.",
      "Make sure the title bar, Aa rail, and toolbar are visible.",
      "Have at least one line of body text typed for authenticity.",
    ],
    stores: ["ios", "android"],
    recommended: true,
  },
  {
    slug: "04-gallery-covers",
    order: 4,
    title: "Covers your readers will remember.",
    caption: "Ten covers free. Four tiers deep.",
    route: "/preview-gallery",
    orientation: "portrait",
    captureNotes: [
      "Navigate to Preview Gallery (header → preview icon).",
      "Covers tab should be active (it is the default).",
      "Scroll to show the Book + Journal rows together if possible.",
    ],
    stores: ["ios", "android"],
    recommended: true,
  },
  {
    slug: "05-gallery-monograms",
    order: 5,
    title: "Monogram papers, selectable.",
    caption: "Give every page a signature feel.",
    route: "/preview-gallery",
    orientation: "portrait",
    captureNotes: [
      "Open Preview Gallery.",
      "Tap the Monograms tab.",
      "Scroll so Deco + Botanical motifs are both visible.",
    ],
    stores: ["ios", "android"],
    recommended: true,
  },
  {
    slug: "06-versions-blueprint",
    order: 6,
    title: "Start free, grow into it.",
    caption: "Blueprint — free, no trial, forever.",
    route: "/versions",
    orientation: "portrait",
    captureNotes: [
      "Open Versions (header → tier badge, or Settings → Versions).",
      "Blueprint card should be the lead card (no scroll).",
      "The grouped eScribe + Navigation + Templates sections must be visible.",
    ],
    stores: ["ios", "android"],
    recommended: true,
  },
  {
    slug: "07-salihub-spin",
    order: 7,
    title: "Seven games, one per letter.",
    caption: "Lightweight play, between paragraphs.",
    route: "/salihub",
    orientation: "portrait",
    captureNotes: [
      "Open SALIHUB from the gateway.",
      "Wait for the 7-slice wheel to render fully.",
      "Do not spin — the static wheel sells the variety.",
    ],
    stores: ["ios", "android"],
    recommended: true,
  },
  {
    slug: "08-space-mgc-console",
    order: 8,
    title: "A real arcade, not a filler.",
    caption: "Space · L1 — learn the engine.",
    route: "/salihub/space/play",
    orientation: "landscape",
    captureNotes: [
      "Rotate the device into landscape.",
      "Launch the Space game from SALIHUB.",
      "Shot BEFORE opening the throttle — the T-5 HOLD overlay explains the controls on first look.",
      "Capture while the MGC console is unobscured by menus.",
    ],
    stores: ["ios", "android"],
    recommended: true,
  },
];

/** Shots the main agent proposes when asked for "marketing shots". */
export function getRecommendedShots(): MarketingShot[] {
  return MARKETING_SHOTS.filter((s) => s.recommended).sort(
    (a, b) => a.order - b.order,
  );
}

/** Lookup by slug (used by capture tooling to resolve filenames). */
export function getMarketingShotBySlug(
  slug: string,
): MarketingShot | undefined {
  return MARKETING_SHOTS.find((s) => s.slug === slug);
}
