// Renders one cover template as a single A4-portrait page filling the
// viewport, so we can screenshot each individually. Reached via
// /cover-fullpage?key=book (etc.). Not linked from any tab.
//
// This screen shares the same eight cover mockups as
// /cover-templates-preview but isolates one at a time, at print
// proportions, so the user can right-click and save each as a
// downloadable reference image.

import { useLocalSearchParams } from "expo-router";
import { Text, View } from "react-native";

import { makeStyles, spacing, useTheme } from "@/src/theme";

const TITLE = "The Long Winter Path";

// -------- Shared A4 shell --------

function CoverShell({ children }: { children: React.ReactNode }) {
  const styles = useShellStyles();
  return (
    <View style={styles.frame}>
      <View style={styles.page}>{children}</View>
    </View>
  );
}

const useShellStyles = makeStyles((colors) => ({
  frame: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.md,
  },
  page: {
    width: "100%",
    maxWidth: 794, // A4 @ 96dpi width
    aspectRatio: 794 / 1123, // A4 ratio
    borderRadius: 4,
    overflow: "hidden",
    backgroundColor: "#FFFDF7",
    borderWidth: 1,
    borderColor: "#E4DFD1",
  },
}));

// -------- Individual covers --------

function BookCover() {
  const s = useBookStyles();
  return (
    <CoverShell>
      <View style={s.book}>
        <View style={s.ornament} />
        <Text style={s.title}>{TITLE}</Text>
        <Text style={s.subtitle}>a novel</Text>
        <View style={s.rule} />
        <Text style={s.author}>ANA MERIDIAN</Text>
        <View style={{ flex: 1 }} />
        <Text style={s.publisher}>MEE · MMXXVI</Text>
      </View>
    </CoverShell>
  );
}

const useBookStyles = makeStyles(() => ({
  book: {
    flex: 1,
    paddingVertical: 96,
    paddingHorizontal: 72,
    backgroundColor: "#FBF6EA",
    alignItems: "center",
  },
  ornament: {
    width: 68,
    height: 68,
    borderWidth: 3,
    borderColor: "#3D2817",
    borderRadius: 34,
    marginBottom: 84,
  },
  title: {
    color: "#1B0F02",
    fontSize: 72,
    lineHeight: 78,
    fontWeight: "700",
    fontStyle: "italic",
    letterSpacing: -1.6,
    textAlign: "center",
    marginBottom: 20,
  },
  subtitle: { color: "#7A4B21", fontSize: 22, fontStyle: "italic", marginBottom: 48 },
  rule: { width: 84, height: 2, backgroundColor: "#3D2817", marginBottom: 32 },
  author: { color: "#1B0F02", fontSize: 22, fontWeight: "700", letterSpacing: 7 },
  publisher: { color: "#7A4B21", fontSize: 14, letterSpacing: 4, marginTop: 20 },
}));

function ReportCover() {
  const s = useReportStyles();
  return (
    <CoverShell>
      <View style={s.report}>
        <View style={s.mark}>
          <Text style={s.markText}>MEE</Text>
        </View>
        <Text style={s.kicker}>Q4 REPORT · 2026</Text>
        <Text style={s.title}>State of the{"\n"}Business</Text>
        <Text style={s.body}>
          Growth, headwinds and the plays we&apos;re making next quarter.
        </Text>
        <View style={{ flex: 1 }} />
        <View style={s.row}>
          <View style={{ flex: 1 }}>
            <Text style={s.label}>PREPARED FOR</Text>
            <Text style={s.value}>The Board of Directors</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.label}>PREPARED BY</Text>
            <Text style={s.value}>Strategy Office</Text>
          </View>
        </View>
        <Text style={s.foot}>29 January 2026 · v1.0</Text>
      </View>
    </CoverShell>
  );
}

const useReportStyles = makeStyles(() => ({
  report: { flex: 1, padding: 56, backgroundColor: "#111318" },
  mark: {
    width: 92,
    height: 92,
    backgroundColor: "#F7F2E4",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 6,
  },
  markText: { color: "#111318", fontSize: 30, fontWeight: "800", letterSpacing: -1 },
  kicker: { color: "#EFE9DE", fontSize: 18, letterSpacing: 5, fontWeight: "700", marginTop: 72 },
  title: {
    color: "#FFFDF7",
    fontSize: 84,
    lineHeight: 92,
    fontWeight: "800",
    letterSpacing: -2,
    marginTop: 16,
  },
  body: { color: "#B9AF97", fontSize: 22, marginTop: 24, lineHeight: 30 },
  row: { flexDirection: "row", gap: 24 },
  label: { color: "#9F9884", fontSize: 14, letterSpacing: 3, fontWeight: "700", marginBottom: 6 },
  value: { color: "#F7F2E4", fontSize: 22, fontWeight: "600" },
  foot: { color: "#9F9884", fontSize: 16, marginTop: 24 },
}));

