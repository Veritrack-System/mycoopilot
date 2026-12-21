import { and, eq, gt, inArray, like } from "drizzle-orm";

import { PERMISSIONS, isPermissionKey } from "../../authz/catalogue";
import { canInvite, type ActorAccess } from "../../authz/delegation";
import { resolveActor, type Actor } from "../../authz/resolve";
import { getDb } from "../../db/client";
import {
  invitationRoles,
  invitations,
  jobs,
  membershipRoles,
  memberships,
  organisations,
  rolePermissions,
  roles,
  user,
} from "../../db/schema";
import { getServerEnv } from "../../env";
import { randomToken, sha256Hex } from "../../lib/crypto";
import { writeAudit } from "../../lib/audit";
import { runJobsNow } from "../../jobs/runner";
import { enqueueEmail } from "../notifications/outbox";
import { invitationEmail } from "../notifications/templates";

const INVITE_MS = 7 * 24 * 60 * 60 * 1000;
const RESEND_MS = 60_000;

export type Refusal = { ok: false; reason: string; message: string };

function refuse(reason: string, message: string): Refusal {
  return { ok: false, reason, message };
}

function missingLabel(actor: ActorAccess, keys: readonly string[]): string | null {
  if (actor.isOwner) return null;
  for (const key of keys) {
    if (isPermissionKey(key) && !actor.permissions.has(key)) return PERMISSIONS[key].label;
  }
  return null;
}

/** What the session loader calls when someone has signed in but has no membership yet. */
export async function ensureActor(userId: string): Promise<Actor | null> {
  const existing = await resolveActor(userId);
  if (existing) return existing;
  const [person] = await getDb()
    .select({ email: user.email })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  if (!person) return null;
  await claimInvitation(userId, person.email);
  return resolveActor(userId);
}

/**
 * Turns a pending invite for this email into a membership. The token is not checked:
 * signing in already proved they own the email.
 */
export async function claimInvitation(userId: string, email: string): Promise<boolean> {
  const normalized = email.trim().toLowerCase();
  const db = getDb();
  const [invite] = await db
    .select()
    .from(invitations)
    .where(
      and(
        eq(invitations.emailNormalized, normalized),
        eq(invitations.status, "pending"),
        gt(invitations.expiresAt, new Date()),
      ),
    )
    .limit(1);
  if (!invite) return false;

  const granted = await db
    .select({ roleId: invitationRoles.roleId })
    .from(invitationRoles)
    .where(eq(invitationRoles.invitationId, invite.id));

  await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: memberships.id, status: memberships.status })
      .from(memberships)
      .where(and(eq(memberships.orgId, invite.orgId), eq(memberships.userId, userId)))
      .limit(1);

    let membershipId = existing?.id;
    if (existing) {
      if (existing.status !== "active") {
        await tx
          .update(memberships)
          .set({ status: "active", disabledAt: null })
          .where(eq(memberships.id, existing.id));
      }
      await tx.delete(membershipRoles).where(eq(membershipRoles.membershipId, existing.id));
    } else {
      const [created] = await tx
        .insert(memberships)
        .values({ orgId: invite.orgId, userId, status: "active" })
        .returning({ id: memberships.id });
      membershipId = created?.id;
    }
    if (!membershipId) throw new Error("Could not create the membership.");

    if (granted.length > 0) {
      await tx.insert(membershipRoles).values(
        granted.map((role) => ({
          orgId: invite.orgId,
          membershipId: membershipId!,
          roleId: role.roleId,
          grantedBy: invite.inviterMembershipId,
        })),
      );
    }

    const [accepted] = await tx
      .update(invitations)
      .set({ status: "accepted", acceptedMembershipId: membershipId })
      .where(and(eq(invitations.id, invite.id), eq(invitations.status, "pending")))
      .returning({ id: invitations.id });
    if (!accepted) throw new Error("This invitation was already used.");

    await writeAudit(tx, { orgId: invite.orgId, membershipId }, {
      action: "invitation.accept",
      targetType: "invitation",
      targetId: invite.id,
      summary: `${normalized} joined the workspace.`,
    });
  });
  return true;
}

