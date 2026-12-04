import type { LinkProps } from "@tanstack/react-router";
import {
  CalendarCheckIcon,
  CalendarClockIcon,
  ChartLineIcon,
  FileTextIcon,
  ImageIcon,
  LayoutDashboardIcon,
  type LucideIcon,
} from "lucide-react";

import type { AdminUser } from "@/functions/admin-context";

type Permission = AdminUser["permissions"][number];

export type AdminNavItem = {
  to: NonNullable<LinkProps["to"]>;
  label: string;
  icon: LucideIcon;
  permission: Permission;
  group: "Operations" | "Intelligence" | "Website" | null;
};

export const ADMIN_NAV: AdminNavItem[] = [
  { to: "/admin/overview", label: "Overview", icon: LayoutDashboardIcon, permission: "overview.read", group: null },
  { to: "/admin/bookings", label: "Bookings", icon: CalendarCheckIcon, permission: "bookings.read", group: "Operations" },
  { to: "/admin/availability", label: "Availability", icon: CalendarClockIcon, permission: "availability.manage", group: "Operations" },
  { to: "/admin/analytics", label: "Analytics", icon: ChartLineIcon, permission: "analytics.read", group: "Intelligence" },
  { to: "/admin/content", label: "Content", icon: FileTextIcon, permission: "content.read", group: "Website" },
  { to: "/admin/media", label: "Media", icon: ImageIcon, permission: "media.read", group: "Website" },
];
export const NAV_GROUPS = ["Operations", "Intelligence", "Website"] as const;
