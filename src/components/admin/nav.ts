import type { LinkProps } from "@tanstack/react-router";
import {
  CalendarCheckIcon,
  CalendarClockIcon,
  ChartLineIcon,
  ContactIcon,
  FileTextIcon,
  ImageIcon,
  LayoutDashboardIcon,
  PlugIcon,
  ScrollTextIcon,
  SettingsIcon,
  ShieldCheckIcon,
  UsersIcon,
  type LucideIcon,
} from "lucide-react";

import type { AdminUser } from "@/functions/admin-context";

type Permission = AdminUser["permissions"][number];

export type AdminNavItem = {
  to: NonNullable<LinkProps["to"]>;
  label: string;
  icon: LucideIcon;
  permission: Permission;
  group: "Operations" | "Intelligence" | "Website" | "Admin" | null;
};

export const ADMIN_NAV: AdminNavItem[] = [
  { to: "/admin/overview", label: "Overview", icon: LayoutDashboardIcon, permission: "overview.read", group: null },
  { to: "/admin/bookings", label: "Bookings", icon: CalendarCheckIcon, permission: "bookings.read", group: "Operations" },
  { to: "/admin/contacts", label: "Contacts", icon: ContactIcon, permission: "contacts.read", group: "Operations" },
  { to: "/admin/availability", label: "Availability", icon: CalendarClockIcon, permission: "availability.manage", group: "Operations" },
  { to: "/admin/analytics", label: "Analytics", icon: ChartLineIcon, permission: "analytics.read", group: "Intelligence" },
  { to: "/admin/content", label: "Content", icon: FileTextIcon, permission: "content.read", group: "Website" },
  { to: "/admin/media", label: "Media", icon: ImageIcon, permission: "media.read", group: "Website" },
  { to: "/admin/team", label: "Team", icon: UsersIcon, permission: "team.read", group: "Admin" },
  { to: "/admin/roles", label: "Roles", icon: ShieldCheckIcon, permission: "roles.read", group: "Admin" },
  { to: "/admin/integrations", label: "Integrations", icon: PlugIcon, permission: "integrations.read", group: "Admin" },
  { to: "/admin/settings", label: "Settings", icon: SettingsIcon, permission: "settings.read", group: "Admin" },
  { to: "/admin/audit", label: "Audit log", icon: ScrollTextIcon, permission: "audit.read", group: "Admin" },
];
export const NAV_GROUPS = ["Operations", "Intelligence", "Website", "Admin"] as const;
