import { and, eq, gte, lt, ne } from "drizzle-orm";

import { addDays, dateKey, localParts, zonedLocalToUtc } from "./time";
import { allowUnverifiedSlots } from "../../env";
import { getDb } from "../../db/client";
import { bookings, eventTypes, scheduleOverrides, scheduleRules, schedules } from "../../db/schema";
import { AppError } from "../../lib/errors";
import { DISCOVERY_SLUG, type BookingSlots } from "@/lib/booking";
import { generateSlots, type BusyInterval, type DateOverride, type WeeklyRule } from "./slots";
import { CalendarNotConnected, googleBusy } from "./google-busy";

const DAY_MS = 86_400_000;

/**
 * Every open start time from now until the booking horizon, as UTC instants.
 * The browser groups them into days in the visitor's zone, so changing zone never
 * needs another request. `ignoreBookingId` frees a booking's own time while it is
 * being rescheduled; `fresh` re-reads Google instead of the 60-second cache.
 */
export async function loadPublicSlots(input: {
  event?: string;
  now?: Date;
  ignoreBookingId?: string;
  fresh?: boolean;
}): Promise<BookingSlots> {
  const config = await loadEventConfig(input.event ?? DISCOVERY_SLUG, {
    ...(input.ignoreBookingId ? { ignoreBookingId: input.ignoreBookingId } : {}),
  });
  const now = input.now ?? new Date();
  const horizonEnd = new Date(now.getTime() + (config.policy.horizonDays + 1) * DAY_MS);
  const google = await googleBusy({
    membershipId: config.hostMembershipId,
    from: now,
    to: horizonEnd,
    ...(input.fresh ? { fresh: true } : {}),
  });
  if (!google.verified && !allowUnverifiedSlots()) {
    throw new CalendarNotConnected();
  }

  // The booking being moved is still on the host calendar; it must not block itself.
  const own = config.ignored;
  const googleBusyTimes = own
    ? google.busy.filter((interval) => !(interval.start >= own.start && interval.end <= own.end))
    : google.busy;

  const today = dateKey(localParts(now, "UTC"));
  const days = generateSlots({
    policy: config.policy,
    rules: config.rules,
    overrides: config.overrides,
    busy: [...config.busy, ...googleBusyTimes],
    existingBookingStarts: config.bookingStarts,
    rangeFrom: addDays(today, -1),
    rangeTo: addDays(today, config.policy.horizonDays + 2),
    visitorTimezone: "UTC",
    now,
  });

  return {
    event: {
      slug: config.slug,
      title: config.title,
      durationMin: config.policy.durationMin,
      description: config.description,
    },
    hostTimezone: config.policy.hostTimezone,
    verified: google.verified,
    generatedAt: now.toISOString(),
    starts: days.flatMap((day) => day.slots.map((slot) => slot.start)),
  };
}

export type EventPolicy = {
  durationMin: number;
  slotStepMin: number;
  bufferBeforeMin: number;
  bufferAfterMin: number;
  minNoticeMin: number;
  horizonDays: number;
  dailyCap: number | null;
  hostTimezone: string;
  cancelCutoffMin: number;
  rescheduleCutoffMin: number;
  reminderOffsetsMin: number[];
};

export type EventConfig = {
  orgId: string;
  eventTypeId: string;
  slug: string;
  title: string;
  description: string;
  hostMembershipId: string;
  policy: EventPolicy;
  rules: WeeklyRule[];
  overrides: DateOverride[];
  busy: BusyInterval[];
  bookingStarts: Date[];
  ignored: { start: Date; end: Date } | null;
};

