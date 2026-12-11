/**
 * Booking state machine. Every transition:
 *  - runs in one transaction and only applies from the expected status (so a retry or a
 *    race cannot apply it twice),
 *  - bumps `version` (reminders and calendar jobs carry the version they were made for),
 *  - writes a `booking_events` row and an audit row,
 *  - queues its emails and calendar jobs in the same transaction (no lost or doubled email).
 *
 * Functions return the ids of jobs they queued so the HTTP request can run them right away;
 * the job tick is the backstop.
 */
import { and, eq, inArray, sql } from "drizzle-orm";

import { getServerEnv } from "../../env";
import { getDb } from "../../db/client";
import {
  auditLogs,
  bookingEvents,
  bookingTokens,
  bookings,
  contacts,
  eventTypes,
  jobs,
  memberships,
  schedules,
  user,
  type Attendance,
  type BookingStatus,
} from "../../db/schema";
import { AppError } from "../../lib/errors";
import { conversionDedupeKey } from "../analytics/attribution";
import { randomToken, sha256Hex } from "../../lib/crypto";
import { formatNotice, rangeLiteral } from "@/lib/booking";
import {
  cancelQueuedJobs,
  enqueueEmail,
  enqueueJob,
  type Executor,
} from "../notifications/outbox";
import {
  bookingCancelledEmail,
  bookingConfirmedEmail,
  bookingExistingEmail,
  bookingFailedEmail,
  bookingRescheduledEmail,
  hostAlertEmail,
  hostCancelledEmail,
  hostNewBookingEmail,
  hostNoticeEmail,
  hostRescheduledEmail,
  type BookingFacts,
} from "../notifications/templates";
import { countHostBookingsOnDate, hostDateOf, loadPublicSlots } from "./availability";

/** Statuses that hold the host's time (the overlap constraint applies to these). */
export const ACTIVE_STATUSES = ["pending_sync", "confirmed", "reschedule_sync", "needs_review"] as const;
const MANAGE_TOKEN_TTL_MS = 90 * 86_400_000;

export type CancelledBy = "attendee" | "host" | "admin";

/* ── Loading ────────────────────────────────────────────────────────────── */

export async function loadBookingContext(db: Executor, bookingId: string) {
  const [row] = await db
    .select({
      booking: bookings,
      contact: contacts,
      eventSlug: eventTypes.slug,
      cancelCutoffMin: eventTypes.cancelCutoffMin,
      rescheduleCutoffMin: eventTypes.rescheduleCutoffMin,
      reminderOffsetsMin: eventTypes.reminderOffsetsMin,
      dailyCap: eventTypes.dailyCap,
      bufferBeforeMin: eventTypes.bufferBeforeMin,
      bufferAfterMin: eventTypes.bufferAfterMin,
      durationMin: eventTypes.durationMin,
      hostTimezone: schedules.timezone,
      hostEmail: user.email,
    })
    .from(bookings)
    .innerJoin(contacts, eq(contacts.id, bookings.contactId))
    .innerJoin(eventTypes, eq(eventTypes.id, bookings.eventTypeId))
    .innerJoin(schedules, eq(schedules.id, eventTypes.scheduleId))
    .innerJoin(memberships, eq(memberships.id, bookings.hostMembershipId))
    .innerJoin(user, eq(user.id, memberships.userId))
    .where(eq(bookings.id, bookingId))
    .limit(1);
  return row ?? null;
}

export type BookingContext = NonNullable<Awaited<ReturnType<typeof loadBookingContext>>>;

