import type { PendingQuery, Row } from "postgres";

import { FUNNEL_STEPS, INTERACTION_EVENTS, SECTIONS, type Section } from "@/lib/analytics/events";
import { DIMENSIONS, type Dimension, type ReportFilters } from "@/lib/analytics/report-input";
import { getSql } from "../../db/client";

/**
 * Report queries (architecture review §13.4). Everything is derived from raw events at query
 * time: visits are a visitor hash's events with no gap over 30 minutes; the hash rotates
 * daily, so a visit also ends at UTC midnight. Ratios are computed from summed numerators and
 * denominators over the whole range, never averaged per day.
 */

export const VISIT_GAP_MINUTES = 30;
export const ENGAGED_MS = 10_000;

/** Local calendar dates in the property's reporting time zone, both inclusive. */
export type ReportRange = { from: string; to: string };

export { DIMENSIONS, type Dimension, type ReportFilters } from "@/lib/analytics/report-input";

export type ReportInput = {
  propertyId: string;
  timezone: string;
  range: ReportRange;
  filters?: ReportFilters;
};

/* ── Source and channel ─────────────────────────────────────────────────── */

type SourceRule = { pattern: string; label: string; channel: "Search" | "Social" | "AI" };

/** Matched against the UTM source, or else the referrer host. Order matters. */
const SOURCE_RULES: SourceRule[] = [
  { pattern: "(^|\\.)google(\\.|$)", label: "Google", channel: "Search" },
  { pattern: "(^|\\.)bing(\\.|$)", label: "Bing", channel: "Search" },
  { pattern: "duckduckgo", label: "DuckDuckGo", channel: "Search" },
  { pattern: "(^|\\.)yahoo(\\.|$)", label: "Yahoo", channel: "Search" },
  { pattern: "ecosia", label: "Ecosia", channel: "Search" },
  { pattern: "(chatgpt|openai)", label: "ChatGPT", channel: "AI" },
  { pattern: "perplexity", label: "Perplexity", channel: "AI" },
  { pattern: "(linkedin|lnkd\\.in)", label: "LinkedIn", channel: "Social" },
  { pattern: "(^|\\.)(facebook|fb)(\\.|$)", label: "Facebook", channel: "Social" },
  { pattern: "instagram", label: "Instagram", channel: "Social" },
  { pattern: "(^t\\.co$|twitter|^x\\.com$|^x$)", label: "X (Twitter)", channel: "Social" },
  { pattern: "youtube", label: "YouTube", channel: "Social" },
  { pattern: "reddit", label: "Reddit", channel: "Social" },
  { pattern: "(whatsapp|^wa\\.me$)", label: "WhatsApp", channel: "Social" },
];

const literal = (value: string) => `'${value.replaceAll("'", "''")}'`;
const SOURCE_KEY = "coalesce(utm_source, referrer_host)";
/** Built from the constant rules above (no user input), once. */
const SOURCE_SQL = `CASE WHEN ${SOURCE_KEY} IS NULL THEN 'Direct / none' ${SOURCE_RULES.map(
  (rule) => `WHEN ${SOURCE_KEY} ~ ${literal(rule.pattern)} THEN ${literal(rule.label)}`,
).join(" ")} ELSE ${SOURCE_KEY} END`;
const CHANNEL_SQL = `CASE WHEN utm_medium ~ '(^|[^a-z])(e-?mail|newsletter)' THEN 'Email'
  WHEN utm_medium ~ '(cpc|ppc|paid)' THEN 'Paid'
  WHEN ${SOURCE_KEY} IS NULL THEN 'Direct' ${SOURCE_RULES.map(
    (rule) => `WHEN ${SOURCE_KEY} ~ ${literal(rule.pattern)} THEN ${literal(rule.channel)}`,
  ).join(" ")} ELSE 'Referral' END`;

/* ── The visit table every report starts from ───────────────────────────── */

function furthestStepSql(): string {
  return `CASE ${[...FUNNEL_STEPS]
    .map((step, index) => ({ step, index }))
    .reverse()
    .map(({ step, index }) => `WHEN ${literal(step.event)} = ANY(names) THEN ${index + 1}`)
    .join(" ")} ELSE 0 END`;
}

