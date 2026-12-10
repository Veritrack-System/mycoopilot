import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { PageColumn } from "@/components/admin/kit/PageColumn";
import { SettingsSection } from "@/components/admin/kit/SettingsSection";
import { LoadError } from "@/components/admin/kit/states";
import { PageHeader } from "@/components/admin/PageHeader";
import { Alert, AlertDescription, AlertTitle } from "@/components/reui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import {
  updateAnalyticsSettings,
  updateMeetingSettings,
  updateOrganisation,
  updateRetention,
  updateWebsiteSettings,
} from "@/functions/settings";
import { settingsQuery } from "./queries";

export function SettingsPage() {
  const queryClient = useQueryClient();
  const settings = useQuery(settingsQuery());
  const data = settings.data;

  async function saved(result: { ok: true } | { ok: false; message: string }, success: string) {
    if (!result.ok) {
      toast.error(result.message);
      return false;
    }
    toast.success(success);
    await queryClient.invalidateQueries({ queryKey: ["admin", "settings"] });
    await queryClient.invalidateQueries({ queryKey: ["admin", "content"] });
    return true;
  }

  if (settings.isError) {
    return <LoadError title="We couldn't load settings." onRetry={() => void settings.refetch()} retrying={settings.isRefetching} />;
  }
  if (settings.isPending && !data) {
    return (
      <PageColumn>
        <Skeleton className="h-10 w-48" />
        <Skeleton className="h-32" />
        <Skeleton className="h-32" />
        <Skeleton className="h-48" />
        <Skeleton className="h-32" />
      </PageColumn>
    );
  }
  if (!data) return null;

  return (
    <PageColumn>
      <PageHeader
        title="Settings"
        description="Organisation, website, bookings, analytics and how long data is kept."
        actions={
          <Button variant="outline" size="sm" asChild>
            <Link to="/admin/account">Account settings</Link>
          </Button>
        }
      />
      <NameSection
        name={data.name}
        readOnly={!data.canUpdate}
        onSave={async (name) => saved(await updateOrganisation({ data: { name } }), "Organisation saved")}
      />
      <ApprovalSection
        value={data.requireApproval}
        readOnly={!data.canUpdate}
        onSave={async (requireApproval) =>
          saved(await updateWebsiteSettings({ data: { requireApproval } }), "Website settings saved")
        }
      />
      <MeetingOutcomesSection
        value={data.autoOutcomes}
        meetAccess={data.meetAccess}
        readOnly={!data.canUpdate}
        onSave={async (autoOutcomes) =>
          saved(await updateMeetingSettings({ data: { autoOutcomes } }), "Meeting outcomes saved")
        }
      />
      <AnalyticsSection
        trackingEnabled={data.trackingEnabled}
        hosts={data.allowedHosts}
        readOnly={!data.canAnalytics}
        onSave={async (input) => saved(await updateAnalyticsSettings({ data: input }), "Analytics settings saved")}
      />
      <RetentionSection
        days={data.rawRetentionDays}
        readOnly={!data.canPrivacy}
        onSave={async (rawRetentionDays) =>
          saved(await updateRetention({ data: { rawRetentionDays } }), "Retention saved")
        }
      />
    </PageColumn>
  );
}

function SettingRow({
  label,
  hint,
  htmlFor,
  children,
  align = "field",
}: {
  label: string;
  hint?: string;
  htmlFor?: string;
  children: ReactNode;
  align?: "field" | "end";
}) {
  return (
    <div
      className={
        align === "end"
          ? "flex flex-row items-center justify-between gap-3"
          : "flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-6"
      }
    >
      <div className="flex min-w-0 flex-col gap-0.5">
        {htmlFor ? <Label htmlFor={htmlFor}>{label}</Label> : <span className="text-sm font-medium">{label}</span>}
        {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      </div>
      <div className={align === "end" ? "shrink-0" : "w-full min-w-0 sm:w-64 sm:shrink-0"}>{children}</div>
    </div>
  );
}

function NameSection({ name, readOnly, onSave }: { name: string; readOnly: boolean; onSave: (name: string) => Promise<boolean> }) {
  const [value, setValue] = useState(name);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => setValue(name), [name]);
  return (
    <SettingsSection
      title="Organisation"
      description="The name members see across the admin."
      note="Members see this name across the admin."
      dirty={value !== name}
      saving={saving}
      readOnly={readOnly}
      onReset={() => {
        setValue(name);
        setError("");
      }}
      onSave={() => {
        setSaving(true);
        setError("");
        void onSave(value).then((ok) => {
          setSaving(false);
          if (!ok) setError("Couldn't save. Check the name and try again.");
        });
      }}
    >
      <SettingRow label="Name" htmlFor="org-name" hint="Shown to members in the workspace.">
        <Input id="org-name" value={value} onChange={(event) => setValue(event.target.value)} />
        {error ? <p className="text-xs text-destructive">{error}</p> : null}
      </SettingRow>
    </SettingsSection>
  );
}

