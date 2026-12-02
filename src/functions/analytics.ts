import { createServerFn } from "@tanstack/react-start";

export type { AnalyticsReport } from "@/server/modules/analytics/report";
export type { BreakdownRow } from "@/server/modules/analytics/metrics";

import { analyticsReportInput } from "@/lib/analytics/report-input";
import { requireActor } from "@/server/auth/middleware";

/** The Analytics screen's data. Signed-in members with `analytics.read` only. */
export const getAnalyticsReport = createServerFn({ method: "GET" })
  .middleware([requireActor])
  .inputValidator((input: unknown) => analyticsReportInput.parse(input))
  .handler(async ({ context, data }) => {
    const { loadAnalyticsReport } = await import("@/server/modules/analytics/report");
    return loadAnalyticsReport(context.actor, data);
  });
