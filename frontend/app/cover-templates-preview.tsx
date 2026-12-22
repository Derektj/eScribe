// Preview-only route: renders the 8 cover-template mockups so the user
// can approve which to bundle before we ship them as real templates.
// Reached only via /cover-templates-preview.

import Feather from "@react-native-vector-icons/feather";
import { useRouter } from "expo-router";
import { Text, TouchableOpacity, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { makeStyles, spacing, useTheme } from "@/src/theme";
import { AppScrollView as ScrollView } from "@/src/components/app-scroll-view";

interface Spec {
  key: string;
  name: string;
  description: string;
  render: (styles: any) => React.ReactElement;
}

// Every mockup is drawn from raw View + Text — no external assets. That
// way the preview renders identically in Expo Go, the web preview and
// the eventual bundled template thumbnail.

const TEMPLATES: Spec[] = [
  {
    key: "book",
    name: "Book",
    description:
      "Classic hardback title page — huge serif title, subtitle italic, thin rule, author line, publisher mark at the foot.",
    render: (s) => (
      <View style={s.mock}>
        <View style={s.book}>
          <View style={s.bookOrnament} />
          <Text style={s.bookTitle}>The Long{"\n"}Winter Path</Text>
          <Text style={s.bookSubtitle}>a novel</Text>
          <View style={s.bookRule} />
          <Text style={s.bookAuthor}>ANA MERIDIAN</Text>
          <View style={{ flex: 1 }} />
          <Text style={s.bookPublisher}>MEE · MMXXVI</Text>
        </View>
      </View>
    ),
  },
  {
    key: "report",
    name: "Report",
    description:
      "Corporate title page — mark at the top, big sans-serif title, subtitle, prepared for / by lines, date + version at the foot.",
    render: (s) => (
      <View style={s.mock}>
        <View style={s.report}>
          <View style={s.reportMark}>
            <Text style={s.reportMarkText}>MEE</Text>
          </View>
          <Text style={s.reportKicker}>Q4 REPORT · 2026</Text>
          <Text style={s.reportTitle}>State of the{"\n"}Business</Text>
          <Text style={s.reportSubtitle}>
            Growth, headwinds and the plays we&apos;re making next quarter.
          </Text>
          <View style={{ flex: 1 }} />
          <View style={s.reportRow}>
            <View style={{ flex: 1 }}>
              <Text style={s.reportLabel}>PREPARED FOR</Text>
              <Text style={s.reportValue}>The Board of Directors</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.reportLabel}>PREPARED BY</Text>
              <Text style={s.reportValue}>Strategy Office</Text>
            </View>
          </View>
          <Text style={s.reportFoot}>29 January 2026 · v1.0</Text>
        </View>
      </View>
    ),
  },
  {
    key: "resume",
    name: "Résumé",
    description:
      "Name-first hero, tagline below, contact strip on the right. Reads modern and confident without straying into flashy.",
    render: (s) => (
      <View style={s.mock}>
        <View style={s.resume}>
          <View style={{ flex: 1 }}>
            <Text style={s.resumeEyebrow}>CURRICULUM VITÆ</Text>
            <Text style={s.resumeName}>Elena{"\n"}Vargas</Text>
            <Text style={s.resumeTagline}>
              Product designer &amp; illustrator with a decade of ship-first
              experience.
            </Text>
          </View>
          <View style={s.resumeStrip}>
            <Text style={s.resumeStripLabel}>CONTACT</Text>
            <Text style={s.resumeStripValue}>elena@vargas.co</Text>
            <Text style={s.resumeStripValue}>+34 611 022 984</Text>
            <Text style={s.resumeStripValue}>Barcelona, ES</Text>
            <Text style={s.resumeStripLabel}>LINKS</Text>
            <Text style={s.resumeStripValue}>vargas.co</Text>
            <Text style={s.resumeStripValue}>@elenaworks</Text>
          </View>
        </View>
      </View>
    ),
  },
  {
    key: "thesis",
    name: "Thesis",
    description:
      "Formal centred layout — university, department, dissertation title mid-page, supervisor + degree line, submission date at the foot.",
    render: (s) => (
      <View style={s.mock}>
        <View style={s.thesis}>
          <Text style={s.thesisSchool}>UNIVERSITY OF{"\n"}ELSEWHERE</Text>
          <Text style={s.thesisDept}>Department of Computational Linguistics</Text>
          <View style={s.thesisSeal} />
          <View style={{ flex: 1 }} />
          <Text style={s.thesisTitle}>
            Semantic Fingerprints in{"\n"}Low-Resource Languages
          </Text>
          <Text style={s.thesisSubtitle}>
            A study of typology-aware embedding spaces
          </Text>
          <View style={{ flex: 1 }} />
          <Text style={s.thesisBy}>Submitted by</Text>
          <Text style={s.thesisName}>Marcus H. Adekunle</Text>
          <Text style={s.thesisBy}>Under the supervision of Dr. J. Koller</Text>
          <Text style={s.thesisBy}>
            in partial fulfilment of the requirements for the degree of
          </Text>
          <Text style={s.thesisDegree}>Doctor of Philosophy</Text>
          <View style={{ flex: 1 }} />
          <Text style={s.thesisDate}>June 2026</Text>
        </View>
      </View>
    ),
  },
  {
    key: "proposal",
    name: "Proposal",
    description:
      "Left color band and modern typography — project title, prepared-for / prepared-by, timeline stripe. Feels agency-grade.",
    render: (s) => (
      <View style={s.mock}>
        <View style={s.proposal}>
          <View style={s.proposalBand}>
            <Text style={s.proposalBandTag}>2026</Text>
            <View style={{ flex: 1 }} />
            <Text style={s.proposalBandFoot}>PROPOSAL</Text>
          </View>
          <View style={s.proposalBody}>
            <Text style={s.proposalEyebrow}>PROJECT NORTHSTAR</Text>
            <Text style={s.proposalTitle}>
              Rebrand & digital{"\n"}experience refresh
            </Text>
            <View style={{ flex: 1 }} />
            <Text style={s.proposalLabel}>PREPARED FOR</Text>
            <Text style={s.proposalValue}>Lumen Coffee Co.</Text>
            <Text style={s.proposalLabel}>PREPARED BY</Text>
            <Text style={s.proposalValue}>Studio Pivot</Text>
            <View style={s.proposalStripe} />
            <Text style={s.proposalFoot}>March – August 2026</Text>
          </View>
        </View>
      </View>
    ),
  },
  {
    key: "newsletter",
    name: "Newsletter",
    description:
      "Masthead with issue + date, big headline stacked over teaser lines. Great for company or community bulletins.",
    render: (s) => (
      <View style={s.mock}>
        <View style={s.newsletter}>
          <View style={s.newsMasthead}>
            <Text style={s.newsMastheadTitle}>THE MEE POST</Text>
            <View style={{ flex: 1 }} />
            <Text style={s.newsMastheadIssue}>Nº 07 · JUN 2026</Text>
          </View>
          <View style={s.newsRule} />
          <Text style={s.newsHero}>Everyone&apos;s writing again.</Text>
          <Text style={s.newsBlurb}>
            How our little zebra editor snuck onto 12,000 desks this quarter —
            and what&apos;s next on the roadmap.
          </Text>
          <View style={s.newsColsRow}>
            <View style={s.newsCol}>
              <Text style={s.newsColHead}>INSIDE</Text>
              <Text style={s.newsColLine}>· 74 fonts, verified free</Text>
              <Text style={s.newsColLine}>· Cover Art Studio</Text>
              <Text style={s.newsColLine}>· Spellcheck v1.0</Text>
            </View>
            <View style={s.newsCol}>
              <Text style={s.newsColHead}>FEATURED</Text>
              <Text style={s.newsColLine}>A pilot in Lagos</Text>
              <Text style={s.newsColLine}>Templates for teachers</Text>
              <Text style={s.newsColLine}>Reader letters</Text>
            </View>
          </View>
        </View>
      </View>
    ),
  },
  {
    key: "journal",
    name: "Journal",
    description:
      "Refined academic journal cover — volume, issue, discipline label, elegant serif title, publisher line.",
    render: (s) => (
      <View style={s.mock}>
        <View style={s.journal}>
          <Text style={s.journalKicker}>JOURNAL OF INDIGENOUS TYPOGRAPHY</Text>
          <View style={s.journalRule} />
          <Text style={s.journalVol}>Vol. IX · Issue 2 · Summer 2026</Text>
          <View style={{ flex: 1 }} />
          <Text style={s.journalTitle}>
            Vernacular scripts in{"\n"}the age of the{"\n"}open license.
          </Text>
          <View style={{ flex: 1 }} />
          <View style={s.journalRule} />
          <Text style={s.journalPub}>Published by MEE Press · MMXXVI</Text>
        </View>
      </View>
    ),
  },
  {
    key: "pitch",
    name: "Pitch Deck",
    description:
      "Bold sans title, subtitle, company mark and quarter tag — a startup pitch-deck cover ready for a demo day.",
    render: (s) => (
      <View style={s.mock}>
        <View style={s.pitch}>
          <View style={s.pitchTopRow}>
            <View style={s.pitchLogo}>
              <Text style={s.pitchLogoText}>◇</Text>
            </View>
            <View style={{ flex: 1 }} />
            <Text style={s.pitchTag}>Q1 · 2026</Text>
          </View>
          <View style={{ flex: 1 }} />
          <Text style={s.pitchEyebrow}>SERIES A PITCH</Text>
          <Text style={s.pitchTitle}>
            The writer&apos;s{"\n"}toolkit for the{"\n"}next billion.
          </Text>
          <Text style={s.pitchSubtitle}>
            My eScribe Engine · an offline-first word processor.
          </Text>
          <View style={{ flex: 1 }} />
          <View style={s.pitchFootRow}>
            <Text style={s.pitchFoot}>meeditor.app</Text>
            <View style={{ flex: 1 }} />
            <Text style={s.pitchFoot}>investors@mee.app</Text>
          </View>
        </View>
      </View>
    ),
  },
];

