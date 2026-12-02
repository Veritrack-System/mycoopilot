import { useEffect, useMemo, useState } from "react";

import { Filters } from "@/components/reui/filters/filters";
import { createFilterQuery, flattenFilterConditions } from "@/components/reui/filters/filters-query";
import type { FilterField, FilterQuery } from "@/components/reui/filters/filters-types";
import type { AnalyticsReport } from "@/functions/analytics";
import { DIMENSIONS, type Dimension } from "@/lib/analytics/report-input";
import { DEVICE_LABELS } from "./copy";
import { countryName } from "./format";
import type { AnalyticsSearch } from "./search";

const LABELS: Record<Dimension, string> = {
  source: "Source",
  channel: "Channel",
  campaign: "Campaign",
  landing_page: "Landing page",
  country: "Country",
  region: "Region",
  city: "City",
  device: "Device",
  browser: "Browser",
  os: "System",
};
const FILTERABLE = DIMENSIONS.filter((dimension) => dimension !== "landing_page");

/** URL filters → a flat AND query of `is` rules. */
function queryFromSearch(search: AnalyticsSearch): FilterQuery {
  const base = createFilterQuery();
  return {
    ...base,
    rules: FILTERABLE.filter((dimension) => search[dimension]).map((dimension) => ({
      id: `url-${dimension}`,
      type: "rule" as const,
      path: [dimension],
      operator: "is",
      value: search[dimension],
    })),
  };
}

export function AnalyticsFilters({
  search,
  report,
  onChange,
}: {
  search: AnalyticsSearch;
  report: AnalyticsReport | undefined;
  onChange: (next: Partial<Record<Dimension, string | undefined>>) => void;
}) {
  const signature = FILTERABLE.map((dimension) => search[dimension] ?? "").join("|");
  const [query, setQuery] = useState<FilterQuery>(() => queryFromSearch(search));
  useEffect(() => setQuery(queryFromSearch(search)), [signature]); // eslint-disable-line react-hooks/exhaustive-deps

  const fields = useMemo<FilterField[]>(
    () =>
      FILTERABLE.map((dimension) => {
        const values = new Set(
          (report?.breakdowns[dimension as keyof AnalyticsReport["breakdowns"]] ?? []).map((row) => row.value),
        );
        const current = search[dimension];
        if (current) values.add(current);
        return {
          id: dimension,
          label: LABELS[dimension],
          type: "select" as const,
          operators: [{ value: "is", label: "is" }],
          options: [...values].map((value) => ({
            value,
            label: dimension === "country" ? countryName(value) : dimension === "device" ? (DEVICE_LABELS[value] ?? value) : value,
          })),
        };
      }),
    [report, signature], // eslint-disable-line react-hooks/exhaustive-deps
  );

  function handleChange(next: FilterQuery) {
    setQuery(next);
    const finished: Partial<Record<Dimension, string | undefined>> = Object.fromEntries(
      FILTERABLE.map((dimension) => [dimension, undefined]),
    );
    for (const condition of flattenFilterConditions(next)) {
      const dimension = condition.path[0] as Dimension | undefined;
      const value = condition.values[0];
      if (!dimension || condition.operator !== "is" || condition.negated || typeof value !== "string" || !value) continue;
      finished[dimension] = value;
    }
    const changed = FILTERABLE.some((dimension) => (finished[dimension] ?? "") !== (search[dimension] ?? ""));
    if (changed) onChange(finished);
  }

  return <Filters variant="basic" fields={fields} query={query} onQueryChange={handleChange} />;
}
