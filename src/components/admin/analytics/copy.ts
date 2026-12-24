import type { Section } from "@/lib/analytics/events";
import type { Dimension } from "@/lib/analytics/report-input";

export const METRIC_HELP = {
  visitors:
    "Unique visitors each day, added up. Someone who visits on two days counts twice, because the site never stores an id that lasts longer than a day.",
  visits: "A visit ends after 30 minutes without activity, or at midnight UTC.",
  bounceRate: "Visits with no click or booking step, under 10 seconds of attention and fewer than 2 sections seen.",
  engaged: "Median time a visitor was actively on the page (tab visible and in use).",
  conversions: "Discovery calls booked and confirmed from these visits.",
  conversionRate: "Share of visits that ended in a confirmed call.",
} as const;

export const SECTION_LABELS: Record<Section, string> = {
  hero: "Hero",
  problem: "The problem",
  outcomes: "What we fix",
  "ways-to-work": "Ways to work",
  proof: "Proof",
  founder: "Founder",
  faq: "FAQ",
  "final-cta": "Closing call to action",
};

export const PLACEMENT_LABELS: Record<string, string> = {
  header: "Header",
  "header-mobile": "Mobile menu",
  hero: "Hero",
  "ways-to-work": "Ways to work",
  "final-cta": "Closing section",
  other: "Other",
};

export const DEVICE_LABELS: Record<string, string> = {
  desktop: "Desktop",
  mobile: "Mobile",
  tablet: "Tablet",
  unknown: "Unknown",
};

export const DIMENSION_LABELS: Record<Dimension, string> = {
  source: "Source",
  channel: "Channel",
  campaign: "Campaign",
  landing_page: "Landing page",
  country: "Country",
  region: "Region",
  city: "City",
  device: "Device",
  browser: "Browser",
  os: "System",
};
