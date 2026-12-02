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
    return { orgId: org!.id, userId, propertyId: property!.id, propertyKey: property!.publicKey };
  });
}

/** Removes everything the fixture created (events cascade with the property and organisation). */
export async function dropAnalyticsFixture(fixture: { orgId: string; userId: string }) {
  const { getSql } = await import("../db/client");
  const sql = getSql();
  await sql.begin(async (tx) => {
    await tx`DELETE FROM analytics_properties WHERE org_id = ${fixture.orgId}`;
    await tx`DELETE FROM memberships WHERE org_id = ${fixture.orgId}`;
    await tx`DELETE FROM organisations WHERE id = ${fixture.orgId}`;
    await tx`DELETE FROM "user" WHERE id = ${fixture.userId}`;
  });
}
