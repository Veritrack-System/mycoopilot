import { createHash, randomBytes } from "node:crypto";

import { eq, lt } from "drizzle-orm";
import { isbot } from "isbot";

import { getDb, getSql } from "../../db/client";
import { analyticsProperties, analyticsSalts } from "../../db/schema";
import { getServerEnv } from "../../env";
import { geoFromHeaders, parseUserAgent, type Agent, type Geo } from "./normalize";

export const DEFAULT_PROPERTY_KEY = "cp_web";

export type AnalyticsProperty = {
  id: string;
  orgId: string;
  allowedHosts: string[];
  trackingEnabled: boolean;
  reportingTimezone: string;
  rawRetentionDays: number;
};

const PROPERTY_TTL_MS = 60_000;
const propertyCache = new Map<string, { value: AnalyticsProperty | null; expires: number }>();

/** The property row, cached for a minute per server instance (toggling tracking takes ≤ 60 s). */
export async function loadProperty(key: string): Promise<AnalyticsProperty | null> {
  const cached = propertyCache.get(key);
  if (cached && cached.expires > Date.now()) return cached.value;
  const [row] = await getDb()
    .select({
      id: analyticsProperties.id,
      orgId: analyticsProperties.orgId,
      allowedHosts: analyticsProperties.allowedHosts,
      trackingEnabled: analyticsProperties.trackingEnabled,
      reportingTimezone: analyticsProperties.reportingTimezone,
      rawRetentionDays: analyticsProperties.rawRetentionDays,
    })
    .from(analyticsProperties)
    .where(eq(analyticsProperties.publicKey, key));
  const value = row ?? null;
  propertyCache.set(key, { value, expires: Date.now() + PROPERTY_TTL_MS });
  return value;
}

export function clearPropertyCache(): void {
  propertyCache.clear();
}

/** Hosts that count as "us": the property's allow-list plus the app's own host. */
export function ownHosts(property: Pick<AnalyticsProperty, "allowedHosts">): string[] {
  const hosts = new Set(property.allowedHosts.map((host) => host.toLowerCase()));
  try {
    hosts.add(new URL(getServerEnv().APP_URL).host.toLowerCase());
  } catch {
    // APP_URL is validated at startup; nothing to add if it is somehow unusable.
  }
  return [...hosts];
}

/* ── Daily salt ─────────────────────────────────────────────────────────── */

const saltCache = new Map<string, Buffer>();

export function utcDay(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

/**
 * Today's random salt (UTC day). Created on first use; the first writer wins, so every
 * server instance hashes with the same value. Deleting old salts makes old hashes unlinkable.
 */
export async function dailySalt(now = new Date()): Promise<Buffer> {
  const day = utcDay(now);
  const key = day.toISOString();
  const cached = saltCache.get(key);
  if (cached) return cached;
  const db = getDb();
  await db
    .insert(analyticsSalts)
    .values({ day, salt: randomBytes(32) })
    .onConflictDoNothing();
  const [row] = await db
    .select({ salt: analyticsSalts.salt })
    .from(analyticsSalts)
    .where(eq(analyticsSalts.day, day));
  if (!row) throw new Error("The analytics salt could not be created.");
  if (saltCache.size > 4) saltCache.clear();
  saltCache.set(key, row.salt);
  return row.salt;
}

/** Keeps today and yesterday only. Returns how many salts were deleted. */
export async function rotateSalts(now = new Date()): Promise<number> {
  const yesterday = new Date(utcDay(now).getTime() - 24 * 60 * 60 * 1000);
  const deleted = await getDb()
    .delete(analyticsSalts)
    .where(lt(analyticsSalts.day, yesterday))
    .returning({ day: analyticsSalts.day });
  for (const key of [...saltCache.keys()]) if (new Date(key) < yesterday) saltCache.delete(key);
  return deleted.length;
}

/** Raw events older than the property's retention window. */
export async function purgeOldEvents(
  property: AnalyticsProperty,
  now = new Date(),
): Promise<number> {
  const cutoff = new Date(now.getTime() - property.rawRetentionDays * 24 * 60 * 60 * 1000);
  const result = await getSql()`
    DELETE FROM analytics_events WHERE property_id = ${property.id} AND occurred_at < ${cutoff.toISOString()}::timestamptz
  `;
  return result.count;
}

/** first16(SHA-256(salt ‖ property ‖ ip ‖ user agent)). The IP itself is never stored. */
export function visitorHash(
  salt: Buffer,
  propertyId: string,
  ip: string,
  userAgent: string,
): Buffer {
  return createHash("sha256")
    .update(salt)
    .update("\u0000")
    .update(propertyId)
    .update("\u0000")
    .update(ip)
    .update("\u0000")
    .update(userAgent)
    .digest()
    .subarray(0, 16);
}

/* ── Request context ────────────────────────────────────────────────────── */

export function clientIp(request: Request): string {
  return (
    request.headers.get("x-real-ip")?.trim() ||
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "127.0.0.1"
  );
}

/** Crawlers, headless browsers and prefetches never count. */
export function isAutomatedRequest(request: Request): boolean {
  const ua = request.headers.get("user-agent") ?? "";
  if (!ua || isbot(ua)) return true;
  const purpose = request.headers.get("sec-purpose") ?? request.headers.get("purpose") ?? "";
  return /prefetch|prerender/i.test(purpose);
}

/** `Origin` (sent by browsers on POST) or else `Host` must be one of ours. An abuse filter, not auth. */
export function fromAllowedHost(request: Request, hosts: readonly string[]): boolean {
  const origin = request.headers.get("origin");
  let host: string | null = null;
  if (origin) {
    try {
      host = new URL(origin).host;
    } catch {
      return false;
    }
  } else {
    host = request.headers.get("host") ?? new URL(request.url).host;
  }
  return hosts.includes(host.toLowerCase());
}

export type Visitor = {
  property: AnalyticsProperty;
  hash: Buffer;
  agent: Agent;
  geo: Geo;
};

/**
 * Who is making this request, as analytics sees it. Null when tracking is off, the
 * request is automated, or the visitor asked not to be tracked (Global Privacy Control).
 */
export async function resolveVisitor(
  request: Request,
  key = DEFAULT_PROPERTY_KEY,
): Promise<Visitor | null> {
  if (isAutomatedRequest(request) || request.headers.get("sec-gpc") === "1") return null;
  const property = await loadProperty(key);
  if (!property?.trackingEnabled) return null;
  const ua = request.headers.get("user-agent") ?? "";
  const salt = await dailySalt();
  return {
    property,
    hash: visitorHash(salt, property.id, clientIp(request), ua),
    agent: parseUserAgent(ua),
    geo: geoFromHeaders(request.headers),
  };
}
