import { Calendar, Clock, Globe, Video } from "lucide-react";
import type { ReactNode } from "react";

import { formatAppointmentParts, zoneLabel } from "@/lib/booking";

const icon = { size: 18, strokeWidth: 1.75, "aria-hidden": true } as const;

/** The appointment, one fact per row. Conferencing is named only after a join link exists. */
export function AppointmentFacts({
  start,
  end,
  durationMin,
  timezone,
  where = "Web conferencing details provided upon confirmation.",
  children,
}: {
  start: string;
  end: string;
  durationMin: number;
  timezone: string;
  where?: string;
  children?: ReactNode;
}) {
  const when = formatAppointmentParts(start, end, timezone);
  return (
    <aside className="cp-book__appointment">
      <ul className="cp-book__facts">
        <li>
          <Clock {...icon} />
          <span>{durationMin} min</span>
        </li>
        <li>
          <Video {...icon} />
          <span>{where}</span>
        </li>
        <li>
          <Calendar {...icon} />
          <span>
            {when.time}
            <span className="cp-book__facts-date">{when.date}</span>
          </span>
        </li>
        <li>
          <Globe {...icon} />
          <span>{zoneLabel(timezone)} time</span>
        </li>
      </ul>
      {children}
    </aside>
  );
}
