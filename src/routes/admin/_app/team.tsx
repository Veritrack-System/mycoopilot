import { createFileRoute } from "@tanstack/react-router";

import { RequirePermission } from "@/components/admin/kit/RequirePermission";
import { invitationsQuery, membersQuery } from "@/components/admin/team/queries";
import { teamSearchSchema } from "@/components/admin/team/search";
import { TeamPage } from "@/components/admin/team/TeamPage";

export const Route = createFileRoute("/admin/_app/team")({
  validateSearch: (search) => teamSearchSchema.parse(search),
  loaderDeps: ({ search }) => search,
  loader: async ({ context, deps }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(membersQuery(deps)).catch(() => undefined),
      context.queryClient.ensureQueryData(invitationsQuery(deps)).catch(() => undefined),
    ]);
  },
  staticData: { adminTitle: "Team" },
  component: TeamRoute,
});

function TeamRoute() {
  const { session } = Route.useRouteContext();
  const search = Route.useSearch();
  return (
    <RequirePermission session={session} permission="team.read" area="the team">
      {(admin) => <TeamPage search={search} admin={admin} />}
    </RequirePermission>
  );
}
