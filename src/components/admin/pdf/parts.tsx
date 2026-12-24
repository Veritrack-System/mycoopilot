import { Image, Link, StyleSheet, Text, View } from "@react-pdf/renderer";

import { SITE_URL } from "@/lib/site";
import { INDIGO, INK_SOFT, LAVENDER, MIST, PAPER, VIOLET } from "./brand";

const styles = StyleSheet.create({
  hero: {
    backgroundColor: INDIGO,
    paddingHorizontal: 36,
    marginTop: -32,
    paddingTop: 28,
    paddingBottom: 24,
    marginBottom: 20,
  },
  heroTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  logo: { width: 112, height: 33 },
  heroMeta: { color: LAVENDER, fontSize: 8 },
  eyebrow: {
    color: LAVENDER,
    fontSize: 8,
    fontWeight: 500,
    letterSpacing: 1,
    marginTop: 22,
    textTransform: "uppercase",
  },
  title: { color: "#ffffff", fontSize: 22, fontWeight: 700, marginTop: 6 },
  scope: { color: PAPER, fontSize: 10, marginTop: 6 },
  footer: {
    position: "absolute",
    bottom: 20,
    left: 36,
    right: 36,
    borderTopWidth: 0.5,
    borderTopColor: MIST,
    paddingTop: 8,
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
    fontSize: 7.5,
    color: INK_SOFT,
  },
  cta: { color: VIOLET, fontWeight: 500, textDecoration: "none" },
});

export function ReportHero({
  origin,
  eyebrow,
  title,
  scope,
  generated,
}: {
  origin: string;
  eyebrow: string;
  title: string;
  scope: { range: string; filters: string[] };
  generated: string;
}) {
  return (
    <View style={styles.hero}>
      <View style={styles.heroTop}>
        <Image src={`${origin}/brand/coopilot-logo-white.png`} style={styles.logo} />
        <Text style={styles.heroMeta}>Generated {generated}</Text>
      </View>
      <Text style={styles.eyebrow}>{eyebrow}</Text>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.scope}>
        {scope.range}
        {scope.filters.length > 0 ? `  ·  ${scope.filters.join("  ·  ")}` : ""}
      </Text>
    </View>
  );
}

/** Repeats on every page: legal name and a note, the booking link, page numbers. */
export function ReportFooter({ note }: { note: string }) {
  const bookUrl = `${SITE_URL}/book`;
  return (
    <View style={styles.footer} fixed>
      <Text>COOPILOT LTD · {note}</Text>
      <Link src={bookUrl} style={styles.cta}>
        Book a discovery call: {bookUrl.replace(/^https:\/\//, "")}
      </Link>
      <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
    </View>
  );
}
