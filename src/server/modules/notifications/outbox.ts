import { and, eq, like, or, sql } from "drizzle-orm";

import type { Database } from "../../db/client";
import { emailDeliveries, jobs } from "../../db/schema";
import { sha256Hex } from "../../lib/crypto";
import type { RenderedEmail } from "./templates";

/** A database handle or an open transaction. */
export type Executor = Database | Parameters<Parameters<Database["transaction"]>[0]>[0];

/**
 * Records an email in `email_deliveries` (permanent dedupe) and queues its send job,
 * inside the caller's transaction. Returns the job id, or null when this exact
 * email (same dedupe key) was already queued or sent.
 */
export async function enqueueEmail(
  db: Executor,
  input: {
    orgId: string;
    template: string;
    dedupeKey: string;
    to: string;
    email: RenderedEmail;
    replyTo?: string | null;
    runAt?: Date;
  },
): Promise<string | null> {
  const [delivery] = await db
    .insert(emailDeliveries)
    .values({
      orgId: input.orgId,
      dedupeKey: input.dedupeKey,
      template: input.template,
      toEmailHash: sha256Hex(input.to.toLowerCase()),
    })
    .onConflictDoNothing({ target: emailDeliveries.dedupeKey })
    .returning({ id: emailDeliveries.id });
  if (!delivery) return null;

  const [job] = await db
    .insert(jobs)
    .values({
      kind: "email.send",
      payload: {
        deliveryId: delivery.id,
        dedupeKey: input.dedupeKey,
        to: input.to,
        subject: input.email.subject,
        html: input.email.html,
        text: input.email.text,
        ...(input.replyTo ? { replyTo: input.replyTo } : {}),
      },
      dedupeKey: input.dedupeKey,
      ...(input.runAt ? { runAt: input.runAt } : {}),
    })
    .returning({ id: jobs.id });
  return job?.id ?? null;
}

/** Queues any job kind, ignoring a duplicate that is still queued or running. */
export async function enqueueJob(
  db: Executor,
  input: { kind: string; payload: Record<string, unknown>; dedupeKey: string; runAt?: Date },
): Promise<string | null> {
  const [job] = await db
    .insert(jobs)
    .values({
      kind: input.kind,
      payload: input.payload,
      dedupeKey: input.dedupeKey,
      ...(input.runAt ? { runAt: input.runAt } : {}),
    })
    .onConflictDoNothing({
      target: jobs.dedupeKey,
      where: sql`status IN ('queued', 'running')`,
    })
    .returning({ id: jobs.id });
  return job?.id ?? null;
}

/** Cancels queued jobs whose dedupe key starts with any of the prefixes. */
export async function cancelQueuedJobs(db: Executor, prefixes: string[]): Promise<void> {
  if (prefixes.length === 0) return;
  // Prefixes are built from uuids and fixed words; escape LIKE wildcards anyway.
  const patterns = prefixes.map(
    (prefix) => `${prefix.replaceAll("\\", "\\\\").replaceAll("%", "\\%").replaceAll("_", "\\_")}%`,
  );
  await db
    .update(jobs)
    .set({ status: "cancelled", completedAt: new Date(), lockedUntil: null })
    .where(and(eq(jobs.status, "queued"), or(...patterns.map((pattern) => like(jobs.dedupeKey, pattern)))));
}
