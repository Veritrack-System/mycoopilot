import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useSyncExternalStore } from "react";

import { EmptyState, LoadError } from "@/components/admin/kit/states";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { eventLabel } from "./timeline";
import { formatHostTime } from "./format";
import { bookingDetailQuery } from "./queries";
import { InviteBadge, StatusBadge } from "./status";

/** How many timeline entries the drawer previews; the full booking page has the rest. */
const RECENT_EVENTS = 3;

/**
 * A quick look at one booking without leaving the calendar. Actions that change the booking
 * (reschedule, cancel, outcome, notes) stay on the full booking page, one click away.
 */
export function BookingDrawer({ id, onOpenChange }: { id: string | null; onOpenChange: (open: boolean) => void }) {
  const side = useSyncExternalStore(subscribeNarrow, drawerSide, () => "right" as const);
  return (
    <Sheet open={id !== null} onOpenChange={onOpenChange}>
      <SheetContent
        side={side}
        className="gap-0 overflow-hidden p-0 data-[side=bottom]:max-h-[85vh] data-[side=right]:sm:max-w-md"
      >
        {id ? <DrawerBody id={id} /> : null}
      </SheetContent>
    </Sheet>
  );
}

function DrawerBody({ id }: { id: string }) {
  const query = useQuery(bookingDetailQuery(id));

  if (query.isPending) {
    return (
      <>
        <SheetHeader className="border-b border-border">
          <SheetTitle>Loading booking</SheetTitle>
          <SheetDescription className="sr-only">The booking details are loading.</SheetDescription>
          <Skeleton className="h-5 w-24" />
        </SheetHeader>
        <div className="flex flex-col gap-4 p-4" role="status" aria-label="Loading booking">
          <Skeleton className="h-10" />
          <Skeleton className="h-10" />
          <Skeleton className="h-24" />
        </div>
      </>
    );
  }

  if (query.isError) {
    const missing = query.error instanceof Error && /doesn't exist|not found/i.test(query.error.message);
    return (
      <>
        <SheetHeader className="border-b border-border">
          <SheetTitle>Booking</SheetTitle>
          <SheetDescription className="sr-only">This booking couldn't be shown.</SheetDescription>
        </SheetHeader>
        <div className="p-4">
          {missing ? (
            <EmptyState
              title="This booking doesn't exist"
              description="It may have been removed."
              action={
                <Button asChild size="sm" variant="outline">
                  <Link to="/admin/bookings" search={{ sort: "start_asc", page: 1 }}>Back to bookings</Link>
                </Button>
              }
            />
          ) : (
            <LoadError onRetry={() => void query.refetch()} retrying={query.isRefetching} />
          )}
        </div>
      </>
    );
  }

  const { booking, contact, hostTimezone, events, eventType } = query.data;
  const questions = new Map(eventType.intakeQuestions.map((question) => [question.id, question.label]));
  const answers = Object.entries(booking.answers).filter(([key]) => key !== "role" && key !== "team-size");
  const recent = events.slice(0, RECENT_EVENTS);

  return (
    <>
      <SheetHeader className="border-b border-border">
        <SheetTitle>{contact.name}</SheetTitle>
        <SheetDescription>{formatHostTime(booking.startAt, hostTimezone)}</SheetDescription>
        <div>
          <StatusBadge status={booking.status} />
        </div>
      </SheetHeader>

      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto p-4">
        <dl className="flex flex-col gap-3 text-sm">
          {booking.attendeeTimezone !== hostTimezone ? (
            <Fact label="Their time" value={formatHostTime(booking.startAt, booking.attendeeTimezone)} />
          ) : null}
          <div className="flex flex-col gap-1">
            <dt className="text-xs text-muted-foreground">Invite</dt>
            <dd>
              <InviteBadge response={booking.attendeeResponse} />
            </dd>
          </div>
          <Fact label="Reference" value={booking.reference} />
          <Fact label="Email" value={contact.emailNormalized} />
          <Fact label="Company" value={contact.company ?? "—"} />
          <Fact label="Role" value={contact.role ?? "—"} />
          <Fact label="Team size" value={contact.teamSize ?? "—"} />
        </dl>

        {answers.length > 0 ? (
          <>
            <Separator />
            <dl className="flex flex-col gap-3 text-sm">
              {answers.map(([key, value]) => (
                <Fact key={key} label={questions.get(key) ?? key} value={String(value)} />
              ))}
            </dl>
          </>
        ) : null}

        {recent.length > 0 ? (
          <>
            <Separator />
            <section className="flex flex-col gap-3" aria-labelledby="drawer-recent">
              <h3 id="drawer-recent" className="text-xs text-muted-foreground">
                Latest activity
              </h3>
              <ol className="flex flex-col gap-3 text-sm">
                {recent.map((event) => (
                  <li key={event.id} className="flex flex-col gap-0.5">
                    <span>{eventLabel(event)}</span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {formatHostTime(event.createdAt, hostTimezone)}
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          </>
        ) : null}
      </div>

      <SheetFooter className="flex-row border-t border-border">
        <Button asChild size="sm" className="flex-1">
          <Link to="/admin/bookings/$bookingId" params={{ bookingId: booking.id }}>
            Open full booking
          </Link>
        </Button>
        {booking.meetUrl ? (
          <Button asChild size="sm" variant="outline" className="flex-1">
            <a href={booking.meetUrl} target="_blank" rel="noopener noreferrer">
              Join Meet
            </a>
          </Button>
        ) : null}
      </SheetFooter>
    </>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="break-words">{value}</dd>
    </div>
  );
}

function subscribeNarrow(onChange: () => void) {
  const query = window.matchMedia("(max-width: 767px)");
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function drawerSide() {
  return window.matchMedia("(max-width: 767px)").matches ? "bottom" : "right";
}
