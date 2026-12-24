import { getSql } from "../../db/client";
import { COUNTRY_POINTS } from "./country-points";

/** "Online" means any event in the last five minutes, as on the Analytics header. */
export const ONLINE_MINUTES = 5;
/** The minute bars and the lists cover the last half hour while anyone is about. */
export const RECENT_MINUTES = 30;
/** With nobody in the last half hour, the map and lists fall back to the last day. */
export const QUIET_HOURS = 24;

const PLACE_LIMIT = 60;
const LIST_LIMIT = 5;

export type LiveRow = { key: string; visitors: number };

export type LivePlace = {
  /** "lat,lon" for a city point, "country:GB" for a country's centre. */
  key: string;
  lat: number;
  lon: number;
  country: string | null;
  /** Set only for city points; country dots are labelled by the client. */
  city: string | null;
  visitors: number;
};

export type LiveArrival = {
  at: string;
  country: string | null;
  city: string | null;
  path: string;
  referrer: string | null;
};

export type LiveView = {
  now: string;
  online: number;
  /** Online visitors in the five minutes that ended half an hour ago. */
  onlineBefore: number;
  /** Distinct visitors per minute, oldest first; the last entry is the current minute. */
  minutes: number[];
  window: "recent" | "day";
  pages: LiveRow[];
  referrers: LiveRow[];
  countries: LiveRow[];
  places: LivePlace[];
  arrivals: LiveArrival[];
  lastSeenAt: string | null;
};

type PlaceRow = {
  lat: number | null;
  lon: number | null;
  country: string | null;
  city: string | null;
  visitors: number;
};

/** The Live view dialog: two round trips, both on the (property, time) index. */
export async function getLiveView(propertyId: string, now = new Date()): Promise<LiveView> {
  const at = (minutesAgo: number) => new Date(now.getTime() - minutesAgo * 60_000).toISOString();
  const sql = getSql();

  const [pulse] = await sql<
    {
      online: number;
      online_before: number;
      minutes: number[];
      recent: boolean | null;
      last_seen: Date | null;
    }[]
  >`
    WITH recent AS (
      SELECT visitor_hash, occurred_at, name FROM analytics_events
      WHERE property_id = ${propertyId}
        AND occurred_at >= ${at(RECENT_MINUTES + ONLINE_MINUTES)}::timestamptz
    )
    SELECT
      (SELECT count(DISTINCT visitor_hash) FROM recent
        WHERE occurred_at >= ${at(ONLINE_MINUTES)}::timestamptz)::int AS online,
      (SELECT count(DISTINCT visitor_hash) FROM recent
        WHERE occurred_at >= ${at(RECENT_MINUTES + ONLINE_MINUTES)}::timestamptz
          AND occurred_at < ${at(RECENT_MINUTES)}::timestamptz)::int AS online_before,
      (SELECT json_agg(
          (SELECT count(DISTINCT visitor_hash) FROM recent
            WHERE occurred_at >= ${at(RECENT_MINUTES)}::timestamptz + m * interval '1 minute'
              AND occurred_at < ${at(RECENT_MINUTES)}::timestamptz + (m + 1) * interval '1 minute')
          ORDER BY m)
        FROM generate_series(0, ${RECENT_MINUTES - 1}::int) AS m) AS minutes,
      (SELECT bool_or(name = 'pageview') FROM recent
        WHERE occurred_at >= ${at(RECENT_MINUTES)}::timestamptz) AS recent,
      (SELECT max(occurred_at) FROM analytics_events
        WHERE property_id = ${propertyId} AND name = 'pageview') AS last_seen
  `;

  const window = pulse?.recent ? "recent" : "day";
  const from = at(window === "recent" ? RECENT_MINUTES : QUIET_HOURS * 60);

  const [lists] = await sql<
    {
      pages: LiveRow[];
      referrers: LiveRow[];
      countries: LiveRow[];
      places: PlaceRow[];
      arrivals: LiveArrival[];
    }[]
  >`
    WITH w AS (
      SELECT visitor_hash, occurred_at, path, referrer_host, country, city, latitude, longitude
      FROM analytics_events
      WHERE property_id = ${propertyId} AND name = 'pageview' AND occurred_at >= ${from}::timestamptz
    )
    SELECT
      (SELECT coalesce(json_agg(r), '[]') FROM (
        SELECT path AS key, count(DISTINCT visitor_hash)::int AS visitors FROM w
        GROUP BY path ORDER BY visitors DESC, key LIMIT ${LIST_LIMIT}) r) AS pages,
      (SELECT coalesce(json_agg(r), '[]') FROM (
        SELECT coalesce(referrer_host, '') AS key, count(DISTINCT visitor_hash)::int AS visitors FROM w
        GROUP BY 1 ORDER BY visitors DESC, key LIMIT ${LIST_LIMIT}) r) AS referrers,
      (SELECT coalesce(json_agg(r), '[]') FROM (
        SELECT coalesce(country, '') AS key, count(DISTINCT visitor_hash)::int AS visitors FROM w
        GROUP BY 1 ORDER BY visitors DESC, key LIMIT ${LIST_LIMIT}) r) AS countries,
      (SELECT coalesce(json_agg(r), '[]') FROM (
        SELECT latitude AS lat, longitude AS lon, country, city,
               count(DISTINCT visitor_hash)::int AS visitors FROM w
        WHERE latitude IS NOT NULL OR country IS NOT NULL
        GROUP BY 1, 2, 3, 4 ORDER BY visitors DESC LIMIT ${PLACE_LIMIT * 4}) r) AS places,
      (SELECT coalesce(json_agg(r), '[]') FROM (
        SELECT to_char(occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS at,
               country, city, path, referrer_host AS referrer FROM w
        ORDER BY occurred_at DESC LIMIT ${LIST_LIMIT}) r) AS arrivals
  `;

  return {
    now: now.toISOString(),
    online: pulse?.online ?? 0,
    onlineBefore: pulse?.online_before ?? 0,
    minutes: pulse?.minutes ?? Array.from({ length: RECENT_MINUTES }, () => 0),
    window,
    pages: lists?.pages ?? [],
    referrers: lists?.referrers ?? [],
    countries: lists?.countries ?? [],
    places: mapPlaces(lists?.places ?? []),
    arrivals: lists?.arrivals ?? [],
    lastSeenAt: pulse?.last_seen ? new Date(pulse.last_seen).toISOString() : null,
  };
}

/**
 * City points where the visit carried coordinates; older visits (and any the edge could not
 * place) sit on their country's centre. Same spot → one dot.
 */
export function mapPlaces(rows: PlaceRow[]): LivePlace[] {
  const places = new Map<string, LivePlace>();
  for (const row of rows) {
    let place: Omit<LivePlace, "visitors">;
    if (row.lat !== null && row.lon !== null) {
      place = {
        key: `${row.lat},${row.lon}`,
        lat: row.lat,
        lon: row.lon,
        country: row.country,
        city: row.city,
      };
    } else {
      const point = row.country ? COUNTRY_POINTS[row.country] : undefined;
      if (!point) continue;
      place = {
        key: `country:${row.country}`,
        lat: point[0],
        lon: point[1],
        country: row.country,
        city: null,
      };
    }
    const existing = places.get(place.key);
    if (existing) existing.visitors += row.visitors;
    else places.set(place.key, { ...place, visitors: row.visitors });
  }
  return [...places.values()].sort((a, b) => b.visitors - a.visitors).slice(0, PLACE_LIMIT);
}