export function bookingFacts(context: BookingContext, manageToken: string | null): BookingFacts {
  const { booking, contact } = context;
  const answers = booking.answers;
  const text = (key: string) => {
    const value = answers[key];
    return typeof value === "string" && value.trim() ? value.trim() : null;
  };
  const appUrl = getServerEnv().APP_URL.replace(/\/$/, "");
  return {
    reference: booking.reference,
    attendeeName: contact.name,
    attendeeEmail: contact.emailNormalized,
    company: contact.company,
    role: text("role") ?? contact.role,
    teamSize: text("team-size") ?? contact.teamSize,
    prompt: text("prompt"),
    start: booking.startAt.toISOString(),
    end: booking.endAt.toISOString(),
    attendeeTimezone: booking.attendeeTimezone,
    hostTimezone: context.hostTimezone,
    durationMin: Math.round((booking.endAt.getTime() - booking.startAt.getTime()) / 60_000),
    meetUrl: booking.meetUrl,
    manageUrl: manageToken ? `${appUrl}/book/manage/${manageToken}` : null,
    bookUrl: `${appUrl}/book`,
  };
}

/** A fresh manage link. Several can exist per booking (each email gets its own). */
export async function mintManageToken(db: Executor, bookingId: string, endAt: Date): Promise<string> {
  const token = randomToken();
  await db.insert(bookingTokens).values({
    bookingId,
    tokenHash: sha256Hex(token),
    purpose: "manage",
    expiresAt: new Date(endAt.getTime() + MANAGE_TOKEN_TTL_MS),
  });
  return token;
}

/* ── Locks and shared writes ────────────────────────────────────────────── */

