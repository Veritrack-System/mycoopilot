// Search-engine helpers: canonical links, share tags, the sitemap and the home page's structured data.

import type { HomeContent } from "@/content/schema";
import {
  BOOKING_HREF,
  CONTACT,
  LOGO,
  PRIVACY_HREF,
  SHARE_IMAGE_ALT,
  SHARE_IMAGE_URL,
  SITE_URL,
  absoluteUrl,
} from "@/lib/site";

export const SITE_NAME = "COOPilot";
export const FOUNDER_NAME = "Chantel Bawuah";

/** The public pages search engines should index. Everything else is private or disallowed. */
export const PUBLIC_PAGES = ["/", BOOKING_HREF, PRIVACY_HREF] as const;

/** `<link rel="canonical">` pointing at the www address, whatever host or query string was used. */
export function canonicalLink(path: string) {
  return { rel: "canonical", href: absoluteUrl(path) };
}

/** Link-preview tags (WhatsApp, LinkedIn, X, Slack) for pages without CMS-managed share text. */
export function shareMeta({
  path,
  title,
  description,
}: {
  path: string;
  title: string;
  description: string;
}) {
  return [
    { property: "og:title", content: title },
    { property: "og:description", content: description },
    { property: "og:type", content: "website" },
    { property: "og:url", content: absoluteUrl(path) },
    { property: "og:site_name", content: SITE_NAME },
    { property: "og:image", content: SHARE_IMAGE_URL },
    { property: "og:image:width", content: "1200" },
    { property: "og:image:height", content: "630" },
    { property: "og:image:alt", content: SHARE_IMAGE_ALT },
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:title", content: title },
    { name: "twitter:description", content: description },
    { name: "twitter:image", content: SHARE_IMAGE_URL },
  ];
}

export function buildSitemapXml(): string {
  const urls = PUBLIC_PAGES.map((path) => `  <url>\n    <loc>${absoluteUrl(path)}</loc>\n  </url>`);
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls,
    "</urlset>",
    "",
  ].join("\n");
}

const ids = {
  organization: `${SITE_URL}/#organization`,
  founder: `${SITE_URL}/#founder`,
  website: `${SITE_URL}/#website`,
  faq: `${SITE_URL}/#faq`,
};

/**
 * schema.org data for the home page (one JSON-LD graph). Built from the published CMS content so
 * it always matches what visitors see. The router serialises it and escapes `<`, `>` and `&`.
 */
export function homeStructuredData(content: HomeContent) {
  const sameAs = CONTACT.linkedin ? [CONTACT.linkedin] : undefined;
  const faqs = content.faq.items.filter((item) => item.published);
  const portrait = content.founder.portrait;

  const graph: Record<string, unknown>[] = [
    {
      "@type": "Organization",
      "@id": ids.organization,
      name: SITE_NAME,
      legalName: CONTACT.legalName,
      url: absoluteUrl("/"),
      logo: {
        "@type": "ImageObject",
        url: absoluteUrl("/brand/coopilot-logo-blue.png"),
        caption: LOGO.alt,
      },
      image: SHARE_IMAGE_URL,
      description: content.seo.description,
      ...(CONTACT.email ? { email: CONTACT.email } : {}),
      founder: { "@id": ids.founder },
      ...(sameAs ? { sameAs } : {}),
    },
    {
      "@type": "Person",
      "@id": ids.founder,
      name: FOUNDER_NAME,
      jobTitle: "Founder",
      worksFor: { "@id": ids.organization },
      url: absoluteUrl("/#founder"),
      ...(portrait ? { image: absoluteUrl(portrait.src) } : {}),
    },
    {
      "@type": "WebSite",
      "@id": ids.website,
      name: SITE_NAME,
      url: absoluteUrl("/"),
      inLanguage: "en-GB",
      publisher: { "@id": ids.organization },
    },
  ];

  if (faqs.length > 0) {
    graph.push({
      "@type": "FAQPage",
      "@id": ids.faq,
      url: absoluteUrl("/"),
      mainEntity: faqs.map((item) => ({
        "@type": "Question",
        name: item.question,
        acceptedAnswer: { "@type": "Answer", text: item.answer },
      })),
    });
  }

  return { "@context": "https://schema.org", "@graph": graph };
}
