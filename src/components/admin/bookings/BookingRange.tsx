import { useId, useState, useSyncExternalStore } from "react";
import { format } from "date-fns";
import { CalendarIcon } from "lucide-react";
import type { DateRange } from "react-day-picker";

import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Card, CardContent } from "@/components/ui/card";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

/** ReUI c-calendar-25: one button that opens a start-and-end calendar. */
export function BookingRange({
  from,
  to,
  onRange,
}: {
  from: string | undefined;
  to: string | undefined;
  onRange: (range: { from?: string | undefined; to?: string | undefined }) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const months = useSyncExternalStore(subscribeWidth, monthCount, () => 1);
  const selected: DateRange | undefined = from
    ? { from: dateFromKey(from), ...(to ? { to: dateFromKey(to) } : {}) }
    : undefined;

  function pick(next: DateRange | undefined) {
    if (!next?.from) {
      onRange({ from: undefined, to: undefined });
      return;
    }
    const start = keyFromDate(next.from);
    const end = next.to ? keyFromDate(next.to) : undefined;
    if (!end || end === start) {
      onRange({ from: start, to: undefined });
      return;
    }
    onRange({ from: start, to: end });
    setOpen(false);
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          id={id}
          className="group/pick-date min-w-0 flex-1 justify-between sm:w-56 sm:flex-none"
        >
          <span className={cn("truncate", !from && "text-muted-foreground")}>{rangeLabel(from, to)}</span>
          <CalendarIcon
            aria-hidden="true"
            className="shrink-0 text-muted-foreground/80 transition-colors group-hover/pick-date:text-foreground"
          />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-auto p-0">
        <Card size="sm" className="p-0">
          <CardContent className="p-0">
            <Calendar mode="range" weekStartsOn={1} selected={selected} onSelect={pick} numberOfMonths={months} />
            {from || to ? (
              <div className="flex justify-end p-2">
                <Button type="button" variant="ghost" size="sm" onClick={() => pick(undefined)}>
                  Clear
                </Button>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </PopoverContent>
    </Popover>
  );
}

function rangeLabel(from: string | undefined, to: string | undefined) {
  if (!from) return "Dates";
  const start = format(dateFromKey(from), "d MMM");
  if (!to || to === from) return start;
  return `${start} – ${format(dateFromKey(to), "d MMM")}`;
}

function dateFromKey(key: string) {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year ?? 2026, (month ?? 1) - 1, day ?? 1);
}

function keyFromDate(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function subscribeWidth(onChange: () => void) {
  const query = window.matchMedia("(min-width: 768px)");
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function monthCount() {
  return window.matchMedia("(min-width: 768px)").matches ? 2 : 1;
}
