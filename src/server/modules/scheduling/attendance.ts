/**
 * Meeting outcomes: after a confirmed call ends, read the Google Meet record for that
 * booking's own Meet link and decide Completed, No-show or Needs review.
 *
 * Time passing is never treated as proof. The rule (see docs/build/MEETING_OUTCOMES.md):
 *  - host and someone else joined         → completed
 *  - only the host joined                 → no_show
 *  - only someone else joined             → needs_review (the guest may have waited alone)
 *  - no Meet record, after the final look → no_show (the room never opened)
 *  - Meet could not be read               → needs_review (never guess completed)
 *
 * Off by default. It runs only for organisations that turned on
 * Settings → Meeting outcomes, which needs the Meet permission on the Google connection.
 */
import { and, asc, eq, gt, inArray, lt } from "drizzle-orm";

import { getDb } from "../../db/client";
import {
  bookings,
  organisations,
  type Attendance,
  type AttendanceParticipant,
} from "../../db/schema";
import { CalendarNotConnected, GoogleApiError, calendarAccess, googleFetch } from "./google-busy";

export const MEET_SCOPE = "https://www.googleapis.com/auth/meetings.space.readonly";

/** First look this long after the scheduled end (Meet writes the record once the call closes). */
export const SETTLE_MS = 20 * 60_000;
/** A missing record or a Meet error becomes final this long after the scheduled end. */
export const FINAL_MS = 3 * 60 * 60_000;
/** Do not look again sooner than this. */
const RECHECK_MS = 15 * 60_000;
/** Meet deletes records 30 days after the call; stay inside that. */
const LOOKBACK_MS = 25 * 86_400_000;
/** Ignore conferences that started this long before the booked start (an early test join). */
const EARLY_MS = 60 * 60_000;
const BATCH = 20;

const MEET_API = "https://meet.googleapis.com/v2";

/* ── Settings ───────────────────────────────────────────────────────────── */

type OrgSettings = { bookings?: { autoOutcomes?: boolean } } & Record<string, unknown>;

export function autoOutcomesFrom(settings: unknown): boolean {
  return (settings as OrgSettings | null)?.bookings?.autoOutcomes === true;
}

/* ── The decision (pure) ────────────────────────────────────────────────── */

export type MeetReading =
  | { record: "found"; ongoing: boolean; participants: AttendanceParticipant[]; startedAt: string; endedAt: string | null }
  | { record: "missing" }
  | { record: "unreadable"; permanent: boolean; detail: string };

export type Verdict = { verdict: Attendance["verdict"]; reason: string };

export function decideAttendance(reading: MeetReading, endAt: Date, now: Date): Verdict {
  const final = now.getTime() >= endAt.getTime() + FINAL_MS;

  if (reading.record === "unreadable") {
    if (reading.permanent || final) {
      return { verdict: "needs_review", reason: `Meet could not be read: ${reading.detail}` };
    }
    return { verdict: "waiting", reason: `Meet could not be read yet (${reading.detail}). Trying again.` };
  }

  if (reading.record === "missing" || reading.participants.length === 0) {
    if (!final) return { verdict: "waiting", reason: "No Meet record yet. Checking again later." };
    return { verdict: "no_show", reason: "No one opened the Meet for this call." };
  }

  if (reading.ongoing && !final) {
    return { verdict: "waiting", reason: "The Meet is still running." };
  }

  const hostJoined = reading.participants.some((person) => person.role === "host");
  const guestJoined = reading.participants.some((person) => person.role === "guest");
  if (hostJoined && guestJoined) return { verdict: "completed", reason: "The host and the guest joined the Meet." };
  if (hostJoined) return { verdict: "no_show", reason: "Only the host joined the Meet." };
  return {
    verdict: "needs_review",
    reason: "Someone joined the Meet but the host's Google account did not. Check whether the call happened.",
  };
}

/** `https://meet.google.com/abc-defg-hij` → `abc-defg-hij`. */
export function meetingCode(meetUrl: string | null): string | null {
  if (!meetUrl) return null;
  const match = /meet\.google\.com\/([a-z]{3}-[a-z]{4}-[a-z]{3})/i.exec(meetUrl);
  return match?.[1]?.toLowerCase() ?? null;
}

