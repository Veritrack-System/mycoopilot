import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/booking/manage")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { handleManageBooking } = await import("@/server/modules/scheduling/http");
        return handleManageBooking(request);
      },
    },
  },
});
