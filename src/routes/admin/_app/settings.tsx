import { createFileRoute } from "@tanstack/react-router";

import { RequirePermission } from "@/components/admin/kit/RequirePermission";
import { SettingsPage } from "@/components/admin/settings/SettingsPage";
import { settingsQuery } from "@/components/admin/settings/queries";

export const Route = createFileRoute("/admin/_app/settings")({
  loader: async ({ context }) => {
    await context.queryClient.ensureQueryData(settingsQuery()).catch(() => undefined);
  },
  staticData: { adminTitle: "Settings" },
  component: SettingsRoute,
});

function SettingsRoute() {
  const { session } = Route.useRouteContext();
  return (
    <RequirePermission session={session} permission="settings.read" area="settings">
      {() => <SettingsPage />}
    </RequirePermission>
  );
}
