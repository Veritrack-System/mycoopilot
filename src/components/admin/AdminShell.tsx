import { Outlet, useMatches } from "@tanstack/react-router";

import { Breadcrumb, BreadcrumbItem, BreadcrumbList, BreadcrumbPage } from "@/components/ui/breadcrumb";
import { Separator } from "@/components/ui/separator";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import type { AdminUser } from "@/functions/admin-context";
import { AppSidebar } from "./AppSidebar";

export function AdminShell({ admin }: { admin: AdminUser }) {
  const title = useMatches({
    select: (matches) => [...matches].reverse().find((match) => match.staticData.adminTitle)?.staticData.adminTitle,
  });
  return (
    <SidebarProvider>
      <AppSidebar admin={admin} />
      <SidebarInset className="min-w-0">
        <header className="flex h-12 shrink-0 items-center gap-2 border-b px-4">
          <SidebarTrigger className="-ml-1" />
          <Separator orientation="vertical" className="my-auto h-4" />
          <Breadcrumb>
            <BreadcrumbList>
              <BreadcrumbItem>
                <BreadcrumbPage>{title ?? "Workspace"}</BreadcrumbPage>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>
        </header>
        <div className="flex min-w-0 flex-1 flex-col gap-6 p-4 md:p-6">
          <Outlet />
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
