import { and, desc, eq, inArray, sql } from "drizzle-orm";

import { HOME_FIXTURE } from "@/content/home";
import { contentIssues } from "@/content/issues";
import {
  CONTENT_SCHEMA_VERSION,
  HOME_DOCUMENT_KEY,
  homeSnapshotSchema,
  type HomeSnapshot,
} from "@/content/schema";
import type { PermissionKey } from "../../authz/catalogue";
import type { Actor } from "../../authz/resolve";
import { getDb } from "../../db/client";
import { auditLogs, contentDocuments, contentRevisions, memberships, organisations, user } from "../../db/schema";
import { AppError } from "../../lib/errors";
import type { Executor } from "../notifications/outbox";
import { portraitIssue } from "./media";
import { clearPublishedCache } from "./published";

const OPEN = ["draft", "pending_approval", "approved"];

export type RevisionStatus =
  | "draft"
  | "pending_approval"
  | "approved"
  | "published"
  | "superseded"
  | "rejected";

export type Failure = {
  ok: false;
  reason:
    | "stale_draft"
    | "not_draft"
    | "not_publishable"
    | "stale_base"
    | "issues"
    | "own_change"
    | "not_restorable";
  message: string;
  fieldErrors?: Record<string, string>;
};
const fail = (reason: Failure["reason"], message: string, fieldErrors?: Record<string, string>): Failure => ({
  ok: false,
  reason,
  message,
  ...(fieldErrors ? { fieldErrors } : {}),
});

function need(actor: Actor, key: PermissionKey): void {
  if (!actor.permissions.has(key)) throw new AppError("forbidden", "You don't have permission to do that.");
}

async function documentFor(db: Executor, orgId: string) {
  const [found] = await db
    .select()
    .from(contentDocuments)
    .where(and(eq(contentDocuments.orgId, orgId), eq(contentDocuments.key, HOME_DOCUMENT_KEY)));
  if (found) return found;
  await db.insert(contentDocuments).values({ orgId, key: HOME_DOCUMENT_KEY }).onConflictDoNothing();
  const [created] = await db
    .select()
    .from(contentDocuments)
    .where(and(eq(contentDocuments.orgId, orgId), eq(contentDocuments.key, HOME_DOCUMENT_KEY)));
  return created!;
}

/** Locks the revision and its document (publishing and version numbering serialise on it). */
async function lockRevision(db: Executor, orgId: string, revisionId: string) {
  const [row] = await db
    .select({ revision: contentRevisions, documentId: contentDocuments.id, liveId: contentDocuments.publishedRevisionId })
    .from(contentRevisions)
    .innerJoin(contentDocuments, eq(contentDocuments.id, contentRevisions.documentId))
    .where(and(eq(contentRevisions.id, revisionId), eq(contentDocuments.orgId, orgId)))
    .for("update");
  if (!row) throw new AppError("not_found", "That version doesn't exist.");
  return row;
}

async function liveVersion(db: Executor, liveId: string | null): Promise<number | null> {
  if (!liveId) return null;
  const [row] = await db.select({ version: contentRevisions.version }).from(contentRevisions).where(eq(contentRevisions.id, liveId));
  return row?.version ?? null;
}

async function nextVersion(db: Executor, documentId: string): Promise<number> {
  const [row] = await db
    .select({ next: sql<number>`coalesce(max(${contentRevisions.version}), 0) + 1` })
    .from(contentRevisions)
    .where(eq(contentRevisions.documentId, documentId));
  return Number(row?.next ?? 1);
}

async function approvalRequired(db: Executor, orgId: string): Promise<boolean> {
  const [org] = await db.select({ settings: organisations.settings }).from(organisations).where(eq(organisations.id, orgId));
  const content = (org?.settings as { content?: { requireApproval?: unknown } } | undefined)?.content;
  return content?.requireApproval !== false;
}

function publishable(snapshot: unknown): { ok: true; content: HomeSnapshot } | Failure {
  const parsed = homeSnapshotSchema.safeParse(snapshot);
  if (!parsed.success) return fail("issues", "This version has content the site can't show.");
  const issues = contentIssues(parsed.data);
  if (issues.length === 0) return { ok: true, content: parsed.data };
  return fail(
    "issues",
    `Fix ${issues.length} ${issues.length === 1 ? "issue" : "issues"} first.`,
    Object.fromEntries(issues.map((issue) => [issue.path, issue.message])),
  );
}

