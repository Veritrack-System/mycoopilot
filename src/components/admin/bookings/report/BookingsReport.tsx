import { Document, Image, Link, Page, StyleSheet, Text, View } from "@react-pdf/renderer";

import { formatDateTime, zoneCity } from "@/lib/date-format";
import { SITE_URL } from "@/lib/site";
import { STATUS_OPTIONS } from "../status";
import type { ReportData, ReportScope } from "./types";

/*
 * The branded bookings report. Brand colours come from src/styles/coopilot.css: indigo for
 * the header band, violet for the one accent, Ink on Paper and Mist for the table. The font
 * is the site's Eudoxus Sans; static weights live in /fonts/pdf because the PDF engine can't
 * pick weights out of the variable file.
 */
const INDIGO = "#140149";
const VIOLET = "#5a1be2";
const LAVENDER = "#c2b0f2";
const INK = "#111318";
const INK_SOFT = "#4a4c52";
const PAPER = "#f5f3ee";
const MIST = "#dde3ec";

const STATUS_LABEL = new Map<string, string>(STATUS_OPTIONS.map((option) => [option.value, option.label]));
const INVITE_LABEL: Record<string, string> = {
  accepted: "Accepted",
  tentative: "Maybe",
  declined: "Declined",
  needsAction: "Not answered",
};
/** A coloured dot per status, matching the admin calendar. */
const STATUS_DOT: Record<string, string> = {
  confirmed: VIOLET,
  pending_sync: "#8b5cf6",
  reschedule_sync: "#8b5cf6",
  needs_review: "#eab308",
  no_show: "#eab308",
  failed: "#dc2626",
  completed: "#9ca3af",
  cancelled: "#9ca3af",
};

const COLUMNS = [
  { key: "when", label: "Date and time", width: "15%" },
  { key: "guest", label: "Guest", width: "26%" },
  { key: "company", label: "Company", width: "16%" },
  { key: "role", label: "Role", width: "14%" },
  { key: "team", label: "Team", width: "7%" },
  { key: "status", label: "Status", width: "11%" },
  { key: "invite", label: "Invite", width: "11%" },
] as const;

const styles = StyleSheet.create({
  page: {
    fontFamily: "Eudoxus",
    fontSize: 9,
    color: INK,
    backgroundColor: "#ffffff",
    // Later pages need a top margin; the first page's hero pulls itself back up over it.
    paddingTop: 32,
    paddingBottom: 56,
    paddingHorizontal: 0,
  },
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
  eyebrow: { color: LAVENDER, fontSize: 8, fontWeight: 500, letterSpacing: 1, marginTop: 22, textTransform: "uppercase" },
  title: { color: "#ffffff", fontSize: 22, fontWeight: 700, marginTop: 6 },
  scope: { color: PAPER, fontSize: 10, marginTop: 6 },
  body: { paddingHorizontal: 36 },
  stats: { flexDirection: "row", gap: 8, marginBottom: 18 },
  stat: { flexGrow: 1, flexBasis: 0, backgroundColor: PAPER, borderRadius: 4, paddingVertical: 10, paddingHorizontal: 12 },
  statValue: { fontSize: 16, fontWeight: 700, color: INK },
  statLabel: { fontSize: 8, color: INK_SOFT, marginTop: 2 },
  tableHead: {
    flexDirection: "row",
    borderBottomWidth: 1,
    borderBottomColor: INK,
    paddingBottom: 5,
    marginBottom: 2,
  },
  th: { fontSize: 7.5, fontWeight: 700, color: INK_SOFT, textTransform: "uppercase", letterSpacing: 0.5, paddingRight: 6 },
  row: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: MIST, paddingVertical: 6 },
  td: { paddingRight: 6 },
  strong: { fontWeight: 500 },
  soft: { color: INK_SOFT, fontSize: 8, marginTop: 1 },
  statusCell: { flexDirection: "row", alignItems: "flex-start", gap: 4 },
  dot: { width: 5, height: 5, borderRadius: 3, marginTop: 3 },
  cancelled: { color: INK_SOFT, textDecoration: "line-through" },
  empty: { paddingVertical: 24, color: INK_SOFT, textAlign: "center" },
  note: { marginTop: 10, fontSize: 8, color: INK_SOFT },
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
    fontSize: 7.5,
    color: INK_SOFT,
  },
  cta: { color: VIOLET, fontWeight: 500, textDecoration: "none" },
});

