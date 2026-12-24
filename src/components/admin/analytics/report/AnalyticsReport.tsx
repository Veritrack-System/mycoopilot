import { Document, Line, Page, Rect, StyleSheet, Svg, Text, View } from "@react-pdf/renderer";

import { formatDateTime, zoneCity } from "@/lib/date-format";
import type { AnalyticsExport } from "@/functions/analytics";
import { BAD, GOOD, INK, INK_SOFT, IRIS, LAVENDER, MIST, PAPER, VIOLET } from "../../pdf/brand";
import { frame } from "../../pdf/frame";
import { ReportFooter, ReportHero } from "../../pdf/parts";
import { DEVICE_LABELS, PLACEMENT_LABELS, SECTION_LABELS } from "../copy";
import {
  bucketLabel,
  countryName,
  formatCount,
  formatDuration,
  formatPercent,
  trend,
} from "../format";
import { SMALL_SAMPLE_VISITS, WEEKDAYS, bandLabel, buildTakeaways } from "./takeaways";

export type ReportScope = { range: string; previous: string; filters: string[] };
type Row = AnalyticsExport["breakdowns"]["source"][number];

/** A4 portrait, 36 pt margins: 523 pt of content width. */
const WIDTH = 523;

const s = StyleSheet.create({
  h2: { fontSize: 14, fontWeight: 700, color: INK, marginBottom: 4 },
  lead: { fontSize: 9, color: INK_SOFT, marginBottom: 14 },
  h3: { fontSize: 10, fontWeight: 700, color: INK, marginBottom: 6 },
  block: { marginBottom: 18 },
  stats: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 6 },
  stat: {
    width: (WIDTH - 16) / 3,
    backgroundColor: PAPER,
    borderRadius: 4,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  statValue: { fontSize: 16, fontWeight: 700 },
  statLabel: { fontSize: 8, color: INK_SOFT, marginTop: 2 },
  statChange: { fontSize: 7.5, marginTop: 4 },
  note: { fontSize: 7.5, color: INK_SOFT },
  takeaways: {
    backgroundColor: PAPER,
    borderLeftWidth: 3,
    borderLeftColor: VIOLET,
    padding: 14,
    marginTop: 4,
  },
  takeaway: { flexDirection: "row", gap: 6, marginTop: 6 },
  takeawayIndex: { color: VIOLET, fontWeight: 700, width: 10 },
  takeawayText: { flex: 1, lineHeight: 1.4 },
  sample: { marginTop: 10, fontSize: 8, color: INK_SOFT },
  th: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: INK, paddingBottom: 4 },
  thText: {
    fontSize: 7,
    fontWeight: 700,
    color: INK_SOFT,
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  tr: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: MIST, paddingVertical: 5 },
  empty: { color: INK_SOFT, paddingVertical: 8 },
  columns: { flexDirection: "row", gap: 20 },
  column: { flex: 1 },
  bar: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 5 },
  barLabel: { width: 150 },
  barTrack: { flex: 1, height: 8, backgroundColor: MIST, borderRadius: 4 },
  barFill: { height: 8, backgroundColor: VIOLET, borderRadius: 4 },
  barValue: { width: 70, textAlign: "right", color: INK_SOFT },
  gridRow: { flexDirection: "row", gap: 2, marginBottom: 2 },
  gridDay: { width: 44, fontSize: 7.5, color: INK_SOFT, paddingTop: 5 },
  gridHead: { flex: 1, fontSize: 7, color: INK_SOFT, textAlign: "center" },
  cell: { flex: 1, height: 20, borderRadius: 2, justifyContent: "center", alignItems: "center" },
  cellText: { fontSize: 7, fontWeight: 500 },
  legend: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 6 },
  swatch: { width: 10, height: 6, borderRadius: 1 },
});

