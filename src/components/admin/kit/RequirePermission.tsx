import type { ReactNode } from "react";

import type { AdminSession, AdminUser } from "@/functions/admin-context";
import { EmptyState } from "./states";

type Permission = AdminUser["permissions"][number];

/**
 * Wraps a route's page. Shows one clear "no access" message when the member lacks the
 * permission, so each route doesn't write its own. The server still checks every call;
 * this only decides what to draw.
 *
 *   <RequirePermission session={session} permission="team.read" area="the team">
 *     {(admin) => <TeamPage admin={admin} />}
 *   </RequirePermission>
 */
export function RequirePermission({
  session,
  permission,
  area,
  children,
}: {
  session: AdminSession;
  permission: Permission;
  /** Finishes the sentence "You don't have access to …". */
  area: string;
  children: (admin: AdminUser) => ReactNode;
}) {
  const admin = session.status === "ok" ? session.admin : undefined;
  if (!admin || !admin.permissions.includes(permission)) {
    return (
      <EmptyState
        title={`You don't have access to ${area}`}
        description="Ask the workspace owner if you need it."
      />
    );
  }
  return <>{children(admin)}</>;
}
