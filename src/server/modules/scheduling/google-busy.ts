import { and, eq } from "drizzle-orm";

import { allowUnverifiedSlots, getServerEnv, googleConfigured } from "../../env";
import { decryptSecret } from "../../lib/crypto";
import { getDb } from "../../db/client";
import { calendarConnections, calendarSelections } from "../../db/schema";
import type { BusyInterval } from "./slots";

export class CalendarNotConnected extends Error {
  constructor() {
    super("Google Calendar is not connected.");
    this.name = "CalendarNotConnected";
  }
}

const BUSY_TTL_MS = 60_000;
const busyCache = new Map<string, { at: number; value: { verified: boolean; busy: BusyInterval[] } }>();

/** Busy time from the host's conflict calendars. Dev may continue unverified. */
export async function googleBusy(input: {
  membershipId: string;
  from: Date;
  to: Date;
}): Promise<{ verified: boolean; busy: BusyInterval[] }> {
  const key = `${input.membershipId}:${input.from.toISOString()}:${input.to.toISOString()}`;
  const cached = busyCache.get(key);
  if (cached && Date.now() - cached.at < BUSY_TTL_MS) return cached.value;

  const value = await loadGoogleBusy(input);
  if (value.verified) {
    busyCache.set(key, { at: Date.now(), value });
    if (busyCache.size > 20) {
      const oldest = busyCache.keys().next().value;
      if (oldest) busyCache.delete(oldest);
    }
  }
  return value;
}

async function loadGoogleBusy(input: {
  membershipId: string;
  from: Date;
  to: Date;
}): Promise<{ verified: boolean; busy: BusyInterval[] }> {
  if (!googleConfigured()) {
    if (allowUnverifiedSlots()) return { verified: false, busy: [] };
    throw new CalendarNotConnected();
  }
  const access = await calendarAccess(input.membershipId);
  if (!access) {
    if (allowUnverifiedSlots()) return { verified: false, busy: [] };
    throw new CalendarNotConnected();
  }
  const body = await googleFetch<{
    calendars?: Record<string, { busy?: { start?: string; end?: string }[] }>;
  }>(access.token, "https://www.googleapis.com/calendar/v3/freeBusy", {
    method: "POST",
    body: JSON.stringify({
      timeMin: input.from.toISOString(),
      timeMax: input.to.toISOString(),
      items: access.conflictCalendarIds.map((id) => ({ id })),
    }),
  });
  const busy: BusyInterval[] = [];
  for (const calendar of Object.values(body.calendars ?? {})) {
    for (const interval of calendar.busy ?? []) {
      if (!interval.start || !interval.end) continue;
      busy.push({ start: new Date(interval.start), end: new Date(interval.end) });
    }
  }
  return { verified: true, busy };
}

export async function calendarAccess(membershipId: string): Promise<{
  token: string;
  writeCalendarId: string;
  conflictCalendarIds: string[];
  connectionId: string;
} | null> {
  const db = getDb();
  const [connection] = await db
    .select()
    .from(calendarConnections)
    .where(
      and(
        eq(calendarConnections.membershipId, membershipId),
        eq(calendarConnections.status, "connected"),
      ),
    )
    .limit(1);
  if (!connection) return null;
  const key = getServerEnv().TOKEN_ENCRYPTION_KEY;
  if (!key) throw new Error("TOKEN_ENCRYPTION_KEY is required once Google Calendar is connected.");
  const refresh = decryptSecret(
    { ciphertext: connection.refreshTokenCt, iv: connection.refreshTokenIv },
    key,
  );
  const token = await refreshAccessToken(refresh, connection.id);
  const selections = await db
    .select()
    .from(calendarSelections)
    .where(eq(calendarSelections.connectionId, connection.id));
  const write = selections.find((item) => item.isWriteTarget)?.calendarId ?? "primary";
  const conflicts = selections.filter((item) => item.checkConflicts).map((item) => item.calendarId);
  return {
    token,
    writeCalendarId: write,
    conflictCalendarIds: conflicts.length > 0 ? conflicts : [write],
    connectionId: connection.id,
  };
}

async function refreshAccessToken(refreshToken: string, connectionId: string): Promise<string> {
  const env = getServerEnv();
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID ?? "",
      client_secret: env.GOOGLE_CLIENT_SECRET ?? "",
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });
  const payload = (await response.json()) as { access_token?: string; error?: string };
  if (!response.ok || !payload.access_token) {
    if (payload.error === "invalid_grant") {
      await getDb()
        .update(calendarConnections)
        .set({ status: "reconnect_required", lastError: "invalid_grant" })
        .where(eq(calendarConnections.id, connectionId));
    }
    throw new CalendarNotConnected();
  }
  return payload.access_token;
}

export async function googleFetch<T>(token: string, url: string, init: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Google Calendar responded ${response.status}: ${detail.slice(0, 300)}`);
  }
  return (await response.json()) as T;
}