export function AnalyticsReport({
  data,
  scope,
  origin,
}: {
  data: AnalyticsExport;
  scope: ReportScope;
  origin: string;
}) {
  const zone = data.property.timezone;
  const city = zoneCity(zone);
  const takeaways = buildTakeaways(data, city);
  const generated = `${formatDateTime(data.generatedAt, zone)} (${city})`;
  const campaigns = data.breakdowns.campaign.filter((row) => row.value !== "(none)");

  return (
    <Document
      title={`COOPilot website report · ${scope.range}`}
      author="COOPilot"
      creator="COOPilot"
      producer="COOPilot"
    >
      <Page size="A4" style={frame.page}>
        <ReportHero
          origin={origin}
          eyebrow="Website report"
          title="How people found COOPilot"
          scope={scope}
          generated={generated}
        />

        <View style={frame.body}>
          <View style={s.block}>
            <Headline data={data} />
            <Text style={s.note}>Changes compare with the previous period, {scope.previous}.</Text>
          </View>

          <View style={s.block} wrap={false}>
            <Text style={s.h3}>
              {data.series.interval === "hour" ? "Visitors by hour" : "Visitors by day"}
            </Text>
            <TrafficChart series={data.series} />
          </View>

          <View style={s.takeaways} wrap={false}>
            <Text style={s.h3}>Key takeaways</Text>
            {takeaways.map((line, index) => (
              <View key={line} style={s.takeaway}>
                <Text style={s.takeawayIndex}>{index + 1}</Text>
                <Text style={s.takeawayText}>{line}</Text>
              </View>
            ))}
            {data.summary.visits > 0 && data.summary.visits < SMALL_SAMPLE_VISITS ? (
              <Text style={s.sample}>
                Based on {formatCount(data.summary.visits)} visits: treat changes as early signs,
                not settled trends.
              </Text>
            ) : null}
          </View>

          <View break>
            <Text style={s.h2}>Where visits came from</Text>
            <Text style={s.lead}>
              The first page of each visit decides its source. Bounce means a visit with no real
              engagement.
            </Text>
            <Block title="Sources">
              <BreakdownTable rows={data.breakdowns.source.slice(0, 10)} label="Source" />
            </Block>
            <Block title="Channels">
              <BreakdownTable rows={data.breakdowns.channel.slice(0, 8)} label="Channel" />
            </Block>
            <Block title="Campaigns">
              {campaigns.length > 0 ? (
                <BreakdownTable rows={campaigns.slice(0, 8)} label="Campaign" />
              ) : (
                <Text style={s.empty}>
                  No campaign links (utm_campaign) were used in this period.
                </Text>
              )}
            </Block>
            <Block title="Landing pages">
              <BreakdownTable rows={data.landingPages} label="Page" />
            </Block>
          </View>

          <View break>
            <Text style={s.h2}>How people engaged</Text>
            <Text style={s.lead}>
              {formatPercent(1 - data.summary.bounceRate)} of visits engaged, for a median of{" "}
              {formatDuration(data.summary.medianEngagedMs)} of active time.
            </Text>
            <Block title="Booking steps">
              {data.funnel.steps.map((step) => (
                <Bar
                  key={step.event}
                  label={step.label}
                  share={step.shareOfFirst}
                  value={`${formatCount(step.visits)} · ${formatPercent(step.shareOfFirst)}`}
                />
              ))}
              <Text style={s.note}>
                {formatCount(data.funnel.ctaVisits)} visits clicked “Book a discovery call”
                {data.funnel.placements.length > 0
                  ? `: ${data.funnel.placements
                      .map(
                        (item) =>
                          `${PLACEMENT_LABELS[item.placement] ?? item.placement} ${formatCount(item.visits)}`,
                      )
                      .join(", ")}.`
                  : "."}
              </Text>
            </Block>
            <Block
              title={`How far home-page visits got (${formatCount(data.sections.homeVisits)} visits)`}
            >
              {data.sections.sections.map((item) => (
                <Bar
                  key={item.section}
                  label={SECTION_LABELS[item.section]}
                  share={item.share}
                  value={formatPercent(item.share)}
                />
              ))}
            </Block>
            <Block title={`When visits start (${city} time)`}>
              <VisitGrid grid={data.visitTimes} />
            </Block>
          </View>

          <View break>
            <Text style={s.h2}>Who visited</Text>
            <Text style={s.lead}>
              Location is approximate, from the network. Nothing here identifies a person.
            </Text>
            <View style={s.columns}>
              <View style={s.column}>
                <Block title="Countries">
                  <ShortTable rows={data.breakdowns.country.slice(0, 10)} format={countryName} />
                </Block>
                <Block title="Devices">
                  <ShortTable
                    rows={data.breakdowns.device}
                    format={(value) => DEVICE_LABELS[value] ?? value}
                  />
                </Block>
              </View>
              <View style={s.column}>
                <Block title="Towns and cities">
                  <ShortTable rows={data.breakdowns.city.slice(0, 10)} />
                </Block>
                <Block title="Browsers">
                  <ShortTable rows={data.breakdowns.browser.slice(0, 6)} />
                </Block>
              </View>
            </View>
          </View>
        </View>

        <ReportFooter note={`Times in ${city} · Anonymous, aggregated figures`} />
      </Page>
    </Document>
  );
}

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={s.block}>
      <Text style={s.h3}>{title}</Text>
      {children}
    </View>
  );
}

