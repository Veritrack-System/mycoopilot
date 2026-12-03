import { queryOptions } from "@tanstack/react-query";

import { listMediaAssets, mediaStatus } from "@/functions/media";

export const mediaListQuery = queryOptions({
  queryKey: ["admin", "media"],
  queryFn: () => listMediaAssets(),
  staleTime: 10_000,
});

export const mediaStatusQuery = queryOptions({
  queryKey: ["admin", "media", "status"],
  queryFn: () => mediaStatus(),
  staleTime: 60_000,
});
