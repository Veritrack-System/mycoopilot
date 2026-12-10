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

/** A non-2xx answer from Google, with the status kept for decisions (404, 409, 410, 429...). */
export class GoogleApiError extends Error {
  constructor(
    readonly status: number,
    detail: string,
  ) {
    super(`Google Calendar responded ${status}: ${detail.slice(0, 300)}`);
    this.name = "GoogleApiError";
  }
}

const BUSY_TTL_MS = 60_000;
const GOOGLE_TIMEOUT_MS = 8_000;
const busyCache = new Map<string, { at: number; value: { verified: boolean; busy: BusyInterval[] } }>();
const accessTokens = new Map<string, { token: string; expiresAt: number }>();

/**
 * Busy time from the host's conflict calendars. Browsing uses a 60-second cache per
 * server instance; `fresh: true` (used right before a booking is written) skips it.
 * Development may continue unverified when no calendar is connected.
 */
export async function googleBusy(input: {
  membershipId: string;
  from: Date;
  to: Date;
  fresh?: boolean;
}): Promise<{ verified: boolean; busy: BusyInterval[] }> {
  // Round to the minute so requests inside the TTL share an entry.
  const key = `${input.membershipId}:${Math.floor(input.from.getTime() / 60_000)}:${Math.floor(input.to.getTime() / 60_000)}`;
  if (!input.fresh) {
    const cached = busyCache.get(key);
    if (cached && Date.now() - cached.at < BUSY_TTL_MS) return cached.value;
  }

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

/** Forget cached busy time, e.g. after a booking changes the host calendar. */
export function clearBusyCache(): void {
  busyCache.clear();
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
    calendars?: Record<string, { busy?: { start?: string; end?: string }[]; errors?: unknown[] }>;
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
    // A calendar Google could not read must not look free.
    if (calendar.errors && calendar.errors.length > 0) throw new CalendarNotConnected();
    for (const interval of calendar.busy ?? []) {
      if (!interval.start || !interval.end) continue;
      busy.push({ start: new Date(interval.start), end: new Date(interval.end) });
    }
  }
  return { verified: true, busy };
}

export type CalendarAccess = {
  token: string;
  writeCalendarId: string;
  conflictCalendarIds: string[];
  connectionId: string;
  /** The Google account id (OIDC sub). Meet names a signed-in person `users/{this id}`. */
  googleSub: string;
  /** OAuth scopes the host granted when connecting. */
  scopes: string[];
};

export async function calendarAccess(membershipId: string): Promise<CalendarAccess | null> {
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
  const token = await accessTokenFor(connection);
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
    googleSub: connection.googleSub,
    scopes: connection.scopes,
  };
}

/** Reuses a live access token for this server instance; refreshes a minute before expiry. */
async function accessTokenFor(connection: {
  id: string;
  refreshTokenCt: Buffer;
  refreshTokenIv: Buffer;
}): Promise<string> {
  const cached = accessTokens.get(connection.id);
  if (cached && cached.expiresAt - 60_000 > Date.now()) return cached.token;
  const key = getServerEnv().TOKEN_ENCRYPTION_KEY;
  if (!key) throw new Error("TOKEN_ENCRYPTION_KEY is required once Google Calendar is connected.");
  const refresh = decryptSecret(
    { ciphertext: connection.refreshTokenCt, iv: connection.refreshTokenIv },
    key,
  );
  const fresh = await refreshAccessToken(refresh, connection.id);
  accessTokens.set(connection.id, fresh);
  return fresh.token;
}

async function refreshAccessToken(
  refreshToken: string,
  connectionId: string,
): Promise<{ token: string; expiresAt: number }> {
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
    signal: AbortSignal.timeout(GOOGLE_TIMEOUT_MS),
  });
  const payload = (await response.json()) as {
    access_token?: string;
    expires_in?: number;
    error?: string;
  };
  if (!response.ok || !payload.access_token) {
    if (payload.error === "invalid_grant") {
      accessTokens.delete(connectionId);
      await getDb()
        .update(calendarConnections)
        .set({ status: "reconnect_required", lastError: "invalid_grant" })
        .where(eq(calendarConnections.id, connectionId));
    }
    throw new CalendarNotConnected();
  }
  return {
    token: payload.access_token,
    expiresAt: Date.now() + (payload.expires_in ?? 3600) * 1000,
  };
}

export async function googleFetch<T>(
  token: string,
  url: string,
  init: RequestInit & { timeoutMs?: number },
): Promise<T> {
  const { timeoutMs, ...rest } = init;
  const response = await fetch(url, {
    ...rest,
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      ...(rest.headers ?? {}),
    },
    signal: AbortSignal.timeout(timeoutMs ?? GOOGLE_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new GoogleApiError(response.status, await response.text());
  }
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}
