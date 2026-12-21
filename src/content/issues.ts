import type { HomeSnapshot } from "./schema";

export type ContentIssue = { path: string; message: string };

/** Fields that may stay blank. Unpublished collection items are skipped entirely. */
const OPTIONAL = [
  /^problem\.statements\.\d+\.detail$/,
  // Draft 2 review: these hide on the site when empty.
  /^hero\.proof$/,
  /^outcomes\.intro$/,
  /^testimonials\.items\.\d+\.fullQuote$/,
];

export function contentIssues(content: HomeSnapshot): ContentIssue[] {
  const issues: ContentIssue[] = [];
  walk(content, "", issues);

  const needsOne = (path: string, items: { published: boolean }[], label: string) => {
    if (!items.some((item) => item.published))
      issues.push({ path, message: `Publish at least one ${label}.` });
  };
  needsOne("problem.statements", content.problem.statements, "statement");
  needsOne("outcomes.items", content.outcomes.items, "item");
  needsOne("waysToWork.offers", content.waysToWork.offers, "offer");
  needsOne("proof.cases", content.proof.cases, "case study");
  needsOne("faq.items", content.faq.items, "question");

  const recommended = content.waysToWork.offers.filter(
    (offer) => offer.published && offer.recommended,
  );
  if (recommended.length > 1) {
    issues.push({
      path: "waysToWork.offers",
      message: "Only one offer can be marked recommended.",
    });
  }
  if (content.trust.credentials.length === 0) {
    issues.push({ path: "trust.credentials", message: "Add at least one name." });
  }
  return issues;
}

function walk(value: unknown, path: string, issues: ContentIssue[]): void {
  if (typeof value === "string") {
    if (!value.trim() && !OPTIONAL.some((rule) => rule.test(path))) {
      issues.push({ path, message: "This can't be blank." });
    }
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => walk(item, `${path}.${index}`, issues));
    return;
  }
  if (value && typeof value === "object") {
    if ("published" in value && value.published === false) return;
    for (const [key, child] of Object.entries(value)) {
      if (key === "id" || key === "mediaId") continue;
      walk(child, path ? `${path}.${key}` : key, issues);
    }
  }
}
