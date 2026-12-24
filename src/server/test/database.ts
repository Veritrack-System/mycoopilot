import { randomUUID } from "node:crypto";

import { loadLocalEnv } from "../scripts/load-env";

/**
 * Integration tests run against TEST_DATABASE_URL (prepared with `pnpm db:test:prepare`).
 * Call before importing anything that touches the database; returns false when it is not
 * configured, so those suites skip instead of failing.
 */
let active = false;

export function connectTestDatabase(): boolean {
  if (active) return true;
  loadLocalEnv();
  const url = process.env["TEST_DATABASE_URL"];
  // Never let tests delete rows in the development database.
  if (!url || url === process.env["DATABASE_URL"]) return false;
  process.env["DATABASE_URL"] = url;
  active = true;
  return true;
}

/** An organisation with its owner, plus one analytics property with tracking on. */
export async function createAnalyticsFixture(
  options: { allowedHosts?: string[]; timezone?: string } = {},
) {
  const { getDb } = await import("../db/client");
  const { analyticsProperties, memberships, organisations, user } = await import("../db/schema");
  const suffix = randomUUID().slice(0, 8);
  return getDb().transaction(async (tx) => {
    const userId = `test-${suffix}`;
    await tx
      .insert(user)
      .values({ id: userId, name: "Test owner", email: `${userId}@example.test` });
    const membershipId = randomUUID();
    const [org] = await tx
      .insert(organisations)
      .values({ name: `Test ${suffix}`, slug: `test-${suffix}`, ownerMembershipId: membershipId })
      .returning({ id: organisations.id });
    await tx.insert(memberships).values({ id: membershipId, orgId: org!.id, userId });
    const [property] = await tx
      .insert(analyticsProperties)
      .values({
        orgId: org!.id,
        publicKey: `t_${suffix}`,
        name: "Test site",
        canonicalHost: "coopilot.test",
        allowedHosts: options.allowedHosts ?? ["coopilot.test"],
        reportingTimezone: options.timezone ?? "Europe/London",
        trackingEnabled: true,
      })
      .returning({ id: analyticsProperties.id, publicKey: analyticsProperties.publicKey });
    return {
      orgId: org!.id,
      userId,
      membershipId,
      propertyId: property!.id,
      propertyKey: property!.publicKey,
    };
  });
}

