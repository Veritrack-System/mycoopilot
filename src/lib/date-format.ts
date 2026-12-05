/**
 * Date and time text that is the same on the server and in every browser.
 *
 * Why this exists: Node and Chrome ship different versions of the date-name data, so
 * `Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short" })`
 * gives "Wed 9 Dec" in Node but "Wed, 9 Dec" in Chrome (and September can be "Sept" or
 * "Sep"). Any difference makes React discard the server HTML and redraw the page.
 *
 * So these helpers take only NUMBERS from Intl (year, month, day, hour, minute in the
 * given time zone) and write the words from the fixed lists below.
 *
 * Use these for any date or time drawn on an admin page. Don't call
 * `Intl.DateTimeFormat(...).format()` or `toLocale*String()` in components.
 */

const WEEKDAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const WEEKDAYS_LONG = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;
const MONTHS_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;
const MONTHS_LONG = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

type DateInput = Date | string | number;

export type ZonedParts = {
  year: number;
  /** 1–12 */
  month: number;
  day: number;
  /** 0 = Sunday */
  weekday: number;
  hour: number;
  minute: number;
};

const partFormatters = new Map<string, Intl.DateTimeFormat>();

function partFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = partFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      hourCycle: "h23",
    });
    partFormatters.set(timeZone, formatter);
  }
  return formatter;
}

/** The calendar numbers of an instant in a time zone. */
export function zonedParts(input: DateInput, timeZone: string): ZonedParts {
  const values: Record<string, number> = {};
  for (const part of partFormatter(timeZone).formatToParts(new Date(input))) {
    if (part.type !== "literal") values[part.type] = Number(part.value);
  }
  const year = values["year"] ?? 1970;
  const month = values["month"] ?? 1;
  const day = values["day"] ?? 1;
  return {
    year,
    month,
    day,
    weekday: new Date(Date.UTC(year, month - 1, day)).getUTCDay(),
    hour: (values["hour"] ?? 0) % 24,
    minute: values["minute"] ?? 0,
  };
}

const pad = (value: number) => String(value).padStart(2, "0");

/** "2026-12-09": the calendar day in that zone, for keys and URL params. */
export function dayKey(input: DateInput, timeZone: string): string {
  const p = zonedParts(input, timeZone);
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`;
}

/** "14:05" (24-hour). */
export function formatClock(input: DateInput, timeZone: string): string {
  const p = zonedParts(input, timeZone);
  return `${pad(p.hour)}:${pad(p.minute)}`;
}

/**
 * "Wed 9 Dec" by default.
 * { long: true } → "Wednesday 9 December". { year: true } adds " 2026".
 */
export function formatDay(
  input: DateInput,
  timeZone: string,
  options: { long?: boolean; year?: boolean; weekday?: boolean } = {},
): string {
  const p = zonedParts(input, timeZone);
  const weekday = options.long ? WEEKDAYS_LONG[p.weekday] : WEEKDAYS_SHORT[p.weekday];
  const month = options.long ? MONTHS_LONG[p.month - 1] : MONTHS_SHORT[p.month - 1];
  const parts = [
    options.weekday === false ? null : weekday,
    String(p.day),
    month,
    options.year ? String(p.year) : null,
  ];
  return parts.filter(Boolean).join(" ");
}

/** "Wed 9 Dec, 14:05". Same options as formatDay. */
export function formatDateTime(
  input: DateInput,
  timeZone: string,
  options: { long?: boolean; year?: boolean; weekday?: boolean } = {},
): string {
  return `${formatDay(input, timeZone, options)}, ${formatClock(input, timeZone)}`;
}

/** "London" from "Europe/London"; "New York" from "America/New_York". */
export function zoneCity(timeZone: string): string {
  return timeZone.split("/").pop()?.replaceAll("_", " ") ?? timeZone;
}

/** "December 2026" for a "YYYY-MM" key. */
export function formatMonthKey(key: string): string {
  const [year, month] = key.split("-").map(Number);
  return `${MONTHS_LONG[(month ?? 1) - 1]} ${year ?? ""}`.trim();
}
