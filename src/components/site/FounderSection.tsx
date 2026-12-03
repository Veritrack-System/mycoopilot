import type { HomeContent } from "@/content/schema";
import { imageSrcSet, sizedImage } from "@/lib/image-url";
import { SectionHeading } from "./SectionHeading";

/**
 * Section 06: founder biography with the experience path drawn as a signal line, and the
 * teaching point tied to handover. The portrait space is held with a monogram until an approved image is set.
 */
export function FounderSection({ content }: { content: HomeContent["founder"] }) {
  const portrait = content.portrait;
  return (
    <section id="founder" className="cp-section cp-section--paper" aria-labelledby="founder-title">
      <div className="cp-container">
        <div className="cp-split cp-split--founder">
          <div className="cp-split__aside">
            <SectionHeading id="founder-title" kicker={content.kicker} heading={content.heading} />
            {portrait ? (
              <img
                className="cp-founder__portrait"
                src={sizedImage(portrait.src, 960)}
                srcSet={imageSrcSet(portrait.src)}
                sizes="(min-width: 1024px) 288px, 100vw"
                alt={portrait.alt}
                width={portrait.width ?? undefined}
                height={portrait.height ?? undefined}
                loading="lazy"
                decoding="async"
              />
            ) : (
              // Space held for the headshot (client review) until the approved image is supplied.
              <div
                className="cp-founder__portrait cp-founder__portrait--pending"
                aria-hidden="true"
              >
                <span>CB</span>
              </div>
            )}
            <div className="cp-founder__path" data-reveal="">
              <p className="cp-label">Experience</p>
              <ol className="cp-path">
                {content.path.map((name, index) => (
                  <li
                    key={name}
                    className={
                      index === content.path.length - 1
                        ? "cp-path__step cp-path__step--now"
                        : "cp-path__step"
                    }
                  >
                    {name}
                  </li>
                ))}
              </ol>
            </div>
          </div>

          <div className="cp-founder__bio">
            {content.paragraphs.map((paragraph) => (
              <p key={paragraph.slice(0, 32)} className="cp-founder__para" data-reveal="">
                {paragraph}
              </p>
            ))}
            <blockquote className="cp-founder__teaching" data-reveal="">
              <p>{content.teaching}</p>
            </blockquote>
            <div className="cp-founder__education" data-reveal="">
              <p className="cp-label">Education</p>
              <p>{content.education}</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
