import { and, eq, gte } from "drizzle-orm";
import { z } from "zod";

import { DISCOVERY_SLUG, googleEventId, rangeLiteral } from "@/lib/booking";
import { getDb } from "../../db/client";
import {
  auditLogs,
  bookingEvents,
  bookingTokens,
  bookings,
  contacts,
  jobs,
} from "../../db/schema";
import { AppError } from "../../lib/errors";
import { randomToken, sha256Hex } from "../../lib/crypto";
import { dateKey, localParts } from "./time";
import { countHostBookingsOnDate, hostDateOf, loadEventConfig, loadPublicSlots } from "./availability";
import { CalendarNotConnected } from "./google-busy";
import { syncGoogleBooking } from "./sync-google";

export const createBookingInput = z.object({
  event: z.string().min(1).default(DISCOVERY_SLUG),
  start: z.string().datetime(),
  timezone: z.string().min(1),
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(200),
  company: z.string().trim().min(1).max(160),
  role: z.string().trim().max(120).optional(),
  teamSize: z.string().trim().max(20).optional(),
  prompt: z.string().trim().min(1).max(1000),
  privacyAccepted: z.literal(true),
  idempotencyKey: z.string().trim().min(8).max(200),
});

export type CreateBookingInput = z.infer<typeof createBookingInput>;

export type CreateBookingResult = {
  status: "confirmed" | "pending";
  reference: string;
  start: string;
  end: string;
  timezone: string;
  meetUrl: string | null;
  manageToken: string;
};

export async function createPublicBooking(input: CreateBookingInput): Promise<CreateBookingResult> {
  const start = new Date(input.start);
  if (Number.isNaN(start.getTime())) throw new AppError("validation", "Choose an available time.");

  const day = dateKey(localParts(start, input.timezone));
  const slots = await loadPublicSlots({
    event: input.event,
    from: day,
    to: day,
    tz: input.timezone,
  });
  const offered = slots.days.some((day) => day.slots.some((slot) => slot.start === start.toISOString()));
  if (!offered) {
    throw new AppError("conflict", "That time was just taken. Choose another one.");
  }

  const config = await loadEventConfig(input.event);
  const recent = await recentBookingsForEmail(config.orgId, input.email.toLowerCase());
  if (recent >= 5) throw new AppError("rate_limited", "Too many booking attempts. Try again in an hour.");

  const reserved = await reserveBooking(input, config, start);
  let synced: Awaited<ReturnType<typeof syncGoogleBooking>>;
  try {
    synced = await syncGoogleBooking(reserved.bookingId);
  } catch (error) {
    if (!(error instanceof CalendarNotConnected)) throw error;
    synced = { meetUrl: null, status: "pending" };
  }
  if (synced.status === "failed") {
    throw new AppError("integration_unavailable", "Booking could not be confirmed. Try again shortly.");
  }
  return {
    status: synced.status === "confirmed" ? "confirmed" : "pending",
    reference: reserved.reference,
    start: start.toISOString(),
    end: reserved.end.toISOString(),
    timezone: input.timezone,
    meetUrl: synced.meetUrl,
    manageToken: reserved.manageToken,
  };
}

