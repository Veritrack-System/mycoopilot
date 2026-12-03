import type { LinkProps } from "@tanstack/react-router";
import { ChartLineIcon, FileTextIcon, ImageIcon, type LucideIcon } from "lucide-react";

import type { AdminUser } from "@/functions/admin-context";

type Permission = AdminUser["permissions"][number];

export type AdminNavItem = {
  to: NonNullable<LinkProps["to"]>;
  label: string;
  icon: LucideIcon;
  permission: Permission;
  group: "Intelligence" | "Website";
};

export const ADMIN_NAV: AdminNavItem[] = [
  { to: "/admin/analytics", label: "Analytics", icon: ChartLineIcon, permission: "analytics.read", group: "Intelligence" },
  { to: "/admin/content", label: "Content", icon: FileTextIcon, permission: "content.read", group: "Website" },
  { to: "/admin/media", label: "Media", icon: ImageIcon, permission: "media.read", group: "Website" },
];
export const NAV_GROUPS = ["Intelligence", "Website"] as const;
