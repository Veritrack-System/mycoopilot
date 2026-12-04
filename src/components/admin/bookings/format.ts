/** Host calendar day for an instant, YYYY-MM-DD. */
export function hostDayKey(iso: string, timeZone: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}

/** Clock time in the host zone, for example "14:00". */
export function formatHostClock(iso: string, timeZone: string) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(iso));
}

/** Host calendar day, for example "Mon 7 Dec". */
export function formatHostDay(iso: string, timeZone: string) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(new Date(iso));
}

/** Absolute host-local time, for example "Tue 9 Dec, 10:00 (London)". */
export function formatHostTime(iso: string, timeZone: string) {
  const when = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
  const city = timeZone.split("/").pop()?.replaceAll("_", " ") ?? timeZone;
  return `${when} (${city})`;
}
