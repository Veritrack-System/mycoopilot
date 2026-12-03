import type { HomeContent } from "@/content/schema";

/**
 * Text-only credential strip directly under the hero. Framed as experience, not clients,
 * and no logos until written permission exists.
 */
export function TrustStrip({ content }: { content: HomeContent["trust"] }) {
  return (
    <section className="cp-trust" aria-label="Experience">
      <div className="cp-container cp-trust__inner">
        <p className="cp-trust__lead">{content.lead}</p>
        <div className="cp-trust__creds">
          <p className="cp-trust__label">{content.label}</p>
          <ul className="cp-trust__list">
            {content.credentials.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
