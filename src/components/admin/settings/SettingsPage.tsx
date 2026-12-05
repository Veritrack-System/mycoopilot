import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { SettingsSection } from "@/components/admin/kit/SettingsSection";
import { LoadError } from "@/components/admin/kit/states";
import { PageHeader } from "@/components/admin/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { updateAnalyticsSettings, updateOrganisation, updateRetention, updateWebsiteSettings } from "@/functions/settings";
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
    return <LoadError title="Settings didn't load" onRetry={() => void settings.refetch()} retrying={settings.isRefetching} />;
  }
  if (!data) return null;

  return (
    <div className="flex max-w-3xl min-w-0 flex-col gap-6">
      <PageHeader title="Settings" description="Organisation, website, analytics and how long data is kept." />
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
      dirty={value !== name}
      saving={saving}
      readOnly={readOnly}
      onReset={() => { setValue(name); setError(""); }}
      onSave={() => {
        setSaving(true);
        setError("");
        void onSave(value).then((ok) => {
          setSaving(false);
          if (!ok) setError("Couldn't save. Check the name and try again.");
        });
      }}
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor="org-name">Name</Label>
        <Input id="org-name" value={value} onChange={(event) => setValue(event.target.value)} />
        {error ? <p className="text-xs text-destructive">{error}</p> : null}
      </div>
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
      note="When off, editors with Publish can publish straight away."
      dirty={next !== value}
      saving={saving}
      readOnly={readOnly}
      onReset={() => setNext(value)}
      onSave={() => {
        setSaving(true);
        void onSave(next).finally(() => setSaving(false));
      }}
    >
      <label className="flex items-center justify-between gap-3">
        <span className="text-sm">Changes need approval before they go live</span>
        <Switch checked={next} onCheckedChange={setNext} />
      </label>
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
      dirty={dirty}
      saving={saving}
      readOnly={readOnly}
      readOnlyReason="You can view analytics settings but not change them."
      onReset={() => { setEnabled(trackingEnabled); setList(hosts); setError(""); }}
      onSave={() => {
        setSaving(true);
        setError("");
        void onSave({ trackingEnabled: enabled, allowedHosts: list.filter(Boolean) }).then((ok) => {
          setSaving(false);
          if (!ok) setError("Couldn't save. Use hosts like example.com, with no scheme or path.");
        });
      }}
    >
      <label className="flex items-center justify-between gap-3">
        <span className="text-sm">Tracking</span>
        <Switch checked={enabled} onCheckedChange={setEnabled} />
      </label>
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
      onReset={() => { setValue(String(days)); setError(""); }}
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
      <div className="flex flex-col gap-2">
        <Label htmlFor="retention-days">Raw analytics days</Label>
        <Input id="retention-days" type="number" min={30} max={730} value={value} onChange={(event) => setValue(event.target.value)} />
        {error ? <p className="text-xs text-destructive">{error}</p> : null}
      </div>
    </SettingsSection>
  );
}
