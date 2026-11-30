// @vitest-environment node

import { describe, expect, it } from "vitest";

import { expandPermissions } from "@/server/authz/catalogue";
import { canAssignRole, canDisableMember, canEditRole, canInvite } from "@/server/authz/delegation";
import { generateSlots, type SlotPolicy, type WeeklyRule } from "@/server/modules/scheduling/slots";
import { zonedLocalToUtc } from "@/server/modules/scheduling/time";

const londonWeek: WeeklyRule[] = [
  { weekday: 1, start: "09:30", end: "12:30" },
  { weekday: 1, start: "13:30", end: "17:00" },
  { weekday: 2, start: "09:30", end: "12:30" },
  { weekday: 2, start: "13:30", end: "17:00" },
  { weekday: 3, start: "09:30", end: "12:30" },
  { weekday: 3, start: "13:30", end: "17:00" },
  { weekday: 4, start: "09:30", end: "12:30" },
  { weekday: 4, start: "13:30", end: "17:00" },
  { weekday: 5, start: "09:30", end: "13:00" },
];

const policy: SlotPolicy = {
  durationMin: 30,
  slotStepMin: 30,
  bufferBeforeMin: 0,
  bufferAfterMin: 15,
  minNoticeMin: 0,
  horizonDays: 60,
  dailyCap: 4,
  hostTimezone: "Europe/London",
};

describe("zonedLocalToUtc", () => {
  it("skips the UK spring-forward gap", () => {
    expect(zonedLocalToUtc("2026-03-29", "00:30", "Europe/London")?.toISOString()).toBe(
      "2026-03-29T00:30:00.000Z",
    );
    expect(zonedLocalToUtc("2026-03-29", "01:00", "Europe/London")).toBeNull();
    expect(zonedLocalToUtc("2026-03-29", "01:30", "Europe/London")).toBeNull();
    expect(zonedLocalToUtc("2026-03-29", "02:00", "Europe/London")?.toISOString()).toBe(
      "2026-03-29T01:00:00.000Z",
    );
  });

  it("resolves the UK autumn overlap to the earlier instant", () => {
    expect(zonedLocalToUtc("2026-10-25", "01:30", "Europe/London")?.toISOString()).toBe(
      "2026-10-25T00:30:00.000Z",
    );
  });
});

