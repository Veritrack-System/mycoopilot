import { createFileRoute } from "@tanstack/react-router";

import { SiteFooter } from "@/components/site/FinalCtaSection";
import { SiteHeader } from "@/components/site/SiteHeader";
import { canonicalLink, shareMeta } from "@/lib/seo";
import { CONTACT, PRIVACY_HREF } from "@/lib/site";

/**
 * Privacy policy (Draft 2 review). Brief by design, and true to what the code does: the booking
 * form, cookie-free analytics (visit details deleted after 90 days) and the providers behind
 * hosting, storage, email and calendar invites. Change LAST_UPDATED whenever the text changes.
 */
const LAST_UPDATED = "21 December 2026";

const PRIVACY_TITLE = "Privacy policy | COOPilot";
const PRIVACY_DESCRIPTION = "How COOPILOT LTD uses the personal data it collects on this website.";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: PRIVACY_TITLE },
      { name: "description", content: PRIVACY_DESCRIPTION },
      ...shareMeta({ path: PRIVACY_HREF, title: PRIVACY_TITLE, description: PRIVACY_DESCRIPTION }),
    ],
    links: [canonicalLink(PRIVACY_HREF)],
  }),
  component: PrivacyPage,
});

function PrivacyPage() {
  const email = CONTACT.email ? <a href={`mailto:${CONTACT.email}`}>{CONTACT.email}</a> : null;

  return (
    <div className="cp-page">
      <SiteHeader />
      <main id="main-content" className="cp-legal">
        <div className="cp-container">
          <article className="cp-legal__body">
            <p className="cp-legal__kicker">Legal</p>
            <h1>Privacy policy</h1>
            <p className="cp-legal__meta">Last updated {LAST_UPDATED}</p>
            <p className="cp-legal__lead">
              This policy explains what personal data {CONTACT.legalName} collects through this
              website, how we use it and the choices you have.
            </p>

            <h2>Who we are</h2>
            <p>
              {CONTACT.legalName} is registered in England and Wales (company number 16882954) and
              is responsible for your personal data.{email ? <> Contact us at {email}.</> : null}
            </p>

            <h2>What we collect</h2>
            <ul>
              <li>
                <strong>When you book a call:</strong> your name, work email, company and a short
                note about the call. Your role and team size are optional.
              </li>
              <li>
                <strong>When you visit the site:</strong> anonymous usage figures, such as pages
                viewed and the approximate town or city of the visit.
              </li>
            </ul>

            <h2>How we use it</h2>
            <p>
              We use your booking details to arrange and prepare for your call and to send you the
              confirmation and calendar invite. We use visit figures to understand how the site is
              used. We do not sell your data or add you to a mailing list.
            </p>

            <h2>Cookies</h2>
            <p>This website does not use cookies, so there is no cookie banner.</p>

            <h2>Who we share it with</h2>
            <p>
              Only with trusted providers that host this website, store bookings, send emails and
              create calendar invites, and only for those purposes. Where data is processed outside
              the UK, it is protected by the safeguards UK law requires.
            </p>

            <h2>How long we keep it</h2>
            <p>
              Booking details are kept only for as long as we need them for the call and any work
              that follows. Detailed visit records are deleted after 90 days.
            </p>

            <h2>Your rights</h2>
            <p>
              You can ask to see, correct or delete your personal data, or object to how we use it.
              {email ? <> Email {email} and</> : " Contact us and"} we will reply within one month.
              You can also complain to the{" "}
              <a href="https://ico.org.uk/make-a-complaint/">
                Information Commissioner&apos;s Office
              </a>
              .
            </p>

            <h2>Changes</h2>
            <p>
              We will update this page if anything changes. The date at the top shows the latest
              version.
            </p>
          </article>
        </div>
      </main>
      {/* The footer is styled for the navy closing band, so it sits on the same band here. */}
      <div className="cp-close cp-close--plain">
        <SiteFooter />
      </div>
    </div>
  );
}
