import { queryOptions } from "@tanstack/react-query";

import { getLiveView } from "@/functions/analytics";

export const LIVE_REFRESH_MS = 15_000;

/** Polled only while the dialog is open and the tab is visible. */
export function liveViewQuery() {
  return queryOptions({
    queryKey: ["admin", "analytics", "live"],
    queryFn: () => getLiveView(),
    staleTime: LIVE_REFRESH_MS - 1_000,
    refetchInterval: LIVE_REFRESH_MS,
    refetchIntervalInBackground: false,
  });
}
