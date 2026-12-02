import { describe, expect, it } from "vitest";

import { bucketLabel, countryName, formatCount, formatDuration, formatPercent, rangeLabel, trend } from "./format";

describe("analytics formatters", () => {
  it("formats counts, percents and durations", () => {
    expect(formatCount(42)).toBe("42");
    expect(formatCount(10_000)).toBe("10K");
    expect(formatPercent(0.0734)).toBe("7.3%");
    expect(formatPercent(0.42)).toBe("42%");
    expect(formatPercent(0)).toBe("0%");
    expect(formatDuration(84_000)).toBe("1m 24s");
    expect(formatDuration(5_000)).toBe("5s");
    expect(formatDuration(120_000)).toBe("2m");
  });

  it("names countries and labels buckets", () => {
    expect(countryName("GB")).toBe("United Kingdom");
    expect(countryName("Unknown")).toBe("Unknown");
    expect(bucketLabel("2026-12-02", "day")).toBe("2 Dec");
    expect(bucketLabel("2026-12-02T14:00", "hour")).toBe("14:00");
    expect(rangeLabel({ from: "2026-12-01", to: "2026-12-02" })).toBe("1 Dec – 2 Dec");
    expect(rangeLabel({ from: "2026-12-02", to: "2026-12-02" })).toBe("2 Dec");
  });

  it("computes trend tone, including bounce rate going down as good", () => {
    expect(trend(112, 100, { kind: "count" })).toMatchObject({ label: "+12%", tone: "good", direction: "up" });
    expect(trend(0.12, 0.099, { kind: "rate" })).toMatchObject({ label: "+2.1 pts", tone: "good" });
    expect(trend(0.2, 0.25, { kind: "rate", higherIsBetter: false })).toMatchObject({
      tone: "good",
      direction: "down",
    });
    expect(trend(5, 0, { kind: "count" })).toMatchObject({ label: "New", tone: "neutral" });
    expect(trend(0, 0, { kind: "count" })).toBeNull();
  });
});
