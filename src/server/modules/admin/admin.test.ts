// @vitest-environment node

import { randomUUID } from "node:crypto";

import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { rangeLiteral } from "@/lib/booking";
import { connectTestDatabase, createBookingFixture, createContentFixture, dropBookingFixture, dropContentFixture } from "@/server/test/database";

const enabled = connectTestDatabase();

describe.skipIf(!enabled)("admin part 2", () => {
  let fixture: Awaited<ReturnType<typeof createContentFixture>>;
  let operator: Awaited<ReturnType<typeof import("../../authz/resolve").resolveActor>>;
  let db: Awaited<ReturnType<typeof import("../../db/client")["getDb"]>>;

  beforeAll(async () => {
    fixture = await createContentFixture();
    db = (await import("../../db/client")).getDb();
    const { membershipRoles, memberships, rolePermissions, roles, user } = await import("../../db/schema");
    const { resolveActor } = await import("../../authz/resolve");
    const userId = `op-${randomUUID().slice(0, 8)}`;
    const membershipId = randomUUID();
    await db.insert(user).values({ id: userId, name: "Operator", email: `${userId}@example.test` });
    await db.insert(memberships).values({ id: membershipId, orgId: fixture.orgId, userId });
    const [role] = await db
      .insert(roles)
      .values({ orgId: fixture.orgId, name: "Limited operator", normalizedName: "limited operator", description: "Limited" })
      .returning({ id: roles.id });
    await db.insert(rolePermissions).values(
      ["team.read", "team.invite", "team.manage", "roles.read", "roles.manage", "roles.assign", "bookings.read", "settings.read", "settings.update", "audit.read"].map(
        (permissionKey) => ({ roleId: role!.id, permissionKey }),
      ),
    );
    await db.insert(membershipRoles).values({ orgId: fixture.orgId, membershipId, roleId: role!.id });
    operator = await resolveActor(userId);
    fixture.userIds.push(userId);
  }, 30_000);

  afterAll(async () => {
    if (fixture) await dropContentFixture(fixture);
  });

  it("stops an operator granting, editing, disabling or changing their own access", async () => {
    const team = await import("./team");
    const rolesApi = await import("./roles");
    const { roles } = await import("../../db/schema");
    const [editor] = await db
      .select({ id: roles.id })
      .from(roles)
      .where(and(eq(roles.orgId, fixture.orgId), eq(roles.normalizedName, "editor")));
    expect(operator).toBeTruthy();
    const invite = await team.inviteMember(operator!, {
      email: `new-${randomUUID().slice(0, 6)}@example.test`,
      roleIds: [editor!.id],
    });
    expect(invite.ok).toBe(false);
    if (!invite.ok) expect(invite.message).toContain("You can't give a permission you don't have");

    const created = await rolesApi.createRole(fixture.owner, { name: "Blank", description: "", permissions: [] });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const edited = await rolesApi.updateRole(operator!, {
      id: created.id,
      name: "Blank",
      description: "",
      permissions: ["content.publish"],
    });
    expect(edited.ok).toBe(false);

    expect((await team.disableMember(operator!, fixture.owner.membershipId)).ok).toBe(false);
    expect((await team.disableMember(operator!, operator!.membershipId)).ok).toBe(false);
    expect((await team.setMemberRoles(operator!, { membershipId: operator!.membershipId, roleIds: [] })).ok).toBe(false);
  });

  it("keeps role names unique, refuses a delete in use, and expands requires", async () => {
    const rolesApi = await import("./roles");
    const first = await rolesApi.createRole(fixture.owner, { name: "Floor", description: "", permissions: ["bookings.cancel"] });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const again = await rolesApi.createRole(fixture.owner, { name: "floor", description: "", permissions: [] });
    expect(again.ok).toBe(false);
    const loaded = await rolesApi.getRole(fixture.owner, first.id);
    expect(loaded?.permissions).toContain("bookings.read");
    expect(loaded?.permissions).toContain("bookings.cancel");
    const team = await import("./team");
    await team.setMemberRoles(fixture.owner, { membershipId: operator!.membershipId, roleIds: [first.id] });
    const removed = await rolesApi.deleteRole(fixture.owner, first.id);
    expect(removed.ok).toBe(false);
    if (!removed.ok) expect(removed.message).toContain("member");
  });

  it("keeps other organisation settings when approval changes, and writes one audit row", async () => {
    const { organisations, auditLogs } = await import("../../db/schema");
    const settingsApi = await import("./settings");
    const audit = await import("./audit");
    await db
      .update(organisations)
      .set({ settings: { brand: { color: "blue" }, content: { requireApproval: true } } })
      .where(eq(organisations.id, fixture.orgId));
    const saved = await settingsApi.updateWebsiteSettings(fixture.owner, { requireApproval: false });
    expect(saved.ok).toBe(true);
    const [org] = await db.select({ settings: organisations.settings }).from(organisations).where(eq(organisations.id, fixture.orgId));
    const stored = org?.settings as { brand?: { color?: string }; content?: { requireApproval?: boolean } };
    expect(stored.brand?.color).toBe("blue");
    expect(stored.content?.requireApproval).toBe(false);
    const logs = await audit.listAuditLogs(fixture.owner, { area: "settings", page: 1 });
    expect(logs.rows.filter((row) => row.action === "settings.website")).toHaveLength(1);
    const audits = await db.select().from(auditLogs).where(eq(auditLogs.orgId, fixture.orgId));
    const website = audits.filter((row) => row.action === "settings.website");
    expect(website).toHaveLength(1);
    await expect(audit.listAuditLogs(fixture.viewer, { page: 1 })).rejects.toMatchObject({ code: "forbidden" });
  });
});