/** Serialises every booking write for one host (daily cap and one-call-per-email checks). */
export async function lockHost(db: Executor, hostMembershipId: string): Promise<void> {
  await db.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`booking-host:${hostMembershipId}`}))`);
}

async function recordEvent(
  db: Executor,
  input: {
    bookingId: string;
    orgId: string;
    type: string;
    from: string | null;
    to: string | null;
    actor: "public" | "system" | "member";
    /** Set when a member did it, so the audit row names them. */
    actorMembershipId?: string;
    summary: string;
    data?: Record<string, unknown>;
  },
): Promise<void> {
  await db.insert(bookingEvents).values({
    bookingId: input.bookingId,
    type: input.type,
    fromStatus: input.from,
    toStatus: input.to,
    actorType: input.actor,
    ...(input.actorMembershipId ? { actorMembershipId: input.actorMembershipId } : {}),
    ...(input.data ? { data: input.data } : {}),
  });
  await db.insert(auditLogs).values({
    orgId: input.orgId,
    actorType: input.actor,
    ...(input.actorMembershipId ? { actorMembershipId: input.actorMembershipId } : {}),
    action: `booking.${input.type}`,
    targetType: "booking",
    targetId: input.bookingId,
    summary: input.summary,
  });
}

async function scheduleReminders(db: Executor, context: BookingContext, version: number): Promise<string[]> {
  const ids: string[] = [];
  const now = Date.now();
  for (const offset of context.reminderOffsetsMin) {
    const runAt = new Date(context.booking.startAt.getTime() - offset * 60_000);
    // Skip a reminder whose moment has passed (e.g. booked 30 minutes before the call).
    if (runAt.getTime() < now + 5 * 60_000) continue;
    const id = await enqueueJob(db, {
      kind: "booking.reminder",
      payload: { bookingId: context.booking.id, offsetMin: offset, version },
      dedupeKey: `reminder:${context.booking.id}:${offset}:v${version}`,
      runAt,
    });
    if (id) ids.push(id);
  }
  return ids;
}

function jobPrefixes(bookingId: string): string[] {
  return [`reminder:${bookingId}:`, `gsync:${bookingId}:`, `gpatch:${bookingId}:`];
}

/* ── Confirm ────────────────────────────────────────────────────────────── */

/**
 * pending_sync | needs_review → confirmed, once the Google event and Meet link exist.
 * Queues the attendee confirmation, the host notification and the reminders.
 */
export async function confirmBooking(
  bookingId: string,
  input: { meetUrl: string; calendarId: string },
): Promise<string[]> {
  return getDb().transaction(async (tx) => {
    const [updated] = await tx
      .update(bookings)
      .set({
        status: "confirmed",
        meetUrl: input.meetUrl,
        googleCalendarId: input.calendarId,
        confirmedAt: new Date(),
        version: sql`${bookings.version} + 1`,
      })
      .where(and(eq(bookings.id, bookingId), inArray(bookings.status, ["pending_sync", "needs_review"])))
      .returning({ status: bookings.status, version: bookings.version, orgId: bookings.orgId });
    if (!updated) return [];

    await cancelQueuedJobs(tx, [`gsync:${bookingId}:`]);
    const context = await loadBookingContext(tx, bookingId);
    if (!context) return [];
    // Pull the queued analytics conversion forward so it runs with the confirmation emails.
    const conversion = await tx
      .update(jobs)
      .set({ runAt: new Date() })
      .where(and(eq(jobs.dedupeKey, conversionDedupeKey(bookingId)), eq(jobs.status, "queued")))
      .returning({ id: jobs.id });
    await recordEvent(tx, {
      bookingId,
      orgId: updated.orgId,
      type: "confirmed",
      from: "pending_sync",
      to: "confirmed",
      actor: "system",
      summary: `Discovery call ${context.booking.reference} confirmed.`,
    });
    const token = await mintManageToken(tx, bookingId, context.booking.endAt);
    const facts = bookingFacts(context, token);
    const ids = [
      await enqueueEmail(tx, {
        orgId: updated.orgId,
        template: "booking-confirmed",
        dedupeKey: `email:confirmed:${bookingId}`,
        to: facts.attendeeEmail,
        email: bookingConfirmedEmail(facts),
      }),
      await enqueueEmail(tx, {
        orgId: updated.orgId,
        template: "booking-new",
        dedupeKey: `email:host-new:${bookingId}`,
        to: context.hostEmail,
        email: hostNewBookingEmail(bookingFacts(context, null)),
        replyTo: facts.attendeeEmail,
      }),
      ...(await scheduleReminders(tx, context, updated.version)),
      ...conversion.map((row) => row.id),
    ];
    return ids.filter((id): id is string => Boolean(id));
  });
}

/* ── Fail / review ──────────────────────────────────────────────────────── */

/** pending_sync → failed. Frees the time and tells both sides. */
export async function failBooking(bookingId: string, reason: string): Promise<string[]> {
  return getDb().transaction(async (tx) => {
    const [updated] = await tx
      .update(bookings)
      .set({ status: "failed", active: false, version: sql`${bookings.version} + 1` })
      .where(and(eq(bookings.id, bookingId), eq(bookings.status, "pending_sync")))
      .returning({ orgId: bookings.orgId });
    if (!updated) return [];
    await cancelQueuedJobs(tx, jobPrefixes(bookingId));
    const context = await loadBookingContext(tx, bookingId);
    if (!context) return [];
    await recordEvent(tx, {
      bookingId,
      orgId: updated.orgId,
      type: "failed",
      from: "pending_sync",
      to: "failed",
      actor: "system",
      summary: `Discovery call ${context.booking.reference} could not be confirmed: ${reason}`,
      data: { reason },
    });
    const facts = bookingFacts(context, null);
    const ids = [
      await enqueueEmail(tx, {
        orgId: updated.orgId,
        template: "booking-failed",
        dedupeKey: `email:failed:${bookingId}`,
        to: facts.attendeeEmail,
        email: bookingFailedEmail(facts),
      }),
      await enqueueEmail(tx, {
        orgId: updated.orgId,
        template: "host-alert",
        dedupeKey: `email:host-failed:${bookingId}`,
        to: context.hostEmail,
        email: hostAlertEmail({
          heading: `${facts.attendeeName}'s booking could not be confirmed`,
          paragraphs: [
            "Google Calendar rejected the event, so the time was released and the client was asked to choose another time.",
            `Technical detail: ${reason}`,
          ],
          facts,
        }),
        replyTo: facts.attendeeEmail,
      }),
    ];
    return ids.filter((id): id is string => Boolean(id));
  });
}