function ResumeCover() {
  const s = useResumeStyles();
  return (
    <CoverShell>
      <View style={s.resume}>
        <View style={{ flex: 1 }}>
          <Text style={s.eyebrow}>CURRICULUM VITÆ</Text>
          <Text style={s.name}>Elena{"\n"}Vargas</Text>
          <Text style={s.tagline}>
            Product designer &amp; illustrator with a decade of ship-first
            experience.
          </Text>
        </View>
        <View style={s.strip}>
          <Text style={s.stripLabel}>CONTACT</Text>
          <Text style={s.stripValue}>elena@vargas.co</Text>
          <Text style={s.stripValue}>+34 611 022 984</Text>
          <Text style={s.stripValue}>Barcelona, ES</Text>
          <Text style={s.stripLabel}>LINKS</Text>
          <Text style={s.stripValue}>vargas.co</Text>
          <Text style={s.stripValue}>@elenaworks</Text>
        </View>
      </View>
    </CoverShell>
  );
}

const useResumeStyles = makeStyles(() => ({
  resume: { flex: 1, flexDirection: "row", padding: 60, backgroundColor: "#FFFDF7" },
  eyebrow: { color: "#7A6448", fontSize: 20, letterSpacing: 6, fontWeight: "700" },
  name: {
    color: "#1C1C1A",
    fontSize: 110,
    lineHeight: 116,
    fontWeight: "800",
    letterSpacing: -3,
    marginTop: 18,
    marginBottom: 32,
  },
  tagline: { color: "#4D4B46", fontSize: 22, lineHeight: 30, marginTop: 24 },
  strip: {
    width: 260,
    backgroundColor: "#EFE9DE",
    marginLeft: 32,
    padding: 32,
    borderRadius: 4,
    gap: 8,
  },
  stripLabel: { color: "#7A6448", fontSize: 15, letterSpacing: 4, fontWeight: "700", marginTop: 18 },
  stripValue: { color: "#1C1C1A", fontSize: 18, marginTop: 2 },
}));

function ThesisCover() {
  const s = useThesisStyles();
  return (
    <CoverShell>
      <View style={s.thesis}>
        <Text style={s.school}>UNIVERSITY OF{"\n"}ELSEWHERE</Text>
        <Text style={s.dept}>Department of Computational Linguistics</Text>
        <View style={s.seal} />
        <View style={{ flex: 1 }} />
        <Text style={s.title}>
          Semantic Fingerprints{"\n"}in Low-Resource{"\n"}Languages
        </Text>
        <Text style={s.sub}>A study of typology-aware embedding spaces</Text>
        <View style={{ flex: 1 }} />
        <Text style={s.by}>Submitted by</Text>
        <Text style={s.name}>Marcus H. Adekunle</Text>
        <Text style={s.by}>Under the supervision of Dr. J. Koller</Text>
        <Text style={s.by}>in partial fulfilment of the requirements for the degree of</Text>
        <Text style={s.degree}>Doctor of Philosophy</Text>
        <View style={{ flex: 1 }} />
        <Text style={s.date}>June 2026</Text>
      </View>
    </CoverShell>
  );
}

const useThesisStyles = makeStyles(() => ({
  thesis: { flex: 1, padding: 56, backgroundColor: "#FFFDF7", alignItems: "center" },
  school: { color: "#1C1C1A", fontSize: 22, letterSpacing: 6, fontWeight: "700", textAlign: "center", marginTop: 16 },
  dept: { color: "#4D4B46", fontSize: 18, fontStyle: "italic", textAlign: "center", marginTop: 12 },
  seal: { width: 88, height: 88, borderWidth: 3, borderColor: "#4D4B46", borderRadius: 44, marginTop: 32 },
  title: {
    color: "#1C1C1A",
    fontSize: 48,
    lineHeight: 60,
    fontWeight: "700",
    fontStyle: "italic",
    letterSpacing: -0.6,
    textAlign: "center",
  },
  sub: { color: "#4D4B46", fontSize: 20, fontStyle: "italic", textAlign: "center", marginTop: 12 },
  by: { color: "#4D4B46", fontSize: 16, textAlign: "center", marginTop: 6 },
  name: { color: "#1C1C1A", fontSize: 22, fontWeight: "700", textAlign: "center", marginTop: 4 },
  degree: { color: "#1C1C1A", fontSize: 22, fontStyle: "italic", fontWeight: "700", textAlign: "center", marginTop: 6 },
  date: { color: "#4D4B46", fontSize: 18, textAlign: "center" },
}));

