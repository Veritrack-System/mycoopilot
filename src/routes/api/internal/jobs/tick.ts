import { timingSafeEqual } from "node:crypto";

import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/internal/jobs/tick")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { AppError, appErrorResponse } = await import("@/server/lib/errors");
        try {
          const { getServerEnv } = await import("@/server/env");
          const { runDueJobs, scheduleRecurringJobs } = await import("@/server/jobs/runner");
          const secret = getServerEnv().CRON_SECRET;
          if (!secret || !authorized(request, secret)) {
            throw new AppError("unauthenticated", "Cron credentials were rejected.");
          }
          await scheduleRecurringJobs();
          return Response.json(await runDueJobs(25));
        } catch (error) {
          if (error instanceof AppError) return appErrorResponse(error);
          console.error(error);
          return appErrorResponse(new AppError("integration_unavailable", "Job tick failed."));
        }
      },
    },
  },
});

function authorized(request: Request, secret: string): boolean {
  const header = request.headers.get("authorization") ?? "";
  const expected = Buffer.from(`Bearer ${secret}`);
  const actual = Buffer.from(header);
  if (actual.length !== expected.length) return false;
  return timingSafeEqual(actual, expected);
}
