import { queryOptions } from "@tanstack/react-query";

import { getSettings } from "@/functions/settings";

export function settingsQuery() {
  return queryOptions({
    queryKey: ["admin", "settings"],
    queryFn: () => getSettings(),
  });
}
