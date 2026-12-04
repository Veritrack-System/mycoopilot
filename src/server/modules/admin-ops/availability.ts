import { and, eq } from "drizzle-orm";

import type { Actor } from "../../authz/resolve";
import type { PermissionKey } from "../../authz/catalogue";
import { getDb } from "../../db/client";
import {
  auditLogs,
  bookings,
  calendarConnections,
  eventTypes,
  scheduleOverrides,
  scheduleRules,
  schedules,
} from "../../db/schema";
import { AppError } from "../../lib/errors";
import { googleBusy } from "../scheduling/google-busy";
import { generateSlots, type DateOverride, type WeeklyRule } from "../scheduling/slots";

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export type WeeklyWindow = { weekday: number; startLocal: string; endLocal: string };

function need(actor: Actor, key: PermissionKey) {
  if (!actor.permissions.has(key)) throw new AppError("forbidden", "You don't have permission to do that.");
}

function zones(): Set<string> {
  return new Set(Intl.supportedValuesOf("timeZone"));
}

/** The slot engine stores Sunday as 7. The form uses 0 for Sunday through 6 for Saturday. */
function toStoreWeekday(weekday: number) {
  return weekday === 0 ? 7 : weekday;
}

function toFormWeekday(weekday: number) {
  return weekday === 7 ? 0 : weekday;
}

function clock(value: string) {
  return value.slice(0, 5);
}

function assertWindows(windows: { start: string; end: string }[]) {
  if (windows.length > 3) throw new AppError("validation", "A day can have at most 3 windows.");
  const sorted = [...windows].sort((a, b) => a.start.localeCompare(b.start));
  for (let index = 0; index < sorted.length; index += 1) {
    const window = sorted[index]!;
    if (!TIME.test(window.start) || !TIME.test(window.end) || window.start >= window.end) {
      throw new AppError("validation", "A window must end after it starts.");
    }
    const previous = sorted[index - 1];
    if (previous && window.start < previous.end) {
      throw new AppError("validation", "Windows on the same day must not overlap.");
    }
  }
}

async function ownSchedule(actor: Actor, scheduleId: string) {
  const [row] = await getDb()
    .select()
    .from(schedules)
    .where(and(eq(schedules.id, scheduleId), eq(schedules.orgId, actor.orgId)))
    .limit(1);
  if (!row) throw new AppError("not_found", "This schedule doesn't exist.");
  return row;
}

async function discoveryEvent(orgId: string) {
  const [event] = await getDb()
    .select()
    .from(eventTypes)
    .where(and(eq(eventTypes.orgId, orgId), eq(eventTypes.slug, "discovery-call")))
    .limit(1);
  if (!event) throw new AppError("not_found", "The discovery call isn't set up yet.");
  return event;
}

function formKind(kind: string): "closed" | "custom" {
  return kind === "custom_hours" ? "custom" : "closed";
}

function storeKind(kind: "closed" | "custom") {
  return kind === "custom" ? "custom_hours" : "unavailable";
}

async function calendarHealth(orgId: string) {
  const rows = await getDb()
    .select({ status: calendarConnections.status, email: calendarConnections.googleEmail })
    .from(calendarConnections)
    .where(eq(calendarConnections.orgId, orgId));
  const connected = rows.find((row) => row.status === "connected");
  if (connected) return { status: "connected" as const, email: connected.email };
  const reconnect = rows.find((row) => row.status === "reconnect_required");
  if (reconnect) return { status: "reconnect_required" as const, email: reconnect.email };
  return { status: "not_connected" as const, email: null };
}

