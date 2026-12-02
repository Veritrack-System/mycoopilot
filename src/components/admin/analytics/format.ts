const whole = new Intl.NumberFormat("en-GB");
const compact = new Intl.NumberFormat("en-GB", { notation: "compact", maximumFractionDigits: 1 });
const regionNames = new Intl.DisplayNames(["en-GB"], { type: "region" });
const dayLabel = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const timeLabel = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });

export const formatCount = (value: number) => (value >= 10_000 ? compact.format(value) : whole.format(value));

/** 0.0734 → "7.3%", 0.42 → "42%". */
export function formatPercent(ratio: number): string {
  const percent = ratio * 100;
  return `${percent > 0 && percent < 10 ? percent.toFixed(1) : Math.round(percent)}%`;
}

/** 84_000 → "1m 24s". */
export function formatDuration(ms: number): string {
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return rest ? `${minutes}m ${rest}s` : `${minutes}m`;
}

export function countryName(code: string): string {
  if (!/^[A-Z]{2}$/.test(code)) return code; // "Unknown"
  try {
    return regionNames.of(code) ?? code;
  } catch {
    return code;
  }
}

export function bucketLabel(bucket: string, interval: "day" | "hour"): string {
  return interval === "hour" ? bucket.slice(11, 16) : dayLabel.format(new Date(`${bucket}T00:00:00Z`));
}

export function rangeLabel(range: { from: string; to: string }): string {
  const from = dayLabel.format(new Date(`${range.from}T00:00:00Z`));
  const to = dayLabel.format(new Date(`${range.to}T00:00:00Z`));
  return range.from === range.to ? from : `${from} – ${to}`;
}

export const formatTime = (iso: string) => timeLabel.format(new Date(iso));

export type Trend = { label: string; tone: "good" | "bad" | "neutral"; direction: "up" | "down" | "flat" };

/**
 * Change vs the previous period. Counts compare relatively ("+12%"); rates compare in
 * percentage points ("+2.1 pts"). `higherIsBetter: false` flips the tone (bounce rate).
 */
export function trend(
  current: number,
  previous: number,
  options: { kind: "count" | "rate" | "duration"; higherIsBetter?: boolean },
): Trend | null {
  const higherIsBetter = options.higherIsBetter ?? true;
  if (options.kind === "rate") {
    const points = (current - previous) * 100;
    if (Math.abs(points) < 0.05) return { label: "0 pts", tone: "neutral", direction: "flat" };
    return {
      label: `${points > 0 ? "+" : "−"}${Math.abs(points).toFixed(1)} pts`,
      tone: points > 0 === higherIsBetter ? "good" : "bad",
      direction: points > 0 ? "up" : "down",
    };
  }
  if (previous === 0) return current === 0 ? null : { label: "New", tone: "neutral", direction: "up" };
  const change = (current - previous) / previous;
  if (Math.abs(change) < 0.005) return { label: "0%", tone: "neutral", direction: "flat" };
  return {
    label: `${change > 0 ? "+" : "−"}${formatPercent(Math.abs(change))}`,
    tone: change > 0 === higherIsBetter ? "good" : "bad",
    direction: change > 0 ? "up" : "down",
  };
}