/** An owner, two editors (content + media), a viewer (content.read), and a second org. */
export async function createContentFixture() {
  const { getDb } = await import("../db/client");
  const { resolveActor } = await import("../authz/resolve");
  const { expandPermissions, PERMISSION_KEYS } = await import("../authz/catalogue");
  const { membershipRoles, memberships, organisations, rolePermissions, roles, user } =
    await import("../db/schema");
  const suffix = randomUUID().slice(0, 8);
  const ownerUserId = `owner-${suffix}`;
  const editorAUserId = `edita-${suffix}`;
  const editorBUserId = `editb-${suffix}`;
  const viewerUserId = `view-${suffix}`;
  const otherUserId = `other-${suffix}`;
  const ownerMembershipId = randomUUID();
  const editorAMembershipId = randomUUID();
  const editorBMembershipId = randomUUID();
  const viewerMembershipId = randomUUID();
  const otherMembershipId = randomUUID();
  const created = await getDb().transaction(async (tx) => {
    await tx.insert(user).values([
      { id: ownerUserId, name: "Owner", email: `${ownerUserId}@example.test` },
      { id: editorAUserId, name: "Editor A", email: `${editorAUserId}@example.test` },
      { id: editorBUserId, name: "Editor B", email: `${editorBUserId}@example.test` },
      { id: viewerUserId, name: "Viewer", email: `${viewerUserId}@example.test` },
      { id: otherUserId, name: "Other", email: `${otherUserId}@example.test` },
    ]);
    const [org] = await tx
      .insert(organisations)
      .values({ name: `Content ${suffix}`, slug: `content-${suffix}`, ownerMembershipId })
      .returning({ id: organisations.id });
    const [otherOrg] = await tx
      .insert(organisations)
      .values({
        name: `Other ${suffix}`,
        slug: `other-${suffix}`,
        ownerMembershipId: otherMembershipId,
      })
      .returning({ id: organisations.id });
    await tx.insert(memberships).values([
      { id: ownerMembershipId, orgId: org!.id, userId: ownerUserId },
      { id: editorAMembershipId, orgId: org!.id, userId: editorAUserId },
      { id: editorBMembershipId, orgId: org!.id, userId: editorBUserId },
      { id: viewerMembershipId, orgId: org!.id, userId: viewerUserId },
      { id: otherMembershipId, orgId: otherOrg!.id, userId: otherUserId },
    ]);
    const editorPerms = expandPermissions(
      PERMISSION_KEYS.filter((key) => key.startsWith("content.") || key.startsWith("media.")),
    );
    const [editorRole] = await tx
      .insert(roles)
      .values({
        orgId: org!.id,
        name: "Editor",
        normalizedName: "editor",
        description: "Edits and publishes the website.",
      })
      .returning({ id: roles.id });
    const [viewerRole] = await tx
      .insert(roles)
      .values({
        orgId: org!.id,
        name: "Viewer",
        normalizedName: "viewer",
        description: "Reads drafts.",
      })
      .returning({ id: roles.id });
    await tx
      .insert(rolePermissions)
      .values([
        ...editorPerms.map((permissionKey) => ({ roleId: editorRole!.id, permissionKey })),
        { roleId: viewerRole!.id, permissionKey: "content.read" },
      ]);
    await tx.insert(membershipRoles).values([
      { orgId: org!.id, membershipId: editorAMembershipId, roleId: editorRole!.id },
      { orgId: org!.id, membershipId: editorBMembershipId, roleId: editorRole!.id },
      { orgId: org!.id, membershipId: viewerMembershipId, roleId: viewerRole!.id },
    ]);
    return { orgId: org!.id, otherOrgId: otherOrg!.id };
  });
  const [owner, editorA, editorB, viewer, other] = await Promise.all([
    resolveActor(ownerUserId),
    resolveActor(editorAUserId),
    resolveActor(editorBUserId),
    resolveActor(viewerUserId),
    resolveActor(otherUserId),
  ]);
  if (!owner || !editorA || !editorB || !viewer || !other) {
    throw new Error("Could not resolve content fixture actors.");
  }
  return {
    orgId: created.orgId,
    otherOrgId: created.otherOrgId,
    userIds: [ownerUserId, editorAUserId, editorBUserId, viewerUserId, otherUserId],
    owner,
    editorA,
    editorB,
    viewer,
    other,
  };
}

