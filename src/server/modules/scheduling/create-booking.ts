import { and, eq, gt, gte, inArray } from "drizzle-orm";
import { z } from "zod";

import { DISCOVERY_SLUG, googleEventId, rangeLiteral } from "@/lib/booking";
import { getDb } from "../../db/client";
import { auditLogs, bookingEvents, bookings, contacts, type BookingStatus } from "../../db/schema";
import { enqueueConversion, type ConversionTag } from "../analytics/attribution";
import { AppError } from "../../lib/errors";
import { verifyTurnstile } from "../../integrations/turnstile";
import { runJobsNow } from "../../jobs/runner";
import { enqueueJob, type Executor } from "../notifications/outbox";
import { countHostBookingsOnDate, hostDateOf, loadEventConfig, loadPublicSlots, type EventConfig } from "./availability";
import {
  ACTIVE_STATUSES,
  lockHost,
  mintManageToken,
  postgresCode,
  resendExistingBooking,
} from "./lifecycle";
import { CalendarNotConnected } from "./google-busy";
import { syncGoogleBooking } from "./sync-google";

/** How long the visitor waits for Google before we answer "pending" and finish in the background. */
const INLINE_SYNC_TIMEOUT_MS = 8_000;
/** Booking attempts allowed per email address per hour. */
const ATTEMPTS_PER_HOUR = 5;

export const createBookingInput = z.object({
  event: z.string().min(1).default(DISCOVERY_SLUG),
  start: z.string().datetime(),
  timezone: z.string().min(1).max(64),
  name: z.string().trim().min(1, "Enter your name.").max(120),
  email: z.string().trim().email("Enter a valid email address.").max(200),
  company: z.string().trim().min(1, "Enter your company.").max(160),
  role: z.string().trim().max(120).optional(),
  teamSize: z.string().trim().max(20).optional(),
  prompt: z.string().trim().min(1, "Tell us briefly what is going on.").max(1000),
  privacyAccepted: z.literal(true, { errorMap: () => ({ message: "Please confirm this to continue." }) }),
  idempotencyKey: z.string().trim().min(8).max(200),
  turnstileToken: z.string().max(4096).optional(),
});

export type CreateBookingInput = z.infer<typeof createBookingInput>;

export type CreateBookingResult = {
  status: "confirmed" | "pending" | "failed";
  reference: string;
  start: string;
  end: string;
  timezone: string;
  meetUrl: string | null;
  manageToken: string;
  /** Jobs (emails) to run before the response, so confirmations arrive immediately. */
  jobIds: string[];
};

/**
 * Public booking. Order matters:
 *  1. idempotent replay (a retried submit returns the booking it already made),
 *  2. anti-abuse (Turnstile, attempts per email),
 *  3. the time must be offered right now (fresh Google read),
 *  4. reserve under a per-host lock (daily cap, one upcoming call per email, overlap constraint),
 *  5. create the Google event inline; if Google is slow, answer "pending" and let the job finish.
 */
export async function createPublicBooking(
  input: CreateBookingInput,
  context: { ip: string | null; conversion?: ConversionTag | null },
): Promise<CreateBookingResult> {
  const start = new Date(input.start);
  if (Number.isNaN(start.getTime())) throw new AppError("validation", "Choose an available time.");
  const email = input.email.toLowerCase();
  const config = await loadEventConfig(input.event);

  const replay = await findByIdempotencyKey(config.orgId, input.idempotencyKey);
  if (replay) return replayResult(replay, start, email, input.timezone);

  await verifyTurnstile(input.turnstileToken, context.ip);
  if ((await attemptsInLastHour(config.orgId, email)) >= ATTEMPTS_PER_HOUR) {
    throw new AppError("rate_limited", "Too many booking attempts. Try again in an hour.");
  }

  const slots = await loadPublicSlots({ event: input.event, fresh: true });
  if (!slots.starts.includes(start.toISOString())) {
    throw new AppError("conflict", "That time was just taken. Choose another one.", undefined, "slot_taken");
  }

  const reserved = await reserve(input, config, start, email, context.conversion ?? null);
  if ("existingBookingId" in reserved) {
    await runJobsNow(await resendExistingBooking(reserved.existingBookingId));
    throw new AppError(
      "conflict",
      "This email already has an upcoming discovery call. We've just emailed you its details so you can reschedule or cancel it.",
      undefined,
      "already_booked",
    );
  }

  let synced: Awaited<ReturnType<typeof syncGoogleBooking>>;
  try {
    synced = await syncGoogleBooking(reserved.bookingId, { timeoutMs: INLINE_SYNC_TIMEOUT_MS });
  } catch (error) {
    // Slow or unavailable Google: the booking is held and the queued job finishes it.
    if (!(error instanceof CalendarNotConnected)) console.error("Inline calendar sync failed", error);
    synced = { status: "pending", meetUrl: null, jobIds: [] };
  }
  return {
    status: synced.status,
    reference: reserved.reference,
    start: start.toISOString(),
    end: reserved.end.toISOString(),
    timezone: input.timezone,
    meetUrl: synced.meetUrl,
    manageToken: reserved.manageToken,
    jobIds: synced.jobIds,
  };
}

