/**
 * The analytics event catalogue (architecture review §13.1). The ingest endpoint drops
 * anything not listed here, so adding an event means adding it here first.
 * Shared by the browser collector (types only) and the server (validation).
 */

export const SECTIONS = [
  "hero",
  "problem",
  "outcomes",
  "ways-to-work",
  "proof",
  "founder",
  "faq",
  "final-cta",
] as const;
export type Section = (typeof SECTIONS)[number];

export const CTA_PLACEMENTS = [
  "header",
  "header-mobile",
  "hero",
  "ways-to-work",
  "final-cta",
  "other",
] as const;
export type CtaPlacement = (typeof CTA_PLACEMENTS)[number];

/** Props each browser event may carry. `null` = no props. */
export type BrowserEvents = {
  pageview: null;
  section_viewed: { section: Section };
  engagement: { ms: number; depth: number };
  discovery_call_clicked: { placement: CtaPlacement };
  booking_opened: { mode: "page" | "dialog" };
  booking_date_selected: null;
  booking_slot_selected: null;
  booking_form_started: null;
  booking_submitted: null;
  faq_expanded: { index: number };
  case_study_expanded: { index: number };
  outbound_clicked: { host: string };
};
export type BrowserEventName = keyof BrowserEvents;

/** Written by the server only. The ingest endpoint refuses them from browsers. */
export const SERVER_EVENTS = ["booking_confirmed"] as const;

/** Events that make a visit "engaged" on their own (§13.4). */
export const INTERACTION_EVENTS = [
  "discovery_call_clicked",
  "booking_opened",
  "booking_date_selected",
  "booking_slot_selected",
  "booking_form_started",
  "booking_submitted",
  "faq_expanded",
  "case_study_expanded",
  "outbound_clicked",
] as const;

/** Booking funnel, in order. A visit counts at every step up to the furthest it reached. */
export const FUNNEL_STEPS = [
  { event: "booking_opened", label: "Opened the booking page" },
  { event: "booking_slot_selected", label: "Picked a time" },
  { event: "booking_form_started", label: "Started the form" },
  { event: "booking_submitted", label: "Submitted" },
  { event: "booking_confirmed", label: "Booked" },
] as const;

/** Longest engagement slice one event may report (30 min). */
export const MAX_ENGAGEMENT_MS = 1_800_000;
