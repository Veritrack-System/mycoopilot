import { createFileRoute } from "@tanstack/react-router";

/** First-party analytics ingest. Same-origin only; no cookies, no CORS. */
export const Route = createFileRoute("/api/collect")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleCollect } = await import("@/server/modules/analytics/ingest");
        return handleCollect(request);
      },
    },
  },
});
