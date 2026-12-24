import { eq } from "drizzle-orm";

import { getDb } from "../../db/client";
import { analyticsProperties } from "../../db/schema";
import { AppError } from "../../lib/errors";
import type { Actor } from "../../authz/resolve";
import type { AnalyticsReportInput } from "@/lib/analytics/report-input";
import {
  getBreakdown,
  getFunnel,
  getLiveVisitors,
  getSectionReach,
  getSummary,
  getTimeseries,
  previousRange,
  type ReportInput,
} from "./metrics";
import { getLiveView } from "./live";
import { getVisitTimes } from "./metrics";
import { buildCsv } from "../admin/csv";
import { writeAudit } from "../../lib/audit";

/** Breakdowns shown on the Analytics screen. */
const BREAKDOWNS = [
  "source",
  "channel",
  "campaign",
  "country",
  "region",
  "city",
  "device",
  "browser",
  "os",
] as const;

/** The actor's own organisation's property. Requires `analytics.read`. */
async function readableProperty(actor: Pick<Actor, "orgId" | "permissions">) {
  if (!actor.permissions.has("analytics.read"))
    throw new AppError("forbidden", "You don't have access to analytics.");
  const [property] = await getDb()
    .select({
      id: analyticsProperties.id,
      name: analyticsProperties.name,
      timezone: analyticsProperties.reportingTimezone,
      trackingEnabled: analyticsProperties.trackingEnabled,
      retentionDays: analyticsProperties.rawRetentionDays,
    })
    .from(analyticsProperties)
    .where(eq(analyticsProperties.orgId, actor.orgId))
    .limit(1);
  if (!property) throw new AppError("not_found", "Analytics isn't set up for this workspace yet.");
  return property;
}

/** The Live view dialog: who is on the site now, and where they came from. */
export async function loadLiveView(actor: Pick<Actor, "orgId" | "permissions">, now = new Date()) {
  const property = await readableProperty(actor);
  return getLiveView(property.id, now);
}

/**
 * Everything the Analytics screen needs in one round trip: queries run in parallel against raw
 * events. Requires `analytics.read`; the property is always the actor's own organisation's.
 */
export async function loadAnalyticsReport(
  actor: Pick<Actor, "orgId" | "permissions">,
  input: AnalyticsReportInput,
) {
  return buildReport(await readableProperty(actor), input);
}

type Property = Awaited<ReturnType<typeof readableProperty>>;

function reportInputFor(property: Property, input: AnalyticsReportInput): ReportInput {
  return {
    propertyId: property.id,
    timezone: property.timezone,
    range: { from: input.from, to: input.to },
    filters: input.filters,
  };
}

async function buildReport(property: Property, input: AnalyticsReportInput) {
  const range = { from: input.from, to: input.to };
  const report = reportInputFor(property, input);
  const [summary, previous, series, sections, funnel, live, ...breakdowns] = await Promise.all([
    getSummary(report),
    getSummary({ ...report, range: previousRange(range) }),
    getTimeseries(report),
    getSectionReach(report),
    getFunnel(report),
    getLiveVisitors(property.id),
    ...BREAKDOWNS.map((dimension) => getBreakdown(report, dimension, 20)),
  ]);

  return {
    property: {
      name: property.name,
      timezone: property.timezone,
      trackingEnabled: property.trackingEnabled,
      retentionDays: property.retentionDays,
    },
    range,
    previousRange: previousRange(range),
    filters: input.filters,
    generatedAt: new Date().toISOString(),
    live,
    summary,
    previous,
    series,
    sections,
    funnel,
    breakdowns: Object.fromEntries(
      BREAKDOWNS.map((dimension, index) => [dimension, breakdowns[index] ?? []]),
    ) as Record<(typeof BREAKDOWNS)[number], Awaited<ReturnType<typeof getBreakdown>>>,
  };
}

export type AnalyticsReport = Awaited<ReturnType<typeof loadAnalyticsReport>>;

/** Most landing pages the PDF lists. */
const REPORT_LANDING_PAGES = 8;

/**
 * The PDF report's data: the screen's report for the same range and filters, plus landing
 * pages and when visits start. Requires `analytics.export`; every export is audited.
 */
export async function exportAnalyticsReport(actor: Actor, input: AnalyticsReportInput) {
  requireExport(actor);
  const property = await readableProperty(actor);
  const scoped = reportInputFor(property, input);
  const [report, landingPages, visitTimes] = await Promise.all([
    buildReport(property, input),
    getBreakdown(scoped, "landing_page", REPORT_LANDING_PAGES),
    getVisitTimes(scoped),
  ]);
  await auditExport(actor, "pdf", input);
  return { ...report, landingPages, visitTimes };
}

/** One row per day (per hour for a single day) of the screen's traffic chart. */
export async function exportAnalyticsCsv(actor: Actor, input: AnalyticsReportInput) {
  requireExport(actor);
  const property = await readableProperty(actor);
  const series = await getTimeseries(reportInputFor(property, input));
  const built = buildCsv(
    [
      series.interval === "hour" ? "hour" : "date",
      "visitors",
      "visits",
      "pageviews",
      "calls booked",
    ],
    series.points.map((point) => [
      series.interval === "hour"
        ? point.bucket.slice(0, 16).replace("T", " ")
        : point.bucket.slice(0, 10),
      String(point.visitors),
      String(point.visits),
      String(point.pageviews),
      String(point.conversions),
    ]),
  );
  await auditExport(actor, "csv", input);
  return { csv: built.csv, rows: built.count };
}

function requireExport(actor: Pick<Actor, "permissions">) {
  if (!actor.permissions.has("analytics.export"))
    throw new AppError("forbidden", "You don't have permission to export analytics.");
}

async function auditExport(actor: Actor, format: "csv" | "pdf", input: AnalyticsReportInput) {
  const range = `${input.from} to ${input.to}`;
  await getDb().transaction(async (tx) => {
    await writeAudit(tx, actor, {
      action: "analytics.export",
      targetType: "analytics",
      summary:
        format === "pdf"
          ? `Exported the website report for ${range} as a PDF.`
          : `Exported daily website figures for ${range}.`,
      diff: { after: { format, from: input.from, to: input.to, filters: input.filters } },
    });
  });
}