export default function CoverTemplatesPreview() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{
        paddingTop: insets.top + spacing.md,
        paddingBottom: spacing.xxl,
      }}
    >
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} hitSlop={12} style={{ padding: 4, marginTop: 6 }}>
          <Feather name="arrow-left" size={20} color={colors.onSurface} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.eyebrow}>COVER TEMPLATES · PREVIEW</Text>
          <Text style={styles.title}>The 8 you had me hold</Text>
          <Text style={styles.subtitle}>
            Tell me which to bundle, drop, or tweak. Numbers below map to the
            reply order.
          </Text>
        </View>
      </View>

      {TEMPLATES.map((t, idx) => (
        <View key={t.key} style={styles.card}>
          <View style={styles.cardHeader}>
            <View style={styles.numberBadge}>
              <Text style={styles.numberBadgeText}>{idx + 1}</Text>
            </View>
            <Text style={styles.cardName}>{t.name}</Text>
          </View>
          <Text style={styles.cardDesc}>{t.description}</Text>
          {t.render(styles)}
        </View>
      ))}
    </ScrollView>
  );
}

const useStyles = makeStyles((colors) => ({
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.md,
    paddingHorizontal: spacing.xl,
    paddingBottom: spacing.lg,
  },
  eyebrow: {
    color: colors.brandPrimary,
    fontSize: 11,
    letterSpacing: 2,
    fontWeight: "700",
    marginBottom: 4,
  },
  title: {
    color: colors.onSurface,
    fontSize: 24,
    fontWeight: "700",
    letterSpacing: -0.4,
  },
  subtitle: {
    color: colors.muted,
    fontSize: 13,
    marginTop: 6,
    lineHeight: 18,
  },
  card: {
    marginHorizontal: spacing.xl,
    marginBottom: spacing.xl,
    padding: spacing.md,
    borderRadius: 8,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  numberBadge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.brandPrimary,
    alignItems: "center",
    justifyContent: "center",
  },
  numberBadgeText: {
    color: colors.onBrandPrimary,
    fontSize: 13,
    fontWeight: "700",
  },
  cardName: { color: colors.onSurface, fontSize: 16, fontWeight: "700" },
  cardDesc: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 4,
    marginBottom: spacing.md,
  },

  // A4-ish shell
  mock: {
    width: "100%",
    aspectRatio: 3 / 4,
    borderRadius: 3,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "#E4DFD1",
  },

  // 1. Book
  book: {
    flex: 1,
    padding: 28,
    backgroundColor: "#FBF6EA",
    alignItems: "center",
  },
  bookOrnament: {
    width: 34,
    height: 34,
    borderWidth: 2,
    borderColor: "#3D2817",
    borderRadius: 17,
    marginBottom: 34,
  },
  bookTitle: {
    color: "#1B0F02",
    fontSize: 34,
    fontStyle: "italic",
    fontWeight: "700",
    lineHeight: 38,
    letterSpacing: -1,
    textAlign: "center",
    marginBottom: 10,
  },
  bookSubtitle: { color: "#7A4B21", fontSize: 13, fontStyle: "italic", marginBottom: 24 },
  bookRule: { width: 40, height: 1, backgroundColor: "#3D2817", marginBottom: 20 },
  bookAuthor: {
    color: "#1B0F02",
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 4,
  },
  bookPublisher: {
    color: "#7A4B21",
    fontSize: 9,
    letterSpacing: 3,
    marginTop: 10,
  },

  // 2. Report
  report: {
    flex: 1,
    padding: 22,
    backgroundColor: "#111318",
  },
  reportMark: {
    width: 42,
    height: 42,
    backgroundColor: "#F7F2E4",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 4,
  },
  reportMarkText: { color: "#111318", fontSize: 15, fontWeight: "800", letterSpacing: -0.5 },
  reportKicker: {
    color: "#EFE9DE",
    fontSize: 10,
    letterSpacing: 3,
    fontWeight: "700",
    marginTop: 32,
  },
  reportTitle: {
    color: "#FFFDF7",
    fontSize: 32,
    lineHeight: 36,
    fontWeight: "800",
    letterSpacing: -0.8,
    marginTop: 8,
  },
  reportSubtitle: {
    color: "#B9AF97",
    fontSize: 12,
    marginTop: 10,
    lineHeight: 17,
  },
  reportRow: { flexDirection: "row", gap: 12 },
  reportLabel: {
    color: "#9F9884",
    fontSize: 9,
    letterSpacing: 2,
    fontWeight: "700",
    marginBottom: 3,
  },
  reportValue: { color: "#F7F2E4", fontSize: 12, fontWeight: "600" },
  reportFoot: { color: "#9F9884", fontSize: 10, marginTop: 12 },

  // 3. Résumé
  resume: { flex: 1, flexDirection: "row", padding: 22, backgroundColor: "#FFFDF7" },
  resumeEyebrow: {
    color: "#7A6448",
    fontSize: 10,
    letterSpacing: 3,
    fontWeight: "700",
  },
  resumeName: {
    color: "#1C1C1A",
    fontSize: 40,
    lineHeight: 44,
    fontWeight: "800",
    letterSpacing: -1,
    marginTop: 6,
    marginBottom: 12,
  },
  resumeTagline: {
    color: "#4D4B46",
    fontSize: 12,
    lineHeight: 17,
    marginTop: 8,
  },
  resumeStrip: {
    width: 96,
    backgroundColor: "#EFE9DE",
    marginLeft: 12,
    padding: 12,
    borderRadius: 3,
    gap: 4,
  },
  resumeStripLabel: {
    color: "#7A6448",
    fontSize: 9,
    letterSpacing: 2,
    fontWeight: "700",
    marginTop: 8,
  },
  resumeStripValue: { color: "#1C1C1A", fontSize: 10 },

  // 4. Thesis
  thesis: {
    flex: 1,
    padding: 22,
    backgroundColor: "#FFFDF7",
    alignItems: "center",
  },
  thesisSchool: {
    color: "#1C1C1A",
    fontSize: 12,
    letterSpacing: 3,
    fontWeight: "700",
    textAlign: "center",
    marginTop: 6,
  },
  thesisDept: {
    color: "#4D4B46",
    fontSize: 10,
    fontStyle: "italic",
    textAlign: "center",
    marginTop: 6,
  },
  thesisSeal: {
    width: 44,
    height: 44,
    borderWidth: 2,
    borderColor: "#4D4B46",
    borderRadius: 22,
    marginTop: 16,
  },
  thesisTitle: {
    color: "#1C1C1A",
    fontSize: 22,
    lineHeight: 26,
    fontWeight: "700",
    fontStyle: "italic",
    letterSpacing: -0.4,
    textAlign: "center",
  },
  thesisSubtitle: {
    color: "#4D4B46",
    fontSize: 11,
    fontStyle: "italic",
    textAlign: "center",
    marginTop: 6,
  },
  thesisBy: { color: "#4D4B46", fontSize: 10, textAlign: "center", marginTop: 3 },
  thesisName: {
    color: "#1C1C1A",
    fontSize: 13,
    fontWeight: "700",
    textAlign: "center",
    marginTop: 2,
  },
  thesisDegree: {
    color: "#1C1C1A",
    fontSize: 12,
    fontStyle: "italic",
    fontWeight: "700",
    textAlign: "center",
    marginTop: 3,
  },
  thesisDate: { color: "#4D4B46", fontSize: 11, textAlign: "center" },

  // 5. Proposal
  proposal: { flex: 1, flexDirection: "row", backgroundColor: "#FFFDF7" },
  proposalBand: {
    width: 44,
    backgroundColor: "#8A3B2E",
    paddingVertical: 22,
    paddingHorizontal: 6,
    alignItems: "center",
  },
  proposalBandTag: {
    color: "#FFFDF7",
    fontSize: 9,
    letterSpacing: 2,
    fontWeight: "800",
    transform: [{ rotate: "-90deg" }],
    marginTop: 20,
  },
  proposalBandFoot: {
    color: "#FFFDF7",
    fontSize: 9,
    letterSpacing: 2,
    fontWeight: "800",
    transform: [{ rotate: "-90deg" }],
    marginBottom: 20,
  },
  proposalBody: { flex: 1, padding: 22, gap: 4 },
  proposalEyebrow: {
    color: "#8A3B2E",
    fontSize: 10,
    letterSpacing: 3,
    fontWeight: "700",
    marginBottom: 4,
  },
  proposalTitle: {
    color: "#1C1C1A",
    fontSize: 26,
    lineHeight: 30,
    fontWeight: "800",
    letterSpacing: -0.6,
  },
  proposalLabel: {
    color: "#8A3B2E",
    fontSize: 9,
    letterSpacing: 2,
    fontWeight: "700",
    marginTop: 8,
  },
  proposalValue: { color: "#1C1C1A", fontSize: 13, fontWeight: "600" },
  proposalStripe: {
    height: 3,
    backgroundColor: "#8A3B2E",
    marginTop: 14,
    width: "50%",
  },
  proposalFoot: { color: "#4D4B46", fontSize: 11, marginTop: 6 },

  // 6. Newsletter
  newsletter: { flex: 1, padding: 20, backgroundColor: "#F7F2E4" },
  newsMasthead: { flexDirection: "row", alignItems: "flex-end" },
  newsMastheadTitle: {
    color: "#1C1C1A",
    fontSize: 22,
    fontWeight: "900",
    letterSpacing: -0.4,
    fontStyle: "italic",
  },
  newsMastheadIssue: {
    color: "#4D4B46",
    fontSize: 10,
    letterSpacing: 2,
    fontWeight: "700",
  },
  newsRule: { height: 3, backgroundColor: "#1C1C1A", marginVertical: 10 },
  newsHero: {
    color: "#1C1C1A",
    fontSize: 26,
    lineHeight: 30,
    fontWeight: "800",
    fontStyle: "italic",
    marginTop: 8,
    letterSpacing: -0.4,
  },
  newsBlurb: {
    color: "#4D4B46",
    fontSize: 12,
    lineHeight: 17,
    marginTop: 6,
    marginBottom: 12,
  },
  newsColsRow: {
    flexDirection: "row",
    gap: 14,
    marginTop: 6,
    borderTopWidth: 1,
    borderTopColor: "#1C1C1A",
    paddingTop: 8,
  },
  newsCol: { flex: 1 },
  newsColHead: {
    color: "#8A3B2E",
    fontSize: 9,
    letterSpacing: 2,
    fontWeight: "700",
    marginBottom: 4,
  },
  newsColLine: { color: "#1C1C1A", fontSize: 11, lineHeight: 15 },

  // 7. Journal
  journal: {
    flex: 1,
    padding: 26,
    backgroundColor: "#FFFDF7",
    alignItems: "center",
  },
  journalKicker: {
    color: "#4D4B46",
    fontSize: 10,
    letterSpacing: 3,
    fontWeight: "700",
    textAlign: "center",
    marginTop: 4,
  },
  journalRule: { height: 1, backgroundColor: "#1C1C1A", width: "100%", marginVertical: 8 },
  journalVol: {
    color: "#7A6448",
    fontSize: 11,
    fontStyle: "italic",
    textAlign: "center",
  },
  journalTitle: {
    color: "#1C1C1A",
    fontSize: 26,
    lineHeight: 32,
    fontStyle: "italic",
    fontWeight: "600",
    letterSpacing: -0.4,
    textAlign: "center",
  },
  journalPub: { color: "#4D4B46", fontSize: 10, letterSpacing: 2, textAlign: "center", marginTop: 6 },

  // 8. Pitch Deck
  pitch: { flex: 1, padding: 22, backgroundColor: "#0F1B18" },
  pitchTopRow: { flexDirection: "row", alignItems: "center" },
  pitchLogo: {
    width: 32,
    height: 32,
    backgroundColor: "#7EE0B7",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 4,
  },
  pitchLogoText: { color: "#0F1B18", fontSize: 16, fontWeight: "800" },
  pitchTag: {
    color: "#7EE0B7",
    fontSize: 10,
    letterSpacing: 2,
    fontWeight: "700",
  },
  pitchEyebrow: { color: "#7EE0B7", fontSize: 10, letterSpacing: 3, fontWeight: "700" },
  pitchTitle: {
    color: "#F7F2E4",
    fontSize: 28,
    lineHeight: 34,
    fontWeight: "800",
    letterSpacing: -0.8,
    marginTop: 8,
  },
  pitchSubtitle: {
    color: "#B9AF97",
    fontSize: 12,
    marginTop: 10,
    lineHeight: 16,
  },
  pitchFootRow: { flexDirection: "row" },
  pitchFoot: {
    color: "#B9AF97",
    fontSize: 10,
    letterSpacing: 1.5,
  },
}));
