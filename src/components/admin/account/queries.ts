import { queryOptions } from "@tanstack/react-query";

import { getProfile } from "@/functions/profile";

export function profileQuery() {
  return queryOptions({
    queryKey: ["admin", "profile"],
    queryFn: () => getProfile(),
  });
}
