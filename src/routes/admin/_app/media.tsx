import { createFileRoute } from "@tanstack/react-router";

import { RequirePermission } from "@/components/admin/kit/RequirePermission";
import { MediaPage } from "@/components/admin/media/MediaPage";
import { mediaListQuery, mediaStatusQuery } from "@/components/admin/media/queries";

export const Route = createFileRoute("/admin/_app/media")({
  staticData: { adminTitle: "Media" },
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.ensureQueryData(mediaListQuery).catch(() => undefined),
      context.queryClient.ensureQueryData(mediaStatusQuery).catch(() => undefined),
    ]);
  },
  component: MediaRoute,
});

function MediaRoute() {
  const { session } = Route.useRouteContext();
  return (
    <RequirePermission session={session} permission="media.read" area="media">
      {(admin) => <MediaPage admin={admin} />}
    </RequirePermission>
  );
}
