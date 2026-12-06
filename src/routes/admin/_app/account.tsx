import { createFileRoute } from "@tanstack/react-router";

import { AccountPage } from "@/components/admin/account/AccountPage";
import { profileQuery } from "@/components/admin/account/queries";

export const Route = createFileRoute("/admin/_app/account")({
  loader: async ({ context }) => {
    await context.queryClient.ensureQueryData(profileQuery()).catch(() => undefined);
  },
  staticData: { adminTitle: "Account" },
  component: AccountPage,
});
