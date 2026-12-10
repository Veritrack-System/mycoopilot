import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireActor } from "./middleware";

export const getSettings = createServerFn({ method: "GET" })
  .middleware([requireActor])
  .handler(async ({ context }) => {
    const { getSettings: load } = await import("@/server/modules/admin/settings");
    return load(context.actor);
  });

export const updateOrganisation = createServerFn({ method: "POST" })
  .middleware([requireActor])
  .validator((input: unknown) => z.object({ name: z.string().trim().min(1).max(80) }).parse(input))
  .handler(async ({ context, data }) => {
    const { updateOrganisation: update } = await import("@/server/modules/admin/settings");
    return update(context.actor, data);
  });

export const updateWebsiteSettings = createServerFn({ method: "POST" })
  .middleware([requireActor])
  .validator((input: unknown) => z.object({ requireApproval: z.boolean() }).parse(input))
  .handler(async ({ context, data }) => {
    const { updateWebsiteSettings: update } = await import("@/server/modules/admin/settings");
    return update(context.actor, data);
  });

export const updateAnalyticsSettings = createServerFn({ method: "POST" })
  .middleware([requireActor])
  .validator((input: unknown) =>
    z.object({ trackingEnabled: z.boolean(), allowedHosts: z.array(z.string().max(200)).min(1).max(10) }).parse(input),
  )
  .handler(async ({ context, data }) => {
    const { updateAnalyticsSettings: update } = await import("@/server/modules/admin/settings");
    return update(context.actor, data);
  });

export const updateRetention = createServerFn({ method: "POST" })
  .middleware([requireActor])
  .validator((input: unknown) => z.object({ rawRetentionDays: z.number().int().min(30).max(730) }).parse(input))
  .handler(async ({ context, data }) => {
    const { updateRetention: update } = await import("@/server/modules/admin/settings");
    return update(context.actor, data);
  });

export const updateMeetingSettings = createServerFn({ method: "POST" })
  .middleware([requireActor])
  .validator((input: unknown) => z.object({ autoOutcomes: z.boolean() }).parse(input))
  .handler(async ({ context, data }) => {
    const { updateMeetingSettings: update } = await import("@/server/modules/admin/settings");
    return update(context.actor, data);
  });
