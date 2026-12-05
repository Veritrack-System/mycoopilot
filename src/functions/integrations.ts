import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireActor } from "./middleware";

export const getIntegrations = createServerFn({ method: "GET" })
  .middleware([requireActor])
  .handler(async ({ context }) => {
    const { getIntegrations: load } = await import("@/server/modules/admin/integrations");
    return load(context.actor);
  });

export const setCalendarSelections = createServerFn({ method: "POST" })
  .middleware([requireActor])
  .validator((input: unknown) => z.object({ calendarIds: z.array(z.string().min(1).max(200)) }).parse(input))
  .handler(async ({ context, data }) => {
    const { setCalendarSelections: set } = await import("@/server/modules/admin/integrations");
    return set(context.actor, data);
  });

export const disconnectGoogle = createServerFn({ method: "POST" })
  .middleware([requireActor])
  .handler(async ({ context }) => {
    const { disconnectGoogle: disconnect } = await import("@/server/modules/admin/integrations");
    return disconnect(context.actor);
  });

export const sendTestEmail = createServerFn({ method: "POST" })
  .middleware([requireActor])
  .handler(async ({ context }) => {
    const { sendTestEmail: send } = await import("@/server/modules/admin/integrations");
    return send(context.actor);
  });

export const retryDeadJob = createServerFn({ method: "POST" })
  .middleware([requireActor])
  .validator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { retryDeadJob: retry } = await import("@/server/modules/admin/integrations");
    return retry(context.actor, data.id);
  });
