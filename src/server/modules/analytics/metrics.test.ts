// @vitest-environment node

import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  createAnalyticsFixture,
  dropAnalyticsFixture,
  connectTestDatabase,
} from "@/server/test/database";

const enabled = connectTestDatabase();

type Fixture = {
  hash: string;
  at: string;
  name: string;
  path?: string;
  props?: Record<string, string | number>;
} & Partial<{
  referrerHost: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  country: string;
  device: string;
}>;

/**
 * A small, hand-checked day of traffic (Europe/London = UTC in winter):
 *  A  30 Nov 09:00  LinkedIn → reads 3 sections → clicks hero CTA → books (visit 1)
 *  A  30 Nov 10:00  comes back after > 30 min, glances, leaves          (visit 2, bounce)
 *  B  30 Nov 14:00  newsletter email, hero only, 3 s                     (bounce)
 *  C   1 Dec 08:00  straight to /book on a phone, picks a time, stops    (engaged)
 *  A'  1 Dec 12:00  same person, new daily hash, from Google, bounces
 *  C   2 Dec        outside the range
 */
const EVENTS: Fixture[] = [
  {
    hash: "a",
    at: "2026-11-30T09:00:00Z",
    name: "pageview",
    path: "/",
    referrerHost: "linkedin.com",
    country: "GB",
    device: "desktop",
  },
  { hash: "a", at: "2026-11-30T09:01:00Z", name: "section_viewed", props: { section: "hero" } },
  { hash: "a", at: "2026-11-30T09:02:00Z", name: "section_viewed", props: { section: "problem" } },
  { hash: "a", at: "2026-11-30T09:03:00Z", name: "section_viewed", props: { section: "outcomes" } },
  { hash: "a", at: "2026-11-30T09:05:00Z", name: "engagement", props: { ms: 40_000, depth: 60 } },
  {
    hash: "a",
    at: "2026-11-30T09:06:00Z",
    name: "discovery_call_clicked",
    props: { placement: "hero" },
  },
  { hash: "a", at: "2026-11-30T09:06:30Z", name: "pageview", path: "/book" },
  {
    hash: "a",
    at: "2026-11-30T09:06:31Z",
    name: "booking_opened",
    path: "/book",
    props: { mode: "page" },
  },
  { hash: "a", at: "2026-11-30T09:07:00Z", name: "booking_slot_selected", path: "/book" },
  { hash: "a", at: "2026-11-30T09:08:00Z", name: "booking_form_started", path: "/book" },
  { hash: "a", at: "2026-11-30T09:09:00Z", name: "booking_submitted", path: "/book" },
  {
    hash: "a",
    at: "2026-11-30T09:09:01Z",
    name: "booking_confirmed",
    path: "/book",
    props: { event_type: "discovery-call" },
  },
  {
    hash: "a",
    at: "2026-11-30T10:00:00Z",
    name: "pageview",
    path: "/",
    country: "GB",
    device: "desktop",
  },
  { hash: "a", at: "2026-11-30T10:00:05Z", name: "engagement", props: { ms: 2_000, depth: 10 } },
  {
    hash: "b",
    at: "2026-11-30T14:00:00Z",
    name: "pageview",
    path: "/",
    utmSource: "newsletter",
    utmMedium: "email",
    utmCampaign: "december",
    country: "IE",
    device: "desktop",
  },
  { hash: "b", at: "2026-11-30T14:00:02Z", name: "section_viewed", props: { section: "hero" } },
  { hash: "b", at: "2026-11-30T14:00:04Z", name: "engagement", props: { ms: 3_000, depth: 20 } },
  {
    hash: "c",
    at: "2026-12-01T08:00:00Z",
    name: "pageview",
    path: "/book",
    country: "US",
    device: "mobile",
  },
  {
    hash: "c",
    at: "2026-12-01T08:00:01Z",
    name: "booking_opened",
    path: "/book",
    props: { mode: "page" },
  },
  { hash: "c", at: "2026-12-01T08:01:00Z", name: "booking_slot_selected", path: "/book" },
  {
    hash: "a2",
    at: "2026-12-01T12:00:00Z",
    name: "pageview",
    path: "/",
    referrerHost: "google.co.uk",
    country: "GB",
    device: "desktop",
  },
  { hash: "c", at: "2026-12-02T08:00:00Z", name: "pageview", path: "/" },
];

