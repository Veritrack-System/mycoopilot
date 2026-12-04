import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, useSyncExternalStore } from "react";
import { toast } from "sonner";

import { PageHeader } from "@/components/admin/PageHeader";
import { Alert, AlertDescription, AlertTitle } from "@/components/reui/alert";
import { Frame, FrameFooter, FrameHeader, FramePanel, FrameTitle } from "@/components/reui/frame";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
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
      <div className="flex flex-col gap-6">
        <Skeleton className="h-10" />
        <Skeleton className="h-48" />
        <Skeleton className="h-32" />
        <Skeleton className="h-48" />
      </div>
    );
  }
  if (query.isError || !data) {
    return (
      <Alert variant="destructive">
        <AlertTitle>Availability didn't load</AlertTitle>
        <AlertDescription>Check your connection and try again.</AlertDescription>
        <Button type="button" size="sm" variant="outline" onClick={() => void query.refetch()}>
          Retry
        </Button>
      </Alert>
    );
  }

  const currentRules = rules ?? data.schedule.rules;
  const event = eventDraft ?? toDraft(data.eventType);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Availability" description="Hours, days off, and the discovery call. Existing bookings stay put." />
      {data.calendar.status !== "connected" ? (
        <Alert variant="warning">
          <AlertTitle>Bookings can't check your calendar</AlertTitle>
          <AlertDescription>Connect Google Calendar so busy time is blocked out.</AlertDescription>
          <Button type="button" size="sm" variant="outline" asChild>
            <a href="/connect">Connect</a>
          </Button>
        </Alert>
      ) : null}

      <Frame spacing="sm">
        <FrameHeader>
          <FrameTitle>Weekly hours</FrameTitle>
        </FrameHeader>
        <FramePanel className="flex flex-col gap-4">
          <Field>
            <FieldLabel htmlFor="host-zone">Timezone</FieldLabel>
            <Input id="host-zone" value={zone} onChange={(event) => setTimezone(event.target.value)} />
          </Field>
          {DAYS.map((day) => {
            const windows = currentRules.filter((rule) => rule.weekday === day.weekday);
            const on = windows.length > 0;
            return (
              <div key={day.weekday} className="flex flex-col gap-2">
                <div className="flex items-center gap-2">
                  <Switch
                    checked={on}
                    onCheckedChange={(checked) => {
                      const rest = currentRules.filter((rule) => rule.weekday !== day.weekday);
                      setRules(checked ? [...rest, { weekday: day.weekday, startLocal: "09:00", endLocal: "17:00" }] : rest);
                    }}
                    aria-label={day.label}
                  />
                  <span className="text-sm">{day.label}</span>
                </div>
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
                {on && windows.length < 3 ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setRules([...currentRules, { weekday: day.weekday, startLocal: "13:00", endLocal: "17:00" }])}
                  >
                    Add window
                  </Button>
                ) : null}
              </div>
            );
          })}
        </FramePanel>
        <FrameFooter className="flex flex-col items-start gap-2">
          <Button
            type="button"
            size="sm"
            disabled={busy}
            onClick={() =>
              void step(async () => {
                await updateWeeklyHours({ data: { scheduleId: data.schedule.id, timezone: zone, rules: currentRules } });
                toast.success("Weekly hours saved");
              })
            }
          >
            Save hours
          </Button>
          <p className="text-xs text-muted-foreground">Saving hours does not move or cancel existing bookings.</p>
        </FrameFooter>
      </Frame>

      <Frame spacing="sm">
        <FrameHeader>
          <FrameTitle>Days off and special hours</FrameTitle>
        </FrameHeader>
        <FramePanel className="flex flex-col gap-3">
          {data.overrides.length === 0 ? (
            <p className="text-sm text-muted-foreground">No days off yet.</p>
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
          <Button type="button" size="sm" variant="outline" onClick={() => setAddOpen(true)}>
            Add date
          </Button>
        </FramePanel>
      </Frame>

      <Frame spacing="sm">
        <FrameHeader>
          <FrameTitle>Discovery call</FrameTitle>
        </FrameHeader>
        <FramePanel className="flex flex-col gap-4">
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
        </FramePanel>
        <FrameFooter className="flex flex-col items-start gap-2">
          <Button
            type="button"
            size="sm"
            disabled={busy || !data.canEditEventType}
            onClick={() =>
              void step(async () => {
                await updateEventType({ data: { id: data.eventType.id, ...event } });
                toast.success("Discovery call saved");
              })
            }
          >
            Save discovery call
          </Button>
          <p className="text-xs text-muted-foreground">Saving settings does not move or cancel existing bookings.</p>
        </FrameFooter>
      </Frame>

      <Frame spacing="sm">
        <FrameHeader>
          <FrameTitle>Live preview</FrameTitle>
        </FrameHeader>
        <FramePanel>
          {preview.isPending ? <Skeleton className="h-24" /> : null}
          {preview.isError ? (
            <Alert variant="destructive">
              <AlertTitle>Preview didn't load</AlertTitle>
              <AlertDescription>The saved hours are unchanged.</AlertDescription>
              <Button type="button" size="sm" variant="outline" onClick={() => void preview.refetch()}>
                Retry
              </Button>
            </Alert>
          ) : null}
          {preview.data ? (
            preview.data.days.length === 0 ? (
              <p className="text-sm text-muted-foreground">No open times in the next 7 days.</p>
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
      <AlertDialog open={removeId !== null} onOpenChange={(open) => !open && setRemoveId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove this date?</AlertDialogTitle>
            <AlertDialogDescription>The weekly hours apply again. Existing bookings stay put.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Keep it</AlertDialogCancel>
            <Button
              type="button"
              size="sm"
              disabled={busy || !removeId}
              onClick={() =>
                void step(async () => {
                  if (!removeId) return;
                  await deleteOverride({ data: { id: removeId } });
                  setRemoveId(null);
                  toast.success("Date removed");
                })
              }
            >
              Delete
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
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
  const today = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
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
