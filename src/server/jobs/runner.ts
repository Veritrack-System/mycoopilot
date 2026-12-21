import { eq } from "drizzle-orm";

import { getDb, getSql } from "../db/client";
import { emailDeliveries, jobs } from "../db/schema";
import { sendEmail } from "../modules/notifications/send";
import { nextRunAt } from "./backoff";

export type ClaimedJob = {
  id: string;
  kind: string;
  payload: Record<string, unknown>;
  attempts: number;
  maxAttempts: number;
};

type JobHandler = {
  run: (job: ClaimedJob) => Promise<void>;
  /** Called once when the job gives up for good. */
  onDead?: (job: ClaimedJob, error: string) => Promise<void>;
};

const handlers: Record<string, JobHandler> = {
  "email.send": {
    run: async (job) => {
      const deliveryId = optionalString(job.payload, "deliveryId");
      const replyTo = optionalString(job.payload, "replyTo");
      const html = optionalString(job.payload, "html");
      const idempotencyKey = optionalString(job.payload, "dedupeKey");
      const sent = await sendEmail({
        to: stringField(job.payload, "to"),
        subject: stringField(job.payload, "subject"),
        text: stringField(job.payload, "text"),
        ...(html ? { html } : {}),
        ...(replyTo ? { replyTo } : {}),
        ...(idempotencyKey ? { idempotencyKey } : {}),
      });
      if (deliveryId) {
        await getDb()
          .update(emailDeliveries)
          .set({ status: "sent", providerMessageId: sent.id, lastEventAt: new Date(), error: null })
          .where(eq(emailDeliveries.id, deliveryId));
      }
    },
    onDead: async (job, error) => {
      const deliveryId = optionalString(job.payload, "deliveryId");
      if (!deliveryId) return;
      await getDb()
        .update(emailDeliveries)
        .set({ status: "failed", error: error.slice(0, 500), lastEventAt: new Date() })
        .where(eq(emailDeliveries.id, deliveryId));
    },
  },
  "booking.sync_google": {
    run: async (job) => {
      const { syncGoogleBooking } = await import("../modules/scheduling/sync-google");
      const result = await syncGoogleBooking(stringField(job.payload, "bookingId"));
      if (result.jobIds.length > 0) await runJobsNow(result.jobIds);
      if (result.status === "pending") throw new Error("Meet link is not ready yet.");
    },
    onDead: async (job, error) => {
      const { flagForReview } = await import("../modules/scheduling/lifecycle");
      const ids = await flagForReview(
        stringField(job.payload, "bookingId"),
        `The calendar event could not be confirmed after several tries. Last error: ${error}`,
      );
      await runJobsNow(ids);
    },
  },
  "booking.patch_google": {
    run: async (job) => {
      const { patchGoogleEvent } = await import("../modules/scheduling/sync-google");
      const ids = await patchGoogleEvent(
        stringField(job.payload, "bookingId"),
        numberField(job.payload, "version"),
      );
      if (ids.length > 0) await runJobsNow(ids);
    },
    onDead: async (job, error) => {
      const { flagForReview } = await import("../modules/scheduling/lifecycle");
      await runJobsNow(
        await flagForReview(
          stringField(job.payload, "bookingId"),
          `The new time could not be saved to Google Calendar. Last error: ${error}`,
        ),
      );
    },
  },
  "booking.delete_google": {
    run: async (job) => {
      const { deleteGoogleEvent } = await import("../modules/scheduling/sync-google");
      await deleteGoogleEvent(stringField(job.payload, "bookingId"));
    },
  },
  "booking.reminder": {
    run: async (job) => {
      const { sendReminder } = await import("../modules/scheduling/reminders");
      await sendReminder({
        bookingId: stringField(job.payload, "bookingId"),
        offsetMin: numberField(job.payload, "offsetMin"),
        version: numberField(job.payload, "version"),
      });
    },
  },
  "analytics.booking_confirmed": {
    run: async (job) => {
      const { recordBookingConfirmed } = await import("../modules/analytics/attribution");
      await recordBookingConfirmed(job.payload);
    },
  },
  "content.migrate": {
    run: async () => {
      const { applyContentMigrations } = await import("../modules/content/migrate");
      await applyContentMigrations();
    },
  },
  "analytics.housekeeping": {
    run: async () => {
      const { runAnalyticsHousekeeping } = await import("../modules/analytics/housekeeping");
      await runAnalyticsHousekeeping();
    },
  },
  "booking.settle_calls": {
    run: async () => {
      const { settleFinishedCalls } = await import("../modules/scheduling/attendance");
      const ids = await settleFinishedCalls();
      if (ids.length > 0) await runJobsNow(ids);
    },
  },
  "calendar.reconcile": {
    run: async () => {
      const { reconcileUpcoming } = await import("../modules/scheduling/sync-google");
      const ids = await reconcileUpcoming();
      if (ids.length > 0) await runJobsNow(ids);
    },
  },
};

type ClaimedRow = {
  id: string;
  kind: string;
  payload: Record<string, unknown>;
  attempts: number;
  max_attempts: number;
};