function visitsCte(input: ReportInput): PendingQuery<Row[]> {
  const sql = getSql();
  const { propertyId, timezone, range } = input;
  return sql`
    bounds AS (
      SELECT (${range.from}::date)::timestamp AT TIME ZONE ${timezone} AS lo,
             (${range.to}::date + 1)::timestamp AT TIME ZONE ${timezone} AS hi
    ),
    events AS (
      SELECT e.id, e.name, e.occurred_at, e.visitor_hash, e.path, e.referrer_host, e.utm_source,
             e.utm_medium, e.utm_campaign, e.country, e.region, e.city, e.device, e.browser, e.os, e.props
      FROM analytics_events e, bounds b
      WHERE e.property_id = ${propertyId} AND e.occurred_at >= b.lo AND e.occurred_at < b.hi
    ),
    marked AS (
      SELECT *,
        CASE WHEN lag(occurred_at) OVER w IS NULL
               OR occurred_at - lag(occurred_at) OVER w > make_interval(mins => ${VISIT_GAP_MINUTES}::int)
             THEN 1 ELSE 0 END AS starts_visit
      FROM events
      WINDOW w AS (PARTITION BY visitor_hash ORDER BY occurred_at, id)
    ),
    numbered AS (
      SELECT *, sum(starts_visit) OVER (PARTITION BY visitor_hash ORDER BY occurred_at, id) AS visit_no
      FROM marked
    ),
    raw_visits AS (
      SELECT
        visitor_hash,
        visit_no,
        min(occurred_at) AS started_at,
        (array_agg(path ORDER BY occurred_at, id) FILTER (WHERE name = 'pageview'))[1] AS landing_page,
        (array_agg(referrer_host ORDER BY occurred_at, id) FILTER (WHERE name = 'pageview'))[1] AS referrer_host,
        (array_agg(utm_source ORDER BY occurred_at, id) FILTER (WHERE name = 'pageview'))[1] AS utm_source,
        (array_agg(utm_medium ORDER BY occurred_at, id) FILTER (WHERE name = 'pageview'))[1] AS utm_medium,
        (array_agg(utm_campaign ORDER BY occurred_at, id) FILTER (WHERE name = 'pageview'))[1] AS campaign,
        (array_agg(country ORDER BY occurred_at, id))[1] AS country,
        (array_agg(region ORDER BY occurred_at, id))[1] AS region,
        (array_agg(city ORDER BY occurred_at, id))[1] AS city,
        (array_agg(device ORDER BY occurred_at, id))[1] AS device,
        (array_agg(browser ORDER BY occurred_at, id))[1] AS browser,
        (array_agg(os ORDER BY occurred_at, id))[1] AS os,
        count(*) FILTER (WHERE name = 'pageview') AS pageviews,
        coalesce(sum((props->>'ms')::bigint) FILTER (WHERE name = 'engagement'), 0) AS engaged_ms,
        coalesce(max((props->>'depth')::int) FILTER (WHERE name = 'engagement'), 0) AS depth,
        count(DISTINCT props->>'section') FILTER (WHERE name = 'section_viewed' AND props->>'section' <> 'hero') AS deep_sections,
        coalesce(array_agg(DISTINCT props->>'section') FILTER (WHERE name = 'section_viewed'), '{}') AS sections,
        coalesce(array_agg(props->>'placement') FILTER (WHERE name = 'discovery_call_clicked'), '{}') AS placements,
        array_agg(DISTINCT name) AS names,
        bool_or(name = 'pageview' AND path = '/') AS saw_home
      FROM numbered
      GROUP BY visitor_hash, visit_no
      HAVING bool_or(name IN ('pageview', 'booking_confirmed'))
    ),
    visits AS (
      SELECT *,
        ${sql.unsafe(SOURCE_SQL)} AS source,
        ${sql.unsafe(CHANNEL_SQL)} AS channel,
        (names && ${[...INTERACTION_EVENTS]}::text[] OR engaged_ms >= ${ENGAGED_MS} OR deep_sections >= 2) AS engaged,
        ('booking_confirmed' = ANY(names)) AS converted,
        ('discovery_call_clicked' = ANY(names)) AS clicked_cta,
        ${sql.unsafe(furthestStepSql())} AS furthest_step
      FROM raw_visits
    ),
    scoped AS (
      SELECT * FROM visits WHERE true ${filterSql(input.filters)}
    )
  `;
}

