import { queryOptions } from "@tanstack/react-query";

import { getBookingSlots } from "@/functions/book-page";

/** Open slots (UTC starts). `token` frees the visitor's own booking while rescheduling. */
export function slotsQuery(token?: string) {
  return queryOptions({
    queryKey: ["booking-slots", token ?? null] as const,
    queryFn: () => getBookingSlots({ data: token ? { token } : {} }),
    staleTime: 60_000,
    refetchOnWindowFocus: true,
  });
}

export const SLOTS_QUERY_ROOT = ["booking-slots"] as const;