function ApprovalSection({
  value,
  readOnly,
  onSave,
}: {
  value: boolean;
  readOnly: boolean;
  onSave: (value: boolean) => Promise<boolean>;
}) {
  const [next, setNext] = useState(value);
  const [saving, setSaving] = useState(false);
  useEffect(() => setNext(value), [value]);
  return (
    <SettingsSection
      title="Website"
      description="When off, editors with Publish can publish straight away."
      note="While this is on, new edits wait for approval."
      dirty={next !== value}
      saving={saving}
      readOnly={readOnly}
      onReset={() => setNext(value)}
      onSave={() => {
        setSaving(true);
        void onSave(next).finally(() => setSaving(false));
      }}
    >
      <SettingRow label="Approval" hint="Changes need approval before they go live." align="end">
        <Switch checked={next} onCheckedChange={setNext} aria-label="Changes need approval before they go live" />
      </SettingRow>
    </SettingsSection>
  );
}

const OUTCOME_RULES = [
  { when: "You and the guest joined the Meet", then: "Completed" },
  { when: "Only you joined, or no one opened the Meet", then: "No-show" },
  { when: "Only the guest joined, or Meet couldn't be read", then: "Needs review, and you get an email" },
] as const;

function MeetingOutcomesSection({
  value,
  meetAccess,
  readOnly,
  onSave,
}: {
  value: boolean;
  meetAccess: "granted" | "missing" | "disconnected";
  readOnly: boolean;
  onSave: (value: boolean) => Promise<boolean>;
}) {
  const [next, setNext] = useState(value);
  const [saving, setSaving] = useState(false);
  useEffect(() => setNext(value), [value]);
  const blocked = meetAccess !== "granted";
  return (
    <SettingsSection
      title="Meeting outcomes"
      description="Close finished discovery calls from the Google Meet record instead of by hand."
      note={next ? "Calls that end from now on close themselves." : "Finished calls stay Confirmed until you mark them."}
      dirty={next !== value}
      saving={saving}
      readOnly={readOnly}
      onReset={() => setNext(value)}
      onSave={() => {
        setSaving(true);
        void onSave(next).then((ok) => {
          setSaving(false);
          if (!ok) setNext(value);
        });
      }}
    >
      <SettingRow
        label="Automatic outcomes"
        hint="About 20 minutes after a call's scheduled end, COOPilot checks who joined its Meet."
        align="end"
      >
        <Switch
          checked={next}
          disabled={blocked && !value}
          onCheckedChange={setNext}
          aria-label="Close finished calls from the Google Meet record"
        />
      </SettingRow>
      <dl className="flex flex-col gap-2">
        {OUTCOME_RULES.map((rule) => (
          <div key={rule.then} className="flex flex-col gap-0.5 sm:flex-row sm:justify-between sm:gap-6">
            <dt className="text-sm text-muted-foreground">{rule.when}</dt>
            <dd className="text-sm font-medium">{rule.then}</dd>
          </div>
        ))}
      </dl>
      <p className="text-xs text-muted-foreground">
        Joining is the proof, not the time passing or the invite reply. If no record shows up, COOPilot looks again
        and decides about 3 hours after the end. You can change any outcome on the booking afterwards.
      </p>
      {blocked ? (
        <Alert variant="warning">
          <AlertTitle>
            {meetAccess === "disconnected" ? "Google Calendar isn't connected" : "Meet permission is missing"}
          </AlertTitle>
          <AlertDescription>
            {meetAccess === "disconnected"
              ? "Connect Google Calendar and allow Meet when Google asks. Then you can turn this on."
              : "Reconnect Google Calendar and tick the Meet permission on Google's screen. Then you can turn this on."}
          </AlertDescription>
          <Button variant="outline" size="sm" className="self-start" asChild>
            <Link to="/admin/integrations">Open Integrations</Link>
          </Button>
        </Alert>
      ) : null}
    </SettingsSection>
  );
}

