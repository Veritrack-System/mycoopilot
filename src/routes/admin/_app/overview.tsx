import { createFileRoute } from "@tanstack/react-router";

import { RequirePermission } from "@/components/admin/kit/RequirePermission";
import { OverviewPage } from "@/components/admin/overview/OverviewPage";
import { overviewQuery } from "@/components/admin/overview/queries";

export const Route = createFileRoute("/admin/_app/overview")({
  loader: async ({ context }) => {
    await context.queryClient.ensureQueryData(overviewQuery()).catch(() => undefined);
  },
  staticData: { adminTitle: "Overview" },
  component: OverviewRoute,
});

function OverviewRoute() {
  const { session } = Route.useRouteContext();
  return (
    <RequirePermission session={session} permission="overview.read" area="the overview">
      {() => <OverviewPage />}
    </RequirePermission>
  );
}
