export const DISCOVERY_SLUG = "discovery-call";

export const BOOKING_TIMEZONES = [
  "Europe/London",
  "Europe/Paris",
  "America/New_York",
  "America/Chicago",
  "America/Los_Angeles",
  "Africa/Lagos",
  "Asia/Dubai",
  "Asia/Kolkata",
  "Australia/Sydney",
  "UTC",
] as const;

export const TEAM_SIZES = ["1–9", "10–24", "25–49", "50–99", "100+"] as const;

// Only valid zones are remembered, and the cache is capped (CACHE_LIMIT) because zone names
// can arrive from request input in many spellings.
const CACHE_LIMIT = 500;
const knownZones = new Set<string>();

export function isTimeZone(value: string): boolean {
  if (knownZones.has(value)) return true;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: value });
    if (knownZones.size >= CACHE_LIMIT) knownZones.clear();
    knownZones.add(value);
    return true;
  } catch {
    return false;
  }
}

export function googleEventId(bookingId: string): string {
  return bookingId.replaceAll("-", "");
}

/** Half-open Postgres tstzrange literal. */
export function rangeLiteral(start: Date, end: Date): string {
  return `[${start.toISOString()},${end.toISOString()})`;
}

/**
 * Building an Intl.DateTimeFormat is slow (it loads locale and zone data), and the booking
 * page formats hundreds of slot times on load. Formatters are immutable, so keep one per
 * locale, zone and option set. A zone that throws is never cached.
 */
const formatters = new Map<string, Intl.DateTimeFormat>();

function dateFormat(locale: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${locale}|${JSON.stringify(options)}`;
  let format = formatters.get(key);
  if (!format) {
    format = new Intl.DateTimeFormat(locale, options);
    if (formatters.size >= CACHE_LIMIT) formatters.clear();
    formatters.set(key, format);
  }
  return format;
}

export function formatSlotLabel(iso: string, timeZone: string): string {
  return dateFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(iso));
}

const ZONE_LABELS: Record<string, string> = {
  "Europe/London": "London",
  "Europe/Paris": "Paris",
  "America/New_York": "New York",
  "America/Chicago": "Chicago",
  "America/Los_Angeles": "Los Angeles",
  "Africa/Lagos": "Lagos",
  "Asia/Dubai": "Dubai",
  "Asia/Kolkata": "Kolkata",
  "Australia/Sydney": "Sydney",
  UTC: "UTC",
};

export function zoneLabel(zone: string): string {
  return ZONE_LABELS[zone] ?? zone.replaceAll("_", " ").replace("/", " / ");
}

/** Calendar day in a time zone, as YYYY-MM-DD. */
export function todayKey(timeZone: string, now = new Date()): string {
  const bag: Record<string, string> = {};
  for (const part of dateFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now)) {
    if (part.type !== "literal") bag[part.type] = part.value;
  }
  return `${bag["year"] ?? "1970"}-${bag["month"] ?? "01"}-${bag["day"] ?? "01"}`;
}

/** Calendar-day arithmetic on a YYYY-MM-DD key. This does not apply a time zone. */
export function shiftDate(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  const next = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, (day ?? 1) + days));
  return next.toISOString().slice(0, 10);
}

export function shiftMonth(month: string, delta: number): string {
  const [year, monthNum] = month.split("-").map(Number);
  const next = new Date(Date.UTC(year ?? 0, (monthNum ?? 1) - 1 + delta, 1));
  const y = next.getUTCFullYear();
  const m = String(next.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

/** Monday-first month grid. Blank cells pad the first and last week. */
export function monthGrid(month: string): { date: string; inMonth: boolean }[] {
  const [year, monthNum] = month.split("-").map(Number);
  if (!year || !monthNum) return [];
  const lead = (new Date(Date.UTC(year, monthNum - 1, 1)).getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(year, monthNum, 0)).getUTCDate();
  const cells: { date: string; inMonth: boolean }[] = [];
  for (let index = 0; index < lead; index += 1) cells.push({ date: "", inMonth: false });
  for (let day = 1; day <= count; day += 1) {
    cells.push({ date: `${month}-${String(day).padStart(2, "0")}`, inMonth: true });
  }
  while (cells.length % 7 !== 0) cells.push({ date: "", inMonth: false });
  return cells;
}

export function formatLongDate(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  return dateFormat("en-GB", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1)));
}

/** Time range and full date for one appointment, in the visitor's time zone. */
export function formatAppointmentParts(
  startIso: string,
  endIso: string,
  timeZone: string,
): { time: string; date: string } {
  return {
    time: `${formatSlotLabel(startIso, timeZone)} – ${formatSlotLabel(endIso, timeZone)}`,
    date: dateFormat("en-GB", {
      timeZone,
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(new Date(startIso)),
  };
}

/** "15:30 – 16:00, Thursday, 17 December 2026" in the visitor's time zone. */
export function formatAppointmentWhen(startIso: string, endIso: string, timeZone: string): string {
  const { time, date } = formatAppointmentParts(startIso, endIso, timeZone);
  return `${time}, ${date}`;
}

export function formatMonth(month: string): string {
  const [year, monthNum] = month.split("-").map(Number);
  return dateFormat("en-GB", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  }).format(new Date(Date.UTC(year ?? 0, (monthNum ?? 1) - 1, 1)));
}

export function formatDay(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  return dateFormat("en-GB", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1)));
}

/** What the public slots endpoint returns. Starts are UTC instants; the browser groups them. */
export type BookingSlots = {
  event: { slug: string; title: string; durationMin: number; description: string };
  hostTimezone: string;
  verified: boolean;
  generatedAt: string;
  starts: string[];
};

/** Slots for the booking page, or a message safe to show visitors. */
export type SlotsResult = { ok: true; slots: BookingSlots } | { ok: false; message: string };

export type SlotDay = { date: string; slots: { start: string; label: string }[] };

/** Groups UTC start instants into calendar days in the visitor's time zone. */
export function groupStarts(starts: readonly string[], timeZone: string): SlotDay[] {
  const days = new Map<string, { start: string; label: string }[]>();
  for (const start of [...starts].sort()) {
    const date = todayKey(timeZone, new Date(start));
    const list = days.get(date) ?? [];
    list.push({ start, label: formatSlotLabel(start, timeZone) });
    days.set(date, list);
  }
  return [...days.entries()].map(([date, slots]) => ({ date, slots }));
}

/** Visitor's browser zone when valid, otherwise the fallback. */
export function browserTimeZone(fallback: string): string {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return zone && isTimeZone(zone) ? zone : fallback;
  } catch {
    return fallback;
  }
}

/** Human cutoff, e.g. 240 → "4 hours", 90 → "90 minutes", 1440 → "24 hours". */
export function formatNotice(minutes: number): string {
  if (minutes % 60 === 0) {
    const hours = minutes / 60;
    return `${hours} hour${hours === 1 ? "" : "s"}`;
  }
  return `${minutes} minutes`;
}

export function formatWhen(iso: string, timeZone: string): string {
  return dateFormat("en-GB", {
    timeZone,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(iso));
}
