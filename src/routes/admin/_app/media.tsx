import { createFileRoute } from "@tanstack/react-router";

import { MediaPage } from "@/components/admin/media/MediaPage";
import { mediaListQuery, mediaStatusQuery } from "@/components/admin/media/queries";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";

export const Route = createFileRoute("/admin/_app/media")({
  staticData: { adminTitle: "Media" },
  // Awaited so the server and the browser draw the same page (and the first screen has the images).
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
  if (session.status !== "ok" || !session.admin.permissions.includes("media.read")) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>You don't have access to media</EmptyTitle>
          <EmptyDescription>Ask the owner to grant media.read if you need the library.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }
  return <MediaPage admin={session.admin} />;
}
