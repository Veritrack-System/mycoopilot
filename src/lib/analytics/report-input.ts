import { z } from "zod";

/** Report dimensions a visit can be broken down or filtered by. Shared by the screen and the server. */
export const DIMENSIONS = [
  "source",
  "channel",
  "campaign",
  "landing_page",
  "country",
  "region",
  "city",
  "device",
  "browser",
  "os",
] as const;
export type Dimension = (typeof DIMENSIONS)[number];
export type ReportFilters = Partial<Record<Dimension, string | undefined>>;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD.");
const filterValue = z.string().min(1).max(120).optional();

export const analyticsReportInput = z
  .object({
    from: isoDate,
    to: isoDate,
    filters: z
      .object(
        Object.fromEntries(DIMENSIONS.map((key) => [key, filterValue])) as Record<
          Dimension,
          typeof filterValue
        >,
      )
      .partial()
      .default({}),
  })
  .refine((value) => value.from <= value.to, {
    message: "The start date must be before the end date.",
  })
  .refine((value) => (Date.parse(value.to) - Date.parse(value.from)) / 86_400_000 <= 366, {
    message: "Choose a range of a year or less.",
  });
export type AnalyticsReportInput = z.infer<typeof analyticsReportInput>;
