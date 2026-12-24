import { createFileRoute } from "@tanstack/react-router";

import { AnalyticsPage } from "@/components/admin/analytics/AnalyticsPage";
import { analyticsReportQuery } from "@/components/admin/analytics/queries";
import { analyticsSearchSchema, reportInputFromSearch } from "@/components/admin/analytics/search";
import { RequirePermission } from "@/components/admin/kit/RequirePermission";

export const Route = createFileRoute("/admin/_app/analytics")({
  validateSearch: (search) => analyticsSearchSchema.parse(search),
  loaderDeps: ({ search }) => search,
  loader: async ({ context, deps }) => {
    await context.queryClient.ensureQueryData(analyticsReportQuery(reportInputFromSearch(deps))).catch(() => undefined);
  },
  staticData: { adminTitle: "Analytics" },
  component: AnalyticsRoute,
});

function AnalyticsRoute() {
  const { session } = Route.useRouteContext();
  const search = Route.useSearch();
  return (
    <RequirePermission session={session} permission="analytics.read" area="analytics">
      {(admin) => (
        <AnalyticsPage
          search={search}
          input={reportInputFromSearch(search)}
          canExport={admin.permissions.includes("analytics.export")}
        />
      )}
    </RequirePermission>
  );
}
