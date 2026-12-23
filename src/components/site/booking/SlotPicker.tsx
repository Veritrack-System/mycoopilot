import { type KeyboardEvent, type ReactNode, useEffect, useId, useMemo, useRef, useState } from "react";

import { BookMenu } from "./BookMenu";
import {
  BOOKING_TIMEZONES,
  formatLongDate,
  formatMonth,
  monthGrid,
  shiftDate,
  shiftMonth,
  todayKey,
  zoneLabel,
  type SlotDay,
} from "@/lib/booking";

const WEEKDAYS = [
  ["Mon", "Monday"],
  ["Tue", "Tuesday"],
  ["Wed", "Wednesday"],
  ["Thu", "Thursday"],
  ["Fri", "Friday"],
  ["Sat", "Saturday"],
  ["Sun", "Sunday"],
] as const;

/**
 * Calendar, time zone and time list. Shared by the booking flow and the reschedule panel.
 * Pure presentation: the parent owns the data, the chosen date and the chosen start.
 */
export function SlotPicker({
  days,
  status,
  message,
  onRetry,
  timezone,
  onTimezone,
  date,
  onDate,
  value,
  onChange,
  footer,
  hidden,
  inputName = "start",
}: {
  days: SlotDay[];
  status: "loading" | "error" | "ready";
  message?: string;
  onRetry?: () => void;
  timezone: string;
  onTimezone: (zone: string) => void;
  date: string;
  onDate: (date: string) => void;
  value: string;
  onChange: (start: string) => void;
  footer: ReactNode;
  hidden?: boolean;
  inputName?: string;
}) {
  const monthLabelId = useId();
  const zoneId = useId();
  const gridRef = useRef<HTMLDivElement>(null);
  const refocus = useRef(false);
  const open = useMemo(() => new Map(days.map((day) => [day.date, day.slots])), [days]);
  const today = todayKey(timezone);
  const lastDate = days.at(-1)?.date ?? shiftDate(today, 30);
  const firstMonth = today.slice(0, 7);
  const lastMonth = lastDate.slice(0, 7);
  const [month, setMonth] = useState(() => (date || today).slice(0, 7));
  const shownMonth = month < firstMonth ? firstMonth : month > lastMonth ? lastMonth : month;
  const cells = monthGrid(shownMonth);
  const slots = open.get(date) ?? [];
  const zones = BOOKING_TIMEZONES.includes(timezone as (typeof BOOKING_TIMEZONES)[number])
    ? BOOKING_TIMEZONES
    : [timezone, ...BOOKING_TIMEZONES];
  const nextOpen = days.find((day) => day.date > date)?.date;
  const tabDate = cells.some((cell) => cell.date === date)
    ? date
    : (cells.find((cell) => cell.inMonth && open.has(cell.date))?.date ??
      cells.find((cell) => cell.inMonth)?.date ??
      "");

  function pick(next: string) {
    onDate(next);
    setMonth(next.slice(0, 7));
  }

  function onCalendarKey(event: KeyboardEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement;
    const current = target.dataset["date"];
    if (!current) return;
    // Grid pattern: Space chooses the focused day, like Enter does on the link.
    if (event.key === " ") {
      event.preventDefault();
      if (target instanceof HTMLAnchorElement) pick(current);
      return;
    }
    if (event.key === "PageUp" || event.key === "PageDown") {
      const nextMonth = shiftMonth(shownMonth, event.key === "PageUp" ? -1 : 1);
      if (nextMonth < firstMonth || nextMonth > lastMonth) return;
      event.preventDefault();
      refocus.current = true;
      setMonth(nextMonth);
      return;
    }
    const weekday = (new Date(`${current}T00:00:00Z`).getUTCDay() + 6) % 7;
    const delta =
      event.key === "ArrowLeft"
        ? -1
        : event.key === "ArrowRight"
          ? 1
          : event.key === "ArrowUp"
            ? -7
            : event.key === "ArrowDown"
              ? 7
              : event.key === "Home"
                ? -weekday
                : event.key === "End"
                  ? 6 - weekday
                  : 0;
    if (delta === 0) return;
    event.preventDefault();
    let next = shiftDate(current, delta);
    // Home and End stop at the month's edge when the week runs into the next or previous month.
    while ((event.key === "Home" || event.key === "End") && !next.startsWith(shownMonth)) {
      next = shiftDate(next, delta < 0 ? 1 : -1);
    }
    if (!next.startsWith(shownMonth)) return;
    gridRef.current?.querySelector<HTMLElement>(`[data-date="${next}"]`)?.focus();
  }

  // After Page Up or Page Down, the focused day is gone; move focus to the new month's tab stop.
  useEffect(() => {
    if (!refocus.current) return;
    refocus.current = false;
    const grid = gridRef.current;
    const stop =
      grid?.querySelector<HTMLElement>('[data-date][tabindex="0"]') ??
      grid?.querySelector<HTMLElement>("[data-date]");
    stop?.focus();
  }, [shownMonth]);

  return (
    <div className="cp-book__schedule" hidden={hidden}>
      <div className="cp-book__cal" onKeyDown={onCalendarKey}>
        <div className="cp-book__cal-head">
          <h2 id={monthLabelId} className="cp-book__cal-title">
            {formatMonth(shownMonth)}
          </h2>
          <div className="cp-book__cal-navs">
            <button
              type="button"
              className="cp-book__cal-nav"
              aria-label="Previous month"
              disabled={shownMonth <= firstMonth}
              onClick={() => setMonth(shiftMonth(shownMonth, -1))}
            >
              <span className="cp-book__chevron cp-book__chevron--prev" aria-hidden="true" />
            </button>
            <button
              type="button"
              className="cp-book__cal-nav"
              aria-label="Next month"
              disabled={shownMonth >= lastMonth}
              onClick={() => setMonth(shiftMonth(shownMonth, 1))}
            >
              <span className="cp-book__chevron cp-book__chevron--next" aria-hidden="true" />
            </button>
          </div>
        </div>
        <div ref={gridRef} role="grid" aria-labelledby={monthLabelId} aria-busy={status === "loading"}>
          <div role="row" className="cp-book__week">
            {WEEKDAYS.map(([short, long]) => (
              <div key={long} role="columnheader" aria-label={long} className="cp-book__dow">
                {short}
              </div>
            ))}
          </div>
          {chunk(cells, 7).map((week, index) => (
            <div key={week[0]?.date || `pad-${index}`} role="row" className="cp-book__week">
              {week.map((cell, cellIndex) => {
                if (!cell.inMonth || !cell.date) {
                  return <span key={`empty-${index}-${cellIndex}`} role="gridcell" />;
                }
                const available = status === "ready" && open.has(cell.date);
                const isSelected = cell.date === date;
                const day = Number(cell.date.slice(8));
                const label = `${formatLongDate(cell.date)}${available ? ", available" : ", no times"}`;
                if (!available) {
                  return (
                    <span
                      key={cell.date}
                      role="gridcell"
                      tabIndex={-1}
                      data-date={cell.date}
                      aria-disabled="true"
                      aria-label={label}
                      className={status === "loading" ? "cp-book__cell is-loading" : "cp-book__cell is-closed"}
                    >
                      {day}
                    </span>
                  );
                }
                // The cell carries the grid semantics; the link inside is what takes focus and
                // keeps the page working without JavaScript (it reloads with ?date=).
                return (
                  <div key={cell.date} role="gridcell" aria-selected={isSelected}>
                    <a
                      data-date={cell.date}
                      className={isSelected ? "cp-book__cell is-open is-selected" : "cp-book__cell is-open"}
                      href={`/book?date=${cell.date}&tz=${encodeURIComponent(timezone)}`}
                      aria-label={label}
                      tabIndex={cell.date === tabDate ? 0 : -1}
                      onClick={(event) => {
                        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
                          return;
                        }
                        event.preventDefault();
                        pick(cell.date);
                      }}
                    >
                      {day}
                    </a>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <div className="cp-book__zone">
        <label htmlFor={zoneId}>Time zone</label>
        <BookMenu
          id={zoneId}
          value={timezone}
          onValueChange={onTimezone}
          options={zones.map((zone) => ({ value: zone, label: zoneLabel(zone) }))}
        />
      </div>

      <div className="cp-book__times" aria-live="polite">
        <p className="cp-book__times-label">{date ? formatLongDate(date) : "Available times"}</p>
        {status === "loading" ? (
          <div className="cp-book__slots" aria-label="Loading available times">
            {Array.from({ length: 6 }, (_, index) => (
              <span key={index} className="cp-book__slot-skeleton" aria-hidden="true" />
            ))}
          </div>
        ) : status === "error" ? (
          <div className="cp-book__notice" role="alert">
            <p>{message ?? "We couldn't load the calendar."}</p>
            {onRetry ? (
              <button type="button" className="cp-book__back" onClick={onRetry}>
                Try again
              </button>
            ) : null}
          </div>
        ) : days.length === 0 ? (
          <p className="cp-book__note">
            There are no open times in the next few weeks. Please check back soon, or reply to any of our emails.
          </p>
        ) : slots.length === 0 ? (
          <p className="cp-book__note">
            No open times on this day.{" "}
            {nextOpen ? (
              <button type="button" className="cp-book__back cp-book__inline" onClick={() => pick(nextOpen)}>
                Next available: {formatLongDate(nextOpen)}
              </button>
            ) : null}
          </p>
        ) : (
          <fieldset className="cp-book__slots" key={date}>
            <legend className="cp-book__sr">Available times on {formatLongDate(date)}</legend>
            {slots.map((slot) => (
              <label key={slot.start} className="cp-book__slot">
                <input
                  type="radio"
                  name={inputName}
                  value={slot.start}
                  required
                  checked={value === slot.start}
                  onChange={() => onChange(slot.start)}
                />
                <span>{slot.label}</span>
              </label>
            ))}
          </fieldset>
        )}
        {footer}
      </div>
    </div>
  );
}

function chunk<T>(items: T[], size: number): T[][] {
  const rows: T[][] = [];
  for (let index = 0; index < items.length; index += size) rows.push(items.slice(index, index + size));
  return rows;
}
