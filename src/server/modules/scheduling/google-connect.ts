import { createHash, timingSafeEqual } from "node:crypto";

import { and, eq } from "drizzle-orm";

import { DISCOVERY_SLUG } from "@/lib/booking";
import { getAuth } from "../../auth/auth";
import { resolveActor, type Actor } from "../../authz/resolve";
import { getDb } from "../../db/client";
import { bookings, calendarConnections, calendarSelections, eventTypes } from "../../db/schema";
import { allowUnverifiedSlots, getServerEnv, googleConfigured } from "../../env";
import { encryptSecret, randomToken } from "../../lib/crypto";
import { runDueJobs } from "../../jobs/runner";
import { MEET_SCOPE } from "./attendance";
import { syncGoogleBooking } from "./sync-google";

const COOKIE = "cp_google_oauth";
const CALLBACK_PATH = "/api/integrations/google/callback";

/** Thrown when the discovery event the public booking page uses does not exist yet. */
export class DiscoveryNotReady extends Error {
  constructor() {
    super("The discovery call is not set up yet.");
    this.name = "DiscoveryNotReady";
  }
}

type ReturnTo = "admin" | "setup";

/**
 * The open /connect page is a localhost setup aid. On any other host the start and
 * callback require a signed-in member with integrations.manage.
 */
export function localConnectAllowed(hostHeader: string | null): boolean {
  if (!allowUnverifiedSlots()) return false;
  const withoutPort = (hostHeader ?? "").replace(/:\d+$/, "");
  const hostname = withoutPort.startsWith("[") ? withoutPort.slice(1, -1) : withoutPort;
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
}
const SCOPES = [
  "openid",
  "email",
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/calendar.freebusy",
  "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
  // Optional: lets the after-call check read who joined the booking's Meet. A host can
  // untick it on Google's consent screen; booking still works, outcomes stay manual.
  MEET_SCOPE,
];

export async function beginGoogleConnect(request: Request): Promise<Response> {
  const local = localConnectAllowed(request.headers.get("host"));
  const returnTo = connectReturn(request, local);
  if (!local) {
    const denied = await requireConnectActor(request);
    if (denied) return denied;
  }
  if (!googleConfigured()) return redirect(connectError(returnTo, "setup"));
  const host = await hostMembership();
  if (!host) return redirect(connectError(returnTo, "missing"));
  const env = getServerEnv();
  const state = randomToken(24);
  const verifier = randomToken(32);
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", env.GOOGLE_CLIENT_ID ?? "");
  url.searchParams.set("redirect_uri", googleRedirectUri(request));
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", SCOPES.join(" "));
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("include_granted_scopes", "true");
  url.searchParams.set("state", state);
  url.searchParams.set("code_challenge", challenge);
  url.searchParams.set("code_challenge_method", "S256");
  return redirect(
    url.toString(),
    `${COOKIE}=${encodeURIComponent(`${state}.${verifier}.${returnTo}`)}; ${sessionCookie(request, 600)}`,
  );
}

export async function finishGoogleConnect(request: Request): Promise<Response> {
  const saved = readOauthCookie(request);
  const returnTo = saved?.returnTo ?? "admin";
  const local = localConnectAllowed(request.headers.get("host"));
  if (!local) {
    const denied = await requireConnectActor(request);
    if (denied) return denied;
  }
  const url = new URL(request.url);
  if (url.searchParams.get("error")) return redirect(connectError(returnTo, "denied"), clearCookie(request));
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state || !saved || !same(state, saved.state)) {
    return redirect(connectError(returnTo, "state"), clearCookie(request));
  }

  try {
    const token = await exchangeCode(code, saved.verifier, googleRedirectUri(request));
    const granted = token.scope.split(" ");
    if (!granted.includes("https://www.googleapis.com/auth/calendar.events")) {
      return redirect(connectError(returnTo, "scopes"), clearCookie(request));
    }
    const profile = await googleJson<{ sub: string; email: string }>(
      token.access_token,
      "https://openidconnect.googleapis.com/v1/userinfo",
    );
    const calendars = await listCalendars(token.access_token);
    const host = await hostMembership();
    if (!host) return redirect(connectError(returnTo, "missing"), clearCookie(request));
    await storeConnection({
      orgId: host.orgId,
      membershipId: host.membershipId,
      sub: profile.sub,
      email: profile.email,
      refreshToken: token.refresh_token,
      scopes: granted,
      calendars,
    });
    const confirmed = await confirmPending(host.membershipId);
    const done =
      returnTo === "admin"
        ? `/admin/integrations?google=connected&confirmed=${confirmed}`
        : `/connect?connected=1&confirmed=${confirmed}`;
    return redirect(done, clearCookie(request));
  } catch (error) {
    console.error(error);
    return redirect(connectError(returnTo, "token"), clearCookie(request));
  }
}

