import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/booking/slots")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { handleSlots } = await import("@/server/modules/scheduling/http");
        return handleSlots(request);
      },
    },
  },
});
