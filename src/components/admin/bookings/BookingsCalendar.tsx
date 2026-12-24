import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import { enGB } from "date-fns/locale";
import { useState, useSyncExternalStore } from "react";
import { toast } from "sonner";

import { LoadError } from "@/components/admin/kit/states";
import {
  EventCalendar,
  type EventCalendarRenderEventProps,
} from "@/components/reui/event-calendar/event-calendar";
import { EventCalendarContent } from "@/components/reui/event-calendar/event-calendar-content";
import { EventCalendarNav, EventCalendarToolbar } from "@/components/reui/event-calendar/event-calendar-nav";
import type {
  CalendarEvent,
  CalendarView,
  EventCalendarOccurrence,
} from "@/components/reui/event-calendar/event-calendar-types";
import { Frame, FramePanel } from "@/components/reui/frame";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { dayKey } from "@/lib/date-format";
import { BookingDrawer } from "./BookingDrawer";
import { bookingCalendarQuery } from "./queries";
import type { BookingsSearch } from "./search";
import type { BookingStatus } from "./status";

type CallData = {
  status: BookingStatus;
  name: string;
  company: string | null;
  role: string | null;
  teamSize: string | null;
};

/**
 * One colour per status, from the admin's semantic tokens so light and dark both work and
 * the calendar reads the same as the status badges. Confirmed calls carry the brand violet.
 */
const STATUS_COLOR: Record<BookingStatus, { label: string; color: string }> = {
  confirmed: { label: "Confirmed", color: "var(--color-primary)" },
  pending_sync: { label: "Syncing", color: "var(--color-info)" },
  reschedule_sync: { label: "Syncing", color: "var(--color-info)" },
  needs_review: { label: "Needs review", color: "var(--color-warning)" },
  no_show: { label: "No-show", color: "var(--color-warning)" },
  failed: { label: "Failed", color: "var(--color-destructive)" },
  completed: { label: "Completed", color: "var(--color-muted-foreground)" },
  cancelled: { label: "Cancelled", color: "var(--color-muted-foreground)" },
};

const LEGEND: { label: string; color: string }[] = [
  { label: "Confirmed", color: STATUS_COLOR.confirmed.color },
  { label: "Syncing", color: STATUS_COLOR.pending_sync.color },
  { label: "Needs review or no-show", color: STATUS_COLOR.needs_review.color },
  { label: "Completed or cancelled", color: STATUS_COLOR.completed.color },
  { label: "Failed", color: STATUS_COLOR.failed.color },
];

const VIEWS: CalendarView[] = ["month", "week", "day", "agenda"];
/** UK style, matching the rest of the admin: 24-hour clock, day before month. */
const UK_FORMATS = {
  formats: {
    dayTitle: "EEEE d MMMM yyyy",
    agendaDayHeader: "EEEE d MMMM",
    moreDayHeader: "EEEE d MMMM",
    timeGutter: "HH:mm",
    timeGutterMinute: "HH:mm",
    eventTime: "HH:mm",
  },
  labels: { timeRange: (from: string, to: string) => `${from}–${to}` },
  functions: { formatTitle: ukTitle },
};

/** "December 2026", "Thursday 24 December 2026", or a short range like "21–27 Dec 2026". */
function ukTitle(view: CalendarView, { date, activeRange }: { date: Date; activeRange: { start: Date; end: Date } }) {
  if (view === "month") return format(date, "MMMM yyyy", { locale: enGB });
  if (view === "day" || view === "resource") return format(date, "EEEE d MMMM yyyy", { locale: enGB });
  const first = activeRange.start;
  // The range end is exclusive.
  const last = new Date(activeRange.end.getTime() - 1);
  if (first.getFullYear() !== last.getFullYear()) {
    return `${format(first, "d MMM yyyy", { locale: enGB })} – ${format(last, "d MMM yyyy", { locale: enGB })}`;
  }
  if (first.getMonth() !== last.getMonth()) {
    return `${format(first, "d MMM", { locale: enGB })} – ${format(last, "d MMM yyyy", { locale: enGB })}`;
  }
  return `${format(first, "d", { locale: enGB })}–${format(last, "d MMM yyyy", { locale: enGB })}`;
}
const READ_ONLY = { drag: false, resize: false, selectSlot: false };
const FALLBACK_ZONE = "Europe/London";

