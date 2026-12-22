import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { PageColumn } from "@/components/admin/kit/PageColumn";
import { SettingsSection } from "@/components/admin/kit/SettingsSection";
import { LoadError } from "@/components/admin/kit/states";
import { PageHeader } from "@/components/admin/PageHeader";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/reui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { HOST_HINT, normalizeHost } from "@/lib/analytics/hosts";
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
    return <LoadError onRetry={() => void settings.refetch()} retrying={settings.isRefetching} />;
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
        appHost={data.appHost}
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
        <Switch tone="warning" checked={next} onCheckedChange={setNext} aria-label="Changes need approval before they go live" />
      </SettingRow>
    </SettingsSection>
  );
}

const OUTCOME_RULES = [
  { when: "You and the guest both joined", then: "Completed" },
  { when: "The guest didn't join", then: "No-show" },
  { when: "It isn't clear", then: "Needs review" },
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
      description="Update the status of finished calls for you."
      note="You can still change any call by hand."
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
        label="Update calls automatically"
        hint="After each call, COOPilot checks Google Meet to see who joined."
        align="end"
      >
        <Switch
          tone="success"
          checked={next}
          disabled={blocked && !value}
          onCheckedChange={setNext}
          aria-label="Update calls automatically"
        />
      </SettingRow>
      <dl className="flex flex-col gap-2">
        {OUTCOME_RULES.map((rule) => (
          <div key={rule.then} className="flex flex-row items-center justify-between gap-3">
            <dt className="text-sm text-muted-foreground">{rule.when}</dt>
            <dd className="text-sm font-medium">{rule.then}</dd>
          </div>
        ))}
      </dl>
      {blocked ? (
        <Alert variant="warning">
          <AlertTitle>Google Meet access needed</AlertTitle>
          <AlertDescription>
            {meetAccess === "disconnected"
              ? "Connect Google Calendar and allow Meet access."
              : "Reconnect Google Calendar and allow Meet access."}
          </AlertDescription>
          <AlertAction>
            <Button type="button" variant="outline" size="sm" asChild>
              <Link to="/admin/integrations">Integrations</Link>
            </Button>
          </AlertAction>
        </Alert>
      ) : null}
    </SettingsSection>
  );
}

function AnalyticsSection({
  trackingEnabled,
  hosts,
  appHost,
  readOnly,
  onSave,
}: {
  trackingEnabled: boolean;
  hosts: string[];
  appHost: string | null;
  readOnly: boolean;
  onSave: (input: { trackingEnabled: boolean; allowedHosts: string[] }) => Promise<boolean>;
}) {
  const [enabled, setEnabled] = useState(trackingEnabled);
  const [list, setList] = useState(hosts);
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    setEnabled(trackingEnabled);
    setList(hosts);
    setChecked(false);
  }, [trackingEnabled, hosts]);
  const dirty = enabled !== trackingEnabled || list.join("\n") !== hosts.join("\n");
  const filled = list.filter((host) => host.trim());
  const invalid = (host: string) => checked && host.trim() !== "" && !normalizeHost(host);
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
        setChecked(false);
        setError("");
      }}
      onSave={() => {
        setChecked(true);
        if (filled.length === 0) {
          setError("Add at least 1 host.");
          return;
        }
        if (filled.some((host) => !normalizeHost(host))) {
          setError("");
          return;
        }
        setSaving(true);
        setError("");
        void onSave({ trackingEnabled: enabled, allowedHosts: filled }).then((ok) => {
          setSaving(false);
          if (!ok) setError("Couldn't save the analytics settings. Try again.");
        });
      }}
    >
      <SettingRow label="Tracking" hint="Record visits from the hosts below." align="end">
        <Switch tone="info" checked={enabled} onCheckedChange={setEnabled} aria-label="Tracking" />
      </SettingRow>
      <div className="flex flex-col gap-2">
        <Label>Allowed hosts</Label>
        {list.map((host, index) => (
          <div key={index} className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <Input
                aria-label={`Host ${index + 1}`}
                aria-invalid={invalid(host)}
                aria-describedby={invalid(host) ? `analytics-host-${index}-error` : undefined}
                value={host}
                onChange={(event) => setList(list.map((item, itemIndex) => (itemIndex === index ? event.target.value : item)))}
              />
              <Button type="button" variant="ghost" size="sm" onClick={() => setList(list.filter((_, itemIndex) => itemIndex !== index))}>
                Remove
              </Button>
            </div>
            {invalid(host) ? (
              <p id={`analytics-host-${index}-error`} className="text-xs text-destructive">
                {HOST_HINT}
              </p>
            ) : null}
          </div>
        ))}
        <Button type="button" variant="outline" size="sm" className="self-start" disabled={list.length >= 10} onClick={() => setList([...list, ""])}>
          Add host
        </Button>
        {appHost ? (
          <p className="text-xs text-muted-foreground">
            Always included: <span className="font-medium text-foreground">{appHost}</span>, this site&apos;s own address (APP_URL).
          </p>
        ) : null}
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
