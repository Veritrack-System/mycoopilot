// @vitest-environment node

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { HOME_FIXTURE } from "@/content/home";
import { CONTENT_MIGRATIONS } from "@/content/migrations";
import {
  connectTestDatabase,
  createContentFixture,
  dropContentFixture,
} from "@/server/test/database";

const enabled = connectTestDatabase();

describe.skipIf(!enabled)("content migrations (database)", () => {
  let fixture: Awaited<ReturnType<typeof createContentFixture>>;

  beforeAll(async () => {
    fixture = await createContentFixture();
  }, 30_000);

  afterAll(async () => {
    if (fixture) await dropContentFixture(fixture);
    await (await import("../../db/client")).closeDb();
  });

  it("publishes the pending migrations once, keeping CMS edits and the old version restorable", async () => {
    const { getSql } = await import("../../db/client");
    const { applyContentMigrations } = await import("./migrate");

    // v1 is the pre-review live page, with one unrelated CMS edit. (Published versions are
    // frozen by a database trigger, so it is inserted as published rather than edited.)
    const old = structuredClone(HOME_FIXTURE);
    old.hero.intro = "A long old paragraph.";
    old.outcomes.intro = "An old intro.";
    old.founder.education = "Edited in the CMS.";
    const sql = getSql();
    const [doc] = await sql<{ id: string }[]>`
      INSERT INTO content_documents (org_id, key) VALUES (${fixture.orgId}, 'home') RETURNING id`;
    const [rev] = await sql<{ id: string }[]>`
      INSERT INTO content_revisions (document_id, version, schema_version, snapshot, status, change_note)
      VALUES (${doc!.id}, 1, 1, ${JSON.stringify(old)}::jsonb, 'published', 'Initial content') RETURNING id`;
    await sql`UPDATE content_documents SET published_revision_id = ${rev!.id} WHERE id = ${doc!.id}`;

    const [first] = await applyContentMigrations({ orgId: fixture.orgId });
    expect(first!.applied).toEqual(CONTENT_MIGRATIONS.map((migration) => migration.id));
    expect(first!.version).toBe(2);

    const rows = await sql<{ version: number; status: string; snapshot: typeof HOME_FIXTURE }[]>`
      SELECT version, status, snapshot FROM content_revisions
      WHERE document_id IN (SELECT id FROM content_documents WHERE org_id = ${fixture.orgId})
      ORDER BY version`;
    expect(rows.map((row) => [row.version, row.status])).toEqual([
      [1, "superseded"],
      [2, "published"],
    ]);
    expect(rows[1]!.snapshot.hero.intro).toBe(HOME_FIXTURE.hero.intro);
    expect(rows[1]!.snapshot.outcomes.intro).toBe("");
    expect(rows[1]!.snapshot.founder.education).toBe("Edited in the CMS.");

    const [audit] = await sql<{ actor_type: string }[]>`
      SELECT actor_type FROM audit_logs WHERE org_id = ${fixture.orgId} AND action = 'content.published'`;
    expect(audit?.actor_type).toBe("system");

    const [second] = await applyContentMigrations({ orgId: fixture.orgId });
    expect(second!.applied).toEqual([]);
    expect(second!.version).toBeNull();
  });
});
