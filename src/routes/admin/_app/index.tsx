import { createFileRoute, redirect } from "@tanstack/react-router";

import { ADMIN_NAV } from "@/components/admin/nav";

export const Route = createFileRoute("/admin/_app/")({
  beforeLoad: ({ context }) => {
    const { session } = context;
    const first =
      session.status === "ok"
        ? ADMIN_NAV.find((item) => session.admin.permissions.includes(item.permission))
        : undefined;
    throw redirect({ to: first?.to ?? "/admin/analytics", replace: true });
  },
});
