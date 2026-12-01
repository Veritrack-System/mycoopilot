import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { type FormEvent, useEffect, useMemo, useState } from "react";

import { AppointmentFacts } from "@/components/site/booking/AppointmentFacts";
import { SlotPicker } from "@/components/site/booking/SlotPicker";
import { SLOTS_QUERY_ROOT, slotsQuery } from "@/components/site/booking/queries";
import { SiteHeader } from "@/components/site/SiteHeader";
import { loadManagePage } from "@/functions/book-page";
import {
  formatAppointmentWhen,
  formatNotice,
  groupStarts,
  todayKey,
  zoneLabel,
} from "@/lib/booking";

type Panel = "none" | "reschedule" | "cancel";

const MOVED = "Your call has moved. We've emailed you the new details and updated the calendar invitation.";

const ERRORS: Record<string, string> = {
  slot_taken: "That time was just taken. Choose another one.",
  day_full: "That day has just filled up. Choose another day.",
  inside_cutoff: "This call is too close to change online. Reply to your confirmation email and we'll sort it out.",
  not_found: "This link is no longer valid.",
  unavailable: "Something went wrong. Please try again.",
};

export const Route = createFileRoute("/book/manage/$token")({
  validateSearch: (search: Record<string, unknown>) => {
    const pick = (key: string) => (typeof search[key] === "string" ? (search[key] as string).slice(0, 40) : undefined);
    const action = pick("action");
    return {
      ...(pick("new") === "1" ? { new: "1" } : {}),
      ...(action === "reschedule" || action === "cancel" ? { action } : {}),
      ...(pick("done") ? { done: pick("done") } : {}),
      ...(pick("error") ? { error: pick("error") } : {}),
    } as { new?: string; action?: "reschedule" | "cancel"; done?: string; error?: string };
  },
  loader: ({ params }) => loadManagePage({ data: { token: params.token } }),
  head: () => ({
    meta: [
      { title: "Your discovery call | COOPilot" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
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
            {data.booking ? <ManageBooking booking={data.booking} /> : <MissingLink unavailable={data.unavailable} />}
          </div>
        </div>
      </main>
    </>
  );
}

type Booking = NonNullable<Awaited<ReturnType<typeof loadManagePage>>["booking"]>;

function heading(booking: Booking, justBooked: boolean): { title: string; lead: string } {
  switch (booking.status) {
    case "pending_sync":
      return {
        title: "Almost there.",
        lead: "We're adding the call to our calendar. This usually takes a few seconds.",
      };
    case "confirmed":
      return justBooked
        ? {
            title: "You're booked.",
            lead: "A confirmation email and a Google Calendar invitation are on their way.",
          }
        : { title: "Your discovery call.", lead: "Everything you need for the call is below." };
    case "reschedule_sync":
      return { title: "Saving your new time.", lead: "The calendar invitation will update in a moment." };
    case "needs_review":
      return {
        title: "We're checking this booking.",
        lead: "Something didn't line up with our calendar. We'll email you shortly to confirm.",
      };
    case "failed":
      return {
        title: "We couldn't confirm that time.",
        lead: "Sorry about that. The time wasn't booked, so please choose another one.",
      };
    case "cancelled":
      return { title: "This call is cancelled.", lead: "The time has been released. You're welcome to book again." };
    case "completed":
      return { title: "This call has taken place.", lead: "Thanks for talking with us." };
    default:
      return { title: "Your discovery call.", lead: "" };
  }
}

function ManageBooking({ booking }: { booking: Booking }) {
  const { token } = Route.useParams();
  const search = Route.useSearch();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [panel, setPanel] = useState<Panel>(() =>
    search.action === "reschedule" && booking.canReschedule
      ? "reschedule"
      : search.action === "cancel" && booking.canCancel
        ? "cancel"
        : "none",
  );
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(() => {
    if (search.error) return { tone: "error", text: ERRORS[search.error] ?? ERRORS["unavailable"] ?? "" };
    if (search.done === "reschedule") return { tone: "success", text: MOVED };
    return null;
  });
  const [pending, setPending] = useState(false);

  // While Google finishes, check back every few seconds (stops after about a minute).
  const waiting = booking.status === "pending_sync" || booking.status === "reschedule_sync";
  useEffect(() => {
    if (!waiting) return;
    let tries = 0;
    const timer = window.setInterval(() => {
      tries += 1;
      if (tries > 20) window.clearInterval(timer);
      void router.invalidate();
    }, 3000);
    return () => window.clearInterval(timer);
  }, [waiting, router]);

  const { title, lead } = heading(booking, search.new === "1");
  const minutes = Math.round((Date.parse(booking.end) - Date.parse(booking.start)) / 60_000);
  const meet = booking.status === "confirmed" || booking.status === "reschedule_sync" ? meetHref(booking.meetUrl) : null;
  const where = meet
    ? "Join details are in your calendar invitation."
    : "Web conferencing details provided upon confirmation.";
  const live = ["pending_sync", "confirmed", "reschedule_sync", "needs_review"].includes(booking.status);
  const upcoming = Date.parse(booking.start) > Date.now();
  const lockedOut = live && upcoming && !booking.canCancel;

  async function send(body: Record<string, unknown>): Promise<boolean> {
    setPending(true);
    setMessage(null);
    try {
      const response = await fetch("/api/booking/manage", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ token, ...body }),
      });
      if (response.ok) {
        void queryClient.invalidateQueries({ queryKey: SLOTS_QUERY_ROOT });
        await router.invalidate();
        return true;
      }
      const failure = (await response.json().catch(() => ({}))) as { reason?: string; code?: string; message?: string };
      setMessage({
        tone: "error",
        text: failure.message ?? ERRORS[failure.reason ?? failure.code ?? "unavailable"] ?? ERRORS["unavailable"] ?? "",
      });
      if (failure.reason === "slot_taken" || failure.reason === "day_full") {
        void queryClient.invalidateQueries({ queryKey: SLOTS_QUERY_ROOT });
      }
      return false;
    } catch {
      setMessage({ tone: "error", text: "We couldn't reach the booking service. Check your connection and try again." });
      return false;
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <header className="cp-book__intro">
        <p className="cp-book__eyebrow">Discovery call</p>
        <h1>{title}</h1>
        {lead ? <p className="cp-book__lead">{lead}</p> : null}
        {message ? (
          <p className={message.tone === "success" ? "cp-book__success" : "cp-book__error"} role="status">
            {message.text}
          </p>
        ) : null}
      </header>

      <div className="cp-book__confirm">
        <AppointmentFacts
          start={booking.start}
          end={booking.end}
          durationMin={minutes > 0 ? minutes : 30}
          timezone={booking.timezone}
          where={where}
        >
          <p className="cp-book__reference">Reference {booking.reference}</p>
        </AppointmentFacts>

        {panel === "none" ? (
          <div className="cp-book__actions">
            {meet ? (
              <a className="cp-btn cp-btn--on-light cp-book__confirm-action" href={meet} target="_blank" rel="noreferrer">
                Join the call
              </a>
            ) : null}
            {booking.status === "failed" || booking.status === "cancelled" ? (
              <Link to="/book" className="cp-btn cp-btn--on-light cp-book__confirm-action" preload="intent">
                {booking.status === "failed" ? "Choose another time" : "Book a new time"}
              </Link>
            ) : null}
            {booking.canReschedule || booking.canCancel ? (
              <div className="cp-book__links">
                {booking.canReschedule ? (
                  <button type="button" className="cp-book__back" onClick={() => setPanel("reschedule")}>
                    Reschedule
                  </button>
                ) : null}
                {booking.canCancel ? (
                  <button type="button" className="cp-book__back" onClick={() => setPanel("cancel")}>
                    Cancel call
                  </button>
                ) : null}
              </div>
            ) : null}
            {lockedOut ? (
              <p className="cp-book__note">
                Changes within {formatNotice(booking.cancelCutoffMin)} of the call can't be made online. Reply to your
                confirmation email and we'll help.
              </p>
            ) : null}
          </div>
        ) : null}

        {panel === "cancel" ? (
          <CancelPanel
            token={token}
            pending={pending}
            onKeep={() => setPanel("none")}
            onCancel={async (reason) => {
              if (await send({ action: "cancel", ...(reason ? { reason } : {}) })) setPanel("none");
            }}
          />
        ) : null}
      </div>

      {panel === "reschedule" ? (
        <ReschedulePanel
          token={token}
          booking={booking}
          pending={pending}
          onClose={() => setPanel("none")}
          onConfirm={async (start, timezone) => {
            if (await send({ action: "reschedule", start, timezone })) {
              setPanel("none");
              setMessage({ tone: "success", text: MOVED });
            }
          }}
        />
      ) : null}
    </>
  );
}

function CancelPanel({
  token,
  pending,
  onKeep,
  onCancel,
}: {
  token: string;
  pending: boolean;
  onKeep: () => void;
  onCancel: (reason: string) => void;
}) {
  return (
    <form
      className="cp-book__panel"
      method="post"
      action="/api/booking/manage"
      onSubmit={(event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        onCancel(String(new FormData(event.currentTarget).get("reason") ?? "").trim());
      }}
    >
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="action" value="cancel" />
      <h2 className="cp-book__panel-title">Cancel this call?</h2>
      <div className="cp-book__field">
        <label htmlFor="cancel-reason">
          Anything we should know? <span className="cp-book__optional">(optional)</span>
        </label>
        <textarea id="cancel-reason" name="reason" maxLength={500} rows={3} />
      </div>
      <div className="cp-book__panel-actions">
        <button type="submit" className="cp-btn cp-btn--on-light cp-book__danger" disabled={pending} aria-busy={pending}>
          {pending ? "Cancelling…" : "Cancel the call"}
        </button>
        <button type="button" className="cp-book__back" onClick={onKeep} disabled={pending}>
          Keep my call
        </button>
      </div>
    </form>
  );
}

function ReschedulePanel({
  token,
  booking,
  pending,
  onClose,
  onConfirm,
}: {
  token: string;
  booking: Booking;
  pending: boolean;
  onClose: () => void;
  onConfirm: (start: string, timezone: string) => void;
}) {
  const query = useQuery(slotsQuery(token));
  const result = query.data;
  const [timezone, setTimezone] = useState(booking.timezone);
  const [date, setDate] = useState("");
  const [start, setStart] = useState("");
  const days = useMemo(
    () =>
      result?.ok
        ? groupStarts(
            result.slots.starts.filter((value) => value !== booking.start),
            timezone,
          )
        : [],
    [result, timezone, booking.start],
  );
  const selectedDate = date && days.some((day) => day.date === date) ? date : (days[0]?.date ?? todayKey(timezone));
  const durationMin = result?.ok
    ? result.slots.event.durationMin
    : Math.max(1, Math.round((Date.parse(booking.end) - Date.parse(booking.start)) / 60_000));
  const status = !result ? (query.isError ? "error" : "loading") : result.ok ? "ready" : "error";

  return (
    <section className="cp-book__reschedule" aria-labelledby="reschedule-title">
      <h2 id="reschedule-title" className="cp-book__panel-title">
        Choose a new time
      </h2>
      <SlotPicker
        days={days}
        status={status}
        {...(result && !result.ok ? { message: result.message } : {})}
        onRetry={() => void query.refetch()}
        timezone={timezone}
        onTimezone={(zone) => {
          setTimezone(zone);
          if (start) setDate(todayKey(zone, new Date(start)));
        }}
        date={selectedDate}
        onDate={(next) => {
          setDate(next);
          setStart("");
        }}
        value={start}
        onChange={setStart}
        inputName="new-start"
        footer={
          <div className="cp-book__summary">
            <p>
              <strong>
                {start
                  ? formatAppointmentWhen(
                      start,
                      new Date(Date.parse(start) + durationMin * 60_000).toISOString(),
                      timezone,
                    )
                  : "Pick a new time"}
              </strong>
              <span>
                {start ? `${zoneLabel(timezone)} time` : "Your current time stays booked until you confirm."}
              </span>
            </p>
            <div className="cp-book__panel-actions">
              <button
                type="button"
                className="cp-btn cp-btn--on-light cp-book__continue"
                disabled={!start || pending}
                aria-busy={pending}
                onClick={() => onConfirm(start, timezone)}
              >
                {pending ? "Moving your call…" : "Move my call"}
              </button>
              <button type="button" className="cp-book__back" onClick={onClose} disabled={pending}>
                Keep the current time
              </button>
            </div>
          </div>
        }
      />
    </section>
  );
}

function MissingLink({ unavailable }: { unavailable: boolean }) {
  return (
    <>
      <header className="cp-book__intro">
        <p className="cp-book__eyebrow">Discovery call</p>
        <h1>{unavailable ? "This page didn't load." : "This link has expired."}</h1>
        <p className="cp-book__lead">
          {unavailable
            ? "Please try again in a few minutes."
            : "Booking links stop working a while after the call. You can choose a new time below."}
        </p>
      </header>
      {unavailable ? null : (
        <div className="cp-book__confirm">
          <Link to="/book" className="cp-btn cp-btn--on-light cp-book__confirm-action" preload="intent">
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