describe("generateSlots", () => {
  it("offers the Monday morning grid in the visitor zone", () => {
    const days = generateSlots({
      policy: { ...policy, bufferAfterMin: 0, dailyCap: null },
      rules: londonWeek,
      overrides: [],
      busy: [],
      existingBookingStarts: [],
      rangeFrom: "2026-06-01",
      rangeTo: "2026-06-01",
      visitorTimezone: "Europe/London",
      now: new Date("2026-05-01T08:00:00.000Z"),
    });

    expect(days).toHaveLength(1);
    expect(days[0]?.slots.map((slot) => slot.start)).toEqual([
      "2026-06-01T08:30:00.000Z",
      "2026-06-01T09:00:00.000Z",
      "2026-06-01T09:30:00.000Z",
      "2026-06-01T10:00:00.000Z",
      "2026-06-01T10:30:00.000Z",
      "2026-06-01T11:00:00.000Z",
      "2026-06-01T12:30:00.000Z",
      "2026-06-01T13:00:00.000Z",
      "2026-06-01T13:30:00.000Z",
      "2026-06-01T14:00:00.000Z",
      "2026-06-01T14:30:00.000Z",
      "2026-06-01T15:00:00.000Z",
      "2026-06-01T15:30:00.000Z",
    ]);
  });

  it("drops a candidate whose buffer overlaps busy time and keeps the next half-open edge", () => {
    const days = generateSlots({
      policy: { ...policy, dailyCap: null, bufferAfterMin: 15 },
      rules: [{ weekday: 1, start: "09:30", end: "11:00" }],
      overrides: [],
      busy: [
        { start: new Date("2026-06-01T09:00:00.000Z"), end: new Date("2026-06-01T09:30:00.000Z") },
      ],
      existingBookingStarts: [],
      rangeFrom: "2026-06-01",
      rangeTo: "2026-06-01",
      visitorTimezone: "Europe/London",
      now: new Date("2026-05-01T08:00:00.000Z"),
    });

    // 09:30 and 10:00 London run into the busy block once the 15-minute buffer is added.
    // 10:30 starts exactly when the busy range ends, and the ranges are half-open.
    expect(days[0]?.slots.map((slot) => slot.start)).toEqual(["2026-06-01T09:30:00.000Z"]);
  });

  it("hides a day that has already reached the daily cap", () => {
    const days = generateSlots({
      policy: { ...policy, dailyCap: 1, bufferAfterMin: 0 },
      rules: [{ weekday: 1, start: "09:30", end: "11:00" }],
      overrides: [],
      busy: [],
      existingBookingStarts: [new Date("2026-06-01T08:30:00.000Z")],
      rangeFrom: "2026-06-01",
      rangeTo: "2026-06-01",
      visitorTimezone: "Europe/London",
      now: new Date("2026-05-01T08:00:00.000Z"),
    });

    expect(days).toEqual([]);
  });

  it("uses an unavailable override instead of the weekly hours", () => {
    const days = generateSlots({
      policy: { ...policy, dailyCap: null, bufferAfterMin: 0 },
      rules: londonWeek,
      overrides: [{ date: "2026-06-01", kind: "unavailable" }],
      busy: [],
      existingBookingStarts: [],
      rangeFrom: "2026-06-01",
      rangeTo: "2026-06-01",
      visitorTimezone: "Europe/London",
      now: new Date("2026-05-01T08:00:00.000Z"),
    });

    expect(days).toEqual([]);
  });

  it("skips local times that do not exist on the spring-forward morning", () => {
    const days = generateSlots({
      policy: { ...policy, dailyCap: null, bufferAfterMin: 0, horizonDays: 120 },
      rules: [],
      overrides: [
        { date: "2026-03-29", kind: "custom_hours", windows: [{ start: "00:30", end: "03:00" }] },
      ],
      busy: [],
      existingBookingStarts: [],
      rangeFrom: "2026-03-29",
      rangeTo: "2026-03-29",
      visitorTimezone: "Europe/London",
      now: new Date("2026-03-01T00:00:00.000Z"),
    });

    expect(days[0]?.slots.map((slot) => slot.start)).toEqual([
      "2026-03-29T00:30:00.000Z",
      "2026-03-29T01:00:00.000Z",
      "2026-03-29T01:30:00.000Z",
    ]);
  });
});

describe("delegation", () => {
  const operator = new Set(expandPermissions(["bookings.read", "bookings.cancel"]));

  it("refuses a role that includes a permission the actor does not have", () => {
    expect(
      canEditRole(
        { isOwner: false, permissions: operator },
        ["bookings.read"],
        ["bookings.read", "roles.manage"],
      ),
    ).toBe(false);
  });

  it("lets the owner grant a permission they do not hold as a named role", () => {
    expect(
      canEditRole({ isOwner: true, permissions: new Set() }, [], ["roles.manage", "team.manage"]),
    ).toBe(true);
  });

  it("re-checks every invited role and never disables the owner", () => {
    const actor = {
      isOwner: false,
      permissions: new Set(
        expandPermissions(["bookings.read", "bookings.cancel", "team.invite", "roles.assign"]),
      ),
    };
    expect(canInvite(actor, [["bookings.read"], ["integrations.manage"]])).toBe(false);
    expect(canInvite(actor, [["bookings.cancel"]])).toBe(true);
    expect(canAssignRole(actor, ["bookings.read"], true)).toBe(false);
    expect(canDisableMember(actor, { isOwner: true, permissions: new Set() })).toBe(false);
  });
});
