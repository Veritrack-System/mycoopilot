import { queryOptions } from "@tanstack/react-query";

import { getPublishedHome, getRevisionPreview } from "@/functions/content";

export const publishedHomeQuery = queryOptions({
  queryKey: ["content", "home", "published"],
  queryFn: () => getPublishedHome(),
  staleTime: 60_000,
});

export const revisionPreviewQuery = (revisionId: string) =>
  queryOptions({
    queryKey: ["content", "preview", revisionId],
    queryFn: () => getRevisionPreview({ data: { revisionId } }),
    staleTime: 0,
  });