function Headline({ data }: { data: AnalyticsExport }) {
  const { summary: now, previous: before } = data;
  // With no visits before, a rate "change" from 0% says nothing: call every figure new.
  const fresh = before.visits === 0 && now.visits > 0;
  const stats = [
    {
      label: "Visitors",
      value: formatCount(now.visitors),
      change: trend(now.visitors, before.visitors, { kind: "count" }),
    },
    {
      label: "Visits",
      value: formatCount(now.visits),
      change: trend(now.visits, before.visits, { kind: "count" }),
    },
    {
      label: "Bounce rate",
      value: formatPercent(now.bounceRate),
      change: trend(now.bounceRate, before.bounceRate, { kind: "rate", higherIsBetter: false }),
    },
    {
      label: "Time engaged (median)",
      value: formatDuration(now.medianEngagedMs),
      change: trend(now.medianEngagedMs, before.medianEngagedMs, { kind: "count" }),
    },
    {
      label: "Calls booked",
      value: formatCount(now.conversions),
      change: trend(now.conversions, before.conversions, { kind: "count" }),
    },
    {
      label: "Booking rate",
      value: formatPercent(now.conversionRate),
      change: trend(now.conversionRate, before.conversionRate, { kind: "rate" }),
    },
  ];
  return (
    <View style={s.stats}>
      {stats
        .map((item) => ({
          ...item,
          change: fresh ? ({ label: "New", tone: "neutral" } as const) : item.change,
        }))
        .map((stat) => (
          <View key={stat.label} style={s.stat}>
            <Text style={s.statValue}>{stat.value}</Text>
            <Text style={s.statLabel}>{stat.label}</Text>
            <Text
              style={[
                s.statChange,
                {
                  color:
                    stat.change?.tone === "good"
                      ? GOOD
                      : stat.change?.tone === "bad"
                        ? BAD
                        : INK_SOFT,
                },
              ]}
            >
              {stat.change
                ? stat.change.label === "New"
                  ? "New this period"
                  : `${stat.change.label} vs before`
                : "No change"}
            </Text>
          </View>
        ))}
    </View>
  );
}

/** Bars per day (or hour) with the busiest value and three date labels. */
function TrafficChart({ series }: { series: AnalyticsExport["series"] }) {
  const height = 110;
  const points = series.points;
  const most = Math.max(1, ...points.map((point) => point.visitors));
  const slot = WIDTH / Math.max(points.length, 1);
  const barWidth = Math.max(1.5, Math.min(14, slot * 0.62));
  const labels =
    points.length > 0 ? [0, Math.floor((points.length - 1) / 2), points.length - 1] : [];
  return (
    <View>
      <Svg width={WIDTH} height={height}>
        <Line x1={0} y1={height - 0.5} x2={WIDTH} y2={height - 0.5} stroke={MIST} strokeWidth={1} />
        <Line
          x1={0}
          y1={8}
          x2={WIDTH}
          y2={8}
          stroke={MIST}
          strokeWidth={0.5}
          strokeDasharray="2 2"
        />
        {points.map((point, index) => {
          const barHeight =
            point.visitors === 0 ? 0 : Math.max(2, ((height - 10) * point.visitors) / most);
          return (
            <Rect
              key={point.bucket}
              x={index * slot + (slot - barWidth) / 2}
              y={height - 1 - barHeight}
              width={barWidth}
              height={barHeight}
              rx={Math.min(2, barWidth / 2)}
              fill={point.conversions > 0 ? VIOLET : IRIS}
            />
          );
        })}
      </Svg>
      <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 4 }}>
        {[...new Set(labels)].map((index) => (
          <Text key={index} style={s.note}>
            {bucketLabel(points[index]!.bucket, series.interval)}
          </Text>
        ))}
      </View>
      <View style={s.legend}>
        <View style={[s.swatch, { backgroundColor: IRIS }]} />
        <Text style={s.note}>Visitors (busiest: {formatCount(most)})</Text>
        <View style={[s.swatch, { backgroundColor: VIOLET, marginLeft: 8 }]} />
        <Text style={s.note}>A day with a call booked</Text>
      </View>
    </View>
  );
}

const BREAKDOWN_COLUMNS = [
  { label: "Visitors", width: "13%" },
  { label: "Visits", width: "13%" },
  { label: "Bounce", width: "13%" },
  { label: "Booked", width: "12%" },
  { label: "Booking rate", width: "15%" },
];