/* ── Reading Meet ───────────────────────────────────────────────────────── */

type RawRecord = { name: string; startTime?: string; endTime?: string };
type RawParticipant = {
  name: string;
  earliestStartTime?: string;
  latestEndTime?: string;
  signedinUser?: { user?: string; displayName?: string };
  anonymousUser?: { displayName?: string };
  phoneUser?: { displayName?: string };
};

export function toParticipant(raw: RawParticipant, hostSub: string): AttendanceParticipant | null {
  if (!raw.earliestStartTime) return null;
  const base = { firstJoin: raw.earliestStartTime, lastLeave: raw.latestEndTime ?? null };
  if (raw.signedinUser) {
    const host = raw.signedinUser.user === `users/${hostSub}`;
    return {
      ...base,
      name: raw.signedinUser.displayName ?? (host ? "Host" : "Guest"),
      role: host ? "host" : "guest",
      kind: "signed_in",
    };
  }
  if (raw.anonymousUser) return { ...base, name: raw.anonymousUser.displayName ?? "Guest", role: "guest", kind: "anonymous" };
  if (raw.phoneUser) return { ...base, name: raw.phoneUser.displayName ?? "Phone", role: "guest", kind: "phone" };
  return null;
}

/** Reads every conference held on this booking's Meet link around the booked time. */
export async function readMeet(input: {
  token: string;
  hostSub: string;
  code: string;
  startAt: Date;
  endAt: Date;
  now: Date;
}): Promise<MeetReading> {
  const from = new Date(input.startAt.getTime() - EARLY_MS).toISOString();
  const to = input.now.toISOString();
  const filter = `space.meeting_code = "${input.code}" AND start_time >= "${from}" AND start_time <= "${to}"`;
  try {
    const records: RawRecord[] = [];
    let page: string | undefined;
    do {
      const url = new URL(`${MEET_API}/conferenceRecords`);
      url.searchParams.set("filter", filter);
      url.searchParams.set("pageSize", "25");
      if (page) url.searchParams.set("pageToken", page);
      const body = await googleFetch<{ conferenceRecords?: RawRecord[]; nextPageToken?: string }>(
        input.token,
        url.toString(),
        { method: "GET" },
      );
      records.push(...(body?.conferenceRecords ?? []));
      page = body?.nextPageToken;
    } while (page && records.length < 100);
    if (records.length === 0) return { record: "missing" };

    // A call that drops and restarts makes a new record: merge people across them.
    const people = new Map<string, AttendanceParticipant>();
    for (const record of records) {
      let token: string | undefined;
      do {
        const url = new URL(`${MEET_API}/${record.name}/participants`);
        url.searchParams.set("pageSize", "250");
        if (token) url.searchParams.set("pageToken", token);
        const body = await googleFetch<{ participants?: RawParticipant[]; nextPageToken?: string }>(
          input.token,
          url.toString(),
          { method: "GET" },
        );
        for (const raw of body?.participants ?? []) {
          const person = toParticipant(raw, input.hostSub);
          if (!person) continue;
          const key = raw.signedinUser?.user ?? `${person.kind}:${person.name}`;
          const seen = people.get(key);
          people.set(key, seen ? merge(seen, person) : person);
        }
        token = body?.nextPageToken;
      } while (token);
    }
    const starts = records.map((record) => record.startTime).filter((value): value is string => Boolean(value));
    const ends = records.map((record) => record.endTime);
    const ongoing = ends.some((value) => !value);
    return {
      record: "found",
      ongoing,
      participants: [...people.values()].sort((a, b) => a.firstJoin.localeCompare(b.firstJoin)),
      startedAt: starts.sort()[0] ?? input.startAt.toISOString(),
      endedAt: ongoing ? null : (ends.filter((value): value is string => Boolean(value)).sort().at(-1) ?? null),
    };
  } catch (error) {
    if (error instanceof GoogleApiError) {
      const permanent = error.status === 401 || error.status === 403 || error.status === 400 || error.status === 404;
      const detail =
        error.status === 401 || error.status === 403
          ? "Google refused access to Meet. Reconnect Google Calendar and allow Meet."
          : `Google Meet responded ${error.status}.`;
      return { record: "unreadable", permanent, detail };
    }
    return { record: "unreadable", permanent: false, detail: "Google Meet did not answer." };
  }
}

