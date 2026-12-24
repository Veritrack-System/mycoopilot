import type { AnalyticsExport } from "@/functions/analytics";
import { DEVICE_LABELS, SECTION_LABELS } from "../copy";
import { formatCount, formatPercent } from "../format";

/** Below this many visits, changes are early signals, and the report says so. */
export const SMALL_SAMPLE_VISITS = 30;
const MAX_TAKEAWAYS = 5;

export const WEEKDAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

/** Band 3 → "09:00–12:00". */
export function bandLabel(band: number): string {
  const hour = (value: number) => `${String(value).padStart(2, "0")}:00`;
  return `${hour(band * 3)}–${hour(band * 3 + 3)}`;
}

type Input = Pick<
  AnalyticsExport,
  "summary" | "previous" | "breakdowns" | "sections" | "funnel" | "visitTimes"
>;

const plural = (count: number, one: string, many = `${one}s`) =>
  `${formatCount(count)} ${count === 1 ? one : many}`;

/**
 * Up to five plain sentences for the report's first page, most important first. Each rule
 * speaks only when the figures behind it are big enough to mean something.
 */
export function buildTakeaways(data: Input, city: string): string[] {
  const { summary, previous } = data;
  if (summary.visits === 0) return ["No visits were recorded in this period."];
  const lines = [
    traffic(summary.visitors, previous.visitors),
    bookings(summary),
    topSource(data),
    peakTime(data.visitTimes, city),
    homeDropOff(data.sections),
    funnelDropOff(data.funnel),
    deviceBounce(data.breakdowns.device),
  ];
  return lines.filter((line): line is string => Boolean(line)).slice(0, MAX_TAKEAWAYS);
}

function traffic(visitors: number, before: number): string {
  if (before === 0) return `${plural(visitors, "visitor")} came by; the previous period had none.`;
  const change = (visitors - before) / before;
  if (Math.abs(change) < 0.05)
    return `Visitors held steady at ${formatCount(visitors)} (${formatCount(before)} the period before).`;
  return `Visitors ${change > 0 ? "rose" : "fell"} ${formatPercent(Math.abs(change))} to ${formatCount(visitors)}, from ${formatCount(before)} the period before.`;
}

function bookings(summary: Input["summary"]): string {
  if (summary.conversions > 0)
    return `${plural(summary.conversions, "discovery call")} booked from ${plural(summary.visits, "visit")}, a booking rate of ${formatPercent(summary.conversionRate)}.`;
  if (summary.ctaVisits > 0)
    return `${plural(summary.ctaVisits, "visit")} clicked “Book a discovery call”, but none went on to book.`;
  return "No discovery calls were booked from these visits.";
}

function topSource({ breakdowns, summary }: Input): string | null {
  const top = breakdowns.source[0];
  if (!top || summary.visits < 3) return null;
  const share = formatPercent(top.visits / summary.visits);
  const booked =
    top.conversions > 0
      ? ` and ${formatCount(top.conversions)} of ${plural(summary.conversions, "call")} booked`
      : "";
  return `${top.value} brought ${share} of visits${booked}.`;
}

function peakTime(grid: number[][], city: string): string | null {
  let best = { day: 0, band: 0, visits: 0 };
  grid.forEach((bands, day) =>
    bands.forEach((visits, band) => {
      if (visits > best.visits) best = { day, band, visits };
    }),
  );
  if (best.visits < 2) return null;
  return `Visits peak on ${WEEKDAYS[best.day]}s, ${bandLabel(best.band)} ${city} time (${plural(best.visits, "visit")}).`;
}

function homeDropOff(reach: Input["sections"]): string | null {
  if (reach.homeVisits < 5) return null;
  let worst: { from: string; to: string; fromShare: number; toShare: number; drop: number } | null =
    null;
  for (let index = 1; index < reach.sections.length; index++) {
    const before = reach.sections[index - 1]!;
    const after = reach.sections[index]!;
    const drop = before.share - after.share;
    if (!worst || drop > worst.drop)
      worst = {
        from: SECTION_LABELS[before.section],
        to: SECTION_LABELS[after.section],
        fromShare: before.share,
        toShare: after.share,
        drop,
      };
  }
  if (!worst || worst.drop < 0.1) return null;
  return `The home page loses the most people after “${worst.from}”: ${formatPercent(worst.fromShare)} of home visits saw it, ${formatPercent(worst.toShare)} reached “${worst.to}”.`;
}

function funnelDropOff(funnel: Input["funnel"]): string | null {
  let worst: { from: string; to: string; kept: number } | null = null;
  for (let index = 1; index < funnel.steps.length; index++) {
    const before = funnel.steps[index - 1]!;
    const step = funnel.steps[index]!;
    if (before.visits < 3) continue;
    if (!worst || step.shareOfPrevious < worst.kept)
      worst = { from: before.label, to: step.label, kept: step.shareOfPrevious };
  }
  if (!worst || worst.kept >= 0.8) return null;
  return `In the booking steps, the biggest drop is from “${worst.from}” to “${worst.to}”: ${formatPercent(worst.kept)} carried on.`;
}

function deviceBounce(devices: Input["breakdowns"]["device"]): string | null {
  const mobile = devices.find((row) => row.value === "mobile");
  const desktop = devices.find((row) => row.value === "desktop");
  if (!mobile || !desktop || mobile.visits < 5 || desktop.visits < 5) return null;
  if (Math.abs(mobile.bounceRate - desktop.bounceRate) < 0.15) return null;
  return `${DEVICE_LABELS["mobile"]} visits bounce at ${formatPercent(mobile.bounceRate)}, against ${formatPercent(desktop.bounceRate)} on desktop.`;
}
