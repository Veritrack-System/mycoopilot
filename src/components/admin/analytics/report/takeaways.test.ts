import { describe, expect, it } from "vitest";

import { bandLabel, buildTakeaways } from "./takeaways";

type Input = Parameters<typeof buildTakeaways>[0];

const summary = (over: Partial<Input["summary"]> = {}): Input["summary"] => ({
  visitors: 42,
  visits: 47,
  pageviews: 60,
  viewsPerVisit: 1.3,
  engagedVisits: 30,
  bounceRate: 0.36,
  medianEngagedMs: 22_000,
  avgEngagedMs: 30_000,
  avgScrollDepth: 40,
  ctaVisits: 6,
  conversions: 3,
  conversionRate: 3 / 47,
  ...over,
});

const row = (
  value: string,
  visits: number,
  over: Partial<Input["breakdowns"]["source"][number]> = {},
) => ({
  value,
  visitors: visits,
  visits,
  bounceRate: 0.3,
  conversions: 0,
  conversionRate: 0,
  ...over,
});

function input(over: Partial<Input> = {}): Input {
  const grid = Array.from({ length: 7 }, () => Array.from({ length: 8 }, () => 0));
  grid[1]![3] = 9; // Tuesday 09:00–12:00
  return {
    summary: summary(),
    previous: summary({ visitors: 30, visits: 33 }),
    breakdowns: {
      source: [row("Direct / none", 41, { conversions: 3 }), row("Facebook", 1)],
      device: [row("desktop", 30, { bounceRate: 0.3 }), row("mobile", 17, { bounceRate: 0.7 })],
    } as Input["breakdowns"],
    sections: {
      homeVisits: 40,
      sections: [
        { section: "hero", visits: 40, share: 1 },
        { section: "problem", visits: 36, share: 0.9 },
        { section: "outcomes", visits: 9, share: 0.225 },
        { section: "ways-to-work", visits: 8, share: 0.2 },
      ],
    } as Input["sections"],
    funnel: {
      visits: 47,
      ctaVisits: 6,
      placements: [],
      steps: [
        {
          event: "booking_opened",
          label: "Opened the booking page",
          visits: 10,
          shareOfFirst: 1,
          shareOfPrevious: 1,
        },
        {
          event: "booking_slot_selected",
          label: "Picked a time",
          visits: 4,
          shareOfFirst: 0.4,
          shareOfPrevious: 0.4,
        },
        {
          event: "booking_confirmed",
          label: "Booked",
          visits: 3,
          shareOfFirst: 0.3,
          shareOfPrevious: 0.75,
        },
      ],
    },
    visitTimes: grid,
    ...over,
  };
}

describe("buildTakeaways", () => {
  it("writes the five most useful sentences, most important first", () => {
    expect(buildTakeaways(input(), "London")).toEqual([
      "Visitors rose 40% to 42, from 30 the period before.",
      "3 discovery calls booked from 47 visits, a booking rate of 6.4%.",
      "Direct / none brought 87% of visits and 3 of 3 calls booked.",
      "Visits peak on Tuesdays, 09:00–12:00 London time (9 visits).",
      "The home page loses the most people after “The problem”: 90% of home visits saw it, 23% reached “What we fix”.",
    ]);
  });

  it("stays quiet where the numbers are too small to mean anything", () => {
    const quiet = input({
      summary: summary({ visitors: 2, visits: 2, conversions: 0, ctaVisits: 0, conversionRate: 0 }),
      previous: summary({ visitors: 0, visits: 0 }),
      breakdowns: { source: [row("Google", 2)], device: [row("mobile", 2)] } as Input["breakdowns"],
      sections: { homeVisits: 2, sections: [] } as Input["sections"],
      funnel: { visits: 2, ctaVisits: 0, placements: [], steps: [] },
      visitTimes: Array.from({ length: 7 }, () => Array.from({ length: 8 }, () => 0)),
    });
    expect(buildTakeaways(quiet, "London")).toEqual([
      "2 visitors came by; the previous period had none.",
      "No discovery calls were booked from these visits.",
    ]);
  });

  it("says so plainly when there were no visits", () => {
    expect(
      buildTakeaways(input({ summary: summary({ visits: 0, visitors: 0 }) }), "London"),
    ).toEqual(["No visits were recorded in this period."]);
  });

  it("names the funnel and device gaps when they make the cut", () => {
    const lines = buildTakeaways(
      input({ visitTimes: [], sections: { homeVisits: 0, sections: [] } as Input["sections"] }),
      "London",
    );
    expect(lines).toContain(
      "In the booking steps, the biggest drop is from “Opened the booking page” to “Picked a time”: 40% carried on.",
    );
    expect(lines).toContain("Mobile visits bounce at 70%, against 30% on desktop.");
  });

  it("labels three-hour bands", () => {
    expect(bandLabel(0)).toBe("00:00–03:00");
    expect(bandLabel(7)).toBe("21:00–24:00");
  });
});