function BreakdownTable({ rows, label }: { rows: Row[]; label: string }) {
  if (rows.length === 0) return <Text style={s.empty}>No visits in this period.</Text>;
  return (
    <View>
      <View style={s.th}>
        <Text style={[s.thText, { width: "34%" }]}>{label}</Text>
        {BREAKDOWN_COLUMNS.map((column) => (
          <Text key={column.label} style={[s.thText, { width: column.width, textAlign: "right" }]}>
            {column.label}
          </Text>
        ))}
      </View>
      {rows.map((row) => (
        <View key={row.value} style={s.tr} wrap={false}>
          <Text style={{ width: "34%", paddingRight: 6 }}>{row.value}</Text>
          {[
            formatCount(row.visitors),
            formatCount(row.visits),
            formatPercent(row.bounceRate),
            formatCount(row.conversions),
            formatPercent(row.conversionRate),
          ].map((value, index) => (
            <Text
              key={index}
              style={{ width: BREAKDOWN_COLUMNS[index]!.width, textAlign: "right" }}
            >
              {value}
            </Text>
          ))}
        </View>
      ))}
    </View>
  );
}

function ShortTable({
  rows,
  format = (value) => value,
}: {
  rows: Row[];
  format?: (value: string) => string;
}) {
  if (rows.length === 0) return <Text style={s.empty}>No visits in this period.</Text>;
  return (
    <View>
      <View style={s.th}>
        <Text style={[s.thText, { flex: 1 }]}>Name</Text>
        <Text style={[s.thText, { width: 50, textAlign: "right" }]}>Visits</Text>
        <Text style={[s.thText, { width: 50, textAlign: "right" }]}>Booked</Text>
      </View>
      {rows.map((row) => (
        <View key={row.value} style={s.tr} wrap={false}>
          <Text style={{ flex: 1, paddingRight: 6 }}>{format(row.value)}</Text>
          <Text style={{ width: 50, textAlign: "right" }}>{formatCount(row.visits)}</Text>
          <Text style={{ width: 50, textAlign: "right" }}>{formatCount(row.conversions)}</Text>
        </View>
      ))}
    </View>
  );
}

function Bar({ label, share, value }: { label: string; share: number; value: string }) {
  return (
    <View style={s.bar} wrap={false}>
      <Text style={s.barLabel}>{label}</Text>
      <View style={s.barTrack}>
        {share > 0 ? (
          <View style={[s.barFill, { width: `${Math.max(2, Math.min(1, share) * 100)}%` }]} />
        ) : null}
      </View>
      <Text style={s.barValue}>{value}</Text>
    </View>
  );
}

/** Weekday × three-hour band, shaded from Paper to Violet by visits. */
function VisitGrid({ grid }: { grid: number[][] }) {
  const most = Math.max(1, ...grid.flat());
  return (
    <View wrap={false}>
      <View style={s.gridRow}>
        <Text style={s.gridDay} />
        {Array.from({ length: 8 }, (_, band) => (
          <Text key={band} style={s.gridHead}>
            {bandLabel(band).slice(0, 5)}
          </Text>
        ))}
      </View>
      {WEEKDAYS.map((day, dayIndex) => (
        <View key={day} style={s.gridRow}>
          <Text style={s.gridDay}>{day.slice(0, 3)}</Text>
          {(grid[dayIndex] ?? []).map((visits, band) => {
            const strength = visits / most;
            return (
              <View
                key={band}
                style={[
                  s.cell,
                  { backgroundColor: visits === 0 ? PAPER : mix(LAVENDER, VIOLET, strength) },
                ]}
              >
                {visits > 0 ? (
                  <Text style={[s.cellText, { color: strength > 0.5 ? "#ffffff" : INK }]}>
                    {formatCount(visits)}
                  </Text>
                ) : null}
              </View>
            );
          })}
        </View>
      ))}
      <Text style={[s.note, { marginTop: 6 }]}>
        Each cell counts the visits that started in that three-hour window. Darker means busier.
      </Text>
    </View>
  );
}

function mix(from: string, to: string, amount: number): string {
  const channel = (hex: string, index: number) =>
    parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16);
  const value = [0, 1, 2].map((index) =>
    Math.round(channel(from, index) + (channel(to, index) - channel(from, index)) * amount)
      .toString(16)
      .padStart(2, "0"),
  );
  return `#${value.join("")}`;
}
