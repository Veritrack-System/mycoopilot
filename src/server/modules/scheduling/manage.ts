import { and, eq, isNull } from "drizzle-orm";

import { getDb } from "../../db/client";
import { bookingTokens, bookings } from "../../db/schema";
import { sha256Hex } from "../../lib/crypto";

export type ManagedBooking = {
  reference: string;
  status: string;
  start: string;
  end: string;
  timezone: string;
  meetUrl: string | null;
};

export async function loadManagedBooking(token: string): Promise<ManagedBooking | null> {
  const [row] = await getDb()
    .select({
      reference: bookings.reference,
      status: bookings.status,
      startAt: bookings.startAt,
      endAt: bookings.endAt,
      timezone: bookings.attendeeTimezone,
      meetUrl: bookings.meetUrl,
      expiresAt: bookingTokens.expiresAt,
    })
    .from(bookingTokens)
    .innerJoin(bookings, eq(bookings.id, bookingTokens.bookingId))
    .where(
      and(
        eq(bookingTokens.tokenHash, sha256Hex(token)),
        eq(bookingTokens.purpose, "manage"),
        isNull(bookingTokens.revokedAt),
      ),
    )
    .limit(1);
  if (!row || row.expiresAt.getTime() < Date.now()) return null;
  return {
    reference: row.reference,
    status: row.status,
    start: row.startAt.toISOString(),
    end: row.endAt.toISOString(),
    timezone: row.timezone,
    meetUrl: row.meetUrl,
  };
}
