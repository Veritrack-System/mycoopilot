// Single source of truth for site-wide COOPilot values.

// Public origin, used for absolute share URLs and email images.
export const SITE_URL = "https://www.mycoopilot.com";

/** Absolute www URL for a site path: "/book" -> "https://www.mycoopilot.com/book". */
export function absoluteUrl(path = "/"): string {
  return new URL(path, `${SITE_URL}/`).toString();
}

// Link-preview image. Bump `v` whenever the image changes: WhatsApp, LinkedIn and others
// cache previews by URL, so a new URL is the only way to make them fetch the new picture.
export const SHARE_IMAGE_URL = absoluteUrl("/brand/coopilot-og.png?v=2026-12-23");
// Matches the words on the image. The home page takes its alt text from the CMS instead.
export const SHARE_IMAGE_ALT = "COOPilot. Your business runs on you. That is the problem we fix.";

export const BOOKING_LABEL = "Book a discovery call";

// Every booking control reads from here.
export const BOOKING_HREF = "/book" as const;

export const NAV_ITEMS = [
  { label: "The problem", href: "/#problem" },
  { label: "What we fix", href: "/#what-we-fix" },
  { label: "Ways to work", href: "/#ways-to-work" },
  { label: "Proof", href: "/#proof" },
  { label: "About", href: "/#founder" },
] as const;

// Vector logos rebuilt from the designer's source file (COO Pilot Logo Opt .pdf) with the
// wordmark set as one word, "COOPilot", in Eudoxus Sans. PNG versions sit alongside for decks.
export const LOGO = {
  onLight: "/brand/coopilot-logo-blue.svg", // Violet #5A1BE2
  onDark: "/brand/coopilot-logo-white.svg",
  alt: "COOPilot",
} as const;

// The privacy policy page (Draft 2 review: required because the booking form collects personal data).
export const PRIVACY_HREF = "/privacy" as const;

// Footer contact + legal. Leave as null until the client supplies the real value:
// nothing renders for a null entry, so no placeholder text or dead link ships.
export const CONTACT = {
  email: "yourcoopilot@gmail.com" as string | null,
  // TODO(LinkedIn): set Chantel's or COOPilot's LinkedIn URL here when supplied. It then shows in
  // the footer and is added to the home page's structured data (sameAs) automatically.
  linkedin: null as string | null,
  privacyHref: PRIVACY_HREF as string | null,
  cookieHref: null as string | null,
  legalName: "COOPILOT LTD",
  // Companies Act 2006 / 2015 trading disclosure line, exactly as supplied by the client.
  registration:
    "COOPILOT LTD is registered in England and Wales, company number 16882954. Registered office: 167-169 Great Portland Street, 5th Floor, London W1W 5PF." as
      string | null,
} as const;
