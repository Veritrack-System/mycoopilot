// @vitest-environment node

import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { sha256Hex } from "@/server/lib/crypto";
import { connectTestDatabase, createContentFixture, dropContentFixture } from "@/server/test/database";

const enabled = connectTestDatabase();

describe.skipIf(!enabled)("invitations", () => {
  let fixture: Awaited<ReturnType<typeof createContentFixture>>;
  let invites: typeof import("../identity/invitations");
  let db: Awaited<ReturnType<typeof import("../../db/client")["getDb"]>>;
  const extraUsers: string[] = [];

  beforeAll(async () => {
    fixture = await createContentFixture();
    invites = await import("../identity/invitations");
    db = (await import("../../db/client")).getDb();
  }, 30_000);

  afterAll(async () => {
    if (fixture) {
      const { getSql } = await import("../../db/client");
      const sql = getSql();
      await sql.begin(async (tx) => {
        await tx`DELETE FROM jobs WHERE dedupe_key IN (SELECT dedupe_key FROM email_deliveries WHERE org_id = ${fixture.orgId})`;
        await tx`DELETE FROM email_deliveries WHERE org_id = ${fixture.orgId}`;
        await tx`DELETE FROM invitation_roles WHERE org_id = ${fixture.orgId}`;
        await tx`DELETE FROM invitations WHERE org_id = ${fixture.orgId}`;
      });
      await dropContentFixture(fixture);
      if (extraUsers.length > 0) {
        await sql.begin(async (tx) => {
          for (const userId of extraUsers) await tx`DELETE FROM "user" WHERE id = ${userId}`;
        });
      }
    }
    await (await import("../../db/client")).closeDb();
  });

  async function addRole(name: string, permissions: string[]) {
    const { rolePermissions, roles } = await import("../../db/schema");
    const [role] = await db
      .insert(roles)
      .values({
        orgId: fixture.orgId,
        name,
        normalizedName: name.toLowerCase(),
        description: name,
      })
      .returning({ id: roles.id });
    await db.insert(rolePermissions).values(permissions.map((permissionKey) => ({ roleId: role!.id, permissionKey })));
    return role!.id;
  }

  async function addUser(email: string) {
    const { user } = await import("../../db/schema");
    const id = `invite-${randomUUID().slice(0, 8)}`;
    extraUsers.push(id);
    await db.insert(user).values({ id, name: "Sam", email });
    return id;
  }

  it("claims an invite into exactly the invited permissions and audits it", async () => {
    const { auditLogs, invitations } = await import("../../db/schema");
    const roleId = await addRole("Overview only", ["overview.read"]);
    const email = `sam-${randomUUID().slice(0, 8)}@example.test`;
    const created = await invites.createInvitation(fixture.owner, { email, roleIds: [roleId] });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const [stored] = await db
      .select({ tokenHash: invitations.tokenHash })
      .from(invitations)
      .where(eq(invitations.id, created.id));
    expect(stored?.tokenHash).toBe(sha256Hex(created.token));
    expect(stored?.tokenHash).not.toBe(created.token);

    const userId = await addUser(email);
    const actor = await invites.ensureActor(userId);
    expect(actor?.isOwner).toBe(false);
    expect([...(actor?.permissions ?? [])].sort()).toEqual(["overview.read"]);

    const [invite] = await db.select().from(invitations).where(eq(invitations.id, created.id));
    expect(invite?.status).toBe("accepted");
    expect(invite?.acceptedMembershipId).toBe(actor?.membershipId);

    const audits = await db.select().from(auditLogs).where(eq(auditLogs.orgId, fixture.orgId));
    expect(audits.some((row) => row.action === "invitation.accept")).toBe(true);
    expect(JSON.stringify(audits)).not.toContain(created.token);
  });

  it("does not claim an expired invitation", async () => {
    const { invitations } = await import("../../db/schema");
    const roleId = await addRole("Reader", ["contacts.read"]);
    const email = `late-${randomUUID().slice(0, 8)}@example.test`;
    const created = await invites.createInvitation(fixture.owner, { email, roleIds: [roleId] });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    await db
      .update(invitations)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(invitations.id, created.id));
    const actor = await invites.ensureActor(await addUser(email));
    expect(actor).toBeNull();
    const [row] = await db.select({ status: invitations.status }).from(invitations).where(eq(invitations.id, created.id));
    expect(row?.status).toBe("pending");
  });

  it("re-activates a disabled member and replaces their roles", async () => {
    const { membershipRoles, memberships } = await import("../../db/schema");
    const oldRole = await addRole("Old", ["analytics.read"]);
    const nextRole = await addRole("Next", ["bookings.read"]);
    const email = `back-${randomUUID().slice(0, 8)}@example.test`;
    const userId = await addUser(email);
    const membershipId = randomUUID();
    await db.insert(memberships).values({
      id: membershipId,
      orgId: fixture.orgId,
      userId,
      status: "disabled",
      disabledAt: new Date(),
    });
    await db.insert(membershipRoles).values({ orgId: fixture.orgId, membershipId, roleId: oldRole });

    const created = await invites.createInvitation(fixture.owner, { email, roleIds: [nextRole] });
    expect(created.ok).toBe(true);
    const actor = await invites.ensureActor(userId);
    expect(actor?.membershipId).toBe(membershipId);
    expect([...(actor?.permissions ?? [])].sort()).toEqual(["bookings.read"]);

    const [membership] = await db.select().from(memberships).where(eq(memberships.id, membershipId));
    expect(membership?.status).toBe("active");
    expect(membership?.disabledAt).toBeNull();
    const assigned = await db
      .select({ roleId: membershipRoles.roleId })
      .from(membershipRoles)
      .where(eq(membershipRoles.membershipId, membershipId));
    expect(assigned.map((row) => row.roleId)).toEqual([nextRole]);
  });
});
