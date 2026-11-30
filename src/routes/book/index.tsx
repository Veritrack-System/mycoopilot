import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";

import { BookingSchedule } from "@/components/site/BookingSchedule";
import { SiteHeader } from "@/components/site/SiteHeader";
import { loadBookPage } from "@/functions/book-page";
import { BOOKING_TIMEZONES } from "@/lib/booking";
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
  // Date is chosen from the days already loaded. Only a time-zone change asks the server again.
  staleTime: 60_000,
  loaderDeps: ({ search }) => ({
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
  const [step, setStep] = useState<1 | 2>(1);
  const error = search.error ? (ERRORS[search.error] ?? ERRORS["unavailable"]) : undefined;
  const selected =
    data.ok && search.date && data.days.some((day) => day.date === search.date)
      ? search.date
      : data.ok
        ? data.selected
        : "";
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
          <div className="cp-book__frame">
          <div className="cp-book__intro">
            <p className="cp-book__eyebrow">Discovery call</p>
            <h1>{step === 2 ? "Your details." : "Choose a time."}</h1>
            <p className="cp-book__lead">
              {data.ok
                ? step === 1
                  ? `${data.event.durationMin} minutes. Times are shown in your time zone.`
                  : "Tell us a little about the business."
                : data.message}
            </p>
            <ol className="cp-book__steps" aria-label="Booking progress">
              <li aria-current={step === 1 ? "step" : undefined} data-state={step === 2 ? "complete" : undefined}>
                <span className="cp-book__step-index">01</span>
                Time
              </li>
              <li className="cp-book__step-rule" aria-hidden="true" data-state={step === 2 ? "complete" : undefined}>
                —
              </li>
              <li aria-current={step === 2 ? "step" : undefined}>
                <span className="cp-book__step-index">02</span>
                Details
              </li>
            </ol>
            {error ? <p className="cp-book__error">{error}</p> : null}
          </div>
          {data.ok ? (
            <BookingSchedule
              event={{ slug: data.event.slug, durationMin: data.event.durationMin }}
              timezone={data.timezone}
              verified={data.verified}
              days={data.days}
              zones={zones}
              selected={selected}
              idempotencyKey={data.idempotencyKey}
              step={step}
              onStep={setStep}
            />
          ) : null}
          </div>
        </div>
      </main>
    </>
  );
}
