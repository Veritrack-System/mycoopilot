import { createFileRoute, Link } from "@tanstack/react-router";

import { SiteHeader } from "@/components/site/SiteHeader";
import { loadManagePage } from "@/functions/book-page";
import { formatWhen } from "@/lib/booking";
import bookingCss from "@/styles/booking.css?url";

const STATUS: Record<string, string> = {
  pending_sync: "Request received. The calendar invitation is still being created.",
  confirmed: "Confirmed. A calendar invitation is on its way.",
  reschedule_sync: "The new time is being written to the calendar.",
  needs_review: "This request needs a quick review before it can be confirmed.",
  failed: "This request could not be confirmed. Choose another time.",
  cancelled: "This call has been cancelled.",
  completed: "This call has taken place.",
  no_show: "This call was marked as a no-show.",
};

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
          {data.booking ? (
            <BookingCard booking={data.booking} />
          ) : (
            <MissingLink unavailable={data.unavailable} />
          )}
        </div>
      </main>
    </>
  );
}

function BookingCard({
  booking,
}: {
  booking: NonNullable<Extract<Awaited<ReturnType<typeof loadManagePage>>, { unavailable: false }>["booking"]>;
}) {
  return (
    <article className="cp-book__card">
      <p className="cp-book__eyebrow">{booking.reference}</p>
      <h1>Discovery call</h1>
      <p className="cp-book__lead">{STATUS[booking.status] ?? "Request received."}</p>
      <dl className="cp-book__meta">
        <div>
          <dt>When</dt>
          <dd>{formatWhen(booking.start, booking.timezone)}</dd>
        </div>
        <div>
          <dt>Time zone</dt>
          <dd>{booking.timezone}</dd>
        </div>
        {booking.meetUrl ? (
          <div>
            <dt>Google Meet</dt>
            <dd>
              <a href={booking.meetUrl}>{booking.meetUrl}</a>
            </dd>
          </div>
        ) : null}
      </dl>
    </article>
  );
}

function MissingLink({ unavailable }: { unavailable: boolean }) {
  return (
    <article className="cp-book__card">
      <h1>{unavailable ? "Booking is temporarily unavailable" : "This link is not valid"}</h1>
      <p className="cp-book__lead">
        {unavailable
          ? "Try again in a few minutes."
          : "It may have expired. You can choose a new time."}
      </p>
      <p className="cp-book__note">
        <Link to="/book">Book a discovery call</Link>
      </p>
    </article>
  );
}