/** Keeps the time held but flags the booking for a person to check. */
export async function flagForReview(bookingId: string, reason: string): Promise<string[]> {
  return getDb().transaction(async (tx) => {
    const [current] = await tx
      .select({ status: bookings.status, orgId: bookings.orgId })
      .from(bookings)
      .where(eq(bookings.id, bookingId))
      .for("update");
    if (!current || !["pending_sync", "reschedule_sync", "confirmed"].includes(current.status)) return [];
    await tx
      .update(bookings)
      .set({ status: "needs_review", version: sql`${bookings.version} + 1` })
      .where(eq(bookings.id, bookingId));
    const context = await loadBookingContext(tx, bookingId);
    if (!context) return [];
    await recordEvent(tx, {
      bookingId,
      orgId: current.orgId,
      type: "needs_review",
      from: current.status,
      to: "needs_review",
      actor: "system",
      summary: `Discovery call ${context.booking.reference} needs review: ${reason}`,
      data: { reason },
    });
    const facts = bookingFacts(context, null);
    const id = await enqueueEmail(tx, {
      orgId: current.orgId,
      template: "host-alert",
      dedupeKey: `email:host-review:${bookingId}:v${context.booking.version}`,
      to: context.hostEmail,
      email: hostAlertEmail({
        heading: `Check ${facts.attendeeName}'s discovery call`,
        paragraphs: [
          "The booking and the host calendar no longer agree, so the time is still held but the booking needs a quick look.",
          reason,
        ],
        facts,
      }),
    });
    return id ? [id] : [];
  });
}

/* ── Cancel ─────────────────────────────────────────────────────────────── */

export async function cancelBooking(input: {
  bookingId: string;
  by: CancelledBy;
  reason?: string | null;
  enforceCutoff: boolean;
  /** Default true. Admin can cancel without emailing the attendee. The host email still sends. */
  notifyAttendee?: boolean;
  actorMembershipId?: string;
  now?: Date;
}): Promise<string[]> {
  const now = input.now ?? new Date();
  return getDb().transaction(async (tx) => {
    const [current] = await tx
      .select()
      .from(bookings)
      .where(eq(bookings.id, input.bookingId))
      .for("update");
    if (!current) throw new AppError("not_found", "That booking was not found.");
    if (current.status === "cancelled") return []; // already done: a repeat click is fine
    if (!(ACTIVE_STATUSES as readonly string[]).includes(current.status)) {
      throw new AppError("policy_violation", "This call can no longer be cancelled.");
    }
    const context = await loadBookingContext(tx, input.bookingId);
    if (!context) throw new AppError("not_found", "That booking was not found.");
    if (input.enforceCutoff) assertBeforeCutoff(current.startAt, context.cancelCutoffMin, now, "cancelled");

    const reason = input.reason?.trim() ? input.reason.trim().slice(0, 500) : null;
    const [updated] = await tx
      .update(bookings)
      .set({
        status: "cancelled",
        active: false,
        cancelledAt: now,
        cancelledBy: input.by,
        cancelReason: reason,
        version: sql`${bookings.version} + 1`,
      })
      .where(eq(bookings.id, input.bookingId))
      .returning({ version: bookings.version });
    await cancelQueuedJobs(tx, jobPrefixes(input.bookingId));
    await recordEvent(tx, {
      bookingId: input.bookingId,
      orgId: current.orgId,
      type: "cancelled",
      from: current.status,
      to: "cancelled",
      actor: input.by === "attendee" ? "public" : input.by === "admin" ? "member" : "system",
      ...(input.actorMembershipId ? { actorMembershipId: input.actorMembershipId } : {}),
      summary: `Discovery call ${current.reference} cancelled by ${input.by}.`,
      ...(reason ? { data: { reason } } : {}),
    });

    const ids: (string | null)[] = [];
    // When the host deleted the event in Google there is nothing left to remove. Otherwise
    // remove it (a pending event may not exist yet; the delete treats 404/410 as done).
    if (input.by !== "host") {
      ids.push(
        await enqueueJob(tx, {
          kind: "booking.delete_google",
          payload: { bookingId: input.bookingId, version: updated?.version ?? 0 },
          dedupeKey: `gdel:${input.bookingId}`,
        }),
      );
    }
    const facts = bookingFacts(context, null);
    if (input.notifyAttendee !== false) {
      ids.push(
        await enqueueEmail(tx, {
          orgId: current.orgId,
          template: "booking-cancelled",
          dedupeKey: `email:cancelled:${input.bookingId}`,
          to: facts.attendeeEmail,
          email: bookingCancelledEmail(facts, input.by),
        }),
      );
    }
    ids.push(
      await enqueueEmail(tx, {
        orgId: current.orgId,
        template: "host-cancelled",
        dedupeKey: `email:host-cancelled:${input.bookingId}`,
        to: context.hostEmail,
        email: hostCancelledEmail(facts, input.by, reason),
        replyTo: facts.attendeeEmail,
      }),
    );
    return ids.filter((id): id is string => Boolean(id));
  });
}

