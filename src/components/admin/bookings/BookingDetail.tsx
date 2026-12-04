import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";

import { Alert, AlertDescription, AlertTitle } from "@/components/reui/alert";
import { Frame, FrameHeader, FramePanel, FrameTitle } from "@/components/reui/frame";
import { Timeline, TimelineContent, TimelineHeader, TimelineItem, TimelineTitle } from "@/components/reui/timeline";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Calendar, CalendarDayButton } from "@/components/ui/calendar";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Field, FieldLabel } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  addBookingNote,
  cancelBookingAdmin,
  rescheduleBookingAdmin,
  resolveNeedsReview,
  setBookingOutcome,
} from "@/functions/bookings";
import { BackLink } from "@/components/admin/BackLink";
import { formatHostClock, formatHostTime, hostDayKey } from "./format";
import { bookingDetailQuery, rescheduleSlotsQuery } from "./queries";
import { StatusBadge } from "./status";

export function BookingDetail({ id }: { id: string }) {
  const query = useQuery(bookingDetailQuery(id));
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [notify, setNotify] = useState(true);
  const [note, setNote] = useState("");
  const [day, setDay] = useState<Date | undefined>();
  const side = useSyncExternalStore(subscribeDrawer, drawerSide, () => "right" as const);
  const zone = query.data?.hostTimezone ?? "Europe/London";
  const range = moveOpen ? hostWindow(zone) : { from: "2000-01-01", to: "2000-01-01" };
  const slots = useQuery({ ...rescheduleSlotsQuery(id, range.from, range.to), enabled: moveOpen });

  async function step(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    try {
      await action();
      await queryClient.invalidateQueries({ queryKey: ["admin", "bookings"] });
    } catch (error) {
      toast.error(error instanceof Error && error.message ? error.message : "That didn't work. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (query.isPending) return <Skeleton className="h-64" />;
  if (query.isError) {
    const missing = query.error instanceof Error && /doesn't exist|not found/i.test(query.error.message);
    if (missing) {
      return (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>This booking doesn't exist</EmptyTitle>
            <EmptyDescription>It may have been removed, or the link is wrong.</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <BackLink to="/admin/bookings" />
          </EmptyContent>
        </Empty>
      );
    }
    return (
      <Alert variant="destructive">
        <AlertTitle>This booking didn't load</AlertTitle>
        <AlertDescription>Check your connection and try again.</AlertDescription>
        <Button type="button" size="sm" variant="outline" onClick={() => void query.refetch()}>
          Retry
        </Button>
      </Alert>
    );
  }

  const data = query.data;
  const booking = data.booking;
  const questions = new Map(data.eventType.intakeQuestions.map((question) => [question.id, question.label]));

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="text-xl font-semibold tracking-tight">{data.contact.name}</h1>
          <StatusBadge status={booking.status} />
        </div>
        <div className="flex flex-wrap gap-2">
          {data.canReschedule ? (
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setMoveOpen(true)}>
              Reschedule
            </Button>
          ) : null}
          {data.canCancel ? (
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setCancelOpen(true)}>
              Cancel
            </Button>
          ) : null}
          {data.canSetOutcome ? (
            <>
              <Button
                type="button"
                size="sm"
                disabled={busy}
                onClick={() =>
                  void step(async () => {
                    await setBookingOutcome({ data: { id, outcome: "completed" } });
                    toast.success("Marked completed");
                  })
                }
              >
                Completed
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() =>
                  void step(async () => {
                    await setBookingOutcome({ data: { id, outcome: "no_show" } });
                    toast.success("Marked as a no-show");
                  })
                }
              >
                No-show
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {booking.status === "needs_review" ? (
        <Alert variant="warning">
          <AlertTitle>This booking needs a decision</AlertTitle>
          <AlertDescription>Keep it if the calendar event is still there, or cancel it.</AlertDescription>
          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              disabled={busy}
              onClick={() =>
                void step(async () => {
                  await resolveNeedsReview({ data: { id, resolution: "keep" } });
                  toast.success("Booking kept");
                })
              }
            >
              Keep booking
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() =>
                void step(async () => {
                  await resolveNeedsReview({ data: { id, resolution: "cancel" } });
                  toast.success("Booking cancelled");
                })
              }
            >
              Cancel booking
            </Button>
          </div>
        </Alert>
      ) : null}

      <div className="flex flex-col gap-6 lg:flex-row">
        <div className="flex min-w-0 flex-1 flex-col gap-6">
          <Frame spacing="sm">
            <FrameHeader>
              <FrameTitle>Answers</FrameTitle>
            </FrameHeader>
            <FramePanel>
              {Object.keys(booking.answers).length === 0 ? (
                <p className="text-sm text-muted-foreground">No answers were collected.</p>
              ) : (
                <dl className="flex flex-col gap-3">
                  {Object.entries(booking.answers).map(([key, value]) => (
                    <div key={key} className="flex flex-col gap-0.5">
                      <dt className="text-xs text-muted-foreground">{questions.get(key) ?? key}</dt>
                      <dd className="text-sm">{String(value)}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </FramePanel>
          </Frame>
          <Frame spacing="sm">
            <FrameHeader>
              <FrameTitle>Timeline</FrameTitle>
            </FrameHeader>
            <FramePanel className="flex flex-col gap-4">
              <Field>
                <FieldLabel htmlFor="booking-note">Add note</FieldLabel>
                <Textarea
                  id="booking-note"
                  value={note}
                  maxLength={1000}
                  onChange={(event) => setNote(event.target.value)}
                />
              </Field>
              <Button
                type="button"
                size="sm"
                disabled={busy || note.trim().length < 1}
                onClick={() =>
                  void step(async () => {
                    await addBookingNote({ data: { id, note: note.trim() } });
                    setNote("");
                    toast.success("Note added");
                  })
                }
              >
                Add note
              </Button>
              <Timeline value={data.events.length}>
                {data.events.map((event, index) => (
                  <TimelineItem key={event.id} step={index + 1}>
                    <TimelineHeader>
                      <TimelineTitle>{event.type}</TimelineTitle>
                    </TimelineHeader>
                    <TimelineContent>
                      <p className="text-xs text-muted-foreground">{formatHostTime(event.createdAt, data.hostTimezone)}</p>
                      {event.data && "note" in event.data && typeof event.data["note"] === "string" ? (
                        <p className="text-sm">{event.data["note"]}</p>
                      ) : null}
                    </TimelineContent>
                  </TimelineItem>
                ))}
              </Timeline>
            </FramePanel>
          </Frame>
        </div>
        <Frame spacing="sm" className="lg:w-80">
          <FrameHeader>
            <FrameTitle>Call</FrameTitle>
          </FrameHeader>
          <FramePanel>
            <dl className="flex flex-col gap-3 text-sm">
              <div className="flex flex-col gap-0.5">
                <dt className="text-xs text-muted-foreground">Time</dt>
                <dd>{formatHostTime(booking.startAt, data.hostTimezone)}</dd>
                {booking.attendeeTimezone !== data.hostTimezone ? (
                  <dd className="text-muted-foreground">{formatHostTime(booking.startAt, booking.attendeeTimezone)}</dd>
                ) : null}
              </div>
              <div className="flex flex-col gap-0.5">
                <dt className="text-xs text-muted-foreground">Meet</dt>
                <dd>
                  {booking.meetUrl ? (
                    <a href={booking.meetUrl} target="_blank" rel="noopener noreferrer">
                      Join link
                    </a>
                  ) : (
                    "No link yet"
                  )}
                </dd>
              </div>
              <Fact label="Reference" value={booking.reference} />
              <Fact label="Email" value={data.contact.emailNormalized} />
              <Fact label="Company" value={data.contact.company ?? "—"} />
              <Fact label="Role" value={data.contact.role ?? "—"} />
              <Fact label="Team size" value={data.contact.teamSize ?? "—"} />
            </dl>
          </FramePanel>
        </Frame>
      </div>

      <AlertDialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel this booking?</AlertDialogTitle>
            <AlertDialogDescription>The time is released. This can't be undone from here.</AlertDialogDescription>
          </AlertDialogHeader>
          <Field>
            <FieldLabel htmlFor="cancel-reason">Reason</FieldLabel>
            <Textarea id="cancel-reason" value={reason} maxLength={300} onChange={(event) => setReason(event.target.value)} />
          </Field>
          <Field orientation="horizontal">
            <Switch id="tell-attendee" checked={notify} onCheckedChange={setNotify} />
            <FieldLabel htmlFor="tell-attendee">Tell the attendee</FieldLabel>
          </Field>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Keep it</AlertDialogCancel>
            <Button
              type="button"
              size="sm"
              disabled={busy || reason.trim().length < 1}
              onClick={() =>
                void step(async () => {
                  await cancelBookingAdmin({ data: { id, reason: reason.trim(), notifyAttendee: notify } });
                  setCancelOpen(false);
                  toast.success("Booking cancelled");
                })
              }
            >
              Cancel booking
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <RescheduleSheet
        open={moveOpen}
        side={side}
        busy={busy}
        zone={zone}
        currentStart={booking.startAt}
        day={day}
        onDay={setDay}
        slots={slots.data}
        pending={slots.isPending}
        failed={slots.isError}
        onRetry={() => void slots.refetch()}
        onOpenChange={setMoveOpen}
        onPick={(start) =>
          void step(async () => {
            await rescheduleBookingAdmin({ data: { id, start } });
            setMoveOpen(false);
            toast.success("Booking moved");
          })
        }
      />
    </div>
  );
}

function RescheduleSheet({
  open,
  side,
  busy,
  zone,
  currentStart,
  day,
  onDay,
  slots,
  pending,
  failed,
  onRetry,
  onOpenChange,
  onPick,
}: {
  open: boolean;
  side: "right" | "bottom";
  busy: boolean;
  zone: string;
  currentStart: string;
  day: Date | undefined;
  onDay: (day: Date | undefined) => void;
  slots: { hostTimezone: string; starts: string[] } | undefined;
  pending: boolean;
  failed: boolean;
  onRetry: () => void;
  onOpenChange: (open: boolean) => void;
  onPick: (start: string) => void;
}) {
  const city = zone.split("/").pop()?.replaceAll("_", " ") ?? zone;
  const byDay = useMemo(() => {
    const grouped = new Map<string, string[]>();
    for (const start of slots?.starts ?? []) {
      const key = hostDayKey(start, slots?.hostTimezone ?? zone);
      const list = grouped.get(key) ?? [];
      list.push(start);
      grouped.set(key, list);
    }
    return grouped;
  }, [slots, zone]);
  const today = dateFromKey(hostWindow(zone).from);
  const selectedKey = day ? toDayKey(day) : "";
  const times = selectedKey ? (byDay.get(selectedKey) ?? []) : [];
  const available = [...byDay.keys()].map(dateFromKey);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={side}
        className="gap-0 overflow-hidden p-0 data-[side=bottom]:max-h-[85vh] data-[side=right]:sm:max-w-xl"
      >
        <SheetHeader className="border-b border-border">
          <SheetTitle>Reschedule</SheetTitle>
          <SheetDescription>
            Open days follow your availability. Times are in {city}. Choosing a time moves this call.
          </SheetDescription>
        </SheetHeader>
        <div
          className={
            side === "right"
              ? "flex min-h-0 flex-1 gap-6 overflow-hidden p-4"
              : "flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4"
          }
        >
          <div className={side === "right" ? "flex w-72 shrink-0 flex-col gap-4" : "flex flex-col gap-4"}>
          <p className="text-sm">
            <span className="text-muted-foreground">Currently </span>
            {formatHostTime(currentStart, zone)}
          </p>
          <Calendar
            mode="single"
            weekStartsOn={1}
            showOutsideDays={false}
            today={today}
            selected={day}
            onSelect={onDay}
            className="!w-full bg-transparent p-0 [--cell-radius:9999px] [--cell-size:2.5rem]"
            classNames={{ today: "bg-transparent" }}
            formatters={{
              formatWeekdayName: (date) => date.toLocaleDateString("en-GB", { weekday: "short" }),
            }}
            modifiers={{ available }}
            modifiersClassNames={{ available: "bg-primary/10 text-primary" }}
            components={{
              DayButton: ({ modifiers, children, ...props }) => (
                <CalendarDayButton
                  modifiers={modifiers}
                  {...props}
                  className={
                    modifiers["selected"]
                      ? "rounded-full"
                      : modifiers["available"]
                        ? "rounded-full bg-primary/10 text-primary"
                        : "rounded-full"
                  }
                >
                  {children}
                  {modifiers["today"] ? (
                    <span
                      aria-hidden="true"
                      className={
                        modifiers["selected"]
                          ? "absolute bottom-1 size-1 rounded-full bg-primary-foreground"
                          : "absolute bottom-1 size-1 rounded-full bg-primary"
                      }
                    />
                  ) : null}
                </CalendarDayButton>
              ),
            }}
            {...(slots ? { disabled: (date: Date) => !byDay.has(toDayKey(date)) } : {})}
          />
          </div>
          <div className={side === "right" ? "flex min-h-0 min-w-0 flex-1 flex-col gap-2 overflow-y-auto" : "flex flex-col gap-2"}>
            <p className="text-sm font-medium">{day ? dayLabel(day) : "Choose a day"}</p>
            {pending ? <Skeleton className="h-24" /> : null}
            {failed ? (
              <Alert variant="destructive">
                <AlertTitle>Open times didn't load</AlertTitle>
                <AlertDescription>Your availability is unchanged.</AlertDescription>
                <Button type="button" size="sm" variant="outline" onClick={onRetry}>
                  Retry
                </Button>
              </Alert>
            ) : null}
            {slots && !day ? (
              <p className="text-sm text-muted-foreground">Highlighted days have an open time. Pick one.</p>
            ) : null}
            {slots && day && times.length === 0 ? (
              <p className="text-sm text-muted-foreground">No open times that day.</p>
            ) : null}
            {times.length > 0 ? (
              <div className="flex flex-col gap-2">
                {times.map((start) => (
                  <Button
                    key={start}
                    type="button"
                    variant="outline"
                    disabled={busy}
                    aria-label={`Move to ${formatHostTime(start, zone)}`}
                    onClick={() => onPick(start)}
                  >
                    {formatHostClock(start, zone)}
                  </Button>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function subscribeDrawer(onChange: () => void) {
  const query = window.matchMedia("(max-width: 767px)");
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function drawerSide() {
  return window.matchMedia("(max-width: 767px)").matches ? "bottom" : "right";
}

function hostWindow(timeZone: string) {
  const from = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  return { from, to: shiftDay(from, 60) };
}

function shiftDay(key: string, days: number) {
  const [year, month, day] = key.split("-").map(Number);
  const next = new Date(Date.UTC(year ?? 2026, (month ?? 1) - 1, (day ?? 1) + days));
  return next.toISOString().slice(0, 10);
}

function dateFromKey(key: string) {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year ?? 2026, (month ?? 1) - 1, day ?? 1);
}

function dayLabel(date: Date) {
  return new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long" }).format(date);
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function toDayKey(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}