function ProposalCover() {
  const s = useProposalStyles();
  return (
    <CoverShell>
      <View style={s.proposal}>
        <View style={s.band}>
          <Text style={s.bandTag}>2026</Text>
          <View style={{ flex: 1 }} />
          <Text style={s.bandFoot}>PROPOSAL</Text>
        </View>
        <View style={s.body}>
          <Text style={s.eyebrow}>PROJECT NORTHSTAR</Text>
          <Text style={s.title}>Rebrand &amp; digital{"\n"}experience refresh</Text>
          <View style={{ flex: 1 }} />
          <Text style={s.label}>PREPARED FOR</Text>
          <Text style={s.value}>Lumen Coffee Co.</Text>
          <Text style={s.label}>PREPARED BY</Text>
          <Text style={s.value}>Studio Pivot</Text>
          <View style={s.stripe} />
          <Text style={s.foot}>March – August 2026</Text>
        </View>
      </View>
    </CoverShell>
  );
}

const useProposalStyles = makeStyles(() => ({
  proposal: { flex: 1, flexDirection: "row", backgroundColor: "#FFFDF7" },
  band: { width: 92, backgroundColor: "#8A3B2E", paddingVertical: 56, paddingHorizontal: 8, alignItems: "center" },
  bandTag: {
    color: "#FFFDF7",
    fontSize: 18,
    letterSpacing: 4,
    fontWeight: "800",
    transform: [{ rotate: "-90deg" }],
    marginTop: 40,
  },
  bandFoot: {
    color: "#FFFDF7",
    fontSize: 18,
    letterSpacing: 4,
    fontWeight: "800",
    transform: [{ rotate: "-90deg" }],
    marginBottom: 40,
  },
  body: { flex: 1, padding: 56, gap: 10 },
  eyebrow: { color: "#8A3B2E", fontSize: 20, letterSpacing: 5, fontWeight: "700", marginBottom: 10 },
  title: { color: "#1C1C1A", fontSize: 60, lineHeight: 68, fontWeight: "800", letterSpacing: -1.4 },
  label: { color: "#8A3B2E", fontSize: 15, letterSpacing: 3, fontWeight: "700", marginTop: 16 },
  value: { color: "#1C1C1A", fontSize: 24, fontWeight: "600" },
  stripe: { height: 4, backgroundColor: "#8A3B2E", marginTop: 24, width: "50%" },
  foot: { color: "#4D4B46", fontSize: 20, marginTop: 12 },
}));

function NewsletterCover() {
  const s = useNewsletterStyles();
  return (
    <CoverShell>
      <View style={s.newsletter}>
        <View style={s.masthead}>
          <Text style={s.mastheadTitle}>THE MEE POST</Text>
          <View style={{ flex: 1 }} />
          <Text style={s.mastheadIssue}>Nº 07 · JUN 2026</Text>
        </View>
        <View style={s.rule} />
        <Text style={s.hero}>Everyone&apos;s writing again.</Text>
        <Text style={s.blurb}>
          How our little zebra editor snuck onto 12,000 desks this quarter —
          and what&apos;s next on the roadmap.
        </Text>
        <View style={s.cols}>
          <View style={s.col}>
            <Text style={s.colHead}>INSIDE</Text>
            <Text style={s.colLine}>· 74 fonts, verified free</Text>
            <Text style={s.colLine}>· Cover Art Studio</Text>
            <Text style={s.colLine}>· Spellcheck v1.0</Text>
          </View>
          <View style={s.col}>
            <Text style={s.colHead}>FEATURED</Text>
            <Text style={s.colLine}>A pilot in Lagos</Text>
            <Text style={s.colLine}>Templates for teachers</Text>
            <Text style={s.colLine}>Reader letters</Text>
          </View>
        </View>
      </View>
    </CoverShell>
  );
}

const useNewsletterStyles = makeStyles(() => ({
  newsletter: { flex: 1, padding: 52, backgroundColor: "#F7F2E4" },
  masthead: { flexDirection: "row", alignItems: "flex-end" },
  mastheadTitle: { color: "#1C1C1A", fontSize: 48, fontWeight: "900", letterSpacing: -0.8, fontStyle: "italic" },
  mastheadIssue: { color: "#4D4B46", fontSize: 18, letterSpacing: 3, fontWeight: "700" },
  rule: { height: 5, backgroundColor: "#1C1C1A", marginVertical: 22 },
  hero: { color: "#1C1C1A", fontSize: 60, lineHeight: 68, fontWeight: "800", fontStyle: "italic", marginTop: 12, letterSpacing: -1 },
  blurb: { color: "#4D4B46", fontSize: 22, lineHeight: 30, marginTop: 12, marginBottom: 24 },
  cols: { flexDirection: "row", gap: 32, marginTop: 12, borderTopWidth: 2, borderTopColor: "#1C1C1A", paddingTop: 16 },
  col: { flex: 1 },
  colHead: { color: "#8A3B2E", fontSize: 16, letterSpacing: 3, fontWeight: "700", marginBottom: 8 },
  colLine: { color: "#1C1C1A", fontSize: 20, lineHeight: 28 },
}));