/* ── Reschedule ─────────────────────────────────────────────────────────── */

export async function rescheduleBooking(input: {
  bookingId: string;
  start: Date;
  timezone?: string;
  by: "attendee" | "admin";
  enforceCutoff: boolean;
  actorMembershipId?: string;
  now?: Date;
}): Promise<string[]> {
  const now = input.now ?? new Date();
  const before = await loadBookingContext(getDb(), input.bookingId);
  if (!before) throw new AppError("not_found", "That booking was not found.");
  if (before.booking.status !== "confirmed") {
    throw new AppError(
      "policy_violation",
      before.booking.status === "reschedule_sync"
        ? "The last change is still being saved. Try again in a moment."
        : "This call can no longer be moved.",
    );
  }
  if (input.enforceCutoff) {
    assertBeforeCutoff(before.booking.startAt, before.rescheduleCutoffMin, now, "moved");
  }
  if (input.start.getTime() === before.booking.startAt.getTime()) {
    throw new AppError("validation", "That is already the time of your call.");
  }

  // The new time must be one the public picker would offer right now (fresh calendar read).
  const slots = await loadPublicSlots({
    event: before.eventSlug,
    ignoreBookingId: input.bookingId,
    fresh: true,
    now,
  });
  if (!slots.starts.includes(input.start.toISOString())) {
    throw new AppError("conflict", "That time was just taken. Choose another one.", undefined, "slot_taken");
  }

  try {
    return await getDb().transaction(async (tx) => {
      await lockHost(tx, before.booking.hostMembershipId);
      const [current] = await tx
        .select()
        .from(bookings)
        .where(eq(bookings.id, input.bookingId))
        .for("update");
      if (!current || current.status !== "confirmed" || current.version !== before.booking.version) {
        throw new AppError("conflict", "This booking changed while you were choosing. Reload and try again.");
      }
      if (before.dailyCap !== null) {
        const sameDay = await countHostBookingsOnDate(
          tx,
          current.hostMembershipId,
          hostDateOf(input.start, before.hostTimezone),
          before.hostTimezone,
          current.id,
        );
        if (sameDay >= before.dailyCap) {
          throw new AppError("conflict", "That day is now fully booked. Choose another day.", undefined, "day_full");
        }
      }

      const end = new Date(input.start.getTime() + before.durationMin * 60_000);
      const blockStart = new Date(input.start.getTime() - before.bufferBeforeMin * 60_000);
      const blockEnd = new Date(end.getTime() + before.bufferAfterMin * 60_000);
      const [updated] = await tx
        .update(bookings)
        .set({
          startAt: input.start,
          endAt: end,
          blockRange: rangeLiteral(blockStart, blockEnd),
          status: "reschedule_sync",
          ...(input.timezone ? { attendeeTimezone: input.timezone } : {}),
          version: sql`${bookings.version} + 1`,
        })
        .where(eq(bookings.id, current.id))
        .returning({ version: bookings.version });
      if (!updated) throw new Error("Reschedule did not apply.");

      await cancelQueuedJobs(tx, [`reminder:${current.id}:`, `gpatch:${current.id}:`]);
      await recordEvent(tx, {
        bookingId: current.id,
        orgId: current.orgId,
        type: "rescheduled",
        from: "confirmed",
        to: "reschedule_sync",
        actor: input.by === "attendee" ? "public" : "member",
        ...(input.actorMembershipId ? { actorMembershipId: input.actorMembershipId } : {}),
        summary: `Discovery call ${current.reference} moved by ${input.by}.`,
        data: { previousStart: current.startAt.toISOString(), start: input.start.toISOString() },
      });

      const context = await loadBookingContext(tx, current.id);
      if (!context) throw new Error("Booking vanished during reschedule.");
      const token = await mintManageToken(tx, current.id, end);
      const facts = bookingFacts(context, token);
      const previous = current.startAt.toISOString();
      const ids = [
        await enqueueJob(tx, {
          kind: "booking.patch_google",
          payload: { bookingId: current.id, version: updated.version },
          dedupeKey: `gpatch:${current.id}:v${updated.version}`,
        }),
        await enqueueEmail(tx, {
          orgId: current.orgId,
          template: "booking-rescheduled",
          dedupeKey: `email:rescheduled:${current.id}:v${updated.version}`,
          to: facts.attendeeEmail,
          email: bookingRescheduledEmail(facts, previous, "attendee"),
        }),
        await enqueueEmail(tx, {
          orgId: current.orgId,
          template: "host-rescheduled",
          dedupeKey: `email:host-rescheduled:${current.id}:v${updated.version}`,
          to: context.hostEmail,
          email: hostRescheduledEmail(bookingFacts(context, null), previous, "attendee"),
          replyTo: facts.attendeeEmail,
        }),
        ...(await scheduleReminders(tx, context, updated.version)),
      ];
      return ids.filter((id): id is string => Boolean(id));
    });
  } catch (error) {
    if (postgresCode(error) === "23P01") {
      throw new AppError("conflict", "That time was just taken. Choose another one.", undefined, "slot_taken");
    }
    throw error;
  }
}

