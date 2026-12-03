import type { HomeContent } from "@/content/schema";
import { useScrollReveal } from "@/hooks/use-scroll-reveal";

import { FaqSection } from "./FaqSection";
import { FinalCtaSection } from "./FinalCtaSection";
import { FounderSection } from "./FounderSection";
import { HeroSection } from "./HeroSection";
import { OutcomesSection } from "./OutcomesSection";
import { ProblemSection } from "./ProblemSection";
import { ProofSection } from "./ProofSection";
import { TrustStrip } from "./TrustStrip";
import { WaysToWorkSection } from "./WaysToWorkSection";

/** The homepage body, from content. Used by `/` and by the CMS preview. */
export function HomePage({ content }: { content: HomeContent }) {
  useScrollReveal();
  return (
    <div className="cp-page">
      <main id="main-content">
        <HeroSection content={content.hero} />
        <TrustStrip content={content.trust} />
        <ProblemSection content={content.problem} audience={content.audience} />
        <OutcomesSection content={content.outcomes} />
        <WaysToWorkSection content={content.waysToWork} />
        <ProofSection content={content.proof} testimonials={content.testimonials} />
        <FounderSection content={content.founder} />
        <FaqSection content={content.faq} />
      </main>
      <FinalCtaSection content={content.finalCta} />
    </div>
  );
}
