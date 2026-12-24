import { and, eq, gt } from "drizzle-orm";

import { allowUnverifiedSlots } from "../../env";
import { getDb } from "../../db/client";
import { bookings } from "../../db/schema";
import {
  CalendarNotConnected,
  GoogleApiError,
  calendarAccess,
  clearBusyCache,
  googleFetch,
  type CalendarAccess,
} from "./google-busy";
import {
  adoptHostMove,
  bookingFacts,
  cancelBooking,
  completeReschedule,
  confirmBooking,
  failBooking,
  flagForReview,
  loadBookingContext,
  recordAttendeeResponse,
  type AttendeeResponse,
  type BookingContext,
} from "./lifecycle";

type GoogleEvent = {
  status?: string;
  hangoutLink?: string;
  start?: { dateTime?: string };
  end?: { dateTime?: string };
  attendees?: { email?: string; responseStatus?: string; self?: boolean; organizer?: boolean }[];
  conferenceData?: {
    entryPoints?: { entryPointType?: string; uri?: string }[];
    createRequest?: { status?: { statusCode?: string } };
  };
};

export type SyncResult = {
  status: "confirmed" | "pending" | "failed";
  meetUrl: string | null;
  jobIds: string[];
};

const API = "https://www.googleapis.com/calendar/v3/calendars";

/**
 * Creates (or finds) the Google event for a pending booking and confirms it once the Meet
 * link exists. Safe to call repeatedly and concurrently: the event id is fixed per booking
 * and the confirm transition only applies once.
 */
export async function syncGoogleBooking(
  bookingId: string,
  options: { timeoutMs?: number } = {},
): Promise<SyncResult> {
  const context = await loadBookingContext(getDb(), bookingId);
  if (!context) return { status: "failed", meetUrl: null, jobIds: [] };
  const { booking } = context;
  if (booking.status === "failed" || booking.status === "cancelled") {
    return { status: "failed", meetUrl: null, jobIds: [] };
  }
  if (booking.status !== "pending_sync") {
    return { status: booking.meetUrl ? "confirmed" : "pending", meetUrl: booking.meetUrl, jobIds: [] };
  }

  const access = await calendarAccess(booking.hostMembershipId).catch((error: unknown) => {
    if (error instanceof CalendarNotConnected) return null;
    throw error;
  });
  if (!access) {
    if (allowUnverifiedSlots()) throw new CalendarNotConnected(); // dev: wait for a connection
    const jobIds = await failBooking(bookingId, "Google Calendar is not connected.");
    return { status: "failed", meetUrl: null, jobIds };
  }

  let event: GoogleEvent;
  try {
    event = await insertOrReadEvent(access, context, options.timeoutMs);
  } catch (error) {
    if (isDefinitiveFailure(error)) {
      const jobIds = await failBooking(bookingId, describe(error));
      return { status: "failed", meetUrl: null, jobIds };
    }
    throw error; // transient: the caller or the job retries
  }

  const meetUrl = meetLink(event);
  if (!meetUrl) return { status: "pending", meetUrl: null, jobIds: [] };
  clearBusyCache();
  const jobIds = await confirmBooking(bookingId, { meetUrl, calendarId: access.writeCalendarId });
  return { status: "confirmed", meetUrl, jobIds };
}

/** Moves the Google event to the booking's new time (reschedule by the visitor or team). */
export async function patchGoogleEvent(bookingId: string, version: number): Promise<string[]> {
  const context = await loadBookingContext(getDb(), bookingId);
  if (!context) return [];
  if (context.booking.status !== "reschedule_sync" || context.booking.version !== version) return [];
  const access = await requireAccess(context);
  const calendar = encodeURIComponent(context.booking.googleCalendarId ?? access.writeCalendarId);
  try {
    await googleFetch(
      access.token,
      `${API}/${calendar}/events/${context.booking.googleEventId}?sendUpdates=all`,
      {
        method: "PATCH",
        body: JSON.stringify({
          start: { dateTime: context.booking.startAt.toISOString(), timeZone: context.hostTimezone },
          end: { dateTime: context.booking.endAt.toISOString(), timeZone: context.hostTimezone },
          description: eventDescription(context),
        }),
      },
    );
  } catch (error) {
    if (error instanceof GoogleApiError && (error.status === 404 || error.status === 410)) {
      return flagForReview(bookingId, "The calendar event was missing when the new time was saved.");
    }
    throw error;
  }
  clearBusyCache();
  await completeReschedule(bookingId, version);
  return [];
}

