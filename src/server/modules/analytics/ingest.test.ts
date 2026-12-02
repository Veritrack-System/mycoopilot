// @vitest-environment node

import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import {
  createAnalyticsFixture,
  dropAnalyticsFixture,
  connectTestDatabase,
} from "@/server/test/database";

const enabled = connectTestDatabase();

const CHROME =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

describe.skipIf(!enabled)("POST /api/collect", () => {
  let fixture: Awaited<ReturnType<typeof createAnalyticsFixture>>;
  let ingest: typeof import("./ingest").ingest;
  let handleCollect: typeof import("./ingest").handleCollect;
  let clearPropertyCache: typeof import("./visitor").clearPropertyCache;
  let sql: ReturnType<typeof import("@/server/db/client").getSql>;

  beforeAll(async () => {
    ({ ingest, handleCollect } = await import("./ingest"));
    ({ clearPropertyCache } = await import("./visitor"));
    sql = (await import("@/server/db/client")).getSql();
    fixture = await createAnalyticsFixture();
  });

  afterAll(async () => {
    if (fixture) await dropAnalyticsFixture(fixture);
    await (await import("@/server/db/client")).closeDb();
  });

  beforeEach(async () => {
    clearPropertyCache();
    await sql`DELETE FROM analytics_events WHERE property_id = ${fixture.propertyId}`;
    await sql`UPDATE analytics_properties SET tracking_enabled = true WHERE id = ${fixture.propertyId}`;
  });

  function event(
    name: string,
    props?: Record<string, unknown>,
    extra: Record<string, unknown> = {},
  ) {
    return {
      id: randomUUID(),
      n: name,
      t: Date.now(),
      u: "/",
      ...(props ? { props } : {}),
      ...extra,
    };
  }

  function post(
    events: unknown[],
    headers: Record<string, string> = {},
    key = fixture.propertyKey,
  ) {
    return new Request("https://coopilot.test/api/collect", {
      method: "POST",
      headers: {
        "content-type": "text/plain",
        origin: "https://coopilot.test",
        "user-agent": CHROME,
        "x-real-ip": "203.0.113.7",
        ...headers,
      },
      body: JSON.stringify({ v: 1, p: key, events }),
    });
  }

  async function stored() {
    return sql<{ name: string; visitor_hash: Buffer; props: Record<string, unknown> }[]>`
      SELECT name, visitor_hash, props FROM analytics_events
      WHERE property_id = ${fixture.propertyId} ORDER BY id
    `;
  }

  it("stores a batch once, however many times it is sent", async () => {
    const events = [
      event("pageview", undefined, { r: "https://www.linkedin.com/" }),
      event("section_viewed", { section: "hero" }),
    ];
    expect(await ingest(post(events))).toEqual({ outcome: "stored", stored: 2 });
    expect(await ingest(post(events))).toEqual({ outcome: "stored", stored: 0 });
    const rows = await stored();
    expect(rows.map((row) => row.name)).toEqual(["pageview", "section_viewed"]);
    expect(rows[0]!.visitor_hash).toHaveLength(16);
  });

  it("ignores crawlers, headless browsers, prefetches and missing user agents", async () => {
    const pageview = () => [event("pageview")];
    expect(
      (
        await ingest(
          post(pageview(), { "user-agent": "Googlebot/2.1 (+http://www.google.com/bot.html)" }),
        )
      ).outcome,
    ).toBe("automated");
    expect(
      (await ingest(post(pageview(), { "user-agent": "Mozilla/5.0 HeadlessChrome/131.0.0.0" })))
        .outcome,
    ).toBe("automated");
    expect((await ingest(post(pageview(), { "user-agent": "" }))).outcome).toBe("automated");
    expect((await ingest(post(pageview(), { "sec-purpose": "prefetch" }))).outcome).toBe(
      "automated",
    );
    expect(await stored()).toHaveLength(0);
  });

  it("drops bad events individually and refuses server-only events from browsers", async () => {
    const result = await ingest(
      post([
        event("pageview"),
        event("booking_confirmed"),
        event("engagement", { ms: -5, depth: 10 }),
        event("unknown_event"),
        event("discovery_call_clicked", { placement: "hero" }),
      ]),
    );
    expect(result).toEqual({ outcome: "stored", stored: 2 });
    expect((await stored()).map((row) => row.name)).toEqual(["pageview", "discovery_call_clicked"]);
  });

  it("answers 400 to a malformed body and 202 to everything else", async () => {
    const bad = new Request("https://coopilot.test/api/collect", {
      method: "POST",
      headers: { origin: "https://coopilot.test", "user-agent": CHROME },
      body: "{oops",
    });
    expect((await handleCollect(bad)).status).toBe(400);
    expect(
      (await handleCollect(post([event("pageview")], { "user-agent": "curl/8.4.0" }))).status,
    ).toBe(202);
  });

  it("refuses other sites, disabled tracking and Global Privacy Control", async () => {
    expect(
      (await ingest(post([event("pageview")], { origin: "https://elsewhere.example" }))).outcome,
    ).toBe("foreign_host");
    expect((await ingest(post([event("pageview")], { "sec-gpc": "1" }))).outcome).toBe("opted_out");
    expect((await ingest(post([event("pageview")], {}, "no_such_key"))).outcome).toBe("disabled");
    await sql`UPDATE analytics_properties SET tracking_enabled = false WHERE id = ${fixture.propertyId}`;
    clearPropertyCache();
    expect((await ingest(post([event("pageview")]))).outcome).toBe("disabled");
    expect(await stored()).toHaveLength(0);
  });

  it("needs a pageview from the same visitor today before anything else counts", async () => {
    const engagement = () => [event("engagement", { ms: 12_000, depth: 40 })];
    expect((await ingest(post(engagement()))).outcome).toBe("no_pageview");
    await ingest(post([event("pageview")]));
    expect(await ingest(post(engagement()))).toEqual({ outcome: "stored", stored: 1 });
    // A different visitor (another IP) still has no pageview.
    expect((await ingest(post(engagement(), { "x-real-ip": "198.51.100.4" }))).outcome).toBe(
      "no_pageview",
    );
  });

  it("hashes the same browser to the same visitor and never stores the IP", async () => {
    await ingest(post([event("pageview")]));
    await ingest(post([event("pageview")]));
    await ingest(post([event("pageview")], { "x-real-ip": "198.51.100.4" }));
    const hashes = (await stored()).map((row) => row.visitor_hash.toString("hex"));
    expect(hashes[0]).toBe(hashes[1]);
    expect(hashes[2]).not.toBe(hashes[0]);
    const [row] =
      await sql`SELECT row_to_json(e)::text AS json FROM analytics_events e WHERE property_id = ${fixture.propertyId} LIMIT 1`;
    expect(String(row!["json"])).not.toContain("203.0.113.7");
  });

  it("rate-limits one visitor flooding the endpoint", async () => {
    const flood = () => [
      event("pageview"),
      ...Array.from({ length: 19 }, () => event("section_viewed", { section: "faq" })),
    ];
    for (let round = 0; round < 6; round += 1)
      expect((await ingest(post(flood()))).outcome).toBe("stored");
    expect((await ingest(post(flood()))).outcome).toBe("rate_limited");
    expect(await stored()).toHaveLength(120);
  });
});
