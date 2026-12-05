import { createFileRoute } from "@tanstack/react-router";

import { RequirePermission } from "@/components/admin/kit/RequirePermission";
import { RolesPage } from "@/components/admin/roles/RolesPage";
import { catalogueQuery, rolesListQuery } from "@/components/admin/roles/queries";

export const Route = createFileRoute("/admin/_app/roles/")({
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(rolesListQuery()).catch(() => undefined),
      context.queryClient.ensureQueryData(catalogueQuery()).catch(() => undefined),
    ]);
  },
  staticData: { adminTitle: "Roles" },
  component: RolesRoute,
});

function RolesRoute() {
  const { session } = Route.useRouteContext();
  return (
    <RequirePermission session={session} permission="roles.read" area="roles">
      {(admin) => <RolesPage admin={admin} />}
    </RequirePermission>
  );
}
