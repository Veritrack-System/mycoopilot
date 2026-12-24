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

  /** London calendar date (YYYY-MM-DD) of the first given weekday (0 = Sunday) at least `minDays` from now. */
  function upcomingLondonDay(weekday: number, minDays = 7) {
    const format = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" });
    for (let offset = minDays; offset < minDays + 7; offset += 1) {
      const date = format.format(new Date(Date.now() + offset * 86_400_000));
      if (new Date(`${date}T12:00:00Z`).getUTCDay() === weekday) return date;
    }
    throw new Error(`No weekday ${weekday} found`);
  }

  function addDays(date: string, days: number) {
    return new Date(Date.parse(`${date}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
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

  it("lists a calendar range in start order, with the same filters and permission", async () => {
    await addBooking({ start: london("2026-10-12", "15:00"), reference: "CP-CAL2", company: "Later Co" });
    await addBooking({ start: london("2026-10-05", "10:30"), reference: "CP-CAL1" });
    await addBooking({ start: london("2026-11-02", "10:30"), reference: "CP-NOV" });
    await addBooking({ start: london("2026-10-07", "11:00"), status: "cancelled", active: false, reference: "CP-CALX" });

    const october = await ops.listBookingCalendar(fixture.reader, { from: "2026-10-01", to: "2026-10-31" });
    expect(october.rows.map((row) => row.reference)).toEqual(["CP-CAL1", "CP-CALX", "CP-CAL2"]);
    expect(october.truncated).toBe(false);
    expect(october.rows[2]?.company).toBe("Later Co");

    const confirmedOnly = await ops.listBookingCalendar(fixture.reader, {
      from: "2026-10-01",
      to: "2026-10-31",
      status: ["confirmed"],
    });
    expect(confirmedOnly.rows.map((row) => row.reference)).toEqual(["CP-CAL1", "CP-CAL2"]);

    await expect(
      ops.listBookingCalendar(fixture.blocked, { from: "2026-10-01", to: "2026-10-31" }),
    ).rejects.toMatchObject({ code: "forbidden" });
    await expect(
      ops.listBookingCalendar(fixture.reader, { from: "2026-10-31", to: "2026-10-01" }),
    ).rejects.toMatchObject({ code: "validation" });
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
    const day = upcomingLondonDay(3);
    const start = london(day, "10:00");
    const taken = london(day, "11:00");
    const booking = await addBooking({ start, reference: "CP-MOVE" });
    await addBooking({ start: taken, reference: "CP-TAKEN" });
    await expect(
      ops.rescheduleBookingAdmin(fixture.operator, { id: booking.id, start: taken.toISOString() }),
    ).rejects.toMatchObject({ code: "conflict" });

    const free = london(day, "14:00");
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
    const future = await addBooking({ start: new Date(Date.now() + 2 * 86_400_000), reference: "CP-FUTURE" });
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

    const tuesday = upcomingLondonDay(2);
    const kept = await addBooking({ start: london(addDays(tuesday, 7), "10:00"), reference: "CP-STAY", active: false, status: "completed" });
    await updateWeeklyHours(fixture.owner, {
      scheduleId: fixture.scheduleId,
      timezone: "Europe/London",
      rules: [{ weekday: 2, startLocal: "14:00", endLocal: "15:00" }],
    });
    const preview = await previewSlots(fixture.owner, { from: tuesday, to: tuesday });
    expect(preview.starts).toEqual([
      london(tuesday, "14:00").toISOString(),
      london(tuesday, "14:30").toISOString(),
    ]);
    const { bookings } = await import("../../db/schema");
    const { eq } = await import("drizzle-orm");
    const [row] = await db.select({ startAt: bookings.startAt }).from(bookings).where(eq(bookings.id, kept.id));
    expect(row?.startAt.toISOString()).toBe(kept.startAt.toISOString());
  }, 20_000);
  /* ── Meeting outcomes ─────────────────────────────────────────────────── */

  async function pastCall(reference: string, minutesAgo = 60) {
    const end = new Date(Date.now() - minutesAgo * 60_000);
    const row = await addBooking({ start: new Date(end.getTime() - 30 * 60_000), end, reference, calendar: true });
    const { bookings } = await import("../../db/schema");
    const { eq } = await import("drizzle-orm");
    await db.update(bookings).set({ meetUrl: "https://meet.google.com/abc-defg-hij" }).where(eq(bookings.id, row.id));
    return row;
  }

  async function read(id: string) {
    const { bookings, bookingEvents } = await import("../../db/schema");
    const { eq } = await import("drizzle-orm");
    const [row] = await db.select().from(bookings).where(eq(bookings.id, id));
    const events = await db.select().from(bookingEvents).where(eq(bookingEvents.bookingId, id));
    return { row: row!, events };
  }

  function attendance(verdict: "completed" | "no_show" | "needs_review" | "waiting") {
    return {
      checkedAt: new Date().toISOString(),
      checks: 1,
      record: "found" as const,
      startedAt: new Date(Date.now() - 80 * 60_000).toISOString(),
      endedAt: new Date(Date.now() - 62 * 60_000).toISOString(),
      participants: [],
      verdict,
      reason: `Test ${verdict}.`,
    };
  }

  async function setAutoOutcomes(on: boolean) {
    const { organisations } = await import("../../db/schema");
    const { eq } = await import("drizzle-orm");
    await db.update(organisations).set({ settings: { bookings: { autoOutcomes: on } } }).where(eq(organisations.id, fixture.orgId));
  }

  it("leaves a finished call confirmed: time passing is not proof", async () => {
    const call = await pastCall("CP-PASSED", 120);
    const { reconcileUpcoming } = await import("../scheduling/sync-google");
    await reconcileUpcoming();
    expect((await read(call.id)).row.status).toBe("confirmed");
  });

  it("closes a call from the Meet record, ignores a stale read, and lets a person correct it", async () => {
    const { applyAttendance } = await import("../scheduling/lifecycle");
    const call = await pastCall("CP-MET");
    const before = (await read(call.id)).row;

    await applyAttendance(call.id, before.version, attendance("waiting"));
    const waiting = (await read(call.id)).row;
    expect(waiting.status).toBe("confirmed");
    expect(waiting.attendance?.verdict).toBe("waiting");
    expect(waiting.version).toBe(before.version);

    await applyAttendance(call.id, before.version + 5, attendance("completed"));
    expect((await read(call.id)).row.status).toBe("confirmed");

    await applyAttendance(call.id, before.version, attendance("completed"));
    const closed = await read(call.id);
    expect(closed.row.status).toBe("completed");
    expect(closed.row.active).toBe(false);
    expect(closed.events.find((event) => event.type === "outcome")?.data).toMatchObject({ source: "meet", outcome: "completed" });

    const view = await ops.getBooking(fixture.operator, { id: call.id });
    expect(view.canSetOutcome).toBe(true);
    await ops.setBookingOutcome(fixture.operator, { id: call.id, outcome: "no_show" });
    const corrected = await read(call.id);
    expect(corrected.row.status).toBe("no_show");
    expect(corrected.events.some((event) => event.data?.["correctedFrom"] === "completed")).toBe(true);
  });

  it("asks for an outcome, not keep or cancel, when the Meet check needs review", async () => {
    const { applyAttendance } = await import("../scheduling/lifecycle");
    const call = await pastCall("CP-UNSURE");
    const jobIds = await applyAttendance(call.id, (await read(call.id)).row.version, attendance("needs_review"));
    expect(jobIds).toHaveLength(1);
    expect((await read(call.id)).row.status).toBe("needs_review");

    const view = await ops.getBooking(fixture.operator, { id: call.id });
    expect(view.reviewAfterCall).toBe(true);
    expect(view.canCancel).toBe(false);
    expect(view.canSetOutcome).toBe(true);
    await expect(ops.resolveNeedsReview(fixture.operator, { id: call.id, resolution: "keep" })).rejects.toMatchObject({
      code: "policy_violation",
    });
    await expect(ops.resolveNeedsReview(fixture.operator, { id: call.id, resolution: "cancel" })).rejects.toMatchObject({
      code: "policy_violation",
    });
    await ops.setBookingOutcome(fixture.operator, { id: call.id, outcome: "completed" });
    expect((await read(call.id)).row.status).toBe("completed");
  });

  it("sweeps finished calls only when meeting outcomes are on, and never guesses without Meet", async () => {
    const { settleFinishedCalls } = await import("../scheduling/attendance");
    const call = await pastCall("CP-SWEEP", 40);
    await setAutoOutcomes(false);
    await settleFinishedCalls();
    expect((await read(call.id)).row.status).toBe("confirmed");

    await setAutoOutcomes(true);
    try {
      await settleFinishedCalls();
      const swept = (await read(call.id)).row;
      expect(swept.status).toBe("needs_review");
      expect(swept.attendance?.reason).toMatch(/not connected/i);
    } finally {
      await setAutoOutcomes(false);
    }
  });

  it("stores the invite answer and tells the host about accepted and declined", async () => {
    const { recordAttendeeResponse } = await import("../scheduling/lifecycle");
    const call = await addBooking({ start: new Date(Date.now() + 3 * 86_400_000), reference: "CP-RSVP" });
    expect(await recordAttendeeResponse(call.id, "needsAction")).toEqual([]);
    let state = await read(call.id);
    expect(state.row.attendeeResponse).toBe("needsAction");
    expect(state.events.filter((event) => event.type === "rsvp")).toHaveLength(0);

    expect(await recordAttendeeResponse(call.id, "accepted")).toHaveLength(1);
    expect(await recordAttendeeResponse(call.id, "accepted")).toEqual([]);
    expect(await recordAttendeeResponse(call.id, "declined")).toHaveLength(1);
    state = await read(call.id);
    expect(state.row.status).toBe("confirmed");
    expect(state.row.attendeeResponse).toBe("declined");
    expect(state.events.filter((event) => event.type === "rsvp")).toHaveLength(2);
  });

  it("turns meeting outcomes on only when Google allowed Meet", async () => {
    const settingsApi = await import("../admin/settings");
    const { calendarConnections } = await import("../../db/schema");
    const { eq } = await import("drizzle-orm");
    const { MEET_SCOPE } = await import("../scheduling/attendance");
    expect((await settingsApi.getSettings(fixture.owner)).meetAccess).toBe("disconnected");
    expect(await settingsApi.updateMeetingSettings(fixture.owner, { autoOutcomes: true })).toMatchObject({ ok: false });
    expect(await settingsApi.updateMeetingSettings(fixture.reader, { autoOutcomes: false })).toMatchObject({ ok: false });

    const [connection] = await db
      .insert(calendarConnections)
      .values({
        orgId: fixture.orgId,
        membershipId: fixture.hostMembershipId,
        googleSub: "123",
        googleEmail: "host@example.test",
        scopes: ["https://www.googleapis.com/auth/calendar.events"],
        refreshTokenCt: Buffer.from("x"),
        refreshTokenIv: Buffer.from("y"),
        keyVersion: 1,
      })
      .returning({ id: calendarConnections.id });
    try {
      expect((await settingsApi.getSettings(fixture.owner)).meetAccess).toBe("missing");
      expect(await settingsApi.updateMeetingSettings(fixture.owner, { autoOutcomes: true })).toMatchObject({ ok: false });
      await db
        .update(calendarConnections)
        .set({ scopes: ["https://www.googleapis.com/auth/calendar.events", MEET_SCOPE] })
        .where(eq(calendarConnections.id, connection!.id));
      expect(await settingsApi.updateMeetingSettings(fixture.owner, { autoOutcomes: true })).toEqual({ ok: true });
      const saved = await settingsApi.getSettings(fixture.owner);
      expect(saved).toMatchObject({ autoOutcomes: true, meetAccess: "granted" });
      expect(await settingsApi.updateMeetingSettings(fixture.owner, { autoOutcomes: false })).toEqual({ ok: true });
    } finally {
      await db.delete(calendarConnections).where(eq(calendarConnections.id, connection!.id));
    }
  });
  it("checks the Meet on demand: only after the end, and it changes status only when outcomes are on", async () => {
    const future = await addBooking({ start: new Date(Date.now() + 86_400_000), reference: "CP-LATER" });
    await expect(ops.checkMeetNow(fixture.operator, { id: future.id })).rejects.toMatchObject({ code: "policy_violation" });
    await expect(ops.checkMeetNow(fixture.reader, { id: future.id })).rejects.toMatchObject({ code: "forbidden" });

    const call = await pastCall("CP-CHECK");
    expect((await ops.getBooking(fixture.operator, { id: call.id })).canCheckMeet).toBe(true);
    const manual = await ops.checkMeetNow(fixture.operator, { id: call.id });
    expect(manual).toMatchObject({ verdict: "needs_review", automatic: false, status: "confirmed" });
    expect((await read(call.id)).row.attendance?.reason).toMatch(/not connected/i);

    await setAutoOutcomes(true);
    try {
      const automatic = await ops.checkMeetNow(fixture.operator, { id: call.id });
      expect(automatic).toMatchObject({ verdict: "needs_review", automatic: true, status: "needs_review" });
    } finally {
      await setAutoOutcomes(false);
    }
  });
});
