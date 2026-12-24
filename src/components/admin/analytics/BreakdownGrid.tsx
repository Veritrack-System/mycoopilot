import { useTable, type ColumnDef } from "@tanstack/react-table";
import { XIcon } from "lucide-react";
import { useMemo, type ReactNode } from "react";

import { DataGrid, DataGridContainer, dataGridFeatures, type DataGridFeatures } from "@/components/reui/data-grid/data-grid";
import { DataGridScrollArea } from "@/components/reui/data-grid/data-grid-scroll-area";
import { DataGridTable } from "@/components/reui/data-grid/data-grid-table";
import type { BreakdownRow } from "@/functions/analytics";
import { formatCount, formatPercent } from "./format";

export function BreakdownGrid({
  rows,
  label,
  loading,
  format,
  icon,
  activeValue,
  onFilter,
}: {
  rows: BreakdownRow[];
  label: string;
  loading: boolean;
  format?: ((value: string) => string) | undefined;
  icon?: ((value: string) => ReactNode) | undefined;
  activeValue: string | undefined;
  onFilter: (value: string | undefined) => void;
}) {
  const total = rows.reduce((sum, row) => sum + row.visits, 0);
  const columns = useMemo<ColumnDef<DataGridFeatures, BreakdownRow>[]>(
    () => [
      {
        accessorKey: "value",
        header: label,
        size: 220,
        cell: ({ row }) => {
          const value = row.original.value;
          const shown = format ? format(value) : value;
          const active = activeValue === value;
          return (
            <div className="flex min-w-0 items-center gap-2">
              {icon?.(value)}
              <button
                type="button"
                className="truncate text-left font-medium transition-colors hover:text-primary hover:underline"
                onClick={() => onFilter(active ? undefined : value)}
                aria-pressed={active}
                title={active ? `Remove filter ${shown}` : `Filter by ${shown}`}
              >
                {shown}
              </button>
              {active ? <XIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" /> : null}
            </div>
          );
        },
      },
      {
        accessorKey: "visitors",
        header: "Visitors",
        size: 90,
        cell: ({ row }) => <span className="tabular-nums">{formatCount(row.original.visitors)}</span>,
      },
      {
        accessorKey: "visits",
        header: "Visits",
        size: 110,
        cell: ({ row }) => (
          <span className="flex items-center gap-2 tabular-nums">
            {formatCount(row.original.visits)}
            <span className="text-xs text-muted-foreground">{total ? formatPercent(row.original.visits / total) : ""}</span>
          </span>
        ),
      },
      {
        accessorKey: "bounceRate",
        header: "Bounce",
        size: 80,
        cell: ({ row }) => <span className="tabular-nums">{formatPercent(row.original.bounceRate)}</span>,
      },
      {
        accessorKey: "conversions",
        header: "Booked",
        size: 80,
        cell: ({ row }) => <span className="tabular-nums">{formatCount(row.original.conversions)}</span>,
      },
    ],
    [label, format, icon, activeValue, onFilter, total],
  );

  const table = useTable({
    features: dataGridFeatures,
    columns,
    data: rows,
    getRowId: (row: BreakdownRow) => row.value,
  });

  return (
    <DataGrid
      table={table}
      recordCount={rows.length}
      isLoading={loading}
      emptyMessage="No visits yet for this view."
      tableLayout={{ dense: true, headerBackground: true }}
    >
      <DataGridContainer>
        <DataGridScrollArea>
          <DataGridTable />
        </DataGridScrollArea>
      </DataGridContainer>
    </DataGrid>
  );
}
