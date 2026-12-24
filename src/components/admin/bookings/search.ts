import { z } from "zod";

import { STATUS_OPTIONS } from "./status";

const statuses = STATUS_OPTIONS.map((option) => option.value) as [
  (typeof STATUS_OPTIONS)[number]["value"],
  ...(typeof STATUS_OPTIONS)[number]["value"][],
];
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const bookingsSearchSchema = z.object({
  q: z.string().max(100).optional().catch(undefined),
  status: z.enum(statuses).optional().catch(undefined),
  from: day.optional().catch(undefined),
  to: day.optional().catch(undefined),
  sort: z.enum(["start_asc", "start_desc"]).catch("start_asc"),
  page: z.coerce.number().int().min(1).catch(1),
  /** List is the default and keeps the address clean; only the calendar is written. */
  view: z.enum(["calendar"]).optional().catch(undefined),
});

export type BookingsSearch = z.infer<typeof bookingsSearchSchema>;

export function bookingsInput(search: BookingsSearch) {
  return {
    ...(search.q ? { q: search.q } : {}),
    ...(search.status ? { status: [search.status] } : {}),
    ...(search.from ? { from: search.from } : {}),
    ...(search.to ? { to: search.to } : {}),
    sort: search.sort,
    page: search.page,
    pageSize: 25 as const,
  };
}

export function hasBookingFilters(search: BookingsSearch) {
  return Boolean(search.q || search.status || search.from || search.to);
}
