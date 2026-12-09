import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, useSyncExternalStore } from "react";
import { toast } from "sonner";

import { PageHeader } from "@/components/admin/PageHeader";
import { ConfirmAction } from "@/components/admin/kit/ConfirmAction";
import { PageColumn } from "@/components/admin/kit/PageColumn";
import { EmptyState, LoadError } from "@/components/admin/kit/states";
import { SettingsSection } from "@/components/admin/kit/SettingsSection";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/reui/alert";
import { Frame, FrameHeader, FramePanel, FrameTitle } from "@/components/reui/frame";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { deleteOverride, updateEventType, updateWeeklyHours, upsertOverride } from "@/functions/availability";
import { dayKey } from "@/lib/date-format";
import { formatHostTime } from "../bookings/format";
import { availabilityQuery, previewQuery } from "./queries";

const DAYS = [
  { weekday: 1, label: "Monday" },
  { weekday: 2, label: "Tuesday" },
  { weekday: 3, label: "Wednesday" },
  { weekday: 4, label: "Thursday" },
  { weekday: 5, label: "Friday" },
  { weekday: 6, label: "Saturday" },
  { weekday: 0, label: "Sunday" },
] as const;

type Window = { startLocal: string; endLocal: string };
type Rule = Window & { weekday: number };

function noSubscribe() {
  return () => {};
}

