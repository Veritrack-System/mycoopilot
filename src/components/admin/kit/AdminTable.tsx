import { useTable, type ColumnDef, type RowData } from "@tanstack/react-table";
import type { ReactNode } from "react";

import {
  DataGrid,
  DataGridContainer,
  dataGridFeatures,
  type DataGridFeatures,
} from "@/components/reui/data-grid/data-grid";
import { DataGridScrollArea } from "@/components/reui/data-grid/data-grid-scroll-area";
import { DataGridTable } from "@/components/reui/data-grid/data-grid-table";
import { Frame, FramePanel } from "@/components/reui/frame";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export type AdminColumn<Row extends RowData> = ColumnDef<DataGridFeatures, Row>;

export type Pagination = {
  page: number;
  pageSize: number;
  total: number;
  onPage: (page: number) => void;
};

/**
 * Every admin list: members, invitations, roles, audit log, contacts, bookings.
 *
 * - md and up: the ReUI data grid with your `columns`.
 * - Below md: a list of tappable rows drawn by `mobileRow` (2–3 short lines). Chosen with
 *   CSS, not JS, so server and browser HTML always match.
 * - `rows === undefined` → skeleton rows in the same frame (first load).
 * - `refreshing` → the old rows stay and fade slightly while the next page loads
 *   (pair with `placeholderData: keepPreviousData` on the query).
 * - `rows.length === 0` → `empty` (an EmptyState with one action).
 */
export function AdminTable<Row extends RowData>({
  columns,
  rows,
  getRowId,
  onRowClick,
  mobileRow,
  empty,
  refreshing = false,
  pagination,
  noun,
  label,
}: {
  columns: AdminColumn<Row>[];
  rows: Row[] | undefined;
  getRowId: (row: Row) => string;
  onRowClick?: ((row: Row) => void) | undefined;
  mobileRow: (row: Row) => ReactNode;
  empty: ReactNode;
  refreshing?: boolean;
  pagination?: Pagination | undefined;
  /** For the count under the table: { one: "member", other: "members" }. */
  noun: { one: string; other: string };
  /** Accessible name for the list, e.g. "Members". */
  label: string;
}) {
  if (rows === undefined) return <TableSkeleton />;
  if (rows.length === 0) return <>{empty}</>;

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div
        aria-busy={refreshing}
        className={cn(
          "min-w-0 transition-opacity duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
          refreshing && "opacity-60",
        )}
      >
        <div className="hidden md:block">
          <GridView columns={columns} rows={rows} getRowId={getRowId} onRowClick={onRowClick} />
        </div>
        <Frame spacing="sm" className="md:hidden">
          <FramePanel className="p-0">
            <ul aria-label={label} className="flex flex-col divide-y">
              {rows.map((row) => (
                <li key={getRowId(row)}>
                  {onRowClick ? (
                    <button
                      type="button"
                      onClick={() => onRowClick(row)}
                      className="flex w-full min-w-0 flex-col gap-1 px-3 py-3 text-left text-sm transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
                    >
                      {mobileRow(row)}
                    </button>
                  ) : (
                    <div className="flex min-w-0 flex-col gap-1 px-3 py-3 text-sm">
                      {mobileRow(row)}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </FramePanel>
        </Frame>
      </div>
      <PaginationBar total={pagination?.total ?? rows.length} noun={noun} pagination={pagination} />
    </div>
  );
}

function GridView<Row extends RowData>({
  columns,
  rows,
  getRowId,
  onRowClick,
}: {
  columns: AdminColumn<Row>[];
  rows: Row[];
  getRowId: (row: Row) => string;
  onRowClick?: ((row: Row) => void) | undefined;
}) {
  const table = useTable({ features: dataGridFeatures, columns, data: rows, getRowId });
  return (
    <Frame spacing="sm">
      <FramePanel className="p-0">
        <DataGrid
          table={table}
          recordCount={rows.length}
          tableLayout={{ dense: true, headerBackground: true }}
          {...(onRowClick ? { onRowClick } : {})}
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

/** Count on the left, Previous / Next on the right. Hidden buttons when there is one page. */
export function PaginationBar({
  total,
  noun,
  pagination,
}: {
  total: number;
  noun: { one: string; other: string };
  pagination?: Pagination | undefined;
}) {
  const pages = pagination ? Math.max(1, Math.ceil(pagination.total / pagination.pageSize)) : 1;
  return (
    <div className="flex items-center justify-between gap-2">
      <p className="text-xs text-muted-foreground tabular-nums">
        {total} {total === 1 ? noun.one : noun.other}
        {pagination && pages > 1 ? ` · page ${pagination.page} of ${pages}` : ""}
      </p>
      {pagination && pages > 1 ? (
        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={pagination.page <= 1}
            onClick={() => pagination.onPage(pagination.page - 1)}
          >
            Previous
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={pagination.page >= pages}
            onClick={() => pagination.onPage(pagination.page + 1)}
          >
            Next
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/** First-load placeholder in the table's own shape. */
export function TableSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-2" aria-hidden="true">
      <Skeleton className="h-9 w-full" />
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton key={index} className="h-11 w-full" />
      ))}
    </div>
  );
}
