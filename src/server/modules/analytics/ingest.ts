import { getDb, getSql } from "../../db/client";
import { analyticsEvents } from "../../db/schema";
import {
  MAX_BODY_BYTES,
  geoFromHeaders,
  normalizeEvents,
  parseEnvelope,
  parseUserAgent,
} from "./normalize";
import {
  clientIp,
  dailySalt,
  fromAllowedHost,
  isAutomatedRequest,
  loadProperty,
  ownHosts,
  visitorHash,
} from "./visitor";

/** Per visitor hash. Generous for a person, low enough to stop a script filling the table. */
export const RATE_LIMIT_PER_MINUTE = 120;

export type IngestOutcome =
  | "stored"
  | "invalid"
  | "automated"
  | "disabled"
  | "foreign_host"
  | "opted_out"
  | "no_pageview"
  | "rate_limited";

export type IngestResult = { outcome: IngestOutcome; stored: number };

/**
 * POST /api/collect (architecture review §13.3). Every refusal except a malformed body is
 * silent (202), so the endpoint never tells a scraper which rule it hit.
 */
export async function handleCollect(request: Request): Promise<Response> {
  try {
    const result = await ingest(request);
    return new Response(null, {
      status: result.outcome === "invalid" ? 400 : 202,
      headers: { "cache-control": "no-store" },
    });
  } catch (error) {
    console.error("Analytics ingest failed", error);
    // Analytics must never break the page; the collector does not retry.
    return new Response(null, { status: 202, headers: { "cache-control": "no-store" } });
  }
}

export async function ingest(request: Request, now = new Date()): Promise<IngestResult> {
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_BODY_BYTES) return { outcome: "invalid", stored: 0 };
  const body = await request.text();

  if (isAutomatedRequest(request)) return { outcome: "automated", stored: 0 };
  if (request.headers.get("sec-gpc") === "1") return { outcome: "opted_out", stored: 0 };

  const envelope = parseEnvelope(body);
  if (!envelope) return { outcome: "invalid", stored: 0 };
  const property = await loadProperty(envelope.propertyKey);
  if (!property?.trackingEnabled) return { outcome: "disabled", stored: 0 };
  const hosts = ownHosts(property);
  if (!fromAllowedHost(request, hosts)) return { outcome: "foreign_host", stored: 0 };

  const batch = normalizeEvents(envelope.events, { now, ownHosts: hosts });
  if (batch.events.length === 0) return { outcome: "stored", stored: 0 };

  const ua = request.headers.get("user-agent") ?? "";
  const hash = visitorHash(await dailySalt(now), property.id, clientIp(request), ua);

  // One indexed read: has this visitor viewed a page today, and how busy were they this minute?
  const since = new Date(now.getTime() - 25 * 60 * 60 * 1000);
  const minuteAgo = new Date(now.getTime() - 60_000);
  const [state] = await getSql()<{ has_pageview: boolean | null; recent: number }[]>`
    SELECT bool_or(name = 'pageview') AS has_pageview,
           count(*) FILTER (WHERE received_at > ${minuteAgo.toISOString()}::timestamptz)::int AS recent
    FROM analytics_events
    WHERE property_id = ${property.id} AND visitor_hash = ${hash} AND occurred_at >= ${since.toISOString()}::timestamptz
  `;
  const batchHasPageview = batch.events.some((event) => event.name === "pageview");
  if (!batchHasPageview && !state?.has_pageview) return { outcome: "no_pageview", stored: 0 };
  if ((state?.recent ?? 0) + batch.events.length > RATE_LIMIT_PER_MINUTE) {
    return { outcome: "rate_limited", stored: 0 };
  }

  const agent = parseUserAgent(ua);
  const geo = geoFromHeaders(request.headers);
  const rows = await getDb()
    .insert(analyticsEvents)
    .values(
      batch.events.map((event) => ({
        propertyId: property.id,
        eventId: event.eventId,
        name: event.name,
        occurredAt: event.occurredAt,
        receivedAt: now,
        visitorHash: hash,
        path: event.path,
        referrerHost: event.referrerHost,
        utmSource: event.utmSource,
        utmMedium: event.utmMedium,
        utmCampaign: event.utmCampaign,
        utmTerm: event.utmTerm,
        utmContent: event.utmContent,
        country: geo.country,
        region: geo.region,
        city: geo.city,
        latitude: geo.latitude,
        longitude: geo.longitude,
        device: agent.device,
        browser: agent.browser,
        os: agent.os,
        props: event.props,
      })),
    )
    .onConflictDoNothing({ target: [analyticsEvents.propertyId, analyticsEvents.eventId] })
    .returning({ id: analyticsEvents.id });
  return { outcome: "stored", stored: rows.length };
}
