import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";

import { Frame, FrameDescription, FrameHeader, FramePanel, FrameTitle } from "@/components/reui/frame";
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
import type { ContentEditorState } from "@/functions/content";
import { restoreContent } from "@/functions/content";
import { StatusBadge } from "./StatusBadge";

function formatWhen(value: string | Date | null | undefined) {
  if (!value) return "—";
  const date = value instanceof Date ? value : new Date(value);
  return new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" }).format(date);
}

export function RevisionRail({
  state,
  canRestore,
}: {
  state: ContentEditorState;
  canRestore: boolean;
}) {
  const working = state.working;
  const history = state.history.slice(0, 10);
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
    <div className="flex flex-col gap-6">
      <Frame>
        <FrameHeader>
          <FrameTitle>This version</FrameTitle>
          <FrameDescription>What's open in the editor.</FrameDescription>
        </FrameHeader>
        <FramePanel>
          {working ? (
            <dl className="flex flex-col gap-3 text-sm">
              <Row label="Status" value={<StatusBadge status={working.status} />} />
              <Row label="Version" value={String(working.version)} />
              <Row
                label="Started from"
                value={working.basedOnVersion ? `Version ${working.basedOnVersion}` : "first version"}
              />
              <Row label="Author" value={working.authorName ?? "—"} />
              <Row label="Last saved" value={formatWhen(working.updatedAt)} />
              <Row label="Change note" value={working.changeNote ?? "—"} />
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground">No draft is open.</p>
          )}
        </FramePanel>
      </Frame>
      <Frame>
        <FrameHeader>
          <FrameTitle>History</FrameTitle>
          <FrameDescription>Recent versions of the homepage.</FrameDescription>
        </FrameHeader>
        <FramePanel>
          {history.length === 0 ? (
            <p className="text-sm text-muted-foreground">No versions yet.</p>
          ) : (
            <Timeline defaultValue={0}>
              {history.map((row, index) => (
                <TimelineItem key={row.id} step={index + 1}>
                  <TimelineHeader>
                    <TimelineDate>{formatWhen(row.publishedAt ?? row.createdAt)}</TimelineDate>
                    <TimelineTitle className="flex flex-wrap items-center gap-2">
                      Version {row.version}
                      <StatusBadge status={row.status} />
                    </TimelineTitle>
                  </TimelineHeader>
                  <TimelineIndicator />
                  <TimelineSeparator />
                  <TimelineContent>
                    <p>{row.changeNote ?? "—"}</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Button type="button" variant="outline" size="sm" asChild>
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
        </FramePanel>
      </Frame>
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
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
