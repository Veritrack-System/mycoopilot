import { and, eq } from "drizzle-orm";

import { PERMISSION_KEYS, isPermissionKey, type PermissionKey } from "./catalogue";
import { getDb } from "../db/client";
import { membershipRoles, memberships, organisations, rolePermissions, user } from "../db/schema";

export type Actor = {
  userId: string;
  email: string;
  name: string;
  image: string | null;
  membershipId: string;
  orgId: string;
  isOwner: boolean;
  permissions: Set<PermissionKey>;
};

/** Fresh membership and permissions. There is one organisation in this release. */
export async function resolveActor(userId: string): Promise<Actor | null> {
  const db = getDb();
  const [row] = await db
    .select({
      userId: user.id,
      email: user.email,
      name: user.name,
      image: user.image,
      membershipId: memberships.id,
      orgId: memberships.orgId,
      ownerMembershipId: organisations.ownerMembershipId,
    })
    .from(memberships)
    .innerJoin(user, eq(user.id, memberships.userId))
    .innerJoin(organisations, eq(organisations.id, memberships.orgId))
    .where(and(eq(memberships.userId, userId), eq(memberships.status, "active")))
    .limit(1);
  if (!row) return null;

  const isOwner = row.ownerMembershipId === row.membershipId;
  const granted = await db
    .select({ permissionKey: rolePermissions.permissionKey })
    .from(membershipRoles)
    .innerJoin(rolePermissions, eq(rolePermissions.roleId, membershipRoles.roleId))
    .where(eq(membershipRoles.membershipId, row.membershipId));

  const permissions = new Set<PermissionKey>();
  if (isOwner) {
    for (const key of PERMISSION_KEYS) permissions.add(key);
  } else {
    for (const entry of granted) {
      if (isPermissionKey(entry.permissionKey)) permissions.add(entry.permissionKey);
    }
  }

  return { ...row, isOwner, permissions };
}
