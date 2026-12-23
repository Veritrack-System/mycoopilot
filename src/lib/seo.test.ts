// @vitest-environment node

import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { HOME_FIXTURE } from "@/content/home";
import type { HomeContent } from "@/content/schema";
import { buildSitemapXml, canonicalLink, homeStructuredData, PUBLIC_PAGES, shareMeta } from "@/lib/seo";
import { absoluteUrl, SHARE_IMAGE_URL, SITE_URL } from "@/lib/site";

const content: HomeContent = { ...HOME_FIXTURE, founder: { ...HOME_FIXTURE.founder, portrait: null } };

type Node = Record<string, unknown> & { "@type": string };
const graphOf = (data: ReturnType<typeof homeStructuredData>) => data["@graph"] as Node[];
const nodeOf = (data: ReturnType<typeof homeStructuredData>, type: string) =>
  graphOf(data).find((node) => node["@type"] === type);

describe("absoluteUrl", () => {
  it("builds www URLs from site paths", () => {
    expect(SITE_URL).toBe("https://www.mycoopilot.com");
    expect(absoluteUrl()).toBe("https://www.mycoopilot.com/");
    expect(absoluteUrl("/")).toBe("https://www.mycoopilot.com/");
    expect(absoluteUrl("/book")).toBe("https://www.mycoopilot.com/book");
    expect(absoluteUrl("privacy")).toBe("https://www.mycoopilot.com/privacy");
    expect(absoluteUrl("/brand/coopilot-og.png?v=1")).toBe("https://www.mycoopilot.com/brand/coopilot-og.png?v=1");
  });

  it("leaves URLs on other hosts as they are", () => {
    expect(absoluteUrl("https://cdn.example.com/a.png")).toBe("https://cdn.example.com/a.png");
  });

  it("keeps the share image on www", () => {
    expect(SHARE_IMAGE_URL.startsWith("https://www.mycoopilot.com/brand/")).toBe(true);
  });
});

describe("page tags", () => {
  it("points canonical links at www", () => {
    expect(canonicalLink("/book")).toEqual({ rel: "canonical", href: "https://www.mycoopilot.com/book" });
  });

  it("gives every share tag once, with the share image", () => {
    const meta = shareMeta({ path: "/privacy", title: "T", description: "D" });
    const keys = meta.map((m) => ("property" in m ? m.property : m.name));
    expect(new Set(keys).size).toBe(keys.length);
    expect(meta).toContainEqual({ property: "og:url", content: "https://www.mycoopilot.com/privacy" });
    expect(meta).toContainEqual({ property: "og:image", content: SHARE_IMAGE_URL });
    expect(meta).toContainEqual({ name: "twitter:image", content: SHARE_IMAGE_URL });
    expect(meta).toContainEqual({ property: "og:description", content: "D" });
  });
});

describe("sitemap", () => {
  it("lists exactly the public pages on www", () => {
    const xml = buildSitemapXml();
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    expect(locs).toEqual([
      "https://www.mycoopilot.com/",
      "https://www.mycoopilot.com/book",
      "https://www.mycoopilot.com/privacy",
    ]);
    expect(locs).toHaveLength(PUBLIC_PAGES.length);
  });
});

describe("robots.txt", () => {
  const robots = readFileSync(path.resolve(__dirname, "../../public/robots.txt"), "utf8");

  it("blocks private areas for every crawler in a single group", () => {
    // A crawler obeys only its most specific group, so named groups would skip these rules.
    expect(robots.match(/^User-agent:/gm)).toHaveLength(1);
    expect(robots).toMatch(/^User-agent: \*$/m);
    for (const p of ["/admin", "/api/", "/book/manage/", "/connect", "/preview/"]) {
      expect(robots).toMatch(new RegExp(`^Disallow: ${p}$`, "m"));
    }
  });

  it("keeps the public pages crawlable and names the sitemap", () => {
    expect(robots).not.toMatch(/^Disallow: \/$/m);
    expect(robots).not.toMatch(/^Disallow: \/book\/?$/m);
    expect(robots).toMatch(/^Sitemap: https:\/\/www\.mycoopilot\.com\/sitemap\.xml$/m);
  });
});

describe("home structured data", () => {
  it("describes COOPilot, its founder and the website", () => {
    const data = homeStructuredData(content);
    expect(data["@context"]).toBe("https://schema.org");

    const org = nodeOf(data, "Organization");
    expect(org).toMatchObject({
      name: "COOPilot",
      legalName: "COOPILOT LTD",
      url: "https://www.mycoopilot.com/",
      email: "yourcoopilot@gmail.com",
      description: content.seo.description,
    });
    expect((org?.["logo"] as { url: string }).url).toBe("https://www.mycoopilot.com/brand/coopilot-logo-blue.png");
    // No LinkedIn yet: sameAs appears once CONTACT.linkedin is set.
    expect(org).not.toHaveProperty("sameAs");

    expect(nodeOf(data, "Person")).toMatchObject({ name: "Chantel Bawuah", jobTitle: "Founder" });
    expect(nodeOf(data, "WebSite")).toMatchObject({ name: "COOPilot", url: "https://www.mycoopilot.com/" });
  });

  it("builds the FAQ from published CMS items only", () => {
    const items = [
      { id: "a", question: "Shown?", answer: "Yes.", published: true },
      { id: "b", question: "Hidden?", answer: "No.", published: false },
    ];
    const faq = nodeOf(homeStructuredData({ ...content, faq: { ...content.faq, items } }), "FAQPage");
    expect(faq?.["mainEntity"]).toEqual([
      { "@type": "Question", name: "Shown?", acceptedAnswer: { "@type": "Answer", text: "Yes." } },
    ]);
  });

  it("matches the default content's published FAQ", () => {
    const faq = nodeOf(homeStructuredData(content), "FAQPage");
    const published = content.faq.items.filter((item) => item.published);
    expect((faq?.["mainEntity"] as unknown[]).length).toBe(published.length);
  });

  it("leaves out the FAQ when nothing is published", () => {
    const data = homeStructuredData({ ...content, faq: { ...content.faq, items: [] } });
    expect(nodeOf(data, "FAQPage")).toBeUndefined();
  });

  it("uses an absolute portrait URL when the founder has one", () => {
    const portrait = { src: "/media/chantel.jpg", alt: "Chantel", width: 800, height: 800 };
    const data = homeStructuredData({ ...content, founder: { ...content.founder, portrait } });
    expect(nodeOf(data, "Person")?.["image"]).toBe("https://www.mycoopilot.com/media/chantel.jpg");
  });
});