/** Removes the Google event after a cancellation. A missing event counts as done. */
export async function deleteGoogleEvent(bookingId: string): Promise<void> {
  const context = await loadBookingContext(getDb(), bookingId);
  if (!context || context.booking.status !== "cancelled") return;
  const access = await requireAccess(context);
  const calendar = encodeURIComponent(context.booking.googleCalendarId ?? access.writeCalendarId);
  try {
    await googleFetch(
      access.token,
      `${API}/${calendar}/events/${context.booking.googleEventId}?sendUpdates=all`,
      { method: "DELETE" },
    );
  } catch (error) {
    if (error instanceof GoogleApiError && (error.status === 404 || error.status === 410)) return;
    throw error;
  }
  clearBusyCache();
}

/**
 * Brings upcoming bookings in line with the host calendar:
 *  - an event the host deleted cancels the booking (both sides are told),
 *  - an event the host moved moves the booking (or flags it when the new time clashes),
 *  - the guest's answer to the invite is stored; accepted and declined tell the host.
 *
 * Finished calls are not touched here. Time passing proves nothing: see attendance.ts,
 * which closes a call from its Meet record, or the host marks it by hand.
 */
export async function reconcileUpcoming(now = new Date()): Promise<string[]> {
  const db = getDb();
  const upcoming = await db
    .select({ id: bookings.id })
    .from(bookings)
    .where(and(eq(bookings.status, "confirmed"), gt(bookings.startAt, now)))
    .orderBy(bookings.startAt)
    .limit(100);

  const jobIds: string[] = [];
  for (const { id } of upcoming) {
    const context = await loadBookingContext(db, id);
    if (!context) continue;
    const access = await calendarAccess(context.booking.hostMembershipId).catch(() => null);
    if (!access) continue; // disconnected: nothing reliable to compare against
    // After the host reconnects with a different Google account, older events live on a
    // calendar this account can't see. "Not found" there proves nothing, so leave them be.
    if (!canSeeCalendar(access, context.booking.googleCalendarId)) continue;
    const calendar = encodeURIComponent(context.booking.googleCalendarId ?? access.writeCalendarId);
    let event: GoogleEvent | null;
    try {
      event = await googleFetch<GoogleEvent>(
        access.token,
        `${API}/${calendar}/events/${context.booking.googleEventId}`,
        { method: "GET" },
      );
    } catch (error) {
      if (error instanceof GoogleApiError && (error.status === 404 || error.status === 410)) {
        event = null;
      } else {
        continue; // transient; try again next tick
      }
    }

    if (!event || event.status === "cancelled") {
      jobIds.push(
        ...(await cancelBooking({ bookingId: id, by: "host", enforceCutoff: false, now })),
      );
      continue;
    }
    const response = guestResponse(event, context.contact.emailNormalized);
    if (response) jobIds.push(...(await recordAttendeeResponse(id, response, now)));

    const start = event.start?.dateTime ? new Date(event.start.dateTime) : null;
    const end = event.end?.dateTime ? new Date(event.end.dateTime) : null;
    if (
      start &&
      end &&
      (start.getTime() !== context.booking.startAt.getTime() ||
        end.getTime() !== context.booking.endAt.getTime())
    ) {
      jobIds.push(...(await adoptHostMove(id, start, end)));
    }
  }
  if (jobIds.length > 0) clearBusyCache();
  return jobIds;
}

/**
 * The guest's RSVP on the Google event, if Google reports one we know.
 *
 * The guest often answers from a different address than they booked with: they booked as
 * `name+work@gmail.com`, Gmail delivered the invite to `name@gmail.com`, and clicking Yes
 * there makes Google add `name@gmail.com` as a second guest who accepted, while the booked
 * address stays "needsAction". So:
 *  1. match the booked address, ignoring case, `+tags`, and (for Gmail) dots;
 *  2. if that guest hasn't answered, and exactly one other non-host guest has, use that answer.
 * Our events invite one guest and forbid guests inviting others, so any extra guest comes from
 * this forwarding, not from a different person.
 */
export function guestResponse(event: { attendees?: GoogleEvent["attendees"] }, guestEmail: string): AttendeeResponse | null {
  const guests = (event.attendees ?? []).filter((person) => !person.self && !person.organizer);
  const target = mailboxKey(guestEmail);
  const matched = guests.filter((person) => person.email && mailboxKey(person.email) === target);

  const answered = (people: typeof guests) =>
    people.map((person) => knownResponse(person.responseStatus)).filter((value) => value && value !== "needsAction");

  const matchedAnswers = answered(matched);
  if (matchedAnswers.length > 0) return matchedAnswers[0]!;

  const others = answered(guests.filter((person) => !matched.includes(person)));
  if (others.length === 1) return others[0]!;

  return matched.length > 0 ? knownResponse(matched[0]!.responseStatus) : null;
}

