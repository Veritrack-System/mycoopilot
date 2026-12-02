import { z } from "zod";

import { RANGE_PRESETS, resolveRange, todayIn, type DateRange } from "@/lib/analytics/ranges";
import { DIMENSIONS, type Dimension, type ReportFilters } from "@/lib/analytics/report-input";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const filterParam = z.string().min(1).max(120).optional().catch(undefined);

export const analyticsSearchSchema = z.object({
  range: z.enum(RANGE_PRESETS).optional().catch(undefined),
  from: isoDate.optional().catch(undefined),
  to: isoDate.optional().catch(undefined),
  ...(Object.fromEntries(DIMENSIONS.map((dimension) => [dimension, filterParam])) as Record<Dimension, typeof filterParam>),
});
export type AnalyticsSearch = z.infer<typeof analyticsSearchSchema>;

/** URL → report input. Absent range means "Last 30 days". */
export function reportInputFromSearch(search: AnalyticsSearch) {
  const preset = search.range ?? "30d";
  const custom: Partial<DateRange> = {
    ...(search.from ? { from: search.from } : {}),
    ...(search.to ? { to: search.to } : {}),
  };
  const range = resolveRange(preset, todayIn(), custom);
  const filters: ReportFilters = {};
  for (const dimension of DIMENSIONS) {
    const value = search[dimension];
    if (value) filters[dimension] = value;
  }
  return { ...range, filters };
}