export function BookingsReport({ data, scope, origin }: { data: ReportData; scope: ReportScope; origin: string }) {
  const zone = data.hostTimezone;
  const city = zoneCity(zone);
  const generated = formatDateTime(data.generatedAt, zone);
  const stats = [
    { label: "Calls in this report", value: data.summary.total },
    { label: "Upcoming", value: data.summary.upcoming },
    { label: "Completed", value: data.summary.completed },
    { label: "No-shows", value: data.summary.noShow },
    { label: "Cancelled", value: data.summary.cancelled },
  ];
  const bookUrl = `${SITE_URL}/book`;

  return (
    <Document title={`COOPilot discovery calls · ${scope.range}`} author="COOPilot" creator="COOPilot" producer="COOPilot">
      <Page size="A4" orientation="landscape" style={styles.page}>
        <View style={styles.hero}>
          <View style={styles.heroTop}>
            <Image src={`${origin}/brand/coopilot-logo-white.png`} style={styles.logo} />
            <Text style={styles.heroMeta}>Generated {generated} ({city})</Text>
          </View>
          <Text style={styles.eyebrow}>Bookings report</Text>
          <Text style={styles.title}>Discovery calls</Text>
          <Text style={styles.scope}>
            {scope.range}
            {scope.filters.length > 0 ? `  ·  ${scope.filters.join("  ·  ")}` : ""}
          </Text>
        </View>

        <View style={styles.body}>
          <View style={styles.stats}>
            {stats.map((stat) => (
              <View key={stat.label} style={styles.stat}>
                <Text style={styles.statValue}>{stat.value}</Text>
                <Text style={styles.statLabel}>{stat.label}</Text>
              </View>
            ))}
          </View>

          <View style={styles.tableHead} fixed>
            {COLUMNS.map((column) => (
              <Text key={column.key} style={[styles.th, { width: column.width }]}>
                {column.label}
              </Text>
            ))}
          </View>

          {data.rows.length === 0 ? (
            <Text style={styles.empty}>No calls match this report.</Text>
          ) : (
            data.rows.map((row) => {
              const cancelled = row.status === "cancelled";
              return (
                <View key={row.reference} style={styles.row} wrap={false}>
                  <View style={[styles.td, { width: COLUMNS[0].width }]}>
                    <Text style={styles.strong}>{formatDateTime(row.startAt, zone)}</Text>
                    <Text style={styles.soft}>{row.reference}</Text>
                  </View>
                  <View style={[styles.td, { width: COLUMNS[1].width }]}>
                    <Text style={cancelled ? [styles.strong, styles.cancelled] : styles.strong}>{row.name}</Text>
                    <Text style={styles.soft}>{row.email}</Text>
                  </View>
                  <Text style={[styles.td, { width: COLUMNS[2].width }]}>{row.company ?? "—"}</Text>
                  <Text style={[styles.td, { width: COLUMNS[3].width }]}>{row.role ?? "—"}</Text>
                  <Text style={[styles.td, { width: COLUMNS[4].width }]}>{row.teamSize ?? "—"}</Text>
                  <View style={[styles.td, styles.statusCell, { width: COLUMNS[5].width }]}>
                    <View style={[styles.dot, { backgroundColor: STATUS_DOT[row.status] ?? INK_SOFT }]} />
                    <Text>{STATUS_LABEL.get(row.status) ?? row.status}</Text>
                  </View>
                  <Text style={[styles.td, { width: COLUMNS[6].width }]}>
                    {row.attendeeResponse ? (INVITE_LABEL[row.attendeeResponse] ?? "—") : "—"}
                  </Text>
                </View>
              );
            })
          )}

          {data.truncated ? (
            <Text style={styles.note}>
              This report shows the first {data.rows.length} calls. Narrow the dates or filters for the rest.
            </Text>
          ) : null}
        </View>

        <View style={styles.footer} fixed>
          <Text>COOPILOT LTD · Times in {city} · Contains personal data, keep inside COOPilot</Text>
          <Link src={bookUrl} style={styles.cta}>
            Book a discovery call: {bookUrl.replace(/^https:\/\//, "")}
          </Link>
          <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}
