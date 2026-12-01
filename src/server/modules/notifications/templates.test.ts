// @vitest-environment node

import { describe, expect, it } from "vitest";

import { groupStarts } from "@/lib/booking";
import { cutoffPassed } from "@/server/modules/scheduling/lifecycle";
import {
  bookingCancelledEmail,
  bookingConfirmedEmail,
  bookingReminderEmail,
  escapeHtml,
  hostNewBookingEmail,
  type BookingFacts,
} from "./templates";

const facts: BookingFacts = {
  reference: "CP-7K2M9Q",
  attendeeName: "Ada <script>alert(1)</script> Lovelace",
  attendeeEmail: "ada@example.com",
  company: "Analytical & Co",
  role: "Founder",
  teamSize: "10–24",
  prompt: "Month-end takes two weeks.\nNobody owns the pipeline.",
  start: "2026-12-03T10:00:00.000Z",
  end: "2026-12-03T10:30:00.000Z",
  attendeeTimezone: "America/New_York",
  hostTimezone: "Europe/London",
  durationMin: 30,
  meetUrl: "https://meet.google.com/abc-defg-hij",
  manageUrl: "https://mycoopilot.vercel.app/book/manage/token123",
  bookUrl: "https://mycoopilot.vercel.app/book",
};

describe("email templates", () => {
  it("escapes anything the visitor typed", () => {
    const { html } = hostNewBookingEmail(facts);
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("Analytical &amp; Co");
    expect(escapeHtml(`"'`)).toBe("&quot;&#39;");
  });

  it("gives the attendee their own time zone, Meet link and manage links", () => {
    const email = bookingConfirmedEmail(facts);
    expect(email.subject).toContain("Confirmed");
    expect(email.html).toContain("05:00"); // 10:00 UTC in New York
    expect(email.html).toContain("https://meet.google.com/abc-defg-hij");
    expect(email.html).toContain("token123?action=reschedule");
    expect(email.text).toContain("Join with Google Meet: https://meet.google.com/abc-defg-hij");
    expect(email.html).toContain('bgcolor="#315eeb"');
    expect(email.html).toContain('class="cp-btn"');
    expect(email.html).toContain("color:#ffffff !important");
    expect(email.html).toContain("font-family:'Eudoxus Sans'");
    expect(email.html).not.toContain('font-family:"');
    // The attendee email never repeats their private answers.
    expect(email.html).not.toContain("Month-end");
  });

  it("shows the host every intake answer in the host's zone, plus the visitor's zone", () => {
    const email = hostNewBookingEmail(facts);
    expect(email.html).toContain("10:00"); // London in December = UTC
    expect(email.html).toContain("Their time");
    expect(email.text).toContain("What to look at:\nMonth-end takes two weeks.");
    expect(email.text).toContain("Team size: 10–24");
  });

  it("words reminders and cancellations for the moment they are sent", () => {
    expect(bookingReminderEmail(facts, 24 * 60).subject).toContain("tomorrow");
    expect(bookingReminderEmail(facts, 60).subject).toContain("Starting soon");
    expect(bookingCancelledEmail(facts, "attendee").html).toContain("as requested");
    expect(bookingCancelledEmail(facts, "host").html).toContain("had to cancel");
  });
});

describe("slot grouping and cutoffs", () => {
  it("groups UTC starts by the visitor's calendar day", () => {
    const starts = ["2026-12-03T09:30:00.000Z", "2026-12-03T23:30:00.000Z"];
    expect(groupStarts(starts, "Europe/London").map((day) => day.date)).toEqual(["2026-12-03"]);
    const sydney = groupStarts(starts, "Australia/Sydney");
    expect(sydney.map((day) => day.date)).toEqual(["2026-12-03", "2026-12-04"]);
    expect(sydney[1]?.slots[0]?.label).toBe("10:30");
  });

  it("closes online changes inside the cutoff", () => {
    const start = new Date("2026-12-03T10:00:00Z");
    expect(cutoffPassed(start, 240, new Date("2026-12-03T05:59:00Z"))).toBe(false);
    expect(cutoffPassed(start, 240, new Date("2026-12-03T06:01:00Z"))).toBe(true);
  });
});
