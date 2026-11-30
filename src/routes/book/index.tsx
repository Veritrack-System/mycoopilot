import { createFileRoute } from "@tanstack/react-router";

import { SiteHeader } from "@/components/site/SiteHeader";
import { loadBookPage } from "@/functions/book-page";
import { BOOKING_TIMEZONES, TEAM_SIZES, formatDay } from "@/lib/booking";
import { SITE_URL } from "@/lib/site";
import bookingCss from "@/styles/booking.css?url";

const ERRORS: Record<string, string> = {
  taken: "That time was just taken. Choose another one.",
  invalid: "Check the form and try again.",
  rate: "Too many booking attempts. Try again in an hour.",
  unavailable: "Booking is temporarily unavailable.",
};

export const Route = createFileRoute("/book/")({
  validateSearch: (search: Record<string, unknown>) => {
    const date =
      typeof search["date"] === "string" && /^\d{4}-\d{2}-\d{2}$/.test(search["date"])
        ? search["date"]
        : undefined;
    const tz = typeof search["tz"] === "string" && search["tz"].length > 0 ? search["tz"] : undefined;
    const error = typeof search["error"] === "string" ? search["error"] : undefined;
    return {
      ...(date ? { date } : {}),
      ...(tz ? { tz } : {}),
      ...(error ? { error } : {}),
    };
  },
  loaderDeps: ({ search }) => ({
    ...(search.date ? { date: search.date } : {}),
    ...(search.tz ? { tz: search.tz } : {}),
  }),
  loader: ({ deps }) => loadBookPage({ data: deps }),
  head: () => ({
    meta: [
      { title: "Book a discovery call | COOPilot" },
      {
        name: "description",
        content: "Choose a time for a 30-minute discovery call with COOPilot.",
      },
      { property: "og:title", content: "Book a discovery call" },
      { property: "og:url", content: `${SITE_URL}/book` },
    ],
    links: [{ rel: "stylesheet", href: bookingCss }],
  }),
  component: BookPage,
});

function BookPage() {
  const data = Route.useLoaderData();
  const search = Route.useSearch();
  const error = search.error ? (ERRORS[search.error] ?? ERRORS["unavailable"]) : undefined;
  const zones = data.ok
    ? BOOKING_TIMEZONES.includes(data.timezone as (typeof BOOKING_TIMEZONES)[number])
      ? BOOKING_TIMEZONES
      : [data.timezone, ...BOOKING_TIMEZONES]
    : BOOKING_TIMEZONES;

  return (
    <>
      <SiteHeader />
      <main id="main-content" className="cp-book">
        <div className="cp-container">
          <div className="cp-book__intro">
            <p className="cp-book__eyebrow">Discovery call</p>
            <h1>{data.ok ? data.event.title : "Book a discovery call"}</h1>
            <p className="cp-book__lead">
              {data.ok
                ? `${data.event.durationMin} minutes. Choose a time that works, and tell us a little about the business.`
                : data.message}
            </p>
          </div>
          {error ? <p className="cp-book__error">{error}</p> : null}
          {data.ok ? <BookingForm data={data} zones={zones} /> : null}
        </div>
      </main>
    </>
  );
}

function BookingForm({
  data,
  zones,
}: {
  data: Extract<Awaited<ReturnType<typeof loadBookPage>>, { ok: true }>;
  zones: readonly string[];
}) {
  const selected = data.days.find((day) => day.date === data.selected);
  const slots = selected?.slots ?? [];

  return (
    <div className="cp-book__layout">
      <nav className="cp-book__days" aria-label="Dates">
        {data.days
          .filter((day) => day.slots.length > 0)
          .map((day) => (
            <a
              key={day.date}
              className="cp-book__day"
              href={`/book?date=${day.date}&tz=${encodeURIComponent(data.timezone)}`}
              aria-current={day.date === data.selected ? "date" : undefined}
            >
              {formatDay(day.date)}
            </a>
          ))}
      </nav>
      <section className="cp-book__panel">
        <form className="cp-book__zone" method="get" action="/book">
          {data.selected ? <input type="hidden" name="date" value={data.selected} /> : null}
          <label>
            Time zone
            <select name="tz" defaultValue={data.timezone}>
              {zones.map((zone) => (
                <option key={zone} value={zone}>
                  {zone}
                </option>
              ))}
            </select>
          </label>
          <button className="cp-btn cp-btn--on-light" type="submit">
            Update
          </button>
        </form>
        {data.verified ? (
          <p className="cp-book__note">Times are checked against the host calendar.</p>
        ) : (
          <p className="cp-book__note">
            These times follow published hours. The host calendar is not connected yet, so a time can
            still be declined.
          </p>
        )}
        {slots.length === 0 ? (
          <p className="cp-book__note">No open times in this range.</p>
        ) : (
          <form method="post" action="/api/booking">
            <input type="hidden" name="event" value={data.event.slug} />
            <input type="hidden" name="timezone" value={data.timezone} />
            <input type="hidden" name="date" value={data.selected} />
            <input type="hidden" name="idempotencyKey" value={data.idempotencyKey} />
            <fieldset className="cp-book__slots">
              <legend>Available times</legend>
              {slots.map((slot) => (
                <label key={slot.start} className="cp-book__slot">
                  <input type="radio" name="start" value={slot.start} required />
                  <span>{slot.label}</span>
                </label>
              ))}
            </fieldset>
            <div className="cp-book__fields">
              <label>
                Name
                <input name="name" type="text" autoComplete="name" required maxLength={120} />
              </label>
              <label>
                Work email
                <input name="email" type="email" autoComplete="email" required maxLength={200} />
              </label>
              <label>
                Company
                <input name="company" type="text" autoComplete="organization" required maxLength={160} />
              </label>
              <label>
                Role
                <input name="role" type="text" maxLength={120} />
              </label>
              <label>
                Team size
                <select name="teamSize" defaultValue="">
                  <option value="">Prefer not to say</option>
                  {TEAM_SIZES.map((size) => (
                    <option key={size} value={size}>
                      {size}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                What should we look at?
                <textarea name="prompt" required maxLength={1000} />
              </label>
              <label className="cp-book__check">
                <input type="checkbox" name="privacy" value="yes" required />
                <span>COOPilot can use these details to arrange this call.</span>
              </label>
              <button className="cp-btn cp-btn--on-light cp-btn--lg cp-book__submit" type="submit">
                Request this time
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
