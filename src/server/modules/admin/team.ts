import { and, asc, eq, gt, inArray, lt, sql } from "drizzle-orm";

import { PERMISSIONS, isPermissionKey } from "../../authz/catalogue";
import { canAssignRole, canDisableMember, type ActorAccess } from "../../authz/delegation";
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
  session,
  user,
} from "../../db/schema";
import { writeAudit } from "../../lib/audit";
import {
  createInvitation,
  resendInvitation,
  revokeInvitation,
} from "../identity/invitations";
import { likePattern, need, refuse, type Refusal } from "./access";

const PAGE_SIZE = 25;

function missingLabel(actor: ActorAccess, keys: readonly string[]): string | null {
  if (actor.isOwner) return null;
  for (const key of keys) {
    if (isPermissionKey(key) && !actor.permissions.has(key)) return PERMISSIONS[key].label;
  }
  return null;
}

async function roleSets(roleIds: string[]) {
  if (roleIds.length === 0) return new Map<string, string[]>();
  const rows = await getDb()
    .select({ roleId: rolePermissions.roleId, permissionKey: rolePermissions.permissionKey })
    .from(rolePermissions)
    .where(inArray(rolePermissions.roleId, roleIds));
  const sets = new Map<string, string[]>();
  for (const row of rows) {
    const list = sets.get(row.roleId) ?? [];
    list.push(row.permissionKey);
    sets.set(row.roleId, list);
  }
  return sets;
}

export async function listMembers(
  actor: Actor,
  input: { q?: string | undefined; status?: "active" | "disabled" | undefined; page: number },
) {
  need(actor, "team.read");
  const filters = [eq(memberships.orgId, actor.orgId)];
  if (input.status) filters.push(eq(memberships.status, input.status));
  const q = input.q?.trim();
  if (q) {
    const pattern = likePattern(q);
    filters.push(sql`(${user.name} ILIKE ${pattern} ESCAPE '\\' OR ${user.email} ILIKE ${pattern} ESCAPE '\\')`);
  }
  const where = and(...filters);
  const db = getDb();
  const [counted] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(memberships)
    .innerJoin(user, eq(user.id, memberships.userId))
    .where(where);
  const rows = await db
    .select({
      id: memberships.id,
      userId: user.id,
      name: user.name,
      email: user.email,
      status: memberships.status,
      joinedAt: memberships.createdAt,
      isOwner: sql<boolean>`${memberships.id} = ${organisations.ownerMembershipId}`,
    })
    .from(memberships)
    .innerJoin(user, eq(user.id, memberships.userId))
    .innerJoin(organisations, eq(organisations.id, memberships.orgId))
    .where(where)
    .orderBy(asc(user.name))
    .limit(PAGE_SIZE)
    .offset((input.page - 1) * PAGE_SIZE);

  const ids = rows.map((row) => row.id);
  const userIds = rows.map((row) => row.userId);
  const [roleRows, activeRows] = await Promise.all([
    ids.length
      ? db
          .select({ membershipId: membershipRoles.membershipId, id: roles.id, name: roles.name })
          .from(membershipRoles)
          .innerJoin(roles, eq(roles.id, membershipRoles.roleId))
          .where(inArray(membershipRoles.membershipId, ids))
      : Promise.resolve([]),
    userIds.length
      ? db
          .select({ userId: session.userId, lastActive: sql<Date | null>`max(${session.updatedAt})` })
          .from(session)
          .where(inArray(session.userId, userIds))
          .groupBy(session.userId)
      : Promise.resolve([]),
  ]);

  return {
    rows: rows.map((row) => ({
      id: row.id,
      name: row.name,
      email: row.email,
      status: row.status === "disabled" ? ("disabled" as const) : ("active" as const),
      isOwner: Boolean(row.isOwner),
      joinedAt: row.joinedAt.toISOString(),
      lastActive: activeRows.find((item) => item.userId === row.userId)?.lastActive
        ? new Date(activeRows.find((item) => item.userId === row.userId)!.lastActive!).toISOString()
        : null,
      roles: roleRows
        .filter((item) => item.membershipId === row.id)
        .map((item) => ({ id: item.id, name: item.name })),
      isYou: row.id === actor.membershipId,
    })),
    total: counted?.total ?? 0,
    pageSize: PAGE_SIZE,
  };
}

