import { createHash } from "node:crypto";

import { eq } from "drizzle-orm";

import { getDb } from "../../db/client";
import { analyticsEvents, bookings, eventTypes } from "../../db/schema";
import { enqueueJob, type Executor } from "../notifications/outbox";
import { resolveVisitor } from "./visitor";

export const CONVERSION_JOB = "analytics.booking_confirmed";

/**
 * What the booking request knows about the visitor, for analytics only. It lives in the
 * job payload and nowhere else: never on the booking or the contact.
 */
export type ConversionTag = {
  propertyId: string;
  visitorHash: string;
  country: string | null;
  region: string | null;
  city: string | null;
  device: string;
  browser: string;
  os: string;
};

/** Null when tracking is off, the request is automated or the visitor opted out. Never throws. */
export async function conversionTag(request: Request): Promise<ConversionTag | null> {
  try {
    const visitor = await resolveVisitor(request);
    if (!visitor) return null;
    return {
      propertyId: visitor.property.id,
      visitorHash: visitor.hash.toString("hex"),
      ...visitor.geo,
      ...visitor.agent,
    };
  } catch (error) {
    console.error("Analytics visitor lookup failed", error);
    return null;
  }
}

export function conversionDedupeKey(bookingId: string): string {
  return `aevt:${bookingId}:confirmed`;
}

/**
 * Queued inside the booking transaction. It waits until the booking is confirmed; confirmBooking
 * pulls it forward so the event lands the moment the Meet link exists.
 */
export async function enqueueConversion(
  db: Executor,
  bookingId: string,
  tag: ConversionTag,
): Promise<void> {
  await enqueueJob(db, {
    kind: CONVERSION_JOB,
    payload: { bookingId, ...tag },
    dedupeKey: conversionDedupeKey(bookingId),
    runAt: new Date(Date.now() + 60_000),
  });
}

/** A stable event id per booking, so retries and replays can never count a booking twice. */
export function conversionEventId(bookingId: string): string {
  const hex = createHash("sha256").update(`booking_confirmed:${bookingId}`).digest("hex");
  // Shape it as a version-5-style UUID so it fits the uuid column.
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${((parseInt(hex[16]!, 16) & 0x3) | 0x8).toString(16)}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/**
 * Job handler. Writes `booking_confirmed` once the booking has been confirmed (even if it is
 * cancelled later: it still converted). Throws while still pending so the job retries.
 */
export async function recordBookingConfirmed(payload: Record<string, unknown>): Promise<void> {
  const bookingId = text(payload, "bookingId");
  const [booking] = await getDb()
    .select({
      status: bookings.status,
      confirmedAt: bookings.confirmedAt,
      createdAt: bookings.createdAt,
      eventType: eventTypes.slug,
    })
    .from(bookings)
    .innerJoin(eventTypes, eq(eventTypes.id, bookings.eventTypeId))
    .where(eq(bookings.id, bookingId));
  if (!booking) return;
  if (!booking.confirmedAt) {
    if (booking.status === "pending_sync" || booking.status === "needs_review") {
      throw new Error("The booking is not confirmed yet.");
    }
    return; // failed or cancelled before it was ever confirmed: not a conversion
  }

  await getDb()
    .insert(analyticsEvents)
    .values({
      propertyId: text(payload, "propertyId"),
      eventId: conversionEventId(bookingId),
      name: "booking_confirmed",
      // The moment they submitted, so the conversion sits inside the visit that produced it.
      occurredAt: booking.createdAt,
      visitorHash: Buffer.from(text(payload, "visitorHash"), "hex"),
      path: "/book",
      country: nullable(payload, "country"),
      region: nullable(payload, "region"),
      city: nullable(payload, "city"),
      device: nullable(payload, "device"),
      browser: nullable(payload, "browser"),
      os: nullable(payload, "os"),
      props: { event_type: booking.eventType },
    })
    .onConflictDoNothing({ target: [analyticsEvents.propertyId, analyticsEvents.eventId] });
}

function text(payload: Record<string, unknown>, key: string): string {
  const value = payload[key];
  if (typeof value !== "string" || !value) throw new Error(`Job payload is missing ${key}`);
  return value;
}

function nullable(payload: Record<string, unknown>, key: string): string | null {
  const value = payload[key];
  return typeof value === "string" && value ? value : null;
}
