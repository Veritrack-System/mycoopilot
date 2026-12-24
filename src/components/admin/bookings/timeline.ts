// Words for booking timeline entries, shared by the booking page and the calendar drawer.

export type BookingEventView = { type: string; toStatus: string | null; data: Record<string, unknown> | null };

const EVENT_LABELS: Record<string, string> = {
  created: "Created",
  confirmed: "Confirmed",
  failed: "Could not be confirmed",
  needs_review: "Needs review",
  cancelled: "Cancelled",
  rescheduled: "Moved",
  review_kept: "Kept after review",
  note: "Note",
  rsvp: "Invite answered",
};

export function eventLabel(event: BookingEventView) {
  if (event.type === "outcome") {
    const fromMeet = event.data?.["source"] === "meet";
    const corrected = typeof event.data?.["correctedFrom"] === "string";
    const outcome = event.toStatus === "no_show" ? "No-show" : "Completed";
    return fromMeet ? `${outcome} from the Meet record` : corrected ? `Changed to ${outcome}` : `Marked ${outcome}`;
  }
  if (event.type === "rsvp") {
    const response = event.data?.["response"];
    return response === "accepted"
      ? "Guest accepted the invite"
      : response === "declined"
        ? "Guest declined the invite"
        : "Guest said maybe";
  }
  return EVENT_LABELS[event.type] ?? event.type;
}
