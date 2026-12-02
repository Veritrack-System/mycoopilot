import type { DateRange } from "react-day-picker";

import { Calendar } from "@/components/ui/calendar";
import { useIsMobile } from "@/hooks/use-mobile";

/** The day picker only loads when someone opens a custom range (RangePicker imports it lazily). */
export default function RangeCalendar({
  selected,
  onSelect,
  latest,
}: {
  selected: DateRange | undefined;
  onSelect: (range: DateRange | undefined) => void;
  latest: Date;
}) {
  const isMobile = useIsMobile();
  return (
    <Calendar
      mode="range"
      numberOfMonths={isMobile ? 1 : 2}
      selected={selected}
      onSelect={onSelect}
      disabled={{ after: latest }}
      {...(selected?.from ? { defaultMonth: selected.from } : {})}
    />
  );
}
