import { describe, expect, it } from "vitest";

import { HOME_FIXTURE } from "./home";
import { contentIssues } from "./issues";
import { homeSnapshotSchema, type HomeSnapshot } from "./schema";

function clone(overrides?: (content: HomeSnapshot) => void): HomeSnapshot {
  const content = structuredClone(HOME_FIXTURE);
  overrides?.(content);
  return content;
}

describe("HOME_FIXTURE", () => {
  it("parses as a home snapshot", () => {
    expect(homeSnapshotSchema.parse(HOME_FIXTURE)).toEqual(HOME_FIXTURE);
  });
});

describe("contentIssues", () => {
  it("finds nothing in the fixture", () => {
    expect(contentIssues(HOME_FIXTURE)).toEqual([]);
  });

  it("points at a blanked FAQ answer", () => {
    const issues = contentIssues(clone((content) => {
      content.faq.items[0]!.answer = "   ";
    }));
    expect(issues).toContainEqual({ path: "faq.items.0.answer", message: "This can't be blank." });
  });

  it("skips unpublished items with blank fields", () => {
    expect(
      contentIssues(
        clone((content) => {
          content.faq.items[0]!.published = false;
          content.faq.items[0]!.answer = "";
          content.faq.items[0]!.question = "";
        }),
      ),
    ).toEqual([]);
  });

  it("requires at least one published FAQ", () => {
    const issues = contentIssues(
      clone((content) => {
        for (const item of content.faq.items) item.published = false;
      }),
    );
    expect(issues).toContainEqual({ path: "faq.items", message: "Publish at least one question." });
  });

  it("allows only one recommended offer", () => {
    const issues = contentIssues(
      clone((content) => {
        content.waysToWork.offers[1]!.recommended = true;
      }),
    );
    expect(issues).toContainEqual({
      path: "waysToWork.offers",
      message: "Only one offer can be marked recommended.",
    });
  });

  it("points at a portrait with blank alt", () => {
    const issues = contentIssues(
      clone((content) => {
        content.founder.portrait = { mediaId: "00000000-0000-4000-8000-000000000001", alt: "" };
      }),
    );
    expect(issues).toContainEqual({ path: "founder.portrait.alt", message: "This can't be blank." });
  });
});
