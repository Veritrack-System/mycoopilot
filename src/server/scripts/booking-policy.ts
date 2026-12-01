/**
 * View or change the discovery-call booking policy until the admin Availability screen exists.
 *
 *   pnpm booking:policy                          show the current policy and daily capacity
 *   pnpm booking:policy --min-notice=60          same-day bookings up to 1 hour before a slot
 *   pnpm booking:policy --daily-cap=4            at most 4 calls per day (--daily-cap=none to lift)
 *   pnpm booking:policy --hours="mon-thu 09:00-12:30,13:30-17:30; fri 09:00-13:00"
 *   pnpm booking:policy --off=2026-12-25         a day off (repeat the flag for more days)
 *   pnpm booking:policy --custom=2026-12-24@09:00-12:00
 *   pnpm booking:policy --clear-override=2026-12-25
 *
 * Other flags: --timezone=Europe/London --duration=30 --step=30 --buffer-before=0
 * --buffer-after=15 --horizon=30 --cancel-cutoff=240 --reschedule-cutoff=240 --reminders=1440,60
 */
import { and, eq } from "drizzle-orm";

import { closeDb, getDb } from "../db/client";
import { eventTypes, scheduleOverrides, scheduleRules, schedules } from "../db/schema";
import { DISCOVERY_SLUG, formatNotice, isTimeZone } from "@/lib/booking";
import { loadLocalEnv } from "./load-env";

loadLocalEnv();

const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
const args = process.argv.slice(2);
const flag = (name: string) => args.filter((arg) => arg.startsWith(`--${name}=`)).map((arg) => arg.slice(name.length + 3));
const one = (name: string) => flag(name)[0];
const int = (name: string) => {
  const raw = one(name);
  if (raw === undefined) return undefined;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0) fail(`--${name} must be a whole number of minutes or days.`);
  return value;
};

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const db = getDb();
const [event] = await db.select().from(eventTypes).where(eq(eventTypes.slug, DISCOVERY_SLUG)).limit(1);
if (!event) fail("No discovery-call event type. Run pnpm db:seed first.");

/* ── Apply changes ─────────────────────────────────────────────────────── */

const updates: Partial<typeof eventTypes.$inferInsert> = {};
const set = <K extends keyof typeof updates>(key: K, value: (typeof updates)[K] | undefined) => {
  if (value !== undefined) updates[key] = value;
};
set("durationMin", int("duration"));
set("slotStepMin", int("step"));
set("bufferBeforeMin", int("buffer-before"));
set("bufferAfterMin", int("buffer-after"));
set("minNoticeMin", int("min-notice"));
set("horizonDays", int("horizon"));
set("cancelCutoffMin", int("cancel-cutoff"));
set("rescheduleCutoffMin", int("reschedule-cutoff"));
const cap = one("daily-cap");
if (cap !== undefined) updates.dailyCap = cap === "none" ? null : (int("daily-cap") ?? null);
const reminders = one("reminders");
if (reminders !== undefined) {
  const list = reminders.split(",").map((item) => Number(item.trim())).filter((n) => Number.isInteger(n) && n > 0);
  updates.reminderOffsetsMin = list;
}
if (Object.keys(updates).length > 0) {
  await db.update(eventTypes).set({ ...updates, updatedAt: new Date() }).where(eq(eventTypes.id, event.id));
}

const zone = one("timezone");
if (zone) {
  if (!isTimeZone(zone)) fail(`Unknown time zone ${zone}. Use an IANA name such as Europe/London.`);
  await db.update(schedules).set({ timezone: zone }).where(eq(schedules.id, event.scheduleId));
}

const hours = one("hours");
if (hours) {
  const rows: { scheduleId: string; weekday: number; startLocal: string; endLocal: string }[] = [];
  for (const part of hours.split(";").map((item) => item.trim()).filter(Boolean)) {
    const [dayPart, windowPart] = part.split(/\s+/, 2);
    if (!dayPart || !windowPart) fail(`Could not read "${part}". Example: "mon-thu 09:00-17:00".`);
    const weekdays = expandDays(dayPart);
    for (const window of windowPart.split(",")) {
      const match = /^(\d{2}:\d{2})-(\d{2}:\d{2})$/.exec(window.trim());
      if (!match?.[1] || !match[2] || match[1] >= match[2]) fail(`Bad time window "${window}". Use HH:MM-HH:MM.`);
      for (const weekday of weekdays) rows.push({ scheduleId: event.scheduleId, weekday, startLocal: match[1], endLocal: match[2] });
    }
  }
  await db.transaction(async (tx) => {
    await tx.delete(scheduleRules).where(eq(scheduleRules.scheduleId, event.scheduleId));
    if (rows.length > 0) await tx.insert(scheduleRules).values(rows);
  });
}

