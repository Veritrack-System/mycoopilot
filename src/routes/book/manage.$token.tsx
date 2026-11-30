import { createFileRoute, Link } from "@tanstack/react-router";

import { SiteHeader } from "@/components/site/SiteHeader";
import { loadManagePage } from "@/functions/book-page";
import { formatLongDate, formatSlotLabel, todayKey, zoneLabel } from "@/lib/booking";
import bookingCss from "@/styles/booking.css?url";

const OUTCOMES: Record<string, { title: string; lead?: string }> = {
  pending_sync: {
    title: "Request received.",
    lead: "The calendar invitation is still being created.",
  },
  confirmed: {
    title: "You're booked.",
    lead: "A calendar invitation is on its way.",
  },
  reschedule_sync: {
    title: "Saving the new time.",
    lead: "The calendar invitation will update shortly.",
  },
  needs_review: {
    title: "Under review.",
    lead: "This request needs a quick look before it can be confirmed.",
  },
  failed: {
    title: "This time could not be confirmed.",
    lead: "Choose another time.",
  },
  cancelled: {
    title: "This call was cancelled.",
    lead: "The time has been released.",
  },
  completed: {
    title: "This call has taken place.",
  },
  no_show: {
    title: "This call was marked as a no-show.",
  },
};

const JOINABLE = new Set(["pending_sync", "confirmed", "reschedule_sync"]);

export const Route = createFileRoute("/book/manage/$token")({
  loader: ({ params }) => loadManagePage({ data: { token: params.token } }),
  head: () => ({
    meta: [
      { title: "Your discovery call | COOPilot" },
      { name: "robots", content: "noindex" },
    ],
    links: [{ rel: "stylesheet", href: bookingCss }],
  }),
  component: ManagePage,
});

function ManagePage() {
  const data = Route.useLoaderData();
  return (
    <>
      <SiteHeader />
      <main id="main-content" className="cp-book">
        <div className="cp-container">
          <div className="cp-book__frame">
            {data.booking ? (
              <BookingOutcome booking={data.booking} />
            ) : (
              <MissingLink unavailable={data.unavailable} />
            )}
          </div>
        </div>
      </main>
    </>
  );
}

function BookingOutcome({
  booking,
}: {
  booking: NonNullable<Extract<Awaited<ReturnType<typeof loadManagePage>>, { unavailable: false }>["booking"]>;
}) {
  const outcome = OUTCOMES[booking.status] ?? { title: "Request received." };
  const minutes = Math.round((Date.parse(booking.end) - Date.parse(booking.start)) / 60_000);
  const meet = JOINABLE.has(booking.status) ? meetHref(booking.meetUrl) : null;
  return (
    <>
      <header className="cp-book__intro">
        <p className="cp-book__eyebrow">Discovery call</p>
        <h1>{outcome.title}</h1>
        {outcome.lead ? <p className="cp-book__lead">{outcome.lead}</p> : null}
      </header>
      <div className="cp-book__confirm">
        <div className="cp-book__appointment">
          <p className="cp-book__appointment-date">
            {formatLongDate(todayKey(booking.timezone, new Date(booking.start)))}
          </p>
          <p>
            {formatSlotLabel(booking.start, booking.timezone)}–{formatSlotLabel(booking.end, booking.timezone)}
          </p>
          <p>
            {Number.isFinite(minutes) && minutes > 0 ? `${minutes} minutes` : "Discovery call"}
            <span aria-hidden="true"> · </span>
            {zoneLabel(booking.timezone)}
          </p>
          <p className="cp-book__reference">{booking.reference}</p>
        </div>
        {meet ? (
          <a className="cp-btn cp-btn--on-light cp-book__confirm-action" href={meet}>
            Join with Google Meet
          </a>
        ) : null}
        {booking.status === "failed" ? (
          <Link
            to="/book"
            activeOptions={{ exact: true }}
            className="cp-btn cp-btn--on-light cp-book__confirm-action"
          >
            Choose another time
          </Link>
        ) : null}
      </div>
    </>
  );
}

function MissingLink({ unavailable }: { unavailable: boolean }) {
  return (
    <>
      <header className="cp-book__intro">
        <p className="cp-book__eyebrow">Discovery call</p>
        <h1>{unavailable ? "Booking is temporarily unavailable." : "This link is not valid."}</h1>
        <p className="cp-book__lead">
          {unavailable ? "Try again in a few minutes." : "It may have expired. You can choose a new time."}
        </p>
      </header>
      {unavailable ? null : (
        <div className="cp-book__confirm">
          <Link
            to="/book"
            activeOptions={{ exact: true }}
            className="cp-btn cp-btn--on-light cp-book__confirm-action"
          >
            Book a discovery call
          </Link>
        </div>
      )}
    </>
  );
}

function meetHref(url: string | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || parsed.hostname !== "meet.google.com") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}
