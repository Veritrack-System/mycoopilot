import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { IntegrationsPage } from "@/components/admin/integrations/IntegrationsPage";
import { integrationsQuery } from "@/components/admin/integrations/queries";
import { RequirePermission } from "@/components/admin/kit/RequirePermission";

const searchSchema = z.object({
  google: z.enum(["connected", "error"]).optional().catch(undefined),
  reason: z.enum(["setup", "denied", "state", "scopes", "token", "missing"]).optional().catch(undefined),
});

export const Route = createFileRoute("/admin/_app/integrations")({
  validateSearch: (search) => searchSchema.parse(search),
  loader: async ({ context }) => {
    await context.queryClient.ensureQueryData(integrationsQuery()).catch(() => undefined);
  },
  staticData: { adminTitle: "Integrations" },
  component: IntegrationsRoute,
});

function IntegrationsRoute() {
  const { session } = Route.useRouteContext();
  const search = Route.useSearch();
  return (
    <RequirePermission session={session} permission="integrations.read" area="integrations">
      {() => <IntegrationsPage google={search.google} reason={search.reason} />}
    </RequirePermission>
  );
}
