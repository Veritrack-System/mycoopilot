import { queryOptions } from "@tanstack/react-query";

import { getContentEditor } from "@/functions/content";

export const contentEditorQuery = queryOptions({
  queryKey: ["admin", "content", "editor"],
  queryFn: () => getContentEditor(),
  staleTime: 10_000,
});
