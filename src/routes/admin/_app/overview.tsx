import { createFileRoute } from "@tanstack/react-router";

import { OverviewPage } from "@/components/admin/overview/OverviewPage";
import { overviewQuery } from "@/components/admin/overview/queries";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";

export const Route = createFileRoute("/admin/_app/overview")({
  loader: async ({ context }) => {
    await context.queryClient.ensureQueryData(overviewQuery()).catch(() => undefined);
  },
  staticData: { adminTitle: "Overview" },
  component: OverviewRoute,
});

function OverviewRoute() {
  const { session } = Route.useRouteContext();
  if (session.status !== "ok" || !session.admin.permissions.includes("overview.read")) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>You don't have access to the overview</EmptyTitle>
          <EmptyDescription>Ask the owner to grant overview.read if you need this screen.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }
  return <OverviewPage />;
}