function AnalyticsSection({
  trackingEnabled,
  hosts,
  readOnly,
  onSave,
}: {
  trackingEnabled: boolean;
  hosts: string[];
  readOnly: boolean;
  onSave: (input: { trackingEnabled: boolean; allowedHosts: string[] }) => Promise<boolean>;
}) {
  const [enabled, setEnabled] = useState(trackingEnabled);
  const [list, setList] = useState(hosts);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    setEnabled(trackingEnabled);
    setList(hosts);
  }, [trackingEnabled, hosts]);
  const dirty = enabled !== trackingEnabled || list.join("\n") !== hosts.join("\n");
  return (
    <SettingsSection
      title="Analytics"
      description="Which sites may send visits, and whether tracking is on."
      note="Visits from other hosts are ignored."
      dirty={dirty}
      saving={saving}
      readOnly={readOnly}
      readOnlyReason="You can view analytics settings but not change them."
      onReset={() => {
        setEnabled(trackingEnabled);
        setList(hosts);
        setError("");
      }}
      onSave={() => {
        setSaving(true);
        setError("");
        void onSave({ trackingEnabled: enabled, allowedHosts: list.filter(Boolean) }).then((ok) => {
          setSaving(false);
          if (!ok) setError("Couldn't save. Use hosts like example.com, with no scheme or path.");
        });
      }}
    >
      <SettingRow label="Tracking" hint="Record visits from the hosts below." align="end">
        <Switch checked={enabled} onCheckedChange={setEnabled} aria-label="Tracking" />
      </SettingRow>
      <div className="flex flex-col gap-2">
        <Label>Allowed hosts</Label>
        {list.map((host, index) => (
          <div key={index} className="flex items-center gap-2">
            <Input
              aria-label={`Host ${index + 1}`}
              value={host}
              onChange={(event) => setList(list.map((item, itemIndex) => (itemIndex === index ? event.target.value : item)))}
            />
            <Button type="button" variant="ghost" size="sm" onClick={() => setList(list.filter((_, itemIndex) => itemIndex !== index))}>
              Remove
            </Button>
          </div>
        ))}
        <Button type="button" variant="outline" size="sm" className="self-start" disabled={list.length >= 10} onClick={() => setList([...list, ""])}>
          Add host
        </Button>
        {error ? <p className="text-xs text-destructive">{error}</p> : null}
      </div>
    </SettingsSection>
  );
}

function RetentionSection({
  days,
  readOnly,
  onSave,
}: {
  days: number;
  readOnly: boolean;
  onSave: (days: number) => Promise<boolean>;
}) {
  const [value, setValue] = useState(String(days));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => setValue(String(days)), [days]);
  return (
    <SettingsSection
      title="Data retention"
      description="How long raw analytics events are kept."
      dirty={value !== String(days)}
      saving={saving}
      readOnly={readOnly}
      readOnlyReason="You can view retention but not change it."
      onReset={() => {
        setValue(String(days));
        setError("");
      }}
      onSave={() => {
        const next = Number(value);
        if (!Number.isInteger(next) || next < 30 || next > 730) {
          setError("Enter a whole number from 30 to 730.");
          return;
        }
        setSaving(true);
        setError("");
        void onSave(next).then((ok) => {
          setSaving(false);
          if (!ok) setError("Couldn't save retention.");
        });
      }}
    >
      <SettingRow label="Raw analytics days" htmlFor="retention-days" hint="A whole number from 30 to 730.">
        <Input id="retention-days" type="number" min={30} max={730} value={value} onChange={(event) => setValue(event.target.value)} />
        {error ? <p className="text-xs text-destructive">{error}</p> : null}
      </SettingRow>
    </SettingsSection>
  );
}
