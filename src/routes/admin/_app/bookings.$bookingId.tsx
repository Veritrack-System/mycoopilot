import { createFileRoute } from "@tanstack/react-router";

import { BookingDetail } from "@/components/admin/bookings/BookingDetail";
import { bookingDetailQuery } from "@/components/admin/bookings/queries";
import { RequirePermission } from "@/components/admin/kit/RequirePermission";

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
  return (
    <RequirePermission session={session} permission="bookings.read" area="bookings">
      {() => <BookingDetail id={bookingId} />}
    </RequirePermission>
  );
}
