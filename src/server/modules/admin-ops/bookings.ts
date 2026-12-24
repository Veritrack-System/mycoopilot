import { and, asc, desc, eq, gte, inArray, lt, sql } from "drizzle-orm";

import { formatDateTime } from "@/lib/date-format";
import { EXPORT_LIMIT, buildCsv } from "../admin/csv";

import type { Actor } from "../../authz/resolve";
import type { PermissionKey } from "../../authz/catalogue";
import { getDb } from "../../db/client";
import {
  auditLogs,
  bookingEvents,
  organisations,
  bookings,
  contacts,
  eventTypes,
  schedules,
  type BookingStatus,
} from "../../db/schema";
import { writeAudit } from "../../lib/audit";
import { AppError } from "../../lib/errors";
import { deliverNow } from "../../jobs/runner";
import {
  ACTIVE_STATUSES,
  applyAttendance,
  cancelBooking,
  rescheduleBooking,
  storeAttendance,
} from "../scheduling/lifecycle";
import { autoOutcomesFrom, decideAttendance, readingFor } from "../scheduling/attendance";
import { loadPublicSlots } from "../scheduling/availability";
import { addDays, zonedLocalToUtc } from "../scheduling/time";

const ACTIVE = [...ACTIVE_STATUSES];
/** A finished call can be marked from these, so an automatic close can always be corrected. */
const OUTCOME_FROM = ["confirmed", "needs_review", "completed", "no_show"] as const;

export type BookingListInput = {
  status?: BookingStatus[] | undefined;
  from?: string | undefined;
  to?: string | undefined;
  q?: string | undefined;
  sort?: "start_asc" | "start_desc" | undefined;
  page: number;
  pageSize: 25 | 50;
};

function need(actor: Actor, key: PermissionKey) {
  if (!actor.permissions.has(key)) throw new AppError("forbidden", "You don't have permission to do that.");
}

async function hostZone(orgId: string) {
  const [row] = await getDb()
    .select({ timezone: schedules.timezone })
    .from(schedules)
    .where(eq(schedules.orgId, orgId))
    .limit(1);
  return row?.timezone ?? "Europe/London";
}

function dayBound(date: string, zone: string) {
  const instant = zonedLocalToUtc(date, "00:00", zone);
  if (!instant) throw new AppError("validation", "That date isn't valid.");
  return instant;
}

