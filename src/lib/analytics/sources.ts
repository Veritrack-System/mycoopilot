/**
 * Well-known traffic sources. The server matches these against the UTM source,
 * or else the referrer host, to name a visit's source and channel; the admin
 * uses the same rules to pick each source's logo. Order matters.
 *
 * Patterns are written to mean the same in Postgres and JavaScript regex.
 */
export type SourceChannel = "Search" | "Social" | "AI";

export type SourceRule = {
  pattern: string;
  label: string;
  channel: SourceChannel;
  /** A file in public/icons/brands, when the logo set has one. */
  logo?: string;
};

export const SOURCE_RULES: readonly SourceRule[] = [
  { pattern: "(^|\\.)google(\\.|$)", label: "Google", channel: "Search", logo: "google" },
  { pattern: "(^|\\.)bing(\\.|$)", label: "Bing", channel: "Search", logo: "bing" },
  { pattern: "duckduckgo", label: "DuckDuckGo", channel: "Search", logo: "duckduckgo" },
  { pattern: "(^|\\.)yahoo(\\.|$)", label: "Yahoo", channel: "Search" },
  { pattern: "ecosia", label: "Ecosia", channel: "Search" },
  { pattern: "(chatgpt|openai)", label: "ChatGPT", channel: "AI", logo: "chatgpt" },
  { pattern: "perplexity", label: "Perplexity", channel: "AI", logo: "perplexity" },
  { pattern: "(linkedin|lnkd\\.in)", label: "LinkedIn", channel: "Social", logo: "linkedin" },
  { pattern: "(^|\\.)(facebook|fb)(\\.|$)", label: "Facebook", channel: "Social", logo: "facebook" },
  { pattern: "instagram", label: "Instagram", channel: "Social", logo: "instagram" },
  { pattern: "(^t\\.co$|twitter|^x\\.com$|^x$)", label: "X (Twitter)", channel: "Social", logo: "x" },
  { pattern: "youtube", label: "YouTube", channel: "Social", logo: "youtube" },
  { pattern: "reddit", label: "Reddit", channel: "Social", logo: "reddit" },
  { pattern: "(whatsapp|^wa\\.me$)", label: "WhatsApp", channel: "Social", logo: "whatsapp" },
];

const MATCHERS = SOURCE_RULES.map((rule) => ({ rule, regex: new RegExp(rule.pattern) }));

/**
 * The rule for a source shown in the admin: either a label the server already
 * applied ("Google") or a raw host or UTM value ("www.linkedin.com").
 */
export function sourceRule(value: string): SourceRule | undefined {
  return (
    SOURCE_RULES.find((rule) => rule.label === value) ??
    MATCHERS.find(({ regex }) => regex.test(value.toLowerCase()))?.rule
  );
}
