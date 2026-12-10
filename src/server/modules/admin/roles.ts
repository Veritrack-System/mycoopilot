import { and, asc, eq, inArray, sql } from "drizzle-orm";

import {
  PERMISSIONS,
  PERMISSION_KEYS,
  ROLE_TEMPLATES,
  expandPermissions,
  type PermissionKey,
} from "../../authz/catalogue";
import { canEditRole } from "../../authz/delegation";
import type { Actor } from "../../authz/resolve";
import { getDb } from "../../db/client";
import {
  invitationRoles,
  invitations,
  membershipRoles,
  memberships,
  organisations,
  rolePermissions,
  roles,
  user,
} from "../../db/schema";
import { writeAudit } from "../../lib/audit";
import { need, refuse, type Refusal } from "./access";

function normalize(name: string) {
  return name.trim().toLowerCase();
}

async function permissionsFor(roleId: string): Promise<PermissionKey[]> {
  const rows = await getDb()
    .select({ permissionKey: rolePermissions.permissionKey })
    .from(rolePermissions)
    .where(eq(rolePermissions.roleId, roleId));
  return expandPermissions(rows.map((row) => row.permissionKey));
}

export async function listRoles(actor: Actor) {
  need(actor, "roles.read");
  const db = getDb();
  const roleRows = await db
    .select({
      id: roles.id,
      name: roles.name,
      description: roles.description,
      isTemplate: roles.isTemplate,
    })
    .from(roles)
    .where(eq(roles.orgId, actor.orgId))
    .orderBy(asc(roles.name));
  const ids = roleRows.map((role) => role.id);
  const [permRows, memberRows] = await Promise.all([
    ids.length
      ? db
          .select({ roleId: rolePermissions.roleId, total: sql<number>`count(*)::int` })
          .from(rolePermissions)
          .where(inArray(rolePermissions.roleId, ids))
          .groupBy(rolePermissions.roleId)
      : Promise.resolve([]),
    ids.length
      ? db
          .select({ roleId: membershipRoles.roleId, total: sql<number>`count(*)::int` })
          .from(membershipRoles)
          .where(inArray(membershipRoles.roleId, ids))
          .groupBy(membershipRoles.roleId)
      : Promise.resolve([]),
  ]);
  return roleRows.map((role) => ({
    ...role,
    permissionCount: permRows.find((row) => row.roleId === role.id)?.total ?? 0,
    memberCount: memberRows.find((row) => row.roleId === role.id)?.total ?? 0,
  }));
}

export async function getRole(actor: Actor, id: string) {
  need(actor, "roles.read");
  const db = getDb();
  const [role] = await db
    .select()
    .from(roles)
    .where(and(eq(roles.id, id), eq(roles.orgId, actor.orgId)))
    .limit(1);
  if (!role) return null;
  const [perms, members, owner] = await Promise.all([
    db
      .select({ permissionKey: rolePermissions.permissionKey })
      .from(rolePermissions)
      .where(eq(rolePermissions.roleId, id)),
    db
      .select({
        id: memberships.id,
        name: user.name,
        email: user.email,
        image: user.image,
        status: memberships.status,
      })
      .from(membershipRoles)
      .innerJoin(memberships, eq(memberships.id, membershipRoles.membershipId))
      .innerJoin(user, eq(user.id, memberships.userId))
      .where(eq(membershipRoles.roleId, id))
      .orderBy(asc(user.name)),
    db
      .select({ ownerMembershipId: organisations.ownerMembershipId })
      .from(organisations)
      .where(eq(organisations.id, actor.orgId))
      .limit(1),
  ]);
  const ownerId = owner[0]?.ownerMembershipId;
  return {
    id: role.id,
    name: role.name,
    description: role.description,
    isTemplate: role.isTemplate,
    permissions: expandPermissions(perms.map((row) => row.permissionKey)),
    members: members.map((member) => ({ ...member, isOwner: member.id === ownerId })),
    canManage: actor.permissions.has("roles.manage"),
  };
}

export function permissionCatalogue(actor: Actor) {
  need(actor, "roles.read");
  const groups = new Map<string, {
    key: PermissionKey;
    label: string;
    description: string;
    risk: "low" | "medium" | "high";
    requires: PermissionKey[];
  }[]>();
  for (const key of PERMISSION_KEYS) {
    const entry = PERMISSIONS[key];
    const list = groups.get(entry.module) ?? [];
    list.push({
      key,
      label: entry.label,
      description: entry.description,
      risk: entry.risk,
      requires: expandPermissions((entry as { requires?: readonly string[] }).requires ?? []).filter((item) => item !== key),
    });
    groups.set(entry.module, list);
  }
  return {
    groups: [...groups.entries()].map(([module, permissions]) => ({ module, permissions })),
    templates: ROLE_TEMPLATES.map((template) => ({
      name: template.name,
      description: template.description,
      permissions: [...template.permissions],
    })),
  };
}

async function nameTaken(orgId: string, name: string, exceptId?: string) {
  const [row] = await getDb()
    .select({ id: roles.id })
    .from(roles)
    .where(and(eq(roles.orgId, orgId), eq(roles.normalizedName, normalize(name))))
    .limit(1);
  return Boolean(row && row.id !== exceptId);
}

