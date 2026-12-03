import { and, eq, isNull } from "drizzle-orm";

import { HOME_FIXTURE } from "@/content/home";
import {
  HOME_DOCUMENT_KEY,
  homeSnapshotSchema,
  type HomeContent,
  type HomeSnapshot,
} from "@/content/schema";
import type { Actor } from "../../authz/resolve";
import { getDb } from "../../db/client";
import { contentDocuments, contentRevisions, mediaAssets } from "../../db/schema";
import { AppError } from "../../lib/errors";

export type PublishedHome = { content: HomeContent; version: number | null };

const TTL_MS = 15_000;
let cache: { at: number; value: PublishedHome } | null = null;

/** The live homepage. One organisation in this release, so the `home` document is unique. */
export async function loadPublishedHome(): Promise<PublishedHome> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.value;
  try {
    const read = await readPublished();
    const value = { ...read, content: visibleOnly(read.content) };
    cache = { at: Date.now(), value };
    return value;
  } catch (error) {
    console.error("Couldn't read the published homepage", error);
    return cache?.value ?? { content: visibleOnly(await resolveMedia(HOME_FIXTURE, null)), version: null };
  }
}

/** Same server instance only; other instances catch up within TTL_MS, the CDN within 60 s. */
export function clearPublishedCache(): void {
  cache = null;
}

async function readPublished(): Promise<PublishedHome> {
  const [row] = await getDb()
    .select({ snapshot: contentRevisions.snapshot, version: contentRevisions.version, orgId: contentDocuments.orgId })
    .from(contentDocuments)
    .innerJoin(contentRevisions, eq(contentRevisions.id, contentDocuments.publishedRevisionId))
    .where(eq(contentDocuments.key, HOME_DOCUMENT_KEY))
    .limit(1);
  if (!row) return { content: await resolveMedia(HOME_FIXTURE, null), version: null };
  const parsed = homeSnapshotSchema.safeParse(row.snapshot);
  if (!parsed.success) {
    console.error("Published homepage snapshot failed validation; serving the fixture", parsed.error.issues.slice(0, 3));
    return { content: await resolveMedia(HOME_FIXTURE, null), version: null };
  }
  return { content: await resolveMedia(parsed.data, row.orgId), version: row.version };
}

/** Hidden items (unapproved testimonials, draft FAQs…) must never reach the public page's data. */
export function visibleOnly(content: HomeContent): HomeContent {
  const shown = <T extends { published: boolean }>(items: T[]) => items.filter((item) => item.published);
  return {
    ...content,
    problem: { ...content.problem, statements: shown(content.problem.statements) },
    outcomes: { ...content.outcomes, items: shown(content.outcomes.items) },
    waysToWork: { ...content.waysToWork, offers: shown(content.waysToWork.offers) },
    proof: { ...content.proof, cases: shown(content.proof.cases) },
    testimonials: { ...content.testimonials, items: shown(content.testimonials.items) },
    faq: { ...content.faq, items: shown(content.faq.items) },
  };
}

export async function resolveMedia(snapshot: HomeSnapshot, orgId: string | null): Promise<HomeContent> {
  const ref = snapshot.founder.portrait;
  let portrait: HomeContent["founder"]["portrait"] = null;
  if (ref && orgId) {
    const [asset] = await getDb()
      .select({ url: mediaAssets.url, width: mediaAssets.width, height: mediaAssets.height })
      .from(mediaAssets)
      .where(and(eq(mediaAssets.id, ref.mediaId), eq(mediaAssets.orgId, orgId), isNull(mediaAssets.deletedAt)))
      .limit(1);
    if (asset) portrait = { src: asset.url, alt: ref.alt, width: asset.width, height: asset.height };
  }
  return { ...snapshot, founder: { ...snapshot.founder, portrait } };
}

/** Any revision of the actor's organisation, rendered as the site would. `content.read`. */
export async function loadRevisionPreview(actor: Actor, revisionId: string) {
  if (!actor.permissions.has("content.read")) throw new AppError("forbidden", "You don't have access to content.");
  const [row] = await getDb()
    .select({ snapshot: contentRevisions.snapshot, version: contentRevisions.version, status: contentRevisions.status })
    .from(contentRevisions)
    .innerJoin(contentDocuments, eq(contentDocuments.id, contentRevisions.documentId))
    .where(and(eq(contentRevisions.id, revisionId), eq(contentDocuments.orgId, actor.orgId)))
    .limit(1);
  if (!row) throw new AppError("not_found", "That version doesn't exist.");
  const parsed = homeSnapshotSchema.safeParse(row.snapshot);
  if (!parsed.success) throw new AppError("validation", "This version can't be previewed.");
  return { version: row.version, status: row.status, content: await resolveMedia(parsed.data, actor.orgId) };
}
