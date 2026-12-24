import { createFileRoute } from "@tanstack/react-router";

import { BookingsPage } from "@/components/admin/bookings/BookingsPage";
import { bookingsListQuery } from "@/components/admin/bookings/queries";
import { bookingsSearchSchema } from "@/components/admin/bookings/search";
import { RequirePermission } from "@/components/admin/kit/RequirePermission";

export const Route = createFileRoute("/admin/_app/bookings/")({
  validateSearch: (search) => bookingsSearchSchema.parse(search),
  loaderDeps: ({ search }) => search,
  loader: async ({ context, deps }) => {
    // The calendar fetches its own visible range once it knows it.
    if (deps.view === "calendar") return;
    await context.queryClient.ensureQueryData(bookingsListQuery(deps)).catch(() => undefined);
  },
  staticData: { adminTitle: "Bookings" },
  component: BookingsRoute,
});

function BookingsRoute() {
  const { session } = Route.useRouteContext();
  const search = Route.useSearch();
  return (
    <RequirePermission session={session} permission="bookings.read" area="bookings">
      {(admin) => <BookingsPage search={search} canExport={admin.permissions.includes("bookings.export")} />}
    </RequirePermission>
  );
}
