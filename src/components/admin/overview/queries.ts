import { queryOptions } from "@tanstack/react-query";

import { getOverview } from "@/functions/overview";

export function overviewQuery() {
  return queryOptions({
    queryKey: ["admin", "overview"],
    queryFn: () => getOverview(),
  });
}
