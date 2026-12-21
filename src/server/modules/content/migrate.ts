import { and, eq, like, sql } from "drizzle-orm";

import { contentIssues } from "@/content/issues";
import { CONTENT_MIGRATIONS, migrationTag, type ContentMigration } from "@/content/migrations";
import { CONTENT_SCHEMA_VERSION, HOME_DOCUMENT_KEY, homeSnapshotSchema } from "@/content/schema";
import { getDb } from "../../db/client";
import { auditLogs, contentDocuments, contentRevisions } from "../../db/schema";
import type { Executor } from "../notifications/outbox";
import { clearPublishedCache } from "./published";

export type MigrationResult = {
  documentId: string;
  applied: string[];
  version: number | null;
  skipped?: string;
};

/**
 * Publishes every pending content migration (src/content/migrations.ts) on each live homepage,
 * as one new version per document, the same way a restore does: the old live version becomes
 * "superseded", so it can be restored from the CMS history. Idempotent and safe to run from
 * several places (the jobs tick and `pnpm content:migrate`): the document row is locked and a
 * migration counts as applied once a version's change note carries its tag.
 */
export async function applyContentMigrations(
  options: { migrations?: readonly ContentMigration[]; orgId?: string } = {},
): Promise<MigrationResult[]> {
  const migrations = options.migrations ?? CONTENT_MIGRATIONS;
  if (migrations.length === 0) return [];
  const db = getDb();
  const docs = await db
    .select({ id: contentDocuments.id })
    .from(contentDocuments)
    .where(
      options.orgId
        ? and(
            eq(contentDocuments.key, HOME_DOCUMENT_KEY),
            eq(contentDocuments.orgId, options.orgId),
          )
        : eq(contentDocuments.key, HOME_DOCUMENT_KEY),
    );

  const results: MigrationResult[] = [];
  for (const doc of docs) {
    const result = await db.transaction((tx) => migrateDocument(tx, doc.id, migrations));
    results.push(result);
  }
  if (results.some((result) => result.applied.length > 0)) clearPublishedCache();
  return results;
}

async function migrateDocument(
  tx: Executor,
  documentId: string,
  migrations: readonly ContentMigration[],
): Promise<MigrationResult> {
  const [doc] = await tx
    .select({ orgId: contentDocuments.orgId, liveId: contentDocuments.publishedRevisionId })
    .from(contentDocuments)
    .where(eq(contentDocuments.id, documentId))
    .for("update");
  if (!doc?.liveId) return { documentId, applied: [], version: null, skipped: "no live version" };

  const pending: ContentMigration[] = [];
  for (const migration of migrations) {
    const [done] = await tx
      .select({ id: contentRevisions.id })
      .from(contentRevisions)
      .where(
        and(
          eq(contentRevisions.documentId, documentId),
          like(contentRevisions.changeNote, `${migrationTag(migration.id)}%`),
        ),
      )
      .limit(1);
    if (!done) pending.push(migration);
  }
  if (pending.length === 0) return { documentId, applied: [], version: null };

  const [live] = await tx
    .select({ snapshot: contentRevisions.snapshot, version: contentRevisions.version })
    .from(contentRevisions)
    .where(eq(contentRevisions.id, doc.liveId));
  const parsed = homeSnapshotSchema.safeParse(live?.snapshot);
  if (!live || !parsed.success)
    return { documentId, applied: [], version: null, skipped: "live version unreadable" };

  let content = parsed.data;
  for (const migration of pending) content = migration.apply(content);
  const checked = homeSnapshotSchema.safeParse(content);
  const issues = checked.success ? contentIssues(checked.data) : [{ path: "", message: "invalid" }];
  if (!checked.success || issues.length > 0) {
    // Never publish a page the site can't show: leave the live version as it is.
    return {
      documentId,
      applied: [],
      version: null,
      skipped: `content issues: ${issues.map((i) => i.path).join(", ")}`,
    };
  }

  const [next] = await tx
    .select({ value: sql<number>`coalesce(max(${contentRevisions.version}), 0) + 1` })
    .from(contentRevisions)
    .where(eq(contentRevisions.documentId, documentId));
  const version = Number(next?.value ?? 1);
  const note = pending
    .map((migration) => `${migrationTag(migration.id)} ${migration.note}`)
    .join("; ");

  await tx
    .update(contentRevisions)
    .set({ status: "superseded" })
    .where(eq(contentRevisions.id, doc.liveId));
  const [created] = await tx
    .insert(contentRevisions)
    .values({
      documentId,
      version,
      schemaVersion: CONTENT_SCHEMA_VERSION,
      snapshot: checked.data,
      status: "published",
      basedOnVersion: live.version,
      changeNote: note.slice(0, 500),
      publishedAt: sql`now()`,
    })
    .returning({ id: contentRevisions.id });
  await tx
    .update(contentDocuments)
    .set({ publishedRevisionId: created!.id, updatedAt: sql`now()` })
    .where(eq(contentDocuments.id, documentId));
  await tx.insert(auditLogs).values({
    orgId: doc.orgId,
    actorType: "system",
    action: "content.published",
    targetType: "content_revision",
    targetId: created!.id,
    summary: `Published version ${version}: ${pending.map((migration) => migration.note).join("; ")}`,
    diff: { migrations: pending.map((migration) => migration.id), replacedVersion: live.version },
  });
  return { documentId, applied: pending.map((migration) => migration.id), version };
}
