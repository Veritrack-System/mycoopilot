import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useMatchRoute, useNavigate, useRouterState } from "@tanstack/react-router";
import { BellIcon, ChevronsUpDownIcon, LogOutIcon, MonitorIcon, MoonIcon, SunIcon, UserRoundIcon } from "lucide-react";
import { useEffect } from "react";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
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
import { adminSessionQuery, type AdminUser } from "@/functions/admin-context";
import { authClient } from "@/lib/auth-client";
import { ADMIN_NAV, NAV_GROUPS } from "./nav";
import { setAdminTheme, useAdminTheme, type AdminTheme } from "./theme";

export function AppSidebar({ admin }: { admin: AdminUser }) {
  const matchRoute = useMatchRoute();
  const { setOpenMobile } = useSidebar();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const hash = useRouterState({ select: (state) => state.location.hash });
  const items = ADMIN_NAV.filter((item) => admin.permissions.includes(item.permission));

  useEffect(() => {
    setOpenMobile(false);
  }, [pathname, setOpenMobile]);

  function close() {
    setOpenMobile(false);
  }

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <Link
          to="/admin"
          onClick={close}
          className="flex min-w-0 items-center gap-2 px-2 py-1.5 text-sm font-semibold tracking-tight text-sidebar-foreground outline-hidden hover:bg-transparent active:bg-transparent focus-visible:ring-2 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0"
        >
          <img src="/brand/coopilot-mark-blue.svg" alt="" className="size-6 shrink-0" />
          <span className="truncate group-data-[collapsible=icon]:sr-only">COOPilot</span>
        </Link>
      </SidebarHeader>
      <SidebarContent className="gap-1">
        {items.some((item) => item.group === null) ? (
          <SidebarGroup>
            <SidebarMenu className="gap-1">
              {items
                .filter((item) => item.group === null)
                .map((item) => (
                  <NavItem key={item.to} item={item} active={Boolean(matchRoute({ to: item.to, fuzzy: true }))} onNavigate={close} />
                ))}
            </SidebarMenu>
          </SidebarGroup>
        ) : null}
        {NAV_GROUPS.map((group) => {
          const grouped = items.filter((item) => item.group === group);
          if (grouped.length === 0) return null;
          return (
            <SidebarGroup key={group}>
              <SidebarGroupLabel>{group}</SidebarGroupLabel>
              <SidebarMenu className="gap-1">
                {grouped.map((item) => (
                  <NavItem key={item.to} item={item} active={Boolean(matchRoute({ to: item.to, fuzzy: true }))} onNavigate={close} />
                ))}
              </SidebarMenu>
            </SidebarGroup>
          );
        })}
      </SidebarContent>
      <SidebarFooter>
        <UserMenu admin={admin} onNavigate={close} notificationsCurrent={hash === "#notifications"} />
      </SidebarFooter>
    </Sidebar>
  );
}

function NavItem({
  item,
  active,
  onNavigate,
}: {
  item: (typeof ADMIN_NAV)[number];
  active: boolean;
  onNavigate: () => void;
}) {
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        asChild
        isActive={active}
        tooltip={item.label}
        className="[&_svg]:text-sidebar-foreground/70 data-active:[&_svg]:text-sidebar-primary"
      >
        <Link to={item.to} aria-current={active ? "page" : undefined} onClick={onNavigate}>
          <item.icon aria-hidden="true" />
          <span>{item.label}</span>
        </Link>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

const THEMES: { value: AdminTheme; label: string; icon: typeof SunIcon }[] = [
  { value: "light", label: "Light", icon: SunIcon },
  { value: "dark", label: "Dark", icon: MoonIcon },
  { value: "system", label: "System", icon: MonitorIcon },
];

function initials(name: string, email: string) {
  return (name || email)
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

function UserMenu({
  admin,
  onNavigate,
  notificationsCurrent,
}: {
  admin: AdminUser;
  onNavigate: () => void;
  notificationsCurrent: boolean;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const theme = useAdminTheme();
  const session = useQuery(adminSessionQuery);
  const live = session.data?.status === "ok" ? session.data.admin : admin;
  const name = live.name || live.email;

  async function signOut() {
    onNavigate();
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
              <Avatar>
                {live.image ? <AvatarImage src={live.image} alt="" /> : null}
                <AvatarFallback>{initials(live.name, live.email)}</AvatarFallback>
              </Avatar>
              <span className="flex min-w-0 flex-col text-left">
                <span className="truncate text-sm font-medium">{name}</span>
                <span className="truncate text-xs text-muted-foreground">{live.isOwner ? "Owner" : live.email}</span>
              </span>
              <ChevronsUpDownIcon className="ml-auto" aria-hidden="true" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" className="w-(--radix-dropdown-menu-trigger-width) min-w-56">
            <DropdownMenuLabel className="flex flex-col gap-0.5">
              <span className="truncate font-medium">{name}</span>
              <span className="truncate text-xs font-normal text-muted-foreground">{live.email}</span>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link to="/admin/account" onClick={onNavigate}>
                <UserRoundIcon aria-hidden="true" />
                Account settings
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link
                to="/admin/account"
                hash="notifications"
                aria-current={notificationsCurrent ? "location" : undefined}
                onClick={onNavigate}
              >
                <BellIcon aria-hidden="true" />
                Notifications
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <div className="flex items-center justify-between gap-2 px-2 py-1.5">
              <span className="text-sm">Theme</span>
              <div role="group" aria-label="Theme" className="flex items-center gap-1">
                {THEMES.map((option) => (
                  <Button
                    key={option.value}
                    type="button"
                    size="icon-sm"
                    variant={theme === option.value ? "secondary" : "ghost"}
                    aria-label={option.label}
                    aria-pressed={theme === option.value}
                    onClick={() => setAdminTheme(option.value)}
                  >
                    <option.icon aria-hidden="true" />
                  </Button>
                ))}
              </div>
            </div>
            <DropdownMenuSeparator />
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