export async function loadHostCalendar(): Promise<{ connected: boolean; email: string | null }> {
  const host = await hostMembership();
  if (!host) throw new DiscoveryNotReady();
  const [connection] = await getDb()
    .select({ email: calendarConnections.googleEmail, status: calendarConnections.status })
    .from(calendarConnections)
    .where(
      and(
        eq(calendarConnections.membershipId, host.membershipId),
        eq(calendarConnections.provider, "google"),
      ),
    )
    .limit(1);
  return {
    connected: connection?.status === "connected",
    email: connection?.email ?? null,
  };
}

async function hostMembership(): Promise<{ orgId: string; membershipId: string } | null> {
  const [host] = await getDb()
    .select({ orgId: eventTypes.orgId, membershipId: eventTypes.hostMembershipId })
    .from(eventTypes)
    .where(and(eq(eventTypes.slug, DISCOVERY_SLUG), eq(eventTypes.active, true)))
    .limit(1);
  return host ?? null;
}

async function actorFromRequest(request: Request): Promise<Actor | null> {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session) return null;
  return resolveActor(session.user.id);
}

async function requireConnectActor(request: Request): Promise<Response | null> {
  const actor = await actorFromRequest(request);
  if (!actor) return redirect("/admin/sign-in");
  if (!actor.permissions.has("integrations.manage")) {
    return new Response("You don't have permission to connect the calendar.", { status: 403 });
  }
  return null;
}

function connectReturn(request: Request, local: boolean): ReturnTo {
  if (!local) return "admin";
  return new URL(request.url).searchParams.get("return") === "admin" ? "admin" : "setup";
}

function connectError(returnTo: ReturnTo, code: string): string {
  if (returnTo === "admin") return `/admin/integrations?google=error&reason=${encodeURIComponent(code)}`;
  return `/connect?error=${encodeURIComponent(code)}`;
}

/**
 * Callback Google should return to. Uses this request's host so localhost and the
 * deployed site each finish on the same origin that started the connection.
 * Google still rejects any URI that is not registered on the OAuth client.
 */
export function googleRedirectUri(request: Request): string {
  return `${originOf(request)}${CALLBACK_PATH}`;
}

function originOf(request: Request): string {
  const rawHost = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  const host = rawHost?.split(",")[0]?.trim();
  if (!host) return new URL(request.url).origin;
  const forwarded = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const proto =
    forwarded ?? (host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https");
  return `${proto}://${host}`;
}

function readOauthCookie(request: Request): { state: string; verifier: string; returnTo: ReturnTo } | null {
  const saved = readCookie(request, COOKIE);
  if (!saved) return null;
  const [state, verifier, returnTo] = saved.split(".");
  if (!state || !verifier) return null;
  return { state, verifier, returnTo: returnTo === "setup" ? "setup" : "admin" };
}

async function exchangeCode(code: string, verifier: string, redirectUri: string): Promise<{
  access_token: string;
  refresh_token: string;
  scope: string;
}> {
  const env = getServerEnv();
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID ?? "",
      client_secret: env.GOOGLE_CLIENT_SECRET ?? "",
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
      code_verifier: verifier,
    }),
  });
  const payload = (await response.json()) as {
    access_token?: string;
    refresh_token?: string;
    scope?: string;
    error?: string;
  };
  if (!response.ok || !payload.access_token || !payload.refresh_token || !payload.scope) {
    throw new Error(payload.error ?? "Google did not return a refresh token.");
  }
  return {
    access_token: payload.access_token,
    refresh_token: payload.refresh_token,
    scope: payload.scope,
  };
}

type CalendarChoice = { id: string; summary: string; primary?: boolean; accessRole?: string };

