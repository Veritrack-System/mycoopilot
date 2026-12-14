import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  CalendarClockIcon,
  CalendarIcon,
  CircleAlertIcon,
  CircleCheckIcon,
  MailIcon,
  StickyNoteIcon,
  UserXIcon,
  XIcon,
} from "lucide-react";
import { useMemo, useState, useSyncExternalStore, type ComponentType, type ReactNode } from "react";
import { toast } from "sonner";

import { BackLink } from "@/components/admin/BackLink";
import { ConfirmAction } from "@/components/admin/kit/ConfirmAction";
import { useStep } from "@/components/admin/kit/useStep";
import { EmptyState, LoadError } from "@/components/admin/kit/states";
import { Alert, AlertDescription, AlertTitle } from "@/components/reui/alert";
import { Badge } from "@/components/reui/badge";
import { Frame, FrameHeader, FramePanel, FrameTitle } from "@/components/reui/frame";
import {
  Timeline,
  TimelineContent,
  TimelineDate,
  TimelineHeader,
  TimelineIndicator,
  TimelineItem,
  TimelineSeparator,
  TimelineTitle,
} from "@/components/reui/timeline";
import { Button } from "@/components/ui/button";
import { Calendar, CalendarDayButton } from "@/components/ui/calendar";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Field, FieldLabel } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  addBookingNote,
  cancelBookingAdmin,
  checkMeetNow,
  rescheduleBookingAdmin,
  resolveNeedsReview,
  setBookingOutcome,
} from "@/functions/bookings";
import { dayKey, formatDay, zoneCity } from "@/lib/date-format";
import { formatHostClock, formatHostTime, hostDayKey } from "./format";
import { bookingDetailQuery, rescheduleSlotsQuery } from "./queries";
import { StatusBadge } from "./status";

type Outcome = "completed" | "no_show";