function filterSql(filters: ReportFilters | undefined): PendingQuery<Row[]> {
  const sql = getSql();
  const entries = Object.entries(filters ?? {}).filter(
    (entry): entry is [Dimension, string] =>
      DIMENSIONS.includes(entry[0] as Dimension) && Boolean(entry[1]),
  );
  return entries.reduce<PendingQuery<Row[]>>(
    (fragment, [dimension, value]) =>
      sql`${fragment} AND coalesce(${sql(dimension)}, ${UNKNOWN[dimension]}) = ${value}`,
    sql``,
  );
}

/** How a missing value is labelled, per dimension (filters use the same label). */
const UNKNOWN: Record<Dimension, string> = {
  source: "Direct / none",
  channel: "Direct",
  campaign: "(none)",
  landing_page: "(none)",
  country: "Unknown",
  region: "Unknown",
  city: "Unknown",
  device: "unknown",
  browser: "Other",
  os: "Other",
};

/* ── Reports ────────────────────────────────────────────────────────────── */

export type Summary = {
  visitors: number;
  visits: number;
  pageviews: number;
  viewsPerVisit: number;
  engagedVisits: number;
  bounceRate: number;
  medianEngagedMs: number;
  avgEngagedMs: number;
  avgScrollDepth: number;
  ctaVisits: number;
  conversions: number;
  conversionRate: number;
};

export async function getSummary(input: ReportInput): Promise<Summary> {
  const sql = getSql();
  const [row] = await sql<
    {
      visits: number;
      visitors: number;
      pageviews: number;
      engaged: number;
      median_ms: number;
      avg_ms: number;
      avg_depth: number;
      cta: number;
      conversions: number;
    }[]
  >`
    WITH ${visitsCte(input)}
    SELECT count(*)::int AS visits,
           count(DISTINCT visitor_hash)::int AS visitors,
           coalesce(sum(pageviews), 0)::int AS pageviews,
           count(*) FILTER (WHERE engaged)::int AS engaged,
           coalesce(percentile_cont(0.5) WITHIN GROUP (ORDER BY engaged_ms), 0)::float8 AS median_ms,
           coalesce(avg(engaged_ms), 0)::float8 AS avg_ms,
           coalesce(avg(depth) FILTER (WHERE saw_home), 0)::float8 AS avg_depth,
           count(*) FILTER (WHERE clicked_cta)::int AS cta,
           count(*) FILTER (WHERE converted)::int AS conversions
    FROM scoped
  `;
  const visits = row?.visits ?? 0;
  return {
    visitors: row?.visitors ?? 0,
    visits,
    pageviews: row?.pageviews ?? 0,
    viewsPerVisit: ratio(row?.pageviews ?? 0, visits),
    engagedVisits: row?.engaged ?? 0,
    bounceRate: visits === 0 ? 0 : 1 - (row?.engaged ?? 0) / visits,
    medianEngagedMs: Math.round(row?.median_ms ?? 0),
    avgEngagedMs: Math.round(row?.avg_ms ?? 0),
    avgScrollDepth: Math.round(row?.avg_depth ?? 0),
    ctaVisits: row?.cta ?? 0,
    conversions: row?.conversions ?? 0,
    conversionRate: ratio(row?.conversions ?? 0, visits),
  };
}

export type SeriesPoint = {
  bucket: string;
  visitors: number;
  visits: number;
  pageviews: number;
  conversions: number;
};

