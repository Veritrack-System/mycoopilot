import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import { ArrivalCurtain } from "@/components/site/ArrivalCurtain";
import { HomePage } from "@/components/site/HomePage";
import { SiteHeader } from "@/components/site/SiteHeader";
import { publishedHomeQuery } from "@/content/queries";
import { SITE_URL } from "@/lib/site";

export const Route = createFileRoute("/")({
  loader: ({ context }) => context.queryClient.ensureQueryData(publishedHomeQuery),
  headers: () => ({
    "Cache-Control": "public, max-age=0, s-maxage=60, stale-while-revalidate=600",
  }),
  head: ({ loaderData }) => {
    if (!loaderData) return {};
    const { seo } = loaderData.content;
    return {
      meta: [
        { title: seo.title },
        { name: "description", content: seo.description },
        { property: "og:title", content: seo.ogTitle },
        { property: "og:description", content: seo.ogDescription },
        { property: "og:type", content: "website" },
        { property: "og:url", content: `${SITE_URL}/` },
        { property: "og:site_name", content: "COOPilot" },
        { property: "og:image", content: `${SITE_URL}/brand/coopilot-og.png` },
        { property: "og:image:width", content: "1200" },
        { property: "og:image:height", content: "630" },
        { property: "og:image:alt", content: seo.ogImageAlt },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:image", content: `${SITE_URL}/brand/coopilot-og.png` },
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
