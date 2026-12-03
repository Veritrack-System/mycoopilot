import { Frame, FrameDescription, FrameHeader, FramePanel, FrameTitle } from "@/components/reui/frame";
import { FieldDescription, FieldGroup, FieldLegend, FieldSet } from "@/components/ui/field";
import { newItemId, type HomeSnapshot } from "@/content/schema";
import type { ContentSectionId } from "@/content/sections";
import {
  CollectionField,
  ImageField,
  LinesField,
  StringListField,
  SwitchField,
  TextAreaField,
  TextField,
} from "./fields";

const HELP: Record<ContentSectionId, string> = {
  seo: "Title and descriptions search engines and link previews use.",
  hero: "The first screen on the homepage.",
  trust: "Experience names under the hero. No logos.",
  problem: "What is breaking, and who this is for.",
  outcomes: "What we actually build inside the business.",
  "ways-to-work": "Operating Review, Build and Run.",
  proof: "Cases and quotes. Unpublished items stay off the site.",
  founder: "Chantel's biography and the portrait.",
  faq: "Answers shown in the accordion.",
  "final-cta": "The closing booking line.",
};

const TITLE: Record<ContentSectionId, string> = {
  seo: "Search and sharing",
  hero: "Hero",
  trust: "Trust strip",
  problem: "The problem",
  outcomes: "What we fix",
  "ways-to-work": "Ways to work",
  proof: "Proof",
  founder: "Founder",
  faq: "FAQ",
  "final-cta": "Closing",
};

export function SectionForm({ section }: { section: ContentSectionId }) {
  return (
    <Frame>
      <FrameHeader>
        <FrameTitle>{TITLE[section]}</FrameTitle>
        <FrameDescription>{HELP[section]}</FrameDescription>
      </FrameHeader>
      <FramePanel>
        <FieldGroup>
          {section === "seo" ? <SeoFields /> : null}
          {section === "hero" ? <HeroFields /> : null}
          {section === "trust" ? <TrustFields /> : null}
          {section === "problem" ? <ProblemFields /> : null}
          {section === "outcomes" ? <OutcomesFields /> : null}
          {section === "ways-to-work" ? <WaysFields /> : null}
          {section === "proof" ? <ProofFields /> : null}
          {section === "founder" ? <FounderFields /> : null}
          {section === "faq" ? <FaqFields /> : null}
          {section === "final-cta" ? <CtaFields /> : null}
        </FieldGroup>
      </FramePanel>
    </Frame>
  );
}

function SeoFields() {
  return (
    <>
      <TextField name="seo.title" label="Title" max={70} />
      <TextAreaField name="seo.description" label="Description" max={200} rows={3} />
      <TextField name="seo.ogTitle" label="Share title" max={100} />
      <TextAreaField name="seo.ogDescription" label="Share description" max={200} rows={3} />
      <TextField name="seo.ogImageAlt" label="Share image alt" max={160} />
    </>
  );
}

function HeroFields() {
  return (
    <>
      <TextField name="hero.eyebrow" label="Eyebrow" max={120} />
      <LinesField name="hero.title" label="Title" />
      <TextAreaField name="hero.intro" label="Intro" max={800} rows={6} />
      <TextField name="hero.note" label="Note under the button" max={200} />
      <TextField name="hero.qualifier" label="Qualifier" max={200} />
    </>
  );
}

function TrustFields() {
  return (
    <>
      <TextField name="trust.lead" label="Lead" max={80} />
      <TextField name="trust.label" label="Label" max={60} />
      <StringListField name="trust.credentials" label="Credentials" max={10} itemMax={60} />
    </>
  );
}

function ProblemFields() {
  return (
    <>
      <TextField name="problem.kicker" label="Kicker" max={40} />
      <LinesField name="problem.heading" label="Heading" />
      <CollectionField
        name="problem.statements"
        label="Statements"
        max={8}
        factory={() => ({ id: newItemId(), lead: "", detail: "", published: true })}
      >
        {(index) => (
          <>
            <TextField name={`problem.statements.${index}.lead`} label="Lead" max={200} />
            <TextField name={`problem.statements.${index}.detail`} label="Detail (optional)" max={240} />
          </>
        )}
      </CollectionField>
      <LinesField name="problem.closing" label="Closing" />
      <FieldSet>
        <FieldLegend>Who it's for</FieldLegend>
        <TextField name="audience.fit.title" label="A good fit — title" max={60} />
        <TextAreaField name="audience.fit.body" label="A good fit — body" max={700} rows={5} />
        <TextField name="audience.notYet.title" label="Not yet — title" max={60} />
        <TextAreaField name="audience.notYet.body" label="Not yet — body" max={400} rows={4} />
        <TextAreaField name="audience.secondary" label="Secondary" max={400} rows={3} />
      </FieldSet>
    </>
  );
}