/** Daily buckets, or hourly when the range is a single day. Empty buckets are included. */
export async function getTimeseries(
  input: ReportInput,
): Promise<{ interval: "day" | "hour"; points: SeriesPoint[] }> {
  const sql = getSql();
  const interval = input.range.from === input.range.to ? "hour" : "day";
  const format = interval === "hour" ? 'YYYY-MM-DD"T"HH24:00' : "YYYY-MM-DD";
  const step = interval === "hour" ? "1 hour" : "1 day";
  const rows = await sql<SeriesPoint[]>`
    WITH ${visitsCte(input)},
    buckets AS (
      SELECT generate_series(
        date_trunc(${interval}, (SELECT lo FROM bounds) AT TIME ZONE ${input.timezone}),
        date_trunc(${interval}, ((SELECT hi FROM bounds) - interval '1 microsecond') AT TIME ZONE ${input.timezone}),
        ${step}::interval
      ) AS bucket
    ),
    grouped AS (
      SELECT date_trunc(${interval}, started_at AT TIME ZONE ${input.timezone}) AS bucket,
             count(DISTINCT visitor_hash)::int AS visitors,
             count(*)::int AS visits,
             sum(pageviews)::int AS pageviews,
             count(*) FILTER (WHERE converted)::int AS conversions
      FROM scoped GROUP BY 1
    )
    SELECT to_char(b.bucket, ${format}) AS bucket,
           coalesce(g.visitors, 0) AS visitors, coalesce(g.visits, 0) AS visits,
           coalesce(g.pageviews, 0) AS pageviews, coalesce(g.conversions, 0) AS conversions
    FROM buckets b LEFT JOIN grouped g ON g.bucket = b.bucket
    ORDER BY b.bucket
  `;
  return { interval, points: [...rows] };
}

export type BreakdownRow = {
  value: string;
  visitors: number;
  visits: number;
  bounceRate: number;
  conversions: number;
  conversionRate: number;
};

export async function getBreakdown(
  input: ReportInput,
  dimension: Dimension,
  limit = 50,
): Promise<BreakdownRow[]> {
  if (!DIMENSIONS.includes(dimension)) throw new Error(`Unknown dimension ${dimension}`);
  const sql = getSql();
  const rows = await sql<
    { value: string; visitors: number; visits: number; engaged: number; conversions: number }[]
  >`
    WITH ${visitsCte(input)}
    SELECT coalesce(${sql(dimension)}, ${UNKNOWN[dimension]}) AS value,
           count(DISTINCT visitor_hash)::int AS visitors,
           count(*)::int AS visits,
           count(*) FILTER (WHERE engaged)::int AS engaged,
           count(*) FILTER (WHERE converted)::int AS conversions
    FROM scoped
    GROUP BY 1
    ORDER BY visits DESC, value
    LIMIT ${Math.min(Math.max(limit, 1), 200)}
  `;
  return rows.map((row) => ({
    value: row.value,
    visitors: row.visitors,
    visits: row.visits,
    bounceRate: row.visits === 0 ? 0 : 1 - row.engaged / row.visits,
    conversions: row.conversions,
    conversionRate: ratio(row.conversions, row.visits),
  }));
}

export type SectionReach = {
  homeVisits: number;
  sections: { section: Section; visits: number; share: number }[];
};

/** Share of homepage visits that saw each section (≥ 50 % visible for ≥ 1 s). */
export async function getSectionReach(input: ReportInput): Promise<SectionReach> {
  const sql = getSql();
  const rows = await sql<{ section: string | null; visits: number; home: number }[]>`
    WITH ${visitsCte(input)},
    home AS (SELECT sections FROM scoped WHERE saw_home)
    SELECT s.section, count(h.*)::int AS visits, (SELECT count(*) FROM home)::int AS home
    FROM unnest(${[...SECTIONS]}::text[]) AS s(section)
    LEFT JOIN home h ON s.section = ANY(h.sections)
    GROUP BY s.section
  `;
  const homeVisits = rows[0]?.home ?? 0;
  const counts = new Map(rows.map((row) => [row.section, row.visits]));
  return {
    homeVisits,
    sections: SECTIONS.map((section) => {
      const visits = counts.get(section) ?? 0;
      return { section, visits, share: ratio(visits, homeVisits) };
    }),
  };
}

