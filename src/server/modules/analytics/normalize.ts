import { z } from "zod";

import {
  CTA_PLACEMENTS,
  MAX_ENGAGEMENT_MS,
  SECTIONS,
  type BrowserEventName,
} from "@/lib/analytics/events";

/** Pure parsing and normalising for the collect endpoint. No I/O, so it is unit-tested directly. */

export const MAX_BODY_BYTES = 8 * 1024;
export const MAX_EVENTS = 20;

const index = z.number().int().min(0).max(99);
const noProps = z.undefined().or(z.object({}).strict());

const PROP_SCHEMAS: Record<BrowserEventName, z.ZodTypeAny> = {
  pageview: noProps,
  section_viewed: z.object({ section: z.enum(SECTIONS) }).strict(),
  engagement: z
    .object({
      ms: z.number().int().min(0).max(MAX_ENGAGEMENT_MS),
      depth: z.number().int().min(0).max(100),
    })
    .strict(),
  discovery_call_clicked: z.object({ placement: z.enum(CTA_PLACEMENTS) }).strict(),
  booking_opened: z.object({ mode: z.enum(["page", "dialog"]) }).strict(),
  booking_date_selected: noProps,
  booking_slot_selected: noProps,
  booking_form_started: noProps,
  booking_submitted: noProps,
  faq_expanded: z.object({ index }).strict(),
  case_study_expanded: z.object({ index }).strict(),
  outbound_clicked: z.object({ host: z.string().min(1).max(100) }).strict(),
};

const utmValue = z.string().trim().min(1).max(100).optional();

const rawEvent = z.object({
  id: z.string().uuid(),
  n: z.string().min(1).max(40),
  t: z.number().int().positive(),
  u: z.string().min(1).max(500),
  r: z.string().max(500).optional(),
  utm: z
    .object({
      source: utmValue,
      medium: utmValue,
      campaign: utmValue,
      term: utmValue,
      content: utmValue,
    })
    .partial()
    .optional(),
  props: z.record(z.string(), z.unknown()).optional(),
});

const envelope = z.object({
  v: z.literal(1),
  p: z.string().min(1).max(32),
  events: z.array(z.unknown()).min(1).max(MAX_EVENTS),
});

export type NormalizedEvent = {
  eventId: string;
  name: BrowserEventName;
  occurredAt: Date;
  path: string;
  referrerHost: string | null;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  utmTerm: string | null;
  utmContent: string | null;
  props: Record<string, string | number>;
};

export type ParsedBatch = { propertyKey: string; events: NormalizedEvent[]; dropped: number };
type NormalizeOptions = { now: Date; ownHosts: readonly string[] };

/** Size limit, JSON and envelope shape. The events themselves are checked one by one later. */
export function parseEnvelope(body: string): { propertyKey: string; events: unknown[] } | null {
  if (body.length === 0 || new TextEncoder().encode(body).length > MAX_BODY_BYTES) return null;
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    return null;
  }
  const parsed = envelope.safeParse(json);
  return parsed.success ? { propertyKey: parsed.data.p, events: parsed.data.events } : null;
}

/** Validates each event on its own: one bad event never sinks the batch. Duplicate ids are dropped. */
export function normalizeEvents(
  candidates: unknown[],
  options: NormalizeOptions,
): { events: NormalizedEvent[]; dropped: number } {
  const events: NormalizedEvent[] = [];
  const seen = new Set<string>();
  for (const candidate of candidates) {
    const event = normalizeEvent(candidate, options);
    if (!event || seen.has(event.eventId)) continue;
    seen.add(event.eventId);
    events.push(event);
  }
  return { events, dropped: candidates.length - events.length };
}

export function parseBatch(body: string, options: NormalizeOptions): ParsedBatch | null {
  const envelopeResult = parseEnvelope(body);
  if (!envelopeResult) return null;
  return {
    propertyKey: envelopeResult.propertyKey,
    ...normalizeEvents(envelopeResult.events, options),
  };
}

function normalizeEvent(candidate: unknown, options: NormalizeOptions): NormalizedEvent | null {
  const parsed = rawEvent.safeParse(candidate);
  if (!parsed.success) return null;
  const raw = parsed.data;
  if (!(raw.n in PROP_SCHEMAS)) return null;
  const name = raw.n as BrowserEventName;
  const props = PROP_SCHEMAS[name].safeParse(raw.props);
  if (!props.success) return null;

  const path = normalizePath(raw.u);
  if (!path) return null;
  // Referrer and campaign tags describe how a visit started, so only pageviews carry them.
  const isPageview = name === "pageview";
  const utm = isPageview ? raw.utm : undefined;
  return {
    eventId: raw.id.toLowerCase(),
    name,
    occurredAt: clampOccurredAt(raw.t, options.now),
    path,
    referrerHost: isPageview && raw.r ? referrerHost(raw.r, options.ownHosts) : null,
    utmSource: tag(utm?.source),
    utmMedium: tag(utm?.medium),
    utmCampaign: tag(utm?.campaign),
    utmTerm: tag(utm?.term),
    utmContent: tag(utm?.content),
    props: (props.data ?? {}) as Record<string, string | number>,
  };
}

