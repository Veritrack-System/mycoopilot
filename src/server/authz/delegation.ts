import { PERMISSIONS, type PermissionKey, isPermissionKey } from "./catalogue";

export type ActorAccess = {
  isOwner: boolean;
  permissions: ReadonlySet<PermissionKey>;
};

function allows(actor: ActorAccess, permission: PermissionKey): boolean {
  return actor.isOwner || actor.permissions.has(permission);
}

function covers(actor: ActorAccess, keys: readonly string[]): boolean {
  if (actor.isOwner) return true;
  return keys.every((key) => isPermissionKey(key) && actor.permissions.has(key));
}

/** Create, edit or delete a role. The actor cannot grant a permission they lack. */
export function canEditRole(
  actor: ActorAccess,
  current: readonly string[],
  next: readonly string[],
): boolean {
  return allows(actor, "roles.manage") && covers(actor, current) && covers(actor, next);
}

/** Assign or remove a role. The owner's access is implicit and cannot be edited here. */
export function canAssignRole(
  actor: ActorAccess,
  rolePermissions: readonly string[],
  targetIsOwner: boolean,
): boolean {
  if (targetIsOwner) return false;
  return allows(actor, "roles.assign") && covers(actor, rolePermissions);
}

export function canInvite(
  actor: ActorAccess,
  rolePermissionSets: readonly (readonly string[])[],
): boolean {
  return allows(actor, "team.invite") && rolePermissionSets.every((keys) => covers(actor, keys));
}

export function canDisableMember(actor: ActorAccess, target: ActorAccess): boolean {
  if (target.isOwner) return false;
  if (!allows(actor, "team.manage")) return false;
  if (actor.isOwner) return true;
  for (const key of target.permissions) {
    if (!actor.permissions.has(key)) return false;
  }
  return true;
}

export function hasPermission(actor: ActorAccess, permission: PermissionKey): boolean {
  return allows(actor, permission);
}

export function highRiskPermissions(actor: ActorAccess): PermissionKey[] {
  if (actor.isOwner) {
    return (Object.keys(PERMISSIONS) as PermissionKey[]).filter(
      (key) => PERMISSIONS[key].risk === "high",
    );
  }
  return [...actor.permissions].filter((key) => PERMISSIONS[key].risk === "high");
}