/** reschedule_sync → confirmed once Google has the new time (only for the same version). */
export async function completeReschedule(bookingId: string, version: number): Promise<void> {
  await getDb()
    .update(bookings)
    .set({ status: "confirmed" })
    .where(
      and(eq(bookings.id, bookingId), eq(bookings.status, "reschedule_sync"), eq(bookings.version, version)),
    );
}

/**
 * The host moved the event in Google Calendar. Adopt the new time when it does not clash
 * with another booking; otherwise flag the booking for review.
 */
export async function adoptHostMove(bookingId: string, start: Date, end: Date): Promise<string[]> {
  try {
    return await getDb().transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(bookings)
        .where(eq(bookings.id, bookingId))
        .for("update");
      if (!current || current.status !== "confirmed") return [];
      await lockHost(tx, current.hostMembershipId);
      const context = await loadBookingContext(tx, bookingId);
      if (!context) return [];
      const blockStart = new Date(start.getTime() - context.bufferBeforeMin * 60_000);
      const blockEnd = new Date(end.getTime() + context.bufferAfterMin * 60_000);
      const [updated] = await tx
        .update(bookings)
        .set({
          startAt: start,
          endAt: end,
          blockRange: rangeLiteral(blockStart, blockEnd),
          version: sql`${bookings.version} + 1`,
        })
        .where(eq(bookings.id, bookingId))
        .returning({ version: bookings.version });
      if (!updated) return [];
      await cancelQueuedJobs(tx, [`reminder:${bookingId}:`]);
      await recordEvent(tx, {
        bookingId,
        orgId: current.orgId,
        type: "rescheduled",
        from: "confirmed",
        to: "confirmed",
        actor: "system",
        summary: `Discovery call ${current.reference} moved in the host calendar.`,
        data: { previousStart: current.startAt.toISOString(), start: start.toISOString(), by: "host" },
      });
      const fresh = await loadBookingContext(tx, bookingId);
      if (!fresh) return [];
      const token = await mintManageToken(tx, bookingId, end);
      const facts = bookingFacts(fresh, token);
      const previous = current.startAt.toISOString();
      const ids = [
        await enqueueEmail(tx, {
          orgId: current.orgId,
          template: "booking-rescheduled",
          dedupeKey: `email:rescheduled:${bookingId}:v${updated.version}`,
          to: facts.attendeeEmail,
          email: bookingRescheduledEmail(facts, previous, "host"),
        }),
        await enqueueEmail(tx, {
          orgId: current.orgId,
          template: "host-rescheduled",
          dedupeKey: `email:host-rescheduled:${bookingId}:v${updated.version}`,
          to: fresh.hostEmail,
          email: hostRescheduledEmail(bookingFacts(fresh, null), previous, "host"),
          replyTo: facts.attendeeEmail,
        }),
        ...(await scheduleReminders(tx, fresh, updated.version)),
      ];
      return ids.filter((id): id is string => Boolean(id));
    });
  } catch (error) {
    if (postgresCode(error) === "23P01") {
      return flagForReview(
        bookingId,
        "The event was moved in Google Calendar to a time that overlaps another booking.",
      );
    }
    throw error;
  }
}

