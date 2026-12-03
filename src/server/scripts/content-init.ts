import { and, eq } from "drizzle-orm";

import { HOME_FIXTURE } from "@/content/home";
import { CONTENT_SCHEMA_VERSION, HOME_DOCUMENT_KEY } from "@/content/schema";
import { closeDb, getDb } from "../db/client";
import { contentDocuments, contentRevisions, organisations } from "../db/schema";
import type { Executor } from "../modules/notifications/outbox";
import { loadLocalEnv } from "./load-env";

/** Publishes version 1 from the fixture when the org has no live homepage. Idempotent. */
export async function initHomeContent(db: Executor, orgId?: string): Promise<number | null> {
  const id =
    orgId ??
    (await db.select({ id: organisations.id }).from(organisations).limit(1))[0]?.id;
  if (!id) {
    console.info("No organisation yet. Seed the workspace first.");
    return null;
  }

  const [existing] = await db
    .select({
      id: contentDocuments.id,
      publishedRevisionId: contentDocuments.publishedRevisionId,
    })
    .from(contentDocuments)
    .where(and(eq(contentDocuments.orgId, id), eq(contentDocuments.key, HOME_DOCUMENT_KEY)))
    .limit(1);

  if (existing?.publishedRevisionId) {
    const [live] = await db
      .select({ version: contentRevisions.version })
      .from(contentRevisions)
      .where(eq(contentRevisions.id, existing.publishedRevisionId));
    const version = live?.version ?? null;
    console.info(`Homepage already live at version ${version}.`);
    return version;
  }

  let documentId = existing?.id;
  if (!documentId) {
    const [created] = await db
      .insert(contentDocuments)
      .values({ orgId: id, key: HOME_DOCUMENT_KEY })
      .onConflictDoNothing()
      .returning({ id: contentDocuments.id });
    documentId = created?.id;
    if (!documentId) {
      const [row] = await db
        .select({ id: contentDocuments.id })
        .from(contentDocuments)
        .where(and(eq(contentDocuments.orgId, id), eq(contentDocuments.key, HOME_DOCUMENT_KEY)));
      documentId = row?.id;
    }
  }
  if (!documentId) throw new Error("Couldn't create the home document.");

  const [revision] = await db
    .insert(contentRevisions)
    .values({
      documentId,
      version: 1,
      schemaVersion: CONTENT_SCHEMA_VERSION,
      snapshot: HOME_FIXTURE,
      status: "published",
      changeNote: "Initial content",
    })
    .returning({ id: contentRevisions.id, version: contentRevisions.version });
  await db
    .update(contentDocuments)
    .set({ publishedRevisionId: revision!.id, updatedAt: new Date() })
    .where(eq(contentDocuments.id, documentId));
  console.info(`Published homepage version ${revision!.version}.`);
  return revision!.version;
}

const isMain = process.argv[1]?.replaceAll("\\", "/").endsWith("content-init.ts");
if (isMain) {
  loadLocalEnv();
  const db = getDb();
  await initHomeContent(db);
  await closeDb();
}