export async function listInvitations(
  actor: Actor,
  input: { status?: "pending" | "expired" | "revoked" | "accepted" | undefined; page: number },
) {
  need(actor, "team.read");
  const now = new Date();
  const filters = [eq(invitations.orgId, actor.orgId)];
  if (input.status === "expired") {
    filters.push(eq(invitations.status, "pending"), lt(invitations.expiresAt, now));
  } else if (input.status === "pending") {
    filters.push(eq(invitations.status, "pending"), gt(invitations.expiresAt, now));
  } else if (input.status) {
    filters.push(eq(invitations.status, input.status));
  }
  const where = and(...filters);
  const db = getDb();
  const [counted] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(invitations)
    .where(where);
  const rows = await db
    .select({
      id: invitations.id,
      email: invitations.emailNormalized,
      status: invitations.status,
      expiresAt: invitations.expiresAt,
    })
    .from(invitations)
    .where(where)
    .orderBy(sql`${invitations.createdAt} desc`)
    .limit(PAGE_SIZE)
    .offset((input.page - 1) * PAGE_SIZE);
  const ids = rows.map((row) => row.id);
  const roleRows = ids.length
    ? await db
        .select({ invitationId: invitationRoles.invitationId, id: roles.id, name: roles.name })
        .from(invitationRoles)
        .innerJoin(roles, eq(roles.id, invitationRoles.roleId))
        .where(inArray(invitationRoles.invitationId, ids))
    : [];
  return {
    rows: rows.map((row) => ({
      id: row.id,
      email: row.email,
      status:
        row.status === "pending" && row.expiresAt <= now
          ? ("expired" as const)
          : (row.status as "pending" | "revoked" | "accepted"),
      expiresAt: row.expiresAt.toISOString(),
      roles: roleRows
        .filter((item) => item.invitationId === row.id)
        .map((item) => ({ id: item.id, name: item.name })),
    })),
    total: counted?.total ?? 0,
    pageSize: PAGE_SIZE,
  };
}

/** Roles for the invite and change-roles dialogs, with why a role can't be granted. */
export async function roleChoices(actor: Actor) {
  need(actor, "team.read");
  const db = getDb();
  const roleRows = await db
    .select({ id: roles.id, name: roles.name, description: roles.description })
    .from(roles)
    .where(eq(roles.orgId, actor.orgId))
    .orderBy(asc(roles.name));
  const sets = await roleSets(roleRows.map((role) => role.id));
  return roleRows.map((role) => {
    const missing = missingLabel(actor, sets.get(role.id) ?? []);
    return {
      id: role.id,
      name: role.name,
      description: role.description,
      canGrant: missing === null,
      reason: missing ? `You can't give a permission you don't have: ${missing}.` : null,
    };
  });
}

export async function inviteMember(
  actor: Actor,
  input: { email: string; roleIds: string[] },
): Promise<{ ok: true; id: string } | Refusal> {
  const result = await createInvitation(actor, input);
  if (!result.ok) return result;
  return { ok: true, id: result.id };
}

export async function resendInvite(actor: Actor, id: string) {
  return resendInvitation(actor, id);
}

export async function revokeInvite(actor: Actor, id: string) {
  return revokeInvitation(actor, id);
}

async function targetMembership(actor: Actor, membershipId: string) {
  const [row] = await getDb()
    .select({
      id: memberships.id,
      userId: memberships.userId,
      status: memberships.status,
      email: user.email,
      isOwner: sql<boolean>`${memberships.id} = ${organisations.ownerMembershipId}`,
    })
    .from(memberships)
    .innerJoin(user, eq(user.id, memberships.userId))
    .innerJoin(organisations, eq(organisations.id, memberships.orgId))
    .where(and(eq(memberships.id, membershipId), eq(memberships.orgId, actor.orgId)))
    .limit(1);
  return row ?? null;
}

