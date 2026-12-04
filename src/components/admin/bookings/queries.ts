import { queryOptions } from "@tanstack/react-query";

import { getBooking, getRescheduleSlots, listBookings } from "@/functions/bookings";
import { bookingsInput, type BookingsSearch } from "./search";

export function bookingsListQuery(search: BookingsSearch) {
  const input = bookingsInput(search);
  return queryOptions({
    queryKey: ["admin", "bookings", input],
    queryFn: () => listBookings({ data: input }),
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