describe.skipIf(!enabled)("contacts and export", () => {
  let fixture: Awaited<ReturnType<typeof createBookingFixture>>;
  let db: Awaited<ReturnType<typeof import("../../db/client")["getDb"]>>;

  beforeAll(async () => {
    fixture = await createBookingFixture();
    db = (await import("../../db/client")).getDb();
  }, 30_000);

  afterAll(async () => {
    if (fixture) await dropBookingFixture(fixture);
    await (await import("../../db/client")).closeDb();
  });

  it("erases personal fields but keeps the booking, and refuses an upcoming call", async () => {
    const { bookings, contacts } = await import("../../db/schema");
    const contactsApi = await import("./contacts");
    const email = `ada-${randomUUID().slice(0, 6)}@example.test`;
    const [contact] = await db
      .insert(contacts)
      .values({ orgId: fixture.orgId, emailNormalized: email, name: "=Ada", company: "Analytical", role: "Founder", teamSize: "1-9" })
      .returning({ id: contacts.id });
    const start = new Date(Date.now() - 2 * 60 * 60_000);
    const end = new Date(start.getTime() + 30 * 60_000);
    await db.insert(bookings).values({
      orgId: fixture.orgId,
      reference: `CP-${randomUUID().slice(0, 4)}`,
      eventTypeId: fixture.eventTypeId,
      hostMembershipId: fixture.hostMembershipId,
      contactId: contact!.id,
      startAt: start,
      endAt: end,
      blockRange: rangeLiteral(start, end),
      active: false,
      status: "completed",
      attendeeTimezone: "Europe/London",
      answers: { prompt: "Secret notes" },
      googleEventId: randomUUID().replaceAll("-", ""),
      idempotencyKey: randomUUID(),
    });
    const erased = await contactsApi.eraseContact(fixture.owner, contact!.id);
    expect(erased.ok).toBe(true);
    const [row] = await db.select().from(contacts).where(eq(contacts.id, contact!.id));
    expect(row?.name).toBe("Erased contact");
    expect(row?.emailNormalized).toBe(`erased-${contact!.id}@invalid`);
    expect(row?.company).toBeNull();
    const [booking] = await db.select().from(bookings).where(eq(bookings.contactId, contact!.id));
    expect(booking?.status).toBe("completed");
    expect(booking?.answers).toEqual({});

    const [upcomingContact] = await db
      .insert(contacts)
      .values({ orgId: fixture.orgId, emailNormalized: `soon-${randomUUID().slice(0, 6)}@example.test`, name: "Soon" })
      .returning({ id: contacts.id });
    const soon = new Date(Date.now() + 24 * 60 * 60_000);
    const soonEnd = new Date(soon.getTime() + 30 * 60_000);
    await db.insert(bookings).values({
      orgId: fixture.orgId,
      reference: `CP-${randomUUID().slice(0, 4)}`,
      eventTypeId: fixture.eventTypeId,
      hostMembershipId: fixture.hostMembershipId,
      contactId: upcomingContact!.id,
      startAt: soon,
      endAt: soonEnd,
      blockRange: rangeLiteral(soon, soonEnd),
      active: true,
      status: "confirmed",
      attendeeTimezone: "Europe/London",
      answers: {},
      googleEventId: randomUUID().replaceAll("-", ""),
      idempotencyKey: randomUUID(),
    });
    const refused = await contactsApi.eraseContact(fixture.owner, upcomingContact!.id);
    expect(refused.ok).toBe(false);
    if (!refused.ok) expect(refused.message).toBe("Cancel their upcoming call first.");
  });

  it("escapes a leading equals sign in the export and writes one audit row", async () => {
    const { auditLogs, bookings, contacts } = await import("../../db/schema");
    const { exportBookings } = await import("../admin-ops/bookings");
    const [contact] = await db
      .insert(contacts)
      .values({ orgId: fixture.orgId, emailNormalized: `eq-${randomUUID().slice(0, 6)}@example.test`, name: "=Ada" })
      .returning({ id: contacts.id });
    const start = new Date(Date.now() - 3 * 60 * 60_000);
    const end = new Date(start.getTime() + 30 * 60_000);
    await db.insert(bookings).values({
      orgId: fixture.orgId,
      reference: `CP-${randomUUID().slice(0, 4)}`,
      eventTypeId: fixture.eventTypeId,
      hostMembershipId: fixture.hostMembershipId,
      contactId: contact!.id,
      startAt: start,
      endAt: end,
      blockRange: rangeLiteral(start, end),
      active: false,
      status: "completed",
      attendeeTimezone: "Europe/London",
      answers: {},
      googleEventId: randomUUID().replaceAll("-", ""),
      idempotencyKey: randomUUID(),
    });
    await expect(exportBookings(fixture.reader, {})).rejects.toMatchObject({ code: "forbidden" });
    const file = await exportBookings(fixture.owner, {});
    expect(file.csv).toContain("'=Ada");
    const rows = await db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.orgId, fixture.orgId), eq(auditLogs.action, "booking.export")));
    expect(rows).toHaveLength(1);

    const { exportBookingsReport } = await import("../admin-ops/bookings");
    await expect(exportBookingsReport(fixture.reader, {})).rejects.toMatchObject({ code: "forbidden" });
    const report = await exportBookingsReport(fixture.owner, {});
    expect(report.rows.map((row) => row.name)).toContain("=Ada");
    expect(report.summary.total).toBe(report.rows.length);
    expect(report.summary.completed).toBe(report.rows.filter((row) => row.status === "completed").length);
    expect(report.summary.cancelled).toBe(report.rows.filter((row) => row.status === "cancelled").length);
    const starts = report.rows.map((row) => row.startAt);
    expect([...starts].sort()).toEqual(starts);
    expect(report.truncated).toBe(false);
    const audits = await db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.orgId, fixture.orgId), eq(auditLogs.action, "booking.export")));
    expect(audits).toHaveLength(2);
    expect(audits.map((audit) => audit.summary)).toContain(`Exported ${report.rows.length} bookings as a PDF.`);
  });
});
