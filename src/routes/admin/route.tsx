import { createFileRoute, Outlet } from "@tanstack/react-router";
import { useLayoutEffect } from "react";

import { lockAdminTheme, THEME_BOOT_SCRIPT } from "@/components/admin/theme";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import adminCss from "../../admin.css?url";

export const Route = createFileRoute("/admin")({
  staticData: { importedDocument: { html: { "data-app": "admin" } } },
  head: () => ({
    meta: [{ title: "COOPilot admin" }, { name: "robots", content: "noindex, nofollow" }],
    links: [{ rel: "stylesheet", href: adminCss }],
    scripts: [{ children: THEME_BOOT_SCRIPT }],
  }),
  component: AdminRoot,
});

function AdminRoot() {
  useLayoutEffect(() => lockAdminTheme(), []);
  return (
    <TooltipProvider>
      <Outlet />
      <Toaster position="bottom-right" />
    </TooltipProvider>
  );
}
