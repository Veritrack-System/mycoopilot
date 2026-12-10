import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { ConfirmAction } from "@/components/admin/kit/ConfirmAction";
import { PageColumn } from "@/components/admin/kit/PageColumn";
import { EmptyState, LoadError } from "@/components/admin/kit/states";
import { useStep } from "@/components/admin/kit/useStep";
import { PageHeader } from "@/components/admin/PageHeader";
import { Frame, FrameDescription, FrameHeader, FramePanel, FrameTitle } from "@/components/reui/frame";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { disconnectGoogle, retryDeadJob, sendTestEmail, setCalendarSelections } from "@/functions/integrations";
import { formatDateTime } from "@/lib/date-format";
import { integrationsQuery } from "./queries";
import { IntegrationStatus } from "./status";

const ZONE = "Europe/London";
const CONNECT_HREF = "/api/integrations/google/start?return=admin";
const GOOGLE_ERRORS: Record<string, string> = {
  setup: "Google is not configured in the environment yet.",
  denied: "Google access was cancelled. The calendar is still not connected.",
  state: "That connect attempt expired. Start it again.",
  scopes: "Calendar access was not granted. Tick the calendar permission and try again.",
  token: "Google did not finish the connection. Remove COOPilot from the Google account's third-party access, then try again.",
  missing: "The discovery call isn't set up yet, so the calendar can't be connected.",
};

export function IntegrationsPage({
  google,
  reason,
}: {
  google?: "connected" | "error" | undefined;
  reason?: string | undefined;
}) {
  const navigate = useNavigate({ from: "/admin/integrations" });
  const queryClient = useQueryClient();
  const integrations = useQuery(integrationsQuery());
  const data = integrations.data;
  const [selected, setSelected] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [disconnect, setDisconnect] = useState(false);
  const { busy, run } = useStep();

  useEffect(() => {
    if (google === "connected") toast.success("Google Calendar connected");
    if (google === "error") toast.error(GOOGLE_ERRORS[reason ?? ""] ?? "Google Calendar didn't connect. Try again.");
    if (google) void navigate({ search: {}, replace: true });
  }, [google, reason, navigate]);

  useEffect(() => {
    if (!data) return;
    setSelected(data.google.calendars.filter((item) => item.checkConflicts).map((item) => item.id));
  }, [data]);

  if (integrations.isError) {
    return <LoadError title="We couldn't load integrations." onRetry={() => void integrations.refetch()} retrying={integrations.isRefetching} />;
  }
  if (!data) return null;
  const saved = data.google.calendars.filter((item) => item.checkConflicts).map((item) => item.id).sort().join();
  const dirty = selected.slice().sort().join() !== saved;

  async function refresh(result: { ok: true } | { ok: false; message: string }, success: string) {
    if (!result.ok) {
      toast.error(result.message);
      return false;
    }
    toast.success(success);
    await queryClient.invalidateQueries({ queryKey: ["admin", "integrations"] });
    return true;
  }

  return (
    <PageColumn>
      <PageHeader title="Integrations" description="Calendar, email and background jobs." />
      <Frame spacing="sm">
        <FrameHeader className="flex-row flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <FrameTitle>Google Calendar</FrameTitle>
            <FrameDescription>
              {data.google.email ?? "Connect the host calendar so bookings can be created."}
            </FrameDescription>
          </div>
          <IntegrationStatus status={data.google.status} />
        </FrameHeader>
        <FramePanel className="flex flex-col gap-4">
          {data.google.status === "not_connected" ? (
            <EmptyState
              title="Calendar isn't connected"
              description="Connect Google Calendar to create events and check busy times."
              action={
                <Button type="button" size="sm" asChild>
                  <a href={CONNECT_HREF}>Connect</a>
                </Button>
              }
            />
          ) : (
            <>
              {data.google.lastError ? <p className="text-sm text-muted-foreground">{data.google.lastError}</p> : null}
              {data.google.lastCheck ? (
                <p className="text-xs text-muted-foreground">Last check {formatDateTime(data.google.lastCheck, ZONE)}</p>
              ) : null}
              <div className="flex flex-col gap-2">
                {data.google.calendars.map((calendar) => (
                  <label key={calendar.id} className="flex items-center gap-2 text-sm">
                    <Checkbox
                      checked={selected.includes(calendar.id)}
                      disabled={!data.canManage}
                      onCheckedChange={(checked) =>
                        setSelected((current) =>
                          checked ? [...current, calendar.id] : current.filter((id) => id !== calendar.id),
                        )
                      }
                    />
                    {calendar.summary}
                    {calendar.isWriteTarget ? <span className="text-xs text-muted-foreground">Writes here</span> : null}
                  </label>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  disabled={!dirty || saving || !data.canManage}
                  onClick={() => {
                    setSaving(true);
                    void setCalendarSelections({ data: { calendarIds: selected } }).then(async (result) => {
                      setSaving(false);
                      await refresh(result, "Calendars saved");
                    });
                  }}
                >
                  {saving ? "Saving…" : "Save"}
                </Button>
                <Button type="button" size="sm" variant="outline" asChild>
                  <a href={CONNECT_HREF}>Reconnect</a>
                </Button>
                {data.canManage ? (
                  <Button type="button" size="sm" variant="outline" onClick={() => setDisconnect(true)}>
                    Disconnect
                  </Button>
                ) : null}
              </div>
            </>
          )}
        </FramePanel>
      </Frame>
      <Frame spacing="sm">
        <FrameHeader>
          <FrameTitle>Email</FrameTitle>
          <FrameDescription>Sent from {data.email.from}.</FrameDescription>
        </FrameHeader>
        <FramePanel className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">
            Last 20: {data.email.counts.sent} sent, {data.email.counts.delivered} delivered, {data.email.counts.bounced} bounced, {data.email.counts.failed} failed.
          </p>
          {data.canManage ? (
            <Button type="button" size="sm" className="self-start" disabled={busy} onClick={() => void run(async () => {
              const result = await sendTestEmail();
              await refresh(result, "Test email sent");
            })}>
              {busy ? "Sending…" : "Send test email"}
            </Button>
          ) : null}
        </FramePanel>
      </Frame>
      <Frame spacing="sm">
        <FrameHeader>
          <FrameTitle>Background jobs</FrameTitle>
          <FrameDescription>Work the server still has to finish.</FrameDescription>
        </FrameHeader>
        <FramePanel className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">
            {Object.entries(data.jobs.counts).map(([status, total]) => `${total} ${status}`).join(" · ") || "No jobs yet."}
          </p>
          {data.jobs.dead.length === 0 ? (
            <p className="text-sm text-muted-foreground">Everything ran.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {data.jobs.dead.map((job) => (
                <li key={job.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span className="min-w-0">
                    <span className="block text-sm font-medium">{job.kind}</span>
                    <span className="block text-xs text-muted-foreground">
                      {job.lastError ?? "No error recorded"} · {formatDateTime(job.createdAt, ZONE)}
                    </span>
                  </span>
                  {data.canRetry ? (
                    <Button type="button" size="sm" variant="outline" onClick={() => void run(async () => {
                      const result = await retryDeadJob({ data: { id: job.id } });
                      await refresh(result, "Job queued");
                    })}>
                      Retry
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </FramePanel>
      </Frame>
      <ConfirmAction
        open={disconnect}
        onOpenChange={setDisconnect}
        title="Disconnect Google Calendar?"
        description="Bookings will show that the calendar isn't connected until someone connects it again."
        confirmLabel="Disconnect"
        destructive
        onConfirm={async () => refresh(await disconnectGoogle(), "Calendar disconnected")}
      />
    </PageColumn>
  );
}
