import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import { ArrivalCurtain } from "@/components/site/ArrivalCurtain";
import { HomePage } from "@/components/site/HomePage";
import { SiteHeader } from "@/components/site/SiteHeader";
import { publishedHomeQuery } from "@/content/queries";
import { canonicalLink, homeStructuredData } from "@/lib/seo";
import { SHARE_IMAGE_URL, absoluteUrl } from "@/lib/site";

export const Route = createFileRoute("/")({
  loader: ({ context }) => context.queryClient.ensureQueryData(publishedHomeQuery),
  headers: () => ({
    "Cache-Control": "public, max-age=0, s-maxage=60, stale-while-revalidate=600",
  }),
  head: ({ loaderData }) => {
    const links = [canonicalLink("/")];
    if (!loaderData) return { links };
    const { seo } = loaderData.content;
    return {
      links,
      meta: [
        { title: seo.title },
        { name: "description", content: seo.description },
        { property: "og:title", content: seo.ogTitle },
        { property: "og:description", content: seo.ogDescription },
        { property: "og:type", content: "website" },
        { property: "og:url", content: absoluteUrl("/") },
        { property: "og:site_name", content: "COOPilot" },
        { property: "og:image", content: SHARE_IMAGE_URL },
        { property: "og:image:width", content: "1200" },
        { property: "og:image:height", content: "630" },
        { property: "og:image:alt", content: seo.ogImageAlt },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:image", content: SHARE_IMAGE_URL },
        { "script:ld+json": homeStructuredData(loaderData.content) },
      ],
    };
  },
  component: Index,
});

function Index() {
  const { data } = useSuspenseQuery(publishedHomeQuery);
  return (
    <>
      <ArrivalCurtain />
      <SiteHeader />
      <HomePage content={data.content} />
    </>
  );
}
