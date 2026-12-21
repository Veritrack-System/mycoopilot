import type { HomeSnapshot } from "./schema";

/**
 * One-off content updates shipped from code (for example a client review round), so the live
 * page changes on deploy without anyone pasting into the CMS. Each migration takes the live
 * snapshot and returns the updated one. It only touches the fields it names, so edits made in
 * the CMS since (other sections, other quotes) are kept.
 *
 * Applied once per document by `applyContentMigrations` (server). A migration's id is recorded
 * in the change note of the version it publishes, which is how it is never applied twice.
 * Never edit or reorder a migration that has shipped: add a new one.
 */
export type ContentMigration = {
  id: string;
  /** Shown in the CMS history and the audit log. */
  note: string;
  apply: (content: HomeSnapshot) => HomeSnapshot;
};

export const CONTENT_MIGRATIONS: readonly ContentMigration[] = [
  {
    id: "2026-12-draft-2-review",
    note: "Draft 2 review: shorter copy, proof line, Ashleigh's quote",
    apply: (live) => {
      const content = structuredClone(live);

      // Hero: one-sentence subhead plus a separate, smaller proof line.
      content.hero.intro =
        "The operating partner for founder-led companies that have outgrown the way they were set up.";
      content.hero.proof =
        "Founded by Chantel Bawuah, who took a UK brand into Sephora US and rebuilt a grant-dependent charity around two earned revenue engines.";

      // Good fit card: the trigger list goes (the problem section already names them).
      content.audience.fit.body =
        "COOPilot works with founder-led product and service businesses that have paying customers, a team of around ten or more and revenue in the seven figures or heading there.";

      // What we fix: the heading stands alone, so the intro is cleared (it hides when empty).
      content.outcomes.intro = "";

      // Proof: tighter case bodies. Matched by id, then by position, so a renamed case still updates.
      const narratives = [
        "I led retail and channel operations across Selfridges in the UK and the Sephora US supply chain, from partner selection through to order flow. I set up the US entity and financing paperwork, built the multi-currency pricing model, negotiated supplier terms and held finance at governance level until a finance director was hired.",
        "I led a six-week strategy and operating model sprint for a cancer care charity that was more than 80 per cent grant funded and routed every decision through its two founders. Nine stakeholder interviews, a target operating model with delegated approvals, a founder transition plan, two priced training offers and a weekly operating rhythm the team now runs.",
      ];
      narratives.forEach((narrative, index) => {
        const target =
          content.proof.cases.find((item) => item.id === `case-${index + 1}`) ??
          content.proof.cases[index];
        if (target) target.narrative = narrative;
      });

      // About: two paragraphs replace three. The teacher box and Education stay as they are.
      content.founder.paragraphs = [
        "Chantel spent her career in operations where the numbers had to be right, at JPMorgan, IAG Cargo and British Airways among others. She then moved into founder-led businesses and did the work itself, most recently as Head of Operations at RUKA Hair: the retail launch, the operating model, the pricing, the cash plan and the handover.",
        "COOPilot is built around that standard of work. Chantel leads every engagement, with other operators brought in where the work needs them.",
      ];

      // Testimonials: matched by name so CMS-side reordering doesn't matter.
      const byName = (name: string) =>
        content.testimonials.items.find((item) => item.name.trim() === name);
      let ashleigh = byName("Ashleigh Neptial");
      if (!ashleigh && content.testimonials.items.length < 12) {
        ashleigh = {
          id: "testimonial-4",
          name: "Ashleigh Neptial",
          role: "CEO",
          organisation: "From Me To You",
          quote: "",
          fullQuote: "",
          published: false,
        };
        content.testimonials.items.unshift(ashleigh);
      }
      if (ashleigh) {
        // Approved by Ashleigh for the site, 15 December 2026, with the brand name corrected.
        ashleigh.quote =
          "Every document was written by someone who truly understood us, not a generic template with our name on it. For any founder looking for strategic support that is thoughtful, thorough and built to actually be used, I can't recommend COOPilot highly enough.";
        ashleigh.fullQuote =
          "As a small but fast-moving health equity organisation, we needed more than support. We needed a strategic partner who could translate our vision into structured, professional and actionable work. That is exactly what COOPilot delivered. They supported us across some of our most important internal work to date: a full 90-day implementation plan, role descriptions, operational workflows, team transition planning and an overarching strategy deck that captures who we are and where we are going. The quality of every deliverable was exceptional, not just in presentation but in the depth of thinking behind it. What stood out most was how well they understood our mission. This is not straightforward work. We operate at the intersection of health equity, community trust and institutional engagement, and COOPilot got it. Every document was written by someone who truly understood FM2U, not a generic template with our name on it. For any founder or organisation looking for strategic support that is thoughtful, thorough and built to actually be used, I can't recommend COOPilot highly enough.";
        ashleigh.published = true;
      }
      const esther = byName("Esther Phillips");
      if (esther) esther.role = "Strategic HR Business Partner";

      return content;
    },
  },
];

/** The change-note prefix that marks a version as published by a migration. */
export const migrationTag = (id: string) => `[${id}]`;
