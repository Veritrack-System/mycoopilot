import { Outlet, useLocation, useMatches } from "@tanstack/react-router";

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
} from "@/components/ui/breadcrumb";
import { Separator } from "@/components/ui/separator";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import type { AdminUser } from "@/functions/admin-context";
import { AppSidebar } from "./AppSidebar";
import { BackLink } from "./BackLink";
import { CommandPalette } from "./CommandPalette";

export function AdminShell({ admin }: { admin: AdminUser }) {
  const title = useMatches({
    select: (matches) =>
      [...matches].reverse().find((match) => match.staticData.adminTitle)?.staticData.adminTitle,
  });
  const pathname = useLocation({ select: (location) => location.pathname });
  const back = backTarget(pathname);
  return (
    <SidebarProvider>
      <AppSidebar admin={admin} />
      <SidebarInset className="min-w-0">
        <header className="sticky top-0 z-20 flex h-12 shrink-0 items-center gap-2 border-b bg-background px-4">
          <SidebarTrigger className="-ml-1" />
          <Separator orientation="vertical" className="my-auto h-4" />
          {back ? <BackLink to={back} compact /> : null}
          <Breadcrumb>
            <BreadcrumbList>
              <BreadcrumbItem>
                <BreadcrumbPage>{title ?? "Workspace"}</BreadcrumbPage>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>
          <CommandPalette admin={admin} />
        </header>
        <div className="flex min-w-0 flex-1 flex-col gap-6 p-4 md:p-6">
          <Outlet />
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}

/**
 * A back link only on detail pages (one booking, one role…), pointing at their list.
 * Top-level pages are reached from the sidebar, so a "Go back" there only confuses.
 * Part 2 adds its detail routes here.
 */
function backTarget(pathname: string): "/admin/bookings" | "/admin/roles" | "/admin/contacts" | null {
  if (/^\/admin\/bookings\/[^/]+$/.test(pathname)) return "/admin/bookings";
  if (/^\/admin\/roles\/[^/]+$/.test(pathname)) return "/admin/roles";
  if (/^\/admin\/contacts\/[^/]+$/.test(pathname)) return "/admin/contacts";
  return null;
}
