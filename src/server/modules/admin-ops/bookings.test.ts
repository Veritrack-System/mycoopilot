// @vitest-environment node

import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { rangeLiteral } from "@/lib/booking";
import { AppError } from "@/server/lib/errors";
import { connectTestDatabase, createBookingFixture, dropBookingFixture } from "@/server/test/database";
import { zonedLocalToUtc } from "../scheduling/time";

const enabled = connectTestDatabase();

describe.skipIf(!enabled)("admin bookings", () => {
  let fixture: Awaited<ReturnType<typeof createBookingFixture>>;
  let ops: typeof import("./bookings");
  let db: Awaited<ReturnType<typeof import("../../db/client")["getDb"]>>;

  beforeAll(async () => {
    fixture = await createBookingFixture();
    ops = await import("./bookings");
    db = (await import("../../db/client")).getDb();
  }, 30_000);

  afterAll(async () => {
    if (fixture) await dropBookingFixture(fixture);
    await (await import("../../db/client")).closeDb();
  });

  async function addBooking(input: {
    start: Date;
    status?: string;
    email?: string;
    name?: string;
    company?: string;
    reference?: string;
    active?: boolean;
    calendar?: boolean;
    end?: Date;
    orgId?: string;
    hostMembershipId?: string;
    eventTypeId?: string;
  }) {
    const { bookings, contacts } = await import("../../db/schema");
    const orgId = input.orgId ?? fixture.orgId;
    const end = input.end ?? new Date(input.start.getTime() + 30 * 60_000);
    const email = input.email ?? `guest-${randomUUID().slice(0, 8)}@example.test`;
    const [contact] = await db
      .insert(contacts)
      .values({
        orgId,
        emailNormalized: email.toLowerCase(),
        name: input.name ?? "Guest",
        company: input.company ?? "Northwind",
      })
      .returning({ id: contacts.id });
    const [row] = await db
      .insert(bookings)
      .values({
        orgId,
        reference: input.reference ?? `CP-${randomUUID().slice(0, 6)}`,
        eventTypeId: input.eventTypeId ?? fixture.eventTypeId,
        hostMembershipId: input.hostMembershipId ?? fixture.hostMembershipId,
        contactId: contact!.id,
        startAt: input.start,
        endAt: end,
        blockRange: rangeLiteral(input.start, end),
        active: input.active ?? true,
        status: input.status ?? "confirmed",
        attendeeTimezone: "America/New_York",
        answers: { role: "Founder" },
        googleEventId: randomUUID().replaceAll("-", ""),
        ...(input.calendar ? { googleCalendarId: "primary" } : {}),
        idempotencyKey: randomUUID(),
      })
      .returning({ id: bookings.id, reference: bookings.reference, startAt: bookings.startAt });
    return row!;
  }

  function london(date: string, time: string) {
    const instant = zonedLocalToUtc(date, time, "Europe/London");
    if (!instant) throw new Error(`No London instant for ${date} ${time}`);
    return instant;
  }

  it("refuses every call without its permission and hides another organisation", async () => {
    const start = london("2026-12-08", "10:00");
    const own = await addBooking({ start, reference: "CP-OWN1" });
    const foreign = await addBooking({
      start,
      orgId: fixture.otherOrgId,
      hostMembershipId: fixture.other.membershipId,
      eventTypeId: fixture.eventTypeId,
    });
    const forbidden = { code: "forbidden" };
    await expect(ops.listBookings(fixture.blocked, { page: 1, pageSize: 25 })).rejects.toMatchObject(forbidden);
    await expect(ops.getBooking(fixture.blocked, { id: own.id })).rejects.toMatchObject(forbidden);
    await expect(ops.cancelBookingAdmin(fixture.reader, { id: own.id, reason: "no", notifyAttendee: true })).rejects.toMatchObject(forbidden);
    await expect(ops.rescheduleBookingAdmin(fixture.reader, { id: own.id, start: start.toISOString() })).rejects.toMatchObject(forbidden);
    await expect(ops.getRescheduleSlots(fixture.reader, { id: own.id, from: "2026-08-03", to: "2026-08-03" })).rejects.toMatchObject(forbidden);
    await expect(ops.setBookingOutcome(fixture.reader, { id: own.id, outcome: "completed" })).rejects.toMatchObject(forbidden);
    await expect(ops.addBookingNote(fixture.reader, { id: own.id, note: "no" })).rejects.toMatchObject(forbidden);
    await expect(ops.resolveNeedsReview(fixture.reader, { id: own.id, resolution: "keep" })).rejects.toMatchObject(forbidden);
    await expect(ops.getBooking(fixture.operator, { id: foreign.id })).rejects.toMatchObject({ code: "not_found" });
    await expect(
      ops.cancelBookingAdmin(fixture.operator, { id: foreign.id, reason: "no", notifyAttendee: false }),
    ).rejects.toMatchObject({ code: "not_found" });
  });

  it("filters by status, London day edges, email and page", async () => {
    const evening = await addBooking({
      start: london("2026-07-15", "23:30"),
      email: "edge@example.test",
      reference: "CP-EDGE",
      company: "Edge Co",
    });
    await addBooking({ start: london("2026-07-16", "00:30"), reference: "CP-NEXT" });
    await addBooking({ start: london("2026-07-15", "11:00"), status: "cancelled", active: false, reference: "CP-GONE" });

    const day = await ops.listBookings(fixture.reader, {
      from: "2026-07-15",
      to: "2026-07-15",
      page: 1,
      pageSize: 25,
    });
    const references = day.rows.map((row) => row.reference);
    expect(references).toContain("CP-EDGE");
    expect(references).not.toContain("CP-NEXT");
    expect(evening.startAt.toISOString()).toBe(london("2026-07-15", "23:30").toISOString());

    const cancelled = await ops.listBookings(fixture.reader, {
      status: ["cancelled"],
      from: "2026-07-15",
      to: "2026-07-15",
      page: 1,
      pageSize: 25,
    });
    expect(cancelled.rows.map((row) => row.reference)).toEqual(["CP-GONE"]);

    const found = await ops.listBookings(fixture.reader, { q: "edge@example.test", page: 1, pageSize: 25 });
    expect(found.rows.map((row) => row.reference)).toContain("CP-EDGE");

    for (let index = 0; index < 26; index += 1) {
      await addBooking({
        start: london("2026-09-01", "10:00"),
        reference: `CP-P${String(index).padStart(2, "0")}`,
        active: false,
        status: "completed",
      });
    }
    const page = await ops.listBookings(fixture.reader, {
      from: "2026-09-01",
      to: "2026-09-01",
      page: 2,
      pageSize: 25,
    });
    expect(page.total).toBe(26);
    expect(page.rows).toHaveLength(1);
  });

  it("cancels inside the attendee cutoff, ignores a repeat, and skips the attendee email", async () => {
    const soon = new Date(Date.now() + 30 * 60_000);
    const booking = await addBooking({ start: soon, reference: "CP-SOON" });
    await ops.cancelBookingAdmin(fixture.operator, { id: booking.id, reason: "Host is away", notifyAttendee: false });
    await ops.cancelBookingAdmin(fixture.operator, { id: booking.id, reason: "Host is away", notifyAttendee: false });

    const { bookings, bookingEvents, auditLogs, emailDeliveries } = await import("../../db/schema");
    const { eq } = await import("drizzle-orm");
    const [row] = await db.select().from(bookings).where(eq(bookings.id, booking.id));
    expect(row?.status).toBe("cancelled");
    const events = await db.select().from(bookingEvents).where(eq(bookingEvents.bookingId, booking.id));
    expect(events.filter((event) => event.type === "cancelled")).toHaveLength(1);
    const audits = await db.select().from(auditLogs).where(eq(auditLogs.targetId, booking.id));
    expect(audits.filter((audit) => audit.action === "booking.cancelled")).toHaveLength(1);
    expect(audits[0]?.actorMembershipId).toBe(fixture.operator.membershipId);
    const mail = await db.select().from(emailDeliveries).where(eq(emailDeliveries.orgId, fixture.orgId));
    const forBooking = mail.filter((item) => item.dedupeKey.includes(booking.id));
    expect(forBooking.map((item) => item.template)).not.toContain("booking-cancelled");
    expect(forBooking.map((item) => item.template)).toContain("host-cancelled");
  });

  it("moves a booking onto a free slot and rejects a taken one", async () => {
    const start = london("2026-12-09", "10:00");
    const taken = london("2026-12-09", "11:00");
    const booking = await addBooking({ start, reference: "CP-MOVE" });
    await addBooking({ start: taken, reference: "CP-TAKEN" });
    await expect(
      ops.rescheduleBookingAdmin(fixture.operator, { id: booking.id, start: taken.toISOString() }),
    ).rejects.toMatchObject({ code: "conflict" });

    const free = london("2026-12-09", "14:00");
    await ops.rescheduleBookingAdmin(fixture.operator, { id: booking.id, start: free.toISOString() });
    const { bookings, bookingEvents } = await import("../../db/schema");
    const { eq } = await import("drizzle-orm");
    const [row] = await db.select().from(bookings).where(eq(bookings.id, booking.id));
    expect(row?.status).toBe("reschedule_sync");
    expect(row?.startAt.toISOString()).toBe(free.toISOString());
    const events = await db.select().from(bookingEvents).where(eq(bookingEvents.bookingId, booking.id));
    expect(events.some((event) => event.type === "rescheduled")).toBe(true);
  }, 60_000);

  it("refuses an outcome before the call ends or after it is cancelled", async () => {
    const future = await addBooking({ start: london("2026-12-10", "10:00"), reference: "CP-FUTURE" });
    await expect(
      ops.setBookingOutcome(fixture.operator, { id: future.id, outcome: "completed" }),
    ).rejects.toMatchObject({ code: "policy_violation" });
    const pastEnd = new Date(Date.now() - 60 * 60_000);
    const past = await addBooking({
      start: new Date(pastEnd.getTime() - 30 * 60_000),
      end: pastEnd,
      status: "cancelled",
      active: false,
      reference: "CP-WAS",
    });
    await expect(
      ops.setBookingOutcome(fixture.operator, { id: past.id, outcome: "no_show" }),
    ).rejects.toMatchObject({ code: "policy_violation" });
  });

  it("hides traffic and calendar from a member who can only read bookings", async () => {
    const { getOverview } = await import("./overview");
    const view = await getOverview(fixture.reader);
    expect(view.traffic).toBeNull();
    expect(view.calendar).toBeNull();
    expect(view.upcoming).not.toBeNull();
    expect(view.week).not.toBeNull();
    const hidden = await getOverview(fixture.blocked);
    expect(hidden.upcoming).toBeNull();
    expect(hidden.week).toBeNull();
    expect(hidden.needsReview).toBeNull();
  });

  it("rejects overlapping hours and previews the saved windows without moving bookings", async () => {
    const { updateWeeklyHours, previewSlots, getAvailabilityConfig } = await import("./availability");
    await expect(getAvailabilityConfig(fixture.reader)).rejects.toMatchObject({ code: "forbidden" });
    await expect(
      updateWeeklyHours(fixture.owner, {
        scheduleId: fixture.scheduleId,
        timezone: "Europe/London",
        rules: [
          { weekday: 2, startLocal: "09:00", endLocal: "12:00" },
          { weekday: 2, startLocal: "11:00", endLocal: "13:00" },
        ],
      }),
    ).rejects.toMatchObject({ code: "validation" });

    const kept = await addBooking({ start: london("2026-12-15", "10:00"), reference: "CP-STAY", active: false, status: "completed" });
    await updateWeeklyHours(fixture.owner, {
      scheduleId: fixture.scheduleId,
      timezone: "Europe/London",
      rules: [{ weekday: 2, startLocal: "14:00", endLocal: "15:00" }],
    });
    const preview = await previewSlots(fixture.owner, { from: "2026-12-08", to: "2026-12-08" });
    expect(preview.starts).toEqual([
      london("2026-12-08", "14:00").toISOString(),
      london("2026-12-08", "14:30").toISOString(),
    ]);
    const { bookings } = await import("../../db/schema");
    const { eq } = await import("drizzle-orm");
    const [row] = await db.select({ startAt: bookings.startAt }).from(bookings).where(eq(bookings.id, kept.id));
    expect(row?.startAt.toISOString()).toBe(kept.startAt.toISOString());
  }, 20_000);
});
