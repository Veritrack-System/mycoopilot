import { eq } from "drizzle-orm";

import { getDb } from "../../db/client";
import { emailDeliveries } from "../../db/schema";
import { sha256Hex } from "../../lib/crypto";
import { sendEmail } from "../notifications/send";
import { bookingReminderEmail } from "../notifications/templates";
import { bookingFacts, loadBookingContext, mintManageToken } from "./lifecycle";

/**
 * Sends one reminder, only if the booking is still on and has not moved since the
 * reminder was scheduled (a reschedule bumps the version and schedules new reminders).
 * A failed send is retried by the job; a sent one is never repeated.
 */
export async function sendReminder(input: { bookingId: string; offsetMin: number; version: number }): Promise<void> {
  const db = getDb();
  const context = await loadBookingContext(db, input.bookingId);
  if (!context) return;
  const { booking } = context;
  if (booking.status !== "confirmed" && booking.status !== "reschedule_sync") return;
  if (booking.version !== input.version) return;
  if (booking.startAt.getTime() <= Date.now()) return;

  const dedupeKey = `email:reminder:${booking.id}:${input.offsetMin}:v${input.version}`;
  await db
    .insert(emailDeliveries)
    .values({
      orgId: booking.orgId,
      dedupeKey,
      template: "booking-reminder",
      toEmailHash: sha256Hex(context.contact.emailNormalized),
    })
    .onConflictDoNothing({ target: emailDeliveries.dedupeKey });
  const [delivery] = await db
    .select({ id: emailDeliveries.id, status: emailDeliveries.status })
    .from(emailDeliveries)
    .where(eq(emailDeliveries.dedupeKey, dedupeKey))
    .limit(1);
  if (!delivery || delivery.status === "sent") return;

  const token = await mintManageToken(db, booking.id, booking.endAt);
  const email = bookingReminderEmail(bookingFacts(context, token), input.offsetMin);
  const sent = await sendEmail({
    to: context.contact.emailNormalized,
    ...email,
    idempotencyKey: dedupeKey,
  });
  await db
    .update(emailDeliveries)
    .set({ status: "sent", providerMessageId: sent.id, lastEventAt: new Date() })
    .where(eq(emailDeliveries.id, delivery.id));
}
