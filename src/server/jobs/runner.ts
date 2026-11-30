import { eq } from "drizzle-orm";

import { getDb, getSql } from "../db/client";
import { jobs } from "../db/schema";
import { sha256Hex } from "../lib/crypto";
import { sendEmail } from "../modules/notifications/send";
import { nextRunAt } from "./backoff";

export type ClaimedJob = {
  id: string;
  kind: string;
  payload: Record<string, unknown>;
  attempts: number;
  maxAttempts: number;
};

type JobHandler = (job: ClaimedJob) => Promise<void>;

const handlers: Record<string, JobHandler> = {
  "email.send": async (job) => {
    await sendEmail({
      to: stringField(job.payload, "to"),
      subject: stringField(job.payload, "subject"),
      text: stringField(job.payload, "text"),
    });
  },
  "booking.sync_google": async (job) => {
    const { syncGoogleBooking } = await import("../modules/scheduling/sync-google");
    const result = await syncGoogleBooking(stringField(job.payload, "bookingId"));
    if (result.status === "pending") throw new Error("Meet link is not ready.");
  },
};

export async function runDueJobs(limit = 10): Promise<{ processed: number; remaining: number }> {
  const sql = getSql();
  const claimed = await sql<
    {
      id: string;
      kind: string;
      payload: Record<string, unknown>;
      attempts: number;
      max_attempts: number;
    }[]
  >`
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

  const db = getDb();
  for (const row of claimed) {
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
      await handler(job);
      await db
        .update(jobs)
        .set({ status: "succeeded", completedAt: new Date(), lockedUntil: null, lastError: null })
        .where(eq(jobs.id, job.id));
    } catch (error) {
      if (error instanceof Error && error.name === "CalendarNotConnected") {
        await db
          .update(jobs)
          .set({
            status: "queued",
            attempts: Math.max(0, job.attempts - 1),
            runAt: new Date(Date.now() + 15 * 60 * 1000),
            lockedUntil: null,
            lastError: error.message.slice(0, 500),
          })
          .where(eq(jobs.id, job.id));
        continue;
      }
      const message = error instanceof Error ? error.message : "Job failed";
      const dead = job.attempts >= job.maxAttempts;
      await db
        .update(jobs)
        .set(
          dead
            ? {
                status: "dead",
                runAt: new Date(),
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
    }
  }

  const remainingRows = await sql<{ count: string }[]>`
    SELECT count(*)::text AS count FROM jobs WHERE status = 'queued' AND run_at <= now()
  `;
  return { processed: claimed.length, remaining: Number(remainingRows[0]?.count ?? 0) };
}

function stringField(payload: Record<string, unknown>, key: string): string {
  const value = payload[key];
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(`Job payload is missing ${key}`);
  }
  return value;
}

export async function enqueueEmail(input: {
  to: string;
  subject: string;
  text: string;
  template: string;
  entityId: string;
}): Promise<void> {
  try {
    await getDb()
      .insert(jobs)
      .values({
        kind: "email.send",
        payload: { to: input.to, subject: input.subject, text: input.text },
        dedupeKey: `email:${input.template}:${input.entityId}:${sha256Hex(input.to).slice(0, 12)}`,
      });
  } catch (error) {
    if (postgresCode(error) === "23505") return;
    throw error;
  }
}

function postgresCode(error: unknown): string | undefined {
  if (typeof error === "object" && error && "code" in error && typeof error.code === "string") {
    return error.code;
  }
  if (typeof error === "object" && error && "cause" in error) return postgresCode(error.cause);
  return undefined;
}
