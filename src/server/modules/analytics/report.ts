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
  const property = await readableProperty(actor);

  const range = { from: input.from, to: input.to };
  const report: ReportInput = {
    propertyId: property.id,
    timezone: property.timezone,
    range,
    filters: input.filters,
  };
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