function merge(a: AttendanceParticipant, b: AttendanceParticipant): AttendanceParticipant {
  const lastLeave = a.lastLeave === null || b.lastLeave === null ? null : a.lastLeave > b.lastLeave ? a.lastLeave : b.lastLeave;
  return { ...a, firstJoin: a.firstJoin < b.firstJoin ? a.firstJoin : b.firstJoin, lastLeave };
}

/* ── The sweep (runs on the job clock) ──────────────────────────────────── */

/**
 * Looks at confirmed calls that ended at least SETTLE_MS ago, for organisations with
 * meeting outcomes on. Returns the ids of jobs (emails) it queued.
 */
export async function settleFinishedCalls(now = new Date()): Promise<string[]> {
  const db = getDb();
  const enabledOrgs = (
    await db.select({ id: organisations.id, settings: organisations.settings }).from(organisations)
  )
    .filter((org) => autoOutcomesFrom(org.settings))
    .map((org) => org.id);
  if (enabledOrgs.length === 0) return [];

  const due = await db
    .select({
      id: bookings.id,
      version: bookings.version,
      startAt: bookings.startAt,
      endAt: bookings.endAt,
      meetUrl: bookings.meetUrl,
      hostMembershipId: bookings.hostMembershipId,
      attendance: bookings.attendance,
    })
    .from(bookings)
    .where(
      and(
        inArray(bookings.orgId, enabledOrgs),
        eq(bookings.status, "confirmed"),
        lt(bookings.endAt, new Date(now.getTime() - SETTLE_MS)),
        gt(bookings.endAt, new Date(now.getTime() - LOOKBACK_MS)),
      ),
    )
    .orderBy(asc(bookings.endAt))
    .limit(BATCH * 3);

  const { applyAttendance } = await import("./lifecycle");
  const jobIds: string[] = [];
  let looked = 0;
  for (const booking of due) {
    if (looked >= BATCH) break;
    const last = booking.attendance?.checkedAt ? new Date(booking.attendance.checkedAt).getTime() : 0;
    if (now.getTime() - last < RECHECK_MS) continue;
    looked += 1;

    const reading = await readingFor(booking, now);
    const { verdict, reason } = decideAttendance(reading, booking.endAt, now);
    const attendance: Attendance = {
      checkedAt: now.toISOString(),
      checks: (booking.attendance?.checks ?? 0) + 1,
      record: reading.record,
      startedAt: reading.record === "found" ? reading.startedAt : null,
      endedAt: reading.record === "found" ? reading.endedAt : null,
      participants: reading.record === "found" ? reading.participants : [],
      verdict,
      reason,
    };
    jobIds.push(...(await applyAttendance(booking.id, booking.version, attendance)));
  }
  return jobIds;
}

export async function readingFor(
  booking: { startAt: Date; endAt: Date; meetUrl: string | null; hostMembershipId: string },
  now: Date,
): Promise<MeetReading> {
  let access: Awaited<ReturnType<typeof calendarAccess>>;
  try {
    access = await calendarAccess(booking.hostMembershipId);
  } catch (error) {
    if (error instanceof CalendarNotConnected) access = null;
    else return { record: "unreadable", permanent: false, detail: "Google sign-in did not answer." };
  }
  if (!access) return { record: "unreadable", permanent: true, detail: "Google Calendar is not connected." };
  if (!access.scopes.includes(MEET_SCOPE)) {
    return {
      record: "unreadable",
      permanent: true,
      detail: "The Google connection has no Meet permission. Reconnect Google Calendar and allow Meet.",
    };
  }
  const code = meetingCode(booking.meetUrl);
  if (!code) return { record: "unreadable", permanent: true, detail: "This booking has no Meet link." };
  return readMeet({
    token: access.token,
    hostSub: access.googleSub,
    code,
    startAt: booking.startAt,
    endAt: booking.endAt,
    now,
  });
}
