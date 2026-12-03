import { useNavigate } from "@tanstack/react-router";
import { format } from "date-fns";
import { CalendarIcon } from "lucide-react";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import type { DateRange as DayPickerRange } from "react-day-picker";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { useIsMobile } from "@/hooks/use-mobile";
import { RANGE_LABELS, RANGE_PRESETS, type RangePreset } from "@/lib/analytics/ranges";
import { rangeLabel } from "./format";
import type { AnalyticsSearch } from "./search";

const RangeCalendar = lazy(() => import("./RangeCalendar"));

const toKey = (date: Date) => format(date, "yyyy-MM-dd");
const fromKey = (key: string) => new Date(`${key}T12:00:00`);

export function RangePicker({ search, range }: { search: AnalyticsSearch; range: { from: string; to: string } }) {
  const navigate = useNavigate({ from: "/admin/analytics" });
  const isMobile = useIsMobile();
  const preset: RangePreset = search.range ?? "30d";
  const [open, setOpen] = useState(false);
  const [pickingCustom, setPickingCustom] = useState(false);
  const [draft, setDraft] = useState<DayPickerRange | undefined>({ from: fromKey(range.from), to: fromKey(range.to) });
  const [today] = useState(() => new Date());
  const openTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const selectValue: RangePreset = pickingCustom || preset === "custom" ? "custom" : preset;

  useEffect(() => () => clearTimeout(openTimer.current), []);

  function choose(next: RangePreset) {
    clearTimeout(openTimer.current);
    if (next === "custom") {
      setDraft({ from: fromKey(range.from), to: fromKey(range.to) });
      setPickingCustom(true);
      // Wait until the Select list has closed so its dismiss click cannot hide the picker.
      openTimer.current = setTimeout(() => setOpen(true), 50);
      return;
    }
    setPickingCustom(false);
    setOpen(false);
    void navigate({ search: (prev) => ({ ...prev, range: next === "30d" ? undefined : next, from: undefined, to: undefined }) });
  }

  function closePicker(nextOpen: boolean) {
    setOpen(nextOpen);
    if (!nextOpen && preset !== "custom") setPickingCustom(false);
  }

  function apply() {
    if (!draft?.from) return;
    const from = toKey(draft.from);
    const to = toKey(draft.to ?? draft.from);
    setOpen(false);
    setPickingCustom(false);
    void navigate({ search: (prev) => ({ ...prev, range: "custom", from, to }) });
  }

  const calendar = (
    <Suspense fallback={<Skeleton className="h-72 w-full max-w-64" />}>
      <RangeCalendar selected={draft} onSelect={setDraft} latest={today} />
    </Suspense>
  );

  const actions = (
    <div className="flex justify-end gap-2">
      <Button type="button" variant="outline" size="sm" onClick={() => closePicker(false)}>
        Cancel
      </Button>
      <Button type="button" size="sm" disabled={!draft?.from} onClick={apply}>
        Apply
      </Button>
    </div>
  );

  const dateButton = (
    <Button type="button" variant="outline" size="sm" className="shrink-0" aria-label={`Choose custom dates, ${rangeLabel(range)}`}>
      <CalendarIcon aria-hidden="true" />
      <span className="min-w-0 truncate tabular-nums text-xs">{rangeLabel(range)}</span>
    </Button>
  );

  return (
    <div className="flex items-center gap-1">
      <div className="w-[9.25rem] shrink-0 sm:w-40">
        <Select value={selectValue} onValueChange={(value) => choose(value as RangePreset)}>
          <SelectTrigger size="sm" className="w-full" aria-label="Date range">
            <SelectValue />
          </SelectTrigger>
          <SelectContent align="end" position="popper">
            {RANGE_PRESETS.map((value) => (
              <SelectItem key={value} value={value}>
                {RANGE_LABELS[value]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {selectValue === "custom" ? (
        isMobile ? (
          <Sheet open={open} onOpenChange={closePicker}>
            <SheetTrigger asChild>{dateButton}</SheetTrigger>
            <SheetContent side="bottom">
              <SheetHeader>
                <SheetTitle>Custom range</SheetTitle>
                <SheetDescription>Choose a start and end date, then apply.</SheetDescription>
              </SheetHeader>
              <div className="px-4">{calendar}</div>
              <SheetFooter>{actions}</SheetFooter>
            </SheetContent>
          </Sheet>
        ) : (
          <Popover open={open} onOpenChange={closePicker}>
            <PopoverTrigger asChild>{dateButton}</PopoverTrigger>
            <PopoverContent
              align="end"
              side="bottom"
              collisionPadding={16}
              className="w-auto max-w-[calc(100vw-1.5rem)]"
              onCloseAutoFocus={(event) => event.preventDefault()}
            >
              <div className="flex flex-col gap-3">
                {calendar}
                {actions}
              </div>
            </PopoverContent>
          </Popover>
        )
      ) : null}
    </div>
  );
}
