import { and, desc, eq, gt, like, sql } from "drizzle-orm";

import type { Actor } from "../../authz/resolve";
import { getDb } from "../../db/client";
import { bookings, calendarConnections, calendarSelections, emailDeliveries, jobs } from "../../db/schema";
import { getServerEnv } from "../../env";
import { deliverNow } from "../../jobs/runner";
import { writeAudit } from "../../lib/audit";
import { decryptSecret } from "../../lib/crypto";
import { enqueueEmail } from "../notifications/outbox";
import { testInboxEmail } from "../notifications/templates";
import { need, refuse, type Refusal } from "./access";

const EMAIL_STATUSES = ["sent", "delivered", "bounced", "failed", "queued"] as const;

function orgJobs(orgId: string) {
  return sql`(
    ${jobs.dedupeKey} in (select ${emailDeliveries.dedupeKey} from ${emailDeliveries} where ${emailDeliveries.orgId} = ${orgId})
    or ${jobs.payload}->>'bookingId' in (select ${bookings.id}::text from ${bookings} where ${bookings.orgId} = ${orgId})
  )`;
}

export async function getIntegrations(actor: Actor) {
  need(actor, "integrations.read");
  const db = getDb();
  const connections = await db
    .select()
    .from(calendarConnections)
    .where(eq(calendarConnections.orgId, actor.orgId))
    .orderBy(desc(calendarConnections.createdAt));
  const connection = connections.find((row) => row.status === "connected") ?? connections[0] ?? null;
  const calendars = connection
    ? await db
        .select({
          id: calendarSelections.calendarId,
          summary: calendarSelections.summary,
          checkConflicts: calendarSelections.checkConflicts,
          isWriteTarget: calendarSelections.isWriteTarget,
        })
        .from(calendarSelections)
        .where(eq(calendarSelections.connectionId, connection.id))
    : [];
  const googleStatus = !connection
    ? "not_connected"
    : connection.status === "reconnect_required"
      ? "reconnect"
      : connection.lastError
        ? "error"
        : "connected";

  const deliveries = await db
    .select({ status: emailDeliveries.status })
    .from(emailDeliveries)
    .where(eq(emailDeliveries.orgId, actor.orgId))
    .orderBy(desc(emailDeliveries.createdAt))
    .limit(20);
  const emailCounts = Object.fromEntries(EMAIL_STATUSES.map((status) => [status, 0])) as Record<
    (typeof EMAIL_STATUSES)[number],
    number
  >;
  for (const row of deliveries) {
    if (row.status in emailCounts) emailCounts[row.status as keyof typeof emailCounts] += 1;
  }

  const counts = await db
    .select({ status: jobs.status, total: sql<number>`count(*)::int` })
    .from(jobs)
    .where(orgJobs(actor.orgId))
    .groupBy(jobs.status);
  const dead = await db
    .select({
      id: jobs.id,
      kind: jobs.kind,
      lastError: jobs.lastError,
      createdAt: jobs.createdAt,
    })
    .from(jobs)
    .where(and(eq(jobs.status, "dead"), orgJobs(actor.orgId)))
    .orderBy(desc(jobs.createdAt))
    .limit(20);

  return {
    google: {
      status: googleStatus as "connected" | "reconnect" | "not_connected" | "error",
      email: connection?.googleEmail ?? null,
      lastCheck: connection?.lastSyncAt?.toISOString() ?? null,
      lastError: connection?.lastError ?? null,
      calendars,
    },
    email: {
      from: getServerEnv().EMAIL_FROM ?? "Not configured",
      counts: emailCounts,
    },
    jobs: {
      counts: Object.fromEntries(counts.map((row) => [row.status, row.total])),
      dead: dead.map((row) => ({ ...row, createdAt: row.createdAt.toISOString() })),
    },
    canManage: actor.permissions.has("integrations.manage"),
    canRetry: actor.permissions.has("settings.update"),
  };
}

