import { useEffect, useMemo, useState } from "react";

import { Filters } from "@/components/reui/filters/filters";
import { createFilterQuery, flattenFilterConditions } from "@/components/reui/filters/filters-query";
import type { FilterField, FilterQuery } from "@/components/reui/filters/filters-types";
import { Input } from "@/components/ui/input";
import { BookingRange } from "./BookingRange";
import type { BookingsSearch } from "./search";
import { STATUS_OPTIONS, type BookingStatus } from "./status";

function queryFromStatus(status: BookingStatus | undefined): FilterQuery {
  const base = createFilterQuery();
  if (!status) return base;
  return {
    ...base,
    rules: [{ id: "url-status", type: "rule", path: ["status"], operator: "is", value: status }],
  };
}

export function BookingFilters({
  search,
  onSearch,
  onStatus,
  onRange,
  showRange = true,
}: {
  search: BookingsSearch;
  /** The calendar picks its own dates, so it hides the range filter. */
  showRange?: boolean;
  onSearch: (q: string) => void;
  onStatus: (status: BookingStatus | undefined) => void;
  onRange: (range: { from?: string | undefined; to?: string | undefined }) => void;
}) {
  const [query, setQuery] = useState<FilterQuery>(() => queryFromStatus(search.status));
  useEffect(() => setQuery(queryFromStatus(search.status)), [search.status]);
  const fields = useMemo<FilterField[]>(
    () => [
      {
        id: "status",
        label: "Status",
        type: "select",
        operators: [{ value: "is", label: "is" }],
        options: STATUS_OPTIONS,
      },
    ],
    [],
  );

  return (
    <div className="flex flex-col gap-2">
      <Input
        value={search.q ?? ""}
        placeholder="Search name, email, company or reference"
        onChange={(event) => onSearch(event.target.value)}
        aria-label="Search bookings"
        className="sm:max-w-sm"
      />
      <div className="flex min-w-0 items-center gap-2">
        <Filters
          variant="basic"
          size="sm"
          className="shrink-0"
          fields={fields}
          query={query}
          onQueryChange={(next) => {
            setQuery(next);
            const value = flattenFilterConditions(next).find((condition) => condition.path[0] === "status")?.values[0];
            onStatus(typeof value === "string" ? (value as BookingStatus) : undefined);
          }}
        />
        {showRange ? <BookingRange from={search.from} to={search.to} onRange={onRange} /> : null}
      </div>
    </div>
  );
}