export function BookingDetail({ id }: { id: string }) {
  const query = useQuery(bookingDetailQuery(id));
  const queryClient = useQueryClient();
  const { busy, run } = useStep();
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

  function step(action: () => Promise<void>) {
    return run(async () => {
      await action();
      await queryClient.invalidateQueries({ queryKey: ["admin", "bookings"] });
    });
  }

  if (query.isPending) {
    return (
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-7 w-48" />
          <Skeleton className="h-5 w-24" />
        </div>
        <Skeleton className="h-24" />
        <Skeleton className="h-32" />
      </div>
    );
  }
  if (query.isError) {
    const missing = query.error instanceof Error && /doesn't exist|not found/i.test(query.error.message);
    if (missing) {
      return (
        <EmptyState
          title="This booking doesn't exist"
          description="It may have been removed, or the link is wrong."
          action={<BackLink to="/admin/bookings" />}
        />
      );
    }
    return (
      <LoadError onRetry={() => void query.refetch()} retrying={query.isRefetching} />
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
          {data.canSetOutcome
            ? (["completed", "no_show"] as const)
                .filter((outcome) => outcome !== booking.status)
                .map((outcome) => (
                  <Button
                    key={outcome}
                    type="button"
                    size="sm"
                    variant={outcome === "completed" && booking.status !== "no_show" ? "default" : "outline"}
                    disabled={busy}
                    onClick={() =>
                      void step(async () => {
                        await setBookingOutcome({ data: { id, outcome } });
                        toast.success(outcome === "completed" ? "Marked completed" : "Marked as a no-show");
                      })
                    }
                  >
                    {outcomeLabel(outcome, booking.status)}
                  </Button>
                ))
            : null}
        </div>
      </div>

      {data.reviewAfterCall ? (
        <Alert variant="warning">
          <AlertTitle>Did this call happen?</AlertTitle>
          <AlertDescription>
            {booking.attendance?.reason ?? "The Meet record didn't settle it."} Mark it Completed or No-show above.
          </AlertDescription>
        </Alert>
      ) : booking.status === "needs_review" ? (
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
          {data.ended || booking.attendance ? (
            <AttendanceFrame
              attendance={booking.attendance}
              status={booking.status}
              zone={data.hostTimezone}
              check={
                data.canCheckMeet ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      void step(async () => {
                        const result = await checkMeetNow({ data: { id } });
                        if (result.verdict === "waiting") toast.info(result.reason);
                        else if (result.automatic) toast.success(`Meet checked: ${result.reason}`);
                        else toast.success("Meet checked. The status didn't change because Meeting outcomes is off.");
                      })
                    }
                  >
                    Check Meet now
                  </Button>
                ) : null
              }
            />
          ) : null}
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
              {data.events.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nothing has happened on this booking yet.</p>
              ) : (
                <Timeline value={data.events.length} className="min-w-0">
                  {data.events.map((event, index) => {
                    const Icon = eventIcon(event);
                    const reason = event.data && typeof event.data["reason"] === "string" ? event.data["reason"] : null;
                    const noteText =
                      event.data && "note" in event.data && typeof event.data["note"] === "string"
                        ? event.data["note"]
                        : null;
                    return (
                      <TimelineItem
                        key={event.id}
                        step={index + 1}
                        className="group-data-[orientation=vertical]/timeline:ms-10"
                      >
                        <TimelineHeader className="flex min-w-0 flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-3">
                          <TimelineTitle className="min-w-0">{eventLabel(event)}</TimelineTitle>
                          <TimelineDate dateTime={event.createdAt} className="mb-0 sm:shrink-0 sm:text-right">
                            {formatHostTime(event.createdAt, data.hostTimezone)}
                          </TimelineDate>
                        </TimelineHeader>
                        <TimelineIndicator className="flex size-6 items-center justify-center border-none bg-primary/10 group-data-completed/timeline-item:bg-primary group-data-completed/timeline-item:text-primary-foreground">
                          <Icon aria-hidden="true" className="size-3.5" />
                        </TimelineIndicator>
                        <TimelineSeparator />
                        {reason || noteText ? (
                          <TimelineContent>
                            {reason ? <p>{reason}</p> : null}
                            {noteText ? <p>{noteText}</p> : null}
                          </TimelineContent>
                        ) : null}
                      </TimelineItem>
                    );
                  })}
                </Timeline>
              )}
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
              <div className="flex flex-col gap-1">
                <dt className="text-xs text-muted-foreground">Invite</dt>
                <dd>
                  <InviteBadge response={booking.attendeeResponse} />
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

      <ConfirmAction
        open={cancelOpen}
        onOpenChange={setCancelOpen}
        title="Cancel this booking?"
        description="The time is released. This can't be undone from here."
        confirmLabel="Cancel booking"
        destructive
        onConfirm={async () => {
          if (reason.trim().length < 1) {
            toast.error("Add a reason.");
            return false;
          }
          await cancelBookingAdmin({ data: { id, reason: reason.trim(), notifyAttendee: notify } });
          await queryClient.invalidateQueries({ queryKey: ["admin", "bookings"] });
          toast.success("Booking cancelled");
          return true;
        }}
      >
        <Field>
          <FieldLabel htmlFor="cancel-reason">Reason</FieldLabel>
          <Textarea id="cancel-reason" value={reason} maxLength={300} onChange={(event) => setReason(event.target.value)} />
        </Field>
        <Field orientation="horizontal">
          <Switch id="tell-attendee" checked={notify} onCheckedChange={setNotify} />
          <FieldLabel htmlFor="tell-attendee">Tell the attendee</FieldLabel>
        </Field>
      </ConfirmAction>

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
  const city = zoneCity(zone);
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
              formatWeekdayName: (date) => civilLabel(date).slice(0, 3),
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
              <LoadError description="Your availability is unchanged." onRetry={onRetry} />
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
  const from = dayKey(new Date(), timeZone);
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

function civilNoon(date: Date) {
  return new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), 12));
}

function civilLabel(date: Date) {
  return formatDay(civilNoon(date), "UTC");
}

