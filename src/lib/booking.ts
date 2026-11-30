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

export function isTimeZone(value: string): boolean {
  try {
    Intl.DateTimeFormat(undefined, { timeZone: value });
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

export function formatSlotLabel(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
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
  for (const part of new Intl.DateTimeFormat("en-US", {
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
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1)));
}

export function formatMonth(month: string): string {
  const [year, monthNum] = month.split("-").map(Number);
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  }).format(new Date(Date.UTC(year ?? 0, (monthNum ?? 1) - 1, 1)));
}

export function formatDay(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1)));
}

export function formatWhen(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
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
