import type { HomeSnapshot } from "./schema";

export const CONTENT_SECTIONS = [
  { id: "seo", label: "Search and sharing", keys: ["seo"] },
  { id: "hero", label: "Hero", keys: ["hero"] },
  { id: "trust", label: "Trust strip", keys: ["trust"] },
  { id: "problem", label: "The problem", keys: ["problem", "audience"] },
  { id: "outcomes", label: "What we fix", keys: ["outcomes"] },
  { id: "ways-to-work", label: "Ways to work", keys: ["waysToWork"] },
  { id: "proof", label: "Proof", keys: ["proof", "testimonials"] },
  { id: "founder", label: "Founder", keys: ["founder"] },
  { id: "faq", label: "FAQ", keys: ["faq"] },
  { id: "final-cta", label: "Closing", keys: ["finalCta"] },
] as const satisfies readonly { id: string; label: string; keys: readonly (keyof HomeSnapshot)[] }[];

export type ContentSectionId = (typeof CONTENT_SECTIONS)[number]["id"];

export function sectionForPath(path: string): ContentSectionId {
  const key = path.split(".")[0];
  return CONTENT_SECTIONS.find((section) => (section.keys as readonly string[]).includes(key ?? ""))?.id ?? "seo";
}
