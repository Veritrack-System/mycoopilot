import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useSyncExternalStore } from "react";
import { FormProvider, useForm, useWatch } from "react-hook-form";

import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/reui/alert";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { contentIssues } from "@/content/issues";
import type { HomeSnapshot } from "@/content/schema";
import type { ContentSectionId } from "@/content/sections";
import type { AdminUser } from "@/functions/admin-context";
import type { ContentEditorState } from "@/functions/content";
import { startContentDraft } from "@/functions/content";
import { PageHeader } from "../PageHeader";
import { SectionForm } from "./forms";
import { IssuesProvider } from "./issues-context";
import { PreviewButton } from "./PreviewSheet";
import { contentEditorQuery } from "./queries";
import { RevisionRail } from "./RevisionRail";
import { SaveStatus } from "./SaveStatus";
import { SectionNav } from "./SectionNav";
import { useAutosave } from "./useAutosave";
import { WorkflowActions } from "./WorkflowActions";

const noSubscribe = () => () => {};

export function ContentEditor({
  admin,
  section,
  onSection,
}: {
  admin: AdminUser;
  section: ContentSectionId;
  onSection: (id: ContentSectionId) => void;
}) {
  const query = useQuery(contentEditorQuery);
  const queryClient = useQueryClient();
  // The form's inputs only get their text in the browser, so the server (and the browser's
  // first render, to match it) shows the skeleton. The data is already loaded, so the
  // editor appears right after.
  const hydrated = useSyncExternalStore(noSubscribe, () => true, () => false);

  if (!hydrated || query.isPending) return <EditorSkeleton />;
  if (query.isError || !query.data) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title="Website" description="Edit the homepage, then send it for approval." />
        <Alert variant="destructive">
          <AlertTitle>Content didn't load</AlertTitle>
          <AlertDescription>Check your connection and try again.</AlertDescription>
          <AlertAction>
            <Button type="button" size="sm" variant="outline" onClick={() => void query.refetch()}>
              Retry
            </Button>
          </AlertAction>
        </Alert>
      </div>
    );
  }

  const state = query.data;
  if (!state.working) {
    return (
      <EmptyEditor
        admin={admin}
        liveVersion={state.liveVersion}
        onStart={async () => {
          await startContentDraft();
          await queryClient.invalidateQueries({ queryKey: ["admin", "content", "editor"] });
        }}
      />
    );
  }

  return (
    <DraftEditor
      key={state.working.id}
      admin={admin}
      section={section}
      onSection={onSection}
      state={state}
      snapshot={state.working.snapshot}
      revisionId={state.working.id}
      editSeq={state.working.editSeq}
      status={state.working.status}
      reviewNote={state.working.reviewNote}
    />
  );
}

function EmptyEditor({
  admin,
  liveVersion,
  onStart,
}: {
  admin: AdminUser;
  liveVersion: number | null;
  onStart: () => Promise<void>;
}) {
  const canEdit = admin.permissions.includes("content.edit");
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Website" description="Edit the homepage, then send it for approval." />
      <Empty>
        <EmptyHeader>
          <EmptyTitle>
            {liveVersion ? `The live page is version ${liveVersion}.` : "Nothing is live yet."}
          </EmptyTitle>
          <EmptyDescription>
            {canEdit
              ? "Start a draft to make changes. Nothing changes on the site until it's published."
              : "Someone with edit access can start a draft. Nothing changes on the site until it's published."}
          </EmptyDescription>
        </EmptyHeader>
        {canEdit ? (
          <EmptyContent>
            <Button type="button" onClick={() => void onStart()}>
              Edit content
            </Button>
          </EmptyContent>
        ) : null}
      </Empty>
    </div>
  );
}

function DraftEditor({
  admin,
  section,
  onSection,
  state,
  snapshot,
  revisionId,
  editSeq,
  status,
  reviewNote,
}: {
  admin: AdminUser;
  section: ContentSectionId;
  onSection: (id: ContentSectionId) => void;
  state: ContentEditorState;
  snapshot: HomeSnapshot;
  revisionId: string;
  editSeq: number;
  status: string;
  reviewNote: string | null;
}) {
  const canEdit = admin.permissions.includes("content.edit");
  const readOnly = status !== "draft" || !canEdit;
  const form = useForm<HomeSnapshot>({ defaultValues: snapshot });
  const values = useWatch({ control: form.control }) as HomeSnapshot;
  const issues = useMemo(() => contentIssues(values ?? snapshot), [values, snapshot]);
  const issueByPath = useMemo(() => new Map(issues.map((issue) => [issue.path, issue.message])), [issues]);
  const autosave = useAutosave(form, { id: revisionId, editSeq }, !readOnly);

  return (
    <FormProvider {...form}>
      <IssuesProvider value={{ issues, issueByPath, section, setSection: onSection }}>
        <div className="flex flex-col gap-6">
          <PageHeader
            title="Website"
            description="Edit the homepage, then send it for approval."
            actions={
              <>
                <SaveStatus state={autosave.state} onRetry={() => void autosave.flush()} />
                <PreviewButton
                  revisionId={revisionId}
                  savedSeq={autosave.savedSeq}
                  onOpen={() => autosave.flush()}
                />
                <WorkflowActions
                  state={state}
                  admin={admin}
                  saveState={autosave.state}
                  flush={autosave.flush}
                  editSeq={autosave.editSeq}
                />
              </>
            }
          />
          {autosave.state.kind === "conflict" ? (
            <Alert variant="destructive">
              <AlertTitle>Someone else saved changes to this draft.</AlertTitle>
              <AlertDescription>{autosave.state.message}</AlertDescription>
              <AlertAction>
                <Button type="button" size="sm" variant="outline" onClick={() => autosave.reload()}>
                  Reload
                </Button>
              </AlertAction>
            </Alert>
          ) : null}
          {reviewNote ? (
            <Alert variant="warning">
              <AlertTitle>Changes requested</AlertTitle>
              <AlertDescription>{reviewNote}</AlertDescription>
            </Alert>
          ) : null}
          {readOnly ? (
            <Alert variant="info">
              <AlertTitle>
                {status !== "draft"
                  ? "Waiting for approval — editing is locked until it's approved or sent back."
                  : "You can read this draft, but you don't have permission to edit it."}
              </AlertTitle>
            </Alert>
          ) : null}
          <div className="grid min-w-0 gap-6 lg:grid-cols-[13rem_minmax(0,1fr)] xl:grid-cols-[13rem_minmax(0,1fr)_18rem]">
            <SectionNav />
            <form className="min-w-0">
              <fieldset disabled={readOnly} className="contents">
                <SectionForm section={section} />
              </fieldset>
            </form>
            <RevisionRail state={state} canRestore={admin.permissions.includes("content.rollback")} />
          </div>
        </div>
      </IssuesProvider>
    </FormProvider>
  );
}

function EditorSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Website" description="Edit the homepage, then send it for approval." />
      <div className="grid min-w-0 gap-6 lg:grid-cols-[13rem_minmax(0,1fr)] xl:grid-cols-[13rem_minmax(0,1fr)_18rem]">
        <div className="hidden flex-col gap-2 lg:flex">
          {Array.from({ length: 10 }, (_, index) => (
            <Skeleton key={index} className="h-8" />
          ))}
        </div>
        <div className="flex flex-col gap-3">
          <Skeleton className="h-9" />
          <Skeleton className="h-9" />
          <Skeleton className="h-9" />
          <Skeleton className="h-9" />
        </div>
        <div className="flex flex-col gap-6">
          <Skeleton className="h-32" />
          <Skeleton className="h-32" />
        </div>
      </div>
    </div>
  );
}
