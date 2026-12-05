import { createFileRoute, Outlet } from "@tanstack/react-router";

export const Route = createFileRoute("/admin/_app/roles")({
  component: () => <Outlet />,
});
