import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { useTable, type ColumnDef } from "@tanstack/react-table";
import { useMemo } from "react";
import { toast } from "sonner";

import { PageHeader } from "@/components/admin/PageHeader";
import { Alert, AlertDescription, AlertTitle } from "@/components/reui/alert";
import { DataGrid, DataGridContainer, dataGridFeatures, type DataGridFeatures } from "@/components/reui/data-grid/data-grid";
import { DataGridScrollArea } from "@/components/reui/data-grid/data-grid-scroll-area";
import { DataGridTable } from "@/components/reui/data-grid/data-grid-table";
import { Frame, FramePanel } from "@/components/reui/frame";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { BookingFilters } from "./BookingFilters";
import { formatHostClock, formatHostDay, formatHostTime } from "./format";
import { bookingsListQuery } from "./queries";
import { hasBookingFilters, type BookingsSearch } from "./search";
import { StatusBadge, type BookingStatus } from "./status";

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

export function BookingsPage({ search }: { search: BookingsSearch }) {
  const navigate = useNavigate({ from: "/admin/bookings/" });
  const list = useQuery(bookingsListQuery(search));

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
        };
      },
    });
  }

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <PageHeader title="Bookings" description="Every discovery call, upcoming first." />
      <BookingFilters
        search={search}
        onSearch={(q) => update({ q: q || undefined })}
        onStatus={(status) => update({ status })}
        onRange={(range) => update(range)}
      />
      {list.isError ? (
        <Alert variant="destructive">
          <AlertTitle>Bookings didn't load</AlertTitle>
          <AlertDescription>Check your connection and try again.</AlertDescription>
          <Button type="button" size="sm" variant="outline" onClick={() => void list.refetch()}>
            Retry
          </Button>
        </Alert>
      ) : null}
      {list.isPending ? <Skeleton className="h-48" /> : null}
      {list.data ? (
        <BookingResults
          rows={list.data.rows}
          total={list.data.total}
          page={search.page}
          filtered={hasBookingFilters(search)}
          onPage={(page) => update({ page })}
          onClear={() =>
            void navigate({ search: { sort: "start_asc", page: 1 } })
          }
        />
      ) : null}
    </div>
  );
}

function BookingResults({
  rows,
  total,
  page,
  filtered,
  onPage,
  onClear,
}: {
  rows: Row[];
  total: number;
  page: number;
  filtered: boolean;
  onPage: (page: number) => void;
  onClear: () => void;
}) {
  if (rows.length === 0) {
    return filtered ? (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>Nothing matches</EmptyTitle>
          <EmptyDescription>Try a different status, date or search.</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button type="button" size="sm" onClick={onClear}>
            Clear filters
          </Button>
        </EmptyContent>
      </Empty>
    ) : (
      <Empty>
        <EmptyHeader>
          <EmptyTitle>No bookings yet</EmptyTitle>
          <EmptyDescription>Share the booking page when you're ready for discovery calls.</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button
            type="button"
            size="sm"
            onClick={() => {
              void navigator.clipboard.writeText(`${window.location.origin}/book`).then(() => {
                toast.success("Booking link copied");
              });
            }}
          >
            Copy booking link
          </Button>
        </EmptyContent>
      </Empty>
    );
  }

  const pages = Math.max(1, Math.ceil(total / 25));
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <BookingGrid rows={rows} />
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground tabular-nums">
          {total} {total === 1 ? "booking" : "bookings"}
        </p>
        <div className="flex items-center gap-2">
          <Button type="button" size="sm" variant="outline" disabled={page <= 1} onClick={() => onPage(page - 1)}>
            Previous
          </Button>
          <Button type="button" size="sm" variant="outline" disabled={page >= pages} onClick={() => onPage(page + 1)}>
            Next
          </Button>
        </div>
      </div>
    </div>
  );
}

function BookingGrid({ rows }: { rows: Row[] }) {
  const navigate = useNavigate();
  const columns = useMemo<ColumnDef<DataGridFeatures, Row>[]>(
    () => [
      {
        accessorKey: "startAt",
        header: "Time",
        size: 112,
        cell: ({ row }) => (
          <span className="flex flex-col" title={formatHostTime(row.original.startAt, row.original.hostTimezone)}>
            <span>{formatHostDay(row.original.startAt, row.original.hostTimezone)}</span>
            <span className="text-xs text-muted-foreground">{formatHostClock(row.original.startAt, row.original.hostTimezone)}</span>
          </span>
        ),
      },
      {
        id: "attendee",
        header: "Attendee",
        size: 140,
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
        cell: ({ row }) => <span className="whitespace-nowrap">{row.original.reference}</span>,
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
  const table = useTable({
    features: dataGridFeatures,
    columns,
    data: rows,
    getRowId: (row: Row) => row.id,
  });
  return (
    <Frame spacing="sm">
      <FramePanel className="p-0">
        <DataGrid
          table={table}
          recordCount={rows.length}
          emptyMessage="No bookings yet."
          tableLayout={{ dense: true, headerBackground: true }}
          onRowClick={(row) => void navigate({ to: "/admin/bookings/$bookingId", params: { bookingId: row.id } })}
        >
          <DataGridContainer>
            <DataGridScrollArea>
              <DataGridTable />
            </DataGridScrollArea>
          </DataGridContainer>
        </DataGrid>
      </FramePanel>
    </Frame>
  );
}
