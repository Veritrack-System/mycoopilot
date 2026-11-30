import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/booking")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleCreateBooking } = await import("@/server/modules/scheduling/http");
        return handleCreateBooking(request);
      },
    },
  },
});
