import { createFileRoute } from "@tanstack/react-router";

import { BookingFlow } from "@/components/site/booking/BookingFlow";
import { slotsQuery } from "@/components/site/booking/queries";
import { SiteHeader } from "@/components/site/SiteHeader";
import { isTimeZone } from "@/lib/booking";
import { canonicalLink, shareMeta } from "@/lib/seo";
import { BOOKING_HREF } from "@/lib/site";

const BOOK_DESCRIPTION = "Choose a time for a 30-minute discovery call with COOPilot.";

export const Route = createFileRoute("/book/")({
  validateSearch: (search: Record<string, unknown>) => {
    const date =
      typeof search["date"] === "string" && /^\d{4}-\d{2}-\d{2}$/.test(search["date"])
        ? search["date"]
        : undefined;
    const tz = typeof search["tz"] === "string" && isTimeZone(search["tz"]) ? search["tz"] : undefined;
    const error = typeof search["error"] === "string" ? search["error"].slice(0, 40) : undefined;
    return {
      ...(date ? { date } : {}),
      ...(tz ? { tz } : {}),
      ...(error ? { error } : {}),
    };
  },
  // Server render: wait for slots so the page (and the no-JavaScript form) is complete.
  // Client navigation: never block. The CTA's hover already started the request, and the
  // page shows its skeleton until the slots arrive.
  loader: async ({ context }) => {
    const formKey = crypto.randomUUID();
    if (typeof window === "undefined") {
      return { initial: await context.queryClient.fetchQuery(slotsQuery()), formKey };
    }
    void context.queryClient.prefetchQuery(slotsQuery());
    return { initial: null, formKey };
  },
  head: () => ({
    meta: [
      { title: "Book a discovery call | COOPilot" },
      { name: "description", content: BOOK_DESCRIPTION },
      ...shareMeta({
        path: BOOKING_HREF,
        title: "Book a discovery call with COOPilot",
        description: BOOK_DESCRIPTION,
      }),
    ],
    links: [canonicalLink(BOOKING_HREF)],
  }),
  component: BookPage,
});

function BookPage() {
  const { initial, formKey } = Route.useLoaderData();
  const search = Route.useSearch();
  return (
    <>
      <SiteHeader />
      <main id="main-content" className="cp-book">
        <div className="cp-container">
          <div className="cp-book__frame">
            <BookingFlow
              initial={initial}
              formKey={formKey}
              {...(search.date ? { initialDate: search.date } : {})}
              {...(search.tz ? { initialTimezone: search.tz } : {})}
              {...(search.error ? { returnedError: search.error } : {})}
            />
          </div>
        </div>
      </main>
    </>
  );
}
