import { describe, expect, it } from "vitest";

import { RANGE_PRESETS, resolveRange } from "./ranges";

const today = "2026-12-02";

describe("resolveRange", () => {
  it("covers every preset on 2 December 2026", () => {
    expect(resolveRange("today", today)).toEqual({ from: "2026-12-02", to: "2026-12-02" });
    expect(resolveRange("yesterday", today)).toEqual({ from: "2026-12-01", to: "2026-12-01" });
    expect(resolveRange("7d", today)).toEqual({ from: "2026-11-26", to: "2026-12-02" });
    expect(resolveRange("30d", today)).toEqual({ from: "2026-11-03", to: "2026-12-02" });
    expect(resolveRange("90d", today)).toEqual({ from: "2026-09-04", to: "2026-12-02" });
    expect(resolveRange("month", today)).toEqual({ from: "2026-12-01", to: "2026-12-02" });
    expect(resolveRange("last-month", today)).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(resolveRange("12m", today)).toEqual({ from: "2025-12-03", to: "2026-12-02" });
    expect(RANGE_PRESETS).toContain("custom");
  });

  it("resolves last month across a year boundary", () => {
    expect(resolveRange("last-month", "2027-01-15")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
  });

  it("falls back to 30 days for invalid, future or over-long custom ranges", () => {
    const thirty = resolveRange("30d", today);
    expect(resolveRange("custom", today)).toEqual(thirty);
    expect(resolveRange("custom", today, { from: "not-a-date", to: today })).toEqual(thirty);
    expect(resolveRange("custom", today, { from: "2026-12-10", to: "2026-12-01" })).toEqual(thirty);
    expect(resolveRange("custom", today, { from: "2026-11-01", to: "2026-12-10" })).toEqual(thirty);
    expect(resolveRange("custom", today, { from: "2025-01-01", to: "2026-12-02" })).toEqual(thirty);
    expect(resolveRange("custom", today, { from: "2026-11-10", to: "2026-11-20" })).toEqual({
      from: "2026-11-10",
      to: "2026-11-20",
    });
  });
});
