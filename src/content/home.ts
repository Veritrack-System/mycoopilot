import type { HomeSnapshot } from "./schema";

/**
 * The homepage as first approved by the client. Seeds v1 in the CMS and is served when nothing
 * is published (dev, first deploy). Edit content in /admin/content, not here.
 *
 * Don't import HOME_FIXTURE in client code: it holds unpublished testimonial names. Only server
 * modules, scripts and tests use it.
 */
export const HOME_FIXTURE: HomeSnapshot = {
  seo: {
    title: "COOPilot | Fractional COO for Founder-Led Businesses",
    description:
      "COOPilot helps founder-led businesses fix reporting, ownership, finance operations and delivery, so the company can run without everything going through the founder.",
    ogTitle: "Your business runs on you. That is the problem we fix.",
    ogDescription:
      "Practical operations support for founder-led businesses that have outgrown the way they were set up.",
    ogImageAlt: "COOPilot. Your business runs on you. That is the problem we fix.",
  },
  hero: {
    eyebrow: "Operations for founder-led product and service businesses",
    title: ["Your business runs on you.", "That is the problem we fix."],
    intro:
      "The operating partner for founder-led companies that have outgrown the way they were set up.",
    proof:
      "Founded by Chantel Bawuah, who took a UK brand into Sephora US and rebuilt a grant-dependent charity around two earned revenue engines.",
    note: "30 minutes. You describe what is breaking, we tell you what we would look at first.",
    qualifier:
      "For organisations with a team of ten or more and revenue in the seven figures or heading there.",
  },
  trust: {
    lead: "Built inside founder-led businesses.",
    label: "Shaped by experience at",
    credentials: ["JPMorgan", "IAG Cargo", "British Airways", "Deloitte", "Forensic Risk Alliance"],
  },
  problem: {
    kicker: "The problem",
    heading: ["You have proved the business.", "The operation has not caught up."],
    statements: [
      {
        id: "problem-1",
        lead: "Every approval comes back to you.",
        detail: "Clients, retailers, funders and suppliers expect you in the room.",
        published: true,
      },
      {
        id: "problem-2",
        lead: "Revenue relies on relationships that only you hold.",
        detail: "",
        published: true,
      },
      {
        id: "problem-3",
        lead: "Delivery changes every time, so it is hard to price, repeat or hand over.",
        detail: "",
        published: true,
      },
      {
        id: "problem-4",
        lead: "The team is capable and stretched, but ownership is unclear and nobody can see the whole picture.",
        detail: "",
        published: true,
      },
    ],
    closing: [
      "This is not a people problem.",
      "It is what happens when a business outgrows the way it was first set up.",
    ],
  },
  audience: {
    fit: {
      title: "A good fit",
      body: "COOPilot works with founder-led product and service businesses that have paying customers, a team of around ten or more and revenue in the seven figures or heading there.",
    },
    notYet: {
      title: "Not yet",
      body: "If you are pre-revenue, still proving the offer or have no team yet, you do not need an operator. The immediate job is sales.",
    },
    secondary:
      "We also work with established charities and social enterprises that have a team, active funding or earned income, and an operating model that relies too heavily on the founders.",
  },
  outcomes: {
    kicker: "What we fix",
    heading: ["We build the system,", "not a report about it."],
    intro: "",
    items: [
      {
        id: "outcome-1",
        title: "Clear ownership and faster decisions",
        body: "Who owns what, which approvals the founder keeps, which decisions move to the team and the weekly rhythm that keeps work moving.",
        published: true,
      },
      {
        id: "outcome-2",
        title: "Commercial operations that repeat",
        body: "Someone owns the revenue number. What you sell is packaged and priced so it can be sold the same way twice. And when a retailer, partner or funder says yes, the launch actually happens: the pitch, the terms, the logistics, the follow through.",
        published: true,
      },
      {
        id: "outcome-3",
        title: "Reporting leaders can use",
        body: "A small set of numbers that shows what is happening, what needs attention and who owns the next action. Not a dashboard that looks busy and decides nothing.",
        published: true,
      },
      {
        id: "outcome-4",
        title: "Finance operations with a cadence",
        body: "Clear cash visibility, a reliable month-end rhythm and tools that match the stage of the business. Where needed, bookkeeping can be delivered by a partner firm, with one accountable point of contact.",
        published: true,
      },
      {
        id: "outcome-5",
        title: "Processes people can follow",
        body: "SOPs a new joiner can follow, recurring admin automated where it should be, and a handover plan that does not depend on one person being available.",
        published: true,
      },
    ],
    closing: ["The test is simple.", "If we left tomorrow, would it still run?"],
  },
  waysToWork: {
    kicker: "Ways to work",
    heading: ["Start with the problem.", "Then choose what needs to happen next."],
    lead: "Most people start with the Operating Review.",
    offers: [
      {
        id: "offer-review",
        title: "Operating Review",
        recommended: true,
        published: true,
        body: "Three weeks inside the business, looking at how it actually runs: decisions, delivery, reporting, cash and where time or money is leaking. You receive a prioritised plan showing what to fix, in what order and why. Then you decide whether to run it internally or ask us to build it.",
        bestFor: "founders who want the real picture before committing to a larger piece of work.",
      },
      {
        id: "offer-build",
        title: "Build",
        recommended: false,
        published: true,
        body: "A fixed-scope project with a fixed end date. We build the specific systems the business needs, such as a reporting layer, operating rhythm, SOPs, finance operations or automated recurring admin. The project ends with your team running it without us.",
        bestFor:
          "a business that knows what is broken and wants it fixed, not permanently managed.",
      },
      {
        id: "offer-run",
        title: "Run",
        recommended: false,
        published: true,
        body: "The embedded engagement. A COOPilot operator works inside the business on a monthly commitment: the weekly leadership conversation, the operating cadence, the reporting, and the specialist partners under us for finance. You get a COO's judgement without a COO's salary, and a backbone that stays when the engagement ends.",
        bestFor:
          "a company growing quickly enough that the operation needs an owner now, not just a plan.",
      },
    ],
  },
  /**
   * Proof publication gate (handoff): named organisations, the 80% grant-funded figure, the
   * six-figure pipeline, the US entity, pricing, financing and finance-governance descriptions
   * need client sign-off. Set `published: false` on any case until it is approved.
   */
  proof: {
    kicker: "Proof",
    heading: "Built in real businesses.",
    cases: [
      {
        id: "case-1",
        title: "A UK brand into US retail",
        engagement: "Fractional Chief of Staff, then Head of Operations",
        narrative:
          "I led retail and channel operations across Selfridges in the UK and the Sephora US supply chain, from partner selection through to order flow. I set up the US entity and financing paperwork, built the multi-currency pricing model, negotiated supplier terms and held finance at governance level until a finance director was hired.",
        outcome:
          "Orders ship whether or not Chantel is in the inbox. The Sephora order flow is written down with an owner and a cover for every step.",
        published: true,
      },
      {
        id: "case-2",
        title: "From grant dependent to two revenue engines",
        engagement: "Six-week strategy and operating model sprint",
        narrative:
          "I led a six-week strategy and operating model sprint for a cancer care charity that was more than 80 per cent grant funded and routed every decision through its two founders. Nine stakeholder interviews, a target operating model with delegated approvals, a founder transition plan, two priced training offers and a weekly operating rhythm the team now runs.",
        outcome: "The confirmed pipeline at handover was six figures.",
        published: true,
      },
    ],
    clients: ["RUKA", "From Me To You", "Sorted Chale"],
  },
  /**
   * Testimonial slots (client review): seven people, client quotes first. Quotes are supplied
   * by Chantel. A slot renders only once its `quote` is filled in and `published` is true, so
   * the layout never ships an empty card.
   */
  testimonials: {
    label: "What clients and colleagues say",
    items: [
      {
        id: "testimonial-1",
        name: "Vidette",
        role: "CEO",
        organisation: "Sorted Chale",
        quote: "",
        fullQuote: "",
        published: false,
      },
      {
        id: "testimonial-2",
        name: "Tendai",
        role: "CEO",
        organisation: "RUKA",
        quote: "",
        fullQuote: "",
        published: false,
      },
      {
        id: "testimonial-3",
        name: "Ugo Agbai",
        role: "CSO",
        organisation: "RUKA",
        quote: "",
        fullQuote: "",
        published: false,
      },
      {
        id: "testimonial-4",
        name: "Ashleigh Neptial",
        role: "CEO",
        organisation: "From Me To You",
        // Approved by Ashleigh for the site, 15 December 2026, with the brand name corrected.
        quote:
          "Every document was written by someone who truly understood us, not a generic template with our name on it. For any founder looking for strategic support that is thoughtful, thorough and built to actually be used, I can't recommend COOPilot highly enough.",
        fullQuote:
          "As a small but fast-moving health equity organisation, we needed more than support. We needed a strategic partner who could translate our vision into structured, professional and actionable work. That is exactly what COOPilot delivered. They supported us across some of our most important internal work to date: a full 90-day implementation plan, role descriptions, operational workflows, team transition planning and an overarching strategy deck that captures who we are and where we are going. The quality of every deliverable was exceptional, not just in presentation but in the depth of thinking behind it. What stood out most was how well they understood our mission. This is not straightforward work. We operate at the intersection of health equity, community trust and institutional engagement, and COOPilot got it. Every document was written by someone who truly understood FM2U, not a generic template with our name on it. For any founder or organisation looking for strategic support that is thoughtful, thorough and built to actually be used, I can't recommend COOPilot highly enough.",
        published: true,
      },
      {
        id: "testimonial-5",
        name: "Nancy Peters",
        role: "Executive Director",
        organisation: "JPMorgan",
        quote: "",
        fullQuote: "",
        published: false,
      },
      {
        id: "testimonial-6",
        name: "Esther Phillips",
        role: "Strategic HR Business Partner",
        organisation: "St George's University Hospitals NHS Foundation Trust",
        quote: "",
        fullQuote: "",
        published: false,
      },
      {
        id: "testimonial-7",
        name: "Oyin Jayeola",
        role: "Vice President",
        organisation: "Deutsche Bank",
        quote: "",
        fullQuote: "",
        published: false,
      },
    ],
  },
  founder: {
    kicker: "Founder and team",
    heading: "Chantel Bawuah, founder of COOPilot.",
    portrait: null,
    paragraphs: [
      "Chantel spent her career in operations where the numbers had to be right, at JPMorgan, IAG Cargo and British Airways among others. She then moved into founder-led businesses and did the work itself, most recently as Head of Operations at RUKA Hair: the retail launch, the operating model, the pricing, the cash plan and the handover.",
      "COOPilot is built around that standard of work. Chantel leads every engagement, with other operators brought in where the work needs them.",
    ],
    teaching:
      "Chantel is also a qualified teacher. That matters because a system only holds if the people running it understand it. The work is not finished until the report can be read quickly, the process can be followed and the team can run it without COOPilot.",
    // Oldest to newest (client review). Chantel to confirm the exact order.
    path: [
      "Deloitte",
      "British Airways",
      "Forensic Risk Alliance",
      "IAG Cargo",
      "JPMorgan",
      "RUKA",
      "COOPilot",
    ],
    education:
      "MSc Data Science and Analytics. BSc Chemistry with Forensic Science. Post Graduate Certificate in Education (Qualified Teacher Status).",
  },
  faq: {
    kicker: "FAQ",
    heading: "Common questions.",
    items: [
      {
        id: "faq-1",
        question: "What happens on the discovery call?",
        answer:
          "You describe what is breaking, where decisions are getting stuck and what growth has changed. We will tell you what we would look at first and whether an Operating Review is the right next step.",
        published: true,
      },
      {
        id: "faq-2",
        question: "Do I need to start with an Operating Review?",
        answer:
          "Usually, yes. Three weeks is enough to see how the business actually runs, and it means any Build or Run work is scoped on evidence rather than on the first conversation. If you already know exactly what is broken, say so on the call and we go straight to Build.",
        published: true,
      },
      {
        id: "faq-3",
        question: "Do you work with early-stage businesses?",
        answer:
          "No. If you do not have paying customers and a team yet, you do not need an operator. Sales matters more than an operating layer at that stage. Come back when the operation is what is slowing you down.",
        published: true,
      },
      {
        id: "faq-4",
        question: "What is the difference between Build and Run?",
        answer:
          "Build has a fixed scope and an end date: specific systems built, handed over, done. Run is a monthly engagement where a COOPilot operator sits inside the business as your fractional operator. Build fixes a thing. Run owns the operation.",
        published: true,
      },
      {
        id: "faq-5",
        question: "Will the founder still be involved?",
        answer:
          "Yes, and more usefully. The work moves routine approvals and delivery off your desk so your time goes to direction, customers and funders. You keep the decisions that should stay with you. The rest get an owner.",
        published: true,
      },
      {
        id: "faq-6",
        question: "What types of businesses do you work with?",
        answer:
          "Founder-led organisations with a team of ten or more and revenue in the seven figures or heading there. We also work with established charities and social enterprises where the operating model and the revenue structure need to change together.",
        published: true,
      },
    ],
  },
  finalCta: {
    heading: "Start with the real picture.",
    body: "A 30 minute call. You describe what is breaking, we tell you what we would look at first and whether an Operating Review is the right next step. No deck, no pitch.",
  },
};
