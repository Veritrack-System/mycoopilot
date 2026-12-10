import { createFileRoute } from "@tanstack/react-router";

import { RequirePermission } from "@/components/admin/kit/RequirePermission";
import { RoleEditor } from "@/components/admin/roles/RoleEditor";
import { catalogueQuery, roleQuery } from "@/components/admin/roles/queries";

export const Route = createFileRoute("/admin/_app/roles/$roleId")({
  loader: async ({ context, params }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(roleQuery(params.roleId)).catch(() => undefined),
      context.queryClient.ensureQueryData(catalogueQuery()).catch(() => undefined),
    ]);
  },
  staticData: { adminTitle: "Role details" },
  component: RoleRoute,
});

function RoleRoute() {
  const { session } = Route.useRouteContext();
  const { roleId } = Route.useParams();
  return (
    <RequirePermission session={session} permission="roles.read" area="roles">
      {() => <RoleEditor roleId={roleId} />}
    </RequirePermission>
  );
}