export async function loadEventConfig(
  slug: string,
  options: { ignoreBookingId?: string } = {},
): Promise<EventConfig> {
  const db = getDb();
  const [event] = await db
    .select({
      id: eventTypes.id,
      orgId: eventTypes.orgId,
      slug: eventTypes.slug,
      title: eventTypes.title,
      description: eventTypes.description,
      durationMin: eventTypes.durationMin,
      slotStepMin: eventTypes.slotStepMin,
      bufferBeforeMin: eventTypes.bufferBeforeMin,
      bufferAfterMin: eventTypes.bufferAfterMin,
      minNoticeMin: eventTypes.minNoticeMin,
      horizonDays: eventTypes.horizonDays,
      dailyCap: eventTypes.dailyCap,
      cancelCutoffMin: eventTypes.cancelCutoffMin,
      rescheduleCutoffMin: eventTypes.rescheduleCutoffMin,
      reminderOffsetsMin: eventTypes.reminderOffsetsMin,
      hostMembershipId: eventTypes.hostMembershipId,
      scheduleId: eventTypes.scheduleId,
      timezone: schedules.timezone,
    })
    .from(eventTypes)
    .innerJoin(schedules, eq(schedules.id, eventTypes.scheduleId))
    .where(and(eq(eventTypes.slug, slug), eq(eventTypes.active, true)))
    .limit(1);
  if (!event) throw new AppError("not_found", "That booking type is not available.");

  const [rules, overrideRows, active] = await Promise.all([
    db
      .select({
        weekday: scheduleRules.weekday,
        startLocal: scheduleRules.startLocal,
        endLocal: scheduleRules.endLocal,
      })
      .from(scheduleRules)
      .where(eq(scheduleRules.scheduleId, event.scheduleId)),
    db
      .select({
        date: scheduleOverrides.date,
        kind: scheduleOverrides.kind,
        windows: scheduleOverrides.windows,
      })
      .from(scheduleOverrides)
      .where(eq(scheduleOverrides.scheduleId, event.scheduleId)),
    db
      .select({
        startAt: bookings.startAt,
        blockRange: bookings.blockRange,
      })
      .from(bookings)
      .where(
        and(
          eq(bookings.hostMembershipId, event.hostMembershipId),
          eq(bookings.active, true),
          // Older calls cannot block future slots; the last day still counts towards the cap.
          gte(bookings.endAt, new Date(Date.now() - DAY_MS)),
          ...(options.ignoreBookingId ? [ne(bookings.id, options.ignoreBookingId)] : []),
        ),
      ),
  ]);

  let ignored: EventConfig["ignored"] = null;
  if (options.ignoreBookingId) {
    const [own] = await db
      .select({ startAt: bookings.startAt, endAt: bookings.endAt })
      .from(bookings)
      .where(eq(bookings.id, options.ignoreBookingId))
      .limit(1);
    if (own) ignored = { start: own.startAt, end: own.endAt };
  }

  return {
    orgId: event.orgId,
    eventTypeId: event.id,
    slug: event.slug,
    title: event.title,
    description: event.description,
    hostMembershipId: event.hostMembershipId,
    policy: {
      durationMin: event.durationMin,
      slotStepMin: event.slotStepMin,
      bufferBeforeMin: event.bufferBeforeMin,
      bufferAfterMin: event.bufferAfterMin,
      minNoticeMin: event.minNoticeMin,
      horizonDays: event.horizonDays,
      dailyCap: event.dailyCap,
      hostTimezone: event.timezone,
      cancelCutoffMin: event.cancelCutoffMin,
      rescheduleCutoffMin: event.rescheduleCutoffMin,
      reminderOffsetsMin: event.reminderOffsetsMin,
    },
    rules: rules.map((rule) => ({
      weekday: rule.weekday,
      start: rule.startLocal.slice(0, 5),
      end: rule.endLocal.slice(0, 5),
    })),
    overrides: overrideRows.map((row) =>
      row.kind === "custom_hours"
        ? { date: row.date, kind: "custom_hours" as const, windows: row.windows ?? [] }
        : { date: row.date, kind: "unavailable" as const },
    ),
    busy: active.flatMap((row) => {
      const parsed = parseRange(row.blockRange);
      return parsed ? [parsed] : [];
    }),
    bookingStarts: active.map((row) => row.startAt),
    ignored,
  };
}

export function hostDateOf(instant: Date, timeZone: string): string {
  return dateKey(localParts(instant, timeZone));
}

/** Active bookings that start on one host-local calendar day (the daily cap counts these). */
export async function countHostBookingsOnDate(
  db: Pick<ReturnType<typeof getDb>, "select">,
  hostMembershipId: string,
  hostDate: string,
  hostTimezone: string,
  excludeBookingId?: string,
): Promise<number> {
  const start = zonedLocalToUtc(hostDate, "00:00", hostTimezone);
  const end = zonedLocalToUtc(addDays(hostDate, 1), "00:00", hostTimezone);
  if (!start || !end) return 0;
  const rows = await db
    .select({ id: bookings.id })
    .from(bookings)
    .where(
      and(
        eq(bookings.hostMembershipId, hostMembershipId),
        eq(bookings.active, true),
        gte(bookings.startAt, start),
        lt(bookings.startAt, end),
        ...(excludeBookingId ? [ne(bookings.id, excludeBookingId)] : []),
      ),
    );
  return rows.length;
}

function parseRange(value: string): BusyInterval | null {
  const match = /[[(]"?([^",[\]]+)"?,"?([^"\])]+)"?[\])]/.exec(value);
  const startRaw = match?.[1];
  const endRaw = match?.[2];
  if (!startRaw || !endRaw) return null;
  const start = new Date(startRaw.trim());
  const end = new Date(endRaw.trim());
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return null;
  return { start, end };
}
