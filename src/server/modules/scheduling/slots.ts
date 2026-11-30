import { addDays, dateKey, localParts, zonedLocalToUtc } from "./time";

export type TimeWindow = { start: string; end: string };

export type WeeklyRule = { weekday: number; start: string; end: string };

export type DateOverride =
  | { date: string; kind: "unavailable" }
  | { date: string; kind: "custom_hours"; windows: TimeWindow[] };

export type BusyInterval = { start: Date; end: Date };

export type SlotPolicy = {
  durationMin: number;
  slotStepMin: number;
  bufferBeforeMin: number;
  bufferAfterMin: number;
  minNoticeMin: number;
  horizonDays: number;
  dailyCap: number | null;
  hostTimezone: string;
};

export type GeneratedDay = { date: string; slots: { start: string }[] };

const MINUTE_MS = 60_000;

/**
 * Open start times for one event type.
 * The caller supplies Google busy time and existing booking blocks already expanded
 * to the ranges that must stay clear. This function does not talk to the network.
 */
export function generateSlots(input: {
  policy: SlotPolicy;
  rules: WeeklyRule[];
  overrides: DateOverride[];
  busy: BusyInterval[];
  existingBookingStarts: Date[];
  rangeFrom: string;
  rangeTo: string;
  visitorTimezone: string;
  now: Date;
}): GeneratedDay[] {
  const { policy } = input;
  const earliest = input.now.getTime() + policy.minNoticeMin * MINUTE_MS;
  const latest = input.now.getTime() + policy.horizonDays * 24 * 60 * MINUTE_MS;
  const bookedOnDate = countByHostDate(input.existingBookingStarts, policy.hostTimezone);
  const overrides = new Map(input.overrides.map((override) => [override.date, override]));
  const grouped = new Map<string, string[]>();

  for (
    let date = addDays(input.rangeFrom, -1);
    date <= addDays(input.rangeTo, 1);
    date = addDays(date, 1)
  ) {
    if (policy.dailyCap !== null && (bookedOnDate.get(date) ?? 0) >= policy.dailyCap) continue;
    const windows = windowsForDate(date, policy.hostTimezone, input.rules, overrides.get(date));
    for (const window of windows) {
      for (const cursor of localStarts(window, policy.durationMin, policy.slotStepMin)) {
        const start = zonedLocalToUtc(date, cursor, policy.hostTimezone);
        if (!start) continue;
        const startMs = start.getTime();
        const endMs = startMs + policy.durationMin * MINUTE_MS;
        if (startMs < earliest || startMs >= latest) continue;
        const windowStart = zonedLocalToUtc(date, window.start, policy.hostTimezone);
        const windowEnd = zonedLocalToUtc(date, window.end, policy.hostTimezone);
        if (!windowStart || !windowEnd) continue;
        if (startMs < windowStart.getTime() || endMs > windowEnd.getTime()) continue;
        const blockStart = startMs - policy.bufferBeforeMin * MINUTE_MS;
        const blockEnd = endMs + policy.bufferAfterMin * MINUTE_MS;
        if (
          input.busy.some(
            (interval) =>
              blockStart < interval.end.getTime() && interval.start.getTime() < blockEnd,
          )
        ) {
          continue;
        }
        const visitorDate = dateKey(localParts(start, input.visitorTimezone));
        if (visitorDate < input.rangeFrom || visitorDate > input.rangeTo) continue;
        const day = grouped.get(visitorDate) ?? [];
        day.push(start.toISOString());
        grouped.set(visitorDate, day);
      }
    }
  }

  return [...grouped.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, starts]) => ({
      date,
      slots: [...new Set(starts)].sort().map((start) => ({ start })),
    }));
}

function windowsForDate(
  date: string,
  timeZone: string,
  rules: WeeklyRule[],
  override: DateOverride | undefined,
): TimeWindow[] {
  if (override?.kind === "unavailable") return [];
  if (override?.kind === "custom_hours") return override.windows;
  const weekday = isoWeekday(date, timeZone);
  return rules
    .filter((rule) => rule.weekday === weekday)
    .map((rule) => ({ start: rule.start, end: rule.end }));
}

function localStarts(window: TimeWindow, durationMin: number, stepMin: number): string[] {
  const start = minutes(window.start);
  const end = minutes(window.end);
  const starts: string[] = [];
  for (let cursor = start; cursor + durationMin <= end; cursor += stepMin) {
    starts.push(formatMinutes(cursor));
  }
  return starts;
}

function countByHostDate(starts: Date[], timeZone: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const start of starts) {
    const key = dateKey(localParts(start, timeZone));
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

function isoWeekday(date: string, timeZone: string): number {
  const noon = zonedLocalToUtc(date, "12:00", timeZone);
  if (!noon) return 0;
  const name = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short" }).format(noon);
  const weekdays: Record<string, number> = {
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
    Sun: 7,
  };
  return weekdays[name] ?? 0;
}

function minutes(value: string): number {
  const [hour, minute] = value.split(":");
  return Number(hour) * 60 + Number(minute);
}

function formatMinutes(total: number): string {
  const hour = Math.floor(total / 60);
  const minute = total % 60;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}