for (const date of flag("off")) {
  assertDate(date);
  await db
    .insert(scheduleOverrides)
    .values({ scheduleId: event.scheduleId, date, kind: "unavailable" })
    .onConflictDoUpdate({
      target: [scheduleOverrides.scheduleId, scheduleOverrides.date],
      set: { kind: "unavailable", windows: null },
    });
}
for (const value of flag("custom")) {
  const [date, windowList] = value.split("@");
  if (!date || !windowList) fail(`Use --custom=YYYY-MM-DD@HH:MM-HH:MM[,HH:MM-HH:MM]`);
  assertDate(date);
  const windows = windowList.split(",").map((window) => {
    const [start, end] = window.split("-");
    if (!start || !end || start >= end) fail(`Bad window ${window}`);
    return { start, end };
  });
  await db
    .insert(scheduleOverrides)
    .values({ scheduleId: event.scheduleId, date, kind: "custom_hours", windows })
    .onConflictDoUpdate({
      target: [scheduleOverrides.scheduleId, scheduleOverrides.date],
      set: { kind: "custom_hours", windows },
    });
}
for (const date of flag("clear-override")) {
  assertDate(date);
  await db
    .delete(scheduleOverrides)
    .where(and(eq(scheduleOverrides.scheduleId, event.scheduleId), eq(scheduleOverrides.date, date)));
}

/* ── Report ────────────────────────────────────────────────────────────── */

const [current] = await db.select().from(eventTypes).where(eq(eventTypes.id, event.id)).limit(1);
const [schedule] = await db.select().from(schedules).where(eq(schedules.id, event.scheduleId)).limit(1);
const rules = await db.select().from(scheduleRules).where(eq(scheduleRules.scheduleId, event.scheduleId));
const overrides = await db.select().from(scheduleOverrides).where(eq(scheduleOverrides.scheduleId, event.scheduleId));
if (!current || !schedule) fail("Policy disappeared while saving.");

console.info(`\nDiscovery call policy  (${schedule.timezone})`);
console.info("─".repeat(52));
for (let weekday = 1; weekday <= 7; weekday += 1) {
  const windows = rules
    .filter((rule) => rule.weekday === weekday)
    .sort((a, b) => a.startLocal.localeCompare(b.startLocal))
    .map((rule) => [rule.startLocal.slice(0, 5), rule.endLocal.slice(0, 5)] as const);
  const label = DAYS[weekday - 1]?.toUpperCase() ?? "";
  if (windows.length === 0) {
    console.info(`${label}  closed`);
    continue;
  }
  const max = maxCallsPerDay(windows, current.durationMin, current.slotStepMin, current.bufferBeforeMin, current.bufferAfterMin);
  const capped = current.dailyCap === null ? max : Math.min(max, current.dailyCap);
  console.info(
    `${label}  ${windows.map(([start, end]) => `${start}-${end}`).join(", ").padEnd(26)} up to ${capped} call${capped === 1 ? "" : "s"}${current.dailyCap !== null && max > current.dailyCap ? ` (fits ${max}, capped)` : ""}`,
  );
}
console.info("─".repeat(52));
console.info(`Call length          ${current.durationMin} min, offered every ${current.slotStepMin} min`);
console.info(`Buffers              ${current.bufferBeforeMin} min before, ${current.bufferAfterMin} min after`);
console.info(`Minimum notice       ${formatNotice(current.minNoticeMin)} (a slot, today included, stays bookable until ${formatNotice(current.minNoticeMin)} before it starts)`);
console.info(`Books ahead          ${current.horizonDays} days`);
console.info(`Daily cap            ${current.dailyCap ?? "none"}`);
console.info(`Cancel online until  ${formatNotice(current.cancelCutoffMin)} before`);
console.info(`Move online until    ${formatNotice(current.rescheduleCutoffMin)} before`);
console.info(`Reminders            ${current.reminderOffsetsMin.map((minutes) => `${formatNotice(minutes)} before`).join(", ") || "none"}`);
if (overrides.length > 0) {
  console.info("Overrides");
  for (const item of overrides.sort((a, b) => a.date.localeCompare(b.date))) {
    console.info(
      `  ${item.date}  ${item.kind === "unavailable" ? "day off" : (item.windows ?? []).map((w) => `${w.start}-${w.end}`).join(", ")}`,
    );
  }
}
console.info("");
await closeDb();

function expandDays(value: string): number[] {
  const parts = value.toLowerCase().split(",");
  const result = new Set<number>();
  for (const part of parts) {
    const [from, to] = part.split("-") as [string, string | undefined];
    const a = DAYS.indexOf(from as (typeof DAYS)[number]);
    const b = to ? DAYS.indexOf(to as (typeof DAYS)[number]) : a;
    if (a < 0 || b < 0 || b < a) fail(`Unknown days "${part}". Use mon..sun, e.g. mon-thu or sat,sun.`);
    for (let day = a; day <= b; day += 1) result.add(day + 1);
  }
  return [...result];
}

function assertDate(value: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) fail(`Dates look like 2026-12-25, not ${value}.`);
}

/** Greedy: the most back-to-back calls that fit the windows with buffers and the slot grid. */
function maxCallsPerDay(
  windows: readonly (readonly [string, string])[],
  duration: number,
  step: number,
  before: number,
  after: number,
): number {
  const toMin = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5));
  let count = 0;
  let freeFrom = -Infinity; // earliest minute the next call's buffered block may start
  for (const [start, end] of windows) {
    for (let cursor = toMin(start); cursor + duration <= toMin(end); cursor += step) {
      if (cursor - before >= freeFrom) {
        count += 1;
        freeFrom = cursor + duration + after;
      }
    }
  }
  return count;
}
