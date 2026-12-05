import { createFileRoute } from "@tanstack/react-router";

import { AuditPage } from "@/components/admin/audit/AuditPage";
import { auditQuery } from "@/components/admin/audit/queries";
import { auditSearchSchema } from "@/components/admin/audit/search";
import { RequirePermission } from "@/components/admin/kit/RequirePermission";

export const Route = createFileRoute("/admin/_app/audit")({
  validateSearch: (search) => auditSearchSchema.parse(search),
  loaderDeps: ({ search }) => search,
  loader: async ({ context, deps }) => {
    await context.queryClient.ensureQueryData(auditQuery(deps)).catch(() => undefined);
  },
  staticData: { adminTitle: "Audit log" },
  component: AuditRoute,
});

function AuditRoute() {
  const { session } = Route.useRouteContext();
  const search = Route.useSearch();
  return (
    <RequirePermission session={session} permission="audit.read" area="the audit log">
      {() => <AuditPage search={search} />}
    </RequirePermission>
  );
}