export async function getAvailabilityConfig(actor: Actor) {
  need(actor, "availability.manage");
  const event = await discoveryEvent(actor.orgId);
  const db = getDb();
  const [schedule] = await db.select().from(schedules).where(eq(schedules.id, event.scheduleId)).limit(1);
  if (!schedule) throw new AppError("not_found", "This schedule doesn't exist.");
  const [rules, overrides, calendar] = await Promise.all([
    db.select().from(scheduleRules).where(eq(scheduleRules.scheduleId, schedule.id)),
    db.select().from(scheduleOverrides).where(eq(scheduleOverrides.scheduleId, schedule.id)),
    calendarHealth(actor.orgId),
  ]);
  return {
    schedule: {
      id: schedule.id,
      timezone: schedule.timezone,
      rules: rules.map((rule) => ({
        weekday: toFormWeekday(rule.weekday),
        startLocal: clock(rule.startLocal),
        endLocal: clock(rule.endLocal),
      })),
    },
    overrides: overrides.map((row) => ({
      id: row.id,
      date: row.date,
      kind: formKind(row.kind),
      windows: (row.windows ?? []).map((window) => ({ start: clock(window.start), end: clock(window.end) })),
      note: row.note,
    })),
    eventType: {
      id: event.id,
      title: event.title,
      durationMin: event.durationMin,
      slotStepMin: event.slotStepMin,
      bufferBeforeMin: event.bufferBeforeMin,
      bufferAfterMin: event.bufferAfterMin,
      minNoticeMin: event.minNoticeMin,
      horizonDays: event.horizonDays,
      dailyCap: event.dailyCap,
      cancelCutoffMin: event.cancelCutoffMin,
      rescheduleCutoffMin: event.rescheduleCutoffMin,
      reminderOffsetsMin: event.reminderOffsetsMin,
      active: event.active,
    },
    canEditEventType: actor.permissions.has("event_types.manage"),
    calendar,
  };
}

export async function updateWeeklyHours(
  actor: Actor,
  input: { scheduleId: string; timezone: string; rules: WeeklyWindow[] },
) {
  need(actor, "availability.manage");
  if (!zones().has(input.timezone)) throw new AppError("validation", "Choose a valid timezone.");
  const byDay = new Map<number, { start: string; end: string }[]>();
  for (const rule of input.rules) {
    if (!Number.isInteger(rule.weekday) || rule.weekday < 0 || rule.weekday > 6) {
      throw new AppError("validation", "Weekday must be 0 (Sunday) through 6 (Saturday).");
    }
    const list = byDay.get(rule.weekday) ?? [];
    list.push({ start: rule.startLocal, end: rule.endLocal });
    byDay.set(rule.weekday, list);
  }
  for (const windows of byDay.values()) assertWindows(windows);
  await ownSchedule(actor, input.scheduleId);
  const db = getDb();
  await db.transaction(async (tx) => {
    await tx.update(schedules).set({ timezone: input.timezone }).where(eq(schedules.id, input.scheduleId));
    await tx.delete(scheduleRules).where(eq(scheduleRules.scheduleId, input.scheduleId));
    if (input.rules.length > 0) {
      await tx.insert(scheduleRules).values(
        input.rules.map((rule) => ({
          scheduleId: input.scheduleId,
          weekday: toStoreWeekday(rule.weekday),
          startLocal: rule.startLocal,
          endLocal: rule.endLocal,
        })),
      );
    }
    await tx.insert(auditLogs).values({
      orgId: actor.orgId,
      actorMembershipId: actor.membershipId,
      actorType: "member",
      action: "availability.hours",
      targetType: "schedule",
      targetId: input.scheduleId,
      summary: "Updated weekly hours.",
    });
  });
  return { ok: true as const };
}

export async function upsertOverride(
  actor: Actor,
  input: {
    scheduleId: string;
    date: string;
    kind: "closed" | "custom";
    windows?: { start: string; end: string }[] | undefined;
    note?: string | undefined;
  },
) {
  need(actor, "availability.manage");
  if (!DAY.test(input.date)) throw new AppError("validation", "Use YYYY-MM-DD.");
  const windows = input.windows ?? [];
  if (input.kind === "custom") assertWindows(windows);
  if (input.kind === "custom" && windows.length === 0) {
    throw new AppError("validation", "Custom hours need at least one window.");
  }
  await ownSchedule(actor, input.scheduleId);
  const db = getDb();
  await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: scheduleOverrides.id })
      .from(scheduleOverrides)
      .where(and(eq(scheduleOverrides.scheduleId, input.scheduleId), eq(scheduleOverrides.date, input.date)))
      .limit(1);
    const values = {
      kind: storeKind(input.kind),
      windows: input.kind === "custom" ? windows : null,
      note: input.note?.trim() ? input.note.trim().slice(0, 200) : null,
    };
    const id = existing
      ? existing.id
      : (
          await tx
            .insert(scheduleOverrides)
            .values({ scheduleId: input.scheduleId, date: input.date, ...values })
            .returning({ id: scheduleOverrides.id })
        )[0]!.id;
    if (existing) {
      await tx.update(scheduleOverrides).set(values).where(eq(scheduleOverrides.id, existing.id));
    }
    await tx.insert(auditLogs).values({
      orgId: actor.orgId,
      actorMembershipId: actor.membershipId,
      actorType: "member",
      action: "availability.override",
      targetType: "schedule_override",
      targetId: id,
      summary: input.kind === "closed" ? `Closed ${input.date}.` : `Set custom hours on ${input.date}.`,
    });
  });
  return { ok: true as const };
}

