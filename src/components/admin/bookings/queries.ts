import { keepPreviousData, queryOptions } from "@tanstack/react-query";

import { getBooking, getRescheduleSlots, listBookingCalendar, listBookings } from "@/functions/bookings";
import { bookingsInput, type BookingsSearch } from "./search";

export function bookingsListQuery(search: BookingsSearch) {
  const input = bookingsInput(search);
  return queryOptions({
    queryKey: ["admin", "bookings", input],
    queryFn: () => listBookings({ data: input }),
    // Keep showing the current page while the next filter or page loads (no skeleton flash).
    placeholderData: keepPreviousData,
  });
}

export function bookingDetailQuery(id: string) {
  return queryOptions({
    queryKey: ["admin", "bookings", "detail", id],
    queryFn: () => getBooking({ data: { id } }),
  });
}

export function rescheduleSlotsQuery(id: string, from: string, to: string) {
  return queryOptions({
    queryKey: ["admin", "bookings", "slots", id, from, to],
    queryFn: () => getRescheduleSlots({ data: { id, from, to } }),
  });
}

/** Calls starting in a host-zone day range, with the list's search and status filter. */
export function bookingCalendarQuery(range: { from: string; to: string }, search: Pick<BookingsSearch, "q" | "status">) {
  const input = {
    from: range.from,
    to: range.to,
    ...(search.q ? { q: search.q } : {}),
    ...(search.status ? { status: [search.status] } : {}),
  };
  return queryOptions({
    queryKey: ["admin", "bookings", "calendar", input],
    queryFn: () => listBookingCalendar({ data: input }),
    // Keep the last month on screen (dimmed) while the next one loads.
    placeholderData: keepPreviousData,
  });
}