export async function setMemberRoles(
  actor: Actor,
  input: { membershipId: string; roleIds: string[] },
): Promise<{ ok: true } | Refusal> {
  if (!actor.permissions.has("roles.assign")) {
    return refuse("forbidden", "You don't have permission to change roles.");
  }
  if (input.membershipId === actor.membershipId) {
    return refuse("self", "You can't change your own roles.");
  }
  const target = await targetMembership(actor, input.membershipId);
  if (!target) return refuse("not_found", "That member doesn't exist.");
  if (target.isOwner) return refuse("owner", "The owner's access can't be changed here.");

  const db = getDb();
  const unique = [...new Set(input.roleIds)];
  const known = unique.length
    ? await db
        .select({ id: roles.id })
        .from(roles)
        .where(and(eq(roles.orgId, actor.orgId), inArray(roles.id, unique)))
    : [];
  if (known.length !== unique.length) return refuse("unknown_role", "One of those roles doesn't exist.");

  const current = await db
    .select({ roleId: membershipRoles.roleId })
    .from(membershipRoles)
    .where(eq(membershipRoles.membershipId, target.id));
  const currentIds = current.map((row) => row.roleId);
  const changed = [
    ...unique.filter((id) => !currentIds.includes(id)),
    ...currentIds.filter((id) => !unique.includes(id)),
  ];
  const sets = await roleSets(changed);
  for (const roleId of changed) {
    const keys = sets.get(roleId) ?? [];
    if (!canAssignRole(actor, keys, false)) {
      const missing = missingLabel(actor, keys);
      return refuse(
        "delegation",
        missing ? `You can't give a permission you don't have: ${missing}.` : "You can't change that role.",
      );
    }
  }

  await db.transaction(async (tx) => {
    await tx.delete(membershipRoles).where(eq(membershipRoles.membershipId, target.id));
    if (unique.length > 0) {
      await tx.insert(membershipRoles).values(
        unique.map((roleId) => ({
          orgId: actor.orgId,
          membershipId: target.id,
          roleId,
          grantedBy: actor.membershipId,
        })),
      );
    }
    await writeAudit(tx, actor, {
      action: "member.roles",
      targetType: "membership",
      targetId: target.id,
      summary: `Changed roles for ${target.email}.`,
      diff: { before: { roleIds: currentIds }, after: { roleIds: unique } },
    });
  });
  return { ok: true };
}

async function memberAccess(membershipId: string): Promise<ActorAccess> {
  const rows = await getDb()
    .select({ permissionKey: rolePermissions.permissionKey })
    .from(membershipRoles)
    .innerJoin(rolePermissions, eq(rolePermissions.roleId, membershipRoles.roleId))
    .where(eq(membershipRoles.membershipId, membershipId));
  const permissions = new Set(
    rows.map((row) => row.permissionKey).filter(isPermissionKey),
  );
  return { isOwner: false, permissions };
}

export async function disableMember(actor: Actor, membershipId: string): Promise<{ ok: true } | Refusal> {
  return setMemberStatus(actor, membershipId, "disabled");
}

export async function enableMember(actor: Actor, membershipId: string): Promise<{ ok: true } | Refusal> {
  return setMemberStatus(actor, membershipId, "active");
}

async function setMemberStatus(
  actor: Actor,
  membershipId: string,
  status: "active" | "disabled",
): Promise<{ ok: true } | Refusal> {
  if (!actor.permissions.has("team.manage")) {
    return refuse("forbidden", "You don't have permission to manage members.");
  }
  if (membershipId === actor.membershipId) {
    return refuse("self", "You can't change your own access.");
  }
  const target = await targetMembership(actor, membershipId);
  if (!target) return refuse("not_found", "That member doesn't exist.");
  const access = await memberAccess(target.id);
  access.isOwner = Boolean(target.isOwner);
  if (!canDisableMember(actor, access)) {
    return refuse(
      target.isOwner ? "owner" : "delegation",
      target.isOwner
        ? "The owner can't be disabled."
        : "You can't change a member who has access you don't have.",
    );
  }
  await getDb().transaction(async (tx) => {
    await tx
      .update(memberships)
      .set(status === "disabled" ? { status, disabledAt: new Date() } : { status, disabledAt: null })
      .where(eq(memberships.id, target.id));
    if (status === "disabled") {
      await tx.delete(session).where(eq(session.userId, target.userId));
    }
    await writeAudit(tx, actor, {
      action: status === "disabled" ? "member.disable" : "member.enable",
      targetType: "membership",
      targetId: target.id,
      summary: status === "disabled" ? `Disabled ${target.email}.` : `Enabled ${target.email}.`,
      diff: { before: { status: target.status }, after: { status } },
    });
  });
  return { ok: true };
}

export async function revokeMemberSessions(
  actor: Actor,
  membershipId: string,
): Promise<{ ok: true } | Refusal> {
  if (!actor.permissions.has("team.manage")) {
    return refuse("forbidden", "You don't have permission to manage members.");
  }
  const target = await targetMembership(actor, membershipId);
  if (!target) return refuse("not_found", "That member doesn't exist.");
  if (target.isOwner && !actor.isOwner) {
    return refuse("owner", "Only the owner can sign the owner out.");
  }
  await getDb().transaction(async (tx) => {
    await tx.delete(session).where(eq(session.userId, target.userId));
    await writeAudit(tx, actor, {
      action: "member.sessions",
      targetType: "membership",
      targetId: target.id,
      summary: `Signed ${target.email} out everywhere.`,
    });
  });
  return { ok: true };
}
