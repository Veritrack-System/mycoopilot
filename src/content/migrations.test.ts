import { describe, expect, it } from "vitest";

import { HOME_FIXTURE } from "./home";
import { contentIssues } from "./issues";
import { CONTENT_MIGRATIONS } from "./migrations";
import { homeSnapshotSchema } from "./schema";

describe("content migrations", () => {
  it("have unique ids", () => {
    const ids = CONTENT_MIGRATIONS.map((migration) => migration.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("agree with the fixture: applying them to it changes nothing", () => {
    let content = structuredClone(HOME_FIXTURE);
    for (const migration of CONTENT_MIGRATIONS) content = migration.apply(content);
    expect(content).toEqual(HOME_FIXTURE);
  });

  it("update the old copy, keep unrelated edits and stay publishable", () => {
    const old = structuredClone(HOME_FIXTURE);
    old.hero.intro = "A long old paragraph.";
    old.hero.proof = "";
    old.outcomes.intro = "An old intro.";
    old.founder.education = "Edited in the CMS.";
    const esther = old.testimonials.items.find((item) => item.name === "Esther Phillips")!;
    esther.role = "Strategic Business Partner";
    const ashleigh = old.testimonials.items.find((item) => item.name === "Ashleigh Neptial")!;
    Object.assign(ashleigh, { quote: "", fullQuote: "", published: false });

    let content = old;
    for (const migration of CONTENT_MIGRATIONS) content = migration.apply(content);

    expect(content.hero.intro).toBe(HOME_FIXTURE.hero.intro);
    expect(content.hero.proof).toBe(HOME_FIXTURE.hero.proof);
    expect(content.outcomes.intro).toBe("");
    expect(content.founder.education).toBe("Edited in the CMS.");
    expect(content.testimonials.items.find((item) => item.name === "Esther Phillips")!.role).toBe(
      "Strategic HR Business Partner",
    );
    expect(
      content.testimonials.items.find((item) => item.name === "Ashleigh Neptial")!.published,
    ).toBe(true);
    expect(old.hero.intro).toBe("A long old paragraph."); // input left untouched
    expect(contentIssues(homeSnapshotSchema.parse(content))).toEqual([]);
  });
});
