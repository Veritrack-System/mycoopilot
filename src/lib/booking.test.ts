// @vitest-environment node

import { describe, expect, it } from "vitest";

import { googleEventId, isTimeZone, rangeLiteral } from "@/lib/booking";

describe("booking ids", () => {
  it("turns a booking uuid into a Google event id", () => {
    expect(googleEventId("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee")).toBe(
      "aaaaaaaabbbbccccddddeeeeeeeeeeee",
    );
  });

  it("builds a half-open range and accepts IANA zones", () => {
    const start = new Date("2026-06-01T08:30:00.000Z");
    const end = new Date("2026-06-01T09:15:00.000Z");
    expect(rangeLiteral(start, end)).toBe("[2026-06-01T08:30:00.000Z,2026-06-01T09:15:00.000Z)");
    expect(isTimeZone("Europe/London")).toBe(true);
    expect(isTimeZone("Not/AZone")).toBe(false);
  });
});