export async function createRole(
  actor: Actor,
  input: { name: string; description: string; permissions: string[] },
): Promise<{ ok: true; id: string } | Refusal> {
  if (!actor.permissions.has("roles.manage")) return refuse("forbidden", "You don't have permission to manage roles.");
  const name = input.name.trim();
  if (name.length < 1 || name.length > 60) return refuse("validation", "Enter a role name.");
  const next = expandPermissions(input.permissions);
  if (!canEditRole(actor, [], next)) {
    return refuse("delegation", "You can't add a permission you don't have.");
  }
  if (await nameTaken(actor.orgId, name)) {
    return refuse("duplicate", "A role with that name already exists.");
  }
  const id = await getDb().transaction(async (tx) => {
    const [role] = await tx
      .insert(roles)
      .values({
        orgId: actor.orgId,
        name,
        normalizedName: normalize(name),
        description: input.description.trim(),
        createdBy: actor.membershipId,
      })
      .returning({ id: roles.id });
    if (next.length > 0) {
      await tx.insert(rolePermissions).values(next.map((permissionKey) => ({ roleId: role!.id, permissionKey })));
    }
    await writeAudit(tx, actor, {
      action: "role.create",
      targetType: "role",
      targetId: role!.id,
      summary: `Created the role ${name}.`,
      diff: { after: { permissions: next } },
    });
    return role!.id;
  });
  return { ok: true, id };
}

export async function updateRole(
  actor: Actor,
  input: { id: string; name: string; description: string; permissions: string[] },
): Promise<{ ok: true; membersAffected: number } | Refusal> {
  if (!actor.permissions.has("roles.manage")) return refuse("forbidden", "You don't have permission to manage roles.");
  const name = input.name.trim();
  if (name.length < 1 || name.length > 60) return refuse("validation", "Enter a role name.");
  const current = await getRole(actor, input.id);
  if (!current) return refuse("not_found", "That role doesn't exist.");
  const next = expandPermissions(input.permissions);
  if (!canEditRole(actor, current.permissions, next)) {
    return refuse("delegation", "You can't add a permission you don't have.");
  }
  if (await nameTaken(actor.orgId, name, input.id)) {
    return refuse("duplicate", "A role with that name already exists.");
  }
  const membersAffected = current.members.length;
  await getDb().transaction(async (tx) => {
    await tx
      .update(roles)
      .set({ name, normalizedName: normalize(name), description: input.description.trim(), updatedAt: new Date() })
      .where(eq(roles.id, input.id));
    await tx.delete(rolePermissions).where(eq(rolePermissions.roleId, input.id));
    if (next.length > 0) {
      await tx.insert(rolePermissions).values(next.map((permissionKey) => ({ roleId: input.id, permissionKey })));
    }
    await writeAudit(tx, actor, {
      action: "role.update",
      targetType: "role",
      targetId: input.id,
      summary: `Updated the role ${name}.`,
      diff: { before: { permissions: current.permissions }, after: { permissions: next } },
    });
  });
  return { ok: true, membersAffected };
}

export async function deleteRole(actor: Actor, id: string): Promise<{ ok: true } | Refusal> {
  if (!actor.permissions.has("roles.manage")) return refuse("forbidden", "You don't have permission to manage roles.");
  const role = await getRole(actor, id);
  if (!role) return refuse("not_found", "That role doesn't exist.");
  if (!canEditRole(actor, role.permissions, [])) {
    return refuse("delegation", "You can't delete a role with a permission you don't have.");
  }
  const db = getDb();
  const [members] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(membershipRoles)
    .where(eq(membershipRoles.roleId, id));
  const [pending] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(invitationRoles)
    .innerJoin(invitations, eq(invitations.id, invitationRoles.invitationId))
    .where(and(eq(invitationRoles.roleId, id), eq(invitations.status, "pending")));
  const memberCount = members?.total ?? 0;
  const inviteCount = pending?.total ?? 0;
  if (memberCount > 0 || inviteCount > 0) {
    return refuse(
      "in_use",
      `This role is still used by ${memberCount} ${memberCount === 1 ? "member" : "members"} and ${inviteCount} ${inviteCount === 1 ? "invitation" : "invitations"}.`,
    );
  }
  await db.transaction(async (tx) => {
    await tx.delete(roles).where(eq(roles.id, id));
    await writeAudit(tx, actor, {
      action: "role.delete",
      targetType: "role",
      targetId: id,
      summary: `Deleted the role ${role.name}.`,
    });
  });
  return { ok: true };
}

export async function previewRoleChange(actor: Actor, input: { id: string; permissions: string[] }) {
  need(actor, "roles.read");
  const [owned] = await getDb()
    .select({ id: roles.id })
    .from(roles)
    .where(and(eq(roles.id, input.id), eq(roles.orgId, actor.orgId)))
    .limit(1);
  if (!owned) return { added: [], removed: [], membersAffected: 0 };
  const current = await permissionsFor(input.id);
  const next = expandPermissions(input.permissions);
  const [counted] = await getDb()
    .select({ total: sql<number>`count(*)::int` })
    .from(membershipRoles)
    .where(eq(membershipRoles.roleId, input.id));
  return {
    added: next.filter((key) => !current.includes(key)),
    removed: current.filter((key) => !next.includes(key)),
    membersAffected: counted?.total ?? 0,
  };
}
