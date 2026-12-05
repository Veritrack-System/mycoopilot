import { describe, expect, it } from "vitest";

import { dayKey, formatClock, formatDateTime, formatDay, formatMonthKey, zoneCity } from "./date-format";

describe("date-format", () => {
  const winter = "2026-12-09T10:05:00Z"; // London is UTC+0
  const summer = "2026-07-01T23:30:00Z"; // London is UTC+1, so this is 2 July 00:30

  it("writes the same words on every runtime", () => {
    expect(formatDay(winter, "Europe/London")).toBe("Wed 9 Dec");
    expect(formatDay(winter, "Europe/London", { long: true, year: true })).toBe("Wednesday 9 December 2026");
    expect(formatDateTime(winter, "Europe/London")).toBe("Wed 9 Dec, 10:05");
    expect(formatDay("2026-09-15T12:00:00Z", "Europe/London")).toBe("Tue 15 Sep");
  });

  it("uses the time zone's calendar day and clock", () => {
    expect(dayKey(summer, "Europe/London")).toBe("2026-07-02");
    expect(formatClock(summer, "Europe/London")).toBe("00:30");
    expect(dayKey(summer, "America/New_York")).toBe("2026-07-01");
    expect(formatClock(summer, "America/New_York")).toBe("19:30");
  });

  it("names zones and months plainly", () => {
    expect(zoneCity("America/New_York")).toBe("New York");
    expect(formatMonthKey("2026-12")).toBe("December 2026");
  });
});
