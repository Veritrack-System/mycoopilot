import { queryOptions } from "@tanstack/react-query";

import { getIntegrations } from "@/functions/integrations";

export function integrationsQuery() {
  return queryOptions({
    queryKey: ["admin", "integrations"],
    queryFn: () => getIntegrations(),
  });
}