/** Owner, an operator (bookings.*), a reader (bookings.read), a schedule and a discovery event. */
export async function createBookingFixture() {
  const { getDb } = await import("../db/client");
  const { resolveActor } = await import("../authz/resolve");
  const { expandPermissions } = await import("../authz/catalogue");
  const {
    eventTypes,
    membershipRoles,
    memberships,
    organisations,
    rolePermissions,
    roles,
    scheduleRules,
    schedules,
    user,
  } = await import("../db/schema");
  const suffix = randomUUID().slice(0, 8);
  const ownerUserId = `book-owner-${suffix}`;
  const operatorUserId = `book-op-${suffix}`;
  const readerUserId = `book-read-${suffix}`;
  const blockedUserId = `book-block-${suffix}`;
  const otherUserId = `book-other-${suffix}`;
  const ownerMembershipId = randomUUID();
  const operatorMembershipId = randomUUID();
  const readerMembershipId = randomUUID();
  const blockedMembershipId = randomUUID();
  const otherMembershipId = randomUUID();
  const scheduleId = randomUUID();
  const created = await getDb().transaction(async (tx) => {
    await tx.insert(user).values([
      { id: ownerUserId, name: "Owner", email: `${ownerUserId}@example.test` },
      { id: operatorUserId, name: "Operator", email: `${operatorUserId}@example.test` },
      { id: readerUserId, name: "Reader", email: `${readerUserId}@example.test` },
      { id: blockedUserId, name: "Blocked", email: `${blockedUserId}@example.test` },
      { id: otherUserId, name: "Other", email: `${otherUserId}@example.test` },
    ]);
    const [org] = await tx
      .insert(organisations)
      .values({ name: `Bookings ${suffix}`, slug: `bookings-${suffix}`, ownerMembershipId })
      .returning({ id: organisations.id });
    const [otherOrg] = await tx
      .insert(organisations)
      .values({
        name: `Other ${suffix}`,
        slug: `bookings-other-${suffix}`,
        ownerMembershipId: otherMembershipId,
      })
      .returning({ id: organisations.id });
    await tx.insert(memberships).values([
      { id: ownerMembershipId, orgId: org!.id, userId: ownerUserId },
      { id: operatorMembershipId, orgId: org!.id, userId: operatorUserId },
      { id: readerMembershipId, orgId: org!.id, userId: readerUserId },
      { id: blockedMembershipId, orgId: org!.id, userId: blockedUserId },
      { id: otherMembershipId, orgId: otherOrg!.id, userId: otherUserId },
    ]);
    const operatorPerms = expandPermissions([
      "bookings.read",
      "bookings.update",
      "bookings.cancel",
      "bookings.reschedule",
    ]);
    const [operatorRole] = await tx
      .insert(roles)
      .values({
        orgId: org!.id,
        name: "Operator",
        normalizedName: "operator",
        description: "Runs bookings.",
      })
      .returning({ id: roles.id });
    const [readerRole] = await tx
      .insert(roles)
      .values({
        orgId: org!.id,
        name: "Reader",
        normalizedName: "reader",
        description: "Reads bookings.",
      })
      .returning({ id: roles.id });
    const [blockedRole] = await tx
      .insert(roles)
      .values({
        orgId: org!.id,
        name: "Blocked",
        normalizedName: "blocked",
        description: "No booking access.",
      })
      .returning({ id: roles.id });
    await tx
      .insert(rolePermissions)
      .values([
        ...operatorPerms.map((permissionKey) => ({ roleId: operatorRole!.id, permissionKey })),
        { roleId: readerRole!.id, permissionKey: "bookings.read" },
        { roleId: blockedRole!.id, permissionKey: "overview.read" },
      ]);
    await tx.insert(membershipRoles).values([
      { orgId: org!.id, membershipId: operatorMembershipId, roleId: operatorRole!.id },
      { orgId: org!.id, membershipId: readerMembershipId, roleId: readerRole!.id },
      { orgId: org!.id, membershipId: blockedMembershipId, roleId: blockedRole!.id },
    ]);
    await tx.insert(schedules).values({
      id: scheduleId,
      orgId: org!.id,
      name: "Discovery hours",
      timezone: "Europe/London",
    });
    await tx.insert(scheduleRules).values(
      [1, 2, 3, 4, 5].map((weekday) => ({
        scheduleId,
        weekday,
        startLocal: "09:00",
        endLocal: "17:00",
      })),
    );
    const [event] = await tx
      .insert(eventTypes)
      .values({
        orgId: org!.id,
        slug: "discovery-call",
        title: "Discovery call",
        description: "A 30-minute call.",
        durationMin: 30,
        slotStepMin: 30,
        bufferBeforeMin: 0,
        bufferAfterMin: 0,
        minNoticeMin: 0,
        horizonDays: 21,
        dailyCap: null,
        cancelCutoffMin: 60,
        rescheduleCutoffMin: 60,
        reminderOffsetsMin: [60],
        intakeQuestions: [
          { id: "role", label: "Role", type: "text", required: false, maxLength: 120 },
        ],
        hostMembershipId: ownerMembershipId,
        scheduleId,
      })
      .returning({ id: eventTypes.id });
    return { orgId: org!.id, otherOrgId: otherOrg!.id, eventTypeId: event!.id };
  });
  const [owner, operator, reader, blocked, other] = await Promise.all([
    resolveActor(ownerUserId),
    resolveActor(operatorUserId),
    resolveActor(readerUserId),
    resolveActor(blockedUserId),
    resolveActor(otherUserId),
  ]);
  if (!owner || !operator || !reader || !blocked || !other) {
    throw new Error("Could not resolve booking fixture actors.");
  }
  return {
    ...created,
    scheduleId,
    hostMembershipId: ownerMembershipId,
    userIds: [ownerUserId, operatorUserId, readerUserId, blockedUserId, otherUserId],
    owner,
    operator,
    reader,
    blocked,
    other,
  };
}

