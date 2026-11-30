import { and, eq, gte, lt } from "drizzle-orm";

import { dateKey, localParts, zonedLocalToUtc } from "./time";
import { allowUnverifiedSlots } from "../../env";
import { getDb } from "../../db/client";
import { bookings, eventTypes, scheduleOverrides, scheduleRules, schedules } from "../../db/schema";
import { AppError } from "../../lib/errors";
import { DISCOVERY_SLUG, formatSlotLabel, isTimeZone } from "@/lib/booking";
import { generateSlots, type BusyInterval, type DateOverride, type WeeklyRule } from "./slots";
import { CalendarNotConnected, googleBusy } from "./google-busy";

export type PublicSlots = {
  event: { slug: string; title: string; durationMin: number; description: string };
  timezone: string;
  verified: boolean;
  generatedAt: string;
  days: { date: string; slots: { start: string; label: string }[] }[];
};

export async function loadPublicSlots(input: {
  event?: string;
  from: string;
  to: string;
  tz: string;
  now?: Date;
}): Promise<PublicSlots> {
  if (!isTimeZone(input.tz)) throw new AppError("validation", "Choose a valid time zone.");
  if (input.from > input.to) throw new AppError("validation", "The date range is backwards.");
  const span = Math.round(
    (Date.parse(`${input.to}T00:00:00Z`) - Date.parse(`${input.from}T00:00:00Z`)) / 86_400_000,
  );
  if (span > 35) throw new AppError("validation", "Ask for 35 days or fewer.");

  const config = await loadEventConfig(input.event ?? DISCOVERY_SLUG);
  const now = input.now ?? new Date();
  const google = await googleBusy({
    membershipId: config.hostMembershipId,
    from: zonedLocalToUtc(input.from, "00:00", input.tz) ?? now,
    to: zonedLocalToUtc(input.to, "23:59", input.tz) ?? now,
  });
  if (!google.verified && !allowUnverifiedSlots()) {
    throw new CalendarNotConnected();
  }

  const days = generateSlots({
    policy: config.policy,
    rules: config.rules,
    overrides: config.overrides,
    busy: [...config.busy, ...google.busy],
    existingBookingStarts: config.bookingStarts,
    rangeFrom: input.from,
    rangeTo: input.to,
    visitorTimezone: input.tz,
    now,
  }).map((day) => ({
    date: day.date,
    slots: day.slots.map((slot) => ({
      start: slot.start,
      label: formatSlotLabel(slot.start, input.tz),
    })),
  }));

  return {
    event: {
      slug: config.slug,
      title: config.title,
      durationMin: config.policy.durationMin,
      description: config.description,
    },
    timezone: input.tz,
    verified: google.verified,
    generatedAt: now.toISOString(),
    days,
  };
}

export type EventConfig = {
  orgId: string;
  eventTypeId: string;
  slug: string;
  title: string;
  description: string;
  hostMembershipId: string;
  policy: {
    durationMin: number;
    slotStepMin: number;
    bufferBeforeMin: number;
    bufferAfterMin: number;
    minNoticeMin: number;
    horizonDays: number;
    dailyCap: number | null;
    hostTimezone: string;
  };
  rules: WeeklyRule[];
  overrides: DateOverride[];
  busy: BusyInterval[];
  bookingStarts: Date[];
};

export async function loadEventConfig(slug: string): Promise<EventConfig> {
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
      hostMembershipId: eventTypes.hostMembershipId,
      scheduleId: eventTypes.scheduleId,
      timezone: schedules.timezone,
    })
    .from(eventTypes)
    .innerJoin(schedules, eq(schedules.id, eventTypes.scheduleId))
    .where(and(eq(eventTypes.slug, slug), eq(eventTypes.active, true)))
    .limit(1);
  if (!event) throw new AppError("not_found", "That booking type is not available.");

  const rules = await db
    .select({
      weekday: scheduleRules.weekday,
      startLocal: scheduleRules.startLocal,
      endLocal: scheduleRules.endLocal,
    })
    .from(scheduleRules)
    .where(eq(scheduleRules.scheduleId, event.scheduleId));

  const overrideRows = await db
    .select({
      date: scheduleOverrides.date,
      kind: scheduleOverrides.kind,
      windows: scheduleOverrides.windows,
    })
    .from(scheduleOverrides)
    .where(eq(scheduleOverrides.scheduleId, event.scheduleId));

  const active = await db
    .select({ startAt: bookings.startAt, blockRange: bookings.blockRange })
    .from(bookings)
    .where(and(eq(bookings.hostMembershipId, event.hostMembershipId), eq(bookings.active, true)));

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
  };
}

export function hostDateOf(instant: Date, timeZone: string): string {
  return dateKey(localParts(instant, timeZone));
}

function addOneDay(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  const utc = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, (day ?? 1) + 1));
  return utc.toISOString().slice(0, 10);
}

export async function countHostBookingsOnDate(
  db: Pick<ReturnType<typeof getDb>, "select">,
  hostMembershipId: string,
  hostDate: string,
  hostTimezone: string,
): Promise<number> {
  const start = zonedLocalToUtc(hostDate, "00:00", hostTimezone);
  const end = zonedLocalToUtc(addOneDay(hostDate), "00:00", hostTimezone);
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
