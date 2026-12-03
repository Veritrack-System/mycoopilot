// @vitest-environment node

import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { HOME_FIXTURE } from "@/content/home";
import { AppError } from "@/server/lib/errors";
import {
  connectTestDatabase,
  createContentFixture,
  dropContentFixture,
} from "@/server/test/database";

const cloudinary = vi.hoisted(() => {
  const files = new Map<
    string,
    { publicId: string; url: string; format: string; bytes: number; width: number; height: number }
  >();
  return {
    files,
    getStoredImage: vi.fn(async (publicId: string) => files.get(publicId) ?? null),
    deleteStoredImage: vi.fn(async (publicId: string) => {
      files.delete(publicId);
    }),
  };
});

vi.mock("../../integrations/cloudinary", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../integrations/cloudinary")>();
  return {
    ...actual,
    getStoredImage: cloudinary.getStoredImage,
    deleteStoredImage: cloudinary.deleteStoredImage,
  };
});

const enabled = connectTestDatabase();

function putFile(
  publicId: string,
  extra: Partial<{ format: string; bytes: number; width: number; height: number }> = {},
) {
  cloudinary.files.set(publicId, {
    publicId,
    url: `https://res.cloudinary.com/demo/image/upload/${publicId}.jpg`,
    format: extra.format ?? "jpg",
    bytes: extra.bytes ?? 12_000,
    width: extra.width ?? 800,
    height: extra.height ?? 800,
  });
}

