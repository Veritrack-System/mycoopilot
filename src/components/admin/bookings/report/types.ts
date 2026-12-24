import type { exportBookingsReport } from "@/functions/bookings";

export type ReportData = Awaited<ReturnType<typeof exportBookingsReport>>;

/** What the report covers, in words for its header. */
export type ReportScope = { range: string; filters: string[] };
