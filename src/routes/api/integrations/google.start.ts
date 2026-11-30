import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/integrations/google/start")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { beginGoogleConnect } = await import("@/server/modules/scheduling/google-connect");
        return beginGoogleConnect(request);
      },
    },
  },
});