function JournalCover() {
  const s = useJournalStyles();
  return (
    <CoverShell>
      <View style={s.journal}>
        <Text style={s.kicker}>JOURNAL OF INDIGENOUS TYPOGRAPHY</Text>
        <View style={s.rule} />
        <Text style={s.vol}>Vol. IX · Issue 2 · Summer 2026</Text>
        <View style={{ flex: 1 }} />
        <Text style={s.title}>
          Vernacular scripts{"\n"}in the age of the{"\n"}open license.
        </Text>
        <View style={{ flex: 1 }} />
        <View style={s.rule} />
        <Text style={s.pub}>Published by MEE Press · MMXXVI</Text>
      </View>
    </CoverShell>
  );
}

const useJournalStyles = makeStyles(() => ({
  journal: { flex: 1, padding: 72, backgroundColor: "#FFFDF7", alignItems: "center" },
  kicker: { color: "#4D4B46", fontSize: 20, letterSpacing: 6, fontWeight: "700", textAlign: "center" },
  rule: { height: 2, backgroundColor: "#1C1C1A", width: "100%", marginVertical: 18 },
  vol: { color: "#7A6448", fontSize: 22, fontStyle: "italic", textAlign: "center" },
  title: { color: "#1C1C1A", fontSize: 56, lineHeight: 74, fontStyle: "italic", fontWeight: "600", letterSpacing: -1, textAlign: "center" },
  pub: { color: "#4D4B46", fontSize: 18, letterSpacing: 3, textAlign: "center", marginTop: 6 },
}));

function PitchCover() {
  const s = usePitchStyles();
  return (
    <CoverShell>
      <View style={s.pitch}>
        <View style={s.top}>
          <View style={s.logo}>
            <Text style={s.logoText}>◇</Text>
          </View>
          <View style={{ flex: 1 }} />
          <Text style={s.tag}>Q1 · 2026</Text>
        </View>
        <View style={{ flex: 1 }} />
        <Text style={s.eyebrow}>SERIES A PITCH</Text>
        <Text style={s.title}>
          The writer&apos;s{"\n"}toolkit for the{"\n"}next billion.
        </Text>
        <Text style={s.sub}>
          My eScribe Engine · an offline-first word processor.
        </Text>
        <View style={{ flex: 1 }} />
        <View style={s.footRow}>
          <Text style={s.foot}>meeditor.app</Text>
          <View style={{ flex: 1 }} />
          <Text style={s.foot}>investors@mee.app</Text>
        </View>
      </View>
    </CoverShell>
  );
}

const usePitchStyles = makeStyles(() => ({
  pitch: { flex: 1, padding: 56, backgroundColor: "#0F1B18" },
  top: { flexDirection: "row", alignItems: "center" },
  logo: { width: 72, height: 72, backgroundColor: "#7EE0B7", alignItems: "center", justifyContent: "center", borderRadius: 6 },
  logoText: { color: "#0F1B18", fontSize: 36, fontWeight: "800" },
  tag: { color: "#7EE0B7", fontSize: 20, letterSpacing: 4, fontWeight: "700" },
  eyebrow: { color: "#7EE0B7", fontSize: 20, letterSpacing: 5, fontWeight: "700" },
  title: { color: "#F7F2E4", fontSize: 72, lineHeight: 84, fontWeight: "800", letterSpacing: -2, marginTop: 16 },
  sub: { color: "#B9AF97", fontSize: 22, marginTop: 24, lineHeight: 30 },
  footRow: { flexDirection: "row" },
  foot: { color: "#B9AF97", fontSize: 18, letterSpacing: 3 },
}));

// -------- Router --------

const COVERS: Record<string, () => React.ReactElement> = {
  book: BookCover,
  report: ReportCover,
  resume: ResumeCover,
  thesis: ThesisCover,
  proposal: ProposalCover,
  newsletter: NewsletterCover,
  journal: JournalCover,
  pitch: PitchCover,
};

export default function CoverFullPage() {
  const { key } = useLocalSearchParams<{ key: string }>();
  const { colors } = useTheme();
  const Cover = COVERS[key ?? "book"] ?? BookCover;
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Cover />
    </View>
  );
}
