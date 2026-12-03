import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { homeSnapshotSchema } from "@/content/schema";
import { requireActor } from "./middleware";

const revisionInput = z.object({ revisionId: z.string().uuid() });

/** Public: the live homepage (or the fixture). */
export const getPublishedHome = createServerFn({ method: "GET" }).handler(async () => {
  const { loadPublishedHome } = await import("@/server/modules/content/published");
  return loadPublishedHome();
});

export const getRevisionPreview = createServerFn({ method: "GET" })
  .middleware([requireActor])
  .validator((input: unknown) => revisionInput.parse(input))
  .handler(async ({ context, data }) => {
    const { loadRevisionPreview } = await import("@/server/modules/content/published");
    return loadRevisionPreview(context.actor, data.revisionId);
  });

export const getContentEditor = createServerFn({ method: "GET" })
  .middleware([requireActor])
  .handler(async ({ context }) => {
    const { loadEditorState } = await import("@/server/modules/content/revisions");
    return loadEditorState(context.actor);
  });

export const startContentDraft = createServerFn({ method: "POST" })
  .middleware([requireActor])
  .handler(async ({ context }) => {
    const { startDraft } = await import("@/server/modules/content/revisions");
    return startDraft(context.actor);
  });

export const saveContentDraft = createServerFn({ method: "POST" })
  .middleware([requireActor])
  .validator((input: unknown) =>
    revisionInput.extend({ editSeq: z.number().int().min(0), snapshot: homeSnapshotSchema }).parse(input),
  )
  .handler(async ({ context, data }) => {
    const { saveDraft } = await import("@/server/modules/content/revisions");
    return saveDraft(context.actor, data);
  });

export const submitContent = createServerFn({ method: "POST" })
  .middleware([requireActor])
  .validator((input: unknown) =>
    revisionInput.extend({ editSeq: z.number().int().min(0), changeNote: z.string().max(300) }).parse(input),
  )
  .handler(async ({ context, data }) => {
    const { submitForApproval } = await import("@/server/modules/content/revisions");
    return submitForApproval(context.actor, data);
  });

export const approveContent = createServerFn({ method: "POST" })
  .middleware([requireActor])
  .validator((input: unknown) => revisionInput.parse(input))
  .handler(async ({ context, data }) => {
    const { approveRevision } = await import("@/server/modules/content/revisions");
    return approveRevision(context.actor, data);
  });

export const requestContentChanges = createServerFn({ method: "POST" })
  .middleware([requireActor])
  .validator((input: unknown) =>
    revisionInput.extend({ note: z.string().trim().min(1).max(500) }).parse(input),
  )
  .handler(async ({ context, data }) => {
    const { requestChanges } = await import("@/server/modules/content/revisions");
    return requestChanges(context.actor, data);
  });

export const publishContent = createServerFn({ method: "POST" })
  .middleware([requireActor])
  .validator((input: unknown) =>
    revisionInput.extend({ force: z.boolean().default(false) }).parse(input),
  )
  .handler(async ({ context, data }) => {
    const { publishRevision } = await import("@/server/modules/content/revisions");
    return publishRevision(context.actor, data);
  });

export const discardContentDraft = createServerFn({ method: "POST" })
  .middleware([requireActor])
  .validator((input: unknown) => revisionInput.parse(input))
  .handler(async ({ context, data }) => {
    const { discardDraft } = await import("@/server/modules/content/revisions");
    return discardDraft(context.actor, data);
  });

export const restoreContent = createServerFn({ method: "POST" })
  .middleware([requireActor])
  .validator((input: unknown) => revisionInput.parse(input))
  .handler(async ({ context, data }) => {
    const { restoreRevision } = await import("@/server/modules/content/revisions");
    return restoreRevision(context.actor, data);
  });

export type ContentEditorState = Awaited<ReturnType<typeof getContentEditor>>;
export type ContentRevisionMeta = ContentEditorState["history"][number];
export type PublishedHome = Awaited<ReturnType<typeof getPublishedHome>>;