export default function BookingsCalendar({
  search,
  onClearFilters,
  onPeriodChange,
}: {
  search: BookingsSearch;
  onClearFilters: () => void;
  /** The month, week or day on screen (host-zone days), so exports can match it. */
  onPeriodChange?: (period: { from: string; to: string }) => void;
}) {
  const mounted = useSyncExternalStore(subscribeNothing, () => true, () => false);
  const [range, setRange] = useState<{ from: string; to: string } | null>(null);
  const [showCancelled, setShowCancelled] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const calendar = useQuery({
    ...bookingCalendarQuery(range ?? { from: "2000-01-01", to: "2000-01-01" }, search),
    enabled: range !== null,
  });
  const zone = calendar.data?.hostTimezone ?? FALLBACK_ZONE;

  // A status filter of "cancelled" must show cancelled calls whatever the switch says.
  const includeCancelled = showCancelled || search.status === "cancelled";
  const events: CalendarEvent<CallData>[] = (calendar.data?.rows ?? [])
    .filter((row) => includeCancelled || row.status !== "cancelled")
    .map((row) => ({
      id: row.id,
      title: row.company ? `${row.attendeeName} · ${row.company}` : row.attendeeName,
      start: new Date(row.startAt),
      end: new Date(row.endAt),
      color: STATUS_COLOR[row.status].color,
      readOnly: true,
      data: {
        status: row.status,
        name: row.attendeeName,
        company: row.company,
        role: row.role,
        teamSize: row.teamSize,
      },
    }));

  if (!mounted) return <CalendarSkeleton />;

  if (calendar.isError && !calendar.data) {
    return <LoadError onRetry={() => void calendar.refetch()} retrying={calendar.isFetching} />;
  }

  const empty = calendar.isSuccess && !calendar.isPlaceholderData && events.length === 0;
  const filtered = Boolean(search.q || search.status);

  return (
    <>
      <Frame spacing="sm">
        <FramePanel className="flex flex-col p-0">
          <EventCalendar<CallData>
            events={events}
            views={VIEWS}
            defaultView={narrowScreen() ? "agenda" : "month"}
            timeZone={zone}
            locale={enGB}
            i18n={UK_FORMATS}
            weekStartsOn={1}
            dayStartHour={8}
            dayEndHour={20}
            scrollToHour={8}
            interactions={READ_ONLY}
            loading={range === null || calendar.isPending || calendar.isPlaceholderData}
            offDays
            // Native scrolling: the custom scroll area let agenda rows grow wider than a phone.
            scrollbars="native"
            eventTooltip={{ side: "top" }}
            renderEvent={renderCancelled}
            renderEventTooltip={renderTooltip}
            onEventClick={(occurrence: EventCalendarOccurrence<CallData>) => setOpenId(occurrence.event.id)}
            onRangeChange={(info) => {
              // Range ends are exclusive: step back a millisecond to land on the last day.
              setRange({
                from: dayKey(info.range.start, zone),
                to: dayKey(new Date(info.range.end.getTime() - 1), zone),
              });
              onPeriodChange?.({
                from: dayKey(info.activeRange.start, zone),
                to: dayKey(new Date(info.activeRange.end.getTime() - 1), zone),
              });
            }}
            className="h-[calc(100svh-15rem)] min-h-[560px]"
          >
            <div className="flex flex-wrap items-center gap-2 pe-3">
              <EventCalendarNav className="min-w-0 flex-1" />
              <EventCalendarToolbar>
                <Switch id="show-cancelled" size="sm" checked={showCancelled} onCheckedChange={setShowCancelled} />
                <Label htmlFor="show-cancelled" className="text-xs text-muted-foreground">
                  Show cancelled
                </Label>
              </EventCalendarToolbar>
            </div>
            <EventCalendarContent />
          </EventCalendar>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border px-3 py-2">
            <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="Status colours">
              {LEGEND.map((item) => (
                <li key={item.label} className="flex items-center gap-1.5">
                  <span aria-hidden="true" className="size-2 rounded-full" style={{ backgroundColor: item.color }} />
                  {item.label}
                </li>
              ))}
            </ul>
            <div role="status" className="flex items-center gap-2 text-xs text-muted-foreground">
              {calendar.data?.truncated ? <span>Showing the first 500 calls in this range.</span> : null}
              {empty ? (
                filtered ? (
                  <>
                    <span>Nothing matches in this range.</span>
                    <Button type="button" size="sm" variant="outline" onClick={onClearFilters}>
                      Clear filters
                    </Button>
                  </>
                ) : (
                  <>
                    <span>No calls in this range.</span>
                    <Button type="button" size="sm" variant="outline" onClick={copyBookingLink}>
                      Copy booking link
                    </Button>
                  </>
                )
              ) : null}
            </div>
          </div>
        </FramePanel>
      </Frame>
      <BookingDrawer id={openId} onOpenChange={(open) => !open && setOpenId(null)} />
    </>
  );
}

/** Cancelled calls keep their place but read as gone. Others use the calendar's own chip. */
function renderCancelled({ occurrence }: EventCalendarRenderEventProps<CallData>) {
  if (occurrence.event.data?.status !== "cancelled") return undefined;
  return <span className="min-w-0 truncate text-muted-foreground line-through">{occurrence.event.title}</span>;
}

function renderTooltip({ occurrence }: { occurrence: { event: CalendarEvent<CallData> } }) {
  const data = occurrence.event.data;
  if (!data) return undefined;
  const details = [data.role, data.teamSize ? `Team of ${data.teamSize}` : null].filter(Boolean).join(" · ");
  return (
    <div className="flex flex-col gap-0.5">
      <p className="font-medium">{data.name}</p>
      {data.company ? <p className="text-xs">{data.company}</p> : null}
      {details ? <p className="text-xs text-muted-foreground">{details}</p> : null}
      <p className="text-xs text-muted-foreground">{STATUS_COLOR[data.status].label}</p>
    </div>
  );
}

function CalendarSkeleton() {
  return (
    <Frame spacing="sm">
      <FramePanel className="flex flex-col gap-3 p-3" role="status" aria-label="Loading calendar">
        <div className="flex items-center gap-2">
          <Skeleton className="h-8 w-16" />
          <Skeleton className="h-8 w-24" />
          <Skeleton className="h-8 w-32" />
        </div>
        <Skeleton className="h-[calc(100svh-19rem)] min-h-[500px]" />
      </FramePanel>
    </Frame>
  );
}

function copyBookingLink() {
  void navigator.clipboard
    .writeText(`${window.location.origin}/book`)
    .then(() => toast.success("Booking link copied"))
    .catch(() => toast.error("Couldn't copy. The link is /book on your site."));
}

function narrowScreen() {
  return window.matchMedia("(max-width: 639px)").matches;
}

function subscribeNothing() {
  return () => {};
}