export function AvailabilityPage() {
  const query = useQuery(availabilityQuery());
  const queryClient = useQueryClient();
  const hydrated = useSyncExternalStore(noSubscribe, () => true, () => false);
  const [busy, setBusy] = useState(false);
  const [rules, setRules] = useState<Rule[] | null>(null);
  const [timezone, setTimezone] = useState<string | null>(null);
  const [eventDraft, setEventDraft] = useState<EventDraft | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [removeId, setRemoveId] = useState<string | null>(null);

  const data = query.data;
  const zone = timezone ?? data?.schedule.timezone ?? "Europe/London";
  const range = hydrated && data ? weekRange(data.schedule.timezone) : { from: "", to: "" };
  const preview = useQuery({ ...previewQuery(range.from, range.to), enabled: hydrated && Boolean(data) });

  async function step(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    try {
      await action();
      setRules(null);
      setTimezone(null);
      setEventDraft(null);
      await queryClient.invalidateQueries({ queryKey: ["admin", "availability"] });
    } catch (error) {
      toast.error(error instanceof Error && error.message ? error.message : "That didn't work. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (!hydrated || query.isPending) {
    return (
      <PageColumn>
        <Skeleton className="h-10" />
        <Skeleton className="h-48" />
        <Skeleton className="h-32" />
        <Skeleton className="h-48" />
      </PageColumn>
    );
  }
  if (query.isError || !data) {
    return (
      <PageColumn>
        <LoadError title="Availability didn't load" onRetry={() => void query.refetch()} retrying={query.isRefetching} />
      </PageColumn>
    );
  }

  const currentRules = rules ?? data.schedule.rules;
  const event = eventDraft ?? toDraft(data.eventType);

  return (
    <PageColumn>
      <PageHeader title="Availability" description="Hours, days off, and the discovery call. Existing bookings stay put." />
      {data.calendar.status !== "connected" ? (
        <Alert variant="warning">
          <AlertTitle>Bookings can't check your calendar</AlertTitle>
          <AlertDescription>Connect Google Calendar so busy time is blocked out.</AlertDescription>
          <AlertAction>
            <Button type="button" size="sm" variant="outline" asChild>
              <a href="/connect">Connect</a>
            </Button>
          </AlertAction>
        </Alert>
      ) : null}

      <SettingsSection
        title="Weekly hours"
        description="When discovery calls can be booked."
        dirty={rules !== null || timezone !== null}
        saving={busy}
        note="Saving hours does not move or cancel existing bookings."
        onReset={() => {
          setRules(null);
          setTimezone(null);
        }}
        onSave={() =>
          void step(async () => {
            await updateWeeklyHours({ data: { scheduleId: data.schedule.id, timezone: zone, rules: currentRules } });
            toast.success("Weekly hours saved");
          })
        }
      >
          <Field>
            <FieldLabel htmlFor="host-zone">Timezone</FieldLabel>
            <Input id="host-zone" value={zone} onChange={(event) => setTimezone(event.target.value)} />
          </Field>
          {DAYS.map((day) => {
            const windows = currentRules.filter((rule) => rule.weekday === day.weekday);
            const on = windows.length > 0;
            return (
              <div key={day.weekday} className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
                <div className="flex items-center gap-2 sm:w-36 sm:shrink-0 sm:pt-1">
                  <Switch
                    checked={on}
                    onCheckedChange={(checked) => {
                      const rest = currentRules.filter((rule) => rule.weekday !== day.weekday);
                      setRules(checked ? [...rest, { weekday: day.weekday, startLocal: "09:00", endLocal: "17:00" }] : rest);
                    }}
                    aria-label={day.label}
                  />
                  <span className="text-sm font-medium">{day.label}</span>
                </div>
                {on ? (
                  <div className="flex min-w-0 flex-col gap-2">
                    {windows.map((window, index) => (
                      <div key={`${day.weekday}-${index}`} className="flex flex-wrap items-center gap-2">
                        <Input
                          type="time"
                          className="w-36"
                          value={window.startLocal}
                          aria-label={`${day.label} start ${index + 1}`}
                          onChange={(event) => replaceWindow(currentRules, day.weekday, index, { startLocal: event.target.value }, setRules)}
                        />
                        <Input
                          type="time"
                          className="w-36"
                          value={window.endLocal}
                          aria-label={`${day.label} end ${index + 1}`}
                          onChange={(event) => replaceWindow(currentRules, day.weekday, index, { endLocal: event.target.value }, setRules)}
                        />
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            setRules(currentRules.filter((rule, ruleIndex) => ruleIndex !== indexOfWindow(currentRules, day.weekday, index)))
                          }
                        >
                          Remove
                        </Button>
                      </div>
                    ))}
                    {windows.length < 3 ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="self-start"
                        onClick={() => setRules([...currentRules, { weekday: day.weekday, startLocal: "13:00", endLocal: "17:00" }])}
                      >
                        Add window
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
      </SettingsSection>

      <SettingsSection
        title="Days off and special hours"
        description="Closed days and one-off hours."
        dirty={false}
        saving={busy}
        note="Existing bookings stay put."
        onReset={() => {}}
        onSave={() => {}}
        action={
          <Button type="button" size="sm" variant="outline" onClick={() => setAddOpen(true)}>
            Add date
          </Button>
        }
      >
          {data.overrides.length === 0 ? (
            <EmptyState
              title="No days off yet"
              description="Add a date to close it or set special hours."
              action={
                <Button type="button" size="sm" onClick={() => setAddOpen(true)}>
                  Add date
                </Button>
              }
            />
          ) : (
            data.overrides.map((override) => (
              <div key={override.id} className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm">
                  {override.date} · {override.kind === "closed" ? "Closed" : "Custom hours"}
                  {override.note ? ` · ${override.note}` : ""}
                </p>
                <Button type="button" size="sm" variant="outline" onClick={() => setRemoveId(override.id)}>
                  Delete
                </Button>
              </div>
            ))
          )}
      </SettingsSection>

      <SettingsSection
        title="Discovery call"
        description="Length, notice and how the public page offers times."
        dirty={eventDraft !== null}
        saving={busy}
        readOnly={!data.canEditEventType}
        note="Saving settings does not move or cancel existing bookings."
        onReset={() => setEventDraft(null)}
        onSave={() =>
          void step(async () => {
            await updateEventType({ data: { id: data.eventType.id, ...event } });
            toast.success("Discovery call saved");
          })
        }
      >
          <Field>
            <FieldLabel htmlFor="event-title">Title</FieldLabel>
            <Input id="event-title" value={event.title} disabled={!data.canEditEventType} onChange={(input) => setEventDraft({ ...event, title: input.target.value })} />
          </Field>
          <p className="text-xs text-muted-foreground">Length</p>
          <div className="flex flex-wrap gap-3">
            <NumberField label="Minutes" value={event.durationMin} disabled={!data.canEditEventType} onChange={(value) => setEventDraft({ ...event, durationMin: value })} />
            <NumberField label="Step" value={event.slotStepMin} disabled={!data.canEditEventType} onChange={(value) => setEventDraft({ ...event, slotStepMin: value })} />
          </div>
          <p className="text-xs text-muted-foreground">Gaps</p>
          <div className="flex flex-wrap gap-3">
            <NumberField label="Buffer before" value={event.bufferBeforeMin} disabled={!data.canEditEventType} onChange={(value) => setEventDraft({ ...event, bufferBeforeMin: value })} />
            <NumberField label="Buffer after" value={event.bufferAfterMin} disabled={!data.canEditEventType} onChange={(value) => setEventDraft({ ...event, bufferAfterMin: value })} />
          </div>
          <p className="text-xs text-muted-foreground">Notice and range</p>
          <div className="flex flex-wrap gap-3">
            <NumberField label="Minimum notice" value={event.minNoticeMin} disabled={!data.canEditEventType} onChange={(value) => setEventDraft({ ...event, minNoticeMin: value })} />
            <NumberField label="Days ahead" value={event.horizonDays} disabled={!data.canEditEventType} onChange={(value) => setEventDraft({ ...event, horizonDays: value })} />
          </div>
          <p className="text-xs text-muted-foreground">Limits</p>
          <NumberField
            label="Daily cap"
            value={event.dailyCap ?? 0}
            disabled={!data.canEditEventType}
            onChange={(value) => setEventDraft({ ...event, dailyCap: value < 1 ? null : value })}
          />
          <p className="text-xs text-muted-foreground">Cutoffs</p>
          <div className="flex flex-wrap gap-3">
            <NumberField label="Cancel cutoff" value={event.cancelCutoffMin} disabled={!data.canEditEventType} onChange={(value) => setEventDraft({ ...event, cancelCutoffMin: value })} />
            <NumberField label="Reschedule cutoff" value={event.rescheduleCutoffMin} disabled={!data.canEditEventType} onChange={(value) => setEventDraft({ ...event, rescheduleCutoffMin: value })} />
          </div>
          <p className="text-xs text-muted-foreground">Reminders</p>
          <div className="flex items-center gap-2">
            <Switch
              checked={event.active}
              disabled={!data.canEditEventType}
              onCheckedChange={(checked) => setEventDraft({ ...event, active: checked })}
              aria-label="Discovery call is open"
            />
            <span className="text-sm">Open for booking</span>
          </div>
          <Field>
            <FieldLabel htmlFor="reminders">Reminder minutes, comma separated</FieldLabel>
            <Input
              id="reminders"
              value={event.reminderOffsetsMin.join(", ")}
              disabled={!data.canEditEventType}
              onChange={(input) =>
                setEventDraft({
                  ...event,
                  reminderOffsetsMin: input.target.value
                    .split(",")
                    .map((part) => Number(part.trim()))
                    .filter((value) => Number.isInteger(value) && value > 0),
                })
              }
            />
          </Field>
      </SettingsSection>

      <Frame spacing="sm">
        <FrameHeader>
          <FrameTitle>Live preview</FrameTitle>
        </FrameHeader>
        <FramePanel>
          {preview.isPending ? <Skeleton className="h-24" /> : null}
          {preview.isError ? (
            <LoadError
              title="Preview didn't load"
              description="The saved hours are unchanged."
              onRetry={() => void preview.refetch()}
              retrying={preview.isRefetching}
            />
          ) : null}
          {preview.data ? (
            preview.data.days.length === 0 ? (
              <EmptyState
                title="No open times in the next 7 days"
                description="Adjust the weekly hours if this week should have calls."
                action={
                  <Button type="button" size="sm" variant="outline" onClick={() => void preview.refetch()}>
                    Refresh
                  </Button>
                }
              />
            ) : (
              <div className="flex flex-col gap-3">
                {preview.data.days.map((day) => (
                  <div key={day.date} className="flex flex-col gap-1">
                    <p className="text-xs text-muted-foreground">{day.date}</p>
                    <div className="flex flex-wrap gap-2">
                      {day.starts.map((start) => (
                        <span key={start} className="text-sm">
                          {formatHostTime(start, preview.data.hostTimezone)}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : null}
        </FramePanel>
      </Frame>

      <OverrideDialog
        open={addOpen}
        busy={busy}
        onOpenChange={setAddOpen}
        onSave={(input) =>
          void step(async () => {
            await upsertOverride({ data: { scheduleId: data.schedule.id, ...input } });
            setAddOpen(false);
            toast.success("Date saved");
          })
        }
      />
      <ConfirmAction
        open={removeId !== null}
        onOpenChange={(open) => {
          if (!open) setRemoveId(null);
        }}
        title="Remove this date?"
        description="The weekly hours apply again. Existing bookings stay put."
        confirmLabel="Delete"
        destructive
        onConfirm={async () => {
          if (!removeId) return false;
          await deleteOverride({ data: { id: removeId } });
          toast.success("Date removed");
          await queryClient.invalidateQueries({ queryKey: ["admin", "availability"] });
          return true;
        }}
      />
    </PageColumn>
  );
}

type EventDraft = {
  title: string;
  durationMin: number;
  slotStepMin: number;
  bufferBeforeMin: number;
  bufferAfterMin: number;
  minNoticeMin: number;
  horizonDays: number;
  dailyCap: number | null;
  cancelCutoffMin: number;
  rescheduleCutoffMin: number;
  reminderOffsetsMin: number[];
  active: boolean;
};

function toDraft(event: EventDraft): EventDraft {
  return { ...event, reminderOffsetsMin: [...event.reminderOffsetsMin] };
}

function NumberField({
  label,
  value,
  disabled,
  onChange,
}: {
  label: string;
  value: number;
  disabled: boolean;
  onChange: (value: number) => void;
}) {
  return (
    <Field>
      <FieldLabel>{label}</FieldLabel>
      <Input
        type="number"
        value={String(value)}
        disabled={disabled}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </Field>
  );
}

function indexOfWindow(rules: Rule[], weekday: number, nth: number) {
  let seen = 0;
  return rules.findIndex((rule) => {
    if (rule.weekday !== weekday) return false;
    if (seen === nth) return true;
    seen += 1;
    return false;
  });
}

function replaceWindow(
  rules: Rule[],
  weekday: number,
  nth: number,
  patch: Partial<Window>,
  setRules: (rules: Rule[]) => void,
) {
  const index = indexOfWindow(rules, weekday, nth);
  setRules(rules.map((rule, ruleIndex) => (ruleIndex === index ? { ...rule, ...patch } : rule)));
}

function weekRange(timeZone: string) {
  const today = dayKey(new Date(), timeZone);
  return { from: today, to: shiftDay(today, 6) };
}

function shiftDay(key: string, days: number) {
  const [year, month, day] = key.split("-").map(Number);
  const next = new Date(Date.UTC(year ?? 2026, (month ?? 1) - 1, (day ?? 1) + days));
  return next.toISOString().slice(0, 10);
}

function OverrideDialog({
  open,
  busy,
  onOpenChange,
  onSave,
}: {
  open: boolean;
  busy: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (input: { date: string; kind: "closed" | "custom"; windows?: { start: string; end: string }[]; note?: string }) => void;
}) {
  const [date, setDate] = useState("");
  const [kind, setKind] = useState<"closed" | "custom">("closed");
  const [start, setStart] = useState("09:00");
  const [end, setEnd] = useState("17:00");
  const [note, setNote] = useState("");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add date</DialogTitle>
          <DialogDescription>Close a day, or replace that day's hours. Existing bookings stay put.</DialogDescription>
        </DialogHeader>
        <Field>
          <FieldLabel htmlFor="override-date">Date</FieldLabel>
          <Input id="override-date" type="date" value={date} onChange={(event) => setDate(event.target.value)} />
        </Field>
        <div className="flex gap-2">
          <Button type="button" size="sm" variant={kind === "closed" ? "default" : "outline"} onClick={() => setKind("closed")}>
            Closed
          </Button>
          <Button type="button" size="sm" variant={kind === "custom" ? "default" : "outline"} onClick={() => setKind("custom")}>
            Custom hours
          </Button>
        </div>
        {kind === "custom" ? (
          <div className="flex flex-wrap gap-2">
            <Input type="time" value={start} aria-label="Custom start" onChange={(event) => setStart(event.target.value)} />
            <Input type="time" value={end} aria-label="Custom end" onChange={(event) => setEnd(event.target.value)} />
          </div>
        ) : null}
        <Field>
          <FieldLabel htmlFor="override-note">Note</FieldLabel>
          <Input id="override-note" value={note} maxLength={200} onChange={(event) => setNote(event.target.value)} />
        </Field>
        <DialogFooter>
          <Button type="button" size="sm" variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={busy || date.length !== 10}
            onClick={() =>
              onSave({
                date,
                kind,
                ...(kind === "custom" ? { windows: [{ start, end }] } : {}),
                ...(note.trim() ? { note: note.trim() } : {}),
              })
            }
          >
            Save date
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