const range = { from: "2026-11-30", to: "2026-12-01" };

describe.skipIf(!enabled)("analytics metrics", () => {
  let fixture: Awaited<ReturnType<typeof createAnalyticsFixture>>;
  let metrics: typeof import("./metrics");
  const input = () => ({ propertyId: fixture.propertyId, timezone: "Europe/London", range });

  beforeAll(async () => {
    metrics = await import("./metrics");
    fixture = await createAnalyticsFixture();
    const { getDb } = await import("@/server/db/client");
    const { analyticsEvents } = await import("@/server/db/schema");
    const hashes = new Map<string, Buffer>();
    const hashFor = (key: string) => {
      if (!hashes.has(key)) hashes.set(key, Buffer.from(randomUUID().replaceAll("-", ""), "hex"));
      return hashes.get(key)!;
    };
    await getDb()
      .insert(analyticsEvents)
      .values(
        EVENTS.map((event) => ({
          propertyId: fixture.propertyId,
          eventId: randomUUID(),
          name: event.name,
          occurredAt: new Date(event.at),
          visitorHash: hashFor(event.hash),
          path: event.path ?? "/",
          referrerHost: event.referrerHost ?? null,
          utmSource: event.utmSource ?? null,
          utmMedium: event.utmMedium ?? null,
          utmCampaign: event.utmCampaign ?? null,
          country: event.country ?? null,
          device: event.device ?? null,
          props: event.props ?? {},
        })),
      );
  });

  afterAll(async () => {
    if (fixture) await dropAnalyticsFixture(fixture);
    await (await import("@/server/db/client")).closeDb();
  });

  it("counts visitors, visits, bounce, engaged time and conversions", async () => {
    const summary = await metrics.getSummary(input());
    expect(summary).toMatchObject({
      visitors: 4,
      visits: 5,
      pageviews: 6,
      engagedVisits: 2,
      bounceRate: 0.6,
      medianEngagedMs: 2_000,
      ctaVisits: 1,
      conversions: 1,
      conversionRate: 0.2,
    });
    expect(summary.viewsPerVisit).toBeCloseTo(1.2);
  });

  it("splits by day, or by hour for a single day, including empty buckets", async () => {
    const daily = await metrics.getTimeseries(input());
    expect(daily.interval).toBe("day");
    expect(daily.points).toEqual([
      { bucket: "2026-11-30", visitors: 2, visits: 3, pageviews: 4, conversions: 1 },
      { bucket: "2026-12-01", visitors: 2, visits: 2, pageviews: 2, conversions: 0 },
    ]);
    const hourly = await metrics.getTimeseries({
      ...input(),
      range: { from: "2026-11-30", to: "2026-11-30" },
    });
    expect(hourly.interval).toBe("hour");
    expect(hourly.points).toHaveLength(24);
    expect(hourly.points.filter((point) => point.visits > 0).map((point) => point.bucket)).toEqual([
      "2026-11-30T09:00",
      "2026-11-30T10:00",
      "2026-11-30T14:00",
    ]);
  });

  it("attributes each visit to the source and place it started from", async () => {
    const sources = await metrics.getBreakdown(input(), "source");
    expect(sources.map((row) => [row.value, row.visits, row.conversions])).toEqual([
      ["Direct / none", 2, 0],
      ["Google", 1, 0],
      ["LinkedIn", 1, 1],
      ["newsletter", 1, 0],
    ]);
    const channels = await metrics.getBreakdown(input(), "channel");
    expect(Object.fromEntries(channels.map((row) => [row.value, row.visits]))).toEqual({
      Direct: 2,
      Email: 1,
      Search: 1,
      Social: 1,
    });
    const countries = await metrics.getBreakdown(input(), "country");
    expect(countries[0]).toMatchObject({ value: "GB", visits: 3, conversions: 1 });
    expect((await metrics.getBreakdown(input(), "campaign")).map((row) => row.value)).toEqual([
      "(none)",
      "december",
    ]);
  });

  it("applies filters to whole visits", async () => {
    const social = await metrics.getSummary({ ...input(), filters: { channel: "Social" } });
    expect(social).toMatchObject({ visits: 1, conversions: 1, conversionRate: 1, bounceRate: 0 });
    const mobile = await metrics.getSummary({ ...input(), filters: { device: "mobile" } });
    expect(mobile).toMatchObject({ visits: 1, visitors: 1, conversions: 0 });
  });

  it("reports section reach against homepage visits only", async () => {
    const reach = await metrics.getSectionReach(input());
    expect(reach.homeVisits).toBe(4);
    const share = Object.fromEntries(reach.sections.map((row) => [row.section, row.share]));
    expect(share).toMatchObject({
      hero: 0.5,
      problem: 0.25,
      outcomes: 0.25,
      faq: 0,
      "final-cta": 0,
    });
  });

  it("walks the booking funnel without ever growing", async () => {
    const funnel = await metrics.getFunnel(input());
    expect(funnel.ctaVisits).toBe(1);
    expect(funnel.placements).toEqual([{ placement: "hero", visits: 1 }]);
    expect(funnel.steps.map((step) => step.visits)).toEqual([2, 2, 1, 1, 1]);
    expect(funnel.steps[2]!.shareOfPrevious).toBe(0.5);
  });

  it("computes the comparison period", () => {
    expect(metrics.previousRange({ from: "2026-12-01", to: "2026-12-07" })).toEqual({
      from: "2026-11-24",
      to: "2026-11-30",
    });
    expect(metrics.previousRange({ from: "2026-12-01", to: "2026-12-01" })).toEqual({
      from: "2026-11-30",
      to: "2026-11-30",
    });
  });

  it("places each visit's start on the weekday and three-hour band it began in", async () => {
    const grid = await metrics.getVisitTimes(input());
    // 30 Nov 2026 is a Monday; London is on UTC in winter.
    expect(grid[0]![3]).toBe(2); // A at 09:00 and 10:00
    expect(grid[0]![4]).toBe(1); // B at 14:00
    expect(grid[1]![2]).toBe(1); // C on Tuesday at 08:00
    expect(grid[1]![4]).toBe(1); // A' on Tuesday at 12:00
    expect(grid.flat().reduce((sum, count) => sum + count, 0)).toBe(5);
  });

  it("exports the report and daily CSV only with analytics.export, and audits each", async () => {
    const report = await import("./report");
    const { getSql } = await import("@/server/db/client");
    const actor = (permissions: string[]) =>
      ({
        orgId: fixture.orgId,
        membershipId: fixture.membershipId,
        permissions: new Set(permissions),
      }) as unknown as Parameters<typeof report.exportAnalyticsReport>[0];
    const scope = { from: range.from, to: range.to, filters: {} };

    await expect(report.exportAnalyticsReport(actor(["analytics.read"]), scope)).rejects.toThrow(
      /permission/,
    );
    await expect(report.exportAnalyticsCsv(actor(["analytics.read"]), scope)).rejects.toThrow(
      /permission/,
    );

    const exporter = actor(["analytics.read", "analytics.export"]);
    const pdf = await report.exportAnalyticsReport(exporter, scope);
    expect(pdf.summary.visits).toBe(5);
    expect(pdf.landingPages.map((row) => row.value)).toContain("/book");
    expect(pdf.visitTimes.flat().reduce((sum, count) => sum + count, 0)).toBe(5);

    const csv = await report.exportAnalyticsCsv(exporter, scope);
    expect(csv.csv.split("\n")).toEqual([
      "date,visitors,visits,pageviews,calls booked",
      "2026-11-30,2,3,4,1",
      "2026-12-01,2,2,2,0",
    ]);

    const audits = await getSql()<{ action: string; summary: string }[]>`
      SELECT action, summary FROM audit_logs WHERE org_id = ${fixture.orgId} ORDER BY created_at`;
    expect(audits.map((row) => row.action)).toEqual(["analytics.export", "analytics.export"]);
    expect(audits[0]!.summary).toMatch(/as a PDF/);
  });
});
