import { useNavigate, useRouterState, useSearch } from "@tanstack/react-router";
import { type FormEvent, type KeyboardEvent, type MouseEvent, useEffect, useId, useRef, useState } from "react";

import {
  TEAM_SIZES,
  formatLongDate,
  formatMonth,
  formatSlotLabel,
  isTimeZone,
  monthGrid,
  shiftDate,
  shiftMonth,
  todayKey,
  zoneLabel,
} from "@/lib/booking";

type Day = { date: string; slots: { start: string; label: string }[] };

const WEEKDAYS = [
  ["Mon", "Monday"],
  ["Tue", "Tuesday"],
  ["Wed", "Wednesday"],
  ["Thu", "Thursday"],
  ["Fri", "Friday"],
  ["Sat", "Saturday"],
  ["Sun", "Sunday"],
] as const;

export function BookingSchedule({
  event,
  timezone,
  verified,
  days,
  zones,
  selected,
  idempotencyKey,
  step,
  onStep,
}: {
  event: { slug: string; durationMin: number };
  timezone: string;
  verified: boolean;
  days: Day[];
  zones: readonly string[];
  selected: string;
  idempotencyKey: string;
  step: 1 | 2;
  onStep: (step: 1 | 2) => void;
}) {
  const navigate = useNavigate();
  const search = useSearch({ from: "/book/" });
  const pending = useRouterState({ select: (state) => state.status === "pending" });
  const monthLabelId = useId();
  const gridRef = useRef<HTMLDivElement>(null);
  const [month, setMonth] = useState(() => selected.slice(0, 7));
  const [start, setStart] = useState("");
  const [zoneChoice, setZoneChoice] = useState(timezone);
  const open = new Map(days.map((day) => [day.date, day.slots]));
  const rangeStart = todayKey(timezone);
  const rangeEnd = shiftDate(rangeStart, 30);
  const firstMonth = rangeStart.slice(0, 7);
  const lastMonth = rangeEnd.slice(0, 7);
  const cells = monthGrid(month);
  const day = open.get(selected);
  const slots = day ?? [];
  const chosen = slots.find((slot) => slot.start === start);
  const endLabel = chosen
    ? formatSlotLabel(
        new Date(new Date(chosen.start).getTime() + event.durationMin * 60_000).toISOString(),
        timezone,
      )
    : "";
  const whenLabel = chosen ? `${chosen.label}–${endLabel}` : "Select a time";
  const tabDate = cells.some((cell) => cell.date === selected)
    ? selected
    : (cells.find((cell) => cell.inMonth && open.has(cell.date))?.date ??
      cells.find((cell) => cell.inMonth)?.date ??
      "");

  useEffect(() => {
    setMonth(selected.slice(0, 7));
    setStart("");
  }, [selected]);

  useEffect(() => {
    setZoneChoice(timezone);
  }, [timezone]);

  useEffect(() => {
    if (search.tz) return;
    const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!isTimeZone(detected) || detected === timezone) return;
    void navigate({
      to: "/book",
      search: {
        ...(selected ? { date: selected } : {}),
        tz: detected,
        ...(search.error ? { error: search.error } : {}),
      },
      replace: true,
    });
  }, [navigate, search.error, search.tz, selected, timezone]);

  function onZone(next: string) {
    if (next === timezone) return;
    setZoneChoice(next);
    void navigate({
      to: "/book",
      search: { ...(selected ? { date: selected } : {}), tz: next },
    });
  }

  function onCalendarKey(event: KeyboardEvent<HTMLDivElement>) {
    const current = (event.target as HTMLElement).dataset["date"];
    if (!current) return;
    if (event.key === "PageUp" || event.key === "PageDown") {
      const nextMonth = shiftMonth(month, event.key === "PageUp" ? -1 : 1);
      if (nextMonth < firstMonth || nextMonth > lastMonth) return;
      event.preventDefault();
      setMonth(nextMonth);
      return;
    }
    const delta =
      event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : event.key === "ArrowUp" ? -7 : event.key === "ArrowDown" ? 7 : 0;
    if (delta === 0) return;
    event.preventDefault();
    const next = shiftDate(current, delta);
    if (!next.startsWith(month)) return;
    gridRef.current?.querySelector<HTMLElement>(`[data-date="${next}"]`)?.focus();
  }

  function continueToDetails() {
    if (!chosen) return;
    onStep(2);
    requestAnimationFrame(() => document.getElementById("booking-name")?.focus());
  }

  return (
    <>
      <noscript>
        <style>{".cp-book__details[hidden]{display:grid !important}.cp-book__continue{display:none !important}"}</style>
      </noscript>
      <form
        className="cp-book__form"
        method="post"
        action="/api/booking"
        onSubmit={(event: FormEvent<HTMLFormElement>) => {
          if (step !== 2) event.preventDefault();
        }}
      >
        <input type="hidden" name="event" value={event.slug} />
        <input type="hidden" name="timezone" value={timezone} />
        <input type="hidden" name="date" value={selected} />
        <input type="hidden" name="idempotencyKey" value={idempotencyKey} />

        <div className="cp-book__schedule" hidden={step !== 1}>
          <div
            className="cp-book__cal"
            onKeyDown={onCalendarKey}
          >
            <div className="cp-book__cal-head">
              <h2 id={monthLabelId} className="cp-book__cal-title">
                {formatMonth(month)}
              </h2>
              <div className="cp-book__cal-navs">
                <button
                  type="button"
                  className="cp-book__cal-nav"
                  aria-label="Previous month"
                  disabled={month <= firstMonth}
                  onClick={() => setMonth(shiftMonth(month, -1))}
                >
                  <span className="cp-book__chevron cp-book__chevron--prev" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="cp-book__cal-nav"
                  aria-label="Next month"
                  disabled={month >= lastMonth}
                  onClick={() => setMonth(shiftMonth(month, 1))}
                >
                  <span className="cp-book__chevron cp-book__chevron--next" aria-hidden="true" />
                </button>
              </div>
            </div>
            <div ref={gridRef} role="grid" aria-labelledby={monthLabelId}>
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
                    const available = open.has(cell.date);
                    const inRange = cell.date >= rangeStart && cell.date <= rangeEnd;
                    const isSelected = cell.date === selected;
                    const label = `${formatLongDate(cell.date)}${available ? ", available" : ", unavailable"}`;
                    if (!available || !inRange) {
                      return (
                        <span
                          key={cell.date}
                          role="gridcell"
                          tabIndex={-1}
                          data-date={cell.date}
                          aria-disabled="true"
                          aria-label={label}
                          className="cp-book__cell is-closed"
                        >
                          {Number(cell.date.slice(8))}
                        </span>
                      );
                    }
                    return (
                      <a
                        key={cell.date}
                        role="gridcell"
                        data-date={cell.date}
                        className={isSelected ? "cp-book__cell is-open is-selected" : "cp-book__cell is-open"}
                        href={`/book?date=${cell.date}&tz=${encodeURIComponent(timezone)}`}
                        aria-current={isSelected ? "date" : undefined}
                        aria-selected={isSelected}
                        aria-label={label}
                        tabIndex={cell.date === tabDate ? 0 : -1}
                        onClick={(event: MouseEvent<HTMLAnchorElement>) => {
                          if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                          event.preventDefault();
                          void navigate({ to: "/book", search: { date: cell.date, tz: timezone } });
                        }}
                      >
                        {Number(cell.date.slice(8))}
                      </a>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>

          <div className="cp-book__times" aria-busy={pending}>
            <div className="cp-book__times-bar">
              <p className="cp-book__times-label">Available times</p>
              <label className="cp-book__zone">
                Time zone
                <select value={zoneChoice} onChange={(event) => onZone(event.target.value)}>
                  {zones.map((zone) => (
                    <option key={zone} value={zone}>
                      {zoneLabel(zone)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <p className="cp-book__note">
              {pending
                ? "Checking the calendar."
                : verified
                  ? "Times are checked against the host calendar."
                  : "These times follow published hours. The host calendar is not connected yet, so a time can still be declined."}
            </p>
            {slots.length === 0 ? (
              <p className="cp-book__note">No open times on this day.</p>
            ) : (
              <fieldset className="cp-book__slots" key={selected}>
                <legend className="cp-book__sr">Available times</legend>
                {slots.map((slot) => (
                  <label key={slot.start} className="cp-book__slot">
                    <input
                      type="radio"
                      name="start"
                      value={slot.start}
                      required
                      checked={start === slot.start}
                      onChange={() => setStart(slot.start)}
                    />
                    <span>{slot.label}</span>
                  </label>
                ))}
              </fieldset>
            )}
            <div className="cp-book__summary">
              <p>
                <strong>{selected ? formatLongDate(selected) : "Choose a date"}</strong>
                <span>
                  {whenLabel}
                  {" · "}
                  {event.durationMin} minutes
                  {" · "}
                  {zoneLabel(timezone)}
                </span>
              </p>
              <button
                className="cp-btn cp-btn--on-light cp-book__continue"
                type="button"
                disabled={!chosen}
                onClick={continueToDetails}
              >
                Continue
              </button>
            </div>
          </div>
        </div>

        <div className="cp-book__details" id="booking-details" hidden={step !== 2}>
          <aside className="cp-book__appointment">
            <p className="cp-book__appointment-date">{selected ? formatLongDate(selected) : "Choose a date"}</p>
            <p>{whenLabel}</p>
            <p>
              {event.durationMin} minutes
              <span aria-hidden="true"> · </span>
              {zoneLabel(timezone)}
            </p>
            <button type="button" className="cp-book__back" onClick={() => onStep(1)}>
              Change time
            </button>
          </aside>
          <div className="cp-book__fields">
            <div className="cp-book__row">
              <label>
                Full name
                <input id="booking-name" name="name" type="text" autoComplete="name" required maxLength={120} />
              </label>
              <label>
                Work email
                <input name="email" type="email" autoComplete="email" required maxLength={200} />
              </label>
            </div>
            <div className="cp-book__row">
              <label>
                Company
                <input name="company" type="text" autoComplete="organization" required maxLength={160} />
              </label>
              <label>
                Role
                <input name="role" type="text" maxLength={120} />
              </label>
            </div>
            <label>
              Team size
              <select name="teamSize" defaultValue="">
                <option value="">Prefer not to say</option>
                {TEAM_SIZES.map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
            </label>
            <label>
              What should we look at?
              <textarea name="prompt" required maxLength={1000} />
            </label>
            <label className="cp-book__check">
              <input type="checkbox" name="privacy" value="yes" required />
              <span>COOPilot can use these details to arrange this call.</span>
            </label>
            <button className="cp-btn cp-btn--on-light cp-btn--lg cp-book__submit" type="submit">
              Request this time
            </button>
          </div>
        </div>
      </form>
    </>
  );
}

function chunk<T>(items: T[], size: number): T[][] {
  const rows: T[][] = [];
  for (let index = 0; index < items.length; index += size) rows.push(items.slice(index, index + size));
  return rows;
}