function dayLabel(date: Date) {
  return formatDay(civilNoon(date), "UTC", { long: true });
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

function outcomeLabel(outcome: Outcome, status: string) {
  const correcting = status === "completed" || status === "no_show";
  if (outcome === "completed") return correcting ? "Change to Completed" : "Completed";
  return correcting ? "Change to No-show" : "No-show";
}

const INVITE = {
  accepted: { label: "Accepted", variant: "success-light" },
  tentative: { label: "Maybe", variant: "info-light" },
  declined: { label: "Declined", variant: "destructive-light" },
  needsAction: { label: "Not answered yet", variant: "outline" },
} as const;

function InviteBadge({ response }: { response: string | null }) {
  const known = response ? INVITE[response as keyof typeof INVITE] : undefined;
  if (!known) return <span className="text-muted-foreground">Not read yet</span>;
  return <Badge variant={known.variant}>{known.label}</Badge>;
}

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

type BookingEventView = { type: string; toStatus: string | null; data: Record<string, unknown> | null };

const EVENT_ICONS: Record<string, ComponentType<{ className?: string }>> = {
  confirmed: CircleCheckIcon,
  failed: XIcon,
  needs_review: CircleAlertIcon,
  cancelled: XIcon,
  rescheduled: CalendarClockIcon,
  review_kept: CircleCheckIcon,
  note: StickyNoteIcon,
  rsvp: MailIcon,
};

function eventIcon(event: BookingEventView) {
  if (event.type === "outcome") {
    return event.toStatus === "no_show" ? UserXIcon : CircleCheckIcon;
  }
  return EVENT_ICONS[event.type] ?? CalendarIcon;
}

function eventLabel(event: BookingEventView) {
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

type AttendanceView = {
  checkedAt: string;
  record: "found" | "missing" | "unreadable";
  startedAt: string | null;
  endedAt: string | null;
  participants: { name: string; role: "host" | "guest"; kind: string; firstJoin: string; lastLeave: string | null }[];
  verdict: "completed" | "no_show" | "needs_review" | "waiting";
  reason: string;
};

const VERDICT = {
  completed: { label: "Met", variant: "success-light" },
  no_show: { label: "Guest didn't join", variant: "warning-light" },
  needs_review: { label: "Needs review", variant: "warning-light" },
  waiting: { label: "Waiting for Meet", variant: "info-light" },
} as const;

function AttendanceFrame({
  attendance,
  status,
  zone,
  check,
}: {
  attendance: AttendanceView | null;
  status: string;
  zone: string;
  check: ReactNode;
}) {
  return (
    <Frame spacing="sm">
      <FrameHeader className="flex-row flex-wrap items-center justify-between gap-3">
        <FrameTitle>Attendance</FrameTitle>
        {attendance ? <Badge variant={VERDICT[attendance.verdict].variant}>{VERDICT[attendance.verdict].label}</Badge> : null}
      </FrameHeader>
      <FramePanel className="flex flex-col gap-4">
        {!attendance ? (
          <EmptyState
            title={status === "confirmed" ? "Not checked yet" : "Marked by hand"}
            description={
              status === "confirmed"
                ? "Check the Meet now, or turn on Meeting outcomes in Settings to have it checked for you."
                : "This call was closed without a Meet check. You can still check who joined."
            }
            action={
              check ?? (
                <Button variant="outline" size="sm" asChild>
                  <Link to="/admin/settings">Open Settings</Link>
                </Button>
              )
            }
          />
        ) : (
          <>
            <p className="text-sm text-muted-foreground">{attendance.reason}</p>
            {attendance.startedAt ? (
              <dl className="flex flex-wrap gap-6 text-sm">
                <Fact label="Meet opened" value={formatHostClock(attendance.startedAt, zone)} />
                <Fact label="Meet closed" value={attendance.endedAt ? formatHostClock(attendance.endedAt, zone) : "Still open"} />
                <Fact label="Length" value={attendance.endedAt ? minutesBetween(attendance.startedAt, attendance.endedAt) : "—"} />
              </dl>
            ) : null}
            {attendance.participants.length > 0 ? (
              <ul className="flex flex-col gap-2">
                {attendance.participants.map((person) => (
                  <li key={`${person.name}-${person.firstJoin}`} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="flex items-center gap-2">
                      {person.name}
                      <Badge variant="outline">{person.role === "host" ? "Host" : "Guest"}</Badge>
                    </span>
                    <span className="text-muted-foreground tabular-nums">
                      {formatHostClock(person.firstJoin, zone)}–{person.lastLeave ? formatHostClock(person.lastLeave, zone) : "still in"}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground">Last checked {formatHostTime(attendance.checkedAt, zone)}</p>
              {check}
            </div>
          </>
        )}
      </FramePanel>
    </Frame>
  );
}

function minutesBetween(from: string, to: string) {
  const minutes = Math.max(0, Math.round((new Date(to).getTime() - new Date(from).getTime()) / 60_000));
  return `${minutes} min`;
}
