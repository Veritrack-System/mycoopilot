import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PlusIcon, XIcon } from "lucide-react";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { toast } from "sonner";

import { PageHeader } from "@/components/admin/PageHeader";
import { ConfirmAction } from "@/components/admin/kit/ConfirmAction";
import { PageColumn } from "@/components/admin/kit/PageColumn";
import { EmptyState, LoadError } from "@/components/admin/kit/states";
import { SettingsSection } from "@/components/admin/kit/SettingsSection";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/reui/alert";
import { Badge } from "@/components/reui/badge";
import { Frame, FrameDescription, FrameHeader, FramePanel, FrameTitle } from "@/components/reui/frame";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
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
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { deleteOverride, updateEventType, updateWeeklyHours, upsertOverride } from "@/functions/availability";
import { dayKey, formatClock, formatDay, zoneCity } from "@/lib/date-format";
import { cn } from "@/lib/utils";
import { availabilityQuery, previewQuery } from "./queries";

type AvailabilityTab = "hours" | "overrides" | "rules" | "preview";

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
  const [reminderText, setReminderText] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [removeId, setRemoveId] = useState<string | null>(null);
  const [tab, setTab] = useState<AvailabilityTab>("hours");
  const hoursDirty = rules !== null || timezone !== null;
  const rulesDirty = eventDraft !== null || reminderText !== null;

  useEffect(() => {
    if (!hoursDirty && !rulesDirty) return;
    const onLeave = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onLeave);
    return () => window.removeEventListener("beforeunload", onLeave);
  }, [hoursDirty, rulesDirty]);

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
      setReminderText(null);
      await queryClient.invalidateQueries({ queryKey: ["admin", "availability"] });
    } catch (error) {
      toast.error(error instanceof Error && error.message ? error.message : "That didn't work. Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (query.isError) {
    return (
      <PageColumn>
        <LoadError title="We couldn't load availability." onRetry={() => void query.refetch()} retrying={query.isRefetching} />
      </PageColumn>
    );
  }
  if (query.isPending || !data) {
    return (
      <PageColumn>
        <Skeleton className="h-10" />
        <Skeleton className="h-48" />
        <Skeleton className="h-32" />
        <Skeleton className="h-48" />
      </PageColumn>
    );
  }

  const currentRules = rules ?? data.schedule.rules;
  const event = eventDraft ?? toDraft(data.eventType);

  return (
    <PageColumn>
      <PageHeader
        title="Availability"
        description="Hours, date overrides, and booking rules."
        actions={
          <Badge variant={data.eventType.active ? "success-light" : "warning-light"}>
            {data.eventType.active ? "Accepting bookings" : "Not accepting"}
          </Badge>
        }
      />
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

      <Tabs value={tab} onValueChange={(value) => setTab(value as AvailabilityTab)} className="w-full flex-col gap-4">
        <div className="min-w-0 overflow-x-auto">
          <TabsList>
            <TabsTrigger value="hours">
              Weekly hours
              {hoursDirty ? <span className="text-xs font-normal text-muted-foreground">Unsaved</span> : null}
            </TabsTrigger>
            <TabsTrigger value="overrides">Date overrides</TabsTrigger>
            <TabsTrigger value="rules">
              Booking rules
              {rulesDirty ? <span className="text-xs font-normal text-muted-foreground">Unsaved</span> : null}
            </TabsTrigger>
            <TabsTrigger value="preview">Preview</TabsTrigger>
          </TabsList>
        </div>
        {hoursDirty || rulesDirty ? (
          <p className="text-xs text-muted-foreground">Unsaved edits stay here until you save or reset.</p>
        ) : null}
        <TabsContent value="hours" className="min-w-0">
      <SettingsSection
        title="Weekly hours"
        description="Host timezone and the hours each weekday is open."
        dirty={hoursDirty}
        saving={busy}
        resetLabel="Reset"
        saveLabel="Save changes"
        note={
          hoursDirty
            ? "Unsaved changes. Saving does not move or cancel existing bookings."
            : "Saving hours does not move or cancel existing bookings."
        }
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
          <SettingRow htmlFor="host-zone" label="Timezone" hint="Guests see times in this zone." wide>
            <Input id="host-zone" value={zone} onChange={(event) => setTimezone(event.target.value)} />
          </SettingRow>
          <div className="flex flex-col">
            <div className="hidden pb-1 sm:grid sm:grid-cols-[9.5rem_minmax(0,1fr)] sm:gap-3">
              <span className="text-xs text-muted-foreground">Weekday</span>
              <div className="grid grid-cols-[minmax(0,1fr)_0.75rem_minmax(0,1fr)_4.5rem] gap-2 text-xs text-muted-foreground">
                <span>Start</span>
                <span />
                <span>End</span>
                <span className="sr-only">Actions</span>
              </div>
            </div>
            {DAYS.map((day) => {
              const windows = currentRules.filter((rule) => rule.weekday === day.weekday);
              const on = windows.length > 0;
              return (
                <div
                  key={day.weekday}
                  className="grid grid-cols-1 items-start gap-2 border-t border-border py-3 sm:grid-cols-[9.5rem_minmax(0,1fr)] sm:gap-3"
                >
                  <div className="flex h-8 items-center gap-2">
                    <Switch
                      id={`hours-${day.weekday}`}
                      checked={on}
                      onCheckedChange={(checked) => {
                        const rest = currentRules.filter((rule) => rule.weekday !== day.weekday);
                        setRules(checked ? [...rest, { weekday: day.weekday, startLocal: "09:00", endLocal: "17:00" }] : rest);
                      }}
                    />
                    <Label htmlFor={`hours-${day.weekday}`}>{day.label}</Label>
                  </div>
                  {on ? (
                    <div className="flex min-w-0 flex-col gap-2">
                      {windows.map((window, index) => {
                        const canAdd = index === windows.length - 1 && windows.length < 3;
                        const canRemove = windows.length > 1;
                        return (
                          <div
                            key={`${day.weekday}-${index}`}
                            className="grid grid-cols-[minmax(0,1fr)_0.75rem_minmax(0,1fr)_4.5rem] items-center gap-2"
                          >
                            <Input
                              type="time"
                              className="tabular-nums"
                              value={window.startLocal}
                              aria-label={`${day.label} start ${index + 1}`}
                              onChange={(event) =>
                                replaceWindow(currentRules, day.weekday, index, { startLocal: event.target.value }, setRules)
                              }
                            />
                            <span aria-hidden className="text-center text-sm text-muted-foreground">
                              –
                            </span>
                            <Input
                              type="time"
                              className="tabular-nums"
                              value={window.endLocal}
                              aria-label={`${day.label} end ${index + 1}`}
                              onChange={(event) =>
                                replaceWindow(currentRules, day.weekday, index, { endLocal: event.target.value }, setRules)
                              }
                            />
                            <div className="flex items-center justify-end">
                              {canAdd ? (
                                <IconAction
                                  label={`Add a window on ${day.label}`}
                                  onClick={() =>
                                    setRules([...currentRules, { weekday: day.weekday, startLocal: "13:00", endLocal: "17:00" }])
                                  }
                                >
                                  <PlusIcon />
                                </IconAction>
                              ) : (
                                <span className="size-7 shrink-0" aria-hidden />
                              )}
                              {canRemove ? (
                                <IconAction
                                  label={`Remove ${day.label} window ${index + 1}`}
                                  onClick={() =>
                                    setRules(
                                      currentRules.filter(
                                        (rule, ruleIndex) => ruleIndex !== indexOfWindow(currentRules, day.weekday, index),
                                      ),
                                    )
                                  }
                                >
                                  <XIcon />
                                </IconAction>
                              ) : (
                                <span className="size-7 shrink-0" aria-hidden />
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="flex h-8 items-center text-sm text-muted-foreground">Unavailable</p>
                  )}
                </div>
              );
            })}
          </div>
      </SettingsSection>
        </TabsContent>
        <TabsContent value="overrides" className="min-w-0">

      <SettingsSection
        title="Days off"
        description="Close a date, or set hours for that day only."
        dirty={false}
        saving={busy}
        footer={false}
        onReset={() => {}}
        onSave={() => {}}
        action={
          data.overrides.length > 0 ? (
            <Button type="button" size="sm" variant="outline" onClick={() => setAddOpen(true)}>
              Add date
            </Button>
          ) : null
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
            <div className="flex flex-col gap-3">
              {data.overrides.map((override) => (
                <div key={override.id} className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 flex-col gap-1">
                    <div className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className="text-sm font-medium">{formatDayKey(override.date, zone)}</span>
                      <Badge variant="outline">{override.kind === "closed" ? "Closed" : "Custom hours"}</Badge>
                    </div>
                    <p className="truncate text-xs text-muted-foreground">
                      {[
                        override.kind === "custom"
                          ? override.windows.map((window) => `${window.start}–${window.end}`).join(", ")
                          : "Weekly hours do not apply",
                        override.note,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  <Button type="button" size="sm" variant="ghost" className="shrink-0" onClick={() => setRemoveId(override.id)}>
                    Delete
                  </Button>
                </div>
              ))}
            </div>
          )}
      </SettingsSection>
        </TabsContent>
        <TabsContent value="rules" className="min-w-0">
      <SettingsSection
        title="Discovery call"
        description="How the public page offers times."
        dirty={eventDraft !== null || reminderText !== null}
        saving={busy}
        readOnly={!data.canEditEventType}
        note="Saving settings does not move or cancel existing bookings."
        onReset={() => {
          setEventDraft(null);
          setReminderText(null);
        }}
        onSave={() =>
          void step(async () => {
            await updateEventType({
              data: {
                id: data.eventType.id,
                ...event,
                reminderOffsetsMin: reminderText === null ? event.reminderOffsetsMin : parseReminders(reminderText),
              },
            });
            toast.success("Discovery call saved");
          })
        }
      >
          <div className="flex flex-col gap-3">
            <SettingRow label="Open for booking" hint="Guests can book while this is on." inline>
              <Switch
                size="sm"
                checked={event.active}
                disabled={!data.canEditEventType}
                onCheckedChange={(checked) => setEventDraft({ ...event, active: checked })}
                aria-label="Open for booking"
              />
            </SettingRow>
            <SettingRow htmlFor="event-title" label="Title" hint="Shown on the public booking page." wide>
              <Input
                id="event-title"
                value={event.title}
                disabled={!data.canEditEventType}
                onChange={(input) => setEventDraft({ ...event, title: input.target.value })}
              />
            </SettingRow>
          </div>
          <Separator />
          <div className="flex flex-col gap-3">
            <p className="text-xs font-medium text-muted-foreground">Length</p>
            <NumberRow
              id="event-duration"
              label="Minutes"
              hint="How long the call lasts."
              value={event.durationMin}
              disabled={!data.canEditEventType}
              onChange={(value) => setEventDraft({ ...event, durationMin: value })}
            />
            <NumberRow
              id="event-step"
              label="Start every"
              hint="Minutes between offered start times."
              value={event.slotStepMin}
              disabled={!data.canEditEventType}
              onChange={(value) => setEventDraft({ ...event, slotStepMin: value })}
            />
          </div>
          <Separator />
          <div className="flex flex-col gap-3">
            <p className="text-xs font-medium text-muted-foreground">Gaps</p>
            <NumberRow
              id="event-before"
              label="Buffer before"
              hint="Quiet minutes before the call."
              value={event.bufferBeforeMin}
              disabled={!data.canEditEventType}
              onChange={(value) => setEventDraft({ ...event, bufferBeforeMin: value })}
            />
            <NumberRow
              id="event-after"
              label="Buffer after"
              hint="Quiet minutes after the call."
              value={event.bufferAfterMin}
              disabled={!data.canEditEventType}
              onChange={(value) => setEventDraft({ ...event, bufferAfterMin: value })}
            />
          </div>
          <Separator />
          <div className="flex flex-col gap-3">
            <p className="text-xs font-medium text-muted-foreground">Booking window</p>
            <NumberRow
              id="event-notice"
              label="Minimum notice"
              hint="Minutes before a guest can book."
              value={event.minNoticeMin}
              disabled={!data.canEditEventType}
              onChange={(value) => setEventDraft({ ...event, minNoticeMin: value })}
            />
            <NumberRow
              id="event-horizon"
              label="Days ahead"
              hint="How far out the page offers times."
              value={event.horizonDays}
              disabled={!data.canEditEventType}
              onChange={(value) => setEventDraft({ ...event, horizonDays: value })}
            />
            <NumberRow
              id="event-cap"
              label="Daily cap"
              hint="Calls per day. 0 means no limit."
              value={event.dailyCap ?? 0}
              disabled={!data.canEditEventType}
              onChange={(value) => setEventDraft({ ...event, dailyCap: value < 1 ? null : value })}
            />
          </div>
          <Separator />
          <div className="flex flex-col gap-3">
            <p className="text-xs font-medium text-muted-foreground">Changes and reminders</p>
            <NumberRow
              id="event-cancel"
              label="Cancel cutoff"
              hint="Minutes before the start."
              value={event.cancelCutoffMin}
              disabled={!data.canEditEventType}
              onChange={(value) => setEventDraft({ ...event, cancelCutoffMin: value })}
            />
            <NumberRow
              id="event-reschedule"
              label="Reschedule cutoff"
              hint="Minutes before the start."
              value={event.rescheduleCutoffMin}
              disabled={!data.canEditEventType}
              onChange={(value) => setEventDraft({ ...event, rescheduleCutoffMin: value })}
            />
            <SettingRow htmlFor="reminders" label="Reminders" hint="Minutes before the call, separated by commas." wide>
              <Input
                id="reminders"
                inputMode="numeric"
                placeholder="1440, 60"
                value={reminderText ?? event.reminderOffsetsMin.join(", ")}
                disabled={!data.canEditEventType}
                onChange={(input) => setReminderText(input.target.value)}
              />
            </SettingRow>
          </div>
      </SettingsSection>
        </TabsContent>
        <TabsContent value="preview" className="min-w-0">
      <Frame spacing="sm">
        <FrameHeader>
          <FrameTitle>Next 7 days</FrameTitle>
          <FrameDescription>
            {preview.data ? `Saved hours, ${zoneCity(preview.data.hostTimezone)} time.` : "Saved hours for the coming week."}
          </FrameDescription>
        </FrameHeader>
        <FramePanel>
          {rules !== null || timezone !== null ? (
            <p className="text-xs text-muted-foreground">Save weekly hours to refresh this.</p>
          ) : null}
          {preview.isPending ? <Skeleton className="h-24" /> : null}
          {preview.isError ? (
            <LoadError
              title="We couldn't load the preview."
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
              <div className="flex flex-col gap-4">
                {preview.data.days.map((day) => (
                  <div key={day.date} className="flex min-w-0 flex-col gap-2">
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="text-sm font-medium">{formatDayKey(day.date, preview.data.hostTimezone)}</p>
                      <p className="text-xs text-muted-foreground tabular-nums">
                        {day.starts.length} {day.starts.length === 1 ? "time" : "times"}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-x-3 gap-y-1">
                      {day.starts.map((start) => (
                        <span key={start} className="text-sm tabular-nums">
                          {formatClock(start, preview.data.hostTimezone)}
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
        </TabsContent>
      </Tabs>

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

function IconAction({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button type="button" size="icon-sm" variant="ghost" aria-label={label} onClick={onClick}>
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

function SettingRow({
  label,
  hint,
  htmlFor,
  wide = false,
  inline = false,
  children,
}: {
  label: string;
  hint?: string;
  htmlFor?: string;
  /** Text fields use the wider control column. */
  wide?: boolean;
  /** Switch rows stay on one line at every width. */
  inline?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-6",
        inline ? "flex flex-row items-center justify-between" : "flex flex-col",
      )}
    >
      <div className="flex min-w-0 flex-col gap-0.5">
        {htmlFor ? <Label htmlFor={htmlFor}>{label}</Label> : <span className="text-sm font-medium">{label}</span>}
        {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      </div>
      <div className={cn("min-w-0 sm:shrink-0", inline ? "shrink-0" : "w-full", wide ? "sm:w-64" : "sm:w-28")}>{children}</div>
    </div>
  );
}

function NumberRow({
  id,
  label,
  hint,
  value,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  hint: string;
  value: number;
  disabled: boolean;
  onChange: (value: number) => void;
}) {
  return (
    <SettingRow htmlFor={id} label={label} hint={hint}>
      <Input
        id={id}
        type="number"
        className="tabular-nums"
        value={String(value)}
        disabled={disabled}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </SettingRow>
  );
}

function formatDayKey(value: string, timeZone: string) {
  return formatDay(`${value.slice(0, 10)}T12:00:00Z`, timeZone);
}

function parseReminders(value: string) {
  return value
    .split(",")
    .map((part) => Number(part.trim()))
    .filter((part) => Number.isInteger(part) && part > 0);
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
