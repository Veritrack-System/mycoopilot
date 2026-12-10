// @vitest-environment node

import { afterEach, describe, expect, it, vi } from "vitest";

import { FINAL_MS, SETTLE_MS, autoOutcomesFrom, decideAttendance, meetingCode, readMeet, toParticipant } from "./attendance";
import type { AttendanceParticipant } from "../../db/schema";

const END = new Date("2026-12-11T10:00:00.000Z");
const SOON = new Date(END.getTime() + SETTLE_MS + 60_000);
const LATE = new Date(END.getTime() + FINAL_MS + 60_000);

function person(role: "host" | "guest", name = role === "host" ? "Host" : "Kofi"): AttendanceParticipant {
  return { name, role, kind: "signed_in", firstJoin: "2026-12-11T09:31:00.000Z", lastLeave: "2026-12-11T09:58:00.000Z" };
}

function found(participants: AttendanceParticipant[], ongoing = false) {
  return {
    record: "found" as const,
    ongoing,
    participants,
    startedAt: "2026-12-11T09:31:00.000Z",
    endedAt: ongoing ? null : "2026-12-11T09:58:00.000Z",
  };
}

describe("decideAttendance", () => {
  it("completes a call the host and the guest both joined, even a short one", () => {
    expect(decideAttendance(found([person("host"), person("guest")]), END, SOON).verdict).toBe("completed");
  });

  it("marks a no-show when only the host joined", () => {
    expect(decideAttendance(found([person("host")]), END, SOON).verdict).toBe("no_show");
  });

  it("asks for review when only the guest joined (not the guest's no-show)", () => {
    expect(decideAttendance(found([person("guest")]), END, SOON).verdict).toBe("needs_review");
  });

  it("waits for a missing record, then calls it a no-show after the final look", () => {
    expect(decideAttendance({ record: "missing" }, END, SOON).verdict).toBe("waiting");
    expect(decideAttendance({ record: "missing" }, END, LATE).verdict).toBe("no_show");
  });

  it("waits while the Meet is still running, then decides on who was there", () => {
    expect(decideAttendance(found([person("host"), person("guest")], true), END, SOON).verdict).toBe("waiting");
    expect(decideAttendance(found([person("host"), person("guest")], true), END, LATE).verdict).toBe("completed");
  });

  it("never guesses completed when Meet cannot be read", () => {
    const permanent = { record: "unreadable" as const, permanent: true, detail: "no permission" };
    const transient = { record: "unreadable" as const, permanent: false, detail: "503" };
    expect(decideAttendance(permanent, END, SOON).verdict).toBe("needs_review");
    expect(decideAttendance(transient, END, SOON).verdict).toBe("waiting");
    expect(decideAttendance(transient, END, LATE).verdict).toBe("needs_review");
  });
});

describe("Meet helpers", () => {
  it("reads the meeting code from a Meet link", () => {
    expect(meetingCode("https://meet.google.com/abc-defg-hij")).toBe("abc-defg-hij");
    expect(meetingCode("https://meet.google.com/abc-defg-hij?authuser=0")).toBe("abc-defg-hij");
    expect(meetingCode("https://example.com/abc-defg-hij")).toBeNull();
    expect(meetingCode(null)).toBeNull();
  });

  it("knows the host by the Google account id and everyone else as a guest", () => {
    const host = toParticipant(
      { name: "p/1", earliestStartTime: "2026-12-11T09:30:00Z", signedinUser: { user: "users/123", displayName: "Godfred" } },
      "123",
    );
    const guest = toParticipant(
      { name: "p/2", earliestStartTime: "2026-12-11T09:32:00Z", anonymousUser: { displayName: "Kofi" } },
      "123",
    );
    expect(host).toMatchObject({ role: "host", kind: "signed_in", name: "Godfred" });
    expect(guest).toMatchObject({ role: "guest", kind: "anonymous", name: "Kofi", lastLeave: null });
  });

  it("is off unless the organisation turned it on", () => {
    expect(autoOutcomesFrom(null)).toBe(false);
    expect(autoOutcomesFrom({ bookings: {} })).toBe(false);
    expect(autoOutcomesFrom({ bookings: { autoOutcomes: true } })).toBe(true);
  });
});

describe("readMeet", () => {
  afterEach(() => vi.unstubAllGlobals());

  const input = {
    token: "t",
    hostSub: "123",
    code: "abc-defg-hij",
    startAt: new Date("2026-12-11T09:30:00.000Z"),
    endAt: END,
    now: SOON,
  };

  it("merges people across a call that dropped and restarted", async () => {
    const calls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        calls.push(url);
        const path = new URL(url).pathname;
        const body =
          path === "/v2/conferenceRecords"
            ? {
                conferenceRecords: [
                  { name: "conferenceRecords/a", startTime: "2026-12-11T09:31:00Z", endTime: "2026-12-11T09:40:00Z" },
                  { name: "conferenceRecords/b", startTime: "2026-12-11T09:42:00Z", endTime: "2026-12-11T10:05:00Z" },
                ],
              }
            : path.endsWith("/a/participants")
              ? {
                  participants: [
                    { name: "x", earliestStartTime: "2026-12-11T09:31:00Z", latestEndTime: "2026-12-11T09:40:00Z", signedinUser: { user: "users/123", displayName: "Host" } },
                  ],
                }
              : {
                  participants: [
                    { name: "y", earliestStartTime: "2026-12-11T09:42:00Z", latestEndTime: "2026-12-11T10:05:00Z", signedinUser: { user: "users/123", displayName: "Host" } },
                    { name: "z", earliestStartTime: "2026-12-11T09:43:00Z", latestEndTime: "2026-12-11T10:05:00Z", anonymousUser: { displayName: "Kofi" } },
                  ],
                };
        return new Response(JSON.stringify(body), { status: 200 });
      }),
    );
    const reading = await readMeet(input);
    expect(reading.record).toBe("found");
    if (reading.record !== "found") return;
    expect(reading.participants).toHaveLength(2);
    expect(reading.participants[0]).toMatchObject({ role: "host", firstJoin: "2026-12-11T09:31:00Z", lastLeave: "2026-12-11T10:05:00Z" });
    expect(reading.startedAt).toBe("2026-12-11T09:31:00Z");
    expect(reading.endedAt).toBe("2026-12-11T10:05:00Z");
    expect(new URL(calls[0]!).searchParams.get("filter")).toContain('space.meeting_code = "abc-defg-hij"');
  });

  it("reports no record, and a refused permission as permanent", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({}), { status: 200 })));
    expect(await readMeet(input)).toEqual({ record: "missing" });
    vi.stubGlobal("fetch", vi.fn(async () => new Response("denied", { status: 403 })));
    expect(await readMeet(input)).toMatchObject({ record: "unreadable", permanent: true });
    vi.stubGlobal("fetch", vi.fn(async () => new Response("busy", { status: 503 })));
    expect(await readMeet(input)).toMatchObject({ record: "unreadable", permanent: false });
  });
});
