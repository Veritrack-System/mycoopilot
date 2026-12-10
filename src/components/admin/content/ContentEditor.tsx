import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { FormProvider, useForm, useWatch } from "react-hook-form";

import { EmptyState, LoadError } from "@/components/admin/kit/states";
import { Alert, AlertDescription, AlertTitle } from "@/components/reui/alert";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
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
import { StatusBadge } from "./StatusBadge";
import { useAutosave } from "./useAutosave";
import { WorkflowActions } from "./WorkflowActions";

const PAGE_TITLE = "Website content";
const PAGE_DESCRIPTION = "Homepage copy, reviewed before it goes live.";

const workspaceGrid =
  "grid min-w-0 items-start gap-6 lg:grid-cols-[12.5rem_minmax(0,1fr)] xl:grid-cols-[12.5rem_minmax(0,1fr)_16rem]";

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

  if (query.isError) {
    return (
      <div className="flex flex-col gap-6">
        <PageHeader title={PAGE_TITLE} description={PAGE_DESCRIPTION} />
        <LoadError title="We couldn't load this content." onRetry={() => void query.refetch()} retrying={query.isRefetching} />
      </div>
    );
  }
  if (query.isPending || !query.data) return <EditorSkeleton />;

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
      <PageHeader title={PAGE_TITLE} description={PAGE_DESCRIPTION} />
      <EmptyState
        title={liveVersion ? `The live page is version ${liveVersion}.` : "Nothing is live yet."}
        description={
          canEdit
            ? "Start a draft to make changes. Nothing changes on the site until it's published."
            : "Someone with edit access can start a draft. Nothing changes on the site until it's published."
        }
        action={
          canEdit ? (
            <Button type="button" onClick={() => void onStart()}>
              Edit content
            </Button>
          ) : undefined
        }
      />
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
        <div className="flex min-w-0 max-w-full flex-col gap-6">
          <div className="flex min-w-0 flex-col gap-3">
            <PageHeader title={PAGE_TITLE} description={PAGE_DESCRIPTION} />
            <div className="sticky top-12 z-10 -mx-4 flex min-w-0 flex-col gap-2 border-b bg-background px-4 py-2 md:-mx-6 md:px-6">
              <div className="flex min-w-0 items-center justify-between gap-2">
                {state.working ? (
                  <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-sm font-medium">Homepage</span>
                    <span className="text-xs text-muted-foreground tabular-nums">Version {state.working.version}</span>
                    <StatusBadge status={state.working.status} />
                  </div>
                ) : (
                  <span />
                )}
                <SaveStatus state={autosave.state} onRetry={() => void autosave.flush()} />
              </div>
              <div className="grid w-full min-w-0 grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center sm:self-end">
                <PreviewButton
                  revisionId={revisionId}
                  savedSeq={autosave.savedSeq}
                  onOpen={() => autosave.flush()}
                />
                <VersionSheet state={state} canRestore={admin.permissions.includes("content.rollback")} />
                <WorkflowActions
                  state={state}
                  admin={admin}
                  saveState={autosave.state}
                  flush={autosave.flush}
                  editSeq={autosave.editSeq}
                />
              </div>
            </div>
          </div>
          {autosave.state.kind === "conflict" ? (
            <LoadError title="Someone else saved changes to this draft." description={autosave.state.message} onRetry={() => autosave.reload()} />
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
          <div className={workspaceGrid}>
            <SectionNav />
            <form className="min-w-0 max-w-full overflow-x-clip [&_*]:min-w-0">
              <fieldset disabled={readOnly} className="contents">
                <SectionForm section={section} />
              </fieldset>
            </form>
            <div className="hidden min-w-0 xl:block">
              <RevisionRail state={state} canRestore={admin.permissions.includes("content.rollback")} />
            </div>
          </div>
        </div>
      </IssuesProvider>
    </FormProvider>
  );
}

function VersionSheet({ state, canRestore }: { state: ContentEditorState; canRestore: boolean }) {
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="w-full sm:w-auto xl:hidden">
          Versions
        </Button>
      </SheetTrigger>
      <SheetContent side="right" className="w-full min-h-0 overflow-y-auto sm:max-w-sm">
        <SheetHeader>
          <SheetTitle>Versions</SheetTitle>
          <SheetDescription>The open version and earlier homepage versions.</SheetDescription>
        </SheetHeader>
        <div className="min-w-0 px-4 pb-4">
          <RevisionRail state={state} canRestore={canRestore} />
        </div>
      </SheetContent>
    </Sheet>
  );
}

function EditorSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={PAGE_TITLE} description={PAGE_DESCRIPTION} />
      <div className={workspaceGrid}>
        <div className="hidden flex-col gap-1 lg:flex">
          {Array.from({ length: 10 }, (_, index) => (
            <Skeleton key={index} className="h-8" />
          ))}
        </div>
        <div className="flex flex-col gap-3">
          <Skeleton className="h-8" />
          <Skeleton className="h-8" />
          <Skeleton className="h-24" />
          <Skeleton className="h-8" />
        </div>
        <div className="hidden flex-col gap-3 xl:flex">
          <Skeleton className="h-28" />
          <Skeleton className="h-40" />
        </div>
      </div>
    </div>
  );
}