async function audit(
  db: Executor,
  actor: Actor,
  action: string,
  target: { id: string; version: number },
  summary: string,
  diff?: Record<string, unknown>,
) {
  await db.insert(auditLogs).values({
    orgId: actor.orgId,
    actorMembershipId: actor.membershipId,
    actorType: "member",
    action: `content.${action}`,
    targetType: "content_revision",
    targetId: target.id,
    summary,
    ...(diff ? { diff } : {}),
  });
}

export async function loadEditorState(actor: Actor) {
  need(actor, "content.read");
  const db = getDb();
  const doc = await documentFor(db, actor.orgId);
  const history = await db
    .select({
      id: contentRevisions.id,
      version: contentRevisions.version,
      status: contentRevisions.status,
      basedOnVersion: contentRevisions.basedOnVersion,
      changeNote: contentRevisions.changeNote,
      reviewNote: contentRevisions.reviewNote,
      editSeq: contentRevisions.editSeq,
      createdBy: contentRevisions.createdBy,
      contributors: contentRevisions.contributors,
      authorName: user.name,
      createdAt: contentRevisions.createdAt,
      updatedAt: contentRevisions.updatedAt,
      submittedAt: contentRevisions.submittedAt,
      approvedAt: contentRevisions.approvedAt,
      publishedAt: contentRevisions.publishedAt,
    })
    .from(contentRevisions)
    .leftJoin(memberships, eq(memberships.id, contentRevisions.createdBy))
    .leftJoin(user, eq(user.id, memberships.userId))
    .where(eq(contentRevisions.documentId, doc.id))
    .orderBy(desc(contentRevisions.version))
    .limit(20);

  const openMeta = history.find((row) => OPEN.includes(row.status));
  let working: (typeof history)[number] & { status: RevisionStatus; snapshot: HomeSnapshot } | null = null;
  if (openMeta) {
    const [row] = await db.select({ snapshot: contentRevisions.snapshot }).from(contentRevisions).where(eq(contentRevisions.id, openMeta.id));
    const parsed = homeSnapshotSchema.safeParse(row?.snapshot);
    working = {
      ...openMeta,
      status: openMeta.status as RevisionStatus,
      snapshot: parsed.success ? parsed.data : HOME_FIXTURE,
    };
  }

  return {
    documentId: doc.id,
    liveVersion: await liveVersion(db, doc.publishedRevisionId),
    requireApproval: await approvalRequired(db, actor.orgId),
    viewer: { membershipId: actor.membershipId, isOwner: actor.isOwner },
    working,
    history: history.map((row) => ({ ...row, status: row.status as RevisionStatus })),
  };
}

export async function startDraft(actor: Actor): Promise<{ ok: true; revisionId: string }> {
  need(actor, "content.edit");
  return getDb().transaction(async (tx) => {
    const doc = await documentFor(tx, actor.orgId);
    await tx.select({ id: contentDocuments.id }).from(contentDocuments).where(eq(contentDocuments.id, doc.id)).for("update");
    const [open] = await tx
      .select({ id: contentRevisions.id })
      .from(contentRevisions)
      .where(and(eq(contentRevisions.documentId, doc.id), inArray(contentRevisions.status, OPEN)))
      .limit(1);
    if (open) return { ok: true as const, revisionId: open.id };

    const [live] = doc.publishedRevisionId
      ? await tx
          .select({ snapshot: contentRevisions.snapshot, version: contentRevisions.version })
          .from(contentRevisions)
          .where(eq(contentRevisions.id, doc.publishedRevisionId))
      : [];
    const version = await nextVersion(tx, doc.id);
    const [created] = await tx
      .insert(contentRevisions)
      .values({
        documentId: doc.id,
        version,
        schemaVersion: CONTENT_SCHEMA_VERSION,
        snapshot: live?.snapshot ?? HOME_FIXTURE,
        status: "draft",
        basedOnVersion: live?.version ?? null,
        createdBy: actor.membershipId,
        lastEditedBy: actor.membershipId,
        contributors: [actor.membershipId],
      })
      .returning({ id: contentRevisions.id, version: contentRevisions.version });
    await audit(tx, actor, "draft_started", created!, `Started version ${version}`);
    return { ok: true as const, revisionId: created!.id };
  });
}

