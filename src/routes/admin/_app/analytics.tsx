import { createFileRoute } from "@tanstack/react-router";

import { AnalyticsNoPermission, AnalyticsPage } from "@/components/admin/analytics/AnalyticsPage";
import { analyticsReportQuery } from "@/components/admin/analytics/queries";
import { analyticsSearchSchema, reportInputFromSearch } from "@/components/admin/analytics/search";

export const Route = createFileRoute("/admin/_app/analytics")({
  validateSearch: (search) => analyticsSearchSchema.parse(search),
  loaderDeps: ({ search }) => search,
  loader: ({ context, deps }) => {
    void context.queryClient.prefetchQuery(analyticsReportQuery(reportInputFromSearch(deps)));
  },
  staticData: { adminTitle: "Analytics" },
  component: AnalyticsRoute,
});

function AnalyticsRoute() {
  const { session } = Route.useRouteContext();
  const search = Route.useSearch();
  if (session.status !== "ok" || !session.admin.permissions.includes("analytics.read")) {
    return <AnalyticsNoPermission />;
  }
  return <AnalyticsPage search={search} input={reportInputFromSearch(search)} />;
}
