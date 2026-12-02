import { useNavigate } from "@tanstack/react-router";
import { format } from "date-fns";
import { CalendarIcon } from "lucide-react";
import { lazy, Suspense, useState } from "react";
import type { DateRange as DayPickerRange } from "react-day-picker";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { RANGE_LABELS, RANGE_PRESETS, type RangePreset } from "@/lib/analytics/ranges";
import type { AnalyticsSearch } from "./search";
import { rangeLabel } from "./format";

const RangeCalendar = lazy(() => import("./RangeCalendar"));

const toKey = (date: Date) => format(date, "yyyy-MM-dd");
const fromKey = (key: string) => new Date(`${key}T12:00:00`);

export function RangePicker({ search, range }: { search: AnalyticsSearch; range: { from: string; to: string } }) {
  const navigate = useNavigate({ from: "/admin/analytics" });
  const preset: RangePreset = search.range ?? "30d";
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<DayPickerRange | undefined>({ from: fromKey(range.from), to: fromKey(range.to) });
  const [today] = useState(() => new Date());

  function choose(next: RangePreset) {
    if (next === "custom") {
      setDraft({ from: fromKey(range.from), to: fromKey(range.to) });
      setOpen(true);
      return;
    }
    void navigate({ search: (prev) => ({ ...prev, range: next === "30d" ? undefined : next, from: undefined, to: undefined }) });
  }

  function apply() {
    if (!draft?.from) return;
    const from = toKey(draft.from);
    const to = toKey(draft.to ?? draft.from);
    setOpen(false);
    void navigate({ search: (prev) => ({ ...prev, range: "custom", from, to }) });
  }

  return (
    <div className="flex items-center gap-2">
      <Select value={preset} onValueChange={(value) => choose(value as RangePreset)}>
        <SelectTrigger size="sm" className="w-40" aria-label="Date range">
          <SelectValue />
        </SelectTrigger>
        <SelectContent align="end">
          {RANGE_PRESETS.map((value) => (
            <SelectItem key={value} value={value}>
              {RANGE_LABELS[value]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {preset === "custom" || open ? (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button type="button" variant="outline" size="sm">
              <CalendarIcon aria-hidden="true" />
              {rangeLabel(range)}
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-auto">
            <div className="flex flex-col gap-3">
              <Suspense fallback={<Skeleton className="h-72 w-64" />}>
                <RangeCalendar selected={draft} onSelect={setDraft} latest={today} />
              </Suspense>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)}>
                  Cancel
                </Button>
                <Button type="button" size="sm" disabled={!draft?.from} onClick={apply}>
                  Apply
                </Button>
              </div>
            </div>
          </PopoverContent>
        </Popover>
      ) : null}
    </div>
  );
}