function tag(value: string | undefined): string | null {
  return value ? value.toLowerCase() : null;
}

/** Paths that carry secrets or ids are collapsed, so a manage link's token is never stored. */
const COLLAPSED_PATHS: ReadonlyArray<[RegExp, string]> = [
  [/^\/book\/manage(\/.*)?$/, "/book/manage"],
];

export function normalizePath(input: string): string | null {
  let path: string;
  try {
    path = new URL(input, "https://placeholder.invalid").pathname;
  } catch {
    return null;
  }
  if (!path.startsWith("/")) return null;
  path = path.length > 1 ? path.replace(/\/+$/, "") : path;
  for (const [pattern, replacement] of COLLAPSED_PATHS) {
    if (pattern.test(path)) return replacement;
  }
  return path.slice(0, 200) || "/";
}

/** Host only, without www/m./l. prefixes. Self-referrals (our own hosts) count as none. */
export function referrerHost(referrer: string, ownHosts: readonly string[]): string | null {
  let url: URL;
  try {
    url = new URL(referrer);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  if (!host) return null;
  const own = ownHosts.map((item) => item.toLowerCase().split(":")[0]);
  if (own.includes(host)) return null;
  return host.replace(/^(www|m|l|lm|mobile)\./, "").slice(0, 100);
}

/** Browser clocks drift; anything outside [−24 h, +5 min] is replaced by the receive time. */
export function clampOccurredAt(timestamp: number, now: Date): Date {
  const earliest = now.getTime() - 24 * 60 * 60 * 1000;
  const latest = now.getTime() + 5 * 60 * 1000;
  return timestamp >= earliest && timestamp <= latest ? new Date(timestamp) : new Date(now);
}

export type Agent = {
  device: "desktop" | "mobile" | "tablet" | "unknown";
  browser: string;
  os: string;
};

/** Families only. The full user agent is never stored. */
export function parseUserAgent(ua: string): Agent {
  const device = /iPad|Tablet|PlayBook|Silk|Android(?!.*Mobile)/i.test(ua)
    ? "tablet"
    : /Mobi|iPhone|iPod|Android|IEMobile|Opera Mini/i.test(ua)
      ? "mobile"
      : /Windows NT|Macintosh|X11|CrOS|Linux/i.test(ua)
        ? "desktop"
        : "unknown";
  const browser = /Edg(e|A|iOS)?\//.test(ua)
    ? "Edge"
    : /OPR\/|Opera/.test(ua)
      ? "Opera"
      : /SamsungBrowser\//.test(ua)
        ? "Samsung Internet"
        : /Firefox\/|FxiOS\//.test(ua)
          ? "Firefox"
          : /Chrome\/|CriOS\//.test(ua)
            ? "Chrome"
            : /Safari\//.test(ua) && /Version\//.test(ua)
              ? "Safari"
              : "Other";
  const os = /iPhone|iPad|iPod/.test(ua)
    ? "iOS"
    : /Android/.test(ua)
      ? "Android"
      : /Windows/.test(ua)
        ? "Windows"
        : /CrOS/.test(ua)
          ? "ChromeOS"
          : /Mac OS X|Macintosh/.test(ua)
            ? "macOS"
            : /Linux/.test(ua)
              ? "Linux"
              : "Other";
  return { device, browser, os };
}

export type Geo = {
  country: string | null;
  region: string | null;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
};

/** A coordinate header rounded to 0.1° (about 10 km): enough for a map dot, never a street. */
function coordinate(value: string | null, limit: number): number | null {
  if (!value || !/^-?\d{1,3}(\.\d+)?$/.test(value.trim())) return null;
  const parsed = Number(value);
  if (Math.abs(parsed) > limit) return null;
  return Math.round(parsed * 10) / 10 || 0;
}

/** Vercel's edge geolocation headers. Absent locally, which reports as "Unknown". */
export function geoFromHeaders(headers: Headers): Geo {
  const read = (name: string, max: number) => {
    const value = headers.get(name);
    if (!value) return null;
    try {
      return decodeURIComponent(value).trim().slice(0, max) || null;
    } catch {
      return null;
    }
  };
  const country = read("x-vercel-ip-country", 2)?.toUpperCase() ?? null;
  return {
    country: country && /^[A-Z]{2}$/.test(country) ? country : null,
    region: read("x-vercel-ip-country-region", 10),
    city: read("x-vercel-ip-city", 80),
    latitude: coordinate(headers.get("x-vercel-ip-latitude"), 90),
    longitude: coordinate(headers.get("x-vercel-ip-longitude"), 180),
  };
}
