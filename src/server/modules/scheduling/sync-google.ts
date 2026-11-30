import { and, eq } from "drizzle-orm";

import { allowUnverifiedSlots } from "../../env";
import { getDb } from "../../db/client";
import { bookingEvents, bookings, contacts, jobs, memberships, user } from "../../db/schema";
import { enqueueEmail } from "../../jobs/runner";
import { formatWhen } from "@/lib/booking";
import { CalendarNotConnected, calendarAccess, googleFetch } from "./google-busy";

export async function syncGoogleBooking(
  bookingId: string,
): Promise<{ meetUrl: string | null; status: "confirmed" | "pending" | "failed" }> {
  const db = getDb();
  const [booking] = await db.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
  if (!booking) return { meetUrl: null, status: "failed" };
  if (booking.status === "confirmed" && booking.meetUrl) {
    return { meetUrl: booking.meetUrl, status: "confirmed" };
  }
  if (booking.status === "failed" || booking.status === "cancelled") {
    return { meetUrl: booking.meetUrl, status: "failed" };
  }
  if (booking.status !== "pending_sync" && booking.status !== "reschedule_sync") {
    return { meetUrl: booking.meetUrl, status: booking.meetUrl ? "confirmed" : "pending" };
  }

  const access = await calendarAccess(booking.hostMembershipId).catch((error: unknown) => {
    if (error instanceof CalendarNotConnected) return null;
    throw error;
  });
  if (!access) {
    if (!allowUnverifiedSlots()) {
      await markFailed(booking.id);
      return { meetUrl: null, status: "failed" };
    }
    throw new CalendarNotConnected();
  }

  const [contact] = await db
    .select()
    .from(contacts)
    .where(eq(contacts.id, booking.contactId))
    .limit(1);
  if (!contact) throw new Error("Booking is missing its contact.");

  const event = await insertOrReadEvent(access, booking, contact.name, contact.emailNormalized);
  const meetUrl = meetLink(event);
  if (!meetUrl) return { meetUrl: null, status: "pending" };

  await notify(booking, contact.emailNormalized, contact.name, meetUrl);
  await db
    .update(bookings)
    .set({
      status: "confirmed",
      meetUrl,
      googleCalendarId: access.writeCalendarId,
      confirmedAt: new Date(),
    })
    .where(eq(bookings.id, booking.id));
  await db.insert(bookingEvents).values({
    bookingId: booking.id,
    type: "confirmed",
    fromStatus: booking.status,
    toStatus: "confirmed",
    actorType: "system",
  });
  await db
    .update(jobs)
    .set({ status: "cancelled", completedAt: new Date(), lockedUntil: null })
    .where(and(eq(jobs.dedupeKey, `gsync:${booking.id}:1`), eq(jobs.status, "queued")));
  return { meetUrl, status: "confirmed" };
}

async function insertOrReadEvent(
  access: { token: string; writeCalendarId: string },
  booking: { id: string; googleEventId: string; startAt: Date; endAt: Date; reference: string },
  name: string,
  email: string,
) {
  const calendar = encodeURIComponent(access.writeCalendarId);
  const url = `https://www.googleapis.com/calendar/v3/calendars/${calendar}/events?conferenceDataVersion=1&sendUpdates=all`;
  try {
    return await googleFetch<GoogleEvent>(access.token, url, {
      method: "POST",
      body: JSON.stringify({
        id: booking.googleEventId,
        summary: `Discovery call — ${name} × COOPilot`,
        description: `Reference ${booking.reference}`,
        start: { dateTime: booking.startAt.toISOString(), timeZone: "UTC" },
        end: { dateTime: booking.endAt.toISOString(), timeZone: "UTC" },
        attendees: [{ email }],
        conferenceData: {
          createRequest: {
            requestId: booking.id,
            conferenceSolutionKey: { type: "hangoutsMeet" },
          },
        },
        extendedProperties: { private: { coopilotBookingId: booking.id } },
      }),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (!message.includes(" 409")) throw error;
    return googleFetch<GoogleEvent>(
      access.token,
      `https://www.googleapis.com/calendar/v3/calendars/${calendar}/events/${booking.googleEventId}`,
      { method: "GET" },
    );
  }
}

async function notify(
  booking: { id: string; reference: string; startAt: Date; hostMembershipId: string; attendeeTimezone: string },
  email: string,
  name: string,
  meetUrl: string,
) {
  const when = formatWhen(booking.startAt.toISOString(), booking.attendeeTimezone);
  await enqueueEmail({
    to: email,
    subject: `Discovery call confirmed — ${booking.reference}`,
    text: `Hello ${name},\n\nYour COOPilot discovery call is confirmed for ${when}.\n\nJoin: ${meetUrl}\n\nA calendar invitation is also on its way.`,
    template: "booking-confirmed",
    entityId: booking.id,
  });
  const [host] = await getDb()
    .select({ email: user.email })
    .from(memberships)
    .innerJoin(user, eq(user.id, memberships.userId))
    .where(eq(memberships.id, booking.hostMembershipId))
    .limit(1);
  if (!host) return;
  await enqueueEmail({
    to: host.email,
    subject: `New discovery call — ${booking.reference}`,
    text: `${name} booked a discovery call for ${when}.\n\nJoin: ${meetUrl}`,
    template: "booking-new",
    entityId: booking.id,
  });
}

async function markFailed(bookingId: string) {
  await getDb()
    .update(bookings)
    .set({ status: "failed", active: false })
    .where(eq(bookings.id, bookingId));
  await getDb().insert(bookingEvents).values({
    bookingId,
    type: "failed",
    toStatus: "failed",
    actorType: "system",
  });
}

type GoogleEvent = {
  hangoutLink?: string;
  conferenceData?: { entryPoints?: { entryPointType?: string; uri?: string }[] };
};

function meetLink(event: GoogleEvent): string | null {
  if (event.hangoutLink) return event.hangoutLink;
  const video = event.conferenceData?.entryPoints?.find((point) => point.entryPointType === "video");
  return video?.uri ?? null;
}