/** Claims and runs due jobs (the tick and the dev worker call this). */
export async function runDueJobs(limit = 10): Promise<{ processed: number; remaining: number }> {
  const sql = getSql();
  const claimed = await sql<ClaimedRow[]>`
    UPDATE jobs
    SET status = 'running', attempts = attempts + 1, locked_until = now() + interval '2 minutes'
    WHERE id IN (
      SELECT id FROM jobs
      WHERE (status = 'queued' AND run_at <= now())
         OR (status = 'running' AND locked_until < now())
      ORDER BY run_at
      LIMIT ${limit}
      FOR UPDATE SKIP LOCKED
    )
    RETURNING id, kind, payload, attempts, max_attempts
  `;
  for (const row of claimed) await execute(row);

  const remainingRows = await sql<{ count: string }[]>`
    SELECT count(*)::text AS count FROM jobs WHERE status = 'queued' AND run_at <= now()
  `;
  return { processed: claimed.length, remaining: Number(remainingRows[0]?.count ?? 0) };
}

/**
 * Runs specific queued jobs right now, in parallel, regardless of `run_at`. Used straight
 * after a booking change so emails arrive immediately; the tick is only the backstop.
 * Jobs another worker already claimed are skipped.
 */
export async function runJobsNow(ids: string[]): Promise<void> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return;
  const sql = getSql();
  const claimed = await sql<ClaimedRow[]>`
    UPDATE jobs
    SET status = 'running', attempts = attempts + 1, locked_until = now() + interval '2 minutes'
    WHERE id IN (
      SELECT id FROM jobs
      WHERE id = ANY(${unique}::uuid[]) AND status = 'queued'
        AND kind IN ('email.send', 'booking.delete_google', 'booking.patch_google', 'analytics.booking_confirmed')
      FOR UPDATE SKIP LOCKED
    )
    RETURNING id, kind, payload, attempts, max_attempts
  `;
  await Promise.all(claimed.map((row) => execute(row)));
}

/**
 * Runs just-queued jobs inside the request so emails go out now. Never throws: if it
 * fails, the job stays queued and the tick retries it. Skipped in tests.
 */
export async function deliverNow(
  ids: Array<string | null | undefined>,
  label: string,
): Promise<void> {
  const ready = ids.filter((id): id is string => Boolean(id));
  if (ready.length === 0 || process.env["NODE_ENV"] === "test") return;
  await runJobsNow(ready).catch((error: unknown) => console.error(`${label} failed`, error));
}

/**
 * Queues the recurring jobs: the calendar check and the after-call Meet check every
 * 5 minutes, analytics housekeeping daily, and any content migrations shipped in a deploy
 * (checked hourly; a no-op once applied). Each tick (about every minute) calls this;
 * the dedupe key keeps one job per 5-minute bucket.
 */
export async function scheduleRecurringJobs(now = new Date()): Promise<void> {
  const bucket = new Date(Math.floor(now.getTime() / 300_000) * 300_000).toISOString();
  const day = now.toISOString().slice(0, 10);
  const hour = now.toISOString().slice(0, 13);
  await getDb()
    .insert(jobs)
    .values([
      { kind: "calendar.reconcile", payload: {}, dedupeKey: `recon:${bucket}` },
      { kind: "booking.settle_calls", payload: {}, dedupeKey: `settle:${bucket}` },
      { kind: "analytics.housekeeping", payload: {}, dedupeKey: `analytics:housekeeping:${day}` },
      { kind: "content.migrate", payload: {}, dedupeKey: `content:migrate:${hour}` },
    ])
    .onConflictDoNothing();
}

async function execute(row: ClaimedRow): Promise<void> {
  const db = getDb();
  const job: ClaimedJob = {
    id: row.id,
    kind: row.kind,
    payload: row.payload ?? {},
    attempts: row.attempts,
    maxAttempts: row.max_attempts,
  };
  const handler = handlers[job.kind];
  try {
    if (!handler) throw new Error(`No handler for job kind ${job.kind}`);
    await handler.run(job);
    await db
      .update(jobs)
      .set({ status: "succeeded", completedAt: new Date(), lockedUntil: null, lastError: null })
      .where(eq(jobs.id, job.id));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Job failed";
    if (error instanceof Error && error.name === "CalendarNotConnected") {
      // Not the job's fault: wait for the calendar to be reconnected without burning attempts.
      await db
        .update(jobs)
        .set({
          status: "queued",
          attempts: Math.max(0, job.attempts - 1),
          runAt: new Date(Date.now() + 15 * 60 * 1000),
          lockedUntil: null,
          lastError: message.slice(0, 500),
        })
        .where(eq(jobs.id, job.id));
      return;
    }
    const dead = job.attempts >= job.maxAttempts;
    await db
      .update(jobs)
      .set(
        dead
          ? {
              status: "dead",
              lockedUntil: null,
              lastError: message.slice(0, 500),
              completedAt: new Date(),
            }
          : {
              status: "queued",
              runAt: nextRunAt(job.attempts, new Date()),
              lockedUntil: null,
              lastError: message.slice(0, 500),
            },
      )
      .where(eq(jobs.id, job.id));
    if (dead && handler?.onDead) {
      await handler.onDead(job, message).catch((hookError: unknown) => {
        console.error(`onDead failed for job ${job.id}`, hookError);
      });
    }
  }
}

function stringField(payload: Record<string, unknown>, key: string): string {
  const value = payload[key];
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(`Job payload is missing ${key}`);
  }
  return value;
}

function optionalString(payload: Record<string, unknown>, key: string): string | undefined {
  const value = payload[key];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function numberField(payload: Record<string, unknown>, key: string): number {
  const value = payload[key];
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`Job payload is missing ${key}`);
  }
  return value;
}
