export type LocalParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
};

export function localParts(instant: Date, timeZone: string): LocalParts {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  const bag: Record<string, string> = {};
  for (const part of dtf.formatToParts(instant)) {
    if (part.type !== "literal") bag[part.type] = part.value;
  }
  const hourRaw = bag["hour"];
  const hour = hourRaw === "24" ? 0 : Number(hourRaw);
  return {
    year: Number(bag["year"]),
    month: Number(bag["month"]),
    day: Number(bag["day"]),
    hour,
    minute: Number(bag["minute"]),
  };
}

export function dateKey(parts: Pick<LocalParts, "year" | "month" | "day">): string {
  return `${String(parts.year).padStart(4, "0")}-${pad(parts.month)}-${pad(parts.day)}`;
}

/** Calendar-day arithmetic on a YYYY-MM-DD key. This does not apply a time zone. */
export function addDays(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  const utc = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, (day ?? 1) + days));
  return utc.toISOString().slice(0, 10);
}

/**
 * Wall-clock time in an IANA zone, as an absolute instant.
 * A spring-forward gap returns null. An autumn overlap returns the earlier instant.
 */
export function zonedLocalToUtc(date: string, time: string, timeZone: string): Date | null {
  const [year, month, day] = date.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);
  if (
    year === undefined ||
    month === undefined ||
    day === undefined ||
    hour === undefined ||
    minute === undefined
  ) {
    return null;
  }
  const guess = Date.UTC(year, month - 1, day, hour, minute, 0);
  const corrected =
    guess - zoneOffsetMs(new Date(guess - zoneOffsetMs(new Date(guess), timeZone)), timeZone);
  const instant = new Date(corrected);
  const back = localParts(instant, timeZone);
  if (
    back.year !== year ||
    back.month !== month ||
    back.day !== day ||
    back.hour !== hour ||
    back.minute !== minute
  ) {
    return null;
  }
  const earlier = new Date(corrected - 60 * 60 * 1000);
  const earlierParts = localParts(earlier, timeZone);
  if (
    earlierParts.year === year &&
    earlierParts.month === month &&
    earlierParts.day === day &&
    earlierParts.hour === hour &&
    earlierParts.minute === minute
  ) {
    return earlier;
  }
  return instant;
}

function zoneOffsetMs(instant: Date, timeZone: string): number {
  const parts = localParts(instant, timeZone);
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, 0);
  return asUtc - instant.getTime();
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}
