import { createFileRoute } from "@tanstack/react-router";

import { AvailabilityPage } from "@/components/admin/availability/AvailabilityPage";
import { availabilityQuery } from "@/components/admin/availability/queries";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";

export const Route = createFileRoute("/admin/_app/availability")({
  loader: async ({ context }) => {
    await context.queryClient.ensureQueryData(availabilityQuery()).catch(() => undefined);
  },
  staticData: { adminTitle: "Availability" },
  component: AvailabilityRoute,
});

function AvailabilityRoute() {
  const { session } = Route.useRouteContext();
  if (session.status !== "ok" || !session.admin.permissions.includes("availability.manage")) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>You don't have access to availability</EmptyTitle>
          <EmptyDescription>Ask the owner to grant availability.manage if you need these hours.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }
  return <AvailabilityPage />;
}
