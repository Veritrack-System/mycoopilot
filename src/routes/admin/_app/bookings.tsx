import { createFileRoute, Outlet } from "@tanstack/react-router";

export const Route = createFileRoute("/admin/_app/bookings")({
  component: BookingsLayout,
});

function BookingsLayout() {
  return <Outlet />;
}
