import { createFileRoute, redirect } from "@tanstack/react-router";

import { AdminShell } from "@/components/admin/AdminShell";
import { NoAccess } from "@/components/admin/NoAccess";
import { adminSessionQuery } from "@/functions/admin-context";

export const Route = createFileRoute("/admin/_app")({
  beforeLoad: async ({ context, location }) => {
    const session = await context.queryClient.ensureQueryData(adminSessionQuery);
    if (session.status === "signed-out") {
      throw redirect({
        to: "/admin/sign-in",
        search: { next: location.href.startsWith("/admin") ? location.href : "/admin" },
      });
    }
    return { session };
  },
  component: AdminApp,
});

function AdminApp() {
  const { session } = Route.useRouteContext();
  if (session.status !== "ok") return <NoAccess email={session.status === "no-access" ? session.email : ""} />;
  return <AdminShell admin={session.admin} />;
}
