import { useId, useState } from "react";

import type { HomeContent } from "@/content/schema";

const INITIAL = 3;

/**
 * Testimonial grid for the Proof section: three across, with a "Show more" control for the
 * rest (client review: seven is too many to show at once). Renders nothing until at least one
 * quote has been supplied and published.
 */
export function Testimonials({ content }: { content: HomeContent["testimonials"] }) {
  const [expanded, setExpanded] = useState(false);
  const listId = useId();
  const items = content.items.filter((item) => item.published && item.quote.trim());
  if (items.length === 0) return null;

  const visible = expanded ? items : items.slice(0, INITIAL);
  const hidden = items.length - INITIAL;

  return (
    <div className="cp-quotes" data-reveal="">
      <p className="cp-quotes__label">{content.label}</p>
      <ul id={listId} className="cp-quotes__grid">
        {visible.map((item) => (
          <Quote key={item.id} item={item} />
        ))}
      </ul>
      {hidden > 0 ? (
        <button
          type="button"
          className="cp-btn cp-btn--ghost-dark cp-quotes__more"
          aria-expanded={expanded}
          aria-controls={listId}
          onClick={() => setExpanded((value) => !value)}
        >
          {expanded ? "Show fewer" : `Show ${hidden} more`}
        </button>
      ) : null}
    </div>
  );
}

type QuoteItem = HomeContent["testimonials"]["items"][number];

/** One quote card. The short version shows first; a full version, if supplied, sits behind "Read more". */
function Quote({ item }: { item: QuoteItem }) {
  const [full, setFull] = useState(false);
  const quoteId = useId();
  const hasFull = item.fullQuote.trim().length > 0;
  return (
    <li className="cp-quote">
      <figure>
        <div className="cp-quote__body">
          <blockquote id={quoteId}>
            <p>{full && hasFull ? item.fullQuote : item.quote}</p>
          </blockquote>
          {hasFull ? (
            <button
              type="button"
              className="cp-quote__more"
              aria-expanded={full}
              aria-controls={quoteId}
              onClick={() => setFull((value) => !value)}
            >
              {full ? "Show less" : "Read more"}
            </button>
          ) : null}
        </div>
        <figcaption>
          <span className="cp-quote__name">{item.name}</span>
          <span className="cp-quote__role">
            {item.role}, {item.organisation}
          </span>
        </figcaption>
      </figure>
    </li>
  );
}
