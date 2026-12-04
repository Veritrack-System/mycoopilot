import { createFileRoute } from "@tanstack/react-router";

import { BookingsPage } from "@/components/admin/bookings/BookingsPage";
import { bookingsListQuery } from "@/components/admin/bookings/queries";
import { bookingsSearchSchema } from "@/components/admin/bookings/search";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";

export const Route = createFileRoute("/admin/_app/bookings/")({
  validateSearch: (search) => bookingsSearchSchema.parse(search),
  loaderDeps: ({ search }) => search,
  loader: async ({ context, deps }) => {
    await context.queryClient.ensureQueryData(bookingsListQuery(deps)).catch(() => undefined);
  },
  staticData: { adminTitle: "Bookings" },
  component: BookingsRoute,
});

function BookingsRoute() {
  const { session } = Route.useRouteContext();
  const search = Route.useSearch();
  if (session.status !== "ok" || !session.admin.permissions.includes("bookings.read")) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>You don't have access to bookings</EmptyTitle>
          <EmptyDescription>Ask the owner to grant bookings.read if you need this list.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }
  return <BookingsPage search={search} />;
}