async function listCalendars(accessToken: string): Promise<CalendarChoice[]> {
  const body = await googleJson<{ items?: CalendarChoice[] }>(
    accessToken,
    "https://www.googleapis.com/calendar/v3/users/me/calendarList",
  );
  const usable = (body.items ?? []).filter(
    (item) => item.id && (item.primary || item.accessRole === "owner" || item.accessRole === "writer"),
  );
  return usable.length > 0 ? usable : [{ id: "primary", summary: "Primary", primary: true }];
}

async function googleJson<T>(accessToken: string, url: string): Promise<T> {
  const response = await fetch(url, { headers: { authorization: `Bearer ${accessToken}` } });
  if (!response.ok) throw new Error(`Google responded ${response.status} for ${new URL(url).pathname}`);
  return (await response.json()) as T;
}

async function storeConnection(input: {
  orgId: string;
  membershipId: string;
  sub: string;
  email: string;
  refreshToken: string;
  scopes: string[];
  calendars: CalendarChoice[];
}) {
  const env = getServerEnv();
  if (!env.TOKEN_ENCRYPTION_KEY) throw new Error("TOKEN_ENCRYPTION_KEY is not set.");
  const secret = encryptSecret(input.refreshToken, env.TOKEN_ENCRYPTION_KEY);
  const db = getDb();
  const [connection] = await db
    .insert(calendarConnections)
    .values({
      orgId: input.orgId,
      membershipId: input.membershipId,
      googleSub: input.sub,
      googleEmail: input.email,
      scopes: input.scopes,
      refreshTokenCt: secret.ciphertext,
      refreshTokenIv: secret.iv,
      keyVersion: env.TOKEN_ENCRYPTION_KEY_VERSION,
      status: "connected",
      lastError: null,
    })
    .onConflictDoUpdate({
      target: [calendarConnections.orgId, calendarConnections.membershipId, calendarConnections.provider],
      set: {
        googleSub: input.sub,
        googleEmail: input.email,
        scopes: input.scopes,
        refreshTokenCt: secret.ciphertext,
        refreshTokenIv: secret.iv,
        keyVersion: env.TOKEN_ENCRYPTION_KEY_VERSION,
        status: "connected",
        lastError: null,
      },
    })
    .returning({ id: calendarConnections.id });
  if (!connection) throw new Error("Could not store the calendar connection.");
  await db.delete(calendarSelections).where(eq(calendarSelections.connectionId, connection.id));
  const writeId = input.calendars.find((item) => item.primary)?.id ?? input.calendars[0]?.id ?? "primary";
  await db.insert(calendarSelections).values(
    input.calendars.map((item) => ({
      connectionId: connection.id,
      calendarId: item.id,
      summary: item.summary || item.id,
      checkConflicts: true,
      isWriteTarget: item.id === writeId,
    })),
  );
}

async function confirmPending(membershipId: string): Promise<number> {
  const pending = await getDb()
    .select({ id: bookings.id })
    .from(bookings)
    .where(and(eq(bookings.hostMembershipId, membershipId), eq(bookings.status, "pending_sync")));
  let confirmed = 0;
  for (const booking of pending) {
    const result = await syncGoogleBooking(booking.id).catch((error: unknown) => {
      console.error(error);
      return { status: "pending" as const };
    });
    if (result.status === "confirmed") confirmed += 1;
  }
  await runDueJobs(10).catch((error: unknown) => {
    console.error(error);
  });
  return confirmed;
}

function readCookie(request: Request, name: string): string | undefined {
  const header = request.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

function same(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

function clearCookie(request: Request): string {
  return `${COOKIE}=; ${sessionCookie(request, 0)}`;
}

function sessionCookie(request: Request, maxAge: number): string {
  const forwarded = request.headers.get("x-forwarded-proto");
  const secure = forwarded === "https" || new URL(request.url).protocol === "https:";
  return `HttpOnly; Path=/; Max-Age=${maxAge}; SameSite=Lax${secure ? "; Secure" : ""}`;
}

function redirect(location: string, cookie?: string): Response {
  const headers = new Headers({ location });
  if (cookie) headers.set("set-cookie", cookie);
  return new Response(null, { status: 302, headers });
}
