import { keepPreviousData, queryOptions } from "@tanstack/react-query";

import { getAnalyticsReport } from "@/functions/analytics";
import type { AnalyticsReportInput } from "@/lib/analytics/report-input";

export function analyticsReportQuery(input: AnalyticsReportInput) {
  return queryOptions({
    queryKey: ["admin", "analytics", input],
    queryFn: () => getAnalyticsReport({ data: input }),
    staleTime: 30_000,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
    placeholderData: keepPreviousData,
  });
}