export async function dropBookingFixture(fixture: {
  orgId: string;
  otherOrgId: string;
  userIds: string[];
}) {
  const { getSql } = await import("../db/client");
  const sql = getSql();
  await sql.begin(async (tx) => {
    for (const orgId of [fixture.orgId, fixture.otherOrgId]) {
      await tx`DELETE FROM jobs WHERE dedupe_key IN (SELECT dedupe_key FROM email_deliveries WHERE org_id = ${orgId})`;
      await tx`DELETE FROM jobs WHERE payload->>'bookingId' IN (SELECT id::text FROM bookings WHERE org_id = ${orgId})`;
      await tx`DELETE FROM email_deliveries WHERE org_id = ${orgId}`;
      await tx`DELETE FROM audit_logs WHERE org_id = ${orgId}`;
      await tx`DELETE FROM bookings WHERE org_id = ${orgId} OR event_type_id IN (SELECT id FROM event_types WHERE org_id = ${orgId})`;
      await tx`DELETE FROM contacts WHERE org_id = ${orgId}`;
      await tx`DELETE FROM event_types WHERE org_id = ${orgId}`;
      await tx`DELETE FROM schedule_rules WHERE schedule_id IN (SELECT id FROM schedules WHERE org_id = ${orgId})`;
      await tx`DELETE FROM schedule_overrides WHERE schedule_id IN (SELECT id FROM schedules WHERE org_id = ${orgId})`;
      await tx`DELETE FROM schedules WHERE org_id = ${orgId}`;
      await tx`DELETE FROM membership_roles WHERE org_id = ${orgId}`;
      await tx`DELETE FROM role_permissions WHERE role_id IN (SELECT id FROM roles WHERE org_id = ${orgId})`;
      await tx`DELETE FROM roles WHERE org_id = ${orgId}`;
      await tx`DELETE FROM memberships WHERE org_id = ${orgId}`;
      await tx`DELETE FROM organisations WHERE id = ${orgId}`;
    }
    for (const userId of fixture.userIds) {
      await tx`DELETE FROM "user" WHERE id = ${userId}`;
    }
  });
}

export async function dropContentFixture(fixture: {
  orgId: string;
  otherOrgId: string;
  userIds: string[];
}) {
  const { getSql } = await import("../db/client");
  const sql = getSql();
  await sql.begin(async (tx) => {
    for (const orgId of [fixture.orgId, fixture.otherOrgId]) {
      await tx`DELETE FROM audit_logs WHERE org_id = ${orgId}`;
      await tx`DELETE FROM content_revisions WHERE document_id IN (SELECT id FROM content_documents WHERE org_id = ${orgId})`;
      await tx`DELETE FROM content_documents WHERE org_id = ${orgId}`;
      await tx`DELETE FROM media_assets WHERE org_id = ${orgId}`;
      await tx`DELETE FROM membership_roles WHERE org_id = ${orgId}`;
      await tx`DELETE FROM role_permissions WHERE role_id IN (SELECT id FROM roles WHERE org_id = ${orgId})`;
      await tx`DELETE FROM roles WHERE org_id = ${orgId}`;
      await tx`DELETE FROM memberships WHERE org_id = ${orgId}`;
      await tx`DELETE FROM organisations WHERE id = ${orgId}`;
    }
    for (const userId of fixture.userIds) {
      await tx`DELETE FROM "user" WHERE id = ${userId}`;
    }
  });
}

/** Removes everything the fixture created (events cascade with the property and organisation). */
export async function dropAnalyticsFixture(fixture: { orgId: string; userId: string }) {
  const { getSql } = await import("../db/client");
  const sql = getSql();
  await sql.begin(async (tx) => {
    await tx`DELETE FROM audit_logs WHERE org_id = ${fixture.orgId}`;
    await tx`DELETE FROM analytics_properties WHERE org_id = ${fixture.orgId}`;
    await tx`DELETE FROM memberships WHERE org_id = ${fixture.orgId}`;
    await tx`DELETE FROM organisations WHERE id = ${fixture.orgId}`;
    await tx`DELETE FROM "user" WHERE id = ${fixture.userId}`;
  });
}
