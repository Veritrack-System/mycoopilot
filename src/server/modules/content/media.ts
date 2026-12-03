import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";

import { HOME_DOCUMENT_KEY, type HomeSnapshot } from "@/content/schema";
import type { Actor } from "../../authz/resolve";
import { getDb } from "../../db/client";
import { auditLogs, contentDocuments, contentRevisions, mediaAssets } from "../../db/schema";
import {
  IMAGE_FORMATS,
  deleteStoredImage,
  getStoredImage,
  orgFolder,
  signUpload,
} from "../../integrations/cloudinary";
import { cloudinaryConfigured } from "../../env";
import { AppError } from "../../lib/errors";
import type { Executor } from "../notifications/outbox";

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const OPEN = ["draft", "pending_approval", "approved"];

function need(actor: Actor, key: "media.read" | "media.upload" | "media.delete") {
  if (!actor.permissions.has(key)) throw new AppError("forbidden", "You don't have permission to do that.");
}

export function storageStatus(actor: Actor) {
  need(actor, "media.read");
  return { storageReady: cloudinaryConfigured() };
}

function mimeFromFormat(format: string) {
  if (format === "jpg" || format === "jpeg") return "image/jpeg";
  return `image/${format}`;
}

async function usage(db: Executor, orgId: string, mediaId: string): Promise<("live" | "draft")[]> {
  const [doc] = await db
    .select()
    .from(contentDocuments)
    .where(and(eq(contentDocuments.orgId, orgId), eq(contentDocuments.key, HOME_DOCUMENT_KEY)));
  if (!doc) return [];
  const used: ("live" | "draft")[] = [];
  if (doc.publishedRevisionId) {
    const [live] = await db
      .select({ snapshot: contentRevisions.snapshot })
      .from(contentRevisions)
      .where(eq(contentRevisions.id, doc.publishedRevisionId));
    if (live?.snapshot.founder.portrait?.mediaId === mediaId) used.push("live");
  }
  const [open] = await db
    .select({ snapshot: contentRevisions.snapshot })
    .from(contentRevisions)
    .where(and(eq(contentRevisions.documentId, doc.id), inArray(contentRevisions.status, OPEN)))
    .limit(1);
  if (open?.snapshot.founder.portrait?.mediaId === mediaId) used.push("draft");
  return used;
}

export async function portraitIssue(db: Executor, orgId: string, snapshot: HomeSnapshot): Promise<string | null> {
  const ref = snapshot.founder.portrait;
  if (!ref) return null;
  const [asset] = await db
    .select({ id: mediaAssets.id })
    .from(mediaAssets)
    .where(and(eq(mediaAssets.id, ref.mediaId), eq(mediaAssets.orgId, orgId), isNull(mediaAssets.deletedAt)))
    .limit(1);
  return asset ? null : "Choose an image that's in the library.";
}

export async function listMedia(actor: Actor) {
  need(actor, "media.read");
  const rows = await getDb()
    .select()
    .from(mediaAssets)
    .where(and(eq(mediaAssets.orgId, actor.orgId), isNull(mediaAssets.deletedAt)))
    .orderBy(desc(mediaAssets.createdAt));
  return Promise.all(
    rows.map(async (row) => ({
      ...row,
      usedIn: await usage(getDb(), actor.orgId, row.id),
    })),
  );
}

export async function createUpload(actor: Actor) {
  need(actor, "media.upload");
  const publicId = `${orgFolder(actor.orgId)}${crypto.randomUUID()}`;
  return { publicId, ...signUpload(publicId) };
}