export type Funnel = {
  visits: number;
  ctaVisits: number;
  placements: { placement: string; visits: number }[];
  steps: {
    event: string;
    label: string;
    visits: number;
    shareOfFirst: number;
    shareOfPrevious: number;
  }[];
};

/**
 * Booking funnel. A visit counts at every step up to the furthest it reached, so the bars
 * never grow. Clicks on "Book a discovery call" are reported beside it: people can also
 * arrive at /book straight from a link.
 */
export async function getFunnel(input: ReportInput): Promise<Funnel> {
  const sql = getSql();
  const [totals] = await sql<{ visits: number; cta: number; steps: number[] }[]>`
    WITH ${visitsCte(input)}
    SELECT count(*)::int AS visits,
           count(*) FILTER (WHERE clicked_cta)::int AS cta,
           ARRAY[${sql.unsafe(
             FUNNEL_STEPS.map(
               (_, index) => `count(*) FILTER (WHERE furthest_step >= ${index + 1})::int`,
             ).join(", "),
           )}] AS steps
    FROM scoped
  `;
  const placements = await sql<{ placement: string; visits: number }[]>`
    WITH ${visitsCte(input)}
    SELECT placement, count(DISTINCT (visitor_hash, visit_no))::int AS visits
    FROM scoped, unnest(placements) AS placement
    GROUP BY placement ORDER BY visits DESC, placement
  `;
  const counts = totals?.steps ?? FUNNEL_STEPS.map(() => 0);
  const first = counts[0] ?? 0;
  return {
    visits: totals?.visits ?? 0,
    ctaVisits: totals?.cta ?? 0,
    placements: [...placements],
    steps: FUNNEL_STEPS.map((step, index) => ({
      event: step.event,
      label: step.label,
      visits: counts[index] ?? 0,
      shareOfFirst: ratio(counts[index] ?? 0, first),
      shareOfPrevious: index === 0 ? 1 : ratio(counts[index] ?? 0, counts[index - 1] ?? 0),
    })),
  };
}

/** Three-hour bands across a day: 00:00–03:00 … 21:00–24:00. */
export const TIME_BANDS = 8;

/**
 * When visits start, in the property's time zone: `grid[weekday][band]`, Monday first.
 * Same scope and filters as every other report figure.
 */
export async function getVisitTimes(input: ReportInput): Promise<number[][]> {
  const sql = getSql();
  const rows = await sql<{ day: number; band: number; visits: number }[]>`
    WITH ${visitsCte(input)}
    SELECT extract(isodow FROM started_at AT TIME ZONE ${input.timezone})::int - 1 AS day,
           (extract(hour FROM started_at AT TIME ZONE ${input.timezone})::int / 3) AS band,
           count(*)::int AS visits
    FROM scoped
    GROUP BY 1, 2
  `;
  const grid = Array.from({ length: 7 }, () => Array.from({ length: TIME_BANDS }, () => 0));
  for (const row of rows) grid[row.day]![row.band] = row.visits;
  return grid;
}

/** Distinct visitors with any event in the last five minutes. */
export async function getLiveVisitors(propertyId: string, now = new Date()): Promise<number> {
  const since = new Date(now.getTime() - 5 * 60_000).toISOString();
  const [row] = await getSql()<{ count: number }[]>`
    SELECT count(DISTINCT visitor_hash)::int AS count FROM analytics_events
    WHERE property_id = ${propertyId} AND occurred_at >= ${since}::timestamptz
  `;
  return row?.count ?? 0;
}

/** The range of the same length immediately before `range`. */
export function previousRange(range: ReportRange): ReportRange {
  const day = 24 * 60 * 60 * 1000;
  const from = Date.parse(`${range.from}T00:00:00Z`);
  const to = Date.parse(`${range.to}T00:00:00Z`);
  const length = Math.round((to - from) / day) + 1;
  const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  return { from: iso(from - length * day), to: iso(from - day) };
}

function ratio(numerator: number, denominator: number): number {
  return denominator === 0 ? 0 : numerator / denominator;
}
