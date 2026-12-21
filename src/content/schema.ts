import { z } from "zod";

export const CONTENT_SCHEMA_VERSION = 1;
export const HOME_DOCUMENT_KEY = "home";

const text = (max: number) => z.string().max(max);
const twoLines = (max: number) => z.tuple([text(max), text(max)]);
const itemId = z.string().min(1).max(40);
const kicker = text(40);

const seo = z.object({
  title: text(70),
  description: text(200),
  ogTitle: text(100),
  ogDescription: text(200),
  ogImageAlt: text(160),
});

const hero = z.object({
  eyebrow: text(120),
  title: twoLines(80),
  intro: text(800),
  // Added after launch: older stored versions have no proof line, so it defaults to empty.
  proof: text(240).default(""),
  note: text(200),
  qualifier: text(200),
});

const trust = z.object({ lead: text(80), label: text(60), credentials: z.array(text(60)).max(10) });

const problem = z.object({
  kicker,
  heading: twoLines(90),
  statements: z
    .array(z.object({ id: itemId, lead: text(200), detail: text(240), published: z.boolean() }))
    .max(8),
  closing: twoLines(140),
});

const audience = z.object({
  fit: z.object({ title: text(60), body: text(700) }),
  notYet: z.object({ title: text(60), body: text(400) }),
  secondary: text(400),
});

const outcomes = z.object({
  kicker,
  heading: twoLines(90),
  intro: text(400),
  items: z
    .array(z.object({ id: itemId, title: text(90), body: text(500), published: z.boolean() }))
    .max(8),
  closing: twoLines(140),
});

const waysToWork = z.object({
  kicker,
  heading: twoLines(90),
  lead: text(200),
  offers: z
    .array(
      z.object({
        id: itemId,
        title: text(60),
        body: text(700),
        bestFor: text(240),
        recommended: z.boolean(),
        published: z.boolean(),
      }),
    )
    .max(5),
});

const proof = z.object({
  kicker,
  heading: text(90),
  cases: z
    .array(
      z.object({
        id: itemId,
        title: text(90),
        engagement: text(140),
        narrative: text(1200),
        outcome: text(400),
        published: z.boolean(),
      }),
    )
    .max(6),
  clients: z.array(text(60)).max(12),
});

const testimonials = z.object({
  label: text(80),
  items: z
    .array(
      z.object({
        id: itemId,
        name: text(60),
        role: text(80),
        organisation: text(120),
        quote: text(600),
        // Optional longer version shown behind "Read more". Older versions default to empty.
        fullQuote: text(1600).default(""),
        published: z.boolean(),
      }),
    )
    .max(12),
});

const mediaRef = z.object({ mediaId: z.string().uuid(), alt: text(200) });

const founder = z.object({
  kicker,
  heading: text(120),
  portrait: mediaRef.nullable(),
  paragraphs: z.array(text(800)).max(6),
  teaching: text(600),
  path: z.array(text(60)).max(10),
  education: text(300),
});

const faq = z.object({
  kicker,
  heading: text(90),
  items: z
    .array(z.object({ id: itemId, question: text(160), answer: text(900), published: z.boolean() }))
    .max(12),
});

const finalCta = z.object({ heading: text(90), body: text(400) });

export const homeSnapshotSchema = z
  .object({
    seo,
    hero,
    trust,
    problem,
    audience,
    outcomes,
    waysToWork,
    proof,
    testimonials,
    founder,
    faq,
    finalCta,
  })
  .strict();

export type HomeSnapshot = z.infer<typeof homeSnapshotSchema>;

/** What the site renders: media ids resolved to URLs. */
export type ResolvedImage = {
  src: string;
  alt: string;
  width: number | null;
  height: number | null;
};
export type HomeContent = Omit<HomeSnapshot, "founder"> & {
  founder: Omit<HomeSnapshot["founder"], "portrait"> & { portrait: ResolvedImage | null };
};

export const newItemId = () => crypto.randomUUID();