type Reserved =
  | { bookingId: string; reference: string; end: Date; manageToken: string }
  | { existingBookingId: string };

async function reserve(
  input: CreateBookingInput,
  config: EventConfig,
  start: Date,
  email: string,
  conversion: ConversionTag | null,
): Promise<Reserved> {
  const end = new Date(start.getTime() + config.policy.durationMin * 60_000);
  const blockStart = new Date(start.getTime() - config.policy.bufferBeforeMin * 60_000);
  const blockEnd = new Date(end.getTime() + config.policy.bufferAfterMin * 60_000);

  try {
    return await getDb().transaction(async (tx) => {
      await lockHost(tx, config.hostMembershipId);

      // A second submit racing the first one waits on the lock, then replays here.
      const [again] = await tx
        .select({ id: bookings.id, reference: bookings.reference, endAt: bookings.endAt })
        .from(bookings)
        .where(and(eq(bookings.orgId, config.orgId), eq(bookings.idempotencyKey, input.idempotencyKey)))
        .limit(1);
      if (again) {
        return {
          bookingId: again.id,
          reference: again.reference,
          end: again.endAt,
          manageToken: await mintManageToken(tx, again.id, again.endAt),
        };
      }

      const upcoming = await upcomingBookingFor(tx, config, email);
      if (upcoming) return { existingBookingId: upcoming };

      if (config.policy.dailyCap !== null) {
        const count = await countHostBookingsOnDate(
          tx,
          config.hostMembershipId,
          hostDateOf(start, config.policy.hostTimezone),
          config.policy.hostTimezone,
        );
        if (count >= config.policy.dailyCap) {
          throw new AppError("conflict", "That day is now fully booked. Choose another day.", undefined, "day_full");
        }
      }

      const contactId = await upsertContact(tx, {
        orgId: config.orgId,
        email,
        name: input.name,
        company: input.company,
        ...(input.role ? { role: input.role } : {}),
        ...(input.teamSize ? { teamSize: input.teamSize } : {}),
      });
      const bookingId = crypto.randomUUID();
      const reference = newReference();
      await tx.insert(bookings).values({
        id: bookingId,
        orgId: config.orgId,
        reference,
        eventTypeId: config.eventTypeId,
        hostMembershipId: config.hostMembershipId,
        contactId,
        startAt: start,
        endAt: end,
        blockRange: rangeLiteral(blockStart, blockEnd),
        active: true,
        status: "pending_sync",
        attendeeTimezone: input.timezone,
        answers: {
          ...(input.role ? { role: input.role } : {}),
          ...(input.teamSize ? { "team-size": input.teamSize } : {}),
          prompt: input.prompt,
        },
        googleEventId: googleEventId(bookingId),
        idempotencyKey: input.idempotencyKey,
      });
      const manageToken = await mintManageToken(tx, bookingId, end);
      await tx.insert(bookingEvents).values({
        bookingId,
        type: "created",
        toStatus: "pending_sync",
        actorType: "public",
      });
      await tx.insert(auditLogs).values({
        orgId: config.orgId,
        actorType: "public",
        action: "booking.created",
        targetType: "booking",
        targetId: bookingId,
        summary: `Discovery call ${reference} requested.`,
      });
      // Backstop: if the inline Google call fails or times out, the job tick finishes it.
      await enqueueJob(tx, {
        kind: "booking.sync_google",
        payload: { bookingId },
        dedupeKey: `gsync:${bookingId}:1`,
        runAt: new Date(Date.now() + 30_000),
      });
      if (conversion) await enqueueConversion(tx, bookingId, conversion);
      return { bookingId, reference, end, manageToken };
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    if (postgresCode(error) === "23P01") {
      throw new AppError("conflict", "That time was just taken. Choose another one.", undefined, "slot_taken");
    }
    throw error;
  }
}

async function upcomingBookingFor(tx: Executor, config: EventConfig, email: string): Promise<string | null> {
  const [row] = await tx
    .select({ id: bookings.id })
    .from(bookings)
    .innerJoin(contacts, eq(contacts.id, bookings.contactId))
    .where(
      and(
        eq(bookings.orgId, config.orgId),
        eq(bookings.eventTypeId, config.eventTypeId),
        eq(contacts.emailNormalized, email),
        inArray(bookings.status, [...ACTIVE_STATUSES]),
        gt(bookings.startAt, new Date()),
      ),
    )
    .limit(1);
  return row?.id ?? null;
}

async function upsertContact(
  tx: Executor,
  input: { orgId: string; email: string; name: string; company: string; role?: string; teamSize?: string },
): Promise<string> {
  const [row] = await tx
    .insert(contacts)
    .values({
      orgId: input.orgId,
      emailNormalized: input.email,
      name: input.name,
      company: input.company,
      ...(input.role ? { role: input.role } : {}),
      ...(input.teamSize ? { teamSize: input.teamSize } : {}),
    })
    .onConflictDoUpdate({
      target: [contacts.orgId, contacts.emailNormalized],
      set: {
        name: input.name,
        company: input.company,
        ...(input.role ? { role: input.role } : {}),
        ...(input.teamSize ? { teamSize: input.teamSize } : {}),
        updatedAt: new Date(),
      },
    })
    .returning({ id: contacts.id });
  if (!row) throw new Error("Could not save the contact.");
  return row.id;
}

type ReplayRow = {
  id: string;
  reference: string;
  status: string;
  startAt: Date;
  endAt: Date;
  meetUrl: string | null;
  email: string;
};

async function findByIdempotencyKey(orgId: string, key: string): Promise<ReplayRow | null> {
  const [row] = await getDb()
    .select({
      id: bookings.id,
      reference: bookings.reference,
      status: bookings.status,
      startAt: bookings.startAt,
      endAt: bookings.endAt,
      meetUrl: bookings.meetUrl,
      email: contacts.emailNormalized,
    })
    .from(bookings)
    .innerJoin(contacts, eq(contacts.id, bookings.contactId))
    .where(and(eq(bookings.orgId, orgId), eq(bookings.idempotencyKey, key)))
    .limit(1);
  return row ?? null;
}

async function replayResult(
  row: ReplayRow,
  start: Date,
  email: string,
  timezone: string,
): Promise<CreateBookingResult> {
  // The same key with different details is a stale form, not a retry.
  if (row.startAt.getTime() !== start.getTime() || row.email !== email) {
    throw new AppError(
      "conflict",
      "This form was already used for another booking. Refresh the page to book again.",
      undefined,
      "stale_form",
    );
  }
  const status = row.status as BookingStatus;
  return {
    status: status === "confirmed" ? "confirmed" : status === "failed" || status === "cancelled" ? "failed" : "pending",
    reference: row.reference,
    start: row.startAt.toISOString(),
    end: row.endAt.toISOString(),
    timezone,
    meetUrl: row.meetUrl,
    manageToken: await mintManageToken(getDb(), row.id, row.endAt),
    jobIds: [],
  };
}

async function attemptsInLastHour(orgId: string, email: string): Promise<number> {
  const rows = await getDb()
    .select({ id: bookings.id })
    .from(bookings)
    .innerJoin(contacts, eq(contacts.id, bookings.contactId))
    .where(
      and(
        eq(bookings.orgId, orgId),
        eq(contacts.emailNormalized, email),
        gte(bookings.createdAt, new Date(Date.now() - 60 * 60 * 1000)),
      ),
    );
  return rows.length;
}

/** CP- plus 6 characters without look-alikes (no 0/O, 1/I/L). */
function newReference(): string {
  const alphabet = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return `CP-${[...bytes].map((byte) => alphabet[byte % alphabet.length]).join("")}`;
}