export async function deleteOverride(actor: Actor, input: { id: string }) {
  need(actor, "availability.manage");
  const db = getDb();
  const [row] = await db
    .select({ id: scheduleOverrides.id, scheduleId: scheduleOverrides.scheduleId })
    .from(scheduleOverrides)
    .innerJoin(schedules, eq(schedules.id, scheduleOverrides.scheduleId))
    .where(and(eq(scheduleOverrides.id, input.id), eq(schedules.orgId, actor.orgId)))
    .limit(1);
  if (!row) throw new AppError("not_found", "That date isn't on the schedule.");
  await db.transaction(async (tx) => {
    await tx.delete(scheduleOverrides).where(eq(scheduleOverrides.id, row.id));
    await tx.insert(auditLogs).values({
      orgId: actor.orgId,
      actorMembershipId: actor.membershipId,
      actorType: "member",
      action: "availability.override_delete",
      targetType: "schedule_override",
      targetId: row.id,
      summary: "Removed a day override.",
    });
  });
  return { ok: true as const };
}

const LIMITS: { key: string; min: number; max: number; label: string }[] = [
  { key: "durationMin", min: 15, max: 240, label: "Length" },
  { key: "slotStepMin", min: 5, max: 120, label: "Slot step" },
  { key: "bufferBeforeMin", min: 0, max: 120, label: "Buffer before" },
  { key: "bufferAfterMin", min: 0, max: 120, label: "Buffer after" },
  { key: "minNoticeMin", min: 0, max: 10080, label: "Minimum notice" },
  { key: "horizonDays", min: 1, max: 180, label: "How far ahead" },
  { key: "cancelCutoffMin", min: 0, max: 10080, label: "Cancel cutoff" },
  { key: "rescheduleCutoffMin", min: 0, max: 10080, label: "Reschedule cutoff" },
];

export async function updateEventType(
  actor: Actor,
  input: {
    id: string;
    title: string;
    durationMin: number;
    slotStepMin: number;
    bufferBeforeMin: number;
    bufferAfterMin: number;
    minNoticeMin: number;
    horizonDays: number;
    dailyCap: number | null;
    cancelCutoffMin: number;
    rescheduleCutoffMin: number;
    reminderOffsetsMin: number[];
    active: boolean;
  },
) {
  need(actor, "event_types.manage");
  const title = input.title.trim();
  if (title.length < 1 || title.length > 120) throw new AppError("validation", "Title must be 1–120 characters.");
  for (const limit of LIMITS) {
    const value = input[limit.key as keyof typeof input];
    if (typeof value !== "number" || !Number.isInteger(value) || value < limit.min || value > limit.max) {
      throw new AppError("validation", `${limit.label} must be between ${limit.min} and ${limit.max}.`);
    }
  }
  if (input.dailyCap !== null && (!Number.isInteger(input.dailyCap) || input.dailyCap < 1 || input.dailyCap > 20)) {
    throw new AppError("validation", "Daily cap must be between 1 and 20.");
  }
  if (input.reminderOffsetsMin.length > 3) throw new AppError("validation", "At most 3 reminders.");
  if (input.reminderOffsetsMin.some((offset) => !Number.isInteger(offset) || offset < 15 || offset > 10080)) {
    throw new AppError("validation", "Each reminder must be between 15 and 10080 minutes.");
  }
  const event = await discoveryEvent(actor.orgId);
  if (event.id !== input.id) throw new AppError("not_found", "This event type doesn't exist.");
  await getDb().transaction(async (tx) => {
    await tx
      .update(eventTypes)
      .set({
        title,
        durationMin: input.durationMin,
        slotStepMin: input.slotStepMin,
        bufferBeforeMin: input.bufferBeforeMin,
        bufferAfterMin: input.bufferAfterMin,
        minNoticeMin: input.minNoticeMin,
        horizonDays: input.horizonDays,
        dailyCap: input.dailyCap,
        cancelCutoffMin: input.cancelCutoffMin,
        rescheduleCutoffMin: input.rescheduleCutoffMin,
        reminderOffsetsMin: input.reminderOffsetsMin,
        active: input.active,
        updatedAt: new Date(),
      })
      .where(eq(eventTypes.id, event.id));
    await tx.insert(auditLogs).values({
      orgId: actor.orgId,
      actorMembershipId: actor.membershipId,
      actorType: "member",
      action: "event_type.update",
      targetType: "event_type",
      targetId: event.id,
      summary: "Updated discovery call settings.",
    });
  });
  return { ok: true as const };
}