describe.skipIf(!enabled)("media library", () => {
  let fixture: Awaited<ReturnType<typeof createContentFixture>>;
  let media: typeof import("./media");
  let revisions: typeof import("./revisions");
  let cloudinaryMod: typeof import("../../integrations/cloudinary");
  let env: typeof import("../../env");
  let sql: ReturnType<typeof import("../../db/client")["getSql"]>;

  beforeAll(async () => {
    process.env["CLOUDINARY_CLOUD_NAME"] ||= "demo";
    process.env["CLOUDINARY_API_KEY"] ||= "key";
    process.env["CLOUDINARY_API_SECRET"] ||= "secret";
    process.env["CLOUDINARY_FOLDER"] ||= "coopilot-test";
    env = await import("../../env");
    env.resetServerEnvForTests();
    fixture = await createContentFixture();
    media = await import("./media");
    revisions = await import("./revisions");
    cloudinaryMod = await import("../../integrations/cloudinary");
    sql = (await import("../../db/client")).getSql();
  }, 30_000);

  afterAll(async () => {
    if (fixture) await dropContentFixture(fixture);
    await (await import("../../db/client")).closeDb();
  });

  beforeEach(async () => {
    cloudinary.files.clear();
    cloudinary.getStoredImage.mockClear();
    cloudinary.deleteStoredImage.mockClear();
    await sql`DELETE FROM content_revisions WHERE document_id IN (SELECT id FROM content_documents WHERE org_id = ${fixture.orgId})`;
    await sql`UPDATE content_documents SET published_revision_id = null WHERE org_id = ${fixture.orgId}`;
    await sql`DELETE FROM media_assets WHERE org_id = ${fixture.orgId} OR org_id = ${fixture.otherOrgId}`;
    (await import("./published")).clearPublishedCache();
  });

  async function recordImage(actor: typeof fixture.editorA, extra?: Parameters<typeof putFile>[1]) {
    const { publicId } = await media.createUpload(actor);
    putFile(publicId, extra);
    return media.finalizeUpload(actor, { publicId, alt: "Founder portrait" });
  }

  it("rejects a publicId from another organisation's folder", async () => {
    const publicId = `${cloudinaryMod.orgFolder(fixture.otherOrgId)}${randomUUID()}`;
    putFile(publicId);
    await expect(media.finalizeUpload(fixture.editorA, { publicId, alt: "Stolen" })).rejects.toMatchObject({
      code: "validation",
    });
  });

  it("returns the same row when finalize is retried", async () => {
    const first = await recordImage(fixture.editorA);
    const again = await media.finalizeUpload(fixture.editorA, { publicId: first.storageKey, alt: "Other alt" });
    expect(again.id).toBe(first.id);
    expect(again.alt).toBe(first.alt);
  });

  it("deletes and refuses a bad format or an oversized file", async () => {
    const bad = await media.createUpload(fixture.editorA);
    putFile(bad.publicId, { format: "gif" });
    await expect(media.finalizeUpload(fixture.editorA, { publicId: bad.publicId, alt: "Gif" })).rejects.toMatchObject({
      code: "validation",
    });
    expect(cloudinary.deleteStoredImage).toHaveBeenCalledWith(bad.publicId);

    const huge = await media.createUpload(fixture.editorA);
    putFile(huge.publicId, { bytes: media.MAX_IMAGE_BYTES + 1 });
    await expect(media.finalizeUpload(fixture.editorA, { publicId: huge.publicId, alt: "Huge" })).rejects.toMatchObject({
      code: "validation",
    });
    expect(cloudinary.deleteStoredImage).toHaveBeenCalledWith(huge.publicId);
  });

  it("hides another organisation's image from list, save, and delete", async () => {
    const ours = await recordImage(fixture.editorA);
    const theirs = await recordImage(fixture.other);
    const listed = await media.listMedia(fixture.editorA);
    expect(listed.map((row) => row.id)).toEqual([ours.id]);
    expect(listed.some((row) => row.id === theirs.id)).toBe(false);

    const started = await revisions.startDraft(fixture.editorA);
    const state = await revisions.loadEditorState(fixture.editorA);
    const snapshot = structuredClone(HOME_FIXTURE);
    snapshot.founder.portrait = { mediaId: theirs.id, alt: "Other org" };
    expect(
      await revisions.saveDraft(fixture.editorA, {
        revisionId: started.revisionId,
        editSeq: state.working!.editSeq,
        snapshot,
      }),
    ).toMatchObject({ ok: false, reason: "issues" });

    await expect(media.deleteMedia(fixture.other, { id: ours.id })).rejects.toMatchObject({ code: "not_found" });
  });

  it("blocks delete while the image is used on a draft", async () => {
    const asset = await recordImage(fixture.editorA);
    const started = await revisions.startDraft(fixture.editorA);
    const state = await revisions.loadEditorState(fixture.editorA);
    const snapshot = structuredClone(HOME_FIXTURE);
    snapshot.founder.portrait = { mediaId: asset.id, alt: asset.alt };
    const saved = await revisions.saveDraft(fixture.editorA, {
      revisionId: started.revisionId,
      editSeq: state.working!.editSeq,
      snapshot,
    });
    expect(saved.ok).toBe(true);
    expect(await media.deleteMedia(fixture.editorA, { id: asset.id })).toMatchObject({
      ok: false,
      reason: "in_use",
    });
  });

  it("blocks publish and restore when the portrait was deleted", async () => {
    const asset = await recordImage(fixture.editorA);
    const snapshot = structuredClone(HOME_FIXTURE);
    snapshot.founder.portrait = { mediaId: asset.id, alt: asset.alt };
    snapshot.faq.heading = "Questions, with a portrait.";
    const started = await revisions.startDraft(fixture.editorA);
    let state = await revisions.loadEditorState(fixture.editorA);
    const saved = await revisions.saveDraft(fixture.editorA, {
      revisionId: started.revisionId,
      editSeq: state.working!.editSeq,
      snapshot,
    });
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    await sql`UPDATE media_assets SET deleted_at = now() WHERE id = ${asset.id}`;
    expect(
      await revisions.submitForApproval(fixture.editorA, {
        revisionId: started.revisionId,
        editSeq: saved.editSeq,
        changeNote: "portrait",
      }),
    ).toMatchObject({ ok: false, reason: "issues" });

    await sql`UPDATE media_assets SET deleted_at = null WHERE id = ${asset.id}`;
    const submitted = await revisions.submitForApproval(fixture.editorA, {
      revisionId: started.revisionId,
      editSeq: saved.editSeq,
      changeNote: "portrait",
    });
    expect(submitted).toEqual({ ok: true });
    expect(await revisions.approveRevision(fixture.owner, { revisionId: started.revisionId })).toEqual({ ok: true });
    expect(await revisions.publishRevision(fixture.owner, { revisionId: started.revisionId, force: false })).toMatchObject({
      ok: true,
    });

    const next = await revisions.startDraft(fixture.editorA);
    state = await revisions.loadEditorState(fixture.editorA);
    const cleared = structuredClone(HOME_FIXTURE);
    cleared.faq.heading = "Questions, without a portrait.";
    const saved2 = await revisions.saveDraft(fixture.editorA, {
      revisionId: next.revisionId,
      editSeq: state.working!.editSeq,
      snapshot: cleared,
    });
    expect(saved2.ok).toBe(true);
    if (!saved2.ok) return;
    await revisions.submitForApproval(fixture.editorA, {
      revisionId: next.revisionId,
      editSeq: saved2.editSeq,
      changeNote: "no portrait",
    });
    await revisions.approveRevision(fixture.owner, { revisionId: next.revisionId });
    await revisions.publishRevision(fixture.owner, { revisionId: next.revisionId, force: false });

    expect(await media.deleteMedia(fixture.editorA, { id: asset.id })).toEqual({ ok: true });
    expect(await revisions.restoreRevision(fixture.owner, { revisionId: started.revisionId })).toMatchObject({
      ok: false,
      reason: "issues",
    });
  });

  it("forbids upload without media.upload", async () => {
    await expect(media.createUpload(fixture.viewer)).rejects.toBeInstanceOf(AppError);
    await expect(media.createUpload(fixture.viewer)).rejects.toMatchObject({ code: "forbidden" });
  });

  it("throws when Cloudinary keys are missing", async () => {
    const backup = {
      CLOUDINARY_CLOUD_NAME: process.env["CLOUDINARY_CLOUD_NAME"],
      CLOUDINARY_API_KEY: process.env["CLOUDINARY_API_KEY"],
      CLOUDINARY_API_SECRET: process.env["CLOUDINARY_API_SECRET"],
      CLOUDINARY_FOLDER: process.env["CLOUDINARY_FOLDER"],
    };
    delete process.env["CLOUDINARY_CLOUD_NAME"];
    delete process.env["CLOUDINARY_API_KEY"];
    delete process.env["CLOUDINARY_API_SECRET"];
    delete process.env["CLOUDINARY_FOLDER"];
    env.resetServerEnvForTests();
    try {
      await expect(media.createUpload(fixture.editorA)).rejects.toMatchObject({ code: "integration_unavailable" });
    } finally {
      if (backup.CLOUDINARY_CLOUD_NAME) process.env["CLOUDINARY_CLOUD_NAME"] = backup.CLOUDINARY_CLOUD_NAME;
      if (backup.CLOUDINARY_API_KEY) process.env["CLOUDINARY_API_KEY"] = backup.CLOUDINARY_API_KEY;
      if (backup.CLOUDINARY_API_SECRET) process.env["CLOUDINARY_API_SECRET"] = backup.CLOUDINARY_API_SECRET;
      if (backup.CLOUDINARY_FOLDER) process.env["CLOUDINARY_FOLDER"] = backup.CLOUDINARY_FOLDER;
      env.resetServerEnvForTests();
    }
  });
});
