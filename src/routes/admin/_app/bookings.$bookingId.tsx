import { createFileRoute } from "@tanstack/react-router";

import { BookingDetail } from "@/components/admin/bookings/BookingDetail";
import { bookingDetailQuery } from "@/components/admin/bookings/queries";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";

export const Route = createFileRoute("/admin/_app/bookings/$bookingId")({
  loader: async ({ context, params }) => {
    await context.queryClient.ensureQueryData(bookingDetailQuery(params.bookingId)).catch(() => undefined);
  },
  staticData: { adminTitle: "Booking" },
  component: BookingDetailRoute,
});

function BookingDetailRoute() {
  const { session } = Route.useRouteContext();
  const { bookingId } = Route.useParams();
  if (session.status !== "ok" || !session.admin.permissions.includes("bookings.read")) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>You don't have access to bookings</EmptyTitle>
          <EmptyDescription>Ask the owner to grant bookings.read if you need this booking.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }
  return <BookingDetail id={bookingId} />;
}
