import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { MoreHorizontalIcon } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/reui/badge";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { sectionForPath } from "@/content/sections";
import type { ContentEditorState } from "@/functions/content";
import {
  approveContent,
  discardContentDraft,
  publishContent,
  requestContentChanges,
  startContentDraft,
  submitContent,
} from "@/functions/content";
import type { AdminUser } from "@/functions/admin-context";
import { useEditorIssues } from "./issues-context";
import type { SaveState } from "./useAutosave";

type Props = {
  state: ContentEditorState;
  admin: AdminUser;
  saveState: SaveState;
  flush: () => Promise<void>;
  editSeq: () => number;
};

export function WorkflowActions({ state, admin, flush, editSeq }: Props) {
  const working = state.working;
  const queryClient = useQueryClient();
  const { issues, setSection } = useEditorIssues();
  const canEdit = admin.permissions.includes("content.edit");
  const canReview = admin.permissions.includes("content.review");
  const canPublish = admin.permissions.includes("content.publish");
  const [discardOpen, setDiscardOpen] = useState(false);
  const [submitOpen, setSubmitOpen] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [forceOpen, setForceOpen] = useState(false);
  const [changesOpen, setChangesOpen] = useState(false);
  const [note, setNote] = useState("");
  const [changeNote, setChangeNote] = useState("");
  const [busy, setBusy] = useState(false);

  /** Runs one workflow step at a time, so a double click can't send it twice. */
  async function step(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    try {
      await action();
    } catch {
      toast.error("That didn't work. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: ["admin", "content", "editor"] });
    await queryClient.invalidateQueries({ queryKey: ["content", "home", "published"] });
  }

  const start = useMutation({
    mutationFn: () => startContentDraft(),
    onSuccess: async () => {
      toast.success("Draft started");
      await refresh();
    },
    onError: () => toast.error("Couldn't start a draft."),
  });

  if (!working) {
    if (!canEdit) return null;
    return (
      <Button type="button" size="sm" onClick={() => start.mutate()} disabled={start.isPending}>
        Edit content
      </Button>
    );
  }

  const contributor = working.contributors.includes(state.viewer.membershipId);
  const waitingOwn = working.status === "pending_approval" && contributor && !state.viewer.isOwner;

  async function after(result: { ok: boolean; reason?: string; message?: string; fieldErrors?: Record<string, string>; version?: number }, okMessage: string) {
    if (result.ok) {
      toast.success(okMessage);
      await refresh();
      return;
    }
    if (result.reason === "issues" && result.fieldErrors) {
      const first = Object.keys(result.fieldErrors)[0];
      if (first) setSection(sectionForPath(first));
      toast.error(result.message);
      return;
    }
    if (result.reason === "stale_base") {
      setForceOpen(true);
      return;
    }
    toast.error(result.message ?? "That didn't work.");
  }

  const send = (
    <>
      {working.status === "draft" && canEdit ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="ghost" size="icon-sm" aria-label="More actions">
              <MoreHorizontalIcon aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem variant="destructive" onSelect={() => setDiscardOpen(true)}>
              Discard draft
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
      {working.status === "draft" && state.requireApproval && canEdit ? (
        issues.length > 0 ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="flex min-w-0 max-sm:flex-1">
                <Button type="button" size="sm" className="max-sm:w-full" disabled>
                  Send for approval
                </Button>
              </span>
            </TooltipTrigger>
            <TooltipContent>Fix {issues.length} issues first</TooltipContent>
          </Tooltip>
        ) : (
          <Button type="button" size="sm" className="max-sm:min-w-0 max-sm:flex-1" onClick={() => setSubmitOpen(true)}>
            Send for approval
          </Button>
        )
      ) : null}
      {working.status === "draft" && !state.requireApproval && canPublish ? (
        <Button type="button" size="sm" className="max-sm:min-w-0 max-sm:flex-1" onClick={() => setPublishOpen(true)}>
          Publish
        </Button>
      ) : null}
      {working.status === "pending_approval" && canReview ? (
        waitingOwn ? (
          <Badge variant="warning-light">Waiting for approval</Badge>
        ) : (
          <>
            <Button type="button" variant="outline" size="sm" className="max-sm:min-w-0 max-sm:flex-1" onClick={() => setChangesOpen(true)}>
              Request changes
            </Button>
            <Button
              type="button"
              size="sm"
              className="max-sm:min-w-0 max-sm:flex-1"
              disabled={busy}
              onClick={() =>
                void step(async () => {
                  await flush();
                  const result = await approveContent({ data: { revisionId: working.id } });
                  await after(result, "Approved");
                })
              }
            >
              Approve
            </Button>
          </>
        )
      ) : null}
      {working.status === "approved" && canReview ? (
        <Button type="button" variant="outline" size="sm" className="max-sm:min-w-0 max-sm:flex-1" onClick={() => setChangesOpen(true)}>
          Request changes
        </Button>
      ) : null}
      {working.status === "approved" && canPublish ? (
        <Button type="button" size="sm" className="max-sm:min-w-0 max-sm:flex-1" onClick={() => setPublishOpen(true)}>
          Publish
        </Button>
      ) : null}
    </>
  );

  return (
    <div className="col-span-2 flex w-full min-w-0 items-center gap-2 sm:w-auto">
      {send}
      <AlertDialog open={discardOpen} onOpenChange={setDiscardOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Discard this draft?</AlertDialogTitle>
            <AlertDialogDescription>The live site stays as it is. This version is deleted.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() =>
                void step(async () => {
                  const result = await discardContentDraft({ data: { revisionId: working.id } });
                  await after(result, "Draft discarded");
                })
              }
            >
              Discard
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <Dialog open={submitOpen} onOpenChange={setSubmitOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Send for approval</DialogTitle>
            <DialogDescription>Optional note for the reviewer.</DialogDescription>
          </DialogHeader>
          <Textarea value={changeNote} onChange={(event) => setChangeNote(event.target.value)} maxLength={300} rows={3} />
          <DialogFooter>
            <Button
              type="button"
              disabled={busy}
              onClick={() =>
                void step(async () => {
                  await flush();
                  const result = await submitContent({
                    data: { revisionId: working.id, editSeq: editSeq(), changeNote },
                  });
                  setSubmitOpen(false);
                  await after(result, "Sent for approval");
                })
              }
            >
              Send
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={changesOpen} onOpenChange={setChangesOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Request changes</DialogTitle>
            <DialogDescription>Explain what needs to change. This goes back to a draft.</DialogDescription>
          </DialogHeader>
          <Label htmlFor="review-note">Note</Label>
          <Textarea id="review-note" value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} rows={4} />
          <DialogFooter>
            <Button
              type="button"
              disabled={busy || note.trim().length === 0}
              onClick={() =>
                void step(async () => {
                  const result = await requestContentChanges({ data: { revisionId: working.id, note } });
                  setChangesOpen(false);
                  await after(result, "Changes requested");
                })
              }
            >
              Send back
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <AlertDialog open={publishOpen} onOpenChange={setPublishOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Publish version {working.version}?</AlertDialogTitle>
            <AlertDialogDescription>The site updates within a minute.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() =>
                void step(async () => {
                  await flush();
                  const result = await publishContent({ data: { revisionId: working.id, force: false } });
                  setPublishOpen(false);
                  await after(result, `Published version ${working.version}`);
                })
              }
            >
              Publish
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={forceOpen} onOpenChange={setForceOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>The live page changed since this draft started</AlertDialogTitle>
            <AlertDialogDescription>Publishing anyway replaces what's live now.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() =>
                void step(async () => {
                  const result = await publishContent({ data: { revisionId: working.id, force: true } });
                  setForceOpen(false);
                  await after(result, `Published version ${working.version}`);
                })
              }
            >
              Publish anyway
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
