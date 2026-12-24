// @vitest-environment node

import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  connectTestDatabase,
  createAnalyticsFixture,
  dropAnalyticsFixture,
} from "@/server/test/database";
import { COUNTRY_POINTS } from "./country-points";
import { mapPlaces } from "./live";

const enabled = connectTestDatabase();

describe("mapPlaces", () => {
  it("keeps city points, puts older visits on their country's centre, and merges one spot", () => {
    const places = mapPlaces([
      { lat: 5.6, lon: -0.2, country: "GH", city: "Accra", visitors: 3 },
      { lat: null, lon: null, country: "GH", city: "Kumasi", visitors: 2 },
      { lat: null, lon: null, country: "GH", city: null, visitors: 1 },
      { lat: null, lon: null, country: "ZZ", city: null, visitors: 9 },
    ]);
    expect(places).toEqual([
      { key: "5.6,-0.2", lat: 5.6, lon: -0.2, country: "GH", city: "Accra", visitors: 3 },
      {
        key: "country:GH",
        lat: COUNTRY_POINTS["GH"]![0],
        lon: COUNTRY_POINTS["GH"]![1],
        country: "GH",
        city: null,
        visitors: 3,
      },
    ]);
  });
});

/**
 * Now is 24 Dec 12:00 UTC.
 *  a  11:58 "/" from Google, Accra with coordinates; still active at 11:59  (online)
 *  b  11:50 "/book", direct, Ghana without coordinates                      (last half hour)
 *  c  11:27 "/", Manchester with coordinates                                (online 30 min ago)
 *  d  23 Dec 15:00 "/privacy", US                                           (last day only)
 *  e  21 Dec "/"                                                            (too old)
 */
const NOW = new Date("2026-12-24T12:00:00Z");
const EVENTS = [
  {
    hash: "a",
    at: "2026-12-24T11:58:00Z",
    name: "pageview",
    path: "/",
    referrerHost: "google.com",
    country: "GH",
    city: "Accra",
    latitude: 5.6,
    longitude: -0.2,
  },
  { hash: "a", at: "2026-12-24T11:59:10Z", name: "engagement", path: "/", country: "GH" },
  { hash: "b", at: "2026-12-24T11:50:00Z", name: "pageview", path: "/book", country: "GH" },
  {
    hash: "c",
    at: "2026-12-24T11:27:00Z",
    name: "pageview",
    path: "/",
    country: "GB",
    city: "Manchester",
    latitude: 53.5,
    longitude: -2.2,
  },
  { hash: "d", at: "2026-12-23T15:00:00Z", name: "pageview", path: "/privacy", country: "US" },
  { hash: "e", at: "2026-12-21T09:00:00Z", name: "pageview", path: "/" },
];

describe.skipIf(!enabled)("live view", () => {
  let fixture: Awaited<ReturnType<typeof createAnalyticsFixture>>;
  let live: typeof import("./live");

  beforeAll(async () => {
    live = await import("./live");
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
          path: event.path,
          referrerHost: event.referrerHost ?? null,
          country: event.country ?? null,
          city: event.city ?? null,
          latitude: event.latitude ?? null,
          longitude: event.longitude ?? null,
        })),
      );
  });

  afterAll(async () => {
    if (fixture) await dropAnalyticsFixture(fixture);
    await (await import("@/server/db/client")).closeDb();
  });

  it("shows the last half hour while someone is about", async () => {
    const view = await live.getLiveView(fixture.propertyId, NOW);
    expect(view).toMatchObject({
      online: 1,
      onlineBefore: 1,
      window: "recent",
      pages: [
        { key: "/", visitors: 1 },
        { key: "/book", visitors: 1 },
      ],
      referrers: [
        { key: "", visitors: 1 },
        { key: "google.com", visitors: 1 },
      ],
      countries: [{ key: "GH", visitors: 2 }],
      arrivals: [
        {
          at: "2026-12-24T11:58:00Z",
          country: "GH",
          city: "Accra",
          path: "/",
          referrer: "google.com",
        },
        { at: "2026-12-24T11:50:00Z", country: "GH", city: null, path: "/book", referrer: null },
      ],
      lastSeenAt: "2026-12-24T11:58:00.000Z",
    });
    expect(view.minutes).toHaveLength(live.RECENT_MINUTES);
    expect(view.minutes[20]).toBe(1); // b at 11:50
    expect(view.minutes[28]).toBe(1); // a at 11:58
    expect(view.minutes[29]).toBe(1); // a still active at 11:59
    expect(view.minutes.reduce((sum, count) => sum + count, 0)).toBe(3);
    expect(view.places.map((place) => place.key).sort()).toEqual(["5.6,-0.2", "country:GH"]);
  });

  it("falls back to the last day when nobody has visited for half an hour", async () => {
    const view = await live.getLiveView(fixture.propertyId, new Date("2026-12-24T14:00:00Z"));
    expect(view).toMatchObject({ online: 0, onlineBefore: 0, window: "day" });
    expect(view.minutes.every((count) => count === 0)).toBe(true);
    expect(view.countries).toEqual([
      { key: "GH", visitors: 2 },
      { key: "GB", visitors: 1 },
      { key: "US", visitors: 1 },
    ]);
    expect(view.pages[0]).toEqual({ key: "/", visitors: 2 });
    expect(view.places).toHaveLength(4);
    expect(view.arrivals).toHaveLength(4);
  });
});
