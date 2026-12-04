import { queryOptions } from "@tanstack/react-query";

import { getAvailabilityConfig, previewSlots } from "@/functions/availability";

export function availabilityQuery() {
  return queryOptions({
    queryKey: ["admin", "availability"],
    queryFn: () => getAvailabilityConfig(),
  });
}

export function previewQuery(from: string, to: string) {
  return queryOptions({
    queryKey: ["admin", "availability", "preview", from, to],
    queryFn: () => previewSlots({ data: { from, to } }),
  });
}