export async function saveDraft(actor: Actor, input: { revisionId: string; editSeq: number; snapshot: HomeSnapshot }) {
  need(actor, "content.edit");
  return getDb().transaction(async (tx) => {
    const { revision } = await lockRevision(tx, actor.orgId, input.revisionId);
    if (revision.status !== "draft") return fail("not_draft", "This version was sent for approval, so it can't be edited now.");
    if (revision.editSeq !== input.editSeq) return fail("stale_draft", "Someone else saved changes to this draft.");
    const portrait = await portraitIssue(tx, actor.orgId, input.snapshot);
    if (portrait) return fail("issues", portrait, { "founder.portrait": portrait });
    const [saved] = await tx
      .update(contentRevisions)
      .set({
        snapshot: input.snapshot,
        editSeq: sql`${contentRevisions.editSeq} + 1`,
        updatedAt: sql`now()`,
        lastEditedBy: actor.membershipId,
        contributors: sql`case when ${actor.membershipId}::uuid = any(${contentRevisions.contributors})
          then ${contentRevisions.contributors}
          else array_append(${contentRevisions.contributors}, ${actor.membershipId}::uuid) end`,
      })
      .where(and(eq(contentRevisions.id, revision.id), eq(contentRevisions.editSeq, input.editSeq)))
      .returning({ editSeq: contentRevisions.editSeq, updatedAt: contentRevisions.updatedAt });
    if (!saved) return fail("stale_draft", "Someone else saved changes to this draft.");
    return { ok: true as const, editSeq: saved.editSeq, updatedAt: saved.updatedAt.toISOString() };
  });
}

export async function submitForApproval(actor: Actor, input: { revisionId: string; editSeq: number; changeNote: string }) {
  need(actor, "content.edit");
  return getDb().transaction(async (tx) => {
    const { revision } = await lockRevision(tx, actor.orgId, input.revisionId);
    if (revision.status !== "draft") return fail("not_draft", "This version isn't a draft any more.");
    if (revision.editSeq !== input.editSeq) return fail("stale_draft", "Someone else saved changes to this draft.");
    const portrait = await portraitIssue(tx, actor.orgId, revision.snapshot as HomeSnapshot);
    if (portrait) return fail("issues", portrait, { "founder.portrait": portrait });
    const check = publishable(revision.snapshot);
    if (!check.ok) return check;
    await tx
      .update(contentRevisions)
      .set({ status: "pending_approval", submittedAt: sql`now()`, changeNote: input.changeNote || null, reviewNote: null })
      .where(eq(contentRevisions.id, revision.id));
    await audit(tx, actor, "submitted", revision, `Sent version ${revision.version} for approval`);
    return { ok: true as const };
  });
}

export async function approveRevision(actor: Actor, input: { revisionId: string }) {
  need(actor, "content.review");
  return getDb().transaction(async (tx) => {
    const { revision } = await lockRevision(tx, actor.orgId, input.revisionId);
    if (revision.status !== "pending_approval") return fail("not_publishable", "This version isn't waiting for approval.");
    if (revision.contributors.includes(actor.membershipId) && !actor.isOwner) {
      return fail("own_change", "Someone else has to approve changes you made.");
    }
    await tx
      .update(contentRevisions)
      .set({ status: "approved", approvedBy: actor.membershipId, approvedAt: sql`now()` })
      .where(eq(contentRevisions.id, revision.id));
    await audit(tx, actor, "approved", revision, `Approved version ${revision.version}`);
    return { ok: true as const };
  });
}

export async function requestChanges(actor: Actor, input: { revisionId: string; note: string }) {
  need(actor, "content.review");
  return getDb().transaction(async (tx) => {
    const { revision } = await lockRevision(tx, actor.orgId, input.revisionId);
    if (revision.status !== "pending_approval" && revision.status !== "approved") {
      return fail("not_publishable", "This version isn't waiting for approval.");
    }
    await tx
      .update(contentRevisions)
      .set({ status: "draft", reviewNote: input.note, submittedAt: null, approvedBy: null, approvedAt: null })
      .where(eq(contentRevisions.id, revision.id));
    await audit(tx, actor, "changes_requested", revision, `Asked for changes to version ${revision.version}`, {
      note: input.note,
    });
    return { ok: true as const };
  });
}

