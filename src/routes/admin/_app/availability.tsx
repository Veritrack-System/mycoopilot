import { createFileRoute } from "@tanstack/react-router";

import { AvailabilityPage } from "@/components/admin/availability/AvailabilityPage";
import { availabilityQuery } from "@/components/admin/availability/queries";
import { RequirePermission } from "@/components/admin/kit/RequirePermission";

export const Route = createFileRoute("/admin/_app/availability")({
  loader: async ({ context }) => {
    await context.queryClient.ensureQueryData(availabilityQuery()).catch(() => undefined);
  },
  staticData: { adminTitle: "Availability" },
  component: AvailabilityRoute,
});

function AvailabilityRoute() {
  const { session } = Route.useRouteContext();
  return (
    <RequirePermission session={session} permission="availability.manage" area="availability">
      {() => <AvailabilityPage />}
    </RequirePermission>
  );
}