export async function finalizeUpload(actor: Actor, input: { publicId: string; alt: string }) {
  need(actor, "media.upload");
  const prefix = orgFolder(actor.orgId);
  const rest = input.publicId.startsWith(prefix) ? input.publicId.slice(prefix.length) : "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(rest)) {
    throw new AppError("validation", "That upload isn't valid.");
  }
  const alt = input.alt.trim();
  if (alt.length < 1 || alt.length > 200) throw new AppError("validation", "Alt text must be 1 to 200 characters.");

  const [existing] = await getDb()
    .select()
    .from(mediaAssets)
    .where(eq(mediaAssets.storageKey, input.publicId))
    .limit(1);
  if (existing && existing.orgId === actor.orgId) return existing;

  const stored = await getStoredImage(input.publicId);
  if (!stored) throw new AppError("not_found", "That image isn't in storage yet.");
  const format = stored.format.toLowerCase();
  if (!(IMAGE_FORMATS as readonly string[]).includes(format) || stored.bytes > MAX_IMAGE_BYTES) {
    await deleteStoredImage(input.publicId);
    throw new AppError("validation", "That file isn't an allowed image, or it's too large.");
  }

  try {
    return await getDb().transaction(async (tx) => {
      const [row] = await tx
        .insert(mediaAssets)
        .values({
          orgId: actor.orgId,
          storageKey: stored.publicId,
          url: stored.url,
          mime: mimeFromFormat(format),
          bytes: stored.bytes,
          width: stored.width,
          height: stored.height,
          alt,
          uploadedBy: actor.membershipId,
        })
        .returning();
      await tx.insert(auditLogs).values({
        orgId: actor.orgId,
        actorMembershipId: actor.membershipId,
        actorType: "member",
        action: "media.uploaded",
        targetType: "media_asset",
        targetId: row!.id,
        summary: "Uploaded an image",
      });
      return row!;
    });
  } catch {
    const [clash] = await getDb()
      .select()
      .from(mediaAssets)
      .where(eq(mediaAssets.storageKey, input.publicId))
      .limit(1);
    if (clash) return clash;
    throw new AppError("conflict", "The image couldn't be recorded. Try again.");
  }
}

export async function updateMedia(actor: Actor, input: { id: string; alt: string }) {
  need(actor, "media.upload");
  const alt = input.alt.trim();
  if (alt.length < 1 || alt.length > 200) throw new AppError("validation", "Alt text must be 1 to 200 characters.");
  return getDb().transaction(async (tx) => {
    const [row] = await tx
      .update(mediaAssets)
      .set({ alt })
      .where(and(eq(mediaAssets.id, input.id), eq(mediaAssets.orgId, actor.orgId), isNull(mediaAssets.deletedAt)))
      .returning();
    if (!row) throw new AppError("not_found", "That image isn't in the library.");
    await tx.insert(auditLogs).values({
      orgId: actor.orgId,
      actorMembershipId: actor.membershipId,
      actorType: "member",
      action: "media.updated",
      targetType: "media_asset",
      targetId: row.id,
      summary: "Updated image alt text",
    });
    return row;
  });
}

export async function deleteMedia(actor: Actor, input: { id: string }) {
  need(actor, "media.delete");
  const result = await getDb().transaction(async (tx) => {
    await tx.select({ id: contentDocuments.id }).from(contentDocuments).where(eq(contentDocuments.orgId, actor.orgId)).for("update");
    const usedIn = await usage(tx, actor.orgId, input.id);
    if (usedIn.length > 0) return { ok: false as const, reason: "in_use" as const, usedIn };
    const [row] = await tx
      .update(mediaAssets)
      .set({ deletedAt: sql`now()` })
      .where(and(eq(mediaAssets.id, input.id), eq(mediaAssets.orgId, actor.orgId), isNull(mediaAssets.deletedAt)))
      .returning({ storageKey: mediaAssets.storageKey, id: mediaAssets.id });
    if (!row) throw new AppError("not_found", "That image isn't in the library.");
    await tx.insert(auditLogs).values({
      orgId: actor.orgId,
      actorMembershipId: actor.membershipId,
      actorType: "member",
      action: "media.deleted",
      targetType: "media_asset",
      targetId: row.id,
      summary: "Deleted an image",
    });
    return { ok: true as const, storageKey: row.storageKey };
  });
  if (!result.ok) return result;
  try {
    await deleteStoredImage(result.storageKey);
  } catch (error) {
    console.error("Cloudinary delete failed after the library row was removed", result.storageKey, error);
  }
  return { ok: true as const };
}
