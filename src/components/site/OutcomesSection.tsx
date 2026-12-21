import type { CSSProperties } from "react";

import type { HomeContent } from "@/content/schema";
import { SectionHeading } from "./SectionHeading";

/**
 * Section 03: sticky editorial heading on the left, five outcomes on a signal line on the
 * right, then the closing test at display size.
 */
export function OutcomesSection({ content }: { content: HomeContent["outcomes"] }) {
  const items = content.items.filter((item) => item.published);
  return (
    <section
      id="what-we-fix"
      className="cp-section cp-section--paper"
      aria-labelledby="what-we-fix-title"
    >
      <div className="cp-container">
        <div className="cp-split">
          <div className="cp-split__aside">
            <SectionHeading
              id="what-we-fix-title"
              kicker={content.kicker}
              heading={content.heading}
            >
              {content.intro.trim() ? <p className="cp-lead">{content.intro}</p> : null}
            </SectionHeading>
          </div>
          <ol className="cp-outcomes">
            {items.map((item, index) => (
              <li
                key={item.id}
                className="cp-outcome"
                data-reveal=""
                style={{ "--i": index } as CSSProperties}
              >
                <span className="cp-outcome__node" aria-hidden="true">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <h3 className="cp-outcome__title">{item.title}</h3>
                <p className="cp-outcome__body">{item.body}</p>
              </li>
            ))}
          </ol>
        </div>

        <p className="cp-test" data-reveal="">
          {content.closing[0]} <span>{content.closing[1]}</span>
        </p>
      </div>
    </section>
  );
}