export async function createInvitation(
  actor: Actor,
  input: { email: string; roleIds: string[] },
): Promise<{ ok: true; id: string; token: string } | Refusal> {
  const email = input.email.trim().toLowerCase();
  if (!email.includes("@") || input.roleIds.length === 0) {
    return refuse("validation", "Enter an email and choose at least one role.");
  }
  const db = getDb();
  const roleRows = await db
    .select({ id: roles.id, name: roles.name })
    .from(roles)
    .where(and(eq(roles.orgId, actor.orgId), inArray(roles.id, input.roleIds)));
  if (roleRows.length !== new Set(input.roleIds).size) {
    return refuse("unknown_role", "One of those roles doesn't exist.");
  }
  const granted = await db
    .select({ roleId: rolePermissions.roleId, permissionKey: rolePermissions.permissionKey })
    .from(rolePermissions)
    .where(inArray(rolePermissions.roleId, input.roleIds));
  const sets = roleRows.map((role) =>
    granted.filter((row) => row.roleId === role.id).map((row) => row.permissionKey),
  );
  if (!canInvite(actor, sets)) {
    if (!actor.isOwner && !actor.permissions.has("team.invite")) {
      return refuse("forbidden", "You don't have permission to invite members.");
    }
    const missing = sets.map((keys) => missingLabel(actor, keys)).find(Boolean);
    return refuse(
      "delegation",
      missing
        ? `You can't give a permission you don't have: ${missing}.`
        : "You can't grant one of those roles.",
    );
  }

  const [member] = await db
    .select({ status: memberships.status })
    .from(memberships)
    .innerJoin(user, eq(user.id, memberships.userId))
    .where(and(eq(memberships.orgId, actor.orgId), eq(user.email, email)))
    .limit(1);
  if (member?.status === "active") {
    return refuse("already_member", "That person is already a member.");
  }

  const token = randomToken();
  const tokenHash = sha256Hex(token);
  const expiresAt = new Date(Date.now() + INVITE_MS);
  const [org] = await db
    .select({ name: organisations.name })
    .from(organisations)
    .where(eq(organisations.id, actor.orgId))
    .limit(1);

  const saved = await db.transaction(async (tx) => {
    const [pending] = await tx
      .select({ id: invitations.id })
      .from(invitations)
      .where(
        and(
          eq(invitations.orgId, actor.orgId),
          eq(invitations.emailNormalized, email),
          eq(invitations.status, "pending"),
        ),
      )
      .limit(1);

    let invitationId = pending?.id;
    if (pending) {
      await tx
        .update(invitations)
        .set({
          tokenHash,
          inviterMembershipId: actor.membershipId,
          expiresAt,
        })
        .where(eq(invitations.id, pending.id));
      await tx.delete(invitationRoles).where(eq(invitationRoles.invitationId, pending.id));
    } else {
      const [created] = await tx
        .insert(invitations)
        .values({
          orgId: actor.orgId,
          emailNormalized: email,
          tokenHash,
          inviterMembershipId: actor.membershipId,
          status: "pending",
          expiresAt,
        })
        .returning({ id: invitations.id });
      invitationId = created?.id;
    }
    if (!invitationId) throw new Error("Could not save the invitation.");

    await tx.insert(invitationRoles).values(
      roleRows.map((role) => ({
        invitationId,
        orgId: actor.orgId,
        roleId: role.id,
      })),
    );

    const url = `${getServerEnv().APP_URL.replace(/\/$/, "")}/admin/sign-in?invite=${token}`;
    const jobId = await enqueueEmail(tx, {
      orgId: actor.orgId,
      template: "invitation",
      dedupeKey: `invite:${invitationId}:${tokenHash}`,
      to: email,
      email: invitationEmail({
        orgName: org?.name ?? "COOPilot",
        inviterName: actor.name,
        roleNames: roleRows.map((role) => role.name),
        url,
        expiresAt,
      }),
    });
    await writeAudit(tx, actor, {
      action: "invitation.create",
      targetType: "invitation",
      targetId: invitationId,
      summary: pending ? `Replaced the invitation for ${email}.` : `Invited ${email}.`,
      diff: { after: { roles: roleRows.map((role) => role.name) } },
    });
    return { id: invitationId, jobId };
  });

  await deliverInvitation(saved.jobId);
  return { ok: true, id: saved.id, token };
}

