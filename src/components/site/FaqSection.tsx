import { useState } from "react";

import type { HomeContent } from "@/content/schema";
import { SectionHeading } from "./SectionHeading";
import { track } from "@/lib/analytics/collector";

/** Section 07: accessible accordion. First item open; real buttons with aria-expanded. */
export function FaqSection({ content }: { content: HomeContent["faq"] }) {
  const items = content.items.filter((item) => item.published);
  const [open, setOpen] = useState(0);
  return (
    <section id="faq" className="cp-section cp-section--white" aria-labelledby="faq-title">
      <div className="cp-container">
        <div className="cp-split cp-split--faq">
          <div className="cp-split__aside">
            <SectionHeading id="faq-title" kicker={content.kicker} heading={content.heading} />
          </div>
          <div className="cp-faq" data-reveal="">
            {items.map((item, index) => {
              const isOpen = open === index;
              const buttonId = `faq-q-${index}`;
              const panelId = `faq-a-${index}`;
              return (
                <div key={item.id} className="cp-faq__item" data-open={isOpen || undefined}>
                  <h3 className="cp-faq__q">
                    <button
                      id={buttonId}
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls={panelId}
                      onClick={() => {
                        if (!isOpen) track("faq_expanded", { index });
                        setOpen(isOpen ? -1 : index);
                      }}
                    >
                      <span>{item.question}</span>
                      <span className="cp-faq__icon" aria-hidden="true" />
                    </button>
                  </h3>
                  <div
                    id={panelId}
                    role="region"
                    aria-labelledby={buttonId}
                    className="cp-faq__a"
                    hidden={!isOpen}
                  >
                    <p>{item.answer}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