/* ── After the call: Meet attendance ───────────────────────────────────── */

/**
 * Stores the after-call Meet check and, unless it is still waiting, moves a confirmed
 * call to completed, no_show or needs_review. Only applies to the version that was read,
 * so a reschedule or a manual mark in between wins.
 */
export async function applyAttendance(
  bookingId: string,
  version: number,
  attendance: Attendance,
): Promise<string[]> {
  return getDb().transaction(async (tx) => {
    const match = and(eq(bookings.id, bookingId), eq(bookings.status, "confirmed"), eq(bookings.version, version));
    if (attendance.verdict === "waiting") {
      await tx.update(bookings).set({ attendance }).where(match);
      return [];
    }
    const to = attendance.verdict;
    const [updated] = await tx
      .update(bookings)
      .set({ status: to, active: false, attendance, version: sql`${bookings.version} + 1` })
      .where(match)
      .returning({ orgId: bookings.orgId, reference: bookings.reference });
    if (!updated) return [];
    await cancelQueuedJobs(tx, [`reminder:${bookingId}:`]);
    const label = to === "completed" ? "completed" : to === "no_show" ? "a no-show" : "needing review";
    await recordEvent(tx, {
      bookingId,
      orgId: updated.orgId,
      type: to === "needs_review" ? "needs_review" : "outcome",
      from: "confirmed",
      to,
      actor: "system",
      summary: `Discovery call ${updated.reference} marked ${label} from the Meet record. ${attendance.reason}`,
      data: { outcome: to, source: "meet", reason: attendance.reason },
    });
    if (to !== "needs_review") return [];
    const context = await loadBookingContext(tx, bookingId);
    if (!context) return [];
    const facts = bookingFacts(context, null);
    const id = await enqueueEmail(tx, {
      orgId: updated.orgId,
      template: "host-alert",
      dedupeKey: `email:host-attendance:${bookingId}`,
      to: context.hostEmail,
      email: hostAlertEmail({
        heading: `Did your call with ${facts.attendeeName} happen?`,
        paragraphs: [
          "COOPilot could not tell from Google Meet whether this call took place, so it was not closed automatically.",
          attendance.reason,
          "Open the booking and mark it Completed or No-show.",
        ],
        facts,
      }),
    });
    return id ? [id] : [];
  });
}

/** Saves a Meet check on the booking without changing its status (a manual check). */
export async function storeAttendance(bookingId: string, attendance: Attendance): Promise<void> {
  await getDb().update(bookings).set({ attendance }).where(eq(bookings.id, bookingId));
}

/* ── Before the call: the guest's answer to the invite ──────────────────── */

export type AttendeeResponse = "needsAction" | "accepted" | "tentative" | "declined";

/**
 * Stores a changed RSVP. Accepted and declined tell the host; declined is a warning only.
 * It never cancels: the cancel link in the guest's email is the real cancel.
 */