function knownResponse(value: string | undefined): AttendeeResponse | null {
  return value === "needsAction" || value === "accepted" || value === "tentative" || value === "declined" ? value : null;
}

/** One key per real inbox: lower case, no `+tag`, and no dots for Gmail. */
export function mailboxKey(email: string): string {
  const address = email.trim().toLowerCase();
  const at = address.lastIndexOf("@");
  if (at < 1) return address;
  let local = address.slice(0, at);
  let domain = address.slice(at + 1);
  local = local.split("+")[0] ?? local;
  if (domain === "gmail.com" || domain === "googlemail.com") {
    domain = "gmail.com";
    local = local.replaceAll(".", "");
  }
  return `${local}@${domain}`;
}

/** Whether the connected account can see the calendar a booking's event was written to. */
export function canSeeCalendar(
  access: Pick<CalendarAccess, "writeCalendarId" | "conflictCalendarIds">,
  bookingCalendarId: string | null,
): boolean {
  if (!bookingCalendarId || bookingCalendarId === "primary") return true;
  return bookingCalendarId === access.writeCalendarId || access.conflictCalendarIds.includes(bookingCalendarId);
}

/* ── Internals ──────────────────────────────────────────────────────────── */

async function requireAccess(context: BookingContext): Promise<CalendarAccess> {
  const access = await calendarAccess(context.booking.hostMembershipId);
  if (!access) throw new CalendarNotConnected();
  return access;
}

async function insertOrReadEvent(
  access: CalendarAccess,
  context: BookingContext,
  timeoutMs?: number,
): Promise<GoogleEvent> {
  const { booking, contact } = context;
  const calendar = encodeURIComponent(access.writeCalendarId);
  const eventUrl = `${API}/${calendar}/events/${booking.googleEventId}?conferenceDataVersion=1`;
  try {
    return await googleFetch<GoogleEvent>(
      access.token,
      `${API}/${calendar}/events?conferenceDataVersion=1&sendUpdates=all`,
      {
        method: "POST",
        ...(timeoutMs ? { timeoutMs } : {}),
        body: JSON.stringify({
          id: booking.googleEventId,
          summary: `COOPilot discovery call with ${contact.name}`,
          description: eventDescription(context),
          start: { dateTime: booking.startAt.toISOString(), timeZone: context.hostTimezone },
          end: { dateTime: booking.endAt.toISOString(), timeZone: context.hostTimezone },
          attendees: [{ email: contact.emailNormalized, displayName: contact.name }],
          guestsCanInviteOthers: false,
          reminders: { useDefault: true },
          conferenceData: {
            createRequest: {
              requestId: booking.id,
              conferenceSolutionKey: { type: "hangoutsMeet" },
            },
          },
          extendedProperties: { private: { coopilotBookingId: booking.id } },
        }),
      },
    );
  } catch (error) {
    // 409: an earlier attempt already created it (e.g. the response was lost). Read it back.
    if (error instanceof GoogleApiError && error.status === 409) {
      return googleFetch<GoogleEvent>(access.token, eventUrl, { method: "GET" });
    }
    throw error;
  }
}

/** What the host (and the visitor) see in the calendar event. */
function eventDescription(context: BookingContext): string {
  const facts = bookingFacts(context, null);
  const lines = [
    `Discovery call with COOPilot (${facts.durationMin} minutes).`,
    `Reference: ${facts.reference}`,
    "",
    `Name: ${facts.attendeeName}`,
    `Email: ${facts.attendeeEmail}`,
    ...(facts.company ? [`Company: ${facts.company}`] : []),
    ...(facts.role ? [`Role: ${facts.role}`] : []),
    ...(facts.teamSize ? [`Team size: ${facts.teamSize}`] : []),
    ...(facts.prompt ? ["", "What should we look at?", facts.prompt] : []),
    "",
    "Booked at mycoopilot.com. To reschedule or cancel, use the link in the confirmation email.",
  ];
  return lines.join("\n");
}

function meetLink(event: GoogleEvent): string | null {
  if (event.hangoutLink) return event.hangoutLink;
  const video = event.conferenceData?.entryPoints?.find((point) => point.entryPointType === "video");
  return video?.uri ?? null;
}

/** 4xx answers that a retry cannot fix. 401/403-rate/408/429 and 5xx are worth retrying. */
function isDefinitiveFailure(error: unknown): boolean {
  if (!(error instanceof GoogleApiError)) return false;
  if (error.status === 401 || error.status === 408 || error.status === 429) return false;
  if (error.status === 403 && /rate|quota/i.test(error.message)) return false;
  return error.status >= 400 && error.status < 500;
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message.slice(0, 300) : "Unknown calendar error";
}