export async function resendInvitation(actor: Actor, id: string): Promise<{ ok: true } | Refusal> {
  if (!canInvite(actor, [])) return refuse("forbidden", "You don't have permission to invite members.");
  const db = getDb();
  const [invite] = await db
    .select()
    .from(invitations)
    .where(and(eq(invitations.id, id), eq(invitations.orgId, actor.orgId)))
    .limit(1);
  if (!invite || invite.status !== "pending") {
    return refuse("not_pending", "Only a pending invitation can be resent.");
  }
  const [recent] = await db
    .select({ id: jobs.id })
    .from(jobs)
    .where(
      and(like(jobs.dedupeKey, `invite:${id}:%`), gt(jobs.createdAt, new Date(Date.now() - RESEND_MS))),
    )
    .limit(1);
  if (recent) return refuse("rate_limited", "Wait a minute before sending this invitation again.");

  const granted = await db
    .select({ roleId: invitationRoles.roleId, name: roles.name })
    .from(invitationRoles)
    .innerJoin(roles, eq(roles.id, invitationRoles.roleId))
    .where(eq(invitationRoles.invitationId, id));
  const token = randomToken();
  const tokenHash = sha256Hex(token);
  const expiresAt = new Date(Date.now() + INVITE_MS);
  const [org] = await db
    .select({ name: organisations.name })
    .from(organisations)
    .where(eq(organisations.id, actor.orgId))
    .limit(1);

  const jobId = await db.transaction(async (tx) => {
    await tx
      .update(invitations)
      .set({ tokenHash, expiresAt, inviterMembershipId: actor.membershipId })
      .where(eq(invitations.id, id));
    const url = `${getServerEnv().APP_URL.replace(/\/$/, "")}/admin/sign-in?invite=${token}`;
    const queued = await enqueueEmail(tx, {
      orgId: actor.orgId,
      template: "invitation",
      dedupeKey: `invite:${id}:${tokenHash}`,
      to: invite.emailNormalized,
      email: invitationEmail({
        orgName: org?.name ?? "COOPilot",
        inviterName: actor.name,
        roleNames: granted.map((role) => role.name),
        url,
        expiresAt,
      }),
    });
    await writeAudit(tx, actor, {
      action: "invitation.resend",
      targetType: "invitation",
      targetId: id,
      summary: `Resent the invitation to ${invite.emailNormalized}.`,
    });
    return queued;
  });
  await deliverInvitation(jobId);
  return { ok: true };
}

/** Sends the queued invitation immediately. The job tick is only a backstop. */
async function deliverInvitation(jobId: string | null) {
  if (!jobId || process.env["NODE_ENV"] === "test") return;
  await runJobsNow([jobId]).catch((error: unknown) => {
    console.error("Invitation email failed", error);
  });
}

export async function revokeInvitation(actor: Actor, id: string): Promise<{ ok: true } | Refusal> {
  if (!canInvite(actor, [])) return refuse("forbidden", "You don't have permission to invite members.");
  const db = getDb();
  const [invite] = await db
    .select()
    .from(invitations)
    .where(and(eq(invitations.id, id), eq(invitations.orgId, actor.orgId)))
    .limit(1);
  if (!invite || invite.status !== "pending") {
    return refuse("not_pending", "Only a pending invitation can be revoked.");
  }
  await db.transaction(async (tx) => {
    await tx.update(invitations).set({ status: "revoked" }).where(eq(invitations.id, id));
    await writeAudit(tx, actor, {
      action: "invitation.revoke",
      targetType: "invitation",
      targetId: id,
      summary: `Revoked the invitation to ${invite.emailNormalized}.`,
    });
  });
  return { ok: true };
}

/** Public lookup for the sign-in page. Returns the email only, never the token. */
export async function previewInvitation(token: string) {
  const [row] = await getDb()
    .select({
      email: invitations.emailNormalized,
      status: invitations.status,
      expiresAt: invitations.expiresAt,
    })
    .from(invitations)
    .where(eq(invitations.tokenHash, sha256Hex(token)))
    .limit(1);
  if (!row) return { status: "missing" as const };
  if (row.status === "revoked" || (row.status === "pending" && row.expiresAt <= new Date())) {
    return { status: "expired" as const };
  }
  if (row.status === "pending") return { status: "pending" as const, email: row.email };
  return { status: "accepted" as const, email: row.email };
}
