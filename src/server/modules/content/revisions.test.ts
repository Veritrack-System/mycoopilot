// @vitest-environment node

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { HOME_FIXTURE } from "@/content/home";
import { AppError } from "@/server/lib/errors";
import {
  connectTestDatabase,
  createContentFixture,
  dropContentFixture,
} from "@/server/test/database";

const enabled = connectTestDatabase();

describe.skipIf(!enabled)("content revisions", () => {
  let fixture: Awaited<ReturnType<typeof createContentFixture>>;
  let revisions: typeof import("./revisions");
  let published: typeof import("./published");
  let db: Awaited<ReturnType<(typeof import("../../db/client"))["getDb"]>>;

  beforeAll(async () => {
    fixture = await createContentFixture();
    revisions = await import("./revisions");
    published = await import("./published");
    db = (await import("../../db/client")).getDb();
  }, 30_000);

  afterAll(async () => {
    if (fixture) await dropContentFixture(fixture);
    await (await import("../../db/client")).closeDb();
  });

  it("reuses one open draft and seeds v1 from the fixture", async () => {
    const first = await revisions.startDraft(fixture.editorA);
    const second = await revisions.startDraft(fixture.editorA);
    expect(second.revisionId).toBe(first.revisionId);
    const state = await revisions.loadEditorState(fixture.editorA);
    expect(state.working?.version).toBe(1);
    expect(state.working?.snapshot.hero.eyebrow).toBe(HOME_FIXTURE.hero.eyebrow);
  });

  it("increments editSeq and rejects a stale save", async () => {
    const { revisionId } = await revisions.startDraft(fixture.editorA);
    const state = await revisions.loadEditorState(fixture.editorA);
    const first = await revisions.saveDraft(fixture.editorA, {
      revisionId,
      editSeq: state.working!.editSeq,
      snapshot: state.working!.snapshot,
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.editSeq).toBe(state.working!.editSeq + 1);
    const stale = await revisions.saveDraft(fixture.editorA, {
      revisionId,
      editSeq: state.working!.editSeq,
      snapshot: state.working!.snapshot,
    });
    expect(stale).toMatchObject({ ok: false, reason: "stale_draft" });
  });

  it("returns field errors when submitting a blank required field", async () => {
    const { revisionId } = await revisions.startDraft(fixture.editorA);
    const state = await revisions.loadEditorState(fixture.editorA);
    const snapshot = structuredClone(state.working!.snapshot);
    snapshot.faq.items[0]!.answer = "";
    const saved = await revisions.saveDraft(fixture.editorA, {
      revisionId,
      editSeq: state.working!.editSeq,
      snapshot,
    });
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    const submitted = await revisions.submitForApproval(fixture.editorA, {
      revisionId,
      editSeq: saved.editSeq,
      changeNote: "blank faq",
    });
    expect(submitted).toMatchObject({
      ok: false,
      reason: "issues",
    });
    if (submitted.ok) return;
    expect(submitted.fieldErrors).toHaveProperty("faq.items.0.answer");
  });

  it("blocks contributors from approving unless they are the owner", async () => {
    const started = await revisions.startDraft(fixture.editorA);
    const state = await revisions.loadEditorState(fixture.editorA);
    const snapshot = structuredClone(HOME_FIXTURE);
    snapshot.faq.heading = "Updated questions.";
    const saved = await revisions.saveDraft(fixture.editorB, {
      revisionId: started.revisionId,
      editSeq: state.working!.editSeq,
      snapshot,
    });
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    await revisions.submitForApproval(fixture.editorA, {
      revisionId: started.revisionId,
      editSeq: saved.editSeq,
      changeNote: "copy",
    });
    expect(
      await revisions.approveRevision(fixture.editorA, { revisionId: started.revisionId }),
    ).toMatchObject({
      ok: false,
      reason: "own_change",
    });
    expect(
      await revisions.approveRevision(fixture.editorB, { revisionId: started.revisionId }),
    ).toMatchObject({
      ok: false,
      reason: "own_change",
    });
    expect(
      await revisions.approveRevision(fixture.owner, { revisionId: started.revisionId }),
    ).toEqual({
      ok: true,
    });
  });

  it("publishes v1 then v2 and supersedes the earlier live version", async () => {
    published.clearPublishedCache();
    const live = await published.loadPublishedHome();
    expect(live.version).toBeNull();

    const open = await revisions.loadEditorState(fixture.owner);
    expect(open.working?.status).toBe("approved");
    const publishedV1 = await revisions.publishRevision(fixture.owner, {
      revisionId: open.working!.id,
      force: false,
    });
    expect(publishedV1).toEqual({ ok: true, version: 1 });

    published.clearPublishedCache();
    expect((await published.loadPublishedHome()).version).toBe(1);

    const v2 = await revisions.startDraft(fixture.editorA);
    const state = await revisions.loadEditorState(fixture.editorA);
    const snapshot = structuredClone(state.working!.snapshot);
    snapshot.faq.heading = "Version two.";
    const saved = await revisions.saveDraft(fixture.editorA, {
      revisionId: v2.revisionId,
      editSeq: state.working!.editSeq,
      snapshot,
    });
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    await revisions.submitForApproval(fixture.editorA, {
      revisionId: v2.revisionId,
      editSeq: saved.editSeq,
      changeNote: "v2",
    });
    await revisions.approveRevision(fixture.owner, { revisionId: v2.revisionId });
    expect(
      await revisions.publishRevision(fixture.owner, { revisionId: v2.revisionId, force: false }),
    ).toEqual({
      ok: true,
      version: 2,
    });
    const history = await revisions.loadEditorState(fixture.owner);
    expect(history.liveVersion).toBe(2);
    expect(history.history.find((row) => row.version === 1)?.status).toBe("superseded");
  });

  it("rejects a draft based on a restored live version unless force is set", async () => {
    const draft = await revisions.startDraft(fixture.editorA);
    const state = await revisions.loadEditorState(fixture.editorA);
    expect(state.working?.basedOnVersion).toBe(2);
    const snapshot = structuredClone(state.working!.snapshot);
    snapshot.faq.heading = "Stale base.";
    const saved = await revisions.saveDraft(fixture.editorA, {
      revisionId: draft.revisionId,
      editSeq: state.working!.editSeq,
      snapshot,
    });
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;

    const history = await revisions.loadEditorState(fixture.owner);
    const v1 = history.history.find((row) => row.version === 1)!;
    const restored = await revisions.restoreRevision(fixture.owner, { revisionId: v1.id });
    expect(restored).toEqual({ ok: true, version: 4 });

    await revisions.submitForApproval(fixture.editorA, {
      revisionId: draft.revisionId,
      editSeq: saved.editSeq,
      changeNote: "stale",
    });
    await revisions.approveRevision(fixture.owner, { revisionId: draft.revisionId });
    expect(
      await revisions.publishRevision(fixture.owner, {
        revisionId: draft.revisionId,
        force: false,
      }),
    ).toMatchObject({
      ok: false,
      reason: "stale_base",
    });
    expect(
      await revisions.publishRevision(fixture.owner, { revisionId: draft.revisionId, force: true }),
    ).toEqual({
      ok: true,
      version: 3,
    });
  });

  it("freezes snapshots that are no longer drafts", async () => {
    const live = await revisions.loadEditorState(fixture.owner);
    const publishedId = live.history.find((row) => row.status === "published")!.id;
    const sql = (await import("../../db/client")).getSql();
    await expect(
      sql`UPDATE content_revisions SET snapshot = '{}'::jsonb WHERE id = ${publishedId}`,
    ).rejects.toThrow(/snapshot cannot change/);
  });

  it("allows only one open revision", async () => {
    const { revisionId } = await revisions.startDraft(fixture.editorA);
    const state = await revisions.loadEditorState(fixture.editorA);
    await expect(
      db.insert((await import("../../db/schema")).contentRevisions).values({
        documentId: state.documentId,
        version: 99,
        schemaVersion: 1,
        snapshot: HOME_FIXTURE,
        status: "draft",
      }),
    ).rejects.toThrow();
    await revisions.discardDraft(fixture.editorA, { revisionId });
  });

  it("forbids viewers from saving and hides other orgs' revisions", async () => {
    const { revisionId } = await revisions.startDraft(fixture.editorA);
    const state = await revisions.loadEditorState(fixture.editorA);
    await expect(
      revisions.saveDraft(fixture.viewer, {
        revisionId,
        editSeq: state.working!.editSeq,
        snapshot: state.working!.snapshot,
      }),
    ).rejects.toBeInstanceOf(AppError);
    const otherDraft = await revisions.startDraft(fixture.other);
    await expect(
      published.loadRevisionPreview(fixture.editorA, otherDraft.revisionId),
    ).rejects.toMatchObject({
      code: "not_found",
    });
    await revisions.discardDraft(fixture.editorA, { revisionId });
    await revisions.discardDraft(fixture.other, { revisionId: otherDraft.revisionId });
  });

  it("omits hidden items from the live page and serves the last good copy when the database fails", async () => {
    published.clearPublishedCache();
    const live = await published.loadPublishedHome();
    expect(live.content.testimonials.items.length).toBeGreaterThan(0);
    expect(live.content.testimonials.items.every((item) => item.published)).toBe(true);
    expect(live.content.faq.items.every((item) => item.published)).toBe(true);

    const client = await import("../../db/client");
    const url = process.env["DATABASE_URL"];
    process.env["DATABASE_URL"] = "postgres://invalid:invalid@127.0.0.1:1/none";
    await client.closeDb();
    const cached = await published.loadPublishedHome();
    expect(cached.version).toBe(live.version);
    process.env["DATABASE_URL"] = url;
    await client.closeDb();
    db = client.getDb();
  });

  it("returns the fixture with no document and the live snapshot after publish", async () => {
    published.clearPublishedCache();
    const empty = await published.loadPublishedHome();
    expect(empty.version).not.toBeNull();
    expect(empty.content.hero.eyebrow).toBe(HOME_FIXTURE.hero.eyebrow);
  });
});
