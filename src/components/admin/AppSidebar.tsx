import { useQueryClient } from "@tanstack/react-query";
import { Link, useMatchRoute, useNavigate } from "@tanstack/react-router";
import { ChevronsUpDownIcon, LogOutIcon, MoonIcon, SunIcon } from "lucide-react";
import { useState } from "react";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import type { AdminUser } from "@/functions/admin-context";
import { authClient } from "@/lib/auth-client";
import { ADMIN_NAV, NAV_GROUPS } from "./nav";
import { isDarkTheme, setDarkTheme } from "./theme";

export function AppSidebar({ admin }: { admin: AdminUser }) {
  const matchRoute = useMatchRoute();
  const { setOpenMobile } = useSidebar();
  const items = ADMIN_NAV.filter((item) => admin.permissions.includes(item.permission));
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild>
              <Link to="/admin">
                <img src="/brand/coopilot-mark-blue.svg" alt="" className="size-8" />
                <span className="truncate font-semibold tracking-tight">COOPilot</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent>
        {items.some((item) => item.group === null) ? (
          <SidebarGroup>
            <SidebarMenu>
              {items
                .filter((item) => item.group === null)
                .map((item) => {
                  const active = Boolean(matchRoute({ to: item.to, fuzzy: true }));
                  return (
                    <SidebarMenuItem key={item.to}>
                      <SidebarMenuButton asChild isActive={active} tooltip={item.label}>
                        <Link to={item.to} aria-current={active ? "page" : undefined} onClick={() => setOpenMobile(false)}>
                          <item.icon aria-hidden="true" />
                          <span>{item.label}</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
            </SidebarMenu>
          </SidebarGroup>
        ) : null}
        {NAV_GROUPS.map((group) => {
          const grouped = items.filter((item) => item.group === group);
          if (grouped.length === 0) return null;
          return (
            <SidebarGroup key={group}>
              <SidebarGroupLabel>{group}</SidebarGroupLabel>
              <SidebarMenu>
                {grouped.map((item) => {
                  const active = Boolean(matchRoute({ to: item.to, fuzzy: true }));
                  return (
                    <SidebarMenuItem key={item.to}>
                      <SidebarMenuButton asChild isActive={active} tooltip={item.label}>
                        <Link to={item.to} aria-current={active ? "page" : undefined} onClick={() => setOpenMobile(false)}>
                          <item.icon aria-hidden="true" />
                          <span>{item.label}</span>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroup>
          );
        })}
      </SidebarContent>
      <SidebarFooter>
        <UserMenu admin={admin} />
      </SidebarFooter>
    </Sidebar>
  );
}

function UserMenu({ admin }: { admin: AdminUser }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [dark, setDark] = useState(() => (typeof document === "undefined" ? false : isDarkTheme()));
  const initials = (admin.name || admin.email)
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");

  async function signOut() {
    await authClient.signOut();
    queryClient.clear();
    await navigate({ to: "/admin/sign-in" });
  }

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton size="lg">
              <Avatar className="size-8">
                <AvatarFallback>{initials}</AvatarFallback>
              </Avatar>
              <span className="flex min-w-0 flex-col text-left">
                <span className="truncate text-sm font-medium">{admin.name || admin.email}</span>
                <span className="truncate text-xs text-muted-foreground">{admin.isOwner ? "Owner" : admin.email}</span>
              </span>
              <ChevronsUpDownIcon className="ml-auto" aria-hidden="true" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" className="w-56">
            <DropdownMenuLabel className="truncate">{admin.email}</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onSelect={() => {
                setDarkTheme(!dark);
                setDark(!dark);
              }}
            >
              {dark ? <SunIcon aria-hidden="true" /> : <MoonIcon aria-hidden="true" />}
              {dark ? "Light theme" : "Dark theme"}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => void signOut()}>
              <LogOutIcon aria-hidden="true" />
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
