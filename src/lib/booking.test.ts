// @vitest-environment node

import { describe, expect, it } from "vitest";

import {
  formatAppointmentWhen,
  formatSlotLabel,
  googleEventId,
  groupStarts,
  isTimeZone,
  monthGrid,
  rangeLiteral,
  shiftDate,
  shiftMonth,
} from "@/lib/booking";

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

describe("booking calendar", () => {
  it("builds a Monday-first month and steps across months", () => {
    const cells = monthGrid("2026-12");
    expect(cells).toHaveLength(35);
    expect(cells[0]).toEqual({ date: "", inMonth: false });
    expect(cells[1]).toEqual({ date: "2026-12-01", inMonth: true });
    expect(cells[31]).toEqual({ date: "2026-12-31", inMonth: true });
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftDate("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("writes a time range with the full date", () => {
    expect(
      formatAppointmentWhen("2026-12-17T15:30:00.000Z", "2026-12-17T16:00:00.000Z", "Europe/London"),
    ).toBe("15:30 – 16:00, Thursday, 17 December 2026");
  });
});

describe("booking formatters", () => {
  it("keeps each time zone's formatting separate when formatters are reused", () => {
    const start = "2026-12-17T23:30:00.000Z";
    expect(formatSlotLabel(start, "Europe/London")).toBe("23:30");
    expect(formatSlotLabel(start, "Asia/Dubai")).toBe("03:30");
    expect(formatSlotLabel(start, "Europe/London")).toBe("23:30");
    expect(groupStarts([start], "Europe/London")).toEqual([
      { date: "2026-12-17", slots: [{ start, label: "23:30" }] },
    ]);
    expect(groupStarts([start], "Asia/Dubai")).toEqual([
      { date: "2026-12-18", slots: [{ start, label: "03:30" }] },
    ]);
  });
});
