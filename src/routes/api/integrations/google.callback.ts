import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/integrations/google/callback")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { finishGoogleConnect } = await import("@/server/modules/scheduling/google-connect");
        return finishGoogleConnect(request);
      },
    },
  },
});