export async function previewSlots(actor: Actor, input: { from: string; to: string }, now = new Date()) {
  need(actor, "availability.manage");
  if (!DAY.test(input.from) || !DAY.test(input.to) || input.from > input.to) {
    throw new AppError("validation", "Use a start date on or before the end date.");
  }
  const span = Math.round((Date.parse(`${input.to}T00:00:00Z`) - Date.parse(`${input.from}T00:00:00Z`)) / 86_400_000);
  if (span > 14) throw new AppError("validation", "Preview at most 14 days.");
  const event = await discoveryEvent(actor.orgId);
  const db = getDb();
  const [schedule] = await db.select().from(schedules).where(eq(schedules.id, event.scheduleId)).limit(1);
  if (!schedule) throw new AppError("not_found", "This schedule doesn't exist.");
  const [rules, overrideRows, active] = await Promise.all([
    db.select().from(scheduleRules).where(eq(scheduleRules.scheduleId, schedule.id)),
    db.select().from(scheduleOverrides).where(eq(scheduleOverrides.scheduleId, schedule.id)),
    db
      .select({ startAt: bookings.startAt, endAt: bookings.endAt })
      .from(bookings)
      .where(and(eq(bookings.hostMembershipId, event.hostMembershipId), eq(bookings.active, true))),
  ]);
  const weekly: WeeklyRule[] = rules.map((rule) => ({
    weekday: rule.weekday,
    start: clock(rule.startLocal),
    end: clock(rule.endLocal),
  }));
  const overrides: DateOverride[] = overrideRows.map((row) =>
    row.kind === "custom_hours"
      ? {
          date: row.date,
          kind: "custom_hours" as const,
          windows: (row.windows ?? []).map((window) => ({ start: clock(window.start), end: clock(window.end) })),
        }
      : { date: row.date, kind: "unavailable" as const },
  );
  const horizonEnd = new Date(now.getTime() + (event.horizonDays + 1) * 86_400_000);
  let google: { verified: boolean; busy: { start: Date; end: Date }[] } = { verified: false, busy: [] };
  try {
    google = await googleBusy({ membershipId: event.hostMembershipId, from: now, to: horizonEnd });
  } catch {
    google = { verified: false, busy: [] };
  }
  const days = generateSlots({
    policy: {
      durationMin: event.durationMin,
      slotStepMin: event.slotStepMin,
      bufferBeforeMin: event.bufferBeforeMin,
      bufferAfterMin: event.bufferAfterMin,
      minNoticeMin: event.minNoticeMin,
      horizonDays: event.horizonDays,
      dailyCap: event.dailyCap,
      hostTimezone: schedule.timezone,
    },
    rules: weekly,
    overrides,
    busy: [...active.map((row) => ({ start: row.startAt, end: row.endAt })), ...google.busy],
    existingBookingStarts: active.map((row) => row.startAt),
    rangeFrom: input.from,
    rangeTo: input.to,
    visitorTimezone: schedule.timezone,
    now,
  });
  return {
    hostTimezone: schedule.timezone,
    verified: google.verified,
    starts: days.flatMap((day) => day.slots.map((slot) => slot.start)),
    days: days.map((day) => ({ date: day.date, starts: day.slots.map((slot) => slot.start) })),
  };
}