export async function setCalendarSelections(
  actor: Actor,
  input: { calendarIds: string[] },
): Promise<{ ok: true } | Refusal> {
  if (!actor.permissions.has("integrations.manage")) {
    return refuse("forbidden", "You don't have permission to manage integrations.");
  }
  const db = getDb();
  const [connection] = await db
    .select({ id: calendarConnections.id })
    .from(calendarConnections)
    .where(eq(calendarConnections.orgId, actor.orgId))
    .limit(1);
  if (!connection) return refuse("not_connected", "Calendar isn't connected.");
  const selected = new Set(input.calendarIds);
  await db.transaction(async (tx) => {
    const rows = await tx
      .select({ id: calendarSelections.id, calendarId: calendarSelections.calendarId })
      .from(calendarSelections)
      .where(eq(calendarSelections.connectionId, connection.id));
    for (const row of rows) {
      await tx
        .update(calendarSelections)
        .set({ checkConflicts: selected.has(row.calendarId) })
        .where(eq(calendarSelections.id, row.id));
    }
    await writeAudit(tx, actor, {
      action: "integration.calendars",
      targetType: "calendar_connection",
      targetId: connection.id,
      summary: "Updated which calendars count as busy.",
      diff: { after: { calendarIds: [...selected] } },
    });
  });
  return { ok: true };
}

export async function disconnectGoogle(actor: Actor): Promise<{ ok: true } | Refusal> {
  if (!actor.permissions.has("integrations.manage")) {
    return refuse("forbidden", "You don't have permission to manage integrations.");
  }
  const db = getDb();
  const [connection] = await db
    .select()
    .from(calendarConnections)
    .where(eq(calendarConnections.orgId, actor.orgId))
    .limit(1);
  if (!connection) return refuse("not_connected", "Calendar isn't connected.");
  const env = getServerEnv();
  if (env.TOKEN_ENCRYPTION_KEY) {
    try {
      const refresh = decryptSecret(
        { ciphertext: Buffer.from(connection.refreshTokenCt), iv: Buffer.from(connection.refreshTokenIv) },
        env.TOKEN_ENCRYPTION_KEY,
      );
      await fetch("https://oauth2.googleapis.com/revoke", {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token: refresh }),
      });
    } catch {
      // A bad token still leaves the connection. Deleting it is what stops the calendar here.
    }
  }
  await db.transaction(async (tx) => {
    await tx.delete(calendarConnections).where(eq(calendarConnections.id, connection.id));
    await writeAudit(tx, actor, {
      action: "integration.disconnect",
      targetType: "calendar_connection",
      targetId: connection.id,
      summary: `Disconnected Google Calendar for ${connection.googleEmail}.`,
    });
  });
  return { ok: true };
}

export async function sendTestEmail(actor: Actor): Promise<{ ok: true } | Refusal> {
  if (!actor.permissions.has("integrations.manage")) {
    return refuse("forbidden", "You don't have permission to manage integrations.");
  }
  const db = getDb();
  const [recent] = await db
    .select({ id: jobs.id })
    .from(jobs)
    .where(
      and(
        like(jobs.dedupeKey, `email-test:${actor.membershipId}:%`),
        gt(jobs.createdAt, new Date(Date.now() - 60_000)),
      ),
    )
    .limit(1);
  if (recent) return refuse("rate_limited", "Wait a minute before sending another test email.");
  const jobId = await db.transaction(async (tx) => {
    const queued = await enqueueEmail(tx, {
      orgId: actor.orgId,
      template: "test",
      dedupeKey: `email-test:${actor.membershipId}:${Date.now()}`,
      to: actor.email,
      email: testInboxEmail(actor.name),
    });
    await writeAudit(tx, actor, {
      action: "integration.test_email",
      targetType: "membership",
      targetId: actor.membershipId,
      summary: `Sent a test email to ${actor.email}.`,
    });
    return queued;
  });
  await deliverNow([jobId], "Test email");
  return { ok: true };
}

export async function retryDeadJob(actor: Actor, id: string): Promise<{ ok: true } | Refusal> {
  if (!actor.permissions.has("settings.update")) {
    return refuse("forbidden", "You don't have permission to retry a job.");
  }
  const db = getDb();
  const [job] = await db
    .select({ id: jobs.id, status: jobs.status, kind: jobs.kind })
    .from(jobs)
    .where(and(eq(jobs.id, id), eq(jobs.status, "dead"), orgJobs(actor.orgId)))
    .limit(1);
  if (!job) return refuse("not_found", "That job isn't waiting to be retried.");
  await db.transaction(async (tx) => {
    await tx
      .update(jobs)
      .set({ status: "queued", attempts: 0, lastError: null, lockedUntil: null, runAt: new Date(), completedAt: null })
      .where(eq(jobs.id, job.id));
    await writeAudit(tx, actor, {
      action: "job.retry",
      targetType: "job",
      targetId: job.id,
      summary: `Queued ${job.kind} to run again.`,
    });
  });
  await deliverNow([job.id], "Job retry");
  return { ok: true };
}
