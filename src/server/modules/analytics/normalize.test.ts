// @vitest-environment node

import { describe, expect, it } from "vitest";

import { conversionEventId } from "./attribution";
import {
  clampOccurredAt,
  geoFromHeaders,
  normalizePath,
  parseBatch,
  parseUserAgent,
  referrerHost,
} from "./normalize";

const now = new Date("2026-12-02T12:00:00Z");
const options = { now, ownHosts: ["mycoopilot.vercel.app", "localhost:8080"] };
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function batch(events: unknown[], extra: Record<string, unknown> = {}) {
  return JSON.stringify({ v: 1, p: "cp_web", events, ...extra });
}

describe("parseBatch", () => {
  it("keeps valid events and drops bad ones one by one", () => {
    const result = parseBatch(
      batch([
        { id: id(1), n: "pageview", t: now.getTime(), u: "/" },
        { id: id(2), n: "made_up_event", t: now.getTime(), u: "/" },
        { id: id(3), n: "booking_confirmed", t: now.getTime(), u: "/book" }, // server-only
        { id: id(4), n: "section_viewed", t: now.getTime(), u: "/", props: { section: "nope" } },
        { id: "not-a-uuid", n: "pageview", t: now.getTime(), u: "/" },
        { id: id(5), n: "engagement", t: now.getTime(), u: "/", props: { ms: 4000, depth: 55 } },
        {
          id: id(6),
          n: "engagement",
          t: now.getTime(),
          u: "/",
          props: { ms: 4000, depth: 55, extra: 1 },
        },
        { id: id(1), n: "pageview", t: now.getTime(), u: "/" }, // duplicate id in the same batch
      ]),
      options,
    );
    expect(result?.events.map((event) => event.name)).toEqual(["pageview", "engagement"]);
    expect(result?.dropped).toBe(6);
    expect(result?.events[1]?.props).toEqual({ ms: 4000, depth: 55 });
  });

  it("rejects an unusable envelope", () => {
    expect(parseBatch("", options)).toBeNull();
    expect(parseBatch("{not json", options)).toBeNull();
    expect(parseBatch(JSON.stringify({ v: 2, p: "cp_web", events: [{}] }), options)).toBeNull();
    expect(parseBatch(batch([]), options)).toBeNull();
    const tooMany = Array.from({ length: 21 }, (_, n) => ({
      id: id(n),
      n: "pageview",
      t: now.getTime(),
      u: "/",
    }));
    expect(parseBatch(batch(tooMany), options)).toBeNull();
    expect(
      parseBatch(
        batch([{ id: id(1), n: "pageview", t: 1, u: "/" }], { pad: "x".repeat(9000) }),
        options,
      ),
    ).toBeNull();
  });

  it("keeps referrer and campaign tags on pageviews only", () => {
    const result = parseBatch(
      batch([
        {
          id: id(1),
          n: "pageview",
          t: now.getTime(),
          u: "/?utm_source=LinkedIn",
          r: "https://www.linkedin.com/feed/",
          utm: { source: "LinkedIn", campaign: "Launch" },
        },
        {
          id: id(2),
          n: "faq_expanded",
          t: now.getTime(),
          u: "/",
          r: "https://google.com/",
          utm: { source: "x" },
          props: { index: 2 },
        },
      ]),
      options,
    );
    const [pageview, faq] = result!.events;
    expect(pageview).toMatchObject({
      path: "/",
      referrerHost: "linkedin.com",
      utmSource: "linkedin",
      utmCampaign: "launch",
    });
    expect(faq).toMatchObject({ referrerHost: null, utmSource: null });
  });
});

describe("normalising", () => {
  it("never stores a manage-link token or a query string", () => {
    expect(normalizePath("/book/manage/abcSECRET123?new=1")).toBe("/book/manage");
    expect(normalizePath("/book?date=2026-12-03&tz=Europe%2FLondon")).toBe("/book");
    expect(normalizePath("/faq/#q2")).toBe("/faq");
    expect(normalizePath("https://evil.example/book")).toBe("/book");
  });

  it("drops self-referrals and strips www", () => {
    expect(referrerHost("https://mycoopilot.vercel.app/", options.ownHosts)).toBeNull();
    expect(referrerHost("http://localhost:8080/book", options.ownHosts)).toBeNull();
    expect(referrerHost("https://www.google.co.uk/", options.ownHosts)).toBe("google.co.uk");
    expect(referrerHost("not a url", options.ownHosts)).toBeNull();
  });

  it("clamps timestamps from drifting clocks", () => {
    expect(clampOccurredAt(now.getTime() - 60_000, now).getTime()).toBe(now.getTime() - 60_000);
    expect(clampOccurredAt(now.getTime() + 60 * 60_000, now).getTime()).toBe(now.getTime());
    expect(clampOccurredAt(now.getTime() - 30 * 60 * 60_000, now).getTime()).toBe(now.getTime());
  });

  it("reduces user agents to families", () => {
    expect(
      parseUserAgent(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
      ),
    ).toEqual({ device: "mobile", browser: "Safari", os: "iOS" });
    expect(
      parseUserAgent(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
      ),
    ).toEqual({ device: "desktop", browser: "Edge", os: "Windows" });
    expect(
      parseUserAgent(
        "Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
      ),
    ).toEqual({ device: "tablet", browser: "Chrome", os: "Android" });
  });

  it("reads Vercel geo headers and tolerates their absence", () => {
    const headers = new Headers({
      "x-vercel-ip-country": "gb",
      "x-vercel-ip-country-region": "ENG",
      "x-vercel-ip-city": "S%C3%A3o%20Paulo",
    });
    expect(geoFromHeaders(headers)).toMatchObject({ country: "GB", region: "ENG", city: "São Paulo" });
    expect(geoFromHeaders(new Headers())).toEqual({
      country: null,
      region: null,
      city: null,
      latitude: null,
      longitude: null,
    });
  });

  it("rounds the visit's coordinates to about 10 km and drops nonsense", () => {
    const geo = (latitude: string, longitude: string) =>
      geoFromHeaders(
        new Headers({ "x-vercel-ip-latitude": latitude, "x-vercel-ip-longitude": longitude }),
      );
    expect(geo("5.6037", "-0.1870")).toMatchObject({ latitude: 5.6, longitude: -0.2 });
    expect(geo("51.5072", "-0.0412")).toMatchObject({ latitude: 51.5, longitude: 0 });
    expect(geo("91", "181")).toMatchObject({ latitude: null, longitude: null });
    expect(geo("1e3", "abc")).toMatchObject({ latitude: null, longitude: null });
  });

  it("gives each booking one stable conversion id", () => {
    const first = conversionEventId("4c1e2b0a-0000-4000-8000-000000000001");
    expect(first).toBe(conversionEventId("4c1e2b0a-0000-4000-8000-000000000001"));
    expect(first).not.toBe(conversionEventId("4c1e2b0a-0000-4000-8000-000000000002"));
    expect(first).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});
