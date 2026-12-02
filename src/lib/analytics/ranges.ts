import { shiftDate, shiftMonth, todayKey } from "@/lib/booking";

export const RANGE_PRESETS = ["today", "yesterday", "7d", "30d", "90d", "month", "last-month", "12m", "custom"] as const;
export type RangePreset = (typeof RANGE_PRESETS)[number];

export const RANGE_LABELS: Record<RangePreset, string> = {
  today: "Today",
  yesterday: "Yesterday",
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  "90d": "Last 90 days",
  month: "This month",
  "last-month": "Last month",
  "12m": "Last 12 months",
  custom: "Custom range",
};

/** The property's reporting zone (seeded as Europe/London). The report echoes the real one. */
export const DEFAULT_REPORT_TZ = "Europe/London";
const MAX_SPAN_DAYS = 366;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

export type DateRange = { from: string; to: string };

/** Inclusive local dates. "Last 7 days" includes today, as most analytics tools do. */
export function resolveRange(preset: RangePreset, today: string, custom?: Partial<DateRange>): DateRange {
  switch (preset) {
    case "today":
      return { from: today, to: today };
    case "yesterday": {
      const day = shiftDate(today, -1);
      return { from: day, to: day };
    }
    case "7d":
      return { from: shiftDate(today, -6), to: today };
    case "30d":
      return { from: shiftDate(today, -29), to: today };
    case "90d":
      return { from: shiftDate(today, -89), to: today };
    case "month":
      return { from: `${today.slice(0, 7)}-01`, to: today };
    case "last-month": {
      const start = `${shiftMonth(today.slice(0, 7), -1)}-01`;
      return { from: start, to: shiftDate(`${today.slice(0, 7)}-01`, -1) };
    }
    case "12m":
      return { from: shiftDate(today, -364), to: today };
    case "custom":
      return isValidCustom(custom, today) ? { from: custom.from, to: custom.to } : resolveRange("30d", today);
  }
}

function isValidCustom(range: Partial<DateRange> | undefined, today: string): range is DateRange {
  if (!range?.from || !range.to || !ISO.test(range.from) || !ISO.test(range.to)) return false;
  if (range.from > range.to || range.to > today) return false;
  return (Date.parse(range.to) - Date.parse(range.from)) / 86_400_000 < MAX_SPAN_DAYS;
}

export function todayIn(timezone: string = DEFAULT_REPORT_TZ): string {
  return todayKey(timezone);
}
