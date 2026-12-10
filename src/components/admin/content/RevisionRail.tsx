import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";

import {
  Timeline,
  TimelineContent,
  TimelineDate,
  TimelineHeader,
  TimelineIndicator,
  TimelineItem,
  TimelineSeparator,
  TimelineTitle,
} from "@/components/reui/timeline";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import type { ContentEditorState } from "@/functions/content";
import { restoreContent } from "@/functions/content";
import { formatDateTime } from "@/lib/date-format";
import { StatusBadge } from "./StatusBadge";

function formatWhen(value: string | Date | null | undefined) {
  if (!value) return "—";
  return formatDateTime(value, "Europe/London", { weekday: false, year: true });
}

function openVersusLive(state: ContentEditorState) {
  const working = state.working;
  const live = state.liveVersion;
  if (!working) return "No draft is open.";
  if (live == null) return `Version ${working.version} is open. Nothing is live on the site yet.`;
  if (working.version === live && working.status === "published") {
    return `Version ${working.version} is open and live on the site.`;
  }
  return `Version ${working.version} is open. Version ${live} is live on the site.`;
}

export function RevisionRail({
  state,
  canRestore,
}: {
  state: ContentEditorState;
  canRestore: boolean;
}) {
  const working = state.working;
  const history = state.history;
  const queryClient = useQueryClient();
  const [restoreId, setRestoreId] = useState<string | null>(null);
  const restore = useMutation({
    mutationFn: (revisionId: string) => restoreContent({ data: { revisionId } }),
    onSuccess: async (result) => {
      if (result.ok) {
        toast.success(`Restored as version ${result.version}`);
        await queryClient.invalidateQueries({ queryKey: ["admin", "content", "editor"] });
        await queryClient.invalidateQueries({ queryKey: ["content", "home", "published"] });
      } else toast.error(result.message);
    },
    onError: () => toast.error("Couldn't restore that version."),
  });
  const pending = history.find((row) => row.id === restoreId);

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <section className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-col gap-0.5">
          <h2 className="text-sm font-semibold tracking-tight">This version</h2>
          <p className="text-sm text-muted-foreground">{openVersusLive(state)}</p>
        </div>
        {working ? (
          <dl className="flex min-w-0 flex-col gap-3 text-sm">
            <Row label="Status" value={<StatusBadge status={working.status} />} />
            <Row label="Version" value={<span className="tabular-nums">{working.version}</span>} />
            <Row
              label="Source"
              value={working.basedOnVersion ? `Version ${working.basedOnVersion}` : "First version"}
            />
            <Row label="Author" value={working.authorName ?? "—"} />
            <Row label="Last saved" value={formatWhen(working.updatedAt)} />
            <Row label="Change note" value={working.changeNote ?? "—"} />
          </dl>
        ) : (
          <p className="text-sm text-muted-foreground">No draft is open.</p>
        )}
      </section>
      <Separator />
      <section className="flex min-w-0 flex-col gap-3">
        <h2 className="text-sm font-semibold tracking-tight">History</h2>
        {history.length === 0 ? (
          <p className="text-sm text-muted-foreground">No versions yet.</p>
        ) : (
          <Timeline defaultValue={0}>
            {history.map((row, index) => (
              <TimelineItem key={row.id} step={index + 1}>
                <TimelineHeader>
                  <TimelineDate>{formatWhen(row.publishedAt ?? row.createdAt)}</TimelineDate>
                  <TimelineTitle className="flex min-w-0 flex-wrap items-center gap-2">
                    <span className="tabular-nums">Version {row.version}</span>
                    <StatusBadge status={row.status} />
                  </TimelineTitle>
                </TimelineHeader>
                <TimelineIndicator />
                <TimelineSeparator />
                <TimelineContent>
                  <p className="break-words text-muted-foreground">{row.changeNote ?? "—"}</p>
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" variant="ghost" size="sm" asChild>
                      <a href={`/preview/home/${row.id}`} target="_blank" rel="noopener noreferrer">
                        Preview
                      </a>
                    </Button>
                    {row.status === "superseded" && canRestore ? (
                      <Button type="button" variant="ghost" size="sm" onClick={() => setRestoreId(row.id)}>
                        Restore
                      </Button>
                    ) : null}
                  </div>
                </TimelineContent>
              </TimelineItem>
            ))}
          </Timeline>
        )}
      </section>
      <AlertDialog open={restoreId !== null} onOpenChange={() => setRestoreId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Restore version {pending?.version}?</AlertDialogTitle>
            <AlertDialogDescription>
              The live site will show this version as a new published copy. An open draft is kept.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={restore.isPending}
              onClick={() => {
                if (restoreId) restore.mutate(restoreId);
                setRestoreId(null);
              }}
            >
              Restore
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{value}</dd>
    </div>
  );
}
