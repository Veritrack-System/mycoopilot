import { createServerFn } from "@tanstack/react-start";

import { analyticsReportInput } from "@/lib/analytics/report-input";
import { requireActor } from "./middleware";

/** The Analytics screen's data. Signed-in members with `analytics.read` only. */
export const getAnalyticsReport = createServerFn({ method: "GET" })
  .middleware([requireActor])
  .validator((input: unknown) => analyticsReportInput.parse(input))
  .handler(async ({ context, data }) => {
    const { loadAnalyticsReport } = await import("@/server/modules/analytics/report");
    return loadAnalyticsReport(context.actor, data);
  });

export type AnalyticsReport = Awaited<ReturnType<typeof getAnalyticsReport>>;
export type BreakdownRow = AnalyticsReport["breakdowns"]["source"][number];

/** The Live view dialog's data, polled while it is open. `analytics.read` only. */
export const getLiveView = createServerFn({ method: "GET" })
  .middleware([requireActor])
  .handler(async ({ context }) => {
    const { loadLiveView } = await import("@/server/modules/analytics/report");
    return loadLiveView(context.actor);
  });

export type LiveView = Awaited<ReturnType<typeof getLiveView>>;

/** The branded PDF report's data for the screen's range and filters. `analytics.export` only. */
export const exportAnalyticsReport = createServerFn({ method: "GET" })
  .middleware([requireActor])
  .validator((input: unknown) => analyticsReportInput.parse(input))
  .handler(async ({ context, data }) => {
    const { exportAnalyticsReport: load } = await import("@/server/modules/analytics/report");
    return load(context.actor, data);
  });

export type AnalyticsExport = Awaited<ReturnType<typeof exportAnalyticsReport>>;

/** Daily figures as CSV for the screen's range and filters. `analytics.export` only. */
export const exportAnalyticsCsv = createServerFn({ method: "GET" })
  .middleware([requireActor])
  .validator((input: unknown) => analyticsReportInput.parse(input))
  .handler(async ({ context, data }) => {
    const { exportAnalyticsCsv: build } = await import("@/server/modules/analytics/report");
    return build(context.actor, data);
  });
