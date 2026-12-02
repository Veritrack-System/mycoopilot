import { ChartLineIcon, type LucideIcon } from "lucide-react";

import type { AdminUser } from "@/functions/admin-context";

type Permission = AdminUser["permissions"][number];
export type AdminNavItem = { to: string; label: string; icon: LucideIcon; permission: Permission };

/** Only screens that exist. Add Bookings, Content, Members, Settings here as they are built. */
export const ADMIN_NAV: AdminNavItem[] = [
  { to: "/admin/analytics", label: "Analytics", icon: ChartLineIcon, permission: "analytics.read" },
];