function likePattern(q: string) {
  return `%${q.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
}

async function inOrg(actor: Actor, id: string) {
  const [row] = await getDb()
    .select()
    .from(bookings)
    .where(and(eq(bookings.id, id), eq(bookings.orgId, actor.orgId)))
    .limit(1);
  if (!row) throw new AppError("not_found", "This booking doesn't exist.");
  return row;
}

/** The WHERE clause shared by the list, the calendar and the export. */
function bookingFilters(actor: Actor, input: Omit<BookingListInput, "page" | "pageSize" | "sort">, zone: string) {
  const filters = [eq(bookings.orgId, actor.orgId)];
  if (input.status && input.status.length > 0) filters.push(inArray(bookings.status, input.status));
  if (input.from) filters.push(gte(bookings.startAt, dayBound(input.from, zone)));
  if (input.to) filters.push(lt(bookings.startAt, dayBound(addDays(input.to, 1), zone)));
  const q = input.q?.trim().slice(0, 100);
  if (q) {
    const pattern = likePattern(q);
    filters.push(
      sql`(${bookings.reference} ILIKE ${pattern} ESCAPE '\\' OR ${contacts.name} ILIKE ${pattern} ESCAPE '\\' OR ${contacts.emailNormalized} ILIKE ${pattern} ESCAPE '\\' OR ${contacts.company} ILIKE ${pattern} ESCAPE '\\')`,
    );
  }
  return and(...filters);
}

export async function listBookings(actor: Actor, input: BookingListInput) {
  need(actor, "bookings.read");
  const zone = await hostZone(actor.orgId);
  const where = bookingFilters(actor, input, zone);
  const db = getDb();
  const [counted] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(bookings)
    .innerJoin(contacts, eq(contacts.id, bookings.contactId))
    .where(where);
  const upcomingFirst = sql`case when ${bookings.status} in ('pending_sync','confirmed','reschedule_sync','needs_review') and ${bookings.startAt} >= now() then 0 else 1 end`;
  const order =
    input.sort === "start_desc" ? [desc(bookings.startAt)] : [asc(upcomingFirst), asc(bookings.startAt)];
  const rows = await db
    .select({
      id: bookings.id,
      reference: bookings.reference,
      status: bookings.status,
      startAt: bookings.startAt,
      endAt: bookings.endAt,
      attendeeName: contacts.name,
      attendeeEmail: contacts.emailNormalized,
      company: contacts.company,
    })
    .from(bookings)
    .innerJoin(contacts, eq(contacts.id, bookings.contactId))
    .where(where)
    .orderBy(...order)
    .limit(input.pageSize)
    .offset((input.page - 1) * input.pageSize);
  return {
    rows: rows.map((row) => ({
      ...row,
      status: row.status as BookingStatus,
      startAt: row.startAt.toISOString(),
      endAt: row.endAt.toISOString(),
      hostTimezone: zone,
    })),
    total: counted?.total ?? 0,
    hostTimezone: zone,
  };
}

/** Most calls one calendar range returns; a month view holds far fewer. */
export const CALENDAR_LIMIT = 500;

export type BookingCalendarInput = {
  from: string;
  to: string;
  status?: BookingStatus[] | undefined;
  q?: string | undefined;
};

/** Every booking starting in a host-zone day range (inclusive), for the calendar view. */
export async function listBookingCalendar(actor: Actor, input: BookingCalendarInput) {
  need(actor, "bookings.read");
  if (input.to < input.from) throw new AppError("validation", "The range ends before it starts.");
  const zone = await hostZone(actor.orgId);
  const where = bookingFilters(actor, input, zone);
  const rows = await getDb()
    .select({
      id: bookings.id,
      reference: bookings.reference,
      status: bookings.status,
      startAt: bookings.startAt,
      endAt: bookings.endAt,
      attendeeName: contacts.name,
      company: contacts.company,
      role: contacts.role,
      teamSize: contacts.teamSize,
    })
    .from(bookings)
    .innerJoin(contacts, eq(contacts.id, bookings.contactId))
    .where(where)
    .orderBy(asc(bookings.startAt))
    .limit(CALENDAR_LIMIT + 1);
  return {
    rows: rows.slice(0, CALENDAR_LIMIT).map((row) => ({
      ...row,
      status: row.status as BookingStatus,
      startAt: row.startAt.toISOString(),
      endAt: row.endAt.toISOString(),
    })),
    truncated: rows.length > CALENDAR_LIMIT,
    hostTimezone: zone,
  };
}

export async function getBooking(actor: Actor, input: { id: string }, now = new Date()) {
  need(actor, "bookings.read");
  const booking = await inOrg(actor, input.id);
  const db = getDb();
  const [[contact], [event], events, zone] = await Promise.all([
    db.select().from(contacts).where(eq(contacts.id, booking.contactId)).limit(1),
    db.select().from(eventTypes).where(eq(eventTypes.id, booking.eventTypeId)).limit(1),
    db
      .select()
      .from(bookingEvents)
      .where(eq(bookingEvents.bookingId, booking.id))
      .orderBy(desc(bookingEvents.createdAt)),
    hostZone(actor.orgId),
  ]);
  if (!contact || !event) throw new AppError("not_found", "This booking doesn't exist.");
  const active = (ACTIVE as readonly string[]).includes(booking.status);
  const ended = booking.endAt.getTime() < now.getTime();
  // needs_review after the call (from the Meet check) is decided with an outcome, not kept or cancelled.
  const reviewAfterCall = booking.status === "needs_review" && booking.attendance !== null;
  return {
    booking: {
      ...booking,
      startAt: booking.startAt.toISOString(),
      endAt: booking.endAt.toISOString(),
      createdAt: booking.createdAt.toISOString(),
      confirmedAt: booking.confirmedAt?.toISOString() ?? null,
      cancelledAt: booking.cancelledAt?.toISOString() ?? null,
      attendeeResponseAt: booking.attendeeResponseAt?.toISOString() ?? null,
    },
    reviewAfterCall,
    ended,
    contact,
    eventType: { id: event.id, title: event.title, slug: event.slug, intakeQuestions: event.intakeQuestions },
    events: events.map((eventRow) => ({
      id: eventRow.id,
      type: eventRow.type,
      fromStatus: eventRow.fromStatus,
      toStatus: eventRow.toStatus,
      actorType: eventRow.actorType,
      actorMembershipId: eventRow.actorMembershipId,
      createdAt: eventRow.createdAt.toISOString(),
      data: plainData(eventRow.data),
    })),
    hostTimezone: zone,
    canCancel: actor.permissions.has("bookings.cancel") && active && !reviewAfterCall,
    canReschedule: actor.permissions.has("bookings.reschedule") && booking.status === "confirmed",
    canCheckMeet:
      actor.permissions.has("bookings.update") &&
      ended &&
      Boolean(booking.meetUrl) &&
      (OUTCOME_FROM as readonly string[]).includes(booking.status),
    canSetOutcome:
      actor.permissions.has("bookings.update") &&
      ended &&
      (OUTCOME_FROM as readonly string[]).includes(booking.status),
  };
}

export async function cancelBookingAdmin(
  actor: Actor,
  input: { id: string; reason: string; notifyAttendee: boolean },
) {
  need(actor, "bookings.cancel");
  const row = await inOrg(actor, input.id);
  if (row.status === "needs_review" && row.attendance) {
    throw new AppError("policy_violation", "This call has ended. Mark it completed or a no-show.");
  }
  const jobIds = await cancelBooking({
    bookingId: input.id,
    by: "admin",
    reason: input.reason,
    enforceCutoff: false,
    notifyAttendee: input.notifyAttendee,
    actorMembershipId: actor.membershipId,
  });
  await deliverNow(jobIds, "Booking cancel jobs");
  return { ok: true as const };
}

export async function rescheduleBookingAdmin(actor: Actor, input: { id: string; start: string }) {
  need(actor, "bookings.reschedule");
  await inOrg(actor, input.id);
  const start = new Date(input.start);
  if (Number.isNaN(start.getTime())) throw new AppError("validation", "That time isn't valid.");
  let jobIds: string[];
  try {
    jobIds = await rescheduleBooking({
      bookingId: input.id,
      start,
      by: "admin",
      enforceCutoff: false,
      actorMembershipId: actor.membershipId,
    });
  } catch (error) {
    if (error instanceof AppError && error.code === "conflict") {
      throw new AppError("conflict", "That time was just taken. Pick another.", undefined, error.reason);
    }
    throw error;
  }
  await deliverNow(jobIds, "Booking reschedule jobs");
  return { ok: true as const };
}

export async function getRescheduleSlots(actor: Actor, input: { id: string; from: string; to: string }) {
  need(actor, "bookings.reschedule");
  const booking = await inOrg(actor, input.id);
  const [event] = await getDb()
    .select({ slug: eventTypes.slug })
    .from(eventTypes)
    .where(eq(eventTypes.id, booking.eventTypeId))
    .limit(1);
  if (!event) throw new AppError("not_found", "This booking doesn't exist.");
  const slots = await loadPublicSlots({ event: event.slug, ignoreBookingId: booking.id, fresh: true });
  const from = dayBound(input.from, slots.hostTimezone).getTime();
  const to = dayBound(addDays(input.to, 1), slots.hostTimezone).getTime();
  return {
    hostTimezone: slots.hostTimezone,
    starts: slots.starts.filter((start) => {
      const time = new Date(start).getTime();
      return time >= from && time < to && start !== booking.startAt.toISOString();
    }),
  };
}

export async function setBookingOutcome(
  actor: Actor,
  input: { id: string; outcome: "completed" | "no_show" },
  now = new Date(),
) {
  need(actor, "bookings.update");
  return getDb().transaction(async (tx) => {
    const [current] = await tx
      .select()
      .from(bookings)
      .where(and(eq(bookings.id, input.id), eq(bookings.orgId, actor.orgId)))
      .for("update");
    if (!current) throw new AppError("not_found", "This booking doesn't exist.");
    if (!(OUTCOME_FROM as readonly string[]).includes(current.status)) {
      throw new AppError("policy_violation", "Only a confirmed or finished call can be marked.");
    }
    if (current.endAt.getTime() >= now.getTime()) {
      throw new AppError("policy_violation", "The call hasn't ended yet.");
    }
    if (current.status === input.outcome) return { ok: true as const }; // a repeat click is fine
    const correction = current.status === "completed" || current.status === "no_show";
    await tx
      .update(bookings)
      .set({ status: input.outcome, active: false, version: sql`${bookings.version} + 1` })
      .where(eq(bookings.id, current.id));
    await writeEvent(tx, actor, current.id, {
      type: "outcome",
      from: current.status,
      to: input.outcome,
      summary: `${correction ? "Corrected" : "Marked"} discovery call ${current.reference} as ${input.outcome === "no_show" ? "a no-show" : "completed"}.`,
      data: { outcome: input.outcome, source: "manual", ...(correction ? { correctedFrom: current.status } : {}) },
    });
    return { ok: true as const };
  });
}

/**
 * Reads the Meet record for a finished call right now, instead of waiting for the
 * after-call sweep. With Meeting outcomes on, a confirmed call is closed by the usual rule;
 * otherwise the result is only saved on the booking so it can be seen.
 */
export async function checkMeetNow(actor: Actor, input: { id: string }, now = new Date()) {
  need(actor, "bookings.update");
  const booking = await inOrg(actor, input.id);
  if (booking.endAt.getTime() >= now.getTime()) {
    throw new AppError("policy_violation", "Check the Meet after the call's scheduled end.");
  }
  if (!booking.meetUrl) throw new AppError("policy_violation", "This booking has no Meet link.");
  if (!(OUTCOME_FROM as readonly string[]).includes(booking.status)) {
    throw new AppError("policy_violation", "This call was cancelled or never confirmed.");
  }
  const reading = await readingFor(booking, now);
  const { verdict, reason } = decideAttendance(reading, booking.endAt, now);
  const attendance = {
    checkedAt: now.toISOString(),
    checks: (booking.attendance?.checks ?? 0) + 1,
    record: reading.record,
    startedAt: reading.record === "found" ? reading.startedAt : null,
    endedAt: reading.record === "found" ? reading.endedAt : null,
    participants: reading.record === "found" ? reading.participants : [],
    verdict,
    reason,
  };
  const [org] = await getDb()
    .select({ settings: organisations.settings })
    .from(organisations)
    .where(eq(organisations.id, actor.orgId))
    .limit(1);
  const automatic = autoOutcomesFrom(org?.settings) && booking.status === "confirmed";
  if (automatic) {
    await deliverNow(await applyAttendance(booking.id, booking.version, attendance), "Meet check jobs");
  } else {
    await storeAttendance(booking.id, attendance);
  }
  const [after] = await getDb().select({ status: bookings.status }).from(bookings).where(eq(bookings.id, booking.id));
  return { verdict, reason, status: (after?.status ?? booking.status) as BookingStatus, automatic };
}

export async function addBookingNote(actor: Actor, input: { id: string; note: string }) {
  need(actor, "bookings.update");
  const note = input.note.trim();
  if (note.length < 1 || note.length > 1000) {
    throw new AppError("validation", "A note must be 1 to 1000 characters.");
  }
  return getDb().transaction(async (tx) => {
    const [current] = await tx
      .select()
      .from(bookings)
      .where(and(eq(bookings.id, input.id), eq(bookings.orgId, actor.orgId)))
      .for("update");
    if (!current) throw new AppError("not_found", "This booking doesn't exist.");
    await writeEvent(tx, actor, current.id, {
      type: "note",
      from: null,
      to: null,
      summary: `Added a note on discovery call ${current.reference}.`,
      data: { note },
    });
    return { ok: true as const };
  });
}

export async function resolveNeedsReview(actor: Actor, input: { id: string; resolution: "keep" | "cancel" }) {
  need(actor, "bookings.update");
  if (input.resolution === "cancel") {
    await inOrg(actor, input.id);
    const [current] = await getDb()
      .select({ status: bookings.status, attendance: bookings.attendance })
      .from(bookings)
      .where(and(eq(bookings.id, input.id), eq(bookings.orgId, actor.orgId)))
      .limit(1);
    if (current?.status !== "needs_review") {
      throw new AppError("policy_violation", "This booking isn't waiting for review.");
    }
    if (current.attendance) {
      throw new AppError("policy_violation", "This call has ended. Mark it completed or a no-show.");
    }
    const jobIds = await cancelBooking({
      bookingId: input.id,
      by: "admin",
      reason: "Cancelled after review",
      enforceCutoff: false,
      notifyAttendee: true,
      actorMembershipId: actor.membershipId,
    });
    await deliverNow(jobIds, "Review cancel jobs");
    return { ok: true as const };
  }
  return getDb().transaction(async (tx) => {
    const [current] = await tx
      .select()
      .from(bookings)
      .where(and(eq(bookings.id, input.id), eq(bookings.orgId, actor.orgId)))
      .for("update");
    if (!current) throw new AppError("not_found", "This booking doesn't exist.");
    if (current.status !== "needs_review") {
      throw new AppError("policy_violation", "This booking isn't waiting for review.");
    }
    if (current.attendance) {
      throw new AppError("policy_violation", "This call has ended. Mark it completed or a no-show.");
    }
    if (!current.googleCalendarId) {
      throw new AppError(
        "policy_violation",
        "This booking has no calendar event to keep. Cancel it instead.",
      );
    }
    await tx
      .update(bookings)
      .set({ status: "confirmed", active: true, version: sql`${bookings.version} + 1` })
      .where(eq(bookings.id, current.id));
    await writeEvent(tx, actor, current.id, {
      type: "review_kept",
      from: "needs_review",
      to: "confirmed",
      summary: `Kept discovery call ${current.reference} after review.`,
    });
    return { ok: true as const };
  });
}

type ExportInput = Omit<BookingListInput, "page" | "pageSize">;

/** The rows both exports share, newest first for the CSV and in date order for the PDF. */
async function exportRows(actor: Actor, input: ExportInput, order: "asc" | "desc", limit: number) {
  need(actor, "bookings.export");
  const zone = await hostZone(actor.orgId);
  const rows = await getDb()
    .select({
      reference: bookings.reference,
      startAt: bookings.startAt,
      status: bookings.status,
      attendeeResponse: bookings.attendeeResponse,
      name: contacts.name,
      email: contacts.emailNormalized,
      company: contacts.company,
      role: contacts.role,
      teamSize: contacts.teamSize,
      createdAt: bookings.createdAt,
    })
    .from(bookings)
    .innerJoin(contacts, eq(contacts.id, bookings.contactId))
    .where(bookingFilters(actor, input, zone))
    .orderBy(order === "asc" ? asc(bookings.startAt) : desc(bookings.startAt))
    .limit(limit + 1);
  return { rows, zone };
}

async function auditExport(actor: Actor, format: "csv" | "pdf", count: number, truncated: boolean) {
  await getDb().transaction(async (tx) => {
    await writeAudit(tx, actor, {
      action: "booking.export",
      targetType: "booking",
      summary: format === "pdf" ? `Exported ${count} bookings as a PDF.` : `Exported ${count} bookings.`,
      diff: { after: { rows: count, truncated, format } },
    });
  });
}

export async function exportBookings(actor: Actor, input: ExportInput) {
  const { rows, zone } = await exportRows(actor, input, "desc", EXPORT_LIMIT);
  const built = buildCsv(
    ["reference", "start", "status", "name", "email", "company", "role", "team size", "created"],
    rows.map((row) => [
      row.reference,
      formatDateTime(row.startAt, zone),
      row.status,
      row.name,
      row.email,
      row.company ?? "",
      row.role ?? "",
      row.teamSize ?? "",
      formatDateTime(row.createdAt, zone),
    ]),
  );
  await auditExport(actor, "csv", built.count, built.truncated);
  return { ...built, hostTimezone: zone };
}

/** Most rows a PDF report holds; it is laid out in the browser, so it stays modest. */
export const REPORT_LIMIT = 1000;

/** Rows and totals for the branded PDF report, in date order. */
export async function exportBookingsReport(actor: Actor, input: ExportInput, now = new Date()) {
  const { rows, zone } = await exportRows(actor, input, "asc", REPORT_LIMIT);
  const truncated = rows.length > REPORT_LIMIT;
  const kept = truncated ? rows.slice(0, REPORT_LIMIT) : rows;
  const count = (statuses: string[]) => kept.filter((row) => statuses.includes(row.status)).length;
  const summary = {
    total: kept.length,
    upcoming: kept.filter((row) => ACTIVE.includes(row.status as (typeof ACTIVE)[number]) && row.startAt > now).length,
    completed: count(["completed"]),
    noShow: count(["no_show"]),
    cancelled: count(["cancelled"]),
  };
  await auditExport(actor, "pdf", kept.length, truncated);
  return {
    rows: kept.map((row) => ({
      reference: row.reference,
      startAt: row.startAt.toISOString(),
      status: row.status as BookingStatus,
      attendeeResponse: row.attendeeResponse,
      name: row.name,
      email: row.email,
      company: row.company,
      role: row.role,
      teamSize: row.teamSize,
    })),
    summary,
    truncated,
    hostTimezone: zone,
    generatedAt: now.toISOString(),
  };
}

function plainData(
  data: Record<string, unknown> | null,
): Record<string, string | number | boolean | null> | null {
  if (!data) return null;
  const out: Record<string, string | number | boolean | null> = {};
  for (const [key, value] of Object.entries(data)) {
    if (value === null || typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
      out[key] = value;
    }
  }
  return out;
}

async function writeEvent(
  tx: Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0],
  actor: Actor,
  bookingId: string,
  input: {
    type: string;
    from: string | null;
    to: string | null;
    summary: string;
    data?: Record<string, unknown>;
  },
) {
  await tx.insert(bookingEvents).values({
    bookingId,
    type: input.type,
    fromStatus: input.from,
    toStatus: input.to,
    actorType: "member",
    actorMembershipId: actor.membershipId,
    ...(input.data ? { data: input.data } : {}),
  });
  await tx.insert(auditLogs).values({
    orgId: actor.orgId,
    actorMembershipId: actor.membershipId,
    actorType: "member",
    action: `booking.${input.type}`,
    targetType: "booking",
    targetId: bookingId,
    summary: input.summary,
    ...(input.data ? { diff: input.data } : {}),
  });
}
