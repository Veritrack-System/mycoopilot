import { useTable, type ColumnDef } from "@tanstack/react-table";
import { useMemo } from "react";

import { DataGrid, DataGridContainer, dataGridFeatures, type DataGridFeatures } from "@/components/reui/data-grid/data-grid";
import { DataGridScrollArea } from "@/components/reui/data-grid/data-grid-scroll-area";
import { DataGridTable } from "@/components/reui/data-grid/data-grid-table";
import { formatCount } from "./format";

/** `key` is the bucket (ISO date or hour): unique, unlike "2 Dec" across a 366-day range. */
export type TrafficRow = { key: string; label: string; value: number };

export function SeriesTable({ rows, label }: { rows: TrafficRow[]; label: string }) {
  const columns = useMemo<ColumnDef<DataGridFeatures, TrafficRow>[]>(
    () => [
      { accessorKey: "label", header: "Date", size: 140, cell: ({ row }) => row.original.label },
      {
        accessorKey: "value",
        header: label,
        size: 120,
        cell: ({ row }) => <span className="tabular-nums">{formatCount(row.original.value)}</span>,
      },
    ],
    [label],
  );
  const table = useTable({
    features: dataGridFeatures,
    columns,
    data: rows,
    getRowId: (row: TrafficRow) => row.key,
  });
  return (
    <DataGrid table={table} recordCount={rows.length} emptyMessage="No visits yet for this view." tableLayout={{ dense: true, headerBackground: true }}>
      <DataGridContainer>
        <DataGridScrollArea>
          <DataGridTable />
        </DataGridScrollArea>
      </DataGridContainer>
    </DataGrid>
  );
}
