import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { CalendarDaysIcon, ListIcon, MoreHorizontalIcon } from "lucide-react";
import { lazy, Suspense, useMemo, useState } from "react";
import { toast } from "sonner";

import { AdminTable, type AdminColumn } from "@/components/admin/kit/AdminTable";
import { EmptyState, LoadError } from "@/components/admin/kit/states";
import { PageHeader } from "@/components/admin/PageHeader";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { BookingFilters } from "./BookingFilters";
import { formatHostClock, formatHostDay, formatHostTime } from "./format";
import { exportBookings } from "@/functions/bookings";
import { dayKey } from "@/lib/date-format";
import { bookingsListQuery } from "./queries";
import { hasBookingFilters, type BookingsSearch } from "./search";
import { ReportPreview } from "./report/ReportPreview";
import { STATUS_OPTIONS, StatusBadge } from "./status";

type Row = {
  id: string;
  reference: string;
  status: string;
  startAt: string;
  endAt: string;
  attendeeName: string;
  attendeeEmail: string;
  company: string | null;
  hostTimezone: string;
};

const PAGE_SIZE = 25;

// The calendar is large and only some visits open it, so it loads on demand.
const BookingsCalendar = lazy(() => import("./BookingsCalendar"));

export function BookingsPage({ search, canExport = false }: { search: BookingsSearch; canExport?: boolean }) {
  const navigate = useNavigate({ from: "/admin/bookings/" });
  const calendarView = search.view === "calendar";
  const [period, setPeriod] = useState<{ from: string; to: string } | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  // In the calendar the export covers what's on screen; in the list, the date filter.
  const exportFrom = calendarView ? period?.from : search.from;
  const exportTo = calendarView ? period?.to : search.to;
  const list = useQuery({ ...bookingsListQuery(search), enabled: !calendarView });
  const filtered = hasBookingFilters(search);

  function update(next: Partial<BookingsSearch>) {
    void navigate({
      search: (current) => {
        const merged = { ...current, page: 1, ...next };
        return {
          page: merged.page,
          sort: merged.sort,
          ...(merged.q ? { q: merged.q } : {}),
          ...(merged.status ? { status: merged.status } : {}),
          ...(merged.from ? { from: merged.from } : {}),
          ...(merged.to ? { to: merged.to } : {}),
          ...(merged.view ? { view: merged.view } : {}),
        };
      },
    });
  }

  function exportCsv() {
    void exportBookings({
      data: {
        ...(search.q ? { q: search.q } : {}),
        ...(search.status ? { status: [search.status] } : {}),
        ...(exportFrom ? { from: exportFrom } : {}),
        ...(exportTo ? { to: exportTo } : {}),
        ...(search.sort ? { sort: search.sort } : {}),
      },
    })
      .then((result) => {
        const file = new Blob([result.csv], { type: "text/csv;charset=utf-8" });
        const url = URL.createObjectURL(file);
        const link = document.createElement("a");
        link.href = url;
        link.download = `bookings-${dayKey(new Date(), result.hostTimezone)}.csv`;
        link.click();
        URL.revokeObjectURL(url);
        toast.success(result.truncated ? `Exported the first ${result.count} bookings` : `Exported ${result.count} bookings`);
      })
      .catch(() => toast.error("The export didn't work. Try again."));
  }

  const clearFilters = () =>
    void navigate({ search: { sort: "start_asc", page: 1, ...(calendarView ? { view: "calendar" as const } : {}) } });

  const openBooking = (row: Row) =>
    void navigate({ to: "/admin/bookings/$bookingId", params: { bookingId: row.id } });

  const columns = useMemo<AdminColumn<Row>[]>(
    () => [
      {
        accessorKey: "startAt",
        header: "Time",
        size: 112,
        cell: ({ row }) => (
          <span
            className="flex flex-col"
            title={formatHostTime(row.original.startAt, row.original.hostTimezone)}
          >
            <span>{formatHostDay(row.original.startAt, row.original.hostTimezone)}</span>
            <span className="text-xs text-muted-foreground tabular-nums">
              {formatHostClock(row.original.startAt, row.original.hostTimezone)}
            </span>
          </span>
        ),
      },
      {
        id: "attendee",
        header: "Attendee",
        size: 160,
        cell: ({ row }) => (
          <span className="flex min-w-0 flex-col">
            <Link
              to="/admin/bookings/$bookingId"
              params={{ bookingId: row.original.id }}
              className="block truncate font-medium"
            >
              {row.original.attendeeName}
            </Link>
            {row.original.company ? (
              <span className="truncate text-xs text-muted-foreground">{row.original.company}</span>
            ) : null}
          </span>
        ),
      },
      {
        accessorKey: "reference",
        header: "Reference",
        size: 112,
        cell: ({ row }) => (
          <span className="whitespace-nowrap tabular-nums">{row.original.reference}</span>
        ),
      },
      {
        accessorKey: "status",
        header: "Status",
        size: 112,
        cell: ({ row }) => <StatusBadge status={row.original.status} />,
      },
    ],
    [],
  );

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader
        title="Bookings"
        description="Every discovery call, upcoming first."
        actions={
          <>
            <ToggleGroup
              type="single"
              size="sm"
              variant="outline"
              value={calendarView ? "calendar" : "list"}
              onValueChange={(value) => {
                if (value) update({ view: value === "calendar" ? "calendar" : undefined });
              }}
              aria-label="Bookings view"
            >
              <ToggleGroupItem value="list" aria-label="List view">
                <ListIcon aria-hidden="true" />
                List
              </ToggleGroupItem>
              <ToggleGroupItem value="calendar" aria-label="Calendar view">
                <CalendarDaysIcon aria-hidden="true" />
                Calendar
              </ToggleGroupItem>
            </ToggleGroup>
            {canExport ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button type="button" variant="outline" size="icon-sm" aria-label="More actions">
                    <MoreHorizontalIcon aria-hidden="true" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => setReportOpen(true)}>Export PDF</DropdownMenuItem>
                  <DropdownMenuItem onSelect={exportCsv}>Export CSV</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : null}
          </>
        }
      />
      <BookingFilters
        search={search}
        onSearch={(q) => update({ q: q || undefined })}
        onStatus={(status) => update({ status })}
        onRange={(range) => update(range)}
        showRange={!calendarView}
      />
      {calendarView ? (
        <Suspense fallback={<Skeleton className="h-[calc(100svh-15rem)] min-h-[560px]" />}>
          <BookingsCalendar search={search} onClearFilters={clearFilters} onPeriodChange={setPeriod} />
        </Suspense>
      ) : list.isError && !list.data ? (
        <LoadError onRetry={() => void list.refetch()} retrying={list.isFetching} />
      ) : (
        <AdminTable
          label="Bookings"
          noun={{ one: "booking", other: "bookings" }}
          columns={columns}
          rows={list.data?.rows}
          getRowId={(row) => row.id}
          onRowClick={openBooking}
          refreshing={list.isPlaceholderData}
          pagination={
            list.data
              ? {
                  page: search.page,
                  pageSize: PAGE_SIZE,
                  total: list.data.total,
                  onPage: (page) => update({ page }),
                }
              : undefined
          }
          mobileRow={(row) => (
            <>
              <span className="flex min-w-0 items-center justify-between gap-2">
                <span className="truncate font-medium">{row.attendeeName}</span>
                <StatusBadge status={row.status} />
              </span>
              <span className="truncate text-xs text-muted-foreground tabular-nums">
                {formatHostTime(row.startAt, row.hostTimezone)}
                {row.company ? ` · ${row.company}` : ""}
              </span>
            </>
          )}
          empty={
            filtered ? (
              <EmptyState
                title="Nothing matches"
                description="Try a different status, date or search."
                action={
                  <Button
                    type="button"
                    size="sm"
                    onClick={clearFilters}
                  >
                    Clear filters
                  </Button>
                }
              />
            ) : (
              <EmptyState
                title="No bookings yet"
                description="Share the booking page when you're ready for discovery calls."
                action={
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      void navigator.clipboard
                        .writeText(`${window.location.origin}/book`)
                        .then(() => toast.success("Booking link copied"))
                        .catch(() => toast.error("Couldn't copy. The link is /book on your site."));
                    }}
                  >
                    Copy booking link
                  </Button>
                }
              />
            )
          }
        />
      )}
      {canExport ? (
        <ReportPreview
          open={reportOpen}
          onOpenChange={setReportOpen}
          input={{
            ...(search.q ? { q: search.q } : {}),
            ...(search.status ? { status: [search.status] } : {}),
            ...(exportFrom ? { from: exportFrom } : {}),
            ...(exportTo ? { to: exportTo } : {}),
          }}
          scope={{
            range: rangeWords(exportFrom, exportTo),
            filters: [
              ...(search.status ? [`Status: ${STATUS_OPTIONS.find((option) => option.value === search.status)?.label ?? search.status}`] : []),
              ...(search.q ? [`Search: “${search.q}”`] : []),
            ],
          }}
          fileName={`coopilot-bookings-${dayKey(new Date(), "Europe/London")}.pdf`}
        />
      ) : null}
    </div>
  );
}

/** "1 Dec 2026 – 31 Dec 2026", "From 1 Dec 2026", or "All dates", for the report header. */
function rangeWords(from: string | undefined, to: string | undefined) {
  const words = (key: string) =>
    new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(
      new Date(`${key}T12:00:00Z`),
    );
  if (from && to) return from === to ? words(from) : `${words(from)} – ${words(to)}`;
  if (from) return `From ${words(from)}`;
  if (to) return `Up to ${words(to)}`;
  return "All dates";
}