async function reserveBooking(
  input: CreateBookingInput,
  config: Awaited<ReturnType<typeof loadEventConfig>>,
  start: Date,
) {
  const db = getDb();
  const end = new Date(start.getTime() + config.policy.durationMin * 60_000);
  const blockStart = new Date(start.getTime() - config.policy.bufferBeforeMin * 60_000);
  const blockEnd = new Date(end.getTime() + config.policy.bufferAfterMin * 60_000);
  const email = input.email.toLowerCase();

  try {
    return await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(bookings)
        .where(and(eq(bookings.orgId, config.orgId), eq(bookings.idempotencyKey, input.idempotencyKey)))
        .limit(1);
      if (existing) {
        const manageToken = randomToken();
        await tx.insert(bookingTokens).values({
          bookingId: existing.id,
          tokenHash: sha256Hex(manageToken),
          purpose: "manage",
          expiresAt: new Date(existing.endAt.getTime() + 90 * 86_400_000),
        });
        return {
          bookingId: existing.id,
          reference: existing.reference,
          end: existing.endAt,
          manageToken,
        };
      }

      if (config.policy.dailyCap !== null) {
        const count = await countHostBookingsOnDate(
          tx,
          config.hostMembershipId,
          hostDateOf(start, config.policy.hostTimezone),
          config.policy.hostTimezone,
        );
        if (count >= config.policy.dailyCap) {
          throw new AppError("conflict", "That day is fully booked. Choose another day.");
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
      const reference = `CP-${randomToken(5).replace(/[^a-zA-Z0-9]/g, "").slice(0, 6).toUpperCase()}`;
      const manageToken = randomToken();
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
      await tx.insert(bookingTokens).values({
        bookingId,
        tokenHash: sha256Hex(manageToken),
        purpose: "manage",
        expiresAt: new Date(end.getTime() + 90 * 86_400_000),
      });
      await tx.insert(bookingEvents).values({
        bookingId,
        type: "created",
        toStatus: "pending_sync",
        actorType: "public",
      });
      await tx.insert(jobs).values({
        kind: "booking.sync_google",
        payload: { bookingId },
        dedupeKey: `gsync:${bookingId}:1`,
      });
      await tx.insert(auditLogs).values({
        orgId: config.orgId,
        actorType: "public",
        action: "booking.create",
        targetType: "booking",
        targetId: bookingId,
        summary: `Discovery call ${reference} requested.`,
      });
      return { bookingId, reference, end, manageToken };
    });
  } catch (error) {
    if (error instanceof AppError) throw error;
    if (postgresCode(error) === "23P01") {
      throw new AppError("conflict", "That time was just taken. Choose another one.");
    }
    if (postgresCode(error) === "23505") {
      const replay = await replayBooking(config.orgId, input.idempotencyKey);
      if (replay) return replay;
    }
    throw error;
  }
}

async function upsertContact(
  tx: Pick<ReturnType<typeof getDb>, "select" | "insert" | "update">,
  input: {
    orgId: string;
    email: string;
    name: string;
    company: string;
    role?: string;
    teamSize?: string;
  },
) {
  const [existing] = await tx
    .select({ id: contacts.id })
    .from(contacts)
    .where(and(eq(contacts.orgId, input.orgId), eq(contacts.emailNormalized, input.email)))
    .limit(1);
  if (existing) {
    await tx
      .update(contacts)
      .set({
        name: input.name,
        company: input.company,
        ...(input.role ? { role: input.role } : {}),
        ...(input.teamSize ? { teamSize: input.teamSize } : {}),
        updatedAt: new Date(),
      })
      .where(eq(contacts.id, existing.id));
    return existing.id;
  }
  const [created] = await tx
    .insert(contacts)
    .values({
      orgId: input.orgId,
      emailNormalized: input.email,
      name: input.name,
      company: input.company,
      ...(input.role ? { role: input.role } : {}),
      ...(input.teamSize ? { teamSize: input.teamSize } : {}),
    })
    .returning({ id: contacts.id });
  if (!created) throw new Error("Could not save the contact.");
  return created.id;
}

async function replayBooking(orgId: string, idempotencyKey: string) {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(bookings)
    .where(and(eq(bookings.orgId, orgId), eq(bookings.idempotencyKey, idempotencyKey)))
    .limit(1);
  if (!existing) return null;
  const manageToken = randomToken();
  await db.insert(bookingTokens).values({
    bookingId: existing.id,
    tokenHash: sha256Hex(manageToken),
    purpose: "manage",
    expiresAt: new Date(existing.endAt.getTime() + 90 * 86_400_000),
  });
  return {
    bookingId: existing.id,
    reference: existing.reference,
    end: existing.endAt,
    manageToken,
  };
}

async function recentBookingsForEmail(orgId: string, email: string): Promise<number> {
  const since = new Date(Date.now() - 60 * 60 * 1000);
  const rows = await getDb()
    .select({ id: bookings.id })
    .from(bookings)
    .innerJoin(contacts, eq(contacts.id, bookings.contactId))
    .where(
      and(eq(bookings.orgId, orgId), eq(contacts.emailNormalized, email), gte(bookings.createdAt, since)),
    );
  return rows.length;
}

function postgresCode(error: unknown): string | undefined {
  if (typeof error === "object" && error && "code" in error && typeof error.code === "string") {
    return error.code;
  }
  if (typeof error === "object" && error && "cause" in error) return postgresCode(error.cause);
  return undefined;
}