export async function recordAttendeeResponse(
  bookingId: string,
  response: AttendeeResponse,
  now = new Date(),
): Promise<string[]> {
  return getDb().transaction(async (tx) => {
    const [current] = await tx
      .select({
        status: bookings.status,
        orgId: bookings.orgId,
        reference: bookings.reference,
        attendeeResponse: bookings.attendeeResponse,
      })
      .from(bookings)
      .where(eq(bookings.id, bookingId))
      .for("update");
    if (!current || current.status !== "confirmed" || current.attendeeResponse === response) return [];
    await tx
      .update(bookings)
      .set({ attendeeResponse: response, attendeeResponseAt: now })
      .where(eq(bookings.id, bookingId));
    // The first reading is just the starting point: nobody has answered yet.
    if (response === "needsAction") return [];
    const words = { accepted: "accepted", tentative: "said maybe to", declined: "declined" } as const;
    await recordEvent(tx, {
      bookingId,
      orgId: current.orgId,
      type: "rsvp",
      from: null,
      to: null,
      actor: "system",
      summary: `The guest ${words[response]} the invite for ${current.reference}.`,
      data: { response },
    });
    if (response === "tentative") return [];
    const context = await loadBookingContext(tx, bookingId);
    if (!context) return [];
    const facts = bookingFacts(context, null);
    const id = await enqueueEmail(tx, {
      orgId: current.orgId,
      template: response === "declined" ? "host-alert" : "host-notice",
      dedupeKey: `email:rsvp:${bookingId}:${response}:${context.booking.version}`,
      to: context.hostEmail,
      replyTo: facts.attendeeEmail,
      email:
        response === "declined"
          ? hostAlertEmail({
              heading: `${facts.attendeeName} declined the calendar invite`,
              paragraphs: [
                "The booking is still confirmed and the time is still held. Declining the invite does not cancel the call.",
                "Reply to this email to check whether they still plan to join, or cancel the booking from the dashboard.",
              ],
              facts,
            })
          : hostNoticeEmail({
              heading: `${facts.attendeeName} accepted the calendar invite`,
              paragraphs: ["They said yes to the Google Calendar invite. Nothing to do."],
              facts,
            }),
    });
    return id ? [id] : [];
  });
}

/* ── Re-send for "already booked" ───────────────────────────────────────── */

/** Emails the existing booking's details with a fresh manage link (at most once an hour). */
export async function resendExistingBooking(bookingId: string): Promise<string[]> {
  return getDb().transaction(async (tx) => {
    const context = await loadBookingContext(tx, bookingId);
    if (!context) return [];
    const token = await mintManageToken(tx, bookingId, context.booking.endAt);
    const facts = bookingFacts(context, token);
    const hour = new Date().toISOString().slice(0, 13);
    const id = await enqueueEmail(tx, {
      orgId: context.booking.orgId,
      template: "booking-existing",
      dedupeKey: `email:existing:${bookingId}:${hour}`,
      to: facts.attendeeEmail,
      email: bookingExistingEmail(facts),
    });
    return id ? [id] : [];
  });
}

/* ── Helpers ────────────────────────────────────────────────────────────── */

export function cutoffPassed(startAt: Date, cutoffMin: number, now: Date): boolean {
  return now.getTime() > startAt.getTime() - cutoffMin * 60_000;
}

function assertBeforeCutoff(startAt: Date, cutoffMin: number, now: Date, verb: "cancelled" | "moved"): void {
  if (startAt.getTime() <= now.getTime()) {
    throw new AppError("policy_violation", `This call has already started, so it can't be ${verb} online.`);
  }
  if (cutoffPassed(startAt, cutoffMin, now)) {
    throw new AppError(
      "policy_violation",
      `Calls can't be ${verb} online within ${formatNotice(cutoffMin)} of the start. Reply to your confirmation email and we'll sort it out.`,
      undefined,
      "inside_cutoff",
    );
  }
}

export function postgresCode(error: unknown): string | undefined {
  if (typeof error === "object" && error && "code" in error && typeof error.code === "string") {
    return error.code;
  }
  if (typeof error === "object" && error && "cause" in error) return postgresCode(error.cause);
  return undefined;
}

export type { BookingStatus };
