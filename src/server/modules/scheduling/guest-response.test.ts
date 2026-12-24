import { describe, expect, it } from "vitest";

import { canSeeCalendar, guestResponse, mailboxKey } from "./sync-google";

const host = { email: "host@mycoopilot.com", responseStatus: "accepted", self: true, organizer: true };

describe("mailboxKey", () => {
  it("treats Gmail plus tags, dots and case as one inbox", () => {
    expect(mailboxKey("God.Tenkorang72+1@Gmail.com")).toBe("godtenkorang72@gmail.com");
    expect(mailboxKey("a.b@googlemail.com")).toBe("ab@gmail.com");
  });

  it("drops plus tags but keeps dots for other domains", () => {
    expect(mailboxKey("jane.doe+cal@acme.co.uk")).toBe("jane.doe@acme.co.uk");
  });
});

describe("guestResponse", () => {
  it("reads the booked address", () => {
    const event = { attendees: [host, { email: "jane@acme.com", responseStatus: "accepted" }] };
    expect(guestResponse(event, "jane@acme.com")).toBe("accepted");
  });

  it("matches a Gmail address booked with a plus tag", () => {
    const event = { attendees: [host, { email: "godtenkorang72+1@gmail.com", responseStatus: "accepted" }] };
    expect(guestResponse(event, "GodTenkorang72+1@gmail.com")).toBe("accepted");
  });

  it("uses the answer when Google adds the forwarding account as a second guest", () => {
    const event = {
      attendees: [
        host,
        { email: "godtenkorang72+1@gmail.com", responseStatus: "needsAction" },
        { email: "godtenkorang72@gmail.com", responseStatus: "accepted" },
      ],
    };
    expect(guestResponse(event, "godtenkorang72+1@gmail.com")).toBe("accepted");
  });

  it("uses a different account's answer when it is the only other guest who answered", () => {
    const event = {
      attendees: [
        host,
        { email: "jane@acme.com", responseStatus: "needsAction" },
        { email: "jane.personal@outlook.com", responseStatus: "declined" },
      ],
    };
    expect(guestResponse(event, "jane@acme.com")).toBe("declined");
  });

  it("stays unanswered when more than one other guest answered", () => {
    const event = {
      attendees: [
        host,
        { email: "jane@acme.com", responseStatus: "needsAction" },
        { email: "a@x.com", responseStatus: "accepted" },
        { email: "b@y.com", responseStatus: "declined" },
      ],
    };
    expect(guestResponse(event, "jane@acme.com")).toBe("needsAction");
  });

  it("ignores the host's own answer", () => {
    const event = { attendees: [host, { email: "jane@acme.com", responseStatus: "needsAction" }] };
    expect(guestResponse(event, "jane@acme.com")).toBe("needsAction");
  });

  it("returns null when the guest isn't on the event", () => {
    expect(guestResponse({ attendees: [host] }, "jane@acme.com")).toBeNull();
    expect(guestResponse({}, "jane@acme.com")).toBeNull();
  });
});

describe("canSeeCalendar", () => {
  const access = { writeCalendarId: "yourcoopilot@gmail.com", conflictCalendarIds: ["yourcoopilot@gmail.com", "work@group.calendar.google.com"] };

  it("sees the write calendar and any checked calendar", () => {
    expect(canSeeCalendar(access, "yourcoopilot@gmail.com")).toBe(true);
    expect(canSeeCalendar(access, "work@group.calendar.google.com")).toBe(true);
  });

  it("doesn't see a calendar from the previously connected account", () => {
    expect(canSeeCalendar(access, "old-test-account@gmail.com")).toBe(false);
  });

  it("treats a missing or primary id as the current calendar", () => {
    expect(canSeeCalendar(access, null)).toBe(true);
    expect(canSeeCalendar(access, "primary")).toBe(true);
  });
});