function OutcomesFields() {
  return (
    <>
      <TextField name="outcomes.kicker" label="Kicker" max={40} />
      <LinesField name="outcomes.heading" label="Heading" />
      <TextAreaField name="outcomes.intro" label="Intro" max={400} rows={3} />
      <CollectionField
        name="outcomes.items"
        label="Items"
        max={8}
        factory={() => ({ id: newItemId(), title: "", body: "", published: true })}
      >
        {(index) => (
          <>
            <TextField name={`outcomes.items.${index}.title`} label="Title" max={90} />
            <TextAreaField name={`outcomes.items.${index}.body`} label="Body" max={500} rows={4} />
          </>
        )}
      </CollectionField>
      <LinesField name="outcomes.closing" label="Closing" />
    </>
  );
}

function WaysFields() {
  return (
    <>
      <TextField name="waysToWork.kicker" label="Kicker" max={40} />
      <LinesField name="waysToWork.heading" label="Heading" />
      <TextField name="waysToWork.lead" label="Lead" max={200} />
      <CollectionField
        name="waysToWork.offers"
        label="Offers"
        max={5}
        factory={(): HomeSnapshot["waysToWork"]["offers"][number] => ({
          id: newItemId(),
          title: "",
          body: "",
          bestFor: "",
          recommended: false,
          published: true,
        })}
      >
        {(index) => (
          <>
            <TextField name={`waysToWork.offers.${index}.title`} label="Title" max={60} />
            <TextAreaField name={`waysToWork.offers.${index}.body`} label="Body" max={700} rows={5} />
            <TextField
              name={`waysToWork.offers.${index}.bestFor`}
              label="Best for"
              max={240}
              description="Starts lower-case; the site capitalises it."
            />
            <SwitchField name={`waysToWork.offers.${index}.recommended`} label="Recommended" />
          </>
        )}
      </CollectionField>
    </>
  );
}

function ProofFields() {
  return (
    <>
      <TextField name="proof.kicker" label="Kicker" max={40} />
      <TextField name="proof.heading" label="Heading" max={90} />
      <CollectionField
        name="proof.cases"
        label="Case studies"
        max={6}
        factory={() => ({
          id: newItemId(),
          title: "",
          engagement: "",
          narrative: "",
          outcome: "",
          published: false,
        })}
      >
        {(index) => (
          <>
            <TextField name={`proof.cases.${index}.title`} label="Title" max={90} />
            <TextField name={`proof.cases.${index}.engagement`} label="Engagement" max={140} />
            <TextAreaField name={`proof.cases.${index}.narrative`} label="Narrative" max={1200} rows={6} />
            <TextAreaField name={`proof.cases.${index}.outcome`} label="Outcome" max={400} rows={3} />
          </>
        )}
      </CollectionField>
      <FieldDescription>
        Named organisations and figures need Chantel's sign-off before publishing.
      </FieldDescription>
      <StringListField name="proof.clients" label="Clients" max={12} itemMax={60} />
      <FieldSet>
        <FieldLegend>Testimonials</FieldLegend>
        <TextField name="testimonials.label" label="Label" max={80} />
        <CollectionField
          name="testimonials.items"
          label="Quotes"
          max={12}
          factory={() => ({
            id: newItemId(),
            name: "",
            role: "",
            organisation: "",
            quote: "",
            published: false,
          })}
        >
          {(index) => (
            <>
              <TextField name={`testimonials.items.${index}.name`} label="Name" max={60} />
              <TextField name={`testimonials.items.${index}.role`} label="Role" max={80} />
              <TextField name={`testimonials.items.${index}.organisation`} label="Organisation" max={120} />
              <TextAreaField
                name={`testimonials.items.${index}.quote`}
                label="Quote"
                max={600}
                rows={4}
                description="Shows only when filled in and published."
              />
            </>
          )}
        </CollectionField>
      </FieldSet>
    </>
  );
}

function FounderFields() {
  return (
    <>
      <TextField name="founder.kicker" label="Kicker" max={40} />
      <TextField name="founder.heading" label="Heading" max={120} />
      <ImageField name="founder.portrait" />
      <StringListField
        name="founder.paragraphs"
        label="Paragraphs"
        max={6}
        itemMax={800}
        multiline
      />
      <TextAreaField name="founder.teaching" label="Teaching" max={600} rows={4} />
      <StringListField
        name="founder.path"
        label="Experience path"
        max={10}
        itemMax={60}
        description="Oldest first; the last is highlighted."
      />
      <TextField name="founder.education" label="Education" max={300} />
    </>
  );
}

function FaqFields() {
  return (
    <>
      <TextField name="faq.kicker" label="Kicker" max={40} />
      <TextField name="faq.heading" label="Heading" max={90} />
      <CollectionField
        name="faq.items"
        label="Questions"
        max={12}
        factory={() => ({ id: newItemId(), question: "", answer: "", published: true })}
      >
        {(index) => (
          <>
            <TextField name={`faq.items.${index}.question`} label="Question" max={160} />
            <TextAreaField name={`faq.items.${index}.answer`} label="Answer" max={900} rows={5} />
          </>
        )}
      </CollectionField>
    </>
  );
}

function CtaFields() {
  return (
    <>
      <TextField name="finalCta.heading" label="Heading" max={90} />
      <TextAreaField name="finalCta.body" label="Body" max={400} rows={4} />
    </>
  );
}
