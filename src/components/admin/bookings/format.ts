import { dayKey, formatClock, formatDateTime, formatDay, zoneCity } from "@/lib/date-format";

// Thin names kept for the booking screens. All text comes from @/lib/date-format, which
// writes identical text on the server and in the browser (see that file for why).

/** Host calendar day for an instant, YYYY-MM-DD. */
export function hostDayKey(iso: string, timeZone: string) {
  return dayKey(iso, timeZone);
}

/** Clock time in the host zone, for example "14:00". */
export function formatHostClock(iso: string, timeZone: string) {
  return formatClock(iso, timeZone);
}

/** Host calendar day, for example "Mon 7 Dec". */
export function formatHostDay(iso: string, timeZone: string) {
  return formatDay(iso, timeZone);
}

/** Absolute host-local time, for example "Tue 9 Dec, 10:00 (London)". */
export function formatHostTime(iso: string, timeZone: string) {
  return `${formatDateTime(iso, timeZone)} (${zoneCity(timeZone)})`;
}