export async function publishRevision(actor: Actor, input: { revisionId: string; force: boolean }) {
  need(actor, "content.publish");
  const result = await getDb().transaction(async (tx) => {
    const { revision, documentId, liveId } = await lockRevision(tx, actor.orgId, input.revisionId);
    const approvalOn = await approvalRequired(tx, actor.orgId);
    const allowed =
      revision.status === "approved" ||
      (!approvalOn && (revision.status === "draft" || revision.status === "pending_approval"));
    if (!allowed) {
      return fail(
        "not_publishable",
        approvalOn
          ? "This version needs approval before it goes live."
          : "Only a draft or approved version can go live.",
      );
    }
    const portrait = await portraitIssue(tx, actor.orgId, revision.snapshot as HomeSnapshot);
    if (portrait) return fail("issues", portrait, { "founder.portrait": portrait });
    const check = publishable(revision.snapshot);
    if (!check.ok) return check;
    const live = await liveVersion(tx, liveId);
    if (!input.force && live !== revision.basedOnVersion) {
      return fail(
        "stale_base",
        `The live page changed to version ${live} after this draft started from version ${revision.basedOnVersion ?? "none"}.`,
      );
    }
    if (liveId) await tx.update(contentRevisions).set({ status: "superseded" }).where(eq(contentRevisions.id, liveId));
    await tx
      .update(contentRevisions)
      .set({ status: "published", publishedBy: actor.membershipId, publishedAt: sql`now()` })
      .where(eq(contentRevisions.id, revision.id));
    await tx
      .update(contentDocuments)
      .set({ publishedRevisionId: revision.id, updatedAt: sql`now()` })
      .where(eq(contentDocuments.id, documentId));
    await audit(
      tx,
      actor,
      "published",
      revision,
      `Published version ${revision.version}`,
      input.force ? { forced: true, replacedVersion: live } : undefined,
    );
    return { ok: true as const, version: revision.version };
  });
  if (result.ok) clearPublishedCache();
  return result;
}

export async function discardDraft(actor: Actor, input: { revisionId: string }) {
  need(actor, "content.edit");
  return getDb().transaction(async (tx) => {
    const { revision } = await lockRevision(tx, actor.orgId, input.revisionId);
    if (revision.status !== "draft") return fail("not_draft", "Only a draft can be discarded.");
    await tx.delete(contentRevisions).where(eq(contentRevisions.id, revision.id));
    await audit(tx, actor, "discarded", revision, `Discarded draft version ${revision.version}`);
    return { ok: true as const };
  });
}

export async function restoreRevision(actor: Actor, input: { revisionId: string }) {
  need(actor, "content.rollback");
  const result = await getDb().transaction(async (tx) => {
    const { revision, documentId, liveId } = await lockRevision(tx, actor.orgId, input.revisionId);
    if (revision.status !== "superseded") return fail("not_restorable", "Only an earlier live version can be restored.");
    const portrait = await portraitIssue(tx, actor.orgId, revision.snapshot as HomeSnapshot);
    if (portrait) return fail("issues", portrait, { "founder.portrait": portrait });
    const check = publishable(revision.snapshot);
    if (!check.ok) return check;
    const version = await nextVersion(tx, documentId);
    const live = await liveVersion(tx, liveId);
    if (liveId) await tx.update(contentRevisions).set({ status: "superseded" }).where(eq(contentRevisions.id, liveId));
    const [created] = await tx
      .insert(contentRevisions)
      .values({
        documentId,
        version,
        schemaVersion: CONTENT_SCHEMA_VERSION,
        snapshot: check.content,
        status: "published",
        basedOnVersion: live,
        changeNote: `Restored version ${revision.version}`,
        createdBy: actor.membershipId,
        publishedBy: actor.membershipId,
        publishedAt: sql`now()`,
      })
      .returning({ id: contentRevisions.id, version: contentRevisions.version });
    await tx
      .update(contentDocuments)
      .set({ publishedRevisionId: created!.id, updatedAt: sql`now()` })
      .where(eq(contentDocuments.id, documentId));
    await audit(tx, actor, "restored", created!, `Restored version ${revision.version} as version ${version}`);
    return { ok: true as const, version };
  });
  if (result.ok) clearPublishedCache();
  return result;
}
