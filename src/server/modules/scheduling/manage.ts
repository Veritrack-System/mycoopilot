import { and, eq, isNull } from "drizzle-orm";

import { getDb } from "../../db/client";
import { bookingTokens, bookings, eventTypes } from "../../db/schema";
import { sha256Hex } from "../../lib/crypto";
import { cutoffPassed } from "./lifecycle";

export type ManagedBooking = {
  reference: string;
  status: string;
  start: string;
  end: string;
  timezone: string;
  meetUrl: string | null;
  eventSlug: string;
  canCancel: boolean;
  canReschedule: boolean;
  cancelCutoffMin: number;
  rescheduleCutoffMin: number;
};

/** Resolves a manage link to its booking id, or null when it is unknown, revoked or expired. */
export async function bookingIdForToken(token: string): Promise<string | null> {
  if (!token || token.length > 200) return null;
  const [row] = await getDb()
    .select({ bookingId: bookingTokens.bookingId, expiresAt: bookingTokens.expiresAt })
    .from(bookingTokens)
    .where(
      and(
        eq(bookingTokens.tokenHash, sha256Hex(token)),
        eq(bookingTokens.purpose, "manage"),
        isNull(bookingTokens.revokedAt),
      ),
    )
    .limit(1);
  if (!row || row.expiresAt.getTime() < Date.now()) return null;
  return row.bookingId;
}

export async function loadManagedBooking(token: string, now = new Date()): Promise<ManagedBooking | null> {
  const bookingId = await bookingIdForToken(token);
  if (!bookingId) return null;
  const [row] = await getDb()
    .select({
      reference: bookings.reference,
      status: bookings.status,
      startAt: bookings.startAt,
      endAt: bookings.endAt,
      timezone: bookings.attendeeTimezone,
      meetUrl: bookings.meetUrl,
      eventSlug: eventTypes.slug,
      cancelCutoffMin: eventTypes.cancelCutoffMin,
      rescheduleCutoffMin: eventTypes.rescheduleCutoffMin,
    })
    .from(bookings)
    .innerJoin(eventTypes, eq(eventTypes.id, bookings.eventTypeId))
    .where(eq(bookings.id, bookingId))
    .limit(1);
  if (!row) return null;
  const upcoming = row.startAt.getTime() > now.getTime();
  const live = row.status === "confirmed" || row.status === "pending_sync" || row.status === "reschedule_sync";
  return {
    reference: row.reference,
    status: row.status,
    start: row.startAt.toISOString(),
    end: row.endAt.toISOString(),
    timezone: row.timezone,
    meetUrl: row.meetUrl,
    eventSlug: row.eventSlug,
    canCancel: live && upcoming && !cutoffPassed(row.startAt, row.cancelCutoffMin, now),
    canReschedule:
      row.status === "confirmed" && upcoming && !cutoffPassed(row.startAt, row.rescheduleCutoffMin, now),
    cancelCutoffMin: row.cancelCutoffMin,
    rescheduleCutoffMin: row.rescheduleCutoffMin,
  };
}
