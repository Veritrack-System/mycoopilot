import type { CSSProperties } from "react";
import { ArrowRight } from "lucide-react";
import { Link } from "@tanstack/react-router";

import type { HomeContent } from "@/content/schema";
import { BOOKING_HREF, BOOKING_LABEL } from "@/lib/site";
import { HeroDiagram } from "./HeroDiagram";

const step = (i: number) => ({ "--i": i }) as CSSProperties;

/** Section 01: typography-first hero on the brand indigo, with the before -> after ownership diagram. */
export function HeroSection({ content }: { content: HomeContent["hero"] }) {
  return (
    <section id="hero" className="cp-hero" aria-labelledby="hero-title">
      <div className="cp-hero__glow" aria-hidden="true" />
      <div className="cp-container cp-hero__grid">
        <div className="cp-hero__copy">
          <p className="cp-hero__eyebrow cp-reveal" style={step(0)}>
            {content.eyebrow}
          </p>
          <h1 id="hero-title" className="cp-hero__title cp-reveal" style={step(1)}>
            {content.title[0]} <span>{content.title[1]}</span>
          </h1>
          <p className="cp-hero__intro cp-reveal" style={step(2)}>
            {content.intro}
          </p>
          {content.proof.trim() ? (
            <p className="cp-hero__proof cp-reveal" style={step(2)}>
              {content.proof}
            </p>
          ) : null}
          <div className="cp-hero__action cp-reveal" style={step(3)}>
            <Link
              className="cp-btn cp-btn--on-dark cp-btn--lg"
              to={BOOKING_HREF}
              preload="intent"
              data-cta="hero"
            >
              {BOOKING_LABEL}
              <ArrowRight aria-hidden="true" size={18} strokeWidth={2} />
            </Link>
            <p className="cp-hero__note">{content.note}</p>
          </div>
          <p className="cp-hero__qualifier cp-reveal" style={step(4)}>
            {content.qualifier}
          </p>
        </div>
        <div className="cp-hero__visual">
          <HeroDiagram />
        </div>
      </div>
    </section>
  );
}
